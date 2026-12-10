// L3 (revisão r2): que item do menu recebe o foco do teclado. Item apagado (disabled) não recebe `.focus()`: ele nunca é
// o alvo (o "item extra" marcado de uma versão fora da lista é apagado e vinha primeiro). Puro (a prova roda no Node).

export interface ItemDoMenu {
  marcado: boolean
  apagado: boolean
}

/** O 1º foco ao abrir: o marcado habilitado, senão o 1º habilitado. -1 = nada a focar (tudo apagado). */
export function focoAoAbrir(itens: readonly ItemDoMenu[]): number {
  const marcado = itens.findIndex((i) => i.marcado && !i.apagado)
  return marcado >= 0 ? marcado : itens.findIndex((i) => !i.apagado)
}

/** A seta: o próximo habilitado (com volta), a partir do foco atual (-1 = fora do menu). -1 = nada a focar. */
export function focoDaSeta(itens: readonly ItemDoMenu[], atual: number, passo: 1 | -1): number {
  const n = itens.length
  for (let k = 1; k <= n; k++) {
    const i = (((atual < 0 ? (passo === 1 ? -1 : 0) : atual) + passo * k) % n + n) % n
    if (!itens[i].apagado) return i
  }
  return -1
}
