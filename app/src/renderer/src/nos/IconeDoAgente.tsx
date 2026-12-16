import type { CSSProperties } from 'react'
import type { Agente } from '../../../shared/modelo'
import { COR_AGENTE, ICONE_AGENTE } from './icones'

/** O ícone do agente na cor dele (os desenhos moram em `IconesDosAgentes.tsx`). */
export function IconeDoAgente({ agente, size = 15, style }: { agente: Agente; size?: number; style?: CSSProperties }) {
  const Icone = ICONE_AGENTE[agente]
  return <Icone size={size} style={{ color: COR_AGENTE[agente], ...style }} />
}
