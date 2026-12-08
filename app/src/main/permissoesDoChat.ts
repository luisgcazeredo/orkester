import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import type { ConfiancaDaPasta, ResultadoDeConfiar } from '../shared/permissaoDoChat'

// Chat (1.9.13), frente B: o que é de disco e de IPC na permissão do chat: ler o arquivo de hoje para o diff, a confiança
// da pasta (B4) e a ligação com o IPC. A lógica pura (cartão, resposta, fila) mora em `shared/permissaoDoChat.ts`.
// Sem import de valor de outro módulo (a prova roda no Node): as funções de `confiancaClaude.ts`, o canal e o filtro de
// segredo entram por parâmetro, ligados de verdade em `permissoesDoChatLigacao.ts`.

// ---------- diff: ler o arquivo de hoje para comparar ----------

function dentroDe(arquivo: string, pasta: string): boolean {
  const r = relative(pasta, arquivo)
  return r !== '' && !r.startsWith('..') && !isAbsolute(r)
}

const TETO_DO_ARQUIVO = 1_000_000

/**
 * O texto do arquivo que o pedido quer mexer, para o diff: `null` = não existe; `undefined` = não li (grande demais,
 * binário, ilegível ou com cara de segredo: o conteúdo atual de `.env`/chave não vai para a tela). O caminho relativo
 * vale a partir da pasta do cartão.
 */
export function lerArquivoParaDiff(caminho: string | null, pastaDoCartao: string, temCaraDeSegredo: (caminho: string) => boolean): string | null | undefined {
  if (!caminho) return undefined
  const abs = isAbsolute(caminho) ? caminho : resolve(pastaDoCartao, caminho)
  // apelidos do mesmo arquivo (revisão B+C, médio 4): fluxo alternativo `.env::$DATA`, nome com ponto/espaço no fim (o Windows
  // os ignora) e `:` fora da letra do disco não são nomes de arquivo comuns: o "antes" deles não vai para a tela
  if (/[<>"|?*]/.test(abs) || abs.slice(2).includes(':') || abs.split(/[\/]/).some((p) => p !== '' && /[. ]$/.test(p) && p !== '.' && p !== '..')) return undefined
  if (temCaraDeSegredo(abs)) return undefined
  try {
    // o nome FINAL (link simbólico, junção): o filtro de segredo vale para o arquivo de verdade, e só se lê dentro da pasta do cartão
    let pastaReal: string
    try {
      pastaReal = realpathSync.native(pastaDoCartao)
    } catch {
      return undefined
    }
    const real = realpathSync.native(abs)
    if (temCaraDeSegredo(real) || !dentroDe(real, pastaReal)) return undefined
    const st = statSync(real)
    if (!st.isFile() || st.size > TETO_DO_ARQUIVO) return undefined
    const buf = readFileSync(real)
    if (buf.includes(0)) return undefined
    return buf.toString('utf8')
  } catch (e) {
    return (e as NodeJS.ErrnoException)?.code === 'ENOENT' ? null : undefined
  }
}

// ---------- B4: o chat só abre em pasta que o Claude já confia (pasta, ancestral ou raiz do repositório) ----------

const comBarras = (p: string): string => {
  const t = p.trim().split(String.fromCharCode(92)).join('/')
  return t.length > 1 ? t.replace(/\/+$/, '') : t
}

/** Pasta larga demais para marcar como confiável de uma vez: a raiz do disco ou a pasta do usuário. */
export function pastaLargaDemais(pasta: string, casa: string): boolean {
  const c = comBarras(pasta)
  if (!c || c === '/' || /^[A-Za-z]:\/?$/.test(c)) return true
  const h = comBarras(casa).toLowerCase()
  const m = c.toLowerCase()
  // a pasta do usuário ou QUALQUER ancestral dela (`C:/Users`, `/home`, `/Users`) é larga demais
  return m === h || h.startsWith(`${m}/`)
}

/** O caminho de verdade (link, junção e 8.3 resolvidos); o que não existe fica como veio. */
function caminhoReal(p: string): string {
  try {
    return realpathSync.native(p)
  } catch {
    return p
  }
}

export type ResultadoDoArquivoDoClaude = { ok: true; jaConfiavel: boolean } | { ok: false; motivo: string }

export interface DepsDaConfianca {
  /** A pasta do cartão (do estado do principal, nunca o que a janela disser). `null` = cartão desconhecido. */
  pastaDoCartao(cartaoId: string): string | null
  /** O `~/.claude.json` (as provas passam um arquivo falso). */
  arquivo(): string
  /** A pasta do usuário (recusada em `confiar`). */
  casa(): string
  /** `pastaConfiavel` e `confiarNaPasta` de `confiancaClaude.ts`. */
  pastaConfiavel(arquivo: string, pasta: string): boolean
  /** `raizDoRepositorio` + `raizNormalizada` de `confiancaClaude.ts`: a raiz do repositório da pasta, ou `null` sem git. */
  raizDoRepositorio(pasta: string): Promise<string | null>
  confiarNaPasta(arquivo: string, pasta: string): ResultadoDoArquivoDoClaude
}

/** O Claude confia nesta pasta (ou numa acima)? Sem o arquivo, ou com ele ilegível, é "não": o chat não abre. */
export async function confiancaDoCartao(deps: DepsDaConfianca, cartaoId: string): Promise<ConfiancaDaPasta> {
  const pasta = deps.pastaDoCartao(cartaoId)
  if (!pasta) return { confiavel: false, pasta: null, raiz: null }
  const arquivo = deps.arquivo()
  const raiz = await deps.raizDoRepositorio(pasta)
  return { confiavel: deps.pastaConfiavel(arquivo, pasta) || (raiz !== null && deps.pastaConfiavel(arquivo, raiz)), pasta, raiz }
}

/**
 * "Confiar no repositório (…)" / "Confiar nesta pasta (…)": grava SÓ uma chave de confiança, pela gravação atômica de
 * `confiancaClaude.ts`: a raiz do repositório quando há git (é por ela que o Claude pergunta, também num andar), senão a
 * pasta do cartão. O alvo vem do estado do principal, nunca da janela. Recusa raiz do disco e pasta do usuário.
 */
export async function confiarNaPastaDoCartao(deps: DepsDaConfianca, cartaoId: string): Promise<ResultadoDeConfiar> {
  const pasta = deps.pastaDoCartao(cartaoId)
  if (!pasta) return { ok: false, erro: "não achei a pasta deste cartão" }
  const raiz = await deps.raizDoRepositorio(pasta)
  const alvo = raiz ?? pasta
  if (pastaLargaDemais(alvo, deps.casa()) || pastaLargaDemais(caminhoReal(alvo), caminhoReal(deps.casa()))) return { ok: false, erro: "essa pasta é larga demais para confiar de uma vez (raiz do disco ou sua pasta de usuário); abra o chat numa pasta de projeto ou use o terminal" }
  const r = deps.confiarNaPasta(deps.arquivo(), alvo)
  return r.ok ? { ok: true, jaConfiavel: r.jaConfiavel, onde: comBarras(alvo), repositorio: raiz !== null } : { ok: false, erro: r.motivo }
}

// ---------- IPC ----------

/** O pedaço do `ipcMain` que este módulo usa (a prova passa um de mentira). */
export interface IpcDoChat {
  handle(canal: string, atendente: (evento: unknown, ...args: unknown[]) => unknown): void
}

export interface LigacaoDoIpc {
  /** Responder ao pedido da fila: `fila.responder('janela', …)`. */
  responder(cartaoId: string, resposta: unknown): boolean
  confianca: DepsDaConfianca
  /** `remetenteDaJanela` de `ipcSeguro.ts` (conferido de novo aqui, por garantia). */
  remetenteDaJanela(evento: unknown): boolean
  /** A janela é a DONA do espaço deste cartão (`daJanelaDona` de `terminais.ts`): janela de outro espaço não responde (médio 7). */
  donaDoCartao?(evento: unknown, cartaoId: string): boolean
  canais: { responder: string; pasta: string; confiar: string }
}

/**
 * Liga a resposta do usuário e a confiança da pasta ao IPC. A origem é SEMPRE `janela`: o `ipcMain` só atende o
 * renderer da janela do app (`ipcSeguro`), e `ork`/MCP nunca passam por aqui (entram por outro cano, sem este canal).
 */
export function registrarPermissoesDoChat(ipc: IpcDoChat, l: LigacaoDoIpc): void {
  ipc.handle(l.canais.responder, (evento, id: unknown, resposta: unknown): boolean => {
    if (!l.remetenteDaJanela(evento) || typeof id !== 'string' || l.donaDoCartao?.(evento, id) === false) return false
    return l.responder(id, resposta)
  })
  ipc.handle(l.canais.pasta, async (evento, id: unknown): Promise<ConfiancaDaPasta> => {
    if (!l.remetenteDaJanela(evento) || typeof id !== 'string' || l.donaDoCartao?.(evento, id) === false) return { confiavel: false, pasta: null, raiz: null }
    return confiancaDoCartao(l.confianca, id)
  })
  ipc.handle(l.canais.confiar, async (evento, id: unknown): Promise<ResultadoDeConfiar> => {
    if (!l.remetenteDaJanela(evento) || typeof id !== 'string' || l.donaDoCartao?.(evento, id) === false) return { ok: false, erro: 'pedido recusado' }
    return confiarNaPastaDoCartao(l.confianca, id)
  })
}
