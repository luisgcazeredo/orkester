// 1.9.17 (S3): o Codex só dá `diff`; a tela e o cartão de pedido derivam old/new/content dele AQUI (a entrada não leva as duas cópias).
// Puro e SEM imports (o cartão de permissão e a linha do tempo usam).
type Json = Record<string, unknown>

/**
 * 1.9.16 (D2): a tela desenha o diff por `content` (Write) ou `old_string`/`new_string` (Edit), como no Claude; o Codex só dá `diff`.
 * Arquivo novo: o `diff` é o conteúdo. Apagado: o conteúdo some (old). Alterado: diff unificado → o que saiu e o que entrou
 * (as linhas de contexto ficam nos dois lados; os cabeçalhos `---`/`+++`/`@@` não entram).
 */
export function conteudoDoDiff(tipo: string, diff: string): Json {
  if (!diff) return {}
  if (tipo === 'add') return { content: diff }
  if (tipo === 'delete') return { old_string: diff, new_string: '' }
  let emTrecho = false
  const velho: string[] = []
  const novo: string[] = []
  const linhas = diff.split(/\r?\n/)
  if (linhas[linhas.length - 1] === '') linhas.pop()
  for (const l of linhas) {
    if (l.startsWith('@@')) {
      emTrecho = true
      continue
    }
    if (l.startsWith('\\') || (!emTrecho && (l.startsWith('---') || l.startsWith('+++')))) continue
    if (l.startsWith('+')) novo.push(l.slice(1))
    else if (l.startsWith('-')) velho.push(l.slice(1))
    else if (l.startsWith(' ')) (velho.push(l.slice(1)), novo.push(l.slice(1)))
    else if (emTrecho && l === '') (velho.push(''), novo.push('')) // S2: contexto vazio que perdeu o espaço
  }
  return velho.length || novo.length ? { old_string: velho.join('\n'), new_string: novo.join('\n') } : {}
}


/**
 * A entrada de um Write/Edit do Codex (`{file_path, diff, tipo?}`) com `content` ou `old_string`/`new_string` derivados do diff.
 * Entrada que já tem esses campos (Claude, ou Codex antigo do cache) volta igual.
 */
export function entradaComConteudo(nome: string, entrada: Json): Json {
  if (typeof entrada.diff !== 'string') return entrada
  if (typeof entrada.content === 'string' || typeof entrada.old_string === 'string' || typeof entrada.new_string === 'string') return entrada
  const tipo = typeof entrada.tipo === 'string' ? entrada.tipo : nome === 'Write' ? 'add' : 'update'
  return { ...entrada, ...conteudoDoDiff(tipo, entrada.diff) }
}
