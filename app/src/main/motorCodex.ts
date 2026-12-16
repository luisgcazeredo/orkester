import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import {
  modoValido,
  separarAviso,
  separarLinhas,
  situacaoDoChat,
  type EstadoDoChat,
  type EventoDoChat,
  type MotorDeConversa,
  type ModoDePermissao,
  type PedidoDePermissao,
  type ResultadoDoEnvioDoMotor
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
} from '../shared/chat.ts'
import {
  LeitorDoCodex,
  PEDIDOS_DE_APROVACAO,
  CODEX_VERSAO_MEDIDA,
  avisoInitialized,
  iniciouDaThread,
  modoDoCodex,
  paginaDeItens,
  pedidoInitialize,
  pedidoThreadItemsList,
  pedidoThreadResume,
  pedidoThreadStart,
  pedidoTurnInterrupt,
  pedidoTurnSteer,
  pedidoTurnStart,
  respostaDeDecisao,
  respostaNaoSuportada,
  versaoDoCodex,
  type DecisaoDoCodex,
  type IdRpc,
  type MensagemDoServidor,
  type PedidoRpc,
  type RespostaRpc
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
} from '../shared/codexAppServer.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { MAX_PAGINAS_DO_CODEX, PAGINA_DO_CODEX, type EntradaDoCodex } from '../shared/historicoDoCodex.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { MAX_MUDANCAS_POR_COMANDO, compararRetratos, diffUnificado, type Retrato } from '../shared/retratoDaPasta.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { varrerPasta } from './retratoDaPasta.ts'

// O motor do Codex em chat (1.9.16, frente A): UM `codex app-server` por cartão, aberto com `spawn` SEM shell e SEM pty,
// falando JSON-RPC uma linha por mensagem (stdio). Imita a superfície do `MotorDoChat` (`MotorDeConversa`), então a Sessao,
// a caixa, o `ork` e a fila de permissões não mudam. Sem Electron aqui: a prova roda com o codex de mentira
// (`fixtures/codex-falso.mjs`, gravado do log do E0). Protocolo MEDIDO no E0 com codex-cli 0.177.4 (`.contexto/1916-E0.md`).
//
// O que muda do Claude: (1) um processo, várias conversas possíveis: aqui um cartão = uma thread (`thread/start` ou
// `thread/resume`); (2) a rodada é um TURNO: `turn/start`, e com o turno aberto a mensagem vira `turn/steer` (E0.6), sem fila
// nem "eco incerto": o eco é o `item/started userMessage`; (3) o modo vale no PRÓXIMO `turn/start`; (4) modelo e esforço
// são lidos a CADA turno (trocam sem reabrir); (5) o pedido de aprovação é um pedido do SERVIDOR (tem `id`); respondemos
// `{id, result:{decision}}` (E0.2b: só `accept`/`decline`).

const PRAZO_DO_ENVIO = 10_000
/**
 * A largada (`initialize` + abrir a thread) vale por INATIVIDADE: cada pedaço que o app-server escreve renova o prazo (1.9.17, #449).
 * Medido no 0.177.4, `thread/resume` de uma conversa feita no terminal: 1,3 s com a máquina quente, ~22 s na 1ª vez (o processo
 * demora a falar e o `resume` espera os servidores MCP da thread subirem). Um relógio fixo de 30 s derrubava o chat nesse caso, duas
 * vezes seguidas. Silêncio total por `PRAZO_DA_LARGADA` = travou; o `TETO_DA_LARGADA` pega o que fala sem nunca terminar.
 */
const PRAZO_DA_LARGADA = 45_000
const TETO_DA_LARGADA = 180_000
/** O Codex do terminal pode ainda estar saindo e segurando a thread (`already has an active writer`): tenta de novo, sem pressa. */
const TENTATIVAS_DO_ESCRITOR = 8
const ESPERA_DO_ESCRITOR_MS = 1_000
const MAX_STDERR = 4000
const MAX_LINHA = 32 * 1024 * 1024
const RITMO_DA_SAIDA = 60
/** Quanto o motor espera o retrato da pasta ao fim de um comando antes de seguir sem diff (pasta grande ou disco lento). */
const PRAZO_DO_RETRATO = 4_000

export interface OpcoesDoMotorCodex {
  /** O `codex.exe` do pacote (ou o Node com o codex de mentira). Nunca um `.cmd`: o spawn é sem shell. */
  programa: string
  /** Argumentos, já na ordem (`app-server`; com o falso, o script antes). */
  argumentos: string[]
  cwd: string
  env: Record<string, string>
  modo: ModoDePermissao
  /** A thread a retomar (`thread/resume`, com o modelo do cartão). Ausente = conversa nova (`thread/start`). */
  sessao?: string
  /** Lidos a CADA turno: trocar modelo/esforço no cartão vale na mensagem seguinte, sem reabrir (regra 5). */
  modelo?: () => string | undefined
  esforco?: () => string | undefined
  /** Versão do Orkester, para o `clientInfo` do `initialize`. */
  versaoDoApp?: string
  pendentes: () => readonly PedidoDePermissao[]
  aoEvento: (evento: EventoDoChat) => void
  /** O processo saiu. `visto` = a thread abriu (se não, o app-server nem falou o protocolo ou recusou a conversa). */
  aoSair: (codigo: number | null, ultimasLinhasDeErro: string, visto: boolean) => void
  /** `account/rateLimits/updated` (cota da conta): quem sabe ler o uso (frente B) recebe o bruto. */
  aoUso?: (motor: 'codex', bruto: unknown) => void
  /** O servidor resolveu um pedido por fora (`serverRequest/resolved`): quem guarda a fila de permissões tira o pedido dela. */
  aoResolverPedido?: (id: string) => void
  /**
   * 1.9.17: o código que um comando escreveu aparece no visor ao FIM dele (o Codex do Windows grava por PowerShell e o evento não diz
   * qual arquivo: retrato da pasta no começo, comparação no fim). Padrão ligado; `false` não olha a pasta.
   */
  codigoAoVivo?: boolean
  /** Prazo do retrato da pasta (padrão 4 s); só as provas mudam. */
  prazoDoRetratoMs?: number
  /** Silêncio máximo na largada (padrão 45 s) e espera entre as tentativas do bloqueio de escrita (padrão 1 s); só as provas mudam. */
  prazoDaLargadaMs?: number
  esperaDoEscritorMs?: number
}

interface EnvioComOrigem {
  texto: string
  de: string
}

/** O "processo" de um cartão Codex em chat. Cabe no lugar do pty: `pid`, `write` (sem efeito), `kill`. */
export class MotorDoCodex implements MotorDeConversa {
  readonly agente = 'codex' as const
  readonly pid: number
  private readonly filho: ChildProcessWithoutNullStreams
  private readonly leitor = new LeitorDoCodex()
  private readonly o: OpcoesDoMotorCodex
  private resto = ''
  private erro = ''
  private saiu = false
  private iniciou = false
  private modo: ModoDePermissao
  private sessao?: string
  private modelo?: string
  private versao?: string
  private rodada = false
  private turno?: string
  private pararAoIniciar = false
  private proximoId = 1
  private respostas = new Map<IdRpc, (r: RespostaRpc | null) => void>()
  /** Pedidos de aprovação do servidor ainda sem resposta: id do texto (o do `PedidoDePermissao`) → id JSON-RPC original. */
  private abertos = new Map<string, IdRpc>()
  private deQuem: EnvioComOrigem[] = []
  private fila: EventoDoChat[] = []
  private relogio: ReturnType<typeof setTimeout> | null = null
  private largada: ReturnType<typeof setTimeout> | null = null
  private inicioDaLargada = 0
  private fechandoEntrada = false
  private readonly aoSaidaFinal: Array<() => void> = []
  private readonly pronto: Promise<boolean>
  /** Retrato da pasta (arquivos de texto) de antes de CADA comando em curso, pelo id do comando (dois comandos ao mesmo tempo não dividem um retrato). Sem entrada = sem retrato válido. */
  private retratos = new Map<string, { retrato: Retrato; tiradoEm: number; truncado: boolean }>()
  /** O último conteúdo solto por arquivo: dois comandos que se sobrepõem não soltam duas vezes a mesma mudança. */
  private soltos = new Map<string, string>()
  /** O último retrato lido, mesmo incompleto: só serve para não reler o que não mudou. */
  private cache: Retrato | null = null
  private get prazoDaLargada(): number {
    return this.o.prazoDaLargadaMs ?? PRAZO_DA_LARGADA
  }
  private get prazoDoRetrato(): number {
    return this.o.prazoDoRetratoMs ?? PRAZO_DO_RETRATO
  }
  private varredura: Promise<void> = Promise.resolve()
  private avisouPastaGrande = false
  /** Linhas do app-server seguradas enquanto o fim de um comando espera o retrato (a ordem dos eventos não muda). */
  private seguro: Promise<void> | null = null
  private atrasadas: string[] = []

  constructor(opcoes: OpcoesDoMotorCodex) {
    this.o = opcoes
    this.modo = opcoes.modo
    this.filho = spawn(opcoes.programa, opcoes.argumentos, { cwd: opcoes.cwd, env: opcoes.env, stdio: 'pipe', windowsHide: true, shell: false })
    this.pid = this.filho.pid ?? 0
    this.filho.stdout.setEncoding('utf8')
    this.filho.stderr.setEncoding('utf8')
    this.filho.stdout.on('data', (pedaco: string) => this.aoChegar(pedaco))
    this.filho.stderr.on('data', (t: string) => {
      this.erro = (this.erro + t).slice(-MAX_STDERR)
    })
    this.filho.stdin.on('error', () => undefined) // EPIPE: o `exit` abaixo avisa
    this.filho.on('error', (e) => {
      this.erro = `${this.erro}\n${e.message}`.slice(-MAX_STDERR)
      this.terminou(null)
    })
    this.filho.on('exit', (codigo) => this.terminou(codigo))
    this.pronto = this.largar()
  }

  // ---------- o que a Sessao e a caixa usam ----------

  write(): void {
    // de propósito vazio: o chat não tem teclado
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

  estado(): EstadoDoChat {
    return {
      situacao: situacaoDoChat(!this.saiu, this.rodada, this.o.pendentes().length),
      modo: this.modo,
      ...(this.sessao ? { sessao: this.sessao } : {}),
      ...(this.modelo ? { modelo: this.modelo } : {}),
      pendentes: [...this.o.pendentes()],
      ...(this.versao ? { versao: this.versao } : {})
    }
  }

  // ---------- largada: initialize → thread ----------

  /** `initialize` → `initialized` → `thread/start` ou `thread/resume`. `false` = não abriu (o processo é morto e o motivo vai no stderr). */
  private async largar(): Promise<boolean> {
    this.inicioDaLargada = Date.now()
    this.armarLargada()
    const inicio = await this.pedir(pedidoInitialize(this.novoId(), this.o.versaoDoApp ?? '0.0.0'))
    if (!inicio || inicio.error) return this.desistir(`O Codex recusou o initialize: ${inicio?.error?.message ?? 'sem resposta'}.`)
    this.versao = versaoDoCodex((inicio.result as { userAgent?: unknown } | undefined)?.userAgent)
    this.escrever(avisoInitialized())
    const modelo = this.o.modelo?.()
    let resposta = await this.pedir(
      this.o.sessao
        ? pedidoThreadResume(this.novoId(), { threadId: this.o.sessao, modelo })
        : pedidoThreadStart(this.novoId(), { cwd: this.o.cwd, modo: this.modo, modelo })
    )
    // o terminal acabou de fechar e o Codex dele ainda segura a thread: o `resume` volta na hora com erro; espera e repete (só o resume)
    for (let n = 0; this.o.sessao && resposta?.error && /active writer/i.test(resposta.error.message ?? '') && n < TENTATIVAS_DO_ESCRITOR && !this.saiu; n++) {
      await new Promise((r) => setTimeout(r, this.o.esperaDoEscritorMs ?? ESPERA_DO_ESCRITOR_MS))
      resposta = await this.pedir(pedidoThreadResume(this.novoId(), { threadId: this.o.sessao, modelo }))
    }
    const ev = resposta && !resposta.error ? iniciouDaThread((resposta.result as { thread?: unknown } | undefined)?.thread, this.versao, this.modo) : null
    if (!ev || ev.tipo !== 'iniciou') {
      return this.desistir(`O Codex não abriu a conversa${this.o.sessao ? ` ${this.o.sessao}` : ''}: ${resposta?.error?.message ?? 'resposta sem thread'}.`)
    }
    if (this.largada) clearTimeout(this.largada)
    this.largada = null
    this.iniciou = true
    this.sessao = ev.sessao ?? this.sessao
    this.modelo = ev.modelo ?? this.modelo
    this.emitir(ev)
    // o protocolo do app-server é experimental (0.172 → 0.177 em 6 dias): versão diferente da medida avisa, sem bloquear
    if (this.versao && this.versao !== CODEX_VERSAO_MEDIDA) {
      this.emitir({ tipo: 'aviso', texto: `O Codex é a versão ${this.versao}; o chat foi testado com a ${CODEX_VERSAO_MEDIDA}. Se algo falhar, abra em terminal.` })
    }
    this.avisarEstado()
    return true
  }

  /** (Re)arma o relógio da largada: `PRAZO_DA_LARGADA` de silêncio, e nunca além do teto desde o começo. */
  private armarLargada(): void {
    if (this.largada) clearTimeout(this.largada)
    const restante = Math.min(this.prazoDaLargada, TETO_DA_LARGADA - (Date.now() - this.inicioDaLargada))
    const segundos = Math.max(1, Math.round(this.prazoDaLargada / 1000))
    this.largada = setTimeout(
      () => this.desistir(`O Codex demorou demais para abrir a conversa (sem resposta por ${segundos} s). O computador pode estar ocupado: tente de novo`),
      Math.max(restante, 1)
    )
    this.largada.unref?.()
  }

  /** A largada falhou: o motivo vira a última linha do stderr (é o que o `terminais.ts` mostra) e o processo morre. */
  private desistir(motivo: string): false {
    this.erro = `${this.erro}\n${motivo}`.slice(-MAX_STDERR)
    if (this.largada) clearTimeout(this.largada)
    this.largada = null
    this.kill()
    return false
  }

  private novoId(): number {
    return this.proximoId++
  }

  // ---------- entrada ----------

  /** Escreve uma mensagem JSON-RPC (uma linha). `false` = o processo não aceita mais. */
  private escrever(mensagem: PedidoRpc | RespostaRpc): boolean {
    if (this.saiu || this.fechandoEntrada || !this.filho.stdin.writable) return false
    try {
      this.filho.stdin.write(`${JSON.stringify(mensagem)}\n`)
      return true
    } catch {
      return false
    }
  }

  /** Pedido com resposta. `null` = o processo saiu antes (ou não deu para escrever). */
  private pedir(pedido: PedidoRpc): Promise<RespostaRpc | null> {
    return new Promise((resolver) => {
      const id = pedido.id as IdRpc
      this.respostas.set(id, resolver)
      if (!this.escrever(pedido)) {
        this.respostas.delete(id)
        resolver(null)
      }
    })
  }

  /**
   * Entrada crua do app: a fila de permissões fala o protocolo do Claude (`control_response`, `set_permission_mode`) e
   * aqui isso é traduzido. `allow` → `accept`; `deny` → `decline`. Nunca `acceptForSession` nem
   * `acceptWithExecpolicyAmendment` (E0.2b). "Aceitar e não perguntar mais" chega como `set_permission_mode`.
   */
  escreverBruto(objeto: unknown): boolean {
    if (!objeto || typeof objeto !== 'object') return false
    const o = objeto as Record<string, unknown>
    if (o.type === 'control_response') {
      const r = o.response as Record<string, unknown> | undefined
      const id = typeof r?.request_id === 'string' ? r.request_id : ''
      const rpc = this.abertos.get(id)
      if (rpc === undefined) return false
      const comportamento = (r?.response as Record<string, unknown> | undefined)?.behavior
      const decisao: DecisaoDoCodex = comportamento === 'allow' ? 'accept' : 'decline'
      if (!this.escrever(respostaDeDecisao(rpc, decisao))) return false
      this.abertos.delete(id)
      return true
    }
    if (o.type === 'control_request') {
      const r = o.request as Record<string, unknown> | undefined
      if (r?.subtype === 'set_permission_mode' && modoValido(r.mode)) {
        this.definirModo(r.mode)
        return !this.saiu
      }
    }
    return false
  }

  /**
   * Manda uma mensagem do usuário (ou um recado de outro agente, com `de`). Turno aberto = `turn/steer` (E0.6); se o turno
   * acabou no meio (erro de id), cai para `turn/start`. Resolve `saiu` quando o app-server aceitou, `incerto` se não
   * respondeu em `prazo` ou recusou (com aviso), `encerrado` se o processo morreu. Não há fila: o Codex junta no turno.
   */
  enviar(texto: string, de?: string, prazo = PRAZO_DO_ENVIO): Promise<ResultadoDoEnvioDoMotor> {
    if (!texto.trim()) return Promise.resolve('incerto')
    if (this.saiu) return Promise.resolve('encerrado')
    this.rodada = true
    this.avisarEstado()
    if (de) this.deQuem.push({ texto, de })
    let acabou = false
    return new Promise((resolver) => {
      const fim = (r: ResultadoDoEnvioDoMotor): void => {
        if (acabou) return
        acabou = true
        clearTimeout(limite)
        resolver(r)
      }
      const limite = setTimeout(() => fim('incerto'), prazo)
      void (async () => {
        const abriu = await this.pronto
        if (!abriu || this.saiu || !this.sessao) return fim('encerrado')
        let resposta: RespostaRpc | null = null
        if (this.turno) {
          resposta = await this.pedir(pedidoTurnSteer(this.novoId(), { threadId: this.sessao, turnId: this.turno, texto }))
          if (resposta?.error) resposta = null // o turno acabou entre a nossa leitura e o pedido: começa outro
        }
        if (!resposta && !this.saiu) {
          resposta = await this.pedir(
            pedidoTurnStart(this.novoId(), { threadId: this.sessao, texto, modo: this.modo, modelo: this.o.modelo?.(), esforco: this.o.esforco?.() })
          )
          const turno = (resposta?.result as { turn?: { id?: unknown } } | undefined)?.turn?.id
          if (typeof turno === 'string') this.abrirTurno(turno)
        }
        if (!resposta) return fim('encerrado')
        if (resposta.error) {
          this.tirarDe(texto)
          if (!this.turno) this.rodada = false
          this.emitir({ tipo: 'aviso', texto: `O Codex recusou a mensagem: ${resposta.error.message ?? 'sem detalhe'}.`, grave: true })
          this.avisarEstado()
          return fim('incerto')
        }
        fim('saiu')
      })()
    })
  }

  private tirarDe(texto: string): void {
    const i = this.deQuem.findIndex((m) => m.texto === texto)
    if (i >= 0) this.deQuem.splice(i, 1)
  }

  /** `turn/interrupt`: o agente para o turno; o texto já escrito fica. Os pedidos abertos quem nega é a fila. */
  interromper(): boolean {
    if (this.saiu || !this.rodada) return false
    if (!this.turno || !this.sessao) {
      this.pararAoIniciar = true // o turno ainda está abrindo: para assim que o app-server disser o id
      return true
    }
    void this.pedir(pedidoTurnInterrupt(this.novoId(), { threadId: this.sessao, turnId: this.turno }))
    return true
  }

  /** O modo vale no PRÓXIMO `turn/start` (trocar no meio do turno não foi medido). Resolve já. */
  mudarModo(modo: ModoDePermissao): Promise<boolean> {
    if (!modoValido(modo) || this.saiu) return Promise.resolve(false)
    this.definirModo(modo)
    return Promise.resolve(true)
  }

  definirModo(modo: ModoDePermissao): void {
    if (modo === this.modo) return
    this.modo = modo
    this.emitir({ tipo: 'modo', modo })
    this.avisarEstado()
  }

  fecharEntrada(): void {
    if (this.fechandoEntrada) return
    this.fechandoEntrada = true
    try {
      this.filho.stdin.end()
    } catch {
      // já fechada
    }
  }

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

  // ---------- saída ----------

  private aoChegar(pedaco: string): void {
    if (this.largada) this.armarLargada() // o app-server falou: está vivo, o prazo da largada recomeça
    const { linhas, resto } = separarLinhas(this.resto, pedaco)
    this.resto = resto.length > MAX_LINHA ? '' : resto
    if (resto.length > MAX_LINHA) this.emitir({ tipo: 'aviso', texto: 'O Codex mandou uma linha enorme e ela foi descartada.' })
    for (const linha of linhas) this.entrar(linha)
  }

  private entrar(linha: string): void {
    if (this.seguro) this.atrasadas.push(linha)
    else this.linha(linha)
  }

  /** Segura as linhas seguintes até `tarefa` acabar, e então as processa em ordem. */
  private segurar(tarefa: () => Promise<void>): void {
    const p = tarefa()
      .catch(() => undefined)
      .then(() => {
        this.seguro = null
        while (this.atrasadas.length && !this.seguro) this.linha(this.atrasadas.shift() as string)
      })
    this.seguro = p
  }

  private linha(linha: string): void {
    let bruto: unknown
    try {
      bruto = JSON.parse(linha)
    } catch {
      return
    }
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return
    const m = bruto as MensagemDoServidor
    const ehMetodo = typeof m.method === 'string'
    // resposta a um pedido nosso
    if (!ehMetodo && m.id !== undefined) {
      const quem = this.respostas.get(m.id)
      if (!quem) return
      this.respostas.delete(m.id)
      quem({ id: m.id, ...(m.result !== undefined ? { result: m.result } : {}), ...(m.error ? { error: m.error } : {}) })
      return
    }
    if (!ehMetodo) return
    // pedido do servidor (tem `id`): aprovação vira cartão; o resto não atendemos e dizemos que não (senão o turno espera para sempre)
    if (m.id !== undefined) {
      if (!PEDIDOS_DE_APROVACAO.includes(m.method as string)) {
        this.escrever(respostaNaoSuportada(m.id))
        return
      }
      this.abertos.set(String(m.id), m.id)
    }
    const comando = this.comandoDoAviso(m)
    if (comando && this.olhaAPasta()) {
      if (comando.fase === 'started') this.tirarRetrato(comando.id)
      else if (comando.id) {
        // fim do comando: espera a pasta e solta o código que ele escreveu ANTES do resultado (as linhas seguintes esperam)
        this.segurar(async () => {
          await this.soltarCodigoDoComando(comando.id)
          this.processar(m)
        })
        return
      }
    }
    this.processar(m)
  }

  private processar(m: MensagemDoServidor): void {
    this.aviso(m)
    for (const ev of this.leitor.lerObjeto(m)) this.tratar(ev)
  }

  // ---------- código ao vivo (retrato da pasta) ----------

  private olhaAPasta(): boolean {
    return this.o.codigoAoVivo !== false && !this.saiu && modoDoCodex(this.modo).sandbox !== 'read-only'
  }

  /** `item/started` ou `item/completed` de um `commandExecution`. */
  private comandoDoAviso(m: MensagemDoServidor): { fase: 'started' | 'completed'; id: string } | null {
    if (m.method !== 'item/started' && m.method !== 'item/completed') return null
    const item = (m.params as { item?: { type?: unknown; id?: unknown } } | undefined)?.item
    if (!item || item.type !== 'commandExecution') return null
    return { fase: m.method === 'item/started' ? 'started' : 'completed', id: typeof item.id === 'string' ? item.id : '' }
  }

  /**
   * Atualiza o retrato (em segundo plano, uma varredura de cada vez): é o "antes" do comando que começou. Tem o MESMO prazo do fim
   * (PRAZO_DO_RETRATO): passou, o retrato fica incompleto e NÃO vale (`retrato = null`: o comando sai sem diff); o que já foi lido
   * fica no `cache` para a próxima varredura andar mais depressa.
   */
  private tirarRetrato(id: string): void {
    this.varredura = this.varredura.then(async () => {
      const tiradoEm = Date.now()
      const limite = tiradoEm + this.prazoDoRetrato
      this.retratos.delete(id)
      try {
        const r = await varrerPasta(this.o.cwd, this.cache, undefined, () => Date.now() > limite)
        this.cache = r.retrato
        const completa = Date.now() <= limite
        if (completa) {
          this.retratos.set(id, { retrato: r.retrato, tiradoEm, truncado: r.truncado })
          this.avisarPastaGrande(r.truncado)
        }
      } catch {
        // sem retrato não há diff; o comando segue
      }
    })
  }

  private avisarPastaGrande(truncado: boolean): void {
    if (!truncado || this.avisouPastaGrande) return
    this.avisouPastaGrande = true
    this.emitir({ tipo: 'aviso', texto: 'A pasta é grande: o código que o Codex escreve só aparece ao vivo para parte dos arquivos.' })
  }

  /**
   * O comando acabou: compara a pasta com o retrato de antes e manda cada arquivo escrito como código ao vivo (arquivo, antigo,
   * conteudo). UM prazo (PRAZO_DO_RETRATO) cobre a espera da varredura do começo E a do fim: passou, o comando sai sem diff e o
   * chat segue (nunca congela por pasta grande ou disco lento).
   */
  private async soltarCodigoDoComando(id: string): Promise<void> {
    const limite = Date.now() + this.prazoDoRetrato
    let vencido: ReturnType<typeof setTimeout> | undefined
    const acabou = await Promise.race([
      this.varredura.then(() => true),
      new Promise<boolean>((resolver) => {
        vencido = setTimeout(() => resolver(false), this.prazoDoRetrato)
      })
    ])
    clearTimeout(vencido)
    const guardado = this.retratos.get(id)
    this.retratos.delete(id)
    const antes = guardado?.retrato
    if (!acabou || !antes || this.saiu) return
    try {
      const r = await varrerPasta(this.o.cwd, antes, undefined, () => Date.now() > limite)
      this.cache = r.retrato
      if (Date.now() > limite) return // incompleto: sem diff (o próximo começo tira o retrato dele)
      this.avisarPastaGrande(r.truncado)
      const mudancas = compararRetratos(antes, r.retrato, guardado.truncado ? { tiradoEm: guardado.tiradoEm } : undefined).filter((m) => this.soltos.get(m.arquivo) !== m.conteudo)
      for (const m of mudancas.slice(0, MAX_MUDANCAS_POR_COMANDO)) this.soltos.set(m.arquivo, m.conteudo)
      for (const [n, mudanca] of mudancas.slice(0, MAX_MUDANCAS_POR_COMANDO).entries()) {
        // 1.9.17 (#449): o `ao-vivo` é só o visor, que some no `fim`; o que fica na conversa (e no histórico) é o cartão "N arquivos
        // mudados", e ele só nasce de uma edição de verdade. Então cada arquivo também vira um Edit/Write (mesmo formato do
        // `apply_patch`: file_path + diff), com id próprio, e o resultado dele logo em seguida.
        const idDoArquivo = `${id}:arquivo-${n + 1}`
        this.emitir({
          tipo: 'ao-vivo',
          id,
          nome: mudanca.antigo === undefined ? 'Write' : 'Edit',
          arquivo: mudanca.arquivo,
          conteudo: mudanca.conteudo,
          ...(mudanca.antigo !== undefined ? { antigo: mudanca.antigo } : {}),
          bytes: mudanca.conteudo.length
        })
        const diff = mudanca.antigo === undefined ? mudanca.conteudo : diffUnificado(mudanca.antigo, mudanca.conteudo)
        if (diff) {
          this.emitir({ tipo: 'ferramenta', id: idDoArquivo, nome: mudanca.antigo === undefined ? 'Write' : 'Edit', entrada: { file_path: mudanca.arquivo, diff, tipo: mudanca.antigo === undefined ? 'add' : 'update' } })
          this.emitir({ tipo: 'resultado', id: idDoArquivo, erro: false, texto: '' })
        }
      }
    } catch {
      // sem diff; o comando segue
    }
  }

  // ---------- histórico da conversa (thread/items/list) ----------

  /**
   * As entradas do histórico da thread deste cartão pelo PRÓPRIO app-server (sem `thread/resume`, nada é gravado na thread).
   * Espera a largada; `null` se o processo não abriu a conversa.
   */
  async lerHistorico(): Promise<ResultadoDasPaginas> {
    const aberto = await this.pronto
    if (!aberto || this.saiu || !this.sessao) return { ok: false, motivo: 'O Codex não está aberto para ler a conversa.' }
    return lerPaginasDoCodex((p) => this.pedir(p), () => this.novoId(), this.sessao)
  }

  /** O que o motor guarda por conta própria de um aviso (o resto o leitor traduz): turno aberto, cota da conta, pedido resolvido por fora. */
  private aviso(m: MensagemDoServidor): void {
    const p = (m.params ?? {}) as Record<string, unknown>
    switch (m.method) {
      case 'turn/started': {
        const id = (p.turn as { id?: unknown } | undefined)?.id
        if (typeof id === 'string') this.abrirTurno(id)
        return
      }
      case 'turn/completed':
        this.turno = undefined
        this.pararAoIniciar = false
        return
      case 'serverRequest/resolved':
        // resolvido por fora (o turno acabou, foi interrompido): não há mais a quem responder
        if (p.requestId !== undefined) {
          this.abertos.delete(String(p.requestId))
          try {
            this.o.aoResolverPedido?.(String(p.requestId))
          } catch {
            // a fila nunca derruba a conversa
          }
          this.avisarEstado()
        }
        return
      case 'account/rateLimits/updated':
        try {
          this.o.aoUso?.('codex', p)
        } catch {
          // o uso da conta nunca derruba a conversa
        }
        return
    }
  }

  private abrirTurno(id: string): void {
    const abriu = !this.rodada
    this.turno = id
    this.rodada = true
    if (abriu) this.avisarEstado()
    if (this.pararAoIniciar && this.sessao) {
      this.pararAoIniciar = false
      void this.pedir(pedidoTurnInterrupt(this.novoId(), { threadId: this.sessao, turnId: id }))
    }
  }

  private tratar(ev: EventoDoChat): void {
    switch (ev.tipo) {
      case 'usuario': {
        this.rodada = true
        const i = this.deQuem.findIndex((m) => separarAviso(m.texto).texto.trim() === ev.texto.trim())
        const m = i >= 0 ? this.deQuem.splice(i, 1)[0] : undefined
        this.emitir(m ? { ...ev, de: m.de } : ev)
        this.avisarEstado()
        return
      }
      case 'permissao':
        this.rodada = true
        this.emitir(ev) // quem recebe põe o pedido na fila antes do estado abaixo ser calculado
        this.avisarEstado()
        return
      case 'fim':
        this.rodada = false
        this.deQuem = []
        this.emitir(ev)
        this.avisarEstado()
        return
      default:
        this.emitir(ev)
    }
  }

  private avisarEstado(): void {
    this.emitir({ tipo: 'estado', estado: this.estado() })
  }

  // ---------- saída em lotes (igual ao MotorDoChat) ----------

  private emitir(ev: EventoDoChat): void {
    if (ev.tipo === 'texto-delta') {
      const ultimo = this.fila[this.fila.length - 1]
      if (ultimo?.tipo === 'texto-delta' && ultimo.bloco === ev.bloco) this.fila[this.fila.length - 1] = { ...ultimo, texto: ultimo.texto + ev.texto }
      else this.fila.push(ev)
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
    for (const ev of this.fila.splice(0)) this.o.aoEvento(ev)
  }

  // ---------- fim ----------

  private terminou(codigo: number | null): void {
    if (this.saiu) return
    // uma linha final (o `turn/completed`) ainda espera o retrato da pasta: o fim só vale depois dela, senão o último evento se perde
    if (this.seguro) {
      void this.seguro.then(() => this.terminou(codigo))
      return
    }
    this.saiu = true
    if (this.largada) clearTimeout(this.largada)
    this.largada = null
    this.descarregar()
    this.rodada = false
    this.turno = undefined
    this.deQuem = []
    for (const quem of this.respostas.values()) quem(null)
    this.respostas.clear()
    this.abertos.clear()
    this.avisarEstado()
    this.o.aoSair(codigo, this.erro.trim(), this.iniciou)
    for (const f of this.aoSaidaFinal.splice(0)) f()
  }
}

// ---------- histórico: páginas de `thread/items/list` ----------

export type ResultadoDasPaginas = { ok: true; entradas: EntradaDoCodex[]; truncado: boolean } | { ok: false; motivo: string }

/**
 * Segue o `nextCursor` do `thread/items/list` até acabar ou até `maxPaginas` (passou: `truncado`). Pede o MAIS NOVO primeiro
 * (`sortDirection: 'desc'`, medido no 0.177.4: sem ele as páginas vêm do mais antigo), então o teto deixa a CAUDA da conversa; quem
 * usa ordena por hora.
 * `pedir` manda um pedido e devolve a resposta (`null` = o processo morreu). Nunca chama `thread/resume`.
 */
export async function lerPaginasDoCodex(
  pedir: (pedido: PedidoRpc) => Promise<RespostaRpc | null>,
  novoId: () => number,
  threadId: string,
  maxPaginas: number = MAX_PAGINAS_DO_CODEX
): Promise<ResultadoDasPaginas> {
  const entradas: EntradaDoCodex[] = []
  let cursor: string | undefined
  for (let n = 0; n < maxPaginas; n++) {
    const r = await pedir(pedidoThreadItemsList(novoId(), { threadId, cursor, limite: PAGINA_DO_CODEX, maisNovoPrimeiro: true }))
    if (!r) return { ok: false, motivo: 'O Codex fechou antes de mandar a conversa.' }
    if (r.error) return { ok: false, motivo: `O Codex não leu a conversa: ${r.error.message ?? 'sem detalhe'}.` }
    const pagina = paginaDeItens(r.result)
    entradas.push(...pagina.entradas)
    if (!pagina.proximo || pagina.proximo === cursor) return { ok: true, entradas, truncado: false }
    cursor = pagina.proximo
  }
  return { ok: true, entradas, truncado: true }
}

/** Os app-servers abertos só para ler a conversa: o app, ao sair, os encerra (`encerrarLeitoresDoCodex`). */
const leitoresAbertos = new Set<ChildProcessWithoutNullStreams>()

/** Encerra já os servidores de leitura que ainda estão abertos (saída do app, durante uma importação). */
export function encerrarLeitoresDoCodex(): void {
  for (const f of [...leitoresAbertos]) {
    try {
      f.kill()
    } catch {
      // já tinha saído
    }
  }
  leitoresAbertos.clear()
}

export interface OpcoesDaLeituraDoHistorico {
  programa: string
  argumentos: string[]
  cwd: string
  env: Record<string, string>
  threadId: string
  versaoDoApp?: string
  /** Tempo total (padrão 60 s; o E0.2 mediu 3,4 s com o servidor frio e 6 s num rollout de 22 MB). */
  prazoMs?: number
}

/**
 * Abre um `codex app-server` SÓ para ler a conversa de uma thread (cartão dormente ou em terminal), pergunta as páginas e
 * fecha. Sem `thread/start` nem `thread/resume`: nada é gravado na thread. Nunca lança: erro vira `{ok:false, motivo}`.
 */
export function lerHistoricoComServidorProprio(o: OpcoesDaLeituraDoHistorico): Promise<ResultadoDasPaginas> {
  return new Promise((resolver) => {
    let filho: ChildProcessWithoutNullStreams
    try {
      filho = spawn(o.programa, o.argumentos, { cwd: o.cwd, env: o.env, stdio: 'pipe', windowsHide: true, shell: false })
    } catch (e) {
      return resolver({ ok: false, motivo: `Não consegui abrir o Codex para ler a conversa: ${e instanceof Error ? e.message : String(e)}` })
    }
    leitoresAbertos.add(filho)
    filho.once('exit', () => leitoresAbertos.delete(filho))
    const respostas = new Map<IdRpc, (r: RespostaRpc | null) => void>()
    let proximo = 1
    let resto = ''
    let acabou = false
    const fechar = (r: ResultadoDasPaginas): void => {
      if (acabou) return
      acabou = true
      clearTimeout(prazo)
      for (const quem of respostas.values()) quem(null)
      respostas.clear()
      try {
        filho.stdin.end() // o app-server sai sozinho quando a entrada fecha
      } catch {
        // já fechada
      }
      const forca = setTimeout(() => filho.kill(), 2000)
      forca.unref?.()
      filho.once('exit', () => clearTimeout(forca))
      resolver(r)
    }
    const prazo = setTimeout(() => fechar({ ok: false, motivo: 'O Codex demorou demais para entregar a conversa.' }), o.prazoMs ?? 60_000)
    prazo.unref?.()
    const escrever = (m: PedidoRpc | RespostaRpc): boolean => {
      try {
        return filho.stdin.writable && filho.stdin.write(`${JSON.stringify(m)}\n`) !== undefined
      } catch {
        return false
      }
    }
    const pedir = (p: PedidoRpc): Promise<RespostaRpc | null> =>
      new Promise((res) => {
        respostas.set(p.id as IdRpc, res)
        if (!escrever(p)) {
          respostas.delete(p.id as IdRpc)
          res(null)
        }
      })
    filho.stdin.on('error', () => undefined)
    filho.stderr.on('data', () => undefined)
    filho.on('error', (e) => fechar({ ok: false, motivo: `Não consegui abrir o Codex para ler a conversa: ${e.message}` }))
    filho.on('exit', () => fechar({ ok: false, motivo: 'O Codex fechou antes de mandar a conversa.' }))
    filho.stdout.setEncoding('utf8')
    filho.stdout.on('data', (pedaco: string) => {
      const { linhas, resto: sobra } = separarLinhas(resto, pedaco)
      resto = sobra.length > MAX_LINHA ? '' : sobra
      for (const linha of linhas) {
        try {
          const m = JSON.parse(linha) as MensagemDoServidor
          if (m && typeof m === 'object' && typeof m.method !== 'string' && m.id !== undefined) {
            const quem = respostas.get(m.id)
            if (quem) {
              respostas.delete(m.id)
              quem({ id: m.id, ...(m.result !== undefined ? { result: m.result } : {}), ...(m.error ? { error: m.error } : {}) })
            }
          } else if (m && typeof m.method === 'string' && m.id !== undefined) {
            // pedido do servidor: aqui ninguém atende
            escrever(respostaNaoSuportada(m.id))
          }
        } catch {
          // linha que não é JSON
        }
      }
    })
    void (async () => {
      const inicio = await pedir(pedidoInitialize(proximo++, o.versaoDoApp ?? '0.0.0'))
      if (!inicio || inicio.error) return fechar({ ok: false, motivo: `O Codex recusou o initialize: ${inicio?.error?.message ?? 'sem resposta'}.` })
      escrever(avisoInitialized())
      fechar(await lerPaginasDoCodex(pedir, () => proximo++, o.threadId))
    })()
  })
}
