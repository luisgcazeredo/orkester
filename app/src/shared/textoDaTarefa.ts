// Regras de texto da tarefa do kanban (1.9.12), puras (sem DOM, sem Electron): a tela (resumo do cartão, P12) e o
// principal (aviso do `ork`/MCP, M6) usam as mesmas. Antes viviam em renderer/…/kanban/resumo.ts.

/** Um rótulo curto no começo ("O que é:", "Objetivo:", "Tarefa:"): até 20 letras, sem pontuação de frase, terminando em ":". */
export const ROTULO = /^[^:\n]{1,20}:(?=\s|$)/

/** Tira o Markdown simples de uma linha: título, lista, citação, negrito, itálico, código e link. */
export function semMarkdown(linha: string): string {
  return linha
    .replace(/^\s{0,3}(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|\s)[*_]([^*_\n]+)[*_](?=\s|$|[.,;:!?])/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .trim()
}

/** "O que é" (com ou sem `:`/`?` colado, qualquer caixa): título ou negrito sem dois-pontos também é rótulo, não frase. */
const O_QUE_E = /^o que [eé]\s*(?::|\?|$)\s*/i

/** Tira o rótulo do começo da linha, se houver ("O que é:", "**O que é**", "## O que é", "O que é:texto"). */
export const semRotulo = (linha: string): string => linha.replace(ROTULO, '').replace(O_QUE_E, '').trim()

/** Só um caminho ou link (sem espaço no meio): `.contexto/tarefa.md`, `docs\x.md`, `https://…`, `tarefa-1911.md`. */
export function ehCaminho(t: string): boolean {
  const s = t.trim().replace(/^[<(]|[>).,;]+$/g, '')
  if (!s || /\s/.test(s)) return false
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /[\/]/.test(s) || /\.[a-z0-9]{1,5}$/i.test(s)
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

/** Passou disto, o título não cabe no cartão. */
export const TITULO_LONGO = 80

/**
 * (M6) Os avisos de quando se cria ou edita uma tarefa pelo `ork`/MCP, um por linha, cada um começando com `Aviso: `
 * (sem `ork ` nem ` --`: passa sem tradução pelo MCP). Só os campos mexidos nesta chamada entram (`undefined` = não
 * mexeu = não avisa). Não bloqueia nada. Vazio = nada a avisar.
 */
export function avisosDoTexto(campos: { titulo?: string; descricao?: string }): string[] {
  const avisos: string[] = []
  if (campos.descricao !== undefined) {
    if (!campos.descricao.trim()) avisos.push('Aviso: a descrição está vazia. Escreva em uma frase o que é a tarefa; é essa frase que aparece no cartão.')
    else if (descricaoSoCaminho(campos.descricao)) avisos.push('Aviso: a descrição é só um caminho. Escreva antes, em uma frase, o que é a tarefa; o caminho pode ficar no fim.')
  }
  if (campos.titulo !== undefined) {
    const n = [...campos.titulo.trim()].length
    if (n > TITULO_LONGO) avisos.push(`Aviso: o título tem ${n} letras; até ${TITULO_LONGO} cabe no cartão. Diga o que muda, sem versão nem código interno.`)
  }
  return avisos
}
