// 1.9.14 (frente B): o que o ork e o MCP dizem sobre as conversas que estão fora do quadro (plano `fora`, só no Chat).
// Texto puro, sem Electron: quem sabe quem está fora é o processo principal (o `fora` da espec), e ele só passa a lista.

/** Um cartão do plano `fora`, como o `ork quadro` e o MCP `quadro` o listam. */
export interface CartaoFora {
  id: string
  nome: string
  agente: string
  /** `chat` ou ausente (terminal). */
  motor?: string
  funcao?: string
}

/** Por que os verbos de quadro (mover, arrumar, bandas…) não valem para quem está numa conversa fora do quadro. */
export function recusaDeQuemEstaFora(verbo: string): string {
  return (
    `você está numa conversa fora do quadro: não tem lugar nele, então \`ork ${verbo}\` não vale para você. ` +
    'Para ver o que está no quadro use `ork quadro`; para falar com alguém, `ork quem`, `ork pedir` e `ork entregar` funcionam igual.'
  )
}

/**
 * A seção "Fora do quadro" do `ork quadro` e do MCP `quadro`: as conversas só no Chat, sem posição nem corda de quadro.
 * Vazia (string vazia) quando ninguém está fora, para o texto de quem nunca usou isto não mudar nem um caractere.
 */
export function secaoForaDoQuadro(cartoes: readonly CartaoFora[], euId?: string): string {
  if (!cartoes.length) return ''
  const linhas = [...cartoes]
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .map(
      (c) =>
        `  "${c.nome}" · ${c.agente}${c.motor === 'chat' ? ' · chat' : ' · terminal'}${c.funcao ? ` · função ${c.funcao}` : ''}${c.id === euId ? ' · você' : ''}`
    )
  return ['Fora do quadro (conversas só no Chat; sem lugar nem corda no quadro):', ...linhas].join('\n')
}

/** Junta a leitura do quadro com a seção "Fora do quadro" (uma linha em branco entre as duas). */
export const comSecaoFora = (leitura: string, secao: string): string => (secao ? `${leitura.trimEnd()}\n\n${secao}` : leitura)
