import { SquareTerminal, type LucideIcon } from 'lucide-react'
import type { Agente } from '../../../shared/modelo'
import { IconeClaude, IconeCodex } from './IconesDosAgentes'

export const ICONE_AGENTE: Record<Agente, LucideIcon> = {
  claude: IconeClaude,
  codex: IconeCodex,
  shell: SquareTerminal
}

export const COR_AGENTE: Record<Agente, string> = {
  claude: 'var(--agente-claude)',
  codex: 'var(--agente-codex)',
  shell: 'var(--agente-shell)'
}
