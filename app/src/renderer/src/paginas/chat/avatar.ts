// A letrinha da conversa na lista estreita (abaixo de 1100 px com painel do time): 2 letras e uma cor que é só dela,
// para 5 "Claude Code" não virarem 5 "C" iguais. Puro (a prova roda no Node).

/** "Claude Code 3" → "C3"; "Plano da 2.0" → "P2"; "Ideias" → "Id"; "FALSO:write" → "Fw". Palavra de ligação não conta. */
export function siglaDe(titulo: string): string {
  const palavras = titulo
    .split(/[\s:_\-/]+/)
    .map((p) => p.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean)
  const ligacao = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'a', 'o', 'para', 'com'])
  const uteis = palavras.filter((p, i) => i === 0 || !ligacao.has(p.toLowerCase()))
  if (!uteis.length) return '?'
  const a = uteis[0]
  const ultima = uteis[uteis.length - 1]
  // termina em número ("Claude Code 3"): a inicial e o número, que é o que distingue
  if (uteis.length > 1 && /^\d+$/.test(ultima)) return `${a[0].toUpperCase()}${ultima.slice(0, 2)}`
  const b = uteis[1]
  if (b) return `${a[0].toUpperCase()}${b[0].toLowerCase()}`
  return `${a[0].toUpperCase()}${(a[1] ?? '').toLowerCase()}`
}

/** Matiz (0–359) estável a partir do id: a mesma conversa tem sempre a mesma cor. */
export function matizDe(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return h % 360
}

export interface Avatar {
  sigla: string
  matiz: number
}

const palavrasDe = (titulo: string): string[] =>
  titulo
    .split(/[\s:_\-/]+/)
    .map((p) => p.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean)

/** As siglas que se pode tentar para um título, da mais natural à mais distante (sempre começam pela de `siglaDe`). */
function candidatas(titulo: string): string[] {
  const p = palavrasDe(titulo)
  const maiuscula = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1, 3).toLowerCase() : '')
  const lista = [siglaDe(titulo)]
  if (p.length) {
    for (let k = 1; k < p.length; k++) lista.push(`${p[0][0].toUpperCase()}${p[k].slice(0, 2).toLowerCase()}`)
    for (let k = 1; k < p.length; k++) lista.push(`${p[0].slice(0, 2)[0].toUpperCase()}${(p[0][1] ?? '').toLowerCase()}${p[k][0].toUpperCase()}`)
    lista.push(maiuscula(p[0]))
  }
  return [...new Set(lista)]
}

/**
 * Sigla e cor de CADA um de uma lista, sem repetir sigla dentro dela (desempate pela 2ª palavra, depois por número) e com as
 * cores espalhadas pela ordem da lista (ângulo áureo: vizinhos nunca ficam parecidos). A lista da página e o painel do
 * time usam a mesma conta, então a mesma conversa tem a mesma sigla nos dois.
 */
export function avataresDe(itens: ReadonlyArray<{ id: string; titulo: string }>): Map<string, Avatar> {
  const usadas = new Set<string>()
  const saida = new Map<string, Avatar>()
  itens.forEach((it, i) => {
    let sigla = candidatas(it.titulo).find((c) => !usadas.has(c))
    if (!sigla) {
      const base = siglaDe(it.titulo)
      for (let n = 2; !sigla; n++) if (!usadas.has(`${base[0]}${n}`)) sigla = `${base[0]}${n}`
    }
    usadas.add(sigla)
    saida.set(it.id, { sigla, matiz: Math.round((i * 137.508) % 360) })
  })
  return saida
}
