// Uso da conta (1.9.16, frente B): quanto da cota de 5 h e da semana cada conta já gastou. Contrato: `shared/usoDaConta.ts`.
// Fontes (decisão do Luís, 14/12: NENHUM processo escondido e periódico):
//  - Claude: o `rate_limit_event` do stream das conversas em chat (`anotarUso('claude', bruto)`, chamado pelo `MotorDoChat`);
//  - Codex: o `account/rateLimits/updated` dos cartões em chat (`anotarUso('codex', bruto)`) e o ÚLTIMO `token_count` com
//    `rate_limits` nas sessões em `~/.codex/sessions` (SÓ LEITURA; cobre o Codex de terminal), lido ao abrir o app e ao abrir
//    o painel (no máximo 1 vez por minuto). Do arquivo sai só o `rate_limits`: nenhum texto de conversa é guardado nem copiado.
// O último número de cada conta fica em `~/.orkester/uso.json` (sem id de conta, sem e-mail). Sem dado = "não sei", nunca 0 %.
// 2.0: a conta pode trocar (pelo Orkester ou por fora, com `/login`). Os números de duas contas nunca se misturam:
// `zerar` apaga o motor, grava `valeDesde` (leitura mais velha é ignorada) e guarda as janelas da conta que saiu (`antigas`:
// um processo que ainda não percebeu a troca continua mandando as mesmas horas de reset, e é ignorado).
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { open, readdir, stat } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { IpcMain } from 'electron'
// Node executa as provas TypeScript direto e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo.
import { ARQUIVO_DA_STATUSLINE, CANAIS_USO, chaveDaJanela, doCodex, doEventoDoClaude, doStatusline, type EstadoDoUso, type JanelaDeUso, type JanelaDoUso, type MotorDaConta, type UsoDaConta } from '../shared/usoDaConta.ts'

const UM_MINUTO = 60_000
/** Quanto do FIM de cada sessão do Codex se lê procurando o último `token_count` (o arquivo pode ter dezenas de MB). */
const CAUDA = 512 * 1024
/** Quantas sessões, das mais novas, se olham até achar um `token_count` com `rate_limits`. */
const SESSOES_OLHADAS = 6
const MOTORES: MotorDaConta[] = ['claude', 'codex']
/** Na mesma conta a hora de reset de uma janela não muda; a diferença tolerada entre duas fontes. */
const FOLGA_DO_RESET = 90_000

interface Antiga {
  chave: string
  reseta: number
}

const mesmoReset = (a: number, b: number): boolean => Math.abs(a - b) <= FOLGA_DO_RESET

const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

// ---------- as sessões do Codex (só leitura) ----------

/** Quantos dias (pastas AAAA/MM/DD que existem, das mais novas) e quantos arquivos entram na escolha por mtime. */
const DIAS_OLHADOS = 7
const TETO_DE_ARQUIVOS = 300

/**
 * Os `rollout-*.jsonl` mais recentemente ATUALIZADOS de `<raiz>/AAAA/MM/DD/`, do mais novo ao mais velho. A ordem é o mtime, não o
 * nome: uma sessão iniciada ontem e retomada agora mantém o caminho de ontem mas é a mais nova de verdade. Assíncrono (não trava o
 * principal) e com limite: só as pastas dos `dias` dias mais novos e no máximo `teto` arquivos (os de nome mais novo) recebem `stat`.
 */
export async function sessoesDoCodexMaisNovas(raiz: string, quantas: number = SESSOES_OLHADAS, dias: number = DIAS_OLHADOS, teto: number = TETO_DE_ARQUIVOS): Promise<string[]> {
  const nomes = async (pasta: string, ehNumero: RegExp): Promise<string[]> => {
    try {
      return (await readdir(pasta)).filter((n) => ehNumero.test(n)).sort().reverse()
    } catch {
      return []
    }
  }
  const candidatos: string[] = []
  let diasVistos = 0
  fim: for (const a of await nomes(raiz, /^\d{4}$/)) {
    for (const m of await nomes(join(raiz, a), /^\d{2}$/)) {
      for (const d of await nomes(join(raiz, a, m), /^\d{2}$/)) {
        if (diasVistos++ >= dias) break fim
        const pasta = join(raiz, a, m, d)
        for (const arq of await nomes(pasta, /^rollout-.*\.jsonl$/)) {
          if (candidatos.length >= teto) break fim
          candidatos.push(join(pasta, arq))
        }
      }
    }
  }
  const comData: Array<{ caminho: string; mtime: number }> = []
  for (const caminho of candidatos) {
    try {
      comData.push({ caminho, mtime: (await stat(caminho)).mtimeMs })
    } catch {
      // sumiu no meio: ignora
    }
  }
  return comData.sort((x, y) => y.mtime - x.mtime).slice(0, quantas).map((x) => x.caminho)
}

/**
 * O último `token_count` com `rate_limits` do arquivo (lendo só o fim). Devolve SÓ o `rate_limits` e o instante dele: o
 * `timestamp` da linha ou, se não houver um válido, a hora do arquivo (mtime); nunca "agora". `null` se não há.
 */
export async function ultimoRateLimitsDoArquivo(caminho: string): Promise<{ rateLimits: Record<string, unknown>; em: number } | null> {
  let fh: Awaited<ReturnType<typeof open>> | undefined
  try {
    fh = await open(caminho, 'r')
    const { size: tamanho, mtimeMs } = await fh.stat()
    const inicio = Math.max(0, tamanho - CAUDA)
    const buf = Buffer.alloc(tamanho - inicio)
    await fh.read(buf, 0, buf.length, inicio)
    const linhas = buf.toString('utf8').split('\n')
    if (inicio > 0) linhas.shift() // a primeira pode estar cortada ao meio
    for (let i = linhas.length - 1; i >= 0; i--) {
      const l = linhas[i]
      if (!l.includes('token_count') || !l.includes('rate_limits')) continue
      try {
        const o: unknown = JSON.parse(l)
        if (!ehObjeto(o) || o.type !== 'event_msg' || !ehObjeto(o.payload) || o.payload.type !== 'token_count') continue
        if (!ehObjeto(o.payload.rate_limits)) continue
        const t = typeof o.timestamp === 'string' ? Date.parse(o.timestamp) : NaN
        return { rateLimits: o.payload.rate_limits, em: Number.isFinite(t) ? t : mtimeMs }
      } catch {
        // linha quebrada: tenta a anterior
      }
    }
    return null
  } catch {
    return null
  } finally {
    await fh?.close().catch(() => undefined)
  }
}

/** O uso do Codex lido das sessões (a mais nova que tiver `rate_limits`), ou `null` ("não sei"). */
export async function usoDoCodexDasSessoes(raiz: string, agora: number): Promise<UsoDaConta | null> {
  for (const arquivo of await sessoesDoCodexMaisNovas(raiz)) {
    const l = await ultimoRateLimitsDoArquivo(arquivo)
    if (!l) continue
    const uso = doCodex(l.rateLimits, 'sessao', Math.min(l.em, agora))
    if (uso) return uso
  }
  return null
}


// ---------- o estado ----------

/** Tira o que já zerou (a janela cuja hora de resetar passou deixa de ser um número verdadeiro) e as contas sem janela. */
export function semVencidas(uso: EstadoDoUso, agora: number): EstadoDoUso {
  const saida: EstadoDoUso = []
  for (const u of uso) {
    const janelas = u.janelas.filter((j) => j.reseta === undefined || j.reseta > agora)
    if (janelas.length > 0 || u.naoSeAplica?.length) saida.push({ ...u, janelas })
  }
  return saida
}

/**
 * Junta duas leituras da mesma conta: para cada janela vence a leitura MAIS NOVA (`em`; empate = a nova). As outras ficam.
 * `naoSeAplica` = o que alguma das duas confirmou, menos a janela que a leitura vencedora trouxe (um `five_hour` que chega
 * depois tira a 5 h da lista).
 */
export function juntar(velho: UsoDaConta | undefined, novo: UsoDaConta): UsoDaConta {
  if (!velho) return novo
  const [a, b] = novo.em >= velho.em ? [velho, novo] : [novo, velho] // b = a mais nova
  const porChave = new Map<string, JanelaDeUso>()
  for (const j of a.janelas) porChave.set(chaveDaJanela(j), j)
  for (const j of b.janelas) porChave.set(chaveDaJanela(j), j)
  const janelas = [...porChave.values()]
  const presentes = new Set<JanelaDoUso>(janelas.map((j) => j.janela))
  const nao = [...new Set([...(a.naoSeAplica ?? []), ...(b.naoSeAplica ?? [])])].filter((j) => !presentes.has(j))
  const saida: UsoDaConta = { ...b, janelas, plano: b.plano ?? a.plano }
  if (nao.length) saida.naoSeAplica = nao
  else delete saida.naoSeAplica
  return saida
}

/** Relê o `uso.json` com desconfiança: só os campos conhecidos, no formato certo. */
export function sanearUso(bruto: unknown): UsoDaConta | null {
  if (!ehObjeto(bruto) || !MOTORES.includes(bruto.motor as MotorDaConta) || !Array.isArray(bruto.janelas)) return null
  if (typeof bruto.em !== 'number' || !Number.isFinite(bruto.em)) return null
  const fonte = bruto.fonte === 'app-server' || bruto.fonte === 'sessao' || bruto.fonte === 'statusline' ? bruto.fonte : 'chat'
  const janelas: JanelaDeUso[] = []
  for (const j of bruto.janelas) {
    if (!ehObjeto(j) || (j.janela !== '5h' && j.janela !== 'semana')) continue
    if (typeof j.usado !== 'number' || !Number.isFinite(j.usado) || j.usado < 0 || j.usado > 100) continue // fora da faixa = "não sei"
    const nova: JanelaDeUso = { janela: j.janela, usado: j.usado }
    if (typeof j.reseta === 'number' && Number.isFinite(j.reseta)) nova.reseta = j.reseta
    if (typeof j.modelo === 'string' && /^[A-Za-z0-9._-]{1,40}$/.test(j.modelo)) nova.modelo = j.modelo
    janelas.push(nova)
  }
  const nao: JanelaDoUso[] = Array.isArray(bruto.naoSeAplica) ? [...new Set((bruto.naoSeAplica as unknown[]).filter((j): j is JanelaDoUso => j === '5h' || j === 'semana'))].filter((j) => !janelas.some((x) => x.janela === j)) : []
  if (janelas.length === 0 && nao.length === 0) return null
  const uso: UsoDaConta = { motor: bruto.motor as MotorDaConta, janelas, em: bruto.em, fonte }
  if (nao.length) uso.naoSeAplica = nao
  if (typeof bruto.plano === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(bruto.plano)) uso.plano = bruto.plano
  return uso
}

export interface DepsDoUso {
  /** Onde mora o `uso.json`; `undefined` = não guarda (autoteste sem pasta). */
  arquivo?: string
  /** O `statusline-claude.json` que o script da statusline grava; `undefined` = não lê. */
  arquivoDaStatusline?: string
  /** A pasta `sessions` do Codex; `undefined` = não lê (autoteste: não mexe no que é da máquina). */
  sessoesDoCodex?: string
  agora(): number
  /** Avisa as janelas abertas que o estado mudou. */
  avisar(estado: EstadoDoUso): void
  /**
   * 2.0: confere (pelo `auth status`) se a conta mudou e, se mudou, chama `zerar`. Pedido só quando uma leitura do Claude
   * traz outra hora de reset para uma janela que ainda não venceu, o sinal barato de outra conta. Ausente = junta direto.
   */
  conferirConta?(motor: MotorDaConta): Promise<void>
}

export interface Uso {
  /** `nascidoEm`: quando o processo que manda abriu (só o chat sabe): o de antes da troca é ignorado. */
  anotar(motor: MotorDaConta, bruto: unknown, nascidoEm?: number): void
  /** O que se sabe agora (sem as janelas que já zeraram). */
  estado(): EstadoDoUso
  /** Lê o Codex das sessões; no máximo 1 vez por minuto. `true` = leu de fato. */
  lerSessoes(): Promise<boolean>
  /** Lê o arquivo da statusline do Claude (barato, sem limite de frequência). `true` = achou uma leitura válida. */
  lerStatusline(): boolean
  /** 2.0: a conta deste motor mudou: o que se sabia não vale mais, nem leitura anterior a agora. */
  zerar(motor: MotorDaConta, dentroDoApp?: boolean): void
}

export function criarUso(d: DepsDoUso): Uso {
  const contas = new Map<MotorDaConta, UsoDaConta>()
  let ultimaLeitura = -Infinity
  let ultimoGravado = ''
  const valeDesde = new Map<MotorDaConta, number>()
  const antigas = new Map<MotorDaConta, Antiga[]>()
  const emConferencia = new Set<string>()
  /** Troca feita pelo app: processo aberto antes disto ainda fala pela conta antiga (memória: reabrir o app fecha todos). */
  const nascidoDesde = new Map<MotorDaConta, number>()

  if (d.arquivo) {
    try {
      const lido: unknown = JSON.parse(readFileSync(d.arquivo, 'utf8'))
      const lista = ehObjeto(lido) && Array.isArray(lido.uso) ? lido.uso : []
      for (const item of lista) {
        const u = sanearUso(item)
        if (u) contas.set(u.motor, u)
      }
      for (const m of MOTORES) {
        const desde = ehObjeto(lido) && ehObjeto(lido.valeDesde) ? lido.valeDesde[m] : undefined
        if (typeof desde === 'number' && Number.isFinite(desde)) valeDesde.set(m, desde)
        const velhas = ehObjeto(lido) && ehObjeto(lido.antigas) ? lido.antigas[m] : undefined
        if (Array.isArray(velhas)) antigas.set(m, velhas.filter((a): a is Antiga => ehObjeto(a) && typeof a.chave === 'string' && typeof a.reseta === 'number'))
      }
    } catch {
      // sem arquivo ou estragado: começa vazio ("não sei")
    }
  }

  const estado = (): EstadoDoUso => semVencidas(MOTORES.flatMap((m) => (contas.has(m) ? [contas.get(m)!] : [])), d.agora())

  const marcas = (): object => (valeDesde.size ? { valeDesde: Object.fromEntries(valeDesde), antigas: Object.fromEntries(antigas) } : {})
  const retrato = (atual: EstadoDoUso): string => JSON.stringify([atual, marcas()])

  const depoisDeMudar = (): void => {
    const atual = estado()
    const texto = retrato(atual)
    if (texto === ultimoGravado) return
    ultimoGravado = texto
    if (d.arquivo) {
      try {
        mkdirSync(join(d.arquivo, '..'), { recursive: true })
        const temp = `${d.arquivo}.${process.pid}.tmp`
        try {
          writeFileSync(temp, JSON.stringify({ versao: 1, uso: atual, ...marcas() }, null, 2), 'utf8')
          renameSync(temp, d.arquivo)
        } catch (e) {
          try {
            unlinkSync(temp)
          } catch {
            // nada a apagar
          }
          throw e
        }
      } catch {
        // sem disco: o número vale até fechar o app
      }
    }
    try {
      d.avisar(atual)
    } catch {
      // a tela some, o uso continua
    }
  }

  ultimoGravado = retrato(estado())

  const juntarEAvisar = (novo: UsoDaConta): void => {
    const antes = JSON.stringify(contas.get(novo.motor))
    contas.set(novo.motor, juntar(contas.get(novo.motor), novo))
    if (JSON.stringify(contas.get(novo.motor)) !== antes) depoisDeMudar()
  }

  /** Os números da conta que saiu: todas as janelas com hora batem com as dela. */
  const daContaAntiga = (novo: UsoDaConta): boolean => {
    const velhas = (antigas.get(novo.motor) ?? []).filter((a) => a.reseta > d.agora())
    const comHora = novo.janelas.filter((j) => j.reseta !== undefined)
    return comHora.length > 0 && comHora.every((j) => velhas.some((a) => a.chave === chaveDaJanela(j) && mesmoReset(a.reseta, j.reseta!)))
  }

  const receber = (novo: UsoDaConta): void => {
    if (novo.em < (valeDesde.get(novo.motor) ?? 0) || daContaAntiga(novo)) return
    const guardadas = contas.get(novo.motor)?.janelas ?? []
    // hora de reset que não se conhecia (outra hora, ou janela nova), mesmo que a guardada daquela janela já tenha vencido
    const conhecidas = guardadas.some((g) => g.reseta !== undefined)
    const outroReset = conhecidas ? novo.janelas.find((j) => j.reseta !== undefined && !guardadas.some((g) => chaveDaJanela(g) === chaveDaJanela(j) && g.reseta !== undefined && mesmoReset(g.reseta, j.reseta!))) : undefined
    if (novo.motor !== 'claude' || !outroReset || !d.conferirConta) return juntarEAvisar(novo)
    // a leitura espera a conferência: se a conta mudou, `zerar` já rodou e ela entra sozinha; senão, junta como sempre
    const chave = `${chaveDaJanela(outroReset)}|${outroReset.reseta}`
    if (emConferencia.has(chave)) return
    emConferencia.add(chave)
    void d
      .conferirConta(novo.motor)
      .catch(() => undefined)
      .then(() => {
        emConferencia.delete(chave)
        if (!daContaAntiga(novo)) juntarEAvisar(novo)
      })
  }

  return {
    zerar(motor, dentroDoApp) {
      if (dentroDoApp) nascidoDesde.set(motor, d.agora())
      const saiu = (contas.get(motor)?.janelas ?? []).filter((j) => j.reseta !== undefined && j.reseta > d.agora())
      antigas.set(motor, saiu.map((j) => ({ chave: chaveDaJanela(j), reseta: j.reseta! })))
      contas.delete(motor)
      valeDesde.set(motor, d.agora())
      depoisDeMudar()
    },
    anotar(motor, bruto, nascidoEm) {
      try {
        if (nascidoEm !== undefined && nascidoEm < (nascidoDesde.get(motor) ?? 0)) return
        const novo = motor === 'claude' ? doEventoDoClaude(bruto, undefined, d.agora()) : motor === 'codex' ? doCodex(bruto, 'chat', d.agora()) : null
        if (!novo) return
        receber(novo)
      } catch {
        // nunca derruba quem chamou
      }
    },
    estado,
    lerStatusline() {
      if (!d.arquivoDaStatusline) return false
      try {
        const bruto: unknown = JSON.parse(readFileSync(d.arquivoDaStatusline, 'utf8').replace(/^\uFEFF/, ''))
        const agora = d.agora()
        const gravadoEm = ehObjeto(bruto) && typeof bruto.em === 'number' && Number.isFinite(bruto.em) ? bruto.em : statSync(d.arquivoDaStatusline).mtimeMs
        const novo = doStatusline(bruto, Math.min(gravadoEm, agora))
        if (!novo) return false
        receber(novo)
        return true
      } catch {
        return false // sem arquivo, estragado ou sem permissão: fica o que havia
      }
    },
    async lerSessoes() {
      if (!d.sessoesDoCodex || d.agora() - ultimaLeitura < UM_MINUTO) return false
      ultimaLeitura = d.agora()
      try {
        const lido = await usoDoCodexDasSessoes(d.sessoesDoCodex, d.agora())
        const atual = contas.get('codex')
        // o que o chat acabou de dizer é mais novo que a sessão do terminal: não pisa por cima
        if (lido && lido.em >= (valeDesde.get('codex') ?? 0) && (!atual || lido.em > atual.em)) {
          contas.set('codex', juntar(atual, lido))
          depoisDeMudar()
        }
      } catch {
        // sem sessões legíveis: fica o que havia
      }
      return true
    }
  }
}

// ---------- a instância do app ----------

/** Onde o script da statusline grava: `<dados do Orkester>/uso/statusline-claude.json`. */
export const caminhoDaStatusline = (raiz: string = process.env.ORK_DADOS || join(homedir(), '.orkester')): string => join(raiz, 'uso', ARQUIVO_DA_STATUSLINE)

function depsReais(): DepsDoUso {
  const autoteste = process.argv.includes('--autoteste')
  const raiz = autoteste ? join(tmpdir(), 'orkester-autoteste') : process.env.ORK_DADOS || join(homedir(), '.orkester')
  const casaDoCodex = process.env.CODEX_HOME || join(homedir(), '.codex')
  const sessoes = join(casaDoCodex, 'sessions')
  return {
    arquivo: join(raiz, 'uso.json'),
    arquivoDaStatusline: autoteste ? undefined : caminhoDaStatusline(raiz),
    sessoesDoCodex: !autoteste && existsSync(sessoes) ? sessoes : undefined,
    agora: () => Date.now(),
    conferirConta: (motor) => (motor === 'claude' && conferirClaude ? conferirClaude(true) : Promise.resolve()),
    avisar: (estado) => {
      void import('electron').then(({ BrowserWindow }) => {
        for (const j of BrowserWindow.getAllWindows()) if (!j.isDestroyed()) j.webContents.send(CANAIS_USO.mudou, estado)
      })
    }
  }
}

let instancia: Uso | undefined
let conferirClaude: ((forcar: boolean) => Promise<void>) | undefined

/** 2.0: quem sabe conferir a conta do Claude (`trocaDeConta`, ligado pelo `terminais.ts`). */
export function ligarConferenciaDaConta(conferir: (forcar: boolean) => Promise<void>): void {
  conferirClaude = conferir
}

/** 2.0: a conta deste motor mudou. */
export const zerarUsoDaConta = (motor: MotorDaConta, dentroDoApp: boolean): void => doApp().zerar(motor, dentroDoApp)
const doApp = (): Uso => (instancia ??= criarUso(depsReais()))

/**
 * Quem sabe o uso entrega o bruto aqui: o `MotorDoChat` com o `rate_limit_event` do Claude, o `MotorDoCodex` com o
 * `account/rateLimits/updated`. Nunca lança e nunca bloqueia (fonte desconhecida = ignora).
 */
export function anotarUso(motor: MotorDaConta, bruto: unknown, nascidoEm?: number): void {
  try {
    doApp().anotar(motor, bruto, nascidoEm)
  } catch {
    // nunca derruba a conversa
  }
}

/** `uso:ler` (o argumento `true` relê o Codex das sessões, no máx. 1 por minuto). Ao registrar, já lê as sessões uma vez (abrir o app). */
export function registrarUsoDaConta(ipc: Pick<IpcMain, 'handle'>): void {
  ipc.handle(CANAIS_USO.ler, async (_evento, atualizar?: unknown): Promise<EstadoDoUso> => {
    const uso = doApp()
    // abrir o painel é um momento barato de ver se a conta mudou por fora (no máx. 1 vez a cada 30 s)
    if (atualizar === true) await conferirClaude?.(false)
    uso.lerStatusline()
    if (atualizar === true) await uso.lerSessoes()
    return uso.estado()
  })
  doApp().lerStatusline()
  void doApp().lerSessoes()
}
