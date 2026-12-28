// Trocar a conta do Claude sem perder a conversa (2.0, F1). Contrato: `shared/conta.ts`.
// Fluxo: agentes do Claude livres → `claude auth login` num terminal à vista → conferir com `claude auth status` →
// reabrir os agentes na MESMA conversa (o id fica no cartão) → zerar o uso daquele motor.
// Regras: o Orkester NUNCA abre, copia ou grava credencial (quem entra é o CLI); nunca roda `logout` (sair apaga também os
// logins de MCP); o e-mail fica só neste computador (`conta.json`) e na janela do app: nunca em log, `ork` ou MCP.
// Este arquivo não conhece Electron nem as sessões: o que precisa do mundo vem em `DepsDaTroca` (`terminais.ts` liga).
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { IpcMain } from 'electron'
// Node executa as provas TypeScript direto e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo.
import { CANAIS_CONTA, type CodigoDaConta, type EstadoDaConta, type EstadoDaTroca, type MotivoDaEsperaDaConta, type PreparoDaTroca, type ResultadoDaTrocaDeConta } from '../shared/conta.ts'
import type { MotorDaConta } from '../shared/usoDaConta'

/** O que o `claude auth status` diz; só estes campos saem do JSON dele. */
export interface AuthDoCli {
  logado: boolean
  email?: string
  /** A mesma pessoa pode estar em duas organizações: a identidade é e-mail + organização. Nunca vai à janela. */
  orgId?: string
  orgName?: string
  metodo?: string
}

/** Duas leituras são de contas diferentes? Sem dos dois lados, o campo não decide (nunca inventa uma troca). */
export const outraConta = (a: { email?: string; orgId?: string }, b: { email?: string; orgId?: string }): boolean =>
  !!a.email && !!b.email && (a.email !== b.email || (!!a.orgId && !!b.orgId && a.orgId !== b.orgId))

export interface LoginAberto {
  escrever(dados: string): void
  redimensionar(colunas: number, linhas: number): void
  matar(): void
}

/** O lado do CLI: programa instalado, estado do login e o login à vista. */
export interface CliDaConta {
  temPrograma(): boolean
  /** `null` = não deu para conferir (nunca "deslogado" por falha). */
  lerAuth(): Promise<AuthDoCli | null>
  abrirLogin(aoDados: (dados: string) => void, aoSair: (codigo: number) => void): LoginAberto
}

export interface GuardadoDaConta {
  email?: string
  orgId?: string
  orgName?: string
  /** O usuário já trocou pelo Orkester: os cartões do Claude passam a abrir com `CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG=1`. */
  aceitou?: boolean
}

export interface DepsDaTroca extends CliDaConta {
  /** Nome (nunca o valor) da variável de ambiente que vence o login, se houver. */
  chaveNoAmbiente(): string | undefined
  /** Cartões do Claude com o agente rodando agora. */
  agentes(): Array<{ id: string; nome: string }>
  /** `null` = livre; `sumiu` = não há mais o que reabrir nele. */
  motivoDe(id: string): Promise<MotivoDaEsperaDaConta | 'sumiu' | null>
  temSegundoPlano(id: string): Promise<boolean>
  /** Fecha e reabre o cartão na mesma conversa e só volta com o agente pronto; `false` = não reabriu. */
  reabrir(id: string): Promise<boolean>
  /** Abre os cartões que ficaram esperando (nasceram durante a troca). */
  soltarAberturas(): void
  ler(): GuardadoDaConta
  gravar(g: GuardadoDaConta): void
  /** `dentroDoApp`: a troca foi pelo Orkester (processo de antes dela não conta mais). */
  zerarUso(dentroDoApp: boolean): void
  avisar(estado: EstadoDaConta): void
  avisarDados(dados: string): void
  agora(): number
  esperar(ms: number): Promise<unknown>
}

const PASSO = 800
const UM_POUCO = 30_000
/** Depois do login o `auth status` pode demorar (PC carregado): quantas vezes e de quanto em quanto se tenta. */
const TENTATIVAS_DO_STATUS = 5
const ENTRE_TENTATIVAS = 2000
/** O que se guarda da tela do login para quem abrir a janela depois. */
const TELA_MAXIMA = 64 * 1024
const METODOS_QUE_VENCEM_O_LOGIN = new Set(['oauth_token', 'api_key_helper', 'third_party'])
const VARIAVEIS_QUE_VENCEM_O_LOGIN = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY']

export const chaveQueVenceOLogin = (env: Record<string, string | undefined>): string | undefined => VARIAVEIS_QUE_VENCEM_O_LOGIN.find((v) => !!env[v])

const TEXTO: Record<CodigoDaConta, string> = {
  'motor-sem-troca': 'Ainda não dá para trocar a conta do Codex pelo Orkester.',
  'sem-claude': 'O Claude não está no PATH deste computador.',
  'chave-no-ambiente': 'Há uma chave ou um token no ambiente que vale mais que o login: trocar de conta não mudaria nada. Nada foi alterado.',
  'ja-trocando': 'Já há uma troca de conta em andamento.',
  'mesma-conta': 'Você entrou na mesma conta: nada foi reaberto.',
  'login-falhou': 'O login não terminou. Os agentes seguem como estavam.',
  'trocou-apesar-do-cancelamento': 'Mesmo com o cancelamento ou a falha do login, o computador já está na outra conta: os agentes reabrem nela.',
  'sem-conferencia': 'Não consegui conferir qual conta ficou neste computador. Nenhum cartão foi reaberto: abra o velocímetro e confira o e-mail.',
  cancelada: 'Troca cancelada. Os agentes seguem como estavam.',
  'reabrir-falhou': 'A conta trocou, mas nem todos os cartões reabriram'
}

/** O JSON do `claude auth status` (pode vir com aviso antes). `null` = não é o que se esperava. */
export function lerAuthStatus(texto: string): AuthDoCli | null {
  try {
    const ini = texto.indexOf('{')
    const o: unknown = JSON.parse(texto.slice(ini, texto.lastIndexOf('}') + 1))
    if (ini < 0 || !o || typeof o !== 'object') return null
    const j = o as Record<string, unknown>
    if (typeof j.loggedIn !== 'boolean') return null
    const auth: AuthDoCli = { logado: j.loggedIn }
    if (typeof j.email === 'string' && /^[^\s@]{1,100}@[^\s@]{1,150}$/.test(j.email)) auth.email = j.email
    if (typeof j.authMethod === 'string') auth.metodo = j.authMethod.slice(0, 40)
    if (typeof j.orgId === 'string' && j.orgId) auth.orgId = j.orgId.slice(0, 100)
    if (typeof j.orgName === 'string' && j.orgName.trim()) auth.orgName = j.orgName.trim().slice(0, 120)
    return auth
  } catch {
    return null
  }
}

export interface TrocaDeConta {
  estado(): Promise<EstadoDaConta>
  preparar(motor: MotorDaConta): Promise<PreparoDaTroca>
  trocar(motor: MotorDaConta): Promise<ResultadoDaTrocaDeConta>
  cancelar(motor: MotorDaConta): void
  adiar(motor: MotorDaConta, id: string): void
  /** Confere o `auth status`; se a conta mudou por fora, zera o uso. `forcar` = sem o intervalo de 30 s. */
  observar(forcar?: boolean): Promise<void>
  /** Recados, rotinas e fluxos para este cartão esperam: até o login terminar e, na reabertura, até ELE reabrir. */
  seguraEntrega(agente: string, id?: string): boolean
  /** Processo novo deste motor não nasce agora (até o login terminar). */
  seguraAbertura(agente: string): boolean
  aceitou(): boolean
  tela(): string
  escrever(dados: string): void
  redimensionar(colunas: number, linhas: number): void
  /** O app está saindo: mata o login. */
  encerrar(): void
}

export function criarTrocaDeConta(d: DepsDaTroca): TrocaDeConta {
  let troca: EstadoDaTroca = { motor: 'claude', fase: 'parada', faltam: [] }
  let login: LoginAberto | null = null
  let tela = ''
  let cancelada = false
  let desistirDoLogin: (() => void) | null = null
  let ultimaConferencia = -Infinity
  let conferindo: Promise<void> | null = null
  /** Depois do login o `auth status` não respondeu: o e-mail guardado pode ser o da conta anterior. */
  let naoConferida = false
  let saindo = false
  /** Na reabertura: quem ainda não reabriu. */
  const presos = new Set<string>()
  const adiados = new Set<string>()
  /** O que se diz da reabertura ao fim. */
  let recado: Pick<EstadoDaTroca, 'codigo' | 'aviso' | 'soOrganizacao' | 'adiados'> = {}

  const emCurso = (): boolean => troca.fase === 'esperando' || troca.fase === 'entrando' || troca.fase === 'reabrindo'

  const impedimento = (): CodigoDaConta | undefined => (!d.temPrograma() ? 'sem-claude' : d.chaveNoAmbiente() ? 'chave-no-ambiente' : undefined)

  const contas = (): EstadoDaConta['contas'] => {
    const codigo = impedimento()
    const { email, orgName } = d.ler()
    return [
      { motor: 'claude', ...(email ? { email: naoConferida ? `${email} (não conferido)` : email } : {}), ...(orgName && !naoConferida ? { organizacao: orgName } : {}), podeTrocar: !codigo, ...(codigo ? { codigo, motivo: TEXTO[codigo] } : {}) },
      { motor: 'codex', podeTrocar: false, codigo: 'motor-sem-troca', motivo: TEXTO['motor-sem-troca'] }
    ]
  }
  const foto = (): EstadoDaConta => ({ troca: { ...troca, faltam: [...troca.faltam] }, contas: contas() })

  let ultimoAviso = ''
  const publicar = (nova: Partial<EstadoDaTroca> & { fase: EstadoDaTroca['fase'] }): void => {
    troca = { motor: 'claude', faltam: [], ...nova }
    const agora = foto()
    const texto = JSON.stringify(agora)
    if (texto === ultimoAviso) return
    ultimoAviso = texto
    try {
      d.avisar(agora)
    } catch {
      // a tela some, a troca continua
    }
  }

  const guardar = (auth: AuthDoCli, aceitou: boolean | undefined): void =>
    d.gravar({ ...(auth.email ? { email: auth.email } : {}), ...(auth.orgId ? { orgId: auth.orgId } : {}), ...(auth.orgName ? { orgName: auth.orgName } : {}), ...(aceitou ? { aceitou: true } : {}) })

  /** Guarda a conta vista e zera o uso se é OUTRA. `true` = mudou (ou se soube mais dela). */
  const absorver = (auth: AuthDoCli | null): boolean => {
    if (!auth?.logado || !auth.email) return false
    const eraDuvida = naoConferida
    naoConferida = false
    const g = d.ler()
    if (g.email === auth.email && g.orgId === auth.orgId && g.orgName === auth.orgName) return eraDuvida
    const mudou = outraConta(g, auth)
    guardar(auth, g.aceitou)
    if (mudou) d.zerarUso(false)
    return true
  }

  const observar = (forcar = false): Promise<void> => {
    if (conferindo) return conferindo
    if (emCurso() || !d.temPrograma() || (!forcar && d.agora() - ultimaConferencia < UM_POUCO)) return Promise.resolve()
    ultimaConferencia = d.agora()
    conferindo = d
      .lerAuth()
      .then((auth) => {
        // uma troca começou no meio da conferência: quem decide é ela
        if (!emCurso() && absorver(auth)) publicar({ fase: troca.fase === 'falhou' ? 'parada' : troca.fase })
      })
      .catch(() => undefined)
      .finally(() => (conferindo = null))
    return conferindo
  }

  /** Uma volta pelos pendentes: quem ainda segura e por quê. */
  const olhar = async (pendentes: Array<{ id: string; nome: string }>): Promise<{ livres: Array<{ id: string; nome: string }>; faltam: EstadoDaTroca['faltam']; sumiram: string[] }> => {
    const livres: Array<{ id: string; nome: string }> = []
    const faltam: EstadoDaTroca['faltam'] = []
    const sumiram: string[] = []
    for (const a of pendentes) {
      let motivo: MotivoDaEsperaDaConta | 'sumiu' | null
      try {
        motivo = await d.motivoDe(a.id)
      } catch {
        motivo = 'trabalhando' // na dúvida, espera
      }
      if (motivo === 'sumiu') sumiram.push(a.id)
      else if (motivo) faltam.push({ id: a.id, nome: a.nome, motivo })
      else livres.push(a)
    }
    return { livres, faltam, sumiram }
  }

  /** Só volta `true` com todos livres em duas olhadas seguidas (um recado acabando de ser digitado ainda não virou "trabalhando"). */
  const esperarLivres = async (): Promise<boolean> => {
    for (let seguidas = 0; ; await d.esperar(PASSO)) {
      if (cancelada) return false
      const { faltam } = await olhar(d.agentes())
      if (cancelada) return false
      publicar({ fase: 'esperando', faltam })
      seguidas = faltam.length ? 0 : seguidas + 1
      if (seguidas >= 2) return true
    }
  }

  /** O login à vista: resolve com o código de saída, ou `null` se cancelaram. */
  const entrar = (): Promise<number | null> =>
    new Promise((resolver) => {
      let acabou = false
      const fim = (codigo: number | null): void => {
        if (acabou) return
        acabou = true
        desistirDoLogin = null
        login = null
        resolver(codigo)
      }
      desistirDoLogin = () => {
        const l = login
        fim(null)
        try {
          l?.matar()
        } catch {
          // já tinha saído
        }
      }
      try {
        login = d.abrirLogin(
          (dados) => {
            if (acabou) return
            tela = (tela + dados).slice(-TELA_MAXIMA)
            d.avisarDados(dados)
          },
          (codigo) => fim(codigo)
        )
      } catch {
        fim(1)
      }
    })

  let pendentes: Array<{ id: string; nome: string }> = []
  let faltamAgora: EstadoDaTroca['faltam'] = []
  const publicarReabertura = (): void => publicar({ ...recado, fase: 'reabrindo', faltam: faltamAgora.filter((f) => !adiados.has(f.id)) })

  /** Cada cartão reabre quando ELE está livre, e é solto quando volta pronto; um que demora não segura os outros. */
  const reabrirTodos = async (): Promise<string[]> => {
    const falharam: string[] = []
    const correndo = new Set<string>()
    while (!saindo && (pendentes.length || correndo.size)) {
      // o usuário pode ter começado um turno num cartão durante o login: ele termina antes de reabrir
      const { livres, faltam, sumiram } = await olhar(pendentes)
      const saem = new Set([...sumiram, ...livres.map((a) => a.id)])
      pendentes = pendentes.filter((a) => !saem.has(a.id) && !adiados.has(a.id))
      for (const id of sumiram) presos.delete(id)
      for (const a of livres) {
        if (adiados.has(a.id)) continue
        correndo.add(a.id)
        void d
          .reabrir(a.id)
          .catch(() => false)
          .then((ok) => {
            if (!ok) falharam.push(a.nome)
            correndo.delete(a.id)
            presos.delete(a.id)
          })
      }
      faltamAgora = faltam
      publicarReabertura()
      if (pendentes.length || correndo.size) await d.esperar(PASSO)
    }
    presos.clear()
    return falharam
  }

  /** `null` só depois de várias tentativas sem resposta. */
  const conferirDepoisDoLogin = async (): Promise<AuthDoCli | null> => {
    for (let i = 1; ; i++) {
      const auth = await d.lerAuth().catch(() => null)
      if (auth || i >= TENTATIVAS_DO_STATUS || saindo) return auth
      await d.esperar(ENTRE_TENTATIVAS)
    }
  }

  const terminar = (codigo: CodigoDaConta, erro = TEXTO[codigo]): void => {
    publicar({ fase: 'falhou', codigo, erro })
    d.soltarAberturas()
  }

  const conduzir = async (): Promise<void> => {
    if (conferindo) await conferindo
    const inicio = await d.lerAuth().catch(() => null)
    if (cancelada) return terminar('cancelada')
    if (inicio?.logado && inicio.metodo && METODOS_QUE_VENCEM_O_LOGIN.has(inicio.metodo)) return terminar('chave-no-ambiente')
    absorver(inicio) // trocou por fora antes: o uso já zera aqui, e "antes" é a conta de agora
    if (!(await esperarLivres())) return terminar('cancelada')
    /** A conta de antes; `null` = estava deslogado. Sem conferência, vale o que se guardou. */
    const antes = inicio ? (inicio.logado ? { ...d.ler() } : null) : { ...d.ler() }
    tela = ''
    publicar({ fase: 'entrando' })
    const codigo = await entrar()
    // o app está fechando: nada é reaberto nem aberto, só o estado é solto
    if (saindo) return publicar({ fase: 'parada' })
    const depois = await conferirDepoisDoLogin()
    tela = ''
    if (!depois) {
      // não se sabe qual conta ficou: os números de antes não podem ser mostrados como se fossem dela
      d.zerarUso(false)
      naoConferida = true
      return terminar('sem-conferencia')
    }
    // a verdade é a conta que ficou no computador, não o que o usuário clicou nem o código de saída
    const mudou = depois.logado && (antes === null || outraConta(antes, depois) || (!antes.email && codigo === 0 && !cancelada))
    if (!mudou) {
      absorver(depois)
      if (codigo === null || cancelada) return terminar('cancelada')
      if (codigo !== 0 || !depois.logado) return terminar('login-falhou')
      publicar({ fase: 'parada', codigo: 'mesma-conta', aviso: TEXTO['mesma-conta'] })
      return d.soltarAberturas()
    }
    const soOrganizacao = !!antes?.email && antes.email === depois.email
    const tarde = codigo !== 0 || cancelada
    recado = {
      ...(tarde ? { codigo: 'trocou-apesar-do-cancelamento' as const, aviso: TEXTO['trocou-apesar-do-cancelamento'] } : {}),
      ...(soOrganizacao ? { soOrganizacao: true, aviso: `${tarde ? `${TEXTO['trocou-apesar-do-cancelamento']} ` : ''}Mesmo e-mail, outra organização${depois.orgName ? `: ${depois.orgName}` : ''}.` } : {})
    }
    // os que já rodavam (os que esperavam para nascer já nascem na conta nova)
    pendentes = d.agentes()
    for (const a of pendentes) presos.add(a.id)
    // gravado ANTES de reabrir: é o que põe a variável no ambiente dos cartões, e vale se o app fechar no meio
    guardar(depois, true)
    d.zerarUso(true)
    publicar({ ...recado, fase: 'reabrindo' })
    d.soltarAberturas()
    const falharam = await reabrirTodos()
    if (falharam.length) publicar({ ...recado, fase: 'falhou', codigo: 'reabrir-falhou', erro: `${TEXTO['reabrir-falhou']}: ${falharam.join(', ')}. Use "Abrir de novo" neles.` })
    else publicar({ ...recado, fase: 'parada' })
  }

  const recusa = (codigo: CodigoDaConta): ResultadoDaTrocaDeConta => ({ ok: false, codigo, motivo: TEXTO[codigo] })

  return {
    async estado() {
      await observar()
      return foto()
    },
    async preparar(motor) {
      if (motor !== 'claude') return { ...contas()[1], agentes: [], emSegundoPlano: [] }
      await observar()
      const agentes: PreparoDaTroca['agentes'] = []
      const emSegundoPlano: string[] = []
      for (const a of d.agentes()) {
        const motivo = await d.motivoDe(a.id).catch(() => 'trabalhando' as const)
        if (motivo === 'sumiu') continue
        agentes.push({ id: a.id, nome: a.nome, motivo })
        if (await d.temSegundoPlano(a.id).catch(() => false)) emSegundoPlano.push(a.nome)
      }
      return { ...contas()[0], agentes, emSegundoPlano }
    },
    async trocar(motor) {
      if (motor !== 'claude') return recusa('motor-sem-troca')
      if (emCurso()) return recusa('ja-trocando')
      const codigo = impedimento()
      if (codigo) return recusa(codigo)
      cancelada = false
      presos.clear()
      adiados.clear()
      recado = {}
      faltamAgora = []
      publicar({ fase: 'esperando' }) // a partir daqui as entregas e as aberturas do Claude esperam
      void conduzir().catch(() => terminar('login-falhou'))
      return { ok: true }
    },
    cancelar(motor) {
      if (motor !== 'claude' || (troca.fase !== 'esperando' && troca.fase !== 'entrando')) return
      cancelada = true
      desistirDoLogin?.()
    },
    adiar(motor, id) {
      if (motor !== 'claude' || troca.fase !== 'reabrindo') return
      const a = pendentes.find((p) => p.id === id)
      if (!a) return
      adiados.add(id)
      presos.delete(id)
      pendentes = pendentes.filter((p) => p.id !== id)
      recado = { ...recado, adiados: [...(recado.adiados ?? []), { id, nome: a.nome }] }
      publicarReabertura()
    },
    observar,
    seguraEntrega: (agente, id) => agente === 'claude' && emCurso() && (troca.fase !== 'reabrindo' || (id === undefined ? presos.size > 0 : presos.has(id))),
    seguraAbertura: (agente) => agente === 'claude' && (troca.fase === 'esperando' || troca.fase === 'entrando'),
    aceitou: () => d.ler().aceitou === true,
    tela: () => tela,
    escrever(dados) {
      login?.escrever(dados)
    },
    redimensionar(colunas, linhas) {
      login?.redimensionar(colunas, linhas)
    },
    encerrar() {
      saindo = true
      cancelada = true
      desistirDoLogin?.()
    }
  }
}

// ---------- o CLI de verdade ----------

/** Como chamar o Claude deste computador (ou o de mentira do autoteste: `prefixo` = o script). */
export interface ProgramaDaConta {
  arquivo: string
  prefixo: string[]
}

export interface DepsDoCli {
  programa(): ProgramaDaConta | null
  env(): Record<string, string>
  casa: string
  pty: Pick<typeof import('node-pty'), 'spawn'>
  ptyOpcoes(): object
  /** Mata o processo do login e os filhos dele: fechar o terminal não alcança quem não está preso ao console. */
  matarArvore(pid: number): void
}

export function cliDoClaude(c: DepsDoCli): CliDaConta {
  return {
    temPrograma: () => !!c.programa(),
    lerAuth: () =>
      new Promise((resolver) => {
        const p = c.programa()
        if (!p) return resolver(null)
        // um atalho `.cmd`/`.bat` só roda por um interpretador; os argumentos são fixos
        const script = /\.(cmd|bat)$/i.test(p.arquivo)
        try {
          execFile(script ? `"${p.arquivo}"` : p.arquivo, [...p.prefixo, 'auth', 'status'], { env: c.env(), cwd: c.casa, shell: script, timeout: 15_000, windowsHide: true, maxBuffer: 64 * 1024 }, (_erro, saida) => {
            // deslogado sai com código 1 e o JSON mesmo assim: quem decide é o texto. A saída nunca vai para log.
            resolver(lerAuthStatus(String(saida)))
          })
        } catch {
          resolver(null)
        }
      }),
    abrirLogin(aoDados, aoSair) {
      const p = c.programa()
      if (!p) throw new Error('sem claude')
      const t = c.pty.spawn(p.arquivo, [...p.prefixo, 'auth', 'login'], { name: 'xterm-256color', cols: 100, rows: 30, cwd: c.casa, env: c.env(), ...c.ptyOpcoes() })
      t.onData(aoDados)
      let saiu = false
      t.onExit(({ exitCode }) => {
        saiu = true
        // no Windows o ConPTY de um processo que já saiu só é solto com o `kill`
        try {
          t.kill()
        } catch {
          // já solto
        }
        aoSair(exitCode)
      })
      return {
        escrever: (dados) => t.write(dados),
        redimensionar: (colunas, linhas) => t.resize(colunas, linhas),
        matar: () => {
          if (saiu) return
          c.matarArvore(t.pid) // antes do `kill`: com o pai já morto a árvore não é mais achada
          t.kill()
        }
      }
    }
  }
}

/** O `conta.json`: e-mail e o aceite. Só neste computador, fora do `uso.json` (que a tela do uso e as páginas leem). */
export function guardaDaConta(pasta: string): Pick<DepsDaTroca, 'ler' | 'gravar'> {
  const arquivo = join(pasta, 'conta.json')
  let memoria: GuardadoDaConta | undefined
  return {
    ler() {
      if (memoria) return memoria
      memoria = {}
      try {
        const o: unknown = JSON.parse(readFileSync(arquivo, 'utf8'))
        const c = o && typeof o === 'object' ? (o as { claude?: GuardadoDaConta }).claude : undefined
        if (typeof c?.email === 'string') memoria.email = c.email
        if (typeof c?.orgId === 'string') memoria.orgId = c.orgId
        if (typeof c?.orgName === 'string') memoria.orgName = c.orgName
        if (c?.aceitou === true) memoria.aceitou = true
      } catch {
        // sem arquivo ou estragado: começa do zero
      }
      return memoria
    },
    gravar(g) {
      memoria = g
      const temp = `${arquivo}.${process.pid}.tmp`
      try {
        mkdirSync(pasta, { recursive: true })
        writeFileSync(temp, JSON.stringify({ versao: 1, claude: g }), { encoding: 'utf8', mode: 0o600 })
        renameSync(temp, arquivo)
      } catch {
        try {
          unlinkSync(temp)
        } catch {
          // nada a apagar
        }
      }
    }
  }
}

// ---------- os pedidos que esperam a troca (B1/B2): se o app fechar antes, quem pediu fica sabendo ----------

export interface PedidoNaEspera {
  /** Cartão que vai receber. */
  para: string
  paraNome: string
  /** Cartão que pediu; ausente = o usuário (tela ou MCP). */
  de?: string
  texto: string
}

export interface LivroDePedidos {
  /** Anota; devolve a baixa (chamada quando o pedido é digitado ou o app já avisou o motivo). */
  anotar(p: PedidoNaEspera): () => void
  /** Os que ficaram de uma sessão anterior do app para este cartão (como destino ou como quem pediu); cada um sai uma vez. */
  sobrasDe(id: string): Array<{ pedido: PedidoNaEspera & { quando: number }; como: 'destino' | 'autor' }>
  /** Sobras de cartões que não existem mais: não há onde avisar. */
  limpar(existe: (id: string) => boolean): void
  /** O app está fechando: o que ainda espera fica no disco (os processos morrendo não contam como baixa). */
  congelar(): void
}

/** Depois disto o recado guardado é velho demais para valer um aviso. */
export const VALIDADE_DA_SOBRA = 24 * 60 * 60_000

export function livroDePedidos(pasta: string, agora: () => number = Date.now): LivroDePedidos {
  const arquivo = join(pasta, 'conta-pedidos.json')
  type Sobra = PedidoNaEspera & { quando: number; avisouDestino?: boolean; avisouAutor?: boolean }
  let sobras: Sobra[] = []
  const vivos = new Set<PedidoNaEspera>()
  let fechando = false
  try {
    const o: unknown = JSON.parse(readFileSync(arquivo, 'utf8'))
    if (Array.isArray(o))
      sobras = o.filter((p): p is Sobra => !!p && typeof p.para === 'string' && typeof p.paraNome === 'string' && typeof p.texto === 'string' && typeof p.quando === 'number' && agora() - p.quando < VALIDADE_DA_SOBRA)
  } catch {
    // sem arquivo: nada ficou para trás
  }
  const gravar = (): void => {
    const temp = `${arquivo}.${process.pid}.tmp`
    try {
      mkdirSync(pasta, { recursive: true })
      writeFileSync(temp, JSON.stringify([...sobras, ...vivos]), { encoding: 'utf8', mode: 0o600 })
      renameSync(temp, arquivo)
    } catch {
      try {
        unlinkSync(temp)
      } catch {
        // nada a apagar
      }
    }
  }
  /** Sai quem já não tem a quem avisar; o disco é regravado (também sem as vencidas, descartadas na leitura). */
  const podar = (): void => {
    sobras = sobras.filter((s) => !(s.avisouDestino && (!s.de || s.avisouAutor)))
    gravar()
  }
  if (existsSync(arquivo)) podar()
  return {
    limpar(existe) {
      for (const s of sobras) {
        if (!existe(s.para)) s.avisouDestino = true
        if (s.de && !existe(s.de)) s.avisouAutor = true
      }
      if (sobras.length) podar()
    },
    anotar(p) {
      const meu = { ...p, texto: p.texto.slice(0, 4000), quando: agora() }
      vivos.add(meu)
      gravar()
      return () => {
        if (!fechando && vivos.delete(meu)) gravar()
      }
    },
    congelar() {
      fechando = true
    },
    sobrasDe(id) {
      const achadas: Array<{ pedido: Sobra; como: 'destino' | 'autor' }> = []
      for (const s of sobras) {
        if (s.para === id && !s.avisouDestino) {
          s.avisouDestino = true
          achadas.push({ pedido: s, como: 'destino' })
        }
        if (s.de === id && !s.avisouAutor) {
          s.avisouAutor = true
          achadas.push({ pedido: s, como: 'autor' })
        }
      }
      if (achadas.length) podar()
      return achadas
    }
  }
}

let livro: LivroDePedidos | undefined
export const ligarLivroDePedidos = (pasta: string): LivroDePedidos => (livro = livroDePedidos(pasta))
export const anotarPedidoNaEspera = (p: PedidoNaEspera): (() => void) => livro?.anotar(p) ?? (() => undefined)

// ---------- a janela ----------

export function registrarIpcDaConta(ipc: Pick<IpcMain, 'handle' | 'on'>, t: TrocaDeConta): void {
  const motor = (m: unknown): MotorDaConta => (m === 'codex' ? 'codex' : 'claude')
  const inteiro = (v: unknown, max: number): number | null => (Number.isInteger(v) && (v as number) >= 2 && (v as number) <= max ? (v as number) : null)
  ipc.handle(CANAIS_CONTA.estado, () => t.estado())
  ipc.handle(CANAIS_CONTA.preparar, (_e, m: unknown) => t.preparar(motor(m)))
  ipc.handle(CANAIS_CONTA.trocar, (_e, m: unknown) => (m === 'claude' || m === 'codex' ? t.trocar(m) : { ok: false, codigo: 'motor-sem-troca', motivo: TEXTO['motor-sem-troca'] }))
  ipc.handle(CANAIS_CONTA.cancelar, (_e, m: unknown) => t.cancelar(motor(m)))
  ipc.handle(CANAIS_CONTA.adiar, (_e, m: unknown, id: unknown) => {
    if (typeof id === 'string') t.adiar(motor(m), id)
  })
  ipc.handle(CANAIS_CONTA.tela, () => t.tela())
  ipc.on(CANAIS_CONTA.escrever, (_e, dados: unknown) => {
    if (typeof dados === 'string' && dados.length <= 16 * 1024) t.escrever(dados)
  })
  ipc.on(CANAIS_CONTA.redimensionar, (_e, colunas: unknown, linhas: unknown) => {
    const c = inteiro(colunas, 1000)
    const l = inteiro(linhas, 500)
    if (c && l) t.redimensionar(c, l)
  })
}

// ---------- a instância do app ----------

let doApp: TrocaDeConta | undefined
export function ligarTrocaDeConta(d: DepsDaTroca): TrocaDeConta {
  return (doApp = criarTrocaDeConta(d))
}
export const contaSeguraEntrega = (agente: string, id?: string): boolean => !!doApp?.seguraEntrega(agente, id)
export const contaSeguraAbertura = (agente: string): boolean => !!doApp?.seguraAbertura(agente)
export const aceitouTrocarDeConta = (): boolean => !!doApp?.aceitou()
export const encerrarTrocaDeConta = (): void => {
  livro?.congelar()
  doApp?.encerrar()
}
