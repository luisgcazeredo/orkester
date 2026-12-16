// 1.9.19, F2: o histórico do Codex lido do terminal é ordenado pela hora de início, e itens no MESMO milissegundo
// (o pedido e a resposta de um comando rápido) têm de ficar na ordem em que chegaram. Desempate explícito pela posição de
// chegada, sem depender da estabilidade do `sort` do motor.
import type { ItemDoHistorico } from '../shared/historicoDoClaude'

export function ordenarPorHora(itens: readonly ItemDoHistorico[]): ItemDoHistorico[] {
  return itens
    .map((item, chegada) => ({ item, chegada }))
    .sort((a, b) => a.item.t - b.item.t || a.chegada - b.chegada)
    .map((x) => x.item)
}
