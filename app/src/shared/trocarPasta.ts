// Trocar a pasta do espaço (1.9.9): o que decide perguntar, recusar ou trocar, e a troca em si. Puro: a janela usa
// com o espaço que tem aberto, o principal usa com o que está no disco (espaço fechado), e as provas usam direto.
import type { Espaco } from './modelo'

/** O que conta antes de trocar: cartões de terminal que seguem a pasta do espaço e andares além do Térreo. */
export interface AntesDeTrocarPasta {
  abertos: number
  andares: number
}

export const TEXTO_RECUSA_ANDARES =
  'Este espaço tem andares (ramos da pasta antiga). Pouse ou apague os andares antes de trocar a pasta.'

export type DecisaoDaTroca =
  | { tipo: 'recusar'; texto: string }
  /** a pasta escolhida é a mesma: nada a fazer */
  | { tipo: 'nada' }
  | { tipo: 'perguntar'; texto: string }
  | { tipo: 'trocar' }

/** Mesma pasta, sem ligar para maiúsculas nem para a barra do fim (Windows). */
export function mesmaPastaDoEspaco(a: string, b: string): boolean {
  const chave = (p: string): string => p.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase()
  return chave(a) === chave(b)
}

/**
 * Os cartões de terminal do Térreo que abrem na pasta do espaço (sem pasta própria) e os andares. Andares ficam de
 * fora da contagem de terminais: com andar, a troca é recusada.
 */
export function contarAntesDeTrocar(espaco: Pick<Espaco, 'nos' | 'andares'>): AntesDeTrocarPasta {
  return {
    abertos: espaco.nos.filter((n) => n.tipo === 'terminal' && !n.pasta).length,
    andares: Array.isArray(espaco.andares) ? espaco.andares.length : 0
  }
}

/** Recusa antes de escolher a pasta (só depende dos andares). null = pode escolher. */
export function recusaDaTroca(antes: AntesDeTrocarPasta): string | null {
  return antes.andares > 0 ? TEXTO_RECUSA_ANDARES : null
}

/** Depois de escolher: recusa (andares), nada (mesma pasta), pergunta (há terminais) ou troca direto (nenhum). */
export function decidirTrocaDePasta(antes: AntesDeTrocarPasta, antiga: string, nova: string): DecisaoDaTroca {
  const recusa = recusaDaTroca(antes)
  if (recusa) return { tipo: 'recusar', texto: recusa }
  if (mesmaPastaDoEspaco(antiga, nova)) return { tipo: 'nada' }
  if (antes.abertos === 0) return { tipo: 'trocar' }
  const quantos = antes.abertos === 1 ? 'O terminal aberto continua' : `Os ${antes.abertos} terminais abertos continuam`
  return { tipo: 'perguntar', texto: `${quantos} em ${antiga}. Os novos abrem em ${nova}.` }
}

/**
 * A troca: a pasta nova vale para o que nascer daqui em diante, e os cartões de terminal do Térreo que seguiam a pasta
 * do espaço ganham a antiga como pasta própria (continuam onde estavam, também depois de reabrir o app). A marca da
 * 1ª abertura (`escolherPasta`) sai junto: escolher a pasta é a resposta à pergunta.
 */
export function trocarPastaNoEspaco<E extends Espaco>(espaco: E, nova: string): E {
  const antiga = espaco.pasta
  const { escolherPasta: _marca, ...resto } = espaco
  const nos = mesmaPastaDoEspaco(antiga, nova)
    ? espaco.nos
    : espaco.nos.map((n) => (n.tipo === 'terminal' && !n.pasta ? { ...n, pasta: antiga } : n))
  return { ...resto, pasta: nova, nos } as E
}

/** "Usar a pasta de agora": só apaga a marca da 1ª abertura. */
export function manterPastaDoEspaco<E extends Espaco>(espaco: E): E {
  const { escolherPasta: _marca, ...resto } = espaco
  return resto as E
}
