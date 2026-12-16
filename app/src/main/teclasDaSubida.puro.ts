/**
 * #420 (1.9.18): o que o usuário digita ENQUANTO o agente ainda está subindo.
 *
 * O app escreve a linha `claude ...\r` no PowerShell no instante do spawn. Enquanto o PowerShell inicia e o agente carrega
 * (de 2 s a 8 s com conversa grande), o que o usuário digita vai para a fila do console e o PowerShell o descarta sem
 * eco (medido na bancada, 16/12: as primeiras teclas nunca chegam ao Claude; as seguintes chegam). Aqui a gente guarda essas
 * teclas e entrega quando o agente liga a colagem entre marcas (DECSET 2004: Claude e Codex ligam logo na subida, inclusive
 * na pergunta de confiar na pasta; o PowerShell não liga). Sem esse sinal em `LIMITE_DA_SUBIDA_MS`, entrega mesmo assim.
 * Não conhece Electron nem processo: roda com `node --test`.
 */

export const LIMITE_DA_SUBIDA_MS = 25_000
/** Guardar mais que isto seria colagem grande: o que passar é entregue na hora, como antes. */
export const MAX_RETIDO = 8192

/** O que o terminal responde sozinho (posição do cursor, atributos, foco, cor) e não é o usuário. */
const RESPOSTA = /\x1b\[[0-9;?<>=]*[ -/]*[Rcnty]|\x1b\[[IO]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1bP[^\x1b]*\x1b\\/g

export const ehRespostaAutomatica = (dados: string): boolean => dados.replace(RESPOSTA, '') === ''

export interface SubidaDoAgente {
  lancouAgente: boolean
  agente: string
  /** `espelho.modes.bracketedPasteMode`: o agente já desenhou a tela dele. */
  colagemLigada: boolean
  /** ms desde o spawn do processo. */
  idadeMs: number
}

export const agenteSubindo = (s: SubidaDoAgente): boolean => s.lancouAgente && s.agente !== 'shell' && !s.colagemLigada && s.idadeMs < LIMITE_DA_SUBIDA_MS

/**
 * Decide o destino do que a janela mandou: `reter` (guarda), `passar` (vai ao processo agora) ou `passar-tudo` (descarrega o
 * guardado e depois isto).
 */
export function destinoDaEscrita(s: SubidaDoAgente, dados: string, retido: string): 'reter' | 'passar' {
  if (!agenteSubindo(s)) return 'passar'
  if (ehRespostaAutomatica(dados)) return 'passar'
  if (retido.length + dados.length > MAX_RETIDO) return 'passar'
  return 'reter'
}
