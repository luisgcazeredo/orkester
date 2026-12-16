// Chat (1.9.13): o modo sem tela do Claude (`claude -p` com eventos JSON). Puro: sem disco, sem Electron.
// Formato MEDIDO no E0 (claude 2.1.337, 07/12/2026; .contexto/1913-E0.md). Tudo aqui é tolerante: linha que não
// se entende vira nada, nunca erro. Este arquivo é o CONTRATO das frentes B, C, D e E (tipos primeiro, corpos no fim).
import type { EspecTerminal } from './api'
import type { SituacaoDoAgente } from './automacoes'
import type { CartaoDePermissao, ConfiancaDaPasta, ResultadoDeConfiar } from './permissaoDoChat'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { aplicarModelo } from './modelos.ts'

// ---------- motor e modo ----------

/** Como o cartão de Claude ou Codex abre (1.9.16: Codex também): terminal (pty, o de sempre) ou chat (processo sem tela). Ausente = terminal. */
export type MotorDoCartao = 'terminal' | 'chat'
export const MOTORES_DO_CARTAO: readonly MotorDoCartao[] = ['terminal', 'chat']
export const motorValido = (m: unknown): m is MotorDoCartao => m === 'terminal' || m === 'chat'

/** Os modos do Claude, com o valor da CLI (`--permission-mode` e `set_permission_mode`). Nomes em pt: frente B. */
export type ModoDePermissao = 'plan' | 'default' | 'acceptEdits' | 'auto' | 'bypassPermissions'
export const MODOS_DE_PERMISSAO: readonly ModoDePermissao[] = ['plan', 'default', 'acceptEdits', 'auto', 'bypassPermissions']
/** Modo com que o chat nasce (escolha do Luís, 07/12/2026, §6 do plano: o mesmo do Claude do VSCode). */
export const MODO_INICIAL_DO_CHAT: ModoDePermissao = 'auto'
export const modoValido = (m: unknown): m is ModoDePermissao => typeof m === 'string' && (MODOS_DE_PERMISSAO as readonly string[]).includes(m)

/** Nota que vai no `deny` quando o usuário não escreveu nenhuma: nota vazia dá erro 400 da API (E0.4). */
export const NOTA_PADRAO_DO_DENY = 'O usuário rejeitou.'
/** Notas do app quando ele mesmo nega um pedido (troca de motor, fechamento, interrupção). */
export const NOTA_DENY_TROCA = 'Negado: o usuário trocou de modo (chat/terminal).'
export const NOTA_DENY_FECHOU = 'Negado: a conversa foi fechada.'
export const NOTA_DENY_INTERROMPEU = 'Negado: o usuário interrompeu.'

// ---------- permissão (formato medido: control_request can_use_tool) ----------

/** Um pedido de permissão do agente (`control_request` `can_use_tool`). */
export interface PedidoDePermissao {
  /** `request_id` do pedido: é com ele que a resposta volta. */
  id: string
  /** `tool_use_id` da ferramenta (liga o pedido ao cartão da ferramenta na conversa). Codex: o `itemId`. */
  usoId: string
  /** Nome da ferramenta como o Claude manda: `Write`, `Edit`, `MultiEdit`, `NotebookEdit`, `Bash`, `PowerShell`… */
  ferramenta: string
  nomeExibido?: string
  entrada: Record<string, unknown>
  descricao?: string
  /** `permission_suggestions` como vieram (ex.: `setMode acceptEdits`); só a frente B interpreta. */
  sugestoes: unknown[]
  /**
   * 1.9.16 (Codex): as decisões que o motor aceita para este pedido (`availableDecisions` do app-server, ex.: `accept`,
   * `acceptWithExecpolicyAmendment`, `cancel`). A tela mostra só os botões que cabem nelas. Ausente = o Claude de hoje
   * (Aceitar / Rejeitar / Aceitar e não perguntar mais).
   */
  decisoes?: string[]
}

/** O que o usuário decidiu. Só a janela responde; `ork` e MCP nunca (1.9.11 §7). */
export interface RespostaDePermissao {
  id: string
  aceitar: boolean
  /** Nota do usuário: no `deny` volta ao agente. Vazia/ausente = `NOTA_PADRAO_DO_DENY`. */
  nota?: string
  /** Só no `deny`: a nota foi DIGITADA pelo usuário e vira fala dele (1.9.13 M1). Notas fixas do app ("Não responder") não. */
  comFala?: boolean
  /** `allow` com entrada trocada (`updatedInput`). */
  entradaNova?: Record<string, unknown>
  /**
   * "Aceitar e não perguntar mais nesta conversa": muda o modo junto. No Codex (1.9.16, E0.2b) isto é o ÚNICO jeito:
   * aceita este pedido (`accept`) e o motor troca o modo para o próximo `turn/start`; `acceptForSession` NÃO evita o
   * próximo pedido no Windows e `acceptWithExecpolicyAmendment` grava regra no config do usuário: nenhum dos dois é usado.
   */
  modo?: ModoDePermissao
}

// ---------- eventos normalizados (o que a tela e o cache recebem) ----------

/** Estado do chat de um cartão, para a caixa, o kanban e a tela. */
export interface EstadoDoChat {
  /** `encerrado` = sem processo; `trabalhando` = rodada aberta; `pergunta` = permissão pendente; `livre` = ocioso. */
  situacao: SituacaoDoAgente
  modo: ModoDePermissao
  /** Id da conversa (o mesmo do terminal: Claude = id da sessão; Codex = `threadId`, o de `codex resume`). */
  sessao?: string
  modelo?: string
  /** Pedidos de permissão esperando o usuário, em ordem. */
  pendentes: PedidoDePermissao[]
  /** 1.9.14 (item 5): conversa guardada, sem processo: `situacao` segue 'livre' (recado e `ork pedir` a acordam), mas a tela diz "dormindo: escreva para acordar". Ausente = acordada. */
  dormente?: true
  /** Troca de motor armada ("quando terminar"). */
  trocaArmada?: MotorDoCartao
  /** Versão da CLI que abriu (Claude: do `system/init`; Codex, 1.9.16: do `initialize.userAgent`, ex. `0.177.4`). */
  versao?: string
  /** O chat não abriu e por quê: pasta que o Claude não confia, Claude fora do PATH, ou a CLI não fala o modo chat. */
  bloqueio?: BloqueioDoChat
}

/** Por que o chat não abriu. `sem-codex` (1.9.16): Codex fora do PATH ou sem o `codex.exe` do pacote. `sem-confianca` vale para os dois motores. */
export type BloqueioDoChat = 'sem-confianca' | 'sem-claude' | 'sem-codex' | 'sem-suporte'

export type ResultadoDaRodada = 'ok' | 'erro' | 'interrompida'

export type EventoDoChat =
  /** O processo abriu (ou reabriu) e disse quem é. */
  | { tipo: 'iniciou'; sessao?: string; modelo?: string; modo?: ModoDePermissao; versao?: string }
  /** Mensagem do usuário (eco `isReplay`). `de` = recado de outro agente (selo "de <nome>"). */
  | { tipo: 'usuario'; texto: string; de?: string; /** 1.9.14: "Você → <para>": o usuário escreveu direto a um agente do time (`time.escrever`); só aparece na conversa da raiz. */ para?: string; /** 1.9.14 (item 2): avisos que foram junto com a mensagem ("[ork · aviso] O usuário escreveu direto a X: «…»", um por linha), já tirados do `texto`: a tela desenha à parte. */ aviso?: string }
  /** Pedaço de texto da resposta chegando (`text_delta`); `bloco` agrupa os pedaços de uma mesma fala. */
  | { tipo: 'texto-delta'; bloco: number; texto: string }
  /** Fala completa do agente (mensagem `assistant`, bloco `text`). */
  | { tipo: 'texto'; texto: string; pai?: string }
  /** Pensamento (`thinking`); `texto` vem vazio com frequência (E0.6). */
  | { tipo: 'pensamento'; texto: string }
  /** Uma ferramenta começou a ser escrita. */
  | { tipo: 'ferramenta-inicio'; id: string; nome: string }
  /** Código ao vivo: o que já dá para ler da entrada ainda incompleta (acumulador de `input_json_delta`). */
  | { tipo: 'ao-vivo'; id: string; nome: string; arquivo?: string; conteudo?: string; antigo?: string; comando?: string; bytes: number }
  /** Entrada completa da ferramenta. */
  | { tipo: 'ferramenta'; id: string; nome: string; entrada: Record<string, unknown>; pai?: string }
  /** Resultado da ferramenta (`tool_result`). */
  | { tipo: 'resultado'; id: string; erro: boolean; texto: string; pai?: string }
  /** `cartao` (frente B, com o diff contra o arquivo de hoje) vai junto quando o principal consegue montá-lo. */
  | { tipo: 'permissao'; pedido: PedidoDePermissao; cartao?: CartaoDePermissao }
  | { tipo: 'permissao-resolvida'; id: string; usoId: string; aceita: boolean; nota?: string; porTroca?: boolean }
  | { tipo: 'modo'; modo: ModoDePermissao }
  /** Fim da rodada (`result`). A fala cortada de uma rodada interrompida FICA (E0.7). */
  | { tipo: 'fim'; resultado: ResultadoDaRodada; texto?: string; erro?: string; custo?: number; duracaoMs?: number }
  /** O app mudou o estado (livre/trabalhando/pergunta/encerrado): a tela redesenha o cabeçalho e a caixa. */
  | { tipo: 'estado'; estado: EstadoDoChat }
  /** Aviso do app (não é do agente): CLI sem suporte, processo que saiu, troca de motor. */
  | { tipo: 'aviso'; texto: string; grave?: boolean }

// ---------- API da janela (preload `window.ork.chat`) ----------

/** O que a janela recebe ao se ligar à conversa: o que já aconteceu (limite de memória) e o estado de agora. */
export interface ItemDoRetrato {
  evento: EventoDoChat
  /** 1.9.14: hora do evento (ms desde 1970): a do cache do Orkester, ou o timestamp da linha do .jsonl do Claude. Ausente = pedido aberto agora (vale a hora de agora). */
  em?: number
  /** Veio de rodada feita no terminal (lida do .jsonl do Claude): a tela agrupa em "── do terminal · N mensagens ──". */
  doTerminal?: true
}
export interface RetratoDoChat {
  /** A conversa em ordem: cache do Orkester + o que veio do terminal + pedidos de permissão abertos agora. */
  itens: ItemDoRetrato[]
  /** Quantas falas (usuário + agente) vieram do terminal. */
  mensagensDoTerminal: number
  estado: EstadoDoChat
}

export type QuandoTrocar = 'agora' | 'terminar' | 'interromper'
export type ResultadoDaTroca =
  | { ok: true; /** `armada` = vai trocar quando o agente terminar */ quando: 'feita' | 'armada' }
  | { ok: false; motivo: string; /** o chat não abre porque o Claude não confia na pasta: oferecer Confiar ou ficar em terminal */ bloqueio?: 'sem-confianca'; /** por que recusou: `ocupado` = o menu "quando terminar / interromper"; `rascunho` = só um aviso */ recusa?: 'ocupado' | 'rascunho' }

/** Resposta de `chat.disponivel(agente)`: o programa do chat existe nesta máquina? (1.9.16, item 13: a Nova conversa diz logo.) */
export type DisponibilidadeDoChat = { ok: true; versao?: string } | { ok: false; bloqueio: 'sem-claude' | 'sem-codex'; motivo: string }

/**
 * 1.9.17 (E0.2): o histórico de uma conversa do Codex que teve rodadas no TERMINAL (TUI), lido pelo app-server
 * (`thread/items/list`, paginado). Os itens vêm já mesclados com o cache do Orkester (`mesclarHistorico`), marcados
 * `doTerminal`, como no Claude. `truncado`: a thread passou do teto e só a cauda veio.
 */
export type ResultadoDoHistoricoDoCodex =
  | { ok: true; itens: ItemDoRetrato[]; mensagensDoTerminal: number; truncado?: true }
  | { ok: false; motivo: string }

export interface ApiChat {
  /**
   * 1.9.17: o histórico do Codex do cartão (só Codex com `sessao`). Fora do `ligar` porque pode levar segundos (thread
   * grande, servidor que sobe): a tela desenha o retrato do cache na hora e troca pelo resultado quando ele chega.
   */
  importarHistoricoCodex(id: string): Promise<ResultadoDoHistoricoDoCodex>
  /** 1.9.16: o programa do chat do agente (`claude` ou `codex`) foi achado? Sem abrir processo de conversa. */
  disponivel(agente: 'claude' | 'codex'): Promise<DisponibilidadeDoChat>
  /** Liga o cartão à conversa: devolve o retrato e passa a receber os eventos (`aoEvento`). */
  ligar(id: string): Promise<RetratoDoChat | null>
  desligar(id: string): void
  /** Mensagem do usuário. Com a rodada aberta, o app segura na fila dele (a CLI também enfileira). */
  enviar(id: string, texto: string): Promise<boolean>
  /** Para a rodada (`interrupt`); nada é desfeito. */
  interromper(id: string): Promise<boolean>
  /** `set_permission_mode`: vale na hora, sem reabrir. */
  mudarModo(id: string, modo: ModoDePermissao): Promise<boolean>
  /** Chat ⇄ Terminal. Claude e Codex. */
  trocarMotor(id: string, alvo: MotorDoCartao, quando: QuandoTrocar): Promise<ResultadoDaTroca>
  /** Desarma a troca "quando terminar". */
  desarmarTroca(id: string): void
  /** Frente B: o usuário respondeu a um pedido de permissão. */
  responderPermissao(id: string, resposta: RespostaDePermissao): Promise<boolean>
  /** Frente B (B4): o Claude confia na pasta do cartão? (pasta, ancestral ou raiz do repositório.) */
  pastaConfiavel(id: string): Promise<ConfiancaDaPasta>
  /** "Confiar nesta pasta": só o clique do usuário; grava uma chave no `~/.claude.json`. Depois o cartão reabre em chat com `terminal.reiniciar`. */
  confiarNaPasta(id: string): Promise<ResultadoDeConfiar>
  aoEvento(id: string, ouvinte: (evento: EventoDoChat) => void): () => void
  /**
   * O principal mudou o motor e/ou o modo de um cartão (troca feita, `ork motor`, "aceitar e não perguntar mais"):
   * a janela grava no nó do quadro. O principal manda; `sincronizar` não desfaz isso.
   */
  aoMudarCartao(ouvinte: (id: string, mudanca: { motor?: MotorDoCartao; modo?: ModoDePermissao }) => void): void
}

// ---------- o que o processo principal guarda por cartão em chat ----------

/** O "processo" atrás de uma Sessao: o pty do terminal ou o filho do chat. `pty.IPty` já cabe aqui. */
export interface ProcessoDoCartao {
  readonly pid: number
  /** Terminal: bytes para o teclado. Chat: não faz nada (use `MotorDoChat.enviar`). */
  write(dados: string): void
  kill(): void
  resize?(colunas: number, linhas: number): void
}

// ---------- o motor atrás da Sessao (1.9.16) ----------

/** O que `enviar` diz: `saiu` = o eco voltou; `incerto` = escrito sem eco; `encerrado` = sem processo. (Igual ao `ResultadoDoEnvio` de `main/motorChat.ts`.) */
export type ResultadoDoEnvioDoMotor = 'saiu' | 'incerto' | 'encerrado'

/**
 * A superfície que a Sessao e o `terminais.ts` usam de um cartão em chat. `MotorDoChat` (Claude, `main/motorChat.ts`) já a
 * cumpre; `MotorDoCodex` (`main/motorCodex.ts`, frente A) a imita. `motorDe` passa a checar `ehMotorDeConversa`, não `instanceof`.
 */
export interface MotorDeConversa extends ProcessoDoCartao {
  /** Qual CLI está por trás (linha de retomada, confiança, mensagens). Ausente = Claude (o \`MotorDoChat\` de hoje não declara). */
  readonly agente?: 'claude' | 'codex'
  readonly vivo: boolean
  readonly rodadaAberta: boolean
  estado(): EstadoDoChat
  /** Entrada crua do app: o `control_response` da fila de permissão (o Codex o traduz para o id JSON-RPC). */
  escreverBruto(objeto: unknown): boolean
  /** Mensagem do usuário (`de` = recado de outro agente). Codex com o turno aberto vira `turn/steer`, sem fila. */
  enviar(texto: string, de?: string, prazo?: number): Promise<ResultadoDoEnvioDoMotor>
  interromper(): boolean
  /** Vale já (Claude: `set_permission_mode`); no Codex vale no PRÓXIMO `turn/start`. */
  mudarModo(modo: ModoDePermissao): Promise<boolean>
  definirModo(modo: ModoDePermissao): void
  fecharEntrada(): void
  aguardarSaida(ms: number): Promise<boolean>
  aguardarLivre(ms: number): Promise<boolean>
}

/** Só o formato: um objeto com a superfície do motor (as provas e o `motorDe` usam; não confere os tipos dos corpos). */
export const ehMotorDeConversa = (p: unknown): p is MotorDeConversa =>
  !!p && typeof p === 'object' && typeof (p as MotorDeConversa).enviar === 'function' && typeof (p as MotorDeConversa).escreverBruto === 'function' && typeof (p as MotorDeConversa).estado === 'function'

// ---------- a linha do chat ----------

export interface OpcoesDaLinhaDoChat {
  /** A conversa do Claude já existe em disco (`conversaDoClaudeExiste`)? Sim: `--resume`; não: `--session-id`. */
  existe: boolean
  /** Modo de permissão do cartão (padrão: o do cartão, ou `MODO_INICIAL_DO_CHAT`). */
  modo?: ModoDePermissao
}

const ID_DA_CONVERSA = /^[0-9a-f-]{36}$/i
const TOKEN = /(?:"[^"]*"|'[^']*'|\S)+/g
const semAspas = (s: string): string => s.replace(/^(["'])(.*)\1$/, '$2')
const tokens = (comando: string): string[] => (comando.match(TOKEN) ?? []).map(semAspas)
const ehClaude = (t: string | undefined): boolean => !!t && /^claude(\.exe|\.cmd)?$/i.test(t.replace(/^.*[\\/]/, ''))

/** Flags do comando do cartão que o chat mantém (o resto o chat decide sozinho). `n` = quantos valores seguem (`Infinity` = até a próxima flag). */
const FLAGS_QUE_FICAM: Record<string, number> = {
  '--model': 1,
  '--effort': 1,
  '--add-dir': Infinity,
  '--append-system-prompt': 1,
  '--settings': 1,
  '--mcp-config': Infinity,
  '--allowedTools': Infinity,
  '--disallowedTools': Infinity
}

/** Só as flags permitidas do comando do cartão (nada de `-p`, `--resume`, modo, entrada/saída: o chat põe as dele). */
function flagsQueFicam(comando: string): string[] {
  const t = tokens(comando)
  if (!ehClaude(t[0])) return []
  const fica: string[] = []
  for (let i = 1; i < t.length; i++) {
    const [nome, junto] = t[i].split(/=(.*)/s, 2)
    const n = FLAGS_QUE_FICAM[nome]
    if (n === undefined) continue
    if (junto !== undefined) {
      fica.push(nome, junto)
      continue
    }
    const valores: string[] = []
    while (valores.length < n && i + 1 < t.length && !t[i + 1].startsWith('-')) valores.push(t[++i])
    if (valores.length) fica.push(nome, ...valores)
  }
  return fica
}

/** O modo com que o cartão abre no chat: o escolhido; senão o que o comando já pedia; senão o modo inicial do chat. */
export function modoDoCartao(espec: Pick<EspecTerminal, 'modoChat' | 'comando'>): ModoDePermissao {
  if (modoValido(espec.modoChat)) return espec.modoChat
  const t = tokens(espec.comando ?? '')
  if (ehClaude(t[0])) {
    for (let i = 1; i < t.length; i++) {
      if (t[i] === '--dangerously-skip-permissions') return 'bypassPermissions'
      const [nome, junto] = t[i].split(/=(.*)/s, 2)
      if (nome === '--permission-mode') {
        const v = junto ?? t[i + 1]
        if (modoValido(v)) return v
      }
    }
  }
  return MODO_INICIAL_DO_CHAT
}

/** Qual motor o cartão usa: Claude e Codex (1.9.16) abrem em chat; shell, ausente ou desconhecido = terminal (dados antigos abrem iguais). */
export const motorDoCartao = (espec: Pick<EspecTerminal, 'motor' | 'agente'>): MotorDoCartao => ((espec.agente === 'claude' || espec.agente === 'codex') && espec.motor === 'chat' ? 'chat' : 'terminal')

/** Põe `--permission-mode <modo>` numa linha de comando do Claude (tira a flag velha, sem empilhar). Outro motor: igual. */
export function comModoDePermissao(comando: string, modo: ModoDePermissao): string {
  const pedacos = comando.match(TOKEN) ?? []
  if (!ehClaude(semAspas(pedacos[0] ?? ''))) return comando
  const resto: string[] = []
  for (let i = 1; i < pedacos.length; i++) {
    const p = semAspas(pedacos[i])
    if (p === '--dangerously-skip-permissions' || p.startsWith('--permission-mode=')) continue
    if (p === '--permission-mode') {
      i++
      continue
    }
    resto.push(pedacos[i])
  }
  return [pedacos[0], '--permission-mode', modo, ...resto].join(' ')
}

/**
 * A linha do chat: lista de argumentos para o `spawn` (sem shell, sem aspas), na ordem medida no E0:
 * `-p` + entrada/saída em stream-json + parciais + eco + `--permission-prompt-tool stdio` (o `host` sozinho não pergunta)
 * + o modo + modelo/esforço/extras do cartão + `--resume` (a conversa já existe) ou `--session-id` (nasce com o id do cartão).
 */
export function argumentosDoChat(espec: EspecTerminal, opcoes: OpcoesDaLinhaDoChat): string[] {
  const comando = aplicarModelo('claude', (espec.comando ?? '').trim() || 'claude', espec.modelo, espec.esforco)
  const sessao = espec.sessao && ID_DA_CONVERSA.test(espec.sessao) ? espec.sessao : null
  return [
    '-p',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--replay-user-messages',
    '--permission-prompt-tool', 'stdio',
    '--permission-mode', opcoes.modo ?? modoDoCartao(espec),
    ...flagsQueFicam(comando),
    ...(sessao ? [opcoes.existe ? '--resume' : '--session-id', sessao] : [])
  ]
}

// ---------- linhas e entrada parcial ----------

/** Parte o que chegou do pipe em linhas completas; a linha cortada no meio volta em `resto` para a próxima chamada. */
export function separarLinhas(resto: string, pedaco: string): { linhas: string[]; resto: string } {
  const todo = resto + pedaco
  const partes = todo.split('\n')
  const novoResto = partes.pop() ?? ''
  return { linhas: partes.map((l) => l.replace(/\r$/, '')).filter((l) => l.trim() !== ''), resto: novoResto }
}

/** O que dá para ler de uma entrada de ferramenta ainda aberta (JSON incompleto). */
export interface LeituraParcial {
  arquivo?: string
  conteudo?: string
  antigo?: string
  comando?: string
}

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', '\\': '\\', '/': '/' }

/** Lê uma string JSON que começa na aspa `i`; `completa` = achou a aspa que fecha. Escape cortado no fim fica de fora. */
function lerString(j: string, i: number): { valor: string; fim: number; completa: boolean } {
  let valor = ''
  let k = i + 1
  while (k < j.length) {
    const c = j[k]
    if (c === '"') return { valor, fim: k + 1, completa: true }
    if (c !== '\\') {
      valor += c
      k++
      continue
    }
    const e = j[k + 1]
    if (e === undefined) break
    if (e === 'u') {
      const hex = j.slice(k + 2, k + 6)
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) break
      valor += String.fromCharCode(parseInt(hex, 16))
      k += 6
      continue
    }
    valor += ESCAPES[e] ?? e
    k += 2
  }
  return { valor, fim: j.length, completa: false }
}

/** Pula um valor que não é string (número, objeto, lista) a partir de `i`; `-1` se ele ainda está aberto. */
function pularValor(j: string, i: number): number {
  let fundo = 0
  for (let k = i; k < j.length; k++) {
    const c = j[k]
    if (c === '"') {
      const s = lerString(j, k)
      if (!s.completa) return -1
      k = s.fim - 1
    } else if (c === '{' || c === '[') fundo++
    else if (c === '}' || c === ']') {
      if (fundo === 0) return k
      fundo--
      if (fundo === 0) return k + 1
    } else if (c === ',' && fundo === 0) return k
  }
  return -1
}

const CHAVES_AO_VIVO: Record<string, keyof LeituraParcial> = {
  file_path: 'arquivo',
  notebook_path: 'arquivo',
  content: 'conteudo',
  new_string: 'conteudo',
  new_source: 'conteudo',
  old_string: 'antigo',
  command: 'comando'
}

/**
 * Acumulador de `input_json_delta`: lê, de um JSON ainda aberto, os campos que a tela quer ver crescer (arquivo,
 * texto novo, texto velho, comando). Em E0.6 as chaves chegam na ordem `file_path` → `content`, então o caminho vem cedo.
 * A última string, se ainda aberta, entra com o que já chegou. Nunca lança.
 */
export function lerParcial(jsonParcial: string): LeituraParcial {
  const saida: LeituraParcial = {}
  const j = jsonParcial
  let i = j.indexOf('{')
  if (i < 0) return saida
  i++
  while (i < j.length) {
    while (i < j.length && /[\s,]/.test(j[i])) i++
    if (j[i] !== '"') break
    const chave = lerString(j, i)
    if (!chave.completa) break
    i = chave.fim
    while (i < j.length && /\s/.test(j[i])) i++
    if (j[i] !== ':') break
    i++
    while (i < j.length && /\s/.test(j[i])) i++
    if (i >= j.length) break
    if (j[i] === '"') {
      const v = lerString(j, i)
      const alvo = CHAVES_AO_VIVO[chave.valor]
      if (alvo) saida[alvo] = v.valor
      if (!v.completa) break
      i = v.fim
    } else {
      const fim = pularValor(j, i)
      if (fim < 0) break
      i = fim
    }
  }
  return saida
}

// ---------- o leitor de eventos ----------

type Json = Record<string, unknown>
const objeto = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null)
const texto = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Texto de um `content` (string ou lista de blocos `text`). */
/** Marca do aviso que o Orkester põe ANTES do recado ao Maestro (o modelo reconhece o bloco; a tela o tira do balão). */
export const MARCA_DO_AVISO = '[ork · aviso]'

/** Tira do começo do texto o bloco de avisos (linhas `[ork · aviso] …` seguidas de uma linha em branco). Sem bloco: tudo é texto. */
export function separarAviso(t: string): { texto: string; aviso?: string } {
  if (!t.startsWith(MARCA_DO_AVISO)) return { texto: t }
  const fim = t.search(/\r?\n\r?\n/)
  const bloco = fim < 0 ? t : t.slice(0, fim)
  const linhas = bloco.split(/\r?\n/)
  if (!linhas.every((l) => l.startsWith(MARCA_DO_AVISO))) return { texto: t }
  const resto = fim < 0 ? '' : t.slice(fim).replace(/^\r?\n\r?\n/, '')
  return { texto: resto, aviso: linhas.map((l) => l.slice(MARCA_DO_AVISO.length).trim()).join('\n') }
}

function textoDoConteudo(c: unknown): string {
  if (typeof c === 'string') return c
  if (!Array.isArray(c)) return ''
  return c
    .map((b) => {
      const o = objeto(b)
      return o && o.type === 'text' ? texto(o.text) : ''
    })
    .filter(Boolean)
    .join('\n')
}

/**
 * Normalizador: uma linha do protocolo vira zero ou mais eventos. Guarda entre linhas só o que precisa: os blocos de
 * uma mensagem em andamento (para juntar os pedaços de entrada de uma ferramenta) e se a rodada foi interrompida.
 * Linha que não é JSON, tipo desconhecido, campo faltando: nada (o chat não quebra com a versão seguinte da CLI).
 */
export class LeitorDoChat {
  private blocos = new Map<number, { tipo: 'texto' | 'ferramenta' | 'pensamento'; id?: string; nome?: string; json: string; bloco: number; pensamento: string }>()
  private proximoBloco = 1
  private interrompida = false
  private visto = new Set<string>()
  private iniciou = false

  ler(linha: string): EventoDoChat[] {
    let bruto: unknown
    try {
      bruto = JSON.parse(linha)
    } catch {
      return []
    }
    const o = objeto(bruto)
    return o ? this.lerObjeto(o) : []
  }

  lerObjeto(o: Json): EventoDoChat[] {
    try {
      switch (o.type) {
        case 'system':
          return this.sistema(o)
        case 'stream_event':
          return this.parcial(o)
        case 'assistant':
          return this.assistente(o)
        case 'user':
          return this.usuario(o)
        case 'result':
          return this.resultado(o)
        case 'control_request':
          return this.pedido(o)
        default:
          return []
      }
    } catch {
      return []
    }
  }

  private sistema(o: Json): EventoDoChat[] {
    if (o.subtype === 'init') {
      if (this.iniciou) return [] // medido: sai outro `init` depois de cada `result`; só o primeiro conta
      this.iniciou = true
      const modo = modoValido(o.permissionMode) ? o.permissionMode : undefined
      return [{ tipo: 'iniciou', sessao: texto(o.session_id) || undefined, modelo: texto(o.model) || undefined, modo, versao: texto(o.claude_code_version) || undefined }]
    }
    if (o.subtype === 'compact_boundary') return [{ tipo: 'aviso', texto: 'Conversa compactada.' }]
    if (o.subtype === 'api_retry') {
      const n = Number(o.attempt)
      const de = Number(o.max_retries)
      return [{ tipo: 'aviso', texto: Number.isFinite(n) && Number.isFinite(de) ? `Tentando de novo (${n} de ${de})…` : 'Tentando de novo…' }]
    }
    return []
  }

  private parcial(o: Json): EventoDoChat[] {
    if (o.parent_tool_use_id) return [] // o que um subagente escreve não entra na fala principal
    const e = objeto(o.event)
    if (!e) return []
    const indice = Number(e.index)
    if (e.type === 'message_start') {
      this.blocos.clear()
      return []
    }
    if (e.type === 'content_block_start') {
      const b = objeto(e.content_block)
      if (!b || !Number.isInteger(indice)) return []
      if (b.type === 'text') {
        this.blocos.set(indice, { tipo: 'texto', json: '', bloco: this.proximoBloco++, pensamento: '' })
        return []
      }
      if (b.type === 'tool_use') {
        const id = texto(b.id)
        const nome = texto(b.name)
        this.blocos.set(indice, { tipo: 'ferramenta', id, nome, json: '', bloco: 0, pensamento: '' })
        return [{ tipo: 'ferramenta-inicio', id, nome }]
      }
      if (b.type === 'thinking') this.blocos.set(indice, { tipo: 'pensamento', json: '', bloco: 0, pensamento: '' })
      return []
    }
    if (e.type === 'content_block_delta') {
      const b = this.blocos.get(indice)
      const d = objeto(e.delta)
      if (!b || !d) return []
      if (d.type === 'text_delta' && b.tipo === 'texto') return d.text ? [{ tipo: 'texto-delta', bloco: b.bloco, texto: texto(d.text) }] : []
      if (d.type === 'input_json_delta' && b.tipo === 'ferramenta') {
        b.json += texto(d.partial_json)
        const lido = lerParcial(b.json)
        return [{ tipo: 'ao-vivo', id: b.id ?? '', nome: b.nome ?? '', ...lido, bytes: b.json.length }]
      }
      if (d.type === 'thinking_delta' && b.tipo === 'pensamento') b.pensamento += texto(d.thinking)
      return []
    }
    if (e.type === 'content_block_stop') {
      const b = this.blocos.get(indice)
      if (b?.tipo === 'pensamento') {
        this.blocos.delete(indice)
        return [{ tipo: 'pensamento', texto: b.pensamento }]
      }
    }
    return []
  }

  private assistente(o: Json): EventoDoChat[] {
    const m = objeto(o.message)
    const lista = m && Array.isArray(m.content) ? m.content : []
    const pai = texto(o.parent_tool_use_id) || undefined
    const msg = texto(m?.id) || texto(o.uuid)
    const saida: EventoDoChat[] = []
    lista.forEach((b, i) => {
      const bloco = objeto(b)
      if (!bloco) return
      const chave = `${msg}:${i}:${bloco.type}:${texto(bloco.id)}`
      if (msg && this.visto.has(chave)) return
      if (msg) this.visto.add(chave)
      if (bloco.type === 'text' && texto(bloco.text)) saida.push({ tipo: 'texto', texto: texto(bloco.text), ...(pai ? { pai } : {}) })
      else if (bloco.type === 'tool_use') saida.push({ tipo: 'ferramenta', id: texto(bloco.id), nome: texto(bloco.name), entrada: objeto(bloco.input) ?? {}, ...(pai ? { pai } : {}) })
    })
    if (this.visto.size > 2000) this.visto = new Set([...this.visto].slice(-500))
    return saida
  }

  private usuario(o: Json): EventoDoChat[] {
    const m = objeto(o.message)
    const c = m?.content
    if (o.isReplay === true) {
      const t = separarAviso(textoDoConteudo(c))
      return t.texto || t.aviso ? [{ tipo: 'usuario', texto: t.texto, ...(t.aviso ? { aviso: t.aviso } : {}) }] : []
    }
    if (!Array.isArray(c)) return []
    const pai = texto(o.parent_tool_use_id) || undefined
    const saida: EventoDoChat[] = []
    for (const b of c) {
      const bloco = objeto(b)
      if (!bloco) continue
      if (bloco.type === 'tool_result') {
        saida.push({ tipo: 'resultado', id: texto(bloco.tool_use_id), erro: bloco.is_error === true, texto: textoDoConteudo(bloco.content), ...(pai ? { pai } : {}) })
      } else if (bloco.type === 'text' && /^\[Request interrupted by user/.test(texto(bloco.text))) {
        this.interrompida = true // medido (E0.7): o marcador vem antes do `result` com `error_during_execution`
      }
    }
    return saida
  }

  private resultado(o: Json): EventoDoChat[] {
    const interrompida = this.interrompida
    this.interrompida = false
    this.blocos.clear()
    const erro = o.is_error === true
    const resultado: ResultadoDaRodada = interrompida ? 'interrompida' : erro ? 'erro' : 'ok'
    const custo = typeof o.total_cost_usd === 'number' ? o.total_cost_usd : undefined
    const duracaoMs = typeof o.duration_ms === 'number' ? o.duration_ms : undefined
    const fala = texto(o.result)
    return [
      {
        tipo: 'fim',
        resultado,
        ...(fala ? { texto: fala } : {}),
        ...(resultado === 'erro' ? { erro: fala || (Array.isArray(o.errors) ? o.errors.map(texto).filter(Boolean).join('; ') : '') || texto(o.subtype) } : {}),
        ...(custo !== undefined ? { custo } : {}),
        ...(duracaoMs !== undefined ? { duracaoMs } : {})
      }
    ]
  }

  private pedido(o: Json): EventoDoChat[] {
    const r = objeto(o.request)
    if (!r || r.subtype !== 'can_use_tool') return []
    const id = texto(o.request_id)
    const ferramenta = texto(r.tool_name)
    if (!id || !ferramenta) return []
    return [
      {
        tipo: 'permissao',
        pedido: {
          id,
          usoId: texto(r.tool_use_id),
          ferramenta,
          ...(texto(r.display_name) ? { nomeExibido: texto(r.display_name) } : {}),
          entrada: objeto(r.input) ?? {},
          ...(texto(r.description) ? { descricao: texto(r.description) } : {}),
          sugestoes: Array.isArray(r.permission_suggestions) ? r.permission_suggestions : []
        }
      }
    ]
  }
}

// ---------- estado e transcrição ----------

/** O estado do chat vira a `Situacao` da caixa (a mesma de `main/caixa.ts`): sem processo, pergunta, rodada aberta ou livre. */
export function situacaoDoChat(vivo: boolean, rodadaAberta: boolean, pendencias: number): SituacaoDoAgente {
  if (!vivo) return 'encerrado'
  if (pendencias > 0) return 'pergunta'
  return rodadaAberta ? 'trabalhando' : 'livre'
}

const CAMPOS_DO_RESUMO = ['file_path', 'notebook_path', 'path', 'pattern', 'command', 'url', 'query', 'description']

/** "Edit app/x.ts", "PowerShell npm test": o nome da ferramenta e o campo que a identifica, curto. */
export function resumoDaFerramenta(nome: string, entrada: Record<string, unknown>): string {
  for (const k of CAMPOS_DO_RESUMO) {
    const v = entrada[k]
    if (typeof v === 'string' && v.trim()) {
      const um = v.trim().split(/\r?\n/)[0]
      return `${nome} ${um.length > 90 ? `${um.slice(0, 89)}…` : um}`
    }
  }
  return nome
}

const recuar = (t: string): string => t.replace(/\r?\n/g, '\n  ')

/**
 * Uma linha de texto da conversa para o espelho do cartão (o que `ork ver`, `telaDe` e os avisos de "parou" leem):
 * `› Você: …`, `● Claude: …`, `⎿ Edit app/x.ts`. Só o que é conversa; pedaços parciais, estado e modo ficam de fora.
 */
export function transcricao(evento: EventoDoChat): string | null {
  switch (evento.tipo) {
    case 'usuario':
      return `› ${evento.de ?? 'Você'}: ${recuar(evento.texto)}`
    case 'texto':
      return evento.pai ? null : `● Claude: ${recuar(evento.texto)}`
    case 'ferramenta':
      return evento.pai ? null : `⎿ ${resumoDaFerramenta(evento.nome, evento.entrada)}`
    case 'resultado':
      return evento.erro && !evento.pai ? `⎿ falhou: ${(evento.texto.split(/\r?\n/)[0] ?? '').slice(0, 120)}` : null
    case 'permissao':
      return `? Espera você: ${resumoDaFerramenta(evento.pedido.ferramenta, evento.pedido.entrada)}`
    case 'permissao-resolvida':
      return `⎿ ${evento.aceita ? 'aceito' : evento.porTroca ? 'negado (troca de modo)' : 'rejeitado'}${evento.nota ? `: ${evento.nota}` : ''}`
    case 'fim':
      return evento.resultado === 'interrompida' ? '⎿ interrompida' : evento.resultado === 'erro' ? `⎿ erro: ${evento.erro ?? 'a rodada falhou'}` : null
    case 'aviso':
      return `— ${evento.texto} —`
    default:
      return null
  }
}
