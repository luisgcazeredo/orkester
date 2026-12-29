import { app, BrowserWindow, ipcMain, webContents, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { chatDepoisDaTroca } from './trocaDoChat.puro'
import { eventoDeTurno, idSemRollout } from './sessaoDoCodex.puro'
import { randomBytes, randomUUID } from 'node:crypto'
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import * as pty from 'node-pty'
import { acompanharSaida } from './saidaDosPty'
import { Terminal as Espelho } from '@xterm/headless'
import { SerializeAddon } from '@xterm/addon-serialize'
import { CANAIS, CANAIS_CHAT, type EspecTerminal, type RetratoTerminal, type SaidaDoTerminal, PASTA_SUMIDA } from '../shared/api'
import { antesDoPedido, trocaSoAjustaModelo, trocaSoGravaEspec } from './trocaDoCartao.puro'
import { argumentosDoChat, comModoDePermissao, ehMotorDeConversa, modoDoCartao, modoValido, motorDoCartao, motorValido, transcricao, type DisponibilidadeDoChat, type EstadoDoChat, type EventoDoChat, type ModoDePermissao, type MotorDoCartao, type ProcessoDoCartao, type QuandoTrocar, type ResultadoDaTroca, type ItemDoRetrato, type MotorDeConversa, type RetratoDoChat, type ResultadoDoHistoricoDoCodex } from '../shared/chat'
import { aplicarModelo, esforcoValido, modeloEfetivo, modeloValido } from '../shared/modelos'
import { sessaoQueFica } from '../shared/quadro/trocar'
import { ambienteDoComando } from './instalarOrk'
import { sistema } from './so/index'
import { ordenarPorHora } from './ordemDoHistorico.puro'
import { ofertaDeAtualizacao, resolverOferta } from './codex-regras'
import { AMBIENTE_DO_CLAUDE, agenteSaiuParaOShell, emSegundoPlano, juntarLinhasDaTela, tuiDoCodexPronta } from './envio'
import { entradaVazia, FechamentosDeProposito, lerEntradaDoUsuario, type EntradaDoUsuario } from './caixa'
import { donoDe, exigirDono } from './janelas'
import { PASTA_DADOS, aguardarPerguntaDeRede, idsDosEspacos, lerEspacoSalvo, pastaDeRedeEsperando, pastaDeRedeLiberada } from './dados'
import { deveDormir, marcaDeDormente, parouNoMeio, TEXTO_PAROU_AQUI } from './conversaDormente'
import { acaoDoEvento, anotarAcao, esquecerAcao } from './ultimaAcao'
import { comAviso, devolverAviso, ehComandoDeBarra, esquecerAvisos, ligarPublicador, tomarAviso } from './avisoDoTime'
import { planosComTerminais } from '../shared/planos'
import { MAX_ITENS_DO_RETRATO, criarHistorico, esquecerLeituraDoClaude, historicoCompletoAsync } from './historicoDoChat'
import { contarDoTerminal, mesclarHistorico, type ItemDoHistorico } from '../shared/historicoDoClaude'
import { itensDoCodex } from '../shared/historicoDoCodex'
import { ate, fecharChat, fecharTerminal, MOTIVO_RASCUNHO, vigiarTroca } from './trocaDeMotor'
import { MotorDoChat } from './motorChat'
import { MotorDoCodex, encerrarLeitoresDoCodex, lerHistoricoComServidorProprio } from './motorCodex'
import { confiancaDoCodex, NOTA_PASTA_FORA_DA_LISTA_DO_CODEX, programaDoCodex, type ProgramaDoCodex } from './codexLocal'
import { anotarUso, ligarConferenciaDaConta, zerarUsoDaConta } from './usoDaConta'
import { aceitouTrocarDeConta, chaveQueVenceOLogin, cliDoClaude, contaSeguraAbertura, encerrarTrocaDeConta, guardaDaConta, ligarLivroDePedidos, ligarTrocaDeConta, registrarIpcDaConta, type LivroDePedidos } from './trocaDeConta'
import { CANAIS_CONTA, type MotivoDaEsperaDaConta } from '../shared/conta'
import { depsReaisDaStatusline, linhaDeTerminalComStatusline } from './statuslineDoClaude'
import { criarPermissoesDoChat } from './permissoesDoChatLigacao'
import { chatDe, definirTrocadorDeMotor, depsDaCaixaEmChat, registrarChat, tirarChat, type PonteDoChat } from './chatDoCartao'
import { programaNoPath } from './andaresGit'
import { destinoDaEscrita, LIMITE_DA_SUBIDA_MS, agenteSubindo } from './teclasDaSubida.puro'
import { arquivoDoClaude, confiarNaPasta, pastaConfiavel, raizDoRepositorio } from './confiancaClaude'
import { confiancaDoCartao, type DepsDaConfianca } from './permissoesDoChat'
import { cancelarPedidosDe } from './aprovacao'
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
  /** O pty do terminal ou o motor do chat (`MotorDoChat` do Claude, `MotorDoCodex` desde a 1.9.16): só o que as pontas têm em comum. */
  processo: ProcessoDoCartao | null
  espelho: Espelho
  serializar: SerializeAddon
  /** Cartões que mostram este terminal. */
  vistas: Set<WebContents>
  /** Passou do teto: o cartão existe, mas o processo só nasce quando abrir vaga. */
  esperandoVaga?: boolean
  /** espera a pergunta da pasta de rede: ainda sem processo, mas já com vaga do teto */
  esperandoRede?: boolean
  /** 2.0: nasceu (ou foi reaberto) durante a troca de conta e abre quando o login terminar. */
  esperandoConta?: boolean
  /** 2.0: nasceu depois da espera e ainda está subindo: nada é digitado nele até ficar pronto. */
  abrindoNaConta?: boolean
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
  /** #420: teclas do usuário dadas enquanto o agente subia (o PowerShell as descartaria); saem quando ele liga a colagem. */
  retidas?: { texto: string; limite: ReturnType<typeof setTimeout> }
  /** A pasta gravada no cartão sumiu: o terminal é só um shell na casa e o agente NÃO foi aberto (o cartão conta como parado). */
  pastaSumida?: string
  /** Codex: resolve quando a oferta de atualização foi pulada (ou não veio); a ficha só é olhada depois disso. */
  puloDaAtualizacao?: Promise<void>
  /** 1.9.14: conversa só no Chat guardada: sem processo até o usuário escrever (ver `conversaDormente.ts`); aparece como livre. */
  dormente?: boolean
  /** 1.9.16: comando com que o Codex em chat vivo foi aberto (a espec nova chega antes da troca; ver `trocaDoCartao.puro.ts`). */
  comandoAberto?: string
  /** 1.9.13: o que o chat do cartão guarda entre um processo e outro (a conversa na tela, a janela ligada, a troca armada). */
  chat?: DadosDoChat
}

/** O que vive no cartão enquanto ele existe, mesmo trocando de motor ou com o processo parado. */
interface DadosDoChat {
  vistas: Set<WebContents>
  trocaArmada?: MotorDoCartao
  /** Para a vigia da troca "quando terminar". */
  pararVigia?: () => void
  /** Trocando de motor: o fim do processo antigo é de propósito (sem aviso de "parou" nem de "saiu"). */
  trocando?: boolean
  /** Conferindo a confiança da pasta antes de abrir o processo do chat. */
  abrindo?: boolean
  bloqueio?: EstadoDoChat['bloqueio']
  /** Codex: o id da thread nova, guardado só depois do 1º turno (antes dele a thread não tem rollout e o resume falharia; N4). */
  sessaoPendente?: string
  /** Codex: o id que ESTE app promoveu a `espec.sessao` no 1º turno do chat (só esse pode ser esquecido se o resume não achar o rollout). */
  sessaoDoChat?: string
}
/** O cache de exibição das conversas (`<dados>/chats/<cartão>.jsonl`, frente E). */
const historico = criarHistorico(join(PASTA_DADOS, 'chats'))

const sessoes = new Map<string, Sessao>()
/** Cordas de cada espaço (todos os andares), como a janela mandou: a permissão do `ork`. */
const cordas = new Map<string, Array<[string, string]>>()
/** Conversa do Codex descoberta: vai também na resposta do próximo `sincronizar` (o espaço pode estar fechado). */
const descobertas = new Map<string, string>()
const vigiadas = new WeakSet<WebContents>()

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
  const comPermissao = aplicarModelo(espec.agente, espec.comando.trim(), espec.modelo, espec.esforco)
  // 1.9.13: o modo escolhido no chat passa junto para o terminal (só quando o usuário escolheu um; sem escolha, a linha fica como estava)
  const comando = espec.agente === 'claude' && modoValido(espec.modoChat) ? comModoDePermissao(comPermissao, espec.modoChat) : comPermissao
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

/** O ambiente deste computador, sem o que é do app ou de uma sessão de fora. */
function ambienteDaMaquina(): Record<string, string> {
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
  return env
}

function ambiente(s: Sessao): Record<string, string> {
  const env = ambienteDaMaquina()
  const { pastaBin, variaveis } = ambienteDoComando(s)
  const chavePath = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'
  env[chavePath] = `${pastaBin}${delimiter}${env[chavePath] ?? ''}`
  // a sugestão de próxima mensagem ("fantasma") no campo do Claude embaralha a leitura do campo; desligada só no
  // ambiente do cartão, sem tocar no ~/.claude do usuário
  const doAgente: Record<string, string> = s.espec.agente === 'claude' ? { ...AMBIENTE_DO_CLAUDE } : {}
  // 2.0: quem já trocou de conta pelo Orkester não é perguntado de novo se a conversa segue na outra conta (o chat pararia)
  if (s.espec.agente === 'claude' && aceitouTrocarDeConta()) doAgente.CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG = '1'
  return { ...env, ...variaveis, ...doAgente, TERM: 'xterm-256color', COLORTERM: 'truecolor' }
}

/** O agente está subindo? (ver teclasDaSubida.puro) */
function subidaDe(s: Sessao): Parameters<typeof agenteSubindo>[0] {
  return { lancouAgente: !!s.lancouAgente, agente: s.espec.agente, colagemLigada: s.espelho.modes.bracketedPasteMode, idadeMs: Date.now() - (s.iniciadoEm ?? 0) }
}

/** Entrega (ou joga fora) as teclas guardadas na subida. `entregar` sem `forcar` só entrega se o agente já subiu. */
function soltarRetidas(s: Sessao, entregar: boolean, forcar = false): void {
  const r = s.retidas
  if (!r) return
  if (entregar && !forcar && agenteSubindo(subidaDe(s))) return
  clearTimeout(r.limite)
  s.retidas = undefined
  if (entregar) s.processo?.write(r.texto)
}

function avisarVistas(s: Sessao, canal: string, valor: unknown): void {
  for (const vista of s.vistas) if (!vista.isDestroyed()) vista.send(canal, s.id, valor)
}

/** Ligado por `encerrarTodos`: na espera dos avisos de saída (2.0 R4) nada novo pode nascer. */
let saindo = false

function iniciarProcesso(s: Sessao): void {
  if (saindo) return
  // 2.0: com a conta trocando, processo novo do Claude espera o login terminar (a dormente continua dormente)
  s.esperandoConta = false
  if (contaSeguraAbertura(s.espec.agente)) {
    if (s.dormente) return
    s.esperandoConta = true
    escreverAviso(s, `\x1b[2m— ${TEXTO_ESPERA_DA_CONTA} —\x1b[0m\r\n`)
    return
  }
  s.dormente = false // qualquer caminho que abre o processo acorda a conversa guardada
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
  if (motorDoCartao(s.espec) === 'chat') return iniciarChat(s)
  const { arquivo, argumentos } = sistema.shellPadrao()
  // crachá novo a cada processo; o de um processo que saiu deixa de valer
  s.cracha = randomBytes(24).toString('hex')
  s.geracao = ++geracoes
  fechamentos.nasceu(s.id)
  const processo = acompanharSaida(pty.spawn(arquivo, argumentos, {
    name: 'xterm-256color',
    cols: s.espelho.cols,
    rows: s.espelho.rows,
    cwd: pastaValida(s.espec.pasta),
    env: ambiente(s),
    ...sistema.ptyOpcoes()
  }))
  s.processo = processo
  s.saiu = null
  s.usuario = entradaVazia()
  s.iniciadoEm = s.ultimaSaida = Date.now()
  soltarRetidas(s, false)
  processo.onData((dados) => {
    if (s.processo !== processo) return
    s.ultimaSaida = Date.now()
    s.espelho.write(dados, s.retidas ? () => soltarRetidas(s, true) : undefined)
    for (const fila of s.chegando.values()) fila.push(dados)
    avisarVistas(s, CANAIS.dados, dados)
  })
  processo.onExit(({ exitCode }) => {
    if (s.processo !== processo) return
    soltarRetidas(s, false)
    s.processo = null
    s.saiu = exitCode
    s.cracha = ''
    if (!s.chat?.trocando) avisarVistas(s, CANAIS.saida, exitCode)
  })
  // no autoteste não abre Claude nem Codex de verdade (gastaria a conta), a não ser na checagem opcional
  // ORK_AGENTES_DE_VERDADE, e só nos que ela abre pelo `ork`
  const deVerdade = !AUTOTESTE || s.espec.agente === 'shell' || (!!process.env.ORK_AGENTES_DE_VERDADE && !!s.espec.criadoPor)
  // 1.9.17 (B): a statusline do Orkester entra só aqui, na linha do Claude em TERMINAL (o chat não passa por aqui); no autoteste nunca
  const linhaBase = deVerdade ? linhaDeComando(s.espec) : ''
  const linha = deVerdade && !AUTOTESTE ? linhaDeTerminalComStatusline(s.espec.agente, linhaBase, depsReaisDaStatusline(undefined, pastaValida(s.espec.pasta))) : linhaBase
  s.lancouAgente = !!linha && s.espec.agente !== 'shell'
  s.puloDaAtualizacao = undefined
  if (linha) processo.write(`${linha}\r`)
  if (s.espec.agente === 'codex' && !s.espec.sessao) vigiarConversaDoCodex(s, processo)
  if (deVerdade && s.espec.agente === 'codex') s.puloDaAtualizacao = vigiarAtualizacaoDoCodex(s, processo)
}

// ---------- chat (1.9.13): o mesmo cartão, sem tela ----------
// A Sessao é uma só; muda o "processo" atrás dela: o pty do terminal ou o `MotorDoChat` (`motorChat.ts`). O que o
// cartão tem de chat (conversa na tela, janelas ligadas, troca armada) fica em `s.chat`, e sobrevive à troca de motor.

/** As permissões do chat (frente B): a fila é dela; aqui só se liga o processo e a janela. */
const permissoes = criarPermissoesDoChat({
  enviar: (id, mensagem) => motorDe(sessoes.get(id))?.escreverBruto(mensagem) ?? false,
  emitir: (id, evento) => {
    const s = sessoes.get(id)
    if (s) publicarDoChat(s, evento)
  },
  // "Aceitar e não perguntar mais": a fila já mandou o `set_permission_mode`; o cartão guarda e a janela acompanha
  aoMudarModo: (id, modo) => {
    const s = sessoes.get(id)
    if (!s) return
    s.espec = { ...s.espec, modoChat: modo }
    motorDe(s)?.definirModo(modo)
    avisarMudou(s, { modo })
  },
  // "Rejeitar com nota": a nota vira mensagem do usuário logo depois do deny (o Claude ignora texto de erro de ferramenta)
  falar: (id, texto) => {
    void motorDe(sessoes.get(id))?.enviar(texto)
  },
  // Codex: `null` (1.9.16). Esta pasta alimenta o diff e a confiança do CLAUDE (`~/.claude.json`); para o Codex a confiança é outra
  // (`config.toml`, só leitura) e "Confiar nesta pasta" nunca pode gravar no arquivo do Claude por um cartão Codex.
  pastaDoCartao: (id) => {
    const s = sessoes.get(id)
    return s && s.espec.agente !== 'codex' ? pastaValida(s.espec.pasta) : null
  },
  // só a janela dona do espaço do cartão responde permissão e confia na pasta (revisão B+C, médio 7)
  donaDoCartao: (evento, id) => !!daJanelaDona(evento as IpcMainEvent, id)
})

/** O motor de conversa do cartão (Claude ou Codex): o que tem a superfície do chat, não o pty. */
const motorDe = (s: Sessao | undefined): MotorDeConversa | null => (ehMotorDeConversa(s?.processo) ? (s!.processo as MotorDeConversa) : null)
const nomeDoAgente = (s: Pick<Sessao, 'espec'>): string => (s.espec.agente === 'codex' ? 'Codex' : 'Claude')
const dadosDoChat = (s: Sessao): DadosDoChat => (s.chat ??= { vistas: new Set() })
const pontes = new WeakMap<MotorDeConversa, PonteDoChat>()

/** O estado do chat: o do motor (se há processo) com a troca armada e o bloqueio que o cartão guarda. */
function estadoDoChat(s: Sessao): EstadoDoChat {
  const d = dadosDoChat(s)
  const m = motorDe(s)
  const base: EstadoDoChat = m
    ? m.estado()
    : { situacao: s.dormente ? 'livre' : 'encerrado', modo: modoDoCartao(s.espec), pendentes: [], ...(s.espec.sessao ? { sessao: s.espec.sessao } : {}) }
  return { ...base, ...marcaDeDormente(s), ...(d.trocaArmada ? { trocaArmada: d.trocaArmada } : {}), ...(d.bloqueio ? { bloqueio: d.bloqueio } : {}) }
}

/** Avisa a janela dona do espaço que o principal mudou o motor/modo deste cartão (ela grava no quadro). */
function avisarMudou(s: Sessao, mudanca: { motor?: MotorDoCartao; modo?: ModoDePermissao }): void {
  const dono = donoDe(s.espacoId)
  const janela = dono !== undefined ? webContents.fromId(dono) : undefined
  if (janela && !janela.isDestroyed()) janela.send(CANAIS_CHAT.mudou, s.id, mudanca)
}

const rejeitadosDoChat = new WeakMap<Sessao, Set<string>>()

/** Um evento da conversa: guarda no histórico, escreve a transcrição no espelho (é o que `ork ver` lê) e manda às janelas ligadas. */
function publicarDoChat(s: Sessao, evento: EventoDoChat): void {
  const d = dadosDoChat(s)
  const ev: EventoDoChat = evento.tipo === 'estado' ? { tipo: 'estado', estado: estadoDoChat(s) } : evento
  const acao = acaoDoEvento(ev)
  if (acao) anotarAcao(s.id, acao) // D1: a última ação do agente, para o painel do time
  historico.anexar(s.id, [ev]) // só grava o que `gravavel` (falas, ferramentas, decisões); parciais e estado não
  // um pedido rejeitado já saiu como "rejeitado"; o resultado de erro que o Claude devolve junto não vira "falhou" de novo
  const rej = (rejeitadosDoChat.get(s) ?? rejeitadosDoChat.set(s, new Set()).get(s))!
  if (ev.tipo === 'permissao-resolvida' && !ev.aceita) rej.add(ev.usoId)
  const linha0 = ev.tipo === 'resultado' && rej.delete(ev.id) ? null : transcricao(ev)
  // a transcrição é do contrato (`shared/chat.ts`) e chama toda fala de "Claude": no Codex o espelho (o que `ork ver` lê) diz Codex
  const linha = linha0 && s.espec.agente === 'codex' ? linha0.replace(/^● Claude:/, '● Codex:') : linha0
  if (linha) s.espelho.write(`${linha.replace(/\n/g, '\r\n')}\r\n`)
  s.ultimaSaida = Date.now()
  for (const v of d.vistas) if (!v.isDestroyed()) v.send(CANAIS_CHAT.evento, s.id, ev)
}

function receberDoChat(s: Sessao, motor: MotorDeConversa, ev: EventoDoChat): void {
  if (s.processo !== motor) return // evento de um processo que já foi trocado
  let saida = ev
  if (ev.tipo === 'permissao') {
    permissoes.fila.chegou(s.id, ev.pedido)
    try {
      saida = { ...ev, cartao: permissoes.cartao(s.id, ev.pedido) }
    } catch {
      // sem o diff a tela mostra o pedido cru; nunca perde o pedido
    }
  }
  if (ev.tipo === 'iniciou' && ev.sessao && !s.espec.sessao) {
    if (s.espec.agente === 'codex') dadosDoChat(s).sessaoPendente = ev.sessao
    else anotarSessao(s, ev.sessao)
  } else if (s.espec.agente === 'codex' && !s.espec.sessao && eventoDeTurno(ev.tipo)) {
    const pendente = dadosDoChat(s).sessaoPendente
    if (pendente) {
      dadosDoChat(s).sessaoPendente = undefined
      dadosDoChat(s).sessaoDoChat = pendente
      anotarSessao(s, pendente)
    }
  }
  // a rodada acabou com pedido ainda aberto: não há mais a quem responder
  if (ev.tipo === 'fim' && permissoes.fila.pendentes(s.id).length) permissoes.fila.negarTodos(s.id, 'interrompeu')
  publicarDoChat(s, saida)
}

function sairDoChat(s: Sessao, motor: MotorDeConversa, codigo: number | null, erro: string, visto: boolean): void {
  if (s.processo !== motor) return
  const d = dadosDoChat(s)
  permissoes.fila.negarTodos(s.id, d.trocando ? 'troca' : 'fechou')
  rejeitadosDoChat.delete(s) // L1: os ids negados em massa nunca recebem resultado; sem isto o conjunto só crescia
  s.processo = null
  s.saiu = codigo ?? 1
  s.cracha = ''
  const ponte = pontes.get(motor)
  if (ponte) tirarChat(s.id, ponte)
  // N4: o id guardado de uma conversa sem nenhuma mensagem nunca teve rollout: esquece o id e abre uma thread nova (nada se perde)
  if (!d.trocando && idSemRollout({ agente: s.espec.agente, sessao: s.espec.sessao, nasceuNoChat: !!s.espec.sessao && d.sessaoDoChat === s.espec.sessao, erro, temMensagem: historico.ler(s.id).some((i) => i.evento.tipo === 'usuario') })) {
    esquecerSessao(s)
    setTimeout(() => {
      if (sessoes.get(s.id) === s && !s.processo) iniciarChat(s)
    }, 0)
    return
  }
  if (!d.trocando) {
    if (!visto && erro) {
      d.bloqueio = 'sem-suporte'
      const ultima = erro.split(/\r?\n/).filter(Boolean).pop() ?? ''
      publicarDoChat(s, { tipo: 'aviso', texto: `O ${nomeDoAgente(s)} não abriu no modo chat (código ${codigo ?? '?'}): ${ultima.slice(0, 200)}. Abra em terminal.`, grave: true })
    } else if (codigo !== 0) publicarDoChat(s, { tipo: 'aviso', texto: `O ${nomeDoAgente(s)} saiu (código ${codigo ?? '?'}).`, grave: true })
  }
  publicarDoChat(s, { tipo: 'estado', estado: estadoDoChat(s) })
  if (!d.trocando) avisarVistas(s, CANAIS.saida, s.saiu)
}

type ProgramaDoChat = { arquivo: string; prefixo: string[]; falso: boolean } | { erro: string; bloqueio: NonNullable<EstadoDoChat['bloqueio']> }

/**
 * Qual programa abre o chat. Autoteste e prova podem trocar o Claude pelo de mentira (`ORK_CLAUDE_FALSO` = caminho do
 * script), só com `--autoteste`. O `claude` de verdade é achado no PATH, sem shell: `.cmd`/`.bat` não abrem assim.
 */
function programaDoChat(): ProgramaDoChat {
  const falso = process.env.ORK_CLAUDE_FALSO
  if (AUTOTESTE && falso && existsSync(falso)) return { arquivo: process.execPath, prefixo: [falso], falso: true }
  const achado = programaNoPath('claude')
  if (!achado) return { erro: 'O Claude não está no PATH deste computador. Instale o Claude Code ou abra em terminal.', bloqueio: 'sem-claude' }
  if (/\.(cmd|bat)$/i.test(achado)) return { erro: `O Claude está instalado como script (${achado}) e o chat não abre assim. Use o instalador nativo do Claude Code, ou abra em terminal.`, bloqueio: 'sem-suporte' }
  return { arquivo: achado, prefixo: [], falso: false }
}

/** O `~/.claude.json` (a confiança da pasta fica lá). Mesmo caminho que a frente B usa em "Confiar nesta pasta". */
// No autoteste, `ORK_CLAUDE_JSON_FALSO` aponta para um .claude.json de mentira: a confiança roda de verdade, sem tocar no do usuário
const jsonFalso = (): string | undefined => (AUTOTESTE ? process.env.ORK_CLAUDE_JSON_FALSO || undefined : undefined)
const configuracaoDoClaude = arquivoDoClaude

function pararChat(s: Sessao, bloqueio: NonNullable<EstadoDoChat['bloqueio']>, texto: string): void {
  const d = dadosDoChat(s)
  d.abrindo = false
  s.processo = null
  s.cracha = ''
  s.saiu = 1
  d.bloqueio = bloqueio
  // P4: o aviso do bloqueio anterior (mesmo motivo, outra pasta ou outra tentativa) sai do histórico: não empilha caixas vermelhas repetidas
  const itens = historico.ler(s.id)
  const ultimo = itens.at(-1)
  const chave = texto.split(' (')[0]
  if (ultimo?.evento.tipo === 'aviso' && ultimo.evento.texto.startsWith(chave)) {
    historico.tirarUltimo(s.id)
  }
  publicarDoChat(s, { tipo: 'aviso', texto, grave: true })
  publicarDoChat(s, { tipo: 'estado', estado: estadoDoChat(s) })
  avisarVistas(s, CANAIS.saida, s.saiu)
}

/** As dependências reais da confiança da pasta (frente B): o mesmo que o IPC "Confiar nesta pasta" usa. */
const depsDaConfianca: DepsDaConfianca = {
  pastaDoCartao: (id) => {
    const s = sessoes.get(id)
    return s ? pastaValida(s.espec.pasta) : null
  },
  arquivo: configuracaoDoClaude,
  casa: () => homedir(),
  pastaConfiavel,
  confiarNaPasta,
  raizDoRepositorio
}

function iniciarChat(s: Sessao): void {
  const d = dadosDoChat(s)
  if (d.abrindo) return
  d.bloqueio = undefined
  d.sessaoPendente = undefined
  if (s.espec.agente === 'codex') return iniciarChatDoCodex(s)
  const parar = (bloqueio: NonNullable<EstadoDoChat['bloqueio']>, texto: string): void => pararChat(s, bloqueio, texto)
  const programa = programaDoChat()
  if ('erro' in programa) return parar(programa.bloqueio, programa.erro)
  // no autoteste não abre Claude de verdade (gastaria a conta), a não ser o de mentira ou a checagem ORK_AGENTES_DE_VERDADE
  if (AUTOTESTE && !programa.falso && !(process.env.ORK_AGENTES_DE_VERDADE && s.espec.criadoPor)) return parar('sem-claude', 'Autoteste: o Claude de verdade não abre aqui.')
  const pasta = pastaValida(s.espec.pasta)
  // medido no E0.8: `-p` em pasta nunca confiada NÃO pergunta e roda CLAUDE.md e hooks do projeto. Só abre onde o Claude já confia.
  if (programa.falso && !jsonFalso()) return abrirChat(s, programa, pasta)
  // a confiança vale na pasta, num ancestral ou na raiz do repositório (a frente B decide); a tela oferece Confiar ou Abrir em terminal
  d.abrindo = true
  void confiancaDoCartao(depsDaConfianca, s.id).then(
    (c) => {
      if (sessoes.get(s.id) !== s || s.processo || motorDoCartao(s.espec) !== 'chat') {
        d.abrindo = false
        return
      }
      if (!c.confiavel) return parar('sem-confianca', `O Claude ainda não confia nesta pasta (${pasta}). Confie nela ou abra em terminal.`)
      abrirChat(s, programa, pasta)
    },
    () => parar('sem-confianca', 'Não consegui conferir a confiança desta pasta. Abra em terminal.')
  )
}

function abrirChat(s: Sessao, programa: Extract<ProgramaDoChat, { arquivo: string }>, pasta: string): void {
  const d = dadosDoChat(s)
  d.abrindo = false
  const parar = (bloqueio: NonNullable<EstadoDoChat['bloqueio']>, texto: string): void => pararChat(s, bloqueio, texto)
  let conversa = s.espec.sessao && ID_VALIDO.test(s.espec.sessao) ? s.espec.sessao : ''
  if (!conversa) {
    conversa = randomUUID()
    anotarSessao(s, conversa)
  }
  const modo = modoDoCartao(s.espec)
  const argumentos = [...programa.prefixo, ...argumentosDoChat(s.espec, { existe: conversaDoClaudeExiste(conversa), modo })]
  s.cracha = randomBytes(24).toString('hex')
  s.geracao = ++geracoes
  fechamentos.nasceu(s.id)
  let motor!: MotorDoChat
  const nasceu = Date.now()
  try {
    motor = new MotorDoChat({
      programa: programa.arquivo,
      argumentos,
      cwd: pasta,
      env: { ...ambiente(s), ...(programa.falso ? { ELECTRON_RUN_AS_NODE: '1' } : {}) },
      modo,
      pendentes: () => permissoes.fila.pendentes(s.id),
      aoEvento: (ev) => receberDoChat(s, motor, ev),
      aoSair: (codigo, erro, visto) => sairDoChat(s, motor, codigo, erro, visto),
      // 2.0: o processo aberto antes de uma troca de conta não conta mais no velocímetro
      aoUso: (quem, bruto) => anotarUso(quem, bruto, nasceu)
    })
  } catch (e) {
    s.cracha = ''
    return parar('sem-suporte', `Não consegui abrir o Claude em modo chat: ${e instanceof Error ? e.message : String(e)}`)
  }
  ligarMotorDeChat(s, motor)
}

/** O motor nasceu (Claude ou Codex): vira o processo do cartão e a ponte da caixa/`ork`/MCP. */
function ligarMotorDeChat(s: Sessao, motor: MotorDeConversa): void {
  s.processo = motor
  s.saiu = null
  s.usuario = entradaVazia()
  s.iniciadoEm = s.ultimaSaida = Date.now()
  s.lancouAgente = false
  s.puloDaAtualizacao = undefined
  const ponte: PonteDoChat = {
    vivo: () => motor.vivo,
    estado: () => estadoDoChat(s),
    enviar: async (texto, de) => {
      // D1: o aviso de que o usuário escreveu direto a um agente do time vai junto com o próximo recado/mensagem
      const aviso = motor.vivo && !ehComandoDeBarra(texto) ? tomarAviso(s.id) : null
      const r = await motor.enviar(comAviso(texto, aviso), de)
      return r === 'encerrado' ? 'ficou' : r
    },
    interromper: async () => interromperChat(s)
  }
  pontes.set(motor, ponte)
  registrarChat(s.id, ponte)
  publicarDoChat(s, { tipo: 'estado', estado: estadoDoChat(s) })
}

// ---------- Codex em chat (1.9.16): `codex app-server` por cartão ----------

/** No autoteste, `ORK_CODEX_CONFIG_FALSO` aponta para um config.toml de mentira: a confiança roda de verdade, sem ler o do usuário. */
const configDoCodexFalsa = (): string | undefined => (AUTOTESTE ? process.env.ORK_CODEX_CONFIG_FALSO || undefined : undefined)

const ehArquivoLocal = (caminho: string): boolean => {
  try {
    return existsSync(caminho) && statSync(caminho).isFile()
  } catch {
    return false
  }
}

/** Qual programa abre o `app-server` do Codex nesta máquina (ou o de mentira do autoteste). Regra 9 do A0. */
function programaDoCodexDaMaquina(): ProgramaDoCodex {
  const falso = AUTOTESTE ? process.env.ORK_CODEX_FALSO : undefined
  return programaDoCodex({
    env: process.env,
    plataforma: sistema.plataforma,
    arquitetura: process.arch,
    ehArquivo: ehArquivoLocal,
    realpath: (c) => {
      try {
        return realpathSync(c)
      } catch {
        return null
      }
    },
    ...(falso && ehArquivoLocal(falso) ? { falso } : {}),
    node: process.execPath
  })
}

/** O `config.toml` do Codex, SÓ para ler a confiança das pastas. Nunca é gravado. */
function lerConfigDoCodex(): string | null {
  try {
    return readFileSync(configDoCodexFalsa() ?? join(pastaCodex(), 'config.toml'), 'utf8')
  } catch {
    return null
  }
}

/** `chat:disponivel`: o programa do chat do agente existe aqui? Não abre processo de conversa. */
function disponibilidadeDoChat(agente: unknown): DisponibilidadeDoChat {
  if (agente === 'codex') {
    const p = programaDoCodexDaMaquina()
    return 'erro' in p ? { ok: false, bloqueio: 'sem-codex', motivo: p.erro } : { ok: true }
  }
  const p = programaDoChat()
  return 'erro' in p ? { ok: false, bloqueio: 'sem-claude', motivo: p.erro } : { ok: true }
}

function iniciarChatDoCodex(s: Sessao): void {
  const d = dadosDoChat(s)
  const parar = (bloqueio: NonNullable<EstadoDoChat['bloqueio']>, texto: string): void => pararChat(s, bloqueio, texto)
  const programa = programaDoCodexDaMaquina()
  if ('erro' in programa) return parar(programa.bloqueio, programa.erro)
  // no autoteste não abre Codex de verdade (gastaria a conta), a não ser o de mentira ou a checagem ORK_AGENTES_DE_VERDADE
  if (AUTOTESTE && !programa.falso && !(process.env.ORK_AGENTES_DE_VERDADE && s.espec.criadoPor)) return parar('sem-codex', 'Autoteste: o Codex de verdade não abre aqui.')
  const pasta = pastaValida(s.espec.pasta)
  // C5 (medido): o app-server NÃO confere a confiança da pasta e roda mesmo assim. A porta é nossa (regra 8). O codex de mentira não depende dela.
  if (programa.falso && !configDoCodexFalsa()) return abrirChatDoCodex(s, programa, pasta)
  d.abrindo = true
  void confiancaDoCodex({ plataforma: sistema.plataforma, configToml: lerConfigDoCodex, raizDoRepositorio }, pasta).then(
    (c) => {
      if (sessoes.get(s.id) !== s || s.processo || motorDoCartao(s.espec) !== 'chat') {
        d.abrindo = false
        return
      }
      // D5 (opção A): a confiança só alimenta uma nota; o chat abre de qualquer jeito (o app-server do Codex roda em pasta fora da lista)
      abrirChatDoCodex(s, programa, pasta)
      if (!c.confiavel && !historico.ler(s.id).some((i) => i.evento.tipo === 'aviso' && i.evento.texto === NOTA_PASTA_FORA_DA_LISTA_DO_CODEX)) {
        publicarDoChat(s, { tipo: 'aviso', texto: NOTA_PASTA_FORA_DA_LISTA_DO_CODEX })
      }
    },
    () => abrirChatDoCodex(s, programa, pasta) // não deu para conferir: abre sem nota
  )
}

function abrirChatDoCodex(s: Sessao, programa: Extract<ProgramaDoCodex, { arquivo: string }>, pasta: string): void {
  const d = dadosDoChat(s)
  d.abrindo = false
  s.comandoAberto = s.espec.comando
  // thread já conhecida → `thread/resume` (com o modelo do cartão); sem ela, thread nova e o id volta no `iniciou` (vira `espec.sessao`)
  const sessao = s.espec.sessao && ID_VALIDO.test(s.espec.sessao) ? s.espec.sessao : undefined
  // flags de permissão escritas no COMANDO do Codex não valem no chat: vale o modo do cartão (o que a tela mostra é o que roda)
  const modo = modoDoCartao(s.espec)
  // modelo e esforço são lidos a CADA turno do cartão de agora: trocar no menu vale na mensagem seguinte, sem reabrir (regra 5)
  const escolha = (): { modelo?: string; esforco?: string } => modeloEfetivo('codex', s.espec.comando, s.espec.modelo, s.espec.esforco as never)
  s.cracha = randomBytes(24).toString('hex')
  s.geracao = ++geracoes
  fechamentos.nasceu(s.id)
  let motor!: MotorDoCodex
  try {
    motor = new MotorDoCodex({
      programa: programa.arquivo,
      argumentos: programa.prefixo,
      cwd: pasta,
      env: { ...ambiente(s), ...(programa.falso ? { ELECTRON_RUN_AS_NODE: '1' } : {}) },
      modo,
      sessao,
      modelo: () => escolha().modelo,
      esforco: () => escolha().esforco,
      versaoDoApp: app.getVersion(),
      pendentes: () => permissoes.fila.pendentes(s.id),
      aoEvento: (ev) => receberDoChat(s, motor, ev),
      aoSair: (codigo, erro, visto) => sairDoChat(s, motor, codigo, erro, visto),
      aoUso: anotarUso,
      aoResolverPedido: (id) => {
        if (s.processo === motor) void permissoes.fila.remover(s.id, id)
      }
    })
  } catch (e) {
    s.cracha = ''
    return pararChat(s, 'sem-suporte', `Não consegui abrir o Codex em modo chat: ${e instanceof Error ? e.message : String(e)}`)
  }
  ligarMotorDeChat(s, motor)
}

/** `interrupt` e, junto, a negativa dos pedidos abertos (o agente espera por eles). */
function interromperChat(s: Sessao): boolean {
  const m = motorDe(s)
  if (!m || !m.interromper()) return false
  permissoes.fila.negarTodos(s.id, 'interrompeu')
  cancelarPedidosDe(s.id, 'interrompeu') // 1.9.15: os pedidos de aprovação dele (e do time, se ele é a raiz) caem
  return true
}

// ---------- trocar de motor ----------

/** A `Situacao` de espera.ts (chat: do estado da conversa; terminal: da tela). Carrega depois: `espera` importa este arquivo. */
async function situacaoParaTroca(s: Sessao): Promise<string> {
  const { situacao } = await import('./espera')
  return situacao(s)
}

function desarmarTroca(s: Sessao): void {
  const d = s.chat
  if (!d) return
  d.pararVigia?.()
  d.pararVigia = undefined
  if (d.trocaArmada) {
    d.trocaArmada = undefined
    publicarDoChat(s, { tipo: 'estado', estado: estadoDoChat(s) })
  }
}

function armarTroca(s: Sessao, alvo: MotorDoCartao): void {
  const d = dadosDoChat(s)
  desarmarTroca(s)
  d.trocaArmada = alvo
  publicarDoChat(s, { tipo: 'estado', estado: estadoDoChat(s) })
  const parar = vigiarTroca({
    armada: () => sessoes.get(s.id) === s && d.trocaArmada === alvo,
    // sem processo (saiu enquanto esperava) também libera: o cartão reabre já no outro motor
    situacao: async () => (s.processo ? situacaoParaTroca(s) : 'encerrado'),
    desarmar: () => desarmarTroca(s),
    executar: () => executarTroca(s, alvo),
    aoFalhar: (motivo) => avisarFalhaDaTroca(s, motivo)
  })
  d.pararVigia = parar
}

/** A troca falhou (armada ou não): a marca some da tela, então o motivo tem de aparecer na conversa ou no terminal. */
function avisarFalhaDaTroca(s: Sessao, motivo: string): void {
  const texto = `Não consegui trocar de motor: ${motivo}`
  if (motorDoCartao(s.espec) === 'chat') publicarDoChat(s, { tipo: 'aviso', texto, grave: true })
  else escreverAviso(s, `[33m— ${texto} —[0m
`)
}

/**
 * Fecha DE VERDADE o processo do cartão (terminal ou chat), marcando de propósito. `null` = morreu (ou não havia).
 * Usado pela troca Chat ⇄ Terminal e pela troca de conta.
 */
async function fecharProcesso(s: Sessao): Promise<Extract<ResultadoDaTroca, { ok: false }> | null> {
  const antes = s.processo
  if (!antes) return null
  const m = motorDe(s)
  if (!m) {
    // o pty é um SHELL com o Claude dentro. A conferência do rascunho vem ANTES de qualquer marca ou tecla: `/exit`
    // digitado sobre um texto do usuário viraria um prompt de verdade (G1 da revisão).
    const r = await fecharTerminal({
      rascunho: () => s.usuario.rascunho > 0,
      digitar: (t) => antes.write(t),
      voltouAoPrompt: async () => agenteSaiuParaOShell(await telaDe(s, 20)),
      morreu: () => s.processo !== antes,
      matar: () => {
        try {
          antes.kill()
        } catch {
          // já tinha saído
        }
      },
      matarArvore: () => matarArvores(antes.pid ? [antes.pid] : [])
    })
    if (!r.ok) {
      // recusou: o terminal segue como estava (o pty ainda vive, ou morreu e o cartão fica parado, com o aviso)
      if (!r.semEfeito) fechamentos.marcar(s.id, s.geracao)
      return { ok: false, motivo: r.motivo, ...(r.motivo === MOTIVO_RASCUNHO ? { recusa: 'rascunho' as const } : {}) }
    }
    fechamentos.marcar(s.id, s.geracao)
    return null
  }
  fechamentos.marcar(s.id, s.geracao)
  permissoes.fila.negarTodos(s.id, 'troca')
  const r = await fecharChat(m, (pid) => matarArvores(pid ? [pid] : []))
  if (r.ok) return null
  // não fica chat zumbi (entrada fechada, "livre" para sempre): vira encerrado, com aviso
  s.processo = null
  s.saiu = 1
  s.cracha = ''
  tirarChat(s.id)
  publicarDoChat(s, { tipo: 'aviso', texto: r.motivo, grave: true })
  publicarDoChat(s, { tipo: 'estado', estado: estadoDoChat(s) })
  return { ok: false, motivo: r.motivo }
}

// ---------- trocar de conta (2.0): o que só este arquivo sabe das sessões; o fluxo está em `trocaDeConta.ts` ----------

const TEXTO_ESPERA_DA_CONTA = 'trocando de conta: este cartão abre quando o login terminar'

/** Cartões do Claude com o agente rodando: chat vivo, ou um terminal onde o app lançou o Claude. */
const agentesDaConta = (): Array<{ id: string; nome: string }> =>
  [...sessoes.values()].filter((s) => s.espec.agente === 'claude' && !s.fim && s.processo && (motorDe(s) || s.lancouAgente)).map((s) => ({ id: s.id, nome: s.espec.nome }))

async function motivoDaEsperaDaConta(id: string): Promise<MotivoDaEsperaDaConta | 'sumiu' | null> {
  const s = sessoes.get(id)
  if (!s || s.fim || s.espec.agente !== 'claude') return 'sumiu'
  if (s.chat?.trocando || s.chat?.abrindo || s.esperandoRede || s.abrindoNaConta) return 'abrindo'
  if (!s.processo) return 'sumiu'
  const sit = await situacaoParaTroca(s)
  if (sit === 'pergunta' || sit === 'trabalhando') return sit
  // o Claude já saiu para o shell: não há conversa aberta para reabrir
  if (sit === 'encerrado') return 'sumiu'
  return !motorDe(s) && s.usuario.rascunho > 0 ? 'rascunho' : null
}

async function reabrirNaContaNova(id: string): Promise<boolean> {
  const s = sessoes.get(id)
  if (!s || s.fim) return true
  const d = dadosDoChat(s)
  if (d.trocando) return false
  d.trocando = true // como na troca de motor: a saída do processo antigo não vira "o agente saiu" na tela
  s.abrindoNaConta = true // até voltar pronto: nada é digitado nele e o vigia do Auto não conclui nada
  try {
    if (await fecharProcesso(s)) return false
    // o cartão foi apagado (ou o espaço saiu) enquanto o processo fechava: nada de Claude sem dono
    if (sessoes.get(s.id) !== s || s.fim) return true
    s.espelho.write('\r\n\x1b[2m— conta trocada: a conversa continua aqui —\x1b[0m\r\n')
    avisarVistas(s, CANAIS.dados, '\r\n\x1b[2m— conta trocada: a conversa continua aqui —\x1b[0m\r\n')
    s.esperandoRede = false
    iniciarProcesso(s)
    d.trocando = false
    if (!s.processo && !chatAbrindo(s)) return false
    return await subiu(s)
  } finally {
    d.trocando = false
    s.abrindoNaConta = false
  }
}

/** Só volta com o agente pronto: antes disso, um recado cairia no shell, e não no Claude. `false` = não subiu. */
async function subiu(s: Sessao): Promise<boolean> {
  const { aguardarPronto } = await import('./espera')
  const r = await aguardarPronto(s, 60_000, () => sessoes.get(s.id) !== s || !!s.fim, { daTroca: true })
  return r !== 'encerrado' && r !== 'saiu'
}

function soltarAberturasDaConta(): void {
  for (const s of sessoes.values()) {
    if (!s.esperandoConta || s.fim) continue
    s.esperandoConta = false
    if (vagasOcupadas(sessoes.values()) >= MAX_TERMINAIS) porNaFila(s)
    else {
      s.abrindoNaConta = true
      iniciarProcesso(s)
      void subiu(s).finally(() => (s.abrindoNaConta = false))
    }
  }
}

/** Pedidos guardados numa troca de conta que o app fechou sem digitar: o cartão de destino e quem pediu ficam sabendo. */
function avisarSobras(s: Sessao, livro: LivroDePedidos): void {
  for (const { pedido, como } of livro.sobrasDe(s.id)) {
    const comeco = pedido.texto.slice(0, 300)
    const quando = new Date(pedido.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    const paraOAutor = `O que você mandou para "${pedido.paraNome}" em ${quando} NÃO chegou: estava guardado desde uma troca de conta e o app fechou antes de digitar. Confira se ainda precisa antes de mandar de novo. Começo do texto:\n${comeco}`
    const paraODestino = `Um pedido para este cartão, guardado em ${quando} durante uma troca de conta, NÃO foi digitado: o app fechou antes. Começo: ${comeco}`
    const texto = como === 'autor' ? paraOAutor : paraODestino
    void (async () => {
      const { aguardarPronto, caixa, registrar } = await import('./espera')
      if (como === 'destino') {
        registrar(s, null, 'pedido-nao-digitado-na-troca', pedido.texto)
        if (!pedido.de) (await import('./bandeja')).avisarNaBandeja('Orkester', `O pedido para "${pedido.paraNome}" não foi digitado: o app fechou antes.`)
      }
      // conversa só no Chat guardada: o aviso fica escrito nela, sem subir processo nem gastar um turno
      if (s.dormente) return void historico.anexar(s.id, [{ tipo: 'aviso', texto }])
      await aguardarPronto(s, 60_000, () => sessoes.get(s.id) !== s)
      if (sessoes.get(s.id) !== s) return
      if (como === 'autor') caixa.enfileirar({ tipo: 'aviso', de: null, deNome: 'Orkester', para: s.id, texto })
      else if (motorDoCartao(s.espec) === 'chat') publicarDoChat(s, { tipo: 'aviso', texto, grave: true })
      else escreverAviso(s, `\r\n\x1b[33m— ${texto} —\x1b[0m\r\n`)
    })()
  }
}

let livroDaTroca: LivroDePedidos | undefined

/**
 * No autoteste só o Claude de mentira (`ORK_CLAUDE_FALSO`): login e `auth status` de verdade nunca rodam ali.
 * Ele roda no `node` do sistema quando há um: o executável do Electron como Node não recebe o teclado num terminal do
 * Windows, e o login de mentira precisa ler o que se digita.
 */
function programaDaConta(): { arquivo: string; prefixo: string[] } | null {
  if (AUTOTESTE) {
    const falso = process.env.ORK_CLAUDE_FALSO
    return falso && existsSync(falso) ? { arquivo: programaNoPath('node') ?? process.execPath, prefixo: [falso] } : null
  }
  const achado = programaNoPath('claude')
  return achado ? { arquivo: achado, prefixo: [] } : null
}

function registrarTrocaDeConta(): void {
  const env = (): Record<string, string> => ({ ...ambienteDaMaquina(), ...(AUTOTESTE ? { ELECTRON_RUN_AS_NODE: '1' } : {}) })
  const pastaDaConta = AUTOTESTE ? join(tmpdir(), 'orkester-autoteste') : process.env.ORK_DADOS || join(homedir(), '.orkester')
  livroDaTroca = ligarLivroDePedidos(pastaDaConta)
  const salvos = idsDeCartoesSalvos()
  if (salvos) livroDaTroca.limpar((id) => salvos.includes(id))
  const paraAsJanelas = (canal: string, valor: unknown): void => {
    for (const j of BrowserWindow.getAllWindows()) if (!j.isDestroyed()) j.webContents.send(canal, valor)
  }
  const troca = ligarTrocaDeConta({
    ...cliDoClaude({ programa: programaDaConta, env, casa: homedir(), pty: { spawn: (...a: Parameters<typeof pty.spawn>) => acompanharSaida(pty.spawn(...a)) }, ptyOpcoes: () => sistema.ptyOpcoes(), matarArvore: (pid) => matarArvores([pid]) }),
    ...guardaDaConta(pastaDaConta),
    chaveNoAmbiente: () => chaveQueVenceOLogin(ambienteDaMaquina()),
    agentes: agentesDaConta,
    motivoDe: motivoDaEsperaDaConta,
    temSegundoPlano: async (id) => {
      const s = sessoes.get(id)
      if (!s?.processo) return false
      return motorDe(s) ? depsDaCaixaEmChat(chatDe).segundoPlano(id) : emSegundoPlano(await telaDe(s, 6))
    },
    reabrir: reabrirNaContaNova,
    soltarAberturas: soltarAberturasDaConta,
    zerarUso: (dentroDoApp) => zerarUsoDaConta('claude', dentroDoApp),
    avisar: (estado) => paraAsJanelas(CANAIS_CONTA.mudou, estado),
    avisarDados: (dados) => paraAsJanelas(CANAIS_CONTA.dados, dados),
    agora: () => Date.now(),
    esperar: (ms) => new Promise((r) => setTimeout(r, ms))
  })
  registrarIpcDaConta(ipcMain, troca)
  ligarConferenciaDaConta((forcar) => troca.observar(forcar))
  void troca.observar(true) // ao abrir o app: trocou por fora enquanto estava fechado?
}

/**
 * Fecha o motor de agora DE VERDADE e abre o outro com `--resume` do mesmo id, na mesma pasta. Duas pontas ao mesmo
 * tempo bifurcam a conversa em silêncio (E0.3): por isso só abre o novo depois que o antigo morreu.
 */
/** O claude de mentira do autoteste não depende da confiança do `~/.claude.json`. */
const AUTOTESTE_FALSO = (agente: string = 'claude'): boolean =>
  agente === 'codex' ? AUTOTESTE && !!process.env.ORK_CODEX_FALSO && !configDoCodexFalsa() : AUTOTESTE && !!process.env.ORK_CLAUDE_FALSO && !jsonFalso()

/** O chat está abrindo (conferindo a confiança) ou no meio de uma troca: ainda não há processo, mas o cartão não terminou. */
export function chatAbrindo(s: Sessao): boolean {
  return !!s.esperandoConta || (!!s.chat && (!!s.chat.abrindo || !!s.chat.trocando))
}

/** Terminal → chat em pasta sem confiança: o chat não abre. `null` = pode seguir. */
async function bloqueioDeConfianca(s: Sessao): Promise<Extract<ResultadoDaTroca, { ok: false }> | null> {
  const codex = s.espec.agente === 'codex'
  if (codex) return null // D5: o Codex em chat não bloqueia por confiança da pasta
  if (AUTOTESTE_FALSO(s.espec.agente)) return null
  let confiavel = false
  try {
    confiavel = codex
      ? (await confiancaDoCodex({ plataforma: sistema.plataforma, configToml: lerConfigDoCodex, raizDoRepositorio }, pastaValida(s.espec.pasta))).confiavel
      : (await confiancaDoCartao(depsDaConfianca, s.id)).confiavel
  } catch {
    confiavel = false
  }
  if (confiavel) return null
  return {
    ok: false,
    motivo: codex ? 'o Codex ainda não confia nesta pasta; abra em terminal, o Codex pergunta lá' : 'o Claude ainda não confia nesta pasta; o usuário confia pelo cartão ou o cartão fica em terminal',
    bloqueio: 'sem-confianca'
  }
}

async function executarTroca(s: Sessao, alvo: MotorDoCartao): Promise<ResultadoDaTroca> {
  const d = dadosDoChat(s)
  if (d.trocando) return { ok: false, motivo: 'já está trocando' }
  d.trocando = true
  desarmarTroca(s)
  try {
    // terminal → chat: sem confiança o chat não abre; confere ANTES de fechar o terminal (senão o cartão fica sem nada)
    if (alvo === 'chat' && s.processo) {
      const b = await bloqueioDeConfianca(s)
      if (b) {
        d.bloqueio = undefined
        avisarFalhaDaTroca(s, b.motivo)
        return b
      }
    }
    const falha = await fecharProcesso(s)
    if (falha) return falha
    // o cartão saiu enquanto o processo fechava: abrir agora deixaria um processo que ninguém alcança
    if (sessoes.get(s.id) !== s || s.fim) return { ok: false, motivo: 'cartão não encontrado' }
    s.espec = { ...s.espec, motor: alvo }
    s.espelho.write(`
[2m— ${alvo === 'chat' ? 'chat: a conversa continua aqui' : 'terminal: a conversa continua aqui'} —[0m
`)
    avisarMudou(s, { motor: alvo })
    s.esperandoRede = false
    iniciarProcesso(s)
    return { ok: true, quando: 'feita' }
  } finally {
    d.trocando = false
  }
}

/**
 * Chat ⇄ Terminal (Claude e, desde a 1.9.16, Codex). `agora` só com o agente livre; `terminar` arma a troca para o próximo "livre";
 * `interromper` para a rodada (chat: `interrupt`; terminal: Esc) e troca. O que já foi gravado fica; a permissão
 * pendente vira "negada: troca de modo".
 */
export async function trocarMotor(id: string, alvo: MotorDoCartao, quando: QuandoTrocar): Promise<ResultadoDaTroca> {
  const s = sessoes.get(id)
  if (!s || s.fim) return { ok: false, motivo: 'cartão não encontrado' }
  if (s.espec.agente !== 'claude' && s.espec.agente !== 'codex') return { ok: false, motivo: 'só Claude e Codex abrem em chat' }
  if (!motorValido(alvo) || !['agora', 'terminar', 'interromper'].includes(quando)) return { ok: false, motivo: 'pedido inválido' }
  const d = dadosDoChat(s)
  if (d.trocando) return { ok: false, motivo: 'já está trocando' }
  if (motorDoCartao(s.espec) === alvo) {
    desarmarTroca(s)
    return { ok: true, quando: 'feita' }
  }
  // sem processo (parado, na fila de vagas ou esperando a rede): só muda o motor; abre no novo quando for a hora
  if (!s.processo) {
    s.espec = { ...s.espec, motor: alvo }
    avisarMudou(s, { motor: alvo })
    if (!s.esperandoVaga && !s.esperandoRede) iniciarProcesso(s)
    return { ok: true, quando: 'feita' }
  }
  // terminal → chat: rascunho e confiança vêm ANTES da situação (a tela de confiança do terminal parece "pergunta" e
  // um rascunho parece "ocupado", mas o motivo certo é outro e o menu de "ocupado" não resolve nenhum dos dois)
  if (!motorDe(s) && alvo === 'chat') {
    if (s.usuario.rascunho > 0) return { ok: false, motivo: MOTIVO_RASCUNHO, recusa: 'rascunho' }
    // Codex: a conversa só é do chat se tem o id da thread (descoberto pelo arquivo da conversa, só depois da 1ª mensagem); sem ele o chat abriria uma conversa nova e a do terminal ficaria para trás
    if (s.espec.agente === 'codex' && !s.espec.sessao) return { ok: false, motivo: 'espere a 1ª resposta do Codex: a conversa ainda não tem id, e o chat precisa dele para continuar a mesma conversa' }
    const b = await bloqueioDeConfianca(s)
    if (b) return b
  }
  const sit = await situacaoParaTroca(s)
  // `encerrado` com processo = o Claude saiu para o shell (ex.: Esc na tela de confiança): nada a esperar
  if (sit === 'livre' || (sit === 'encerrado' && quando === 'agora')) return executarTroca(s, alvo)
  if (quando === 'agora') return { ok: false, motivo: 'o agente está ocupado: troque quando ele terminar, ou interrompa', recusa: 'ocupado' }
  if (quando === 'terminar') {
    armarTroca(s, alvo)
    return { ok: true, quando: 'armada' }
  }
  // interromper e trocar
  const m = motorDe(s)
  if (m) {
    permissoes.fila.negarTodos(s.id, 'troca') // antes: o pedido aberto é negado por causa da troca, não da interrupção
    interromperChat(s)
    if (!(await m.aguardarLivre(5000))) return { ok: false, motivo: 'não consegui interromper a rodada' }
  } else {
    s.processo.write('\x1b')
    if (!(await ate(async () => ['livre', 'encerrado'].includes(await situacaoParaTroca(s)), 6000))) return { ok: false, motivo: 'não consegui interromper a rodada' }
  }
  return executarTroca(s, alvo)
}

/** O histórico (cache + o que veio do terminal) como a tela o desenha, com os pedidos de permissão abertos agora no fim. */
function itensDoRetrato(s: Sessao, todos: ItemDoHistorico[]): ItemDoRetrato[] {
  const itens: ItemDoRetrato[] = todos.map((i) => ({ evento: i.evento, ...(Number.isFinite(i.t) && i.t > 0 ? { em: i.t } : {}), ...(i.doTerminal ? { doTerminal: true as const } : {}) }))
  for (const pedido of permissoes.fila.pendentes(s.id)) {
    let cartao
    try {
      cartao = permissoes.cartao(s.id, pedido)
    } catch {
      cartao = undefined
    }
    itens.push({ evento: { tipo: 'permissao', pedido, ...(cartao ? { cartao } : {}) }, em: Date.now() })
  }
  return itens
}

const importacoesDoCodex = new Map<string, Promise<ResultadoDoHistoricoDoCodex>>()

/**
 * Só Codex com `sessao` (id da thread). Motor vivo: pergunta ao app-server dele; dormente ou em terminal: abre um app-server SÓ para
 * ler e fecha. Nunca `thread/resume` nem escrita na thread. O resultado passa por `mesclarHistorico` com o cache do cartão (o que o
 * cache já tem não duplica). Uma importação por cartão de cada vez.
 */
function importarHistoricoDoCodex(s: Sessao): Promise<ResultadoDoHistoricoDoCodex> {
  const andando = importacoesDoCodex.get(s.id)
  if (andando) return andando
  const p = importarSemTrava(s).finally(() => importacoesDoCodex.delete(s.id))
  importacoesDoCodex.set(s.id, p)
  return p
}

async function importarSemTrava(s: Sessao): Promise<ResultadoDoHistoricoDoCodex> {
  const sessao = s.espec.sessao && ID_VALIDO.test(s.espec.sessao) ? s.espec.sessao : undefined
  if (!sessao) return { ok: false, motivo: 'A conversa ainda não tem id: espere a primeira resposta do Codex.' }
  let lido: Awaited<ReturnType<typeof lerHistoricoComServidorProprio>> | null = null
  const motor = s.processo instanceof MotorDoCodex && s.processo.vivo ? s.processo : null
  if (motor) lido = await motor.lerHistorico()
  if (!lido || (!lido.ok && !motor?.vivo)) {
    const programa = programaDoCodexDaMaquina()
    if ('erro' in programa) return { ok: false, motivo: programa.erro }
    // no autoteste não abre o Codex de verdade (gastaria a conta), a não ser o de mentira
    if (AUTOTESTE && !programa.falso && !process.env.ORK_AGENTES_DE_VERDADE) return { ok: false, motivo: 'Autoteste: o Codex de verdade não abre aqui.' }
    const env: Record<string, string> = {}
    for (const [chave, valor] of Object.entries(process.env)) if (valor !== undefined) env[chave] = valor
    if (programa.falso) env.ELECTRON_RUN_AS_NODE = '1'
    lido = await lerHistoricoComServidorProprio({ programa: programa.arquivo, argumentos: programa.prefixo, cwd: pastaValida(s.espec.pasta), env, threadId: sessao, versaoDoApp: app.getVersion() })
  }
  if (!lido.ok) return { ok: false, motivo: lido.motivo }
  const doCodex = ordenarPorHora(itensDoCodex(lido.entradas))
  const todos = mesclarHistorico(historico.ler(s.id), doCodex)
  const recente = todos.length > MAX_ITENS_DO_RETRATO ? todos.slice(-MAX_ITENS_DO_RETRATO) : todos
  const itens = itensDoRetrato(s, recente)
  return { ok: true, itens, mensagensDoTerminal: contarDoTerminal(recente), ...(lido.truncado ? { truncado: true as const } : {}) }
}

/** Os canais do chat que são do motor (os de permissão e confiança são da frente B, registrados por `permissoes`). */
function registrarIpcDoChat(): void {
  ipcMain.handle(CANAIS_CHAT.disponivel, (_evento, agente: unknown): DisponibilidadeDoChat => disponibilidadeDoChat(agente))
  ipcMain.handle(CANAIS_CHAT.ligar, async (evento, id: unknown): Promise<RetratoDoChat | null> => {
    const s = daJanelaDona(evento, id)
    if (!s || (s.espec.agente !== 'claude' && s.espec.agente !== 'codex')) return null
    vigiar(evento.sender)
    const d = dadosDoChat(s)
    d.vistas.add(evento.sender)
    // o cache + o que veio do terminal (marcado); pedido de permissão aberto não é gravado, entra do estado de agora
    const itens = itensDoRetrato(s, await historicoCompletoAsync(historico, s.id, s.espec.agente === 'claude' ? s.espec.sessao : undefined, pastaClaude()))
    const mensagensDoTerminal = itens.filter((i) => i.doTerminal && (i.evento.tipo === 'usuario' || i.evento.tipo === 'texto')).length
    return { itens, mensagensDoTerminal, estado: estadoDoChat(s) }
  })
  // 1.9.17: o histórico do Codex feito no terminal (`thread/items/list`), fora do `ligar` porque pode levar segundos
  ipcMain.handle(CANAIS_CHAT.importarHistoricoCodex, (evento, id: unknown): Promise<ResultadoDoHistoricoDoCodex> => {
    const s = daJanelaDona(evento, id)
    if (!s || s.espec.agente !== 'codex') return Promise.resolve({ ok: false, motivo: 'só um cartão de Codex tem esse histórico' })
    return importarHistoricoDoCodex(s)
  })
  ipcMain.on(CANAIS_CHAT.desligar, (evento, id: unknown) => {
    const s = typeof id === 'string' ? sessoes.get(id) : undefined
    s?.chat?.vistas.delete(evento.sender)
  })
  ipcMain.handle(CANAIS_CHAT.enviar, async (evento, id: unknown, texto: unknown): Promise<boolean> => {
    const s = daJanelaDona(evento, id)
    if (typeof texto !== 'string' || !texto.trim() || texto.length > MAX_BYTES_POR_ESCRITA) return false // L1: texto inválido não acorda ninguém
    if (s && (s.dormente || acordando.has(s.id))) await acordar(s) // L1: se a caixa já está acordando, espera o mesmo processo
    const m = motorDe(s)
    if (!m) return false
    const aviso = ehComandoDeBarra(texto) ? null : tomarAviso(s!.id)
    const r = await m.enviar(comAviso(texto, aviso))
    if (aviso && r === 'encerrado') devolverAviso(s!.id, aviso) // L3: o aviso não se perde se a mensagem não saiu
    return r !== 'encerrado'
  })
  ipcMain.handle(CANAIS_CHAT.interromper, (evento, id: unknown): boolean => {
    const s = daJanelaDona(evento, id)
    return s ? interromperChat(s) : false
  })
  ipcMain.handle(CANAIS_CHAT.mudarModo, async (evento, id: unknown, modo: unknown): Promise<boolean> => {
    const s = daJanelaDona(evento, id)
    if (!s || (s.espec.agente !== 'claude' && s.espec.agente !== 'codex') || !modoValido(modo)) return false
    const m = motorDe(s)
    // sem processo, o modo fica guardado e vale quando o cartão abrir
    if (m && !(await m.mudarModo(modo))) return false
    s.espec = { ...s.espec, modoChat: modo }
    avisarMudou(s, { modo })
    return true
  })
  ipcMain.handle(CANAIS_CHAT.trocarMotor, async (evento, id: unknown, alvo: unknown, quando: unknown): Promise<ResultadoDaTroca> => {
    const s = daJanelaDona(evento, id)
    if (!s) return { ok: false, motivo: 'cartão não encontrado' }
    return trocarMotor(s.id, alvo as MotorDoCartao, quando as QuandoTrocar)
  })
  ipcMain.on(CANAIS_CHAT.desarmarTroca, (evento, id: unknown) => {
    const s = daJanelaDona(evento, id)
    if (s) desarmarTroca(s)
  })
  permissoes.registrar(ipcMain)
  definirTrocadorDeMotor(trocarMotor)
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
  if (deveDormir(espec)) {
    // conversa só no Chat guardada: nada sobe agora (o processo nasce quando o usuário escreve) e a vaga do teto fica livre
    s.dormente = true
    if (parouNoMeio(historico.ler(s.id).map((i) => i.evento))) historico.anexar(s.id, [{ tipo: 'aviso', texto: TEXTO_PAROU_AQUI }])
    if (livroDaTroca) avisarSobras(s, livroDaTroca)
    return s
  }
  if (vagasOcupadas(sessoes.values()) >= MAX_TERMINAIS) porNaFila(s)
  else iniciarProcesso(s)
  if (livroDaTroca) avisarSobras(s, livroDaTroca)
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
  if (saindo) return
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

/** Acorda a conversa guardada: sobe o processo (com --resume) e espera o motor existir (ou o chat avisar que não abriu). */
const acordando = new Map<string, Promise<boolean>>()
async function acordar(s: Sessao): Promise<boolean> {
  const em = acordando.get(s.id)
  if (em) return em // dois recados ao mesmo tempo esperam o mesmo processo subir
  if (!s.dormente) return !!motorDe(s)
  if (contaSeguraAbertura(s.espec.agente)) return false // 2.0: trocando de conta; o recado fica na fila
  // 1.9.14 (M1): acordar também respeita o teto: cheio, a conversa continua dormente e quem mandou sabe (false = ficou)
  if (vagasOcupadas(sessoes.values()) >= MAX_TERMINAIS) return false
  const p = (async () => {
    iniciarProcesso(s)
    const limite = Date.now() + 20_000
    while (sessoes.get(s.id) === s && !motorDe(s) && s.saiu === null && Date.now() < limite) await new Promise((r) => setTimeout(r, 50))
    return sessoes.get(s.id) === s && !!motorDe(s)
  })().finally(() => acordando.delete(s.id))
  acordando.set(s.id, p)
  return p
}

/** A caixa e o `ork` acordam a conversa guardada (só no Chat) antes de entregar um recado. false = não abriu (a mensagem fica na fila). */
export const acordarSessao = (id: string): Promise<boolean> => {
  const s = sessoes.get(id)
  return s ? acordar(s) : Promise.resolve(false)
}

/** 1.9.14: conversas FECHADAS (seção Fechadas) não têm sessão; guardo o nome para o `ork` dizer "está fechada" em vez de "ninguém se chama". */
const fechadas = new Map<string, { nome: string; espacoId: string }>()
export function conversaFechada(nome: string): string | null {
  const procurado = nome.trim().toLowerCase()
  for (const f of fechadas.values()) if (f.nome.toLowerCase() === procurado) return f.nome
  return null
}

/** `apagarCache`: o cartão acabou de verdade (apagado, fechado, espaço apagado). Fechar o app NÃO apaga a conversa. */
function encerrar(id: string, apagarCache = false): void {
  const s = sessoes.get(id)
  if (!s) return
  cancelarPedidosDe(id, 'fechou') // 1.9.15: antes de sair do mapa (a raiz que fecha ainda é achada para re-enraizar o time)
  if (apagarCache) {
    historico.apagar(id)
    esquecerAcao(id)
    fechadas.delete(id)
    if (s.espec.sessao) esquecerLeituraDoClaude(s.espec.sessao)
  }
  fechamentos.marcar(id, s.geracao)
  esquecerAvisos(id) // 1.9.14 (M2/L5): o que estava guardado para ele não vale mais
  sessoes.delete(id)
  s.esperandoConta = false // fechado enquanto esperava a troca de conta: quem segurava o objeto não fica esperando ele abrir
  if (s.fim) clearTimeout(s.fim)
  const processo = s.processo
  s.processo = null
  permissoes.fila.esquecer(id)
  if (s.chat) {
    s.chat.pararVigia?.()
    tirarChat(id)
  }
  // chat: a árvore ANTES do kill (o app-server do Codex tem filhos; `kill()` só derruba o pai e o taskkill /T depois falha)
  if (motorDe({ processo } as Sessao) && processo?.pid) matarArvores([processo.pid])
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

/** A janela guarda o id no cartão: manda esquecê-lo (id vazio) e tira também do main. */
function esquecerSessao(s: Sessao): void {
  const { sessao: _antiga, ...resto } = s.espec
  s.espec = resto as EspecTerminal
  descobertas.delete(s.id)
  const dono = donoDe(s.espacoId)
  const janela = dono !== undefined ? webContents.fromId(dono) : undefined
  if (janela && !janela.isDestroyed()) janela.send(CANAIS.sessao, s.id, '')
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
    (x.fechada === undefined || x.fechada === true) &&
    (x.fora === undefined || x.fora === true) &&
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
      s.chat?.vistas.delete(janela)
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

/** Cache de conversa de cartão que não existe em espaço nenhum (apagado com o app fechado). Se algum espaço não carregar, não apaga nada. */
export function limparHistoricosOrfaos(): number {
  const ids = idsDeCartoesSalvos()
  if (!ids) return 0
  for (const x of sessoes.keys()) ids.push(x) // cartão novo que o quadro ainda não gravou (L8)
  return historico.limparOrfaos(ids)
}

/** Os cartões gravados em todos os espaços; `null` = algum não carregou (então nada se apaga). */
function idsDeCartoesSalvos(): string[] | null {
  const ids: string[] = []
  for (const id of idsDosEspacos()) {
    const e = lerEspacoSalvo(id)
    if (!e) return null
    // 1.9.14: térreo, andares E o `fora` (conversas só no Chat): esquecer o `fora` apagaria o cache de quem está nele
    const planos = planosComTerminais(e as { andares?: readonly { nos?: Array<{ id: string; tipo: string }> }[]; fora?: { nos?: Array<{ id: string; tipo: string }> }; nos?: Array<{ id: string; tipo: string }> })
    for (const p of planos) for (const n of p.nos ?? []) if (n.tipo === 'terminal') ids.push(n.id)
  }
  return ids
}

export function registrarTerminais(): void {
  // D1: a linha "Você → <agente>" entra na conversa do Maestro pelo mesmo caminho dos outros eventos
  ligarPublicador((id, ev) => {
    const s = sessoes.get(id)
    if (s) publicarDoChat(s, ev)
  })
  registrarIpcDoChat()
  registrarTrocaDeConta()
  setTimeout(() => {
    try {
      limparHistoricosOrfaos()
    } catch {
      // limpeza é só higiene
    }
  }, 15_000).unref?.()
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
      // 1.9.14: conversa fechada (seção Fechadas): para na hora e GUARDA (o cache fica); reabrir tira a marca e cria com --resume
      if (!espec.fechada) fechadas.delete(espec.id)
      if (espec.fechada) {
        fechadas.set(espec.id, { nome: espec.nome, espacoId })
        if (s) {
          if (motorDe(s)?.estado().situacao === 'trabalhando') historico.anexar(s.id, [{ tipo: 'aviso', texto: 'Parou aqui (a conversa foi fechada)' }])
          encerrar(s.id, false)
        }
        continue
      }
      if (s) {
        if (s.fim) clearTimeout(s.fim)
        s.fim = null
        const sessao = sessaoQueFica(espec, s.espec)
        // trocou de agente (M-ORK-27): a conversa descoberta do agente que saiu não volta para a janela na resposta
        if (!sessao) descobertas.delete(espec.id)
        // 1.9.13: motor e modo de um cartão que já existe são do principal (trocar de motor muda o processo); a janela segue o aviso
        const mesmoAgente = espec.agente === s.espec.agente
        const motor = mesmoAgente ? s.espec.motor : espec.motor
        const modoChat = mesmoAgente ? s.espec.modoChat : espec.modoChat
        const antes = s.espec
        s.espec = { ...espec, sessao, motor, modoChat }
        if (mesmoAgente && (espec.motor !== antes.motor || espec.modoChat !== antes.modoChat)) {
          avisarMudou(s, { ...(espec.motor !== antes.motor ? { motor: motorDoCartao(antes) } : {}), ...(espec.modoChat !== antes.modoChat ? { modo: modoDoCartao(antes) } : {}) })
        }
        s.avisoModelo = aviso
      } else {
        const nova = criarSessao(espacoId, espec, aviso)
        nova.avisoModelo = aviso
      }
    }
    darVagaAosQueEsperam()
    for (const s of sessoes.values()) {
      if (s.espacoId === espacoId && !ids.has(s.id) && !s.fim) s.fim = setTimeout(() => encerrar(s.id, true), FOLGA_AO_APAGAR)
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
    if (destinoDaEscrita(subidaDe(s), dados, s.retidas?.texto ?? '') === 'reter') {
      const limite = s.retidas?.limite ?? setTimeout(() => soltarRetidas(s, true, true), LIMITE_DA_SUBIDA_MS)
      s.retidas = { texto: (s.retidas?.texto ?? '') + dados, limite }
      return
    }
    // o que passa na frente de teclas guardadas as leva junto, na ordem em que foram dadas
    soltarRetidas(s, true, true)
    s.processo.write(dados)
  })

  ipcMain.on(CANAIS.redimensionar, (evento, id: unknown, colunas: unknown, linhas: unknown) => {
    const c = inteiroEntre(colunas, 2, MAX_COLUNAS)
    const l = inteiroEntre(linhas, 1, MAX_LINHAS)
    const s = daJanelaDona(evento, id)
    if (!s || !c || !l || (c === s.espelho.cols && l === s.espelho.rows)) return
    s.processo?.resize?.(c, l)
    s.espelho.resize(c, l)
  })

  // troca de agente no mesmo cartão: o processo antigo sai e o novo entra com a espec que já chegou pelo
  // `sincronizar`. A tela é zerada porque o que estava escrito nela era a conversa de outro agente.
  ipcMain.on(CANAIS.trocar, (evento, id: unknown, antesBruto?: unknown) => {
    const s = daJanelaDona(evento, id)
    if (!s) return
    // Codex em chat: trocar modelo/esforço NÃO reabre o app-server (a espec nova já chegou pelo `sincronizar` e o motor a lê a cada
    // `turn/start`); reabrir mataria o turno e, antes da 1ª resposta, ainda perderia a conversa
    if (trocaSoAjustaModelo({ agente: motorDe(s)?.agente ?? null, comando: s.comandoAberto }, s.espec)) return
    // sem processo vivo (dormente, bloqueado, saiu) e só modelo/esforço: grava a espec e nada mais (reabrir apagaria o histórico do chat)
    if (trocaSoGravaEspec({ temProcesso: !!s.processo, antes: antesDoPedido(antesBruto) }, s.espec)) return
    const processo = s.processo
    s.processo = null
    if (motorDe({ processo } as Sessao)) permissoes.fila.negarTodos(s.id, 'fechou')
    desarmarTroca(s)
    tirarChat(s.id)
    s.chat = chatDepoisDaTroca(s.chat) // #405: quem olha a conversa segue recebendo do processo novo
    historico.apagar(s.id)
    if (motorDe({ processo } as Sessao) && processo?.pid) matarArvores([processo.pid])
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
    // o Codex em chat abre depois de ler o config.toml (assíncrono): `abrindo` = a abertura foi aceita e está a caminho
    return !!s.processo || !!s.chat?.abrindo || !!s.esperandoConta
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
    // 2.0: o cartão que espera a troca de conta existe e vai abrir: quem pediu o segura (`aguardarPronto` espera)
    if (s?.processo || (s?.esperandoConta && !s.fim)) return s
  }
  return undefined
}

export const encerrarAgora = (id: string): void => encerrar(id, true)

/** O usuário disse, pelo selo do cartão, que o campo está limpo: a caixa pode entregar. */
export function esquecerRascunho(id: string): void {
  const s = sessoes.get(id)
  if (s) s.usuario = entradaVazia()
}

export function encerrarDoEspaco(espacoId: string): void {
  for (const s of [...sessoes.values()]) if (s.espacoId === espacoId) encerrar(s.id, true)
  cordas.delete(espacoId)
}

export function encerrarTodos(): void {
  saindo = true
  encerrarTrocaDeConta() // 2.0: o `claude auth login` aberto não sobrevive ao app
  encerrarLeitoresDoCodex() // 1.9.17: o app-server aberto só para ler uma conversa não sobrevive ao app
  // os pids antes de encerrar: depois do `encerrar` a sessão já não tem processo para perguntar
  const pids = [...sessoes.values()].flatMap((s) => (s.processo?.pid ? [s.processo.pid] : []))
  // as árvores ANTES: um `kill()` do chat derruba o pai e o `taskkill /T` no pid já morto falha (L6 da revisão)
  matarArvores(pids)
  for (const id of [...sessoes.keys()]) encerrar(id)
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
 * A camada `so/` resolve pela raiz (Windows: `taskkill /T`, que mata o shell e tudo o que desceu dele; nos outros sistemas o
 * kill do node-pty basta, por enquanto).
 */
function matarArvores(pids: number[]): void {
  // node-pty 1.2: o `pid` do pty é 0 até o ConPTY conectar, e matar a árvore do 0 alcança o que não é nosso
  sistema.encerrarArvores(pids.filter((pid) => pid > 0), 4000)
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
