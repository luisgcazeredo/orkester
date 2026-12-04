import { app, ipcMain, webContents, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import * as pty from 'node-pty'
import { Terminal as Espelho } from '@xterm/headless'
import { SerializeAddon } from '@xterm/addon-serialize'
import { CANAIS, type EspecTerminal, type RetratoTerminal, type SaidaDoTerminal, PASTA_SUMIDA } from '../shared/api'
import { aplicarModelo, esforcoValido, modeloValido } from '../shared/modelos'
import { sessaoQueFica } from '../shared/quadro/trocar'
import { ambienteDoComando } from './instalarOrk'
import { ofertaDeAtualizacao, resolverOferta } from './codex-regras'
import { AMBIENTE_DO_CLAUDE, juntarLinhasDaTela, tuiDoCodexPronta } from './envio'
import { entradaVazia, FechamentosDeProposito, lerEntradaDoUsuario, type EntradaDoUsuario } from './caixa'
import { donoDe, exigirDono } from './janelas'
import { aguardarPerguntaDeRede, pastaDeRedeEsperando, pastaDeRedeLiberada } from './dados'
import { TEXTO_ESPERA_DA_REDE, avisoDePastaSumida, pastaDoTerminal, pastaQueImpedeOAgente, vagasOcupadas } from '../shared/trocarPasta'

// Cada cartão de terminal é um processo de verdade (ConPTY no Windows). O processo é do app, não da janela:
// trocar de espaço, fechar uma janela ou recarregar não o encerra (decisão do Luís, 28/10/2026); o cartão só
// se liga e se desliga dele. Um espelho (xterm sem tela) acompanha cada processo: é dele que sai o retrato
// para o cartão que se liga de novo e a tela que os agentes leem pelo `ork`.

const AUTOTESTE = process.argv.includes('--autoteste')
/**
 * Teto de processos vivos ao mesmo tempo. Medido em 06/11/2026 com `npm run medir`, neste PC, com shells
 * e o histórico cheio: 8 terminais = 1,0 GB · 20 = 2,1 GB · 50 = 4,5 GB. O custo é ~84 MB por terminal, e
 * **a maior parte não é do app**: o PowerShell em si leva ~74 MB, contra ~12 MB do espelho e do resto.
 * Claude e Codex são processos de Node e pesam mais que um shell, então 32 é o teto com folga numa máquina
 * de 16 GB. Por isso também não adianta encolher o histórico: ele não é o que pesa.
 */
let MAX_TERMINAIS = 32
const MAX_COLUNAS = 1000
const MAX_LINHAS = 500
const MAX_BYTES_POR_ESCRITA = 1024 * 1024
const HISTORICO = 5000
/** Cartão apagado: o processo espera isto antes de morrer (o Ctrl+Z traz o cartão de volta com ele vivo). */
const FOLGA_AO_APAGAR = AUTOTESTE ? 1500 : 10_000
const ID_VALIDO = /^[0-9a-f-]{36}$/i
const AGENTES = new Set(['claude', 'codex', 'shell'])

export interface Sessao {
  id: string
  espacoId: string
  espec: EspecTerminal
  processo: pty.IPty | null
  espelho: Espelho
  serializar: SerializeAddon
  /** Cartões que mostram este terminal. */
  vistas: Set<WebContents>
  /** Passou do teto: o cartão existe, mas o processo só nasce quando abrir vaga. */
  esperandoVaga?: boolean
  /** espera a pergunta da pasta de rede: ainda sem processo, mas já com vaga do teto */
  esperandoRede?: boolean
  /** Modelo/esforço inválido descartado na última sincronização: reaparece na tela se o cartão for reaberto (troca). */
  avisoModelo?: string
  /** Cartões se ligando: a saída fica guardada até o retrato ficar pronto. */
  chegando: Map<WebContents, string[]>
  ultimaSaida: number
  iniciadoEm: number
  /** Número do processo atual (novo a cada `iniciarProcesso`): a marca de fechamento vale só para um processo. */
  geracao: number
  /** Código de saída; null enquanto o processo vive. */
  saiu: SaidaDoTerminal | null
  /** Identifica o terminal no `ork` (vai no ambiente do processo, nunca para a janela). */
  cracha: string
  fim: ReturnType<typeof setTimeout> | null
  /** O que o usuário anda digitando neste cartão: a caixa de entrada não entrega por cima disso. */
  usuario: EntradaDoUsuario
  /** O app digitou o comando de um agente neste processo: se a tela voltar ao prompt do PowerShell, o agente saiu. */
  lancouAgente?: boolean
  /** A pasta gravada no cartão sumiu: o terminal é só um shell na casa e o agente NÃO foi aberto (o cartão conta como parado). */
  pastaSumida?: string
  /** Codex: resolve quando a oferta de atualização foi pulada (ou não veio); a ficha só é olhada depois disso. */
  puloDaAtualizacao?: Promise<void>
}

const sessoes = new Map<string, Sessao>()
/** Cordas de cada espaço (todos os andares), como a janela mandou: a permissão do `ork`. */
const cordas = new Map<string, Array<[string, string]>>()
/** Conversa do Codex descoberta: vai também na resposta do próximo `sincronizar` (o espaço pode estar fechado). */
const descobertas = new Map<string, string>()
const vigiadas = new WeakSet<WebContents>()

function shellPadrao(): { arquivo: string; argumentos: string[] } {
  return process.platform === 'win32'
    ? { arquivo: 'powershell.exe', argumentos: ['-NoLogo'] }
    : { arquivo: process.env.SHELL || '/bin/bash', argumentos: [] }
}

function inteiroEntre(valor: unknown, minimo: number, maximo: number): number | null {
  return Number.isInteger(valor) && (valor as number) >= minimo && (valor as number) <= maximo ? (valor as number) : null
}

function pastaValida(pasta: unknown): string {
  // 1.9.10: pasta de rede sem a confirmação desta sessão não é tocada (o terminal abre na casa)
  return pastaDoTerminal(pasta, { redeLiberada: pastaDeRedeLiberada, ehPasta: pastaExiste, casa: homedir() })
}

const pastaExiste = (p: string): boolean => existsSync(p) && statSync(p).isDirectory()

const pastaClaude = (): string => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
const pastaCodex = (): string => process.env.CODEX_HOME || join(homedir(), '.codex')

/** O Claude grava cada conversa em projects/<pasta do projeto>/<id>.jsonl. */
function conversaDoClaudeExiste(sessao: string): boolean {
  const projetos = join(pastaClaude(), 'projects')
  try {
    return readdirSync(projetos).some((p) => existsSync(join(projetos, p, `${sessao}.jsonl`)))
  } catch {
    return false
  }
}

/**
 * A linha digitada no shell: o comando do preset, retomando a conversa do agente quando há uma.
 * Claude: o id é nosso desde o começo (`--session-id`), e volta com `--resume` depois que a conversa existe.
 * Codex: não deixa escolher o id; ele é descoberto pelo arquivo da conversa e volta com `codex resume`.
 *
 * **O Codex vai sempre com `--no-daemon`.** Sem isso ele entrega o trabalho a um servidor compartilhado que
 * já esteja rodando — e esse servidor guarda o ambiente de quando *ele* nasceu. Medido em 09/11/2026: dois
 * `codex app-server` das 10:51 atendendo cartões abertos às 15:07, e por isso o `ork` do cartão falava com o
 * cano de um app que já tinha morrido (`ENOENT`) e não enxergava o correio, que nem existia àquela hora.
 * Pior que a variável velha: o crachá também é do ambiente, então **todos os cartões seriam o primeiro
 * agente**. Cada cartão é um agente com identidade própria; servidor compartilhado apaga isso.
 */
export function linhaDeComando(espec: EspecTerminal): string {
  // modelo e esforço do cartão entram antes de sessão/retomada: a flag velha do comando sai e a nova fica no lugar
  const comando = aplicarModelo(espec.agente, espec.comando.trim(), espec.modelo, espec.esforco)
  const sessao = espec.sessao && ID_VALIDO.test(espec.sessao) ? espec.sessao : null
  if (espec.agente === 'claude' && sessao && /^claude(\s|$)/i.test(comando)) {
    return `${comando} ${conversaDoClaudeExiste(sessao) ? '--resume' : '--session-id'} ${sessao}`
  }
  if (espec.agente === 'codex' && /^codex(\s|$)/i.test(comando)) {
    const linha = sessao ? comando.replace(/^codex/i, `codex resume ${sessao}`) : comando
    return /--no-daemon\b/.test(linha) ? linha : `${linha} --no-daemon`
  }
  return comando
}

function ambiente(s: Sessao): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [chave, valor] of Object.entries(process.env)) if (valor !== undefined) env[chave] = valor
  // aberto de dentro do Claude Code (desenvolvimento, autoteste): o terminal não herda o modo Node do Electron nem
  // a sessão de fora (id, token de mensagens, "sessão filha" — com ela o Claude do cartão nem grava a conversa)
  for (const chave of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL']) delete env[chave]
  if (env.CLAUDECODE) {
    for (const chave of Object.keys(env)) {
      if (/^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_AGENT_SDK|AI_AGENT$)/.test(chave)) delete env[chave]
    }
  }
  const { pastaBin, variaveis } = ambienteDoComando(s)
  const chavePath = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
  env[chavePath] = `${pastaBin}${delimiter}${env[chavePath] ?? ''}`
  // a sugestão de próxima mensagem ("fantasma") no campo do Claude embaralha a leitura do campo; desligada só no
  // ambiente do cartão, sem tocar no ~/.claude do usuário
  const doAgente = s.espec.agente === 'claude' ? AMBIENTE_DO_CLAUDE : {}
  return { ...env, ...variaveis, ...doAgente, TERM: 'xterm-256color', COLORTERM: 'truecolor' }
}

function avisarVistas(s: Sessao, canal: string, valor: unknown): void {
  for (const vista of s.vistas) if (!vista.isDestroyed()) vista.send(canal, s.id, valor)
}

function iniciarProcesso(s: Sessao): void {
  // 1.9.10: terminal com pasta de rede cuja pergunta ainda está aberta ESPERA a resposta (não é pasta inexistente)
  if (pastaDeRedeEsperando(s.espec.pasta)) {
    if (s.esperandoRede) return
    // 1.9.10: a espera conta no teto (a vaga já é dela quando a resposta chega) e diz o que espera, em vez de ficar muda
    s.esperandoRede = true
    const aviso = `[2m— ${TEXTO_ESPERA_DA_REDE} —[0m
`
    s.espelho.write(aviso)
    avisarVistas(s, CANAIS.dados, aviso)
    void aguardarPerguntaDeRede(s.espec.pasta).then(() => {
      if (!s.esperandoRede) return
      s.esperandoRede = false
      if (sessoes.get(s.id) !== s || s.processo || s.esperandoVaga) {
        darVagaAosQueEsperam() // a sessão saiu enquanto esperava: a vaga é de outro
        return
      }
      s.espelho.reset()
      s.espelho.clear()
      avisarVistas(s, CANAIS.dados, '[2J[H')
      iniciarProcesso(s)
    })
    return
  }
  // pasta do cartão sumida (ou de rede não liberada): nem o agente nem o shell abrem — nunca roda na casa. Sem processo,
  // ninguém limpa a tela depois do aviso (um shell novo apagava o que escrevíamos antes do 1º prompt). O cartão fica
  // parado, com o aviso na tela e o "Abrir de novo", que confere a pasta outra vez.
  const sumida = pastaQueImpedeOAgente(s.espec.agente, s.espec.pasta, { redeLiberada: pastaDeRedeLiberada, ehPasta: pastaExiste })
  s.pastaSumida = sumida ?? undefined
  if (sumida) {
    s.processo = null
    s.cracha = ''
    s.saiu = PASTA_SUMIDA
    escreverAviso(s, `\x1b[33m— ${avisoDePastaSumida(sumida, app.getLocale().toLowerCase().startsWith('en') ? 'en' : 'pt')} —\x1b[0m\r\n`)
    avisarVistas(s, CANAIS.saida, s.saiu)
    return
  }
  const { arquivo, argumentos } = shellPadrao()
  // crachá novo a cada processo; o de um processo que saiu deixa de valer
  s.cracha = randomBytes(24).toString('hex')
  s.geracao = ++geracoes
  fechamentos.nasceu(s.id)
  const processo = pty.spawn(arquivo, argumentos, {
    name: 'xterm-256color',
    cols: s.espelho.cols,
    rows: s.espelho.rows,
    cwd: pastaValida(s.espec.pasta),
    env: ambiente(s),
    useConpty: true
  })
  s.processo = processo
  s.saiu = null
  s.usuario = entradaVazia()
  s.iniciadoEm = s.ultimaSaida = Date.now()
  processo.onData((dados) => {
    if (s.processo !== processo) return
    s.ultimaSaida = Date.now()
    s.espelho.write(dados)
    for (const fila of s.chegando.values()) fila.push(dados)
    avisarVistas(s, CANAIS.dados, dados)
  })
  processo.onExit(({ exitCode }) => {
    if (s.processo !== processo) return
    s.processo = null
    s.saiu = exitCode
    s.cracha = ''
    avisarVistas(s, CANAIS.saida, exitCode)
  })
  // no autoteste não abre Claude nem Codex de verdade (gastaria a conta), a não ser na checagem opcional
  // ORK_AGENTES_DE_VERDADE, e só nos que ela abre pelo `ork`
  const deVerdade = !AUTOTESTE || s.espec.agente === 'shell' || (!!process.env.ORK_AGENTES_DE_VERDADE && !!s.espec.criadoPor)
  const linha = deVerdade ? linhaDeComando(s.espec) : ''
  s.lancouAgente = !!linha && s.espec.agente !== 'shell'
  s.puloDaAtualizacao = undefined
  if (linha) processo.write(`${linha}\r`)
  if (s.espec.agente === 'codex' && !s.espec.sessao) vigiarConversaDoCodex(s, processo)
  if (deVerdade && s.espec.agente === 'codex') s.puloDaAtualizacao = vigiarAtualizacaoDoCodex(s, processo)
}

function criarSessao(espacoId: string, espec: EspecTerminal, aviso?: string): Sessao {
  const espelho = new Espelho({ cols: 100, rows: 28, scrollback: HISTORICO, allowProposedApi: true })
  const serializar = new SerializeAddon()
  espelho.loadAddon(serializar as unknown as Parameters<Espelho['loadAddon']>[0])
  const s: Sessao = {
    id: espec.id,
    espacoId,
    espec,
    processo: null,
    espelho,
    serializar,
    vistas: new Set(),
    chegando: new Map(),
    ultimaSaida: 0,
    iniciadoEm: 0,
    geracao: 0,
    saiu: null,
    cracha: '',
    fim: null,
    usuario: entradaVazia()
  }
  fechamentos.nasceu(s.id)
  sessoes.set(s.id, s)
  if (aviso) escreverAviso(s, aviso)
  if (vagasOcupadas(sessoes.values()) >= MAX_TERMINAIS) porNaFila(s)
  else iniciarProcesso(s)
  return s
}

// ---------- o teto, sem falhar calado ----------

const processosVivos = (): number => [...sessoes.values()].filter((s) => s.processo).length

/**
 * Passou do teto: o cartão abre mesmo assim, mas em vez de ficar mudo (o que acontecia antes — o terminal
 * simplesmente não nascia e ninguém dizia por quê) ele escreve o motivo na própria tela e espera a vaga.
 */
function porNaFila(s: Sessao): void {
  s.esperandoVaga = true
  const aviso =
    `\x1b[2m— ${MAX_TERMINAIS} terminais já estão abertos, que é o limite deste app.\r\n` +
    `  Este aqui começa assim que algum fechar. —\x1b[0m\r\n`
  s.espelho.write(aviso)
  avisarVistas(s, CANAIS.dados, aviso)
}

/** Abriu vaga (alguém fechou): o primeiro da fila começa. */
function darVagaAosQueEsperam(): void {
  for (const s of sessoes.values()) {
    if (vagasOcupadas(sessoes.values()) >= MAX_TERMINAIS) return
    if (!s.esperandoVaga) continue
    s.esperandoVaga = false
    s.espelho.reset()
    s.espelho.clear()
    avisarVistas(s, CANAIS.dados, '\x1b[2J\x1b[H')
    iniciarProcesso(s)
  }
}

/**
 * Processos fechados de propósito (todo `encerrar` é pedido: `ork fechar`, MCP, botão, espaço apagado); o processo
 * que morre sozinho não passa por aqui. A marca é do processo (geração), não do id: ver `FechamentosDeProposito`.
 */
let geracoes = 0
const fechamentos = new FechamentosDeProposito()
/** Marca antes de pedir à janela; devolve o desfazer, para quando o fechamento for recusado ou falhar. */
export function marcarFechamento(id: string): () => void {
  const geracao = sessoes.get(id)?.geracao ?? 0
  fechamentos.marcar(id, geracao)
  return () => fechamentos.desmarcar(id, geracao)
}
export const fechadoDeProposito = (id: string): boolean => fechamentos.vale(id, sessoes.get(id)?.geracao)

function encerrar(id: string): void {
  const s = sessoes.get(id)
  if (!s) return
  fechamentos.marcar(id, s.geracao)
  sessoes.delete(id)
  if (s.fim) clearTimeout(s.fim)
  const processo = s.processo
  s.processo = null
  try {
    processo?.kill()
  } catch {
    // já tinha saído
  }
  s.espelho.dispose()
  darVagaAosQueEsperam()
}

// ---------- conversa do Codex ----------

function primeiraLinha(caminho: string): { type?: string; payload?: Record<string, unknown> } | null {
  const pedaco = Buffer.alloc(64 * 1024)
  let arquivo: number | null = null
  try {
    arquivo = openSync(caminho, 'r')
    const lidos = readSync(arquivo, pedaco, 0, pedaco.length, 0)
    const texto = pedaco.subarray(0, lidos).toString('utf8')
    const fim = texto.indexOf('\n')
    return JSON.parse(fim < 0 ? texto : texto.slice(0, fim))
  } catch {
    return null
  } finally {
    if (arquivo !== null) closeSync(arquivo)
  }
}

const pastaDoDia = (d: Date): string =>
  join(String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'))

/** A conversa nova do Codex aberta nesta pasta depois que o processo começou, que nenhum outro cartão pegou. */
function procurarConversaDoCodex(s: Sessao): string | null {
  const emUso = new Set([...sessoes.values()].map((x) => x.espec.sessao))
  const pasta = resolve(s.espec.pasta).toLowerCase()
  for (const dia of new Set([pastaDoDia(new Date(s.iniciadoEm)), pastaDoDia(new Date())])) {
    const diretorio = join(pastaCodex(), 'sessions', dia)
    let arquivos: string[]
    try {
      arquivos = readdirSync(diretorio).filter((a) => a.startsWith('rollout-') && a.endsWith('.jsonl'))
    } catch {
      continue
    }
    for (const nome of arquivos.sort()) {
      const caminho = join(diretorio, nome)
      try {
        if (statSync(caminho).birthtimeMs < s.iniciadoEm - 2000) continue
      } catch {
        continue
      }
      const meta = primeiraLinha(caminho)
      const p = meta?.payload
      if (meta?.type !== 'session_meta' || !p || typeof p.id !== 'string' || !ID_VALIDO.test(p.id) || emUso.has(p.id)) continue
      if (p.source === 'exec' || typeof p.cwd !== 'string' || resolve(p.cwd).toLowerCase() !== pasta) continue
      return p.id
    }
  }
  return null
}

/**
 * A oferta de atualização que o Codex mostra ao abrir (1.5.1): o app responde "pular" sozinho, sem gravar nada no
 * `config.toml` dele. Olha só os primeiros 40 s do processo e responde **uma vez** (`resolverOferta`): Esc, que o
 * rodapé da própria oferta diz ser "skip"; sem isso, lê onde está o cursor e só aperta Enter com "Skip" marcado — do
 * outro lado do Enter está instalar. Não bateu com o que se esperava: não faz nada, e a pergunta fica para o usuário.
 */
function vigiarAtualizacaoDoCodex(s: Sessao, processo: pty.IPty): Promise<void> {
  // Resolve quando não há mais o que esperar: oferta respondida, TUI já pronta (a oferta vem antes dela e não volta),
  // processo trocado ou 40 s. `aguardarPronto` espera esta promessa antes de olhar a ficha (1.5.3): o pulo nunca
  // corre em paralelo com a espera de pronto, e colar na oferta instala o Codex.
  return new Promise<void>((fim) => {
    const olhar = async (): Promise<void> => {
      if (sessoes.get(s.id) !== s || s.processo !== processo) return fim()
      if (Date.now() - s.iniciadoEm > 40_000) return fim()
      let tela: string
      try {
        tela = await telaDe(s, 20)
      } catch {
        return fim() // sem tela não há o que pular, e quem espera a promessa não pode ficar pendurado
      }
      if (ofertaDeAtualizacao(tela)) {
        await resolverOferta({
          tela: () => telaDe(s, 20),
          escrever: (dados) => processo.write(dados),
          esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
          vivo: () => sessoes.get(s.id) === s && s.processo === processo
        })
        return fim()
      }
      if (tuiDoCodexPronta(tela)) return fim()
      setTimeout(() => void olhar(), 500)
    }
    setTimeout(() => void olhar(), 500)
  })
}

/** O Codex só cria o arquivo da conversa depois da primeira mensagem: procura a cada 5 s, por até 30 min. */
function vigiarConversaDoCodex(s: Sessao, processo: pty.IPty): void {
  const tentar = (): void => {
    if (sessoes.get(s.id) !== s || s.processo !== processo || s.espec.sessao) return
    const achada = procurarConversaDoCodex(s)
    if (achada) return anotarSessao(s, achada)
    if (Date.now() - s.iniciadoEm < 30 * 60_000) setTimeout(tentar, 5000)
  }
  setTimeout(tentar, 5000)
}

function anotarSessao(s: Sessao, sessao: string): void {
  s.espec = { ...s.espec, sessao }
  descobertas.set(s.id, sessao)
  const dono = donoDe(s.espacoId)
  const janela = dono !== undefined ? webContents.fromId(dono) : undefined
  if (janela && !janela.isDestroyed()) janela.send(CANAIS.sessao, s.id, sessao)
}

// ---------- janelas ----------

function especValida(e: unknown): e is EspecTerminal {
  const x = e as EspecTerminal
  return (
    !!x &&
    typeof x.id === 'string' &&
    ID_VALIDO.test(x.id) &&
    typeof x.nome === 'string' &&
    x.nome.length <= 200 &&
    AGENTES.has(x.agente) &&
    typeof x.comando === 'string' &&
    x.comando.length <= 2000 &&
    !/[\r\n]/.test(x.comando) &&
    typeof x.pasta === 'string' &&
    (x.sessao === undefined || (typeof x.sessao === 'string' && ID_VALIDO.test(x.sessao))) &&
    (x.criadoPor === undefined || (typeof x.criadoPor === 'string' && ID_VALIDO.test(x.criadoPor))) &&
    // modelo e esforço inválidos não derrubam o cartão: `limparModelo` tira só esses campos (e avisa)
    (x.modelo === undefined || typeof x.modelo === 'string') &&
    (x.esforco === undefined || typeof x.esforco === 'string')
  )
}

/**
 * Modelo e esforço viram texto digitado no shell: só o que passa no filtro entra. O que não passa (quadro editado à
 * mão) sai da espec, o cartão abre sem isso, e o aviso diz o que foi descartado.
 */
export function limparModelo(espec: EspecTerminal): { espec: EspecTerminal; aviso?: string } {
  const ruim: string[] = []
  const { modelo, esforco, ...resto } = espec
  const limpa: EspecTerminal = { ...resto }
  if (modelo !== undefined) {
    if (modeloValido(modelo)) limpa.modelo = modelo
    else ruim.push('modelo')
  }
  if (esforco !== undefined) {
    if (esforcoValido(esforco)) limpa.esforco = esforco
    else ruim.push('esforço')
  }
  if (!ruim.length) return { espec: limpa }
  return { espec: limpa, aviso: `\x1b[33m— o ${ruim.join(' e o ')} deste cartão não é válido (quadro editado à mão?); abri sem ${ruim.length > 1 ? 'eles' : 'ele'}. —\x1b[0m\r\n` }
}

function escreverAviso(s: Sessao, aviso: string): void {
  s.espelho.write(aviso)
  avisarVistas(s, CANAIS.dados, aviso)
}

/** Só a janela dona do espaço do terminal mexe nele. */
function daJanelaDona(evento: IpcMainEvent | IpcMainInvokeEvent, id: unknown): Sessao | undefined {
  const s = typeof id === 'string' ? sessoes.get(id) : undefined
  return s && donoDe(s.espacoId) === evento.sender.id ? s : undefined
}

/** Janela fechou, recarregou ou caiu: deixa de receber a saída. Os processos continuam. */
function vigiar(janela: WebContents): void {
  if (vigiadas.has(janela)) return
  vigiadas.add(janela)
  const soltar = (): void => {
    for (const s of sessoes.values()) {
      s.vistas.delete(janela)
      s.chegando.delete(janela)
    }
  }
  // `did-navigate` (efetivada), não `did-start-navigation`: navegação cancelada no `will-navigate` deixa a página onde estava
  janela.on('did-navigate', soltar)
  // página de erro efetivada emite `did-fail-load` (quadro principal), não `did-navigate`; ERR_ABORTED não emite
  janela.on('did-fail-load', (_e, _codigo, _texto, _url, principal) => {
    if (principal) soltar()
  })
  janela.on('render-process-gone', soltar)
  janela.once('destroyed', soltar)
}

export function registrarTerminais(): void {
  ipcMain.handle(CANAIS.sincronizar, (evento, espacoId: unknown, lista: unknown, ligacoes: unknown) => {
    if (typeof espacoId !== 'string' || !Array.isArray(lista) || !Array.isArray(ligacoes)) throw new Error('sincronização inválida')
    exigirDono(evento, espacoId)
    const especs = lista.filter(especValida)
    const ids = new Set(especs.map((e) => e.id))
    for (const bruta of especs) {
      const { espec, aviso } = limparModelo(bruta)
      const s = sessoes.get(espec.id)
      // o mesmo id em outro espaço (não deveria acontecer): não mexe no de lá
      if (s && s.espacoId !== espacoId) continue
      if (s) {
        if (s.fim) clearTimeout(s.fim)
        s.fim = null
        const sessao = sessaoQueFica(espec, s.espec)
        // trocou de agente (M-ORK-27): a conversa descoberta do agente que saiu não volta para a janela na resposta
        if (!sessao) descobertas.delete(espec.id)
        s.espec = { ...espec, sessao }
        s.avisoModelo = aviso
      } else {
        const nova = criarSessao(espacoId, espec, aviso)
        nova.avisoModelo = aviso
      }
    }
    darVagaAosQueEsperam()
    for (const s of sessoes.values()) {
      if (s.espacoId === espacoId && !ids.has(s.id) && !s.fim) s.fim = setTimeout(() => encerrar(s.id), FOLGA_AO_APAGAR)
    }
    cordas.set(
      espacoId,
      ligacoes.filter((c): c is [string, string] => Array.isArray(c) && c.length === 2 && c.every((x) => typeof x === 'string'))
    )
    const resposta: Record<string, string> = {}
    for (const id of ids) {
      const sessao = descobertas.get(id)
      if (sessao) resposta[id] = sessao
      descobertas.delete(id)
    }
    return resposta
  })

  ipcMain.handle(CANAIS.ligar, async (evento, id: unknown): Promise<RetratoTerminal | null> => {
    const s = daJanelaDona(evento, id)
    if (!s) return null
    const janela = evento.sender
    vigiar(janela)
    s.vistas.delete(janela)
    s.chegando.set(janela, [])
    // o retrato sai depois que o espelho processou tudo o que já chegou; o que chegar depois vai na fila
    const retrato = await new Promise<string>((r) => s.espelho.write('', () => r(s.serializar.serialize({ scrollback: 2000 }))))
    const fila = s.chegando.get(janela) ?? []
    s.chegando.delete(janela)
    if (janela.isDestroyed() || sessoes.get(s.id) !== s) return null
    s.vistas.add(janela)
    return { retrato: retrato + fila.join(''), colunas: s.espelho.cols, linhas: s.espelho.rows, saiu: s.saiu }
  })

  ipcMain.on(CANAIS.desligar, (evento, id: unknown) => {
    const s = typeof id === 'string' ? sessoes.get(id) : undefined
    s?.vistas.delete(evento.sender)
    s?.chegando.delete(evento.sender)
  })

  ipcMain.on(CANAIS.escrever, (evento, id: unknown, dados: unknown) => {
    if (typeof dados !== 'string' || dados.length > MAX_BYTES_POR_ESCRITA) return
    const s = daJanelaDona(evento, id)
    if (!s?.processo) return
    // tudo o que vem da janela é o usuário (teclado, colagem, anexar caminho) ou resposta automática do
    // terminal, que `lerEntradaDoUsuario` separa: a caixa de entrada não entrega por cima do que ele escreve
    s.usuario = lerEntradaDoUsuario(s.usuario, dados, Date.now())
    s.processo.write(dados)
  })

  ipcMain.on(CANAIS.redimensionar, (evento, id: unknown, colunas: unknown, linhas: unknown) => {
    const c = inteiroEntre(colunas, 2, MAX_COLUNAS)
    const l = inteiroEntre(linhas, 1, MAX_LINHAS)
    const s = daJanelaDona(evento, id)
    if (!s || !c || !l || (c === s.espelho.cols && l === s.espelho.rows)) return
    s.processo?.resize(c, l)
    s.espelho.resize(c, l)
  })

  // troca de agente no mesmo cartão: o processo antigo sai e o novo entra com a espec que já chegou pelo
  // `sincronizar`. A tela é zerada porque o que estava escrito nela era a conversa de outro agente.
  ipcMain.on(CANAIS.trocar, (evento, id: unknown) => {
    const s = daJanelaDona(evento, id)
    if (!s) return
    const processo = s.processo
    s.processo = null
    try {
      processo?.kill()
    } catch {
      // já tinha saído
    }
    s.espelho.reset()
    s.espelho.clear()
    const aviso = `\x1b[2m— trocado para ${s.espec.nome}: ${s.espec.agente} —\x1b[0m\r\n`
    s.espelho.write(aviso)
    avisarVistas(s, CANAIS.dados, `\x1b[2J\x1b[H${aviso}`)
    if (s.avisoModelo) escreverAviso(s, s.avisoModelo)
    iniciarProcesso(s)
  })

  // devolve se o processo abriu (false = a pasta do cartão ainda sumiu: segue parado, com o aviso)
  ipcMain.handle(CANAIS.reiniciar, (evento, id: unknown): boolean => {
    const s = daJanelaDona(evento, id)
    if (!s || s.processo) return false
    s.espelho.write('\r\n\x1b[2m— reaberto —\x1b[0m\r\n')
    avisarVistas(s, CANAIS.dados, '\r\n\x1b[2m— reaberto —\x1b[0m\r\n')
    iniciarProcesso(s)
    return !!s.processo
  })
}

// ---------- para o `ork` (comandos.ts) ----------

export const sessaoPorCracha = (cracha: unknown): Sessao | undefined =>
  typeof cracha === 'string' && cracha ? [...sessoes.values()].find((s) => s.processo && s.cracha === cracha) : undefined

export const sessaoPorId = (id: string): Sessao | undefined => sessoes.get(id)

export const sessoesDoEspaco = (espacoId: string): Sessao[] => [...sessoes.values()].filter((s) => s.espacoId === espacoId && !s.fim)

/** A autoria atravessa espaços: quem abriu o cartão continua sendo responsável por ele; só o limite conta a folga do Ctrl+Z. */
export const sessoesCriadasPor = (criador: string): Sessao[] =>
  [...sessoes.values()].filter((s) => !s.fim && s.espec.criadoPor === criador)

export const cordasDoEspaco = (espacoId: string): Array<[string, string]> => cordas.get(espacoId) ?? []

/**
 * As últimas `linhas` escritas, terminando na última com texto. A área à mostra costuma ter o fim em branco
 * (um terminal recém-aberto só tem o prompt lá em cima): contar de baixo traria só linhas vazias.
 */
export function telaDe(s: Sessao, linhas = 50): Promise<string> {
  return new Promise((r) =>
    s.espelho.write('', () => {
      const buffer = s.espelho.buffer.active
      // sem cortar o fim: uma linha larga continua na seguinte (isWrapped) e o corte comeria o espaço entre
      // as palavras; a sobra em branco sai no fim, de uma vez
      const cru = (y: number): string => buffer.getLine(y)?.translateToString(false) ?? ''
      let fim = buffer.baseY + s.espelho.rows
      while (fim > 0 && !cru(fim - 1).trim()) fim--
      const crua: Array<{ texto: string; continuacao: boolean }> = []
      for (let y = Math.max(0, fim - linhas); y < fim; y++) crua.push({ texto: cru(y), continuacao: !!buffer.getLine(y)?.isWrapped })
      // a linha do campo (❯) vem marcada como continuação da régua: `juntarLinhasDaTela` não a esconde dentro dela
      const saida = juntarLinhasDaTela(crua)
      r(saida.map((l) => l.replace(/\s+$/, '')).join('\n'))
    })
  )
}

export function escreverNoProcesso(s: Sessao, dados: string): void {
  s.processo?.write(dados)
}

/** O app do terminal pediu colagem entre marcas (ESC[200~ … ESC[201~): texto com várias linhas não vira vários Enter. */
export const aceitaColagem = (s: Sessao): boolean => s.espelho.modes.bracketedPasteMode

/** Espera o `sincronizar` da janela criar o processo de um cartão novo. */
export async function esperarSessao(id: string, ms: number): Promise<Sessao | undefined> {
  for (const limite = Date.now() + ms; Date.now() < limite; await new Promise((r) => setTimeout(r, 50))) {
    const s = sessoes.get(id)
    if (s?.processo) return s
  }
  return undefined
}

export const encerrarAgora = encerrar

/** O usuário disse, pelo selo do cartão, que o campo está limpo: a caixa pode entregar. */
export function esquecerRascunho(id: string): void {
  const s = sessoes.get(id)
  if (s) s.usuario = entradaVazia()
}

export function encerrarDoEspaco(espacoId: string): void {
  for (const s of [...sessoes.values()]) if (s.espacoId === espacoId) encerrar(s.id)
  cordas.delete(espacoId)
}

export function encerrarTodos(): void {
  // os pids antes de encerrar: depois do `encerrar` a sessão já não tem processo para perguntar
  const pids = [...sessoes.values()].flatMap((s) => (s.processo?.pid ? [s.processo.pid] : []))
  for (const id of [...sessoes.keys()]) encerrar(id)
  matarArvores(pids)
}

/**
 * Mata a árvore de processos de cada terminal, de verdade e agora.
 *
 * O `kill()` do node-pty no Windows **não é síncrono**: o que de fato encerra o shell acontece depois de um
 * `fork` interno, e ninguém espera por isso. Na saída do app — ainda mais com o prazo duro de 5 s em
 * `index.ts` — o processo principal morre antes, e o que fica rodando é o que mais importa: as árvores de
 * Node do `claude`/`codex` e os servidores MCP que elas abriram. O próprio node-pty documenta o sintoma
 * ("node servers in particular seem to become detached and remain running"). Encontrado na revisão de
 * 10/11/2026.
 *
 * `taskkill /T` resolve pela raiz: mata o shell e tudo o que desceu dele. Só Windows, que é onde o app roda;
 * em outro sistema o kill do node-pty basta.
 */
function matarArvores(pids: number[]): void {
  if (process.platform !== 'win32' || !pids.length) return
  try {
    execFileSync('taskkill', ['/F', '/T', ...pids.flatMap((pid) => ['/PID', String(pid)])], {
      timeout: 4000,
      windowsHide: true,
      stdio: 'ignore'
    })
  } catch {
    // processo que já saiu faz o taskkill devolver erro: é o resultado que queríamos
  }
}

/**
 * Só para a medição de memória (`npm run medir`): abre `quantos` shells de verdade, sem janela nenhuma.
 * Devolve os pids dos processos, para a medição somar a árvore de cada um.
 */
export function abrirTerminaisDeMedicao(quantos: number): number[] {
  const pids: number[] = []
  for (let i = 0; i < quantos; i++) {
    const s = criarSessao('medicao', {
      id: randomUUID(),
      nome: `Medição ${i + 1}`,
      agente: 'shell',
      comando: '',
      pasta: homedir()
    })
    if (s.processo) pids.push(s.processo.pid)
  }
  return pids
}

/** A medição precisa escrever nos terminais todos de uma vez. */
export function todasAsSessoes(): Sessao[] {
  return [...sessoes.values()]
}

/** Só o autoteste mexe no teto: baixá-lo é a única forma de provar a fila sem abrir 32 processos. */
export function tetoDeTerminaisNoTeste(novo: number): void {
  if (!AUTOTESTE) return
  MAX_TERMINAIS = novo
  darVagaAosQueEsperam()
}

/** Terminais com processo de verdade rodando agora (o teto conta estes, não cartões). */
export function terminaisVivos(): number {
  return processosVivos()
}
