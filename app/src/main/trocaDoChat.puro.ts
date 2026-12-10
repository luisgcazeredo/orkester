/**
 * #405 (1.9.15): o que sobra dos dados do chat de um cartão quando o processo dele é trocado (`CANAIS.trocar`: outro
 * modelo pela pílula, `ork modelo`, `trocar_modelo`, "Trocar agente"). Ficam SÓ as janelas que olham a conversa: o
 * processo novo publica para elas (a conversa continua). O resto (troca de motor armada, bloqueio, "abrindo") era do
 * processo velho e sai. Antes saía tudo, e o chat ficava mudo até a tela ser religada (Terminal → Chat).
 */
export function chatDepoisDaTroca<V>(d: { vistas: Set<V> } | undefined): { vistas: Set<V> } | undefined {
  return d && d.vistas.size ? { vistas: d.vistas } : undefined
}
