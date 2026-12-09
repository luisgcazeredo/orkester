// Histórico do chat (1.9.13, frente E): leitor TOLERANTE da conversa que o Claude grava em
// `~/.claude/projects/<pasta>/<id>.jsonl`, e a mescla com o cache do Orkester. Puro: sem disco, sem Electron.
// O formato do .jsonl é INTERNO do Claude (medido no E0.10, claude 2.1.337): aqui só se tiram as falas e o nome das
// ferramentas. Linha que não se entende é pulada, nunca erro. Fica de fora: resultado de ferramenta, pensamento,
// sidechain (subagente), meta e todo tipo desconhecido.
import type { EventoDoChat } from './chat'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { separarAviso } from './chat.ts'

/** Um evento com a hora em que aconteceu (ms desde 1970). `doTerminal` = veio do .jsonl, não do chat. */
export interface ItemDoHistorico {
  t: number
  evento: EventoDoChat
  doTerminal?: boolean
}

export interface ConversaLida {
  itens: ItemDoHistorico[]
  /** Linhas que não eram JSON (a primeira da cauda cortada e as quebradas). */
  ilegiveis: number
}

/** Teto de texto de uma fala vinda do .jsonl (o resto fica no Claude). */
const MAX_FALA = 20_000
/** Teto de cada campo da entrada de uma ferramenta guardado no histórico. */
const MAX_CAMPO = 300
/** Só estes campos da entrada viram parte do histórico (o suficiente para "Leu login.ts", "Rodou npm test"). */
const CAMPOS_DA_FERRAMENTA = ['file_path', 'path', 'notebook_path', 'pattern', 'command', 'description', 'url', 'query', 'subagent_type'] as const

const eObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const cortar = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max)}…` : s)

/**
 * Linhas que o PRÓPRIO Claude escreve na conversa e que nenhuma pessoa disse (medido no .jsonl real): o aviso de interrupção
 * (`[Request interrupted by user]`, `… for tool use]`) e a resposta sintética `No response requested.`. Não são fala: o
 * leitor as descarta e a placa/lista da página Chat não as mostram como última fala.
 */
export function eFalaInterna(texto: string): boolean {
  const t = texto.trim()
  return /^\[Request interrupted by user[^\]]*\]$/.test(t) || /^No response requested\.?$/.test(t)
}

/** Tira o que o Claude injeta na fala do usuário e não foi ele que escreveu (lembretes do sistema, saída de /comando). */
function textoDoUsuario(bruto: string): string {
  const limpo = bruto.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim()
  if (/^<(command-name|command-message|command-args|local-command-stdout|local-command-stderr|local-command-caveat)>/.test(limpo)) return ''
  return eFalaInterna(limpo) ? '' : limpo
}

/** O texto cru de uma linha `user` (sem tirar nada), para reconhecer os avisos internos. */
function textoBrutoDoUsuario(n: Record<string, unknown>): string {
  const m = n.message
  const c = eObjeto(m) ? m.content : undefined
  if (typeof c === 'string') return c
  return Array.isArray(c) ? c.filter((b) => eObjeto(b) && b.type === 'text' && typeof b.text === 'string').map((b) => (b as { text: string }).text).join('\n') : ''
}

function entradaResumida(entrada: unknown): Record<string, unknown> {
  const saida: Record<string, unknown> = {}
  if (!eObjeto(entrada)) return saida
  for (const campo of CAMPOS_DA_FERRAMENTA) {
    const v = entrada[campo]
    if (typeof v === 'string' && v) saida[campo] = cortar(v, MAX_CAMPO)
  }
  return saida
}

function horaDe(linha: Record<string, unknown>): number {
  const t = typeof linha.timestamp === 'string' ? Date.parse(linha.timestamp) : NaN
  return Number.isFinite(t) ? t : 0
}

/** Os eventos de UMA linha do .jsonl (`user` ou `assistant`); vazio se não houver fala nem ferramenta. */
function eventosDaLinha(linha: Record<string, unknown>): EventoDoChat[] {
  const mensagem = linha.message
  if (!eObjeto(mensagem)) return []
  if (mensagem.model === '<synthetic>') return [] // resposta que o Claude fabrica (interrupção, "No response requested."), não do modelo
  const conteudo = mensagem.content
  const saida: EventoDoChat[] = []
  if (linha.type === 'user') {
    // fala do usuário: texto puro ou lista com blocos `text`; lista só de `tool_result` não é fala
    const partes = typeof conteudo === 'string' ? [conteudo] : Array.isArray(conteudo) ? conteudo.filter((b) => eObjeto(b) && b.type === 'text' && typeof b.text === 'string').map((b) => (b as { text: string }).text) : []
    const texto = textoDoUsuario(partes.join('\n'))
    const s = separarAviso(texto)
    if (s.texto || s.aviso) saida.push({ tipo: 'usuario', texto: cortar(s.texto, MAX_FALA), ...(s.aviso ? { aviso: s.aviso } : {}) })
    return saida
  }
  if (linha.type === 'assistant' && Array.isArray(conteudo)) {
    for (const bloco of conteudo) {
      if (!eObjeto(bloco)) continue
      if (bloco.type === 'text' && typeof bloco.text === 'string' && bloco.text.trim() && !eFalaInterna(bloco.text)) {
        saida.push({ tipo: 'texto', texto: cortar(bloco.text, MAX_FALA) })
      } else if (bloco.type === 'tool_use' && typeof bloco.name === 'string' && bloco.name) {
        saida.push({ tipo: 'ferramenta', id: typeof bloco.id === 'string' ? bloco.id : '', nome: bloco.name, entrada: entradaResumida(bloco.input) })
      }
    }
  }
  return saida
}

/**
 * Lê o texto de um .jsonl do Claude (ou só a cauda dele: a primeira linha pode estar cortada e é pulada).
 * Segue a corrente `parentUuid` a partir da última mensagem, como o `--resume` faz: duas pontas ao mesmo tempo
 * bifurcam a conversa (E0.3) e o ramo perdido não deve aparecer. Sem `uuid` nas linhas, vale a ordem do arquivo.
 * Se a corrente sair da cauda lida (o pai não está no texto), ela termina ali.
 */
export function lerConversaDoClaude(texto: string): ConversaLida {
  const nos: Record<string, unknown>[] = []
  let ilegiveis = 0
  for (const bruta of texto.split('\n')) {
    const linha = bruta.trim()
    if (!linha) continue
    try {
      const o: unknown = JSON.parse(linha)
      if (eObjeto(o)) nos.push(o)
      else ilegiveis++
    } catch {
      ilegiveis++
    }
  }
  // só entram mensagens da conversa principal: sidechain (subagente) e meta (injetadas pelo Claude) ficam de fora
  const conversa = nos.filter((n) => (n.type === 'user' || n.type === 'assistant') && n.isSidechain !== true && n.isMeta !== true)
  const porUuid = new Map<string, Record<string, unknown>>()
  for (const n of nos) if (typeof n.uuid === 'string') porUuid.set(n.uuid, n)
  let escolhidas: Record<string, unknown>[] = conversa
  const ultima = conversa[conversa.length - 1]
  if (ultima && typeof ultima.uuid === 'string') {
    // anda de volta pelos pais; nós que não são mensagem (attachment, system…) são atravessados
    const corrente = new Set<Record<string, unknown>>()
    const vistos = new Set<string>()
    let atual: Record<string, unknown> | undefined = ultima
    while (atual && typeof atual.uuid === 'string' && !vistos.has(atual.uuid)) {
      vistos.add(atual.uuid)
      corrente.add(atual)
      atual = typeof atual.parentUuid === 'string' ? porUuid.get(atual.parentUuid) : undefined
    }
    escolhidas = conversa.filter((n) => corrente.has(n))
  }
  const itens: ItemDoHistorico[] = []
  // Pedido interrompido e logo reenviado igual (`X`, `[Request interrupted…]`, `X`): o .jsonl guarda as duas cópias, a
  // pessoa fez um pedido só. Fica a última (a que valeu); a primeira sai (medido: "Rode no Bash: sleep 60" aparecia 2x).
  let interrompido = false
  let ultimoPedido = -1
  for (const n of escolhidas) {
    const t = horaDe(n)
    if (n.type === 'user' && eFalaInterna(textoBrutoDoUsuario(n))) { interrompido = true; continue }
    for (const evento of eventosDaLinha(n)) {
      if (evento.tipo === 'usuario') {
        const antes = ultimoPedido >= 0 ? itens[ultimoPedido].evento : null
        // só funde se nada do assistente veio depois do 1º X (M2): com trabalho no meio, o repetido é pedido de verdade
        if (interrompido && ultimoPedido === itens.length - 1 && antes?.tipo === 'usuario' && normalizar(antes.texto) === normalizar(evento.texto)) itens.splice(ultimoPedido, 1)
        interrompido = false
        itens.push({ t, evento, doTerminal: true })
        ultimoPedido = itens.length - 1
      } else itens.push({ t, evento, doTerminal: true })
    }
  }
  return { itens, ilegiveis }
}

// ---------- mescla com o cache ----------

const normalizar = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** A "impressão" de uma fala para saber se o cache já a tem: tipo + texto normalizado (ferramenta: tipo + id). */
function impressao(e: EventoDoChat): string | null {
  if (e.tipo === 'usuario' || e.tipo === 'texto') return `${e.tipo}:${normalizar(e.texto)}`
  if (e.tipo === 'ferramenta' && e.id) return `ferramenta:${e.id}`
  return null
}

/**
 * Junta o cache do Orkester com o que o .jsonl tem a mais. Cada fala do .jsonl que o cache já tem (mesmo texto,
 * uma vez por ocorrência) é descartada: o cache manda, porque tem o que o .jsonl não tem (permissões, avisos). O
 * que sobra do .jsonl veio de rodadas feitas no terminal e entra na ordem da hora, marcado `doTerminal`.
 * Resultado em ordem de hora; a ordem do cache é mantida entre os dele.
 */
export function mesclarHistorico(cache: ItemDoHistorico[], doClaude: ItemDoHistorico[]): ItemDoHistorico[] {
  const gastos = new Map<string, number>()
  for (const item of cache) {
    const id = impressao(item.evento)
    if (!id) continue
    gastos.set(id, (gastos.get(id) ?? 0) + 1)
  }
  const novos: ItemDoHistorico[] = []
  for (const item of doClaude) {
    const id = impressao(item.evento)
    const restam = id ? (gastos.get(id) ?? 0) : 0
    if (id && restam > 0) {
      gastos.set(id, restam - 1)
      continue
    }
    novos.push({ ...item, doTerminal: true })
  }
  if (novos.length === 0) return cache.slice()
  // intercala: cada item novo entra antes do primeiro do cache que é mais novo que ele (a hora do cache só cresce)
  const saida: ItemDoHistorico[] = []
  let i = 0
  for (const novo of novos) {
    while (i < cache.length && cache[i].t <= novo.t) saida.push(cache[i++])
    saida.push(novo)
  }
  while (i < cache.length) saida.push(cache[i++])
  return saida
}

/** Quantas falas (usuário + agente) vieram do terminal: o texto "12 mensagens do terminal" da tela. */
export function contarDoTerminal(itens: ItemDoHistorico[]): number {
  return itens.filter((i) => i.doTerminal && (i.evento.tipo === 'usuario' || i.evento.tipo === 'texto')).length
}
