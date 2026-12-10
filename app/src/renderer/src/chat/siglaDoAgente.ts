// 1.9.15 (rodada 2, C1): a sigla do AGENTE (não do título da conversa), no máximo 2 caracteres: a 1ª letra + o que distingue.
// O painel do time e o recado da linha do tempo usam esta mesma conta, então o mesmo agente tem a mesma sigla nos dois.
// A sigla do título fica só na lista colapsada de conversas (paginas/chat/avatar.ts). Puro (a prova roda no Node).

const LIGACAO = new Set(['da', 'de', 'do', 'das', 'dos', 'para', 'com']) // "Filho-A": a letra solta é o que distingue, não conta como ligação

/**
 * "Claude Code 2" → "C2"; "Filho-A" → "FA"; "Neto3" → "N3"; "Neto" → "N"; "Claude Code" → "CC"; "Filho chat" → "FC".
 * Termina em número: a inicial e o último algarismo. Senão: a inicial da 1ª palavra e a da última (palavra de ligação não conta).
 * Uma palavra só: a inicial.
 */
export function siglaDoAgente(nome: string): string {
  const palavras = nome
    .split(/[\s:_\-/.]+/)
    .map((p) => p.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean)
  const uteis = palavras.filter((p, i) => i === 0 || !LIGACAO.has(p.toLowerCase()))
  if (!uteis.length) return '?'
  const primeira = uteis[0]
  const inicial = [...primeira][0].toUpperCase()
  const ultima = uteis[uteis.length - 1]
  // número no fim: separado ("Claude Code 2") ou colado ("Neto3")
  const numero = /\d+$/.exec(ultima)
  if (numero && (uteis.length > 1 || primeira.length > numero[0].length)) return `${inicial}${numero[0].slice(-1)}`
  if (uteis.length > 1) return `${inicial}${[...ultima][0].toUpperCase()}`
  return inicial
}
