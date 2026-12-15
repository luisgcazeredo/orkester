import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  LeitorDoChat,
  modoValido,
  separarAviso,
  separarLinhas,
  situacaoDoChat,
  type EstadoDoChat,
  type EventoDoChat,
  type ModoDePermissao,
  type PedidoDePermissao,
  type ProcessoDoCartao
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
} from '../shared/chat.ts'

// O motor do chat (1.9.13): um `claude -p` por cartão, aberto com `spawn` SEM shell e SEM pty (lista de argumentos),
// que fala JSON linha a linha. Um processo vivo por cartão, várias rodadas pela entrada. Sem Electron aqui: a prova
// roda com o claude de mentira (`fixtures/claude-falso.mjs`). Protocolo medido no E0 (`.contexto/1913-E0.md`).
//
// Quem decide o que fazer com o processo (abrir, trocar de motor, teto, caixa) é `terminais.ts`; aqui só vive o
// processo, o fio de entrada, o protocolo de controle (permissão, modo, interrupt) e o estado da rodada.

/** Quanto esperar o eco da mensagem (`--replay-user-messages`) antes de dizer "incerto" (plano §0.6). */
export const PRAZO_DO_ECO = 10_000
const MAX_STDERR = 4000
const MAX_LINHA = 32 * 1024 * 1024
/** Texto que chega em pedaços miúdos é juntado e enviado a cada tanto, para não inundar a janela. */
const RITMO_DA_SAIDA = 60
/** Depois de um `result` com mensagem ainda sem eco: se a CLI não começar outra rodada em tanto tempo, a fila acabou. */
const FOLGA_DA_FILA = 20_000

export type ResultadoDoEnvio = 'saiu' | 'incerto' | 'encerrado'

export interface OpcoesDoMotor {
  /** Programa a abrir (o caminho do `claude`, ou o Node com o claude de mentira). */
  programa: string
  /** Argumentos, já na ordem (inclui o script do falso, se for o caso). */
  argumentos: string[]
  cwd: string
  env: Record<string, string>
  modo: ModoDePermissao
  /** Pedidos de permissão esperando o usuário (a fila é da frente B: `FilaDePermissoes`); o motor só precisa deles para o estado. */
  pendentes: () => readonly PedidoDePermissao[]
  /** Todo evento normalizado, na ordem (o texto em pedaços já vem juntado). */
  aoEvento: (evento: EventoDoChat) => void
  /** O processo saiu (de propósito ou não). `visto` = chegou a dizer `init` (se não, a CLI nem falou o protocolo). */
  aoSair: (codigo: number | null, ultimasLinhasDeErro: string, visto: boolean) => void
  /** 1.9.16: o `rate_limit_event` da conta (cota) vai, bruto, para quem lê o uso (`anotarUso`, frente B). Nunca lança. */
  aoUso?: (motor: 'claude', bruto: unknown) => void
}

interface MensagemSemEco {
  texto: string
  de?: string
  resolver: (r: ResultadoDoEnvio) => void
  prazo: ReturnType<typeof setTimeout>
}

/** O "processo" de um cartão em chat. Cabe no lugar do pty: `pid`, `write` (sem efeito), `kill`. */
export class MotorDoChat implements ProcessoDoCartao {
  readonly pid: number
  private readonly filho: ChildProcessWithoutNullStreams
  private readonly leitor = new LeitorDoChat()
  private resto = ''
  private erro = ''
  private saiu = false
  private iniciou = false
  private modo: ModoDePermissao
  private sessao?: string
  private modelo?: string
  private versao?: string
  private rodada = false
  private semEco: MensagemSemEco[] = []
  private respostasDeControle = new Map<string, (ok: boolean, resposta: Record<string, unknown>) => void>()
  private fila: EventoDoChat[] = []
  private relogio: ReturnType<typeof setTimeout> | null = null
  private folga: ReturnType<typeof setTimeout> | null = null
  private fechandoEntrada = false
  private readonly aoSaidaFinal: Array<() => void> = []

  private readonly o: OpcoesDoMotor

  constructor(opcoes: OpcoesDoMotor) {
    const o = opcoes
    this.o = opcoes
    this.modo = o.modo
    this.filho = spawn(o.programa, o.argumentos, { cwd: o.cwd, env: o.env, stdio: 'pipe', windowsHide: true, shell: false })
    this.pid = this.filho.pid ?? 0
    this.filho.stdout.setEncoding('utf8')
    this.filho.stderr.setEncoding('utf8')
    this.filho.stdout.on('data', (pedaco: string) => this.aoChegar(pedaco))
    this.filho.stderr.on('data', (t: string) => {
      this.erro = (this.erro + t).slice(-MAX_STDERR)
    })
    // EPIPE (o processo morreu e ainda escrevemos): o `exit` abaixo cuida de avisar
    this.filho.stdin.on('error', () => undefined)
    this.filho.on('error', (e) => {
      this.erro = `${this.erro}\n${e.message}`.slice(-MAX_STDERR)
      this.terminou(null)
    })
    this.filho.on('exit', (codigo) => this.terminou(codigo))
  }

  // ---------- o que a Sessao e a caixa usam ----------

  /** O pty recebe teclas; o chat não tem campo de tela: quem quer falar com ele usa `enviar`. */
  write(): void {
    // de propósito vazio
  }

  kill(): void {
    try {
      this.filho.kill()
    } catch {
      // já tinha saído
    }
  }

  get vivo(): boolean {
    return !this.saiu
  }

  get rodadaAberta(): boolean {
    return this.rodada
  }

  /** Estado para a caixa, o kanban e a tela. */
  estado(): EstadoDoChat {
    return {
      situacao: situacaoDoChat(!this.saiu, this.rodada || this.semEco.length > 0, this.o.pendentes().length),
      modo: this.modo,
      ...(this.sessao ? { sessao: this.sessao } : {}),
      ...(this.modelo ? { modelo: this.modelo } : {}),
      pendentes: [...this.o.pendentes()],
      ...(this.versao ? { versao: this.versao } : {})
    }
  }

  // ---------- entrada ----------

  /** Escreve uma linha do protocolo na entrada (a fila de permissões da frente B usa isto). `false` = o processo não aceita mais. */
  escreverBruto(objeto: unknown): boolean {
    return this.escrever(objeto)
  }

  private escrever(objeto: unknown): boolean {
    if (this.saiu || this.fechandoEntrada || !this.filho.stdin.writable) return false
    try {
      this.filho.stdin.write(`${JSON.stringify(objeto)}\n`)
      return true
    } catch {
      return false
    }
  }

  /**
   * Manda uma mensagem do usuário (ou um recado de outro agente, com `de`). Resolve `saiu` quando o eco volta
   * (a CLI começou a rodada com ela), `incerto` se não voltar em `prazo`, `encerrado` se o processo morreu.
   */
  enviar(texto: string, de?: string, prazo = PRAZO_DO_ECO): Promise<ResultadoDoEnvio> {
    if (!texto.trim()) return Promise.resolve('incerto')
    return new Promise((resolver) => {
      if (!this.escrever({ type: 'user', message: { role: 'user', content: texto } })) return resolver('encerrado')
      // comando de barra (/compact, /context) pode não ter eco `isReplay` (não medido): vale como enviado e a rodada fecha no `result`
      if (texto.trimStart().startsWith('/')) {
        this.rodada = true
        this.avisarEstado()
        return resolver('saiu')
      }
      const m: MensagemSemEco = {
        texto,
        de,
        resolver,
        prazo: setTimeout(() => {
          const i = this.semEco.indexOf(m)
          if (i >= 0) this.semEco.splice(i, 1)
          resolver('incerto')
          this.avisarEstado()
        }, prazo)
      }
      this.semEco.push(m)
      this.rodada = true
      this.avisarEstado()
    })
  }

  /** `interrupt`: o agente para a rodada; o texto já escrito fica (E0.7). Os pedidos de permissão abertos quem nega é a fila (B). */
  interromper(): boolean {
    if (this.saiu || !this.rodada) return false
    return this.pedirControle({ subtype: 'interrupt' }) !== null
  }

  /** `set_permission_mode`: vale na hora. Resolve com o modo que a CLI confirmou (ou `false`). */
  mudarModo(modo: ModoDePermissao): Promise<boolean> {
    if (!modoValido(modo)) return Promise.resolve(false)
    return new Promise((resolver) => {
      const id = this.pedirControle({ subtype: 'set_permission_mode', mode: modo }, (ok, r) => {
        if (ok) {
          const m = typeof r.mode === 'string' && modoValido(r.mode) ? r.mode : modo
          this.modo = m
          this.emitir({ tipo: 'modo', modo: m })
          this.avisarEstado()
        }
        resolver(ok)
      })
      if (!id) resolver(false)
    })
  }

  /** O modo mudou por fora (B: "aceitar e não perguntar mais" já mandou o `set_permission_mode`): o estado acompanha. */
  definirModo(modo: ModoDePermissao): void {
    if (modo === this.modo) return
    this.modo = modo
    this.emitir({ tipo: 'modo', modo })
    this.avisarEstado()
  }

  /** Fecha a entrada: o processo termina a rodada e sai (E0.1: stdin fechado → código 0 em ~1,5 s). */
  fecharEntrada(): void {
    if (this.fechandoEntrada) return
    this.fechandoEntrada = true
    try {
      this.filho.stdin.end()
    } catch {
      // já fechada
    }
  }

  /** Espera o processo sair de verdade. `true` = saiu; `false` = ainda vivo depois de `ms`. */
  aguardarSaida(ms: number): Promise<boolean> {
    if (this.saiu) return Promise.resolve(true)
    return new Promise((resolver) => {
      const t = setTimeout(() => resolver(false), ms)
      this.aoSaidaFinal.push(() => {
        clearTimeout(t)
        resolver(true)
      })
    })
  }

  /** Espera a rodada em curso acabar (`fim`) ou o processo sair. `true` = livre. */
  aguardarLivre(ms: number): Promise<boolean> {
    if (this.saiu || !this.rodada) return Promise.resolve(true)
    return new Promise((resolver) => {
      const limite = Date.now() + ms
      const olhar = (): void => {
        if (this.saiu || !this.rodada) return resolver(true)
        if (Date.now() > limite) return resolver(false)
        setTimeout(olhar, 40)
      }
      olhar()
    })
  }

  private pedirControle(request: Record<string, unknown>, aoResponder?: (ok: boolean, r: Record<string, unknown>) => void): string | null {
    const id = randomUUID()
    if (aoResponder) this.respostasDeControle.set(id, aoResponder)
    if (!this.escrever({ type: 'control_request', request_id: id, request })) {
      this.respostasDeControle.delete(id)
      return null
    }
    return id
  }

  // ---------- saída ----------

  private aoChegar(pedaco: string): void {
    const { linhas, resto } = separarLinhas(this.resto, pedaco)
    // a CLI nunca deveria escrever 32 MB sem quebra de linha: descarta e avisa em vez de crescer sem fim
    this.resto = resto.length > MAX_LINHA ? '' : resto
    if (resto.length > MAX_LINHA) this.emitir({ tipo: 'aviso', texto: 'O Claude mandou uma linha enorme e ela foi descartada.' })
    for (const linha of linhas) this.linha(linha)
  }

  private linha(linha: string): void {
    let bruto: unknown
    try {
      bruto = JSON.parse(linha)
    } catch {
      return
    }
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return
    const o = bruto as Record<string, unknown>
    if (o.type === 'control_response') return this.respostaDeControle(o)
    if (o.type === 'rate_limit_event') {
      try {
        this.o.aoUso?.('claude', o)
      } catch {
        // o uso da conta nunca derruba a conversa
      }
      return
    }
    // pedido do host que não conhecemos (elicitação de MCP, hooks…): sem resposta a CLI esperaria para sempre
    if (o.type === 'control_request') {
      const r = o.request as Record<string, unknown> | undefined
      if (r?.subtype !== 'can_use_tool' && typeof o.request_id === 'string') {
        this.escrever({ type: 'control_response', response: { subtype: 'error', request_id: o.request_id, error: 'não suportado pelo Orkester' } })
        return
      }
    }
    for (const ev of this.leitor.lerObjeto(o)) this.tratar(ev)
  }

  private respostaDeControle(o: Record<string, unknown>): void {
    const r = o.response as Record<string, unknown> | undefined
    const id = typeof r?.request_id === 'string' ? r.request_id : ''
    const quem = this.respostasDeControle.get(id)
    if (!quem) return
    this.respostasDeControle.delete(id)
    quem(r?.subtype === 'success', (r?.response as Record<string, unknown> | undefined) ?? {})
  }

  /** Um evento do leitor: atualiza o estado da rodada e repassa (com `de` no eco e a fila de pedidos em dia). */
  private tratar(ev: EventoDoChat): void {
    this.movimento()
    switch (ev.tipo) {
      case 'iniciou': {
        this.iniciou = true
        this.sessao = ev.sessao ?? this.sessao
        this.modelo = ev.modelo ?? this.modelo
        this.versao = ev.versao ?? this.versao
        // o modo que o processo diz ter é o que vale (a CLI pode ter recusado o pedido na largada)
        if (ev.modo) this.modo = ev.modo
        this.emitir({ ...ev, modo: this.modo })
        this.avisarEstado()
        return
      }
      case 'usuario': {
        this.rodada = true
        const i = this.semEco.findIndex((m) => separarAviso(m.texto).texto.trim() === ev.texto.trim())
        const m = i >= 0 ? this.semEco.splice(i, 1)[0] : undefined
        if (m) {
          clearTimeout(m.prazo)
          m.resolver('saiu')
        }
        this.emitir(m?.de ? { ...ev, de: m.de } : ev)
        this.avisarEstado()
        return
      }
      case 'permissao':
        this.rodada = true
        this.emitir(ev) // quem recebe põe o pedido na fila antes do estado abaixo ser calculado
        this.avisarEstado()
        return
      case 'fim': {
        this.rodada = false
        this.emitir(ev)
        if (this.semEco.length) this.armarFolga()
        this.avisarEstado()
        return
      }
      case 'texto-delta':
      case 'texto':
      case 'pensamento':
      case 'ferramenta-inicio':
      case 'ferramenta': {
        // 1.9.14 (E0, aresta 3): a rodada que a CLI abre sozinha (tarefa em segundo plano que terminou) não tem eco
        // `usuario`; o `message_start` dela não vira evento, e o primeiro conteúdo do assistente é o sinal. Sem isto o
        // cartão aparecia como livre enquanto trabalhava. Eventos de subagente (`pai`) já vêm dentro de uma rodada.
        const abriu = !this.rodada && !this.saiu
        if (abriu) this.rodada = true
        this.emitir(ev)
        if (abriu) this.avisarEstado()
        return
      }
      default:
        this.emitir(ev)
    }
  }

  /** Chegou qualquer coisa do processo: a espera por uma rodada enfileirada recomeça. */
  private movimento(): void {
    if (this.folga) {
      clearTimeout(this.folga)
      this.folga = null
    }
  }

  /**
   * Mensagem enviada com a rodada aberta fica na fila da CLI e só ganha eco quando a sua rodada começa. Se, depois do
   * `result`, nada vier por `FOLGA_DA_FILA`, a CLI juntou ou perdeu a mensagem: o app não fica "trabalhando" para sempre.
   */
  private armarFolga(): void {
    this.movimento()
    this.folga = setTimeout(() => {
      this.folga = null
      if (this.rodada || !this.semEco.length) return
      for (const m of this.semEco.splice(0)) {
        clearTimeout(m.prazo)
        m.resolver('incerto')
      }
      this.avisarEstado()
    }, FOLGA_DA_FILA)
    this.folga.unref?.()
  }

  private avisarEstado(): void {
    this.emitir({ tipo: 'estado', estado: this.estado() })
  }

  // ---------- saída em lotes ----------

  /** Texto e código ao vivo chegam aos pedacinhos: juntam-se e saem a cada `RITMO_DA_SAIDA`; qualquer outro evento esvazia antes. */
  private emitir(ev: EventoDoChat): void {
    if (ev.tipo === 'texto-delta' || ev.tipo === 'ao-vivo') {
      const ultimo = this.fila[this.fila.length - 1]
      if (ev.tipo === 'texto-delta' && ultimo?.tipo === 'texto-delta' && ultimo.bloco === ev.bloco) {
        this.fila[this.fila.length - 1] = { ...ultimo, texto: ultimo.texto + ev.texto }
      } else if (ev.tipo === 'ao-vivo') {
        const i = this.fila.findIndex((f) => f.tipo === 'ao-vivo' && f.id === ev.id)
        if (i >= 0) this.fila[i] = ev
        else this.fila.push(ev)
      } else this.fila.push(ev)
      if (!this.relogio) {
        this.relogio = setTimeout(() => this.descarregar(), RITMO_DA_SAIDA)
        this.relogio.unref?.()
      }
      return
    }
    this.descarregar()
    this.o.aoEvento(ev)
  }

  private descarregar(): void {
    if (this.relogio) {
      clearTimeout(this.relogio)
      this.relogio = null
    }
    const lote = this.fila.splice(0)
    for (const ev of lote) this.o.aoEvento(ev)
  }

  // ---------- fim ----------

  private terminou(codigo: number | null): void {
    if (this.saiu) return
    this.saiu = true
    this.movimento()
    this.descarregar()
    this.rodada = false
    for (const m of this.semEco.splice(0)) {
      clearTimeout(m.prazo)
      m.resolver('encerrado')
    }
    for (const quem of this.respostasDeControle.values()) quem(false, {})
    this.respostasDeControle.clear()
    this.avisarEstado()
    this.o.aoSair(codigo, this.erro.trim(), this.iniciou)
    for (const f of this.aoSaidaFinal.splice(0)) f()
  }
}
