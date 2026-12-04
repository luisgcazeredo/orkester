// Textos curtos do cartão do kanban (1.9.11, P1/P5/P12). Puro (sem DOM, sem React): a `resumo.prova` roda no Node.

/** Um rótulo curto no começo ("O que é:", "Objetivo:", "Tarefa:"): até 20 letras, sem pontuação de frase, terminando em ":". */
const ROTULO = /^[^:\n]{1,20}:(?=\s|$)/

/** Tira o Markdown simples de uma linha: título, lista, citação, negrito, itálico, código e link. */
function semMarkdown(linha: string): string {
  return linha
    .replace(/^\s{0,3}(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|\s)[*_]([^*_\n]+)[*_](?=\s|$|[.,;:!?])/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .trim()
}

/** Só um caminho ou link (sem espaço no meio): `.contexto/tarefa.md`, `docs\x.md`, `https://…`, `tarefa-1911.md`. */
function ehCaminho(t: string): boolean {
  const s = t.trim().replace(/^[<(]|[>).,;]+$/g, '')
  if (!s || /\s/.test(s)) return false
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /[\\/]/.test(s) || /\.[a-z0-9]{1,5}$/i.test(s)
}

/** Tira o rótulo do começo da linha, se houver. */
const semRotulo = (linha: string): string => linha.replace(ROTULO, '').trim()

/**
 * A frase que o cartão mostra (P1): 1º parágrafo, sem Markdown, sem o rótulo do começo, cortada no fim da 1ª frase ou
 * no próximo rótulo; se o que sobra é só caminho ou link, vazio. Sem limite de tamanho aqui (o CSS corta em 2 linhas),
 * mas nunca passa de `max` letras.
 */
export function resumoDaDescricao(descricao: string, max = 160): string {
  const paragrafo = descricao.replace(/\r/g, '').trim().split(/\n\s*\n/)[0] ?? ''
  const linhas = paragrafo.split('\n').map(semMarkdown).filter(Boolean)
  if (!linhas.length) return ''
  const partes: string[] = [semRotulo(linhas[0])]
  for (const l of linhas.slice(1)) {
    if (ROTULO.test(l)) break // o próximo rótulo (Por quê:, Pronto quando:) fecha o resumo
    partes.push(l)
  }
  const texto = partes.join(' ').replace(/\s+/g, ' ').trim()
  if (!texto || ehCaminho(texto)) return ''
  const fim = /[.!?](?=\s|$)/.exec(texto)
  const frase = fim ? texto.slice(0, fim.index + 1) : texto
  return frase.length > max ? `${frase.slice(0, max - 1).trimEnd()}…` : frase
}

/** A descrição existe e é só caminho(s) ou link(s), com ou sem rótulo ("Tarefa: .contexto/x.md"): P12 avisa. */
export function descricaoSoCaminho(descricao: string): boolean {
  const linhas = descricao
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => semRotulo(semMarkdown(l)))
    .filter(Boolean)
  return linhas.length > 0 && linhas.every(ehCaminho)
}

/** "há 5 min", "há 2 h", "há 3 d" (P5); menos de 1 minuto, "agora". */
export function haQuanto(desde: number, agora: number): string {
  const min = Math.floor(Math.max(0, agora - desde) / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `há ${h} h`
  return `há ${Math.floor(h / 24)} d`
}

/** As etiquetas do cartão (P4): sem a que é igual à pasta (sem caixa nem acento), até `max` e o resto em `mais`. */
export function etiquetasDoCartao(etiquetas: readonly string[], pasta: string | undefined, max = 2): { mostrar: string[]; mais: number } {
  const chave = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').trim()
  const p = pasta ? chave(pasta) : null
  const todas = etiquetas.filter((e) => chave(e) !== p)
  return { mostrar: todas.slice(0, max), mais: Math.max(0, todas.length - max) }
}
