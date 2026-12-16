import { forwardRef } from 'react'
import type { LucideIcon, LucideProps } from 'lucide-react'

/**
 * Os ícones do Claude (mascote em pixel art) e do Codex (prompt `>_`), desenhados pelo Luís (1.9.17, G). No jeito do lucide:
 * aceitam `size`, `style`, `className` etc., e a cor vem de `currentColor` (COR_AGENTE e o tema mandam).
 */
const base = (size: LucideProps['size'], { color: _c, absoluteStrokeWidth: _a, strokeWidth: _s, ...resto }: LucideProps) => ({ width: size ?? 24, height: size ?? 24, viewBox: '0 0 24 24', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, ...resto })

const Mascote = forwardRef<SVGSVGElement, LucideProps>(({ size, ...props }, ref) => (
  <svg ref={ref} {...base(size, props)} fill="currentColor" shapeRendering="crispEdges">
    <path fillRule="evenodd" d="M4 5h16v11H4zM7 8v3h2V8zm8 0v3h2V8z" />
    <path d="M1.5 10H4v3H1.5zM20 10h2.5v3H20zM5 16h1.5v3H5zm3 0h1.5v3H8zm6.5 0H16v3h-1.5zm3 0H19v3h-1.5z" />
  </svg>
))
Mascote.displayName = 'IconeClaude'

const Prompt = forwardRef<SVGSVGElement, LucideProps>(({ size, ...props }, ref) => (
  <svg ref={ref} {...base(size, props)} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
    <path d="m4 6 6 6-6 6M13 18h7" />
  </svg>
))
Prompt.displayName = 'IconeCodex'

export const IconeClaude = Mascote as unknown as LucideIcon
export const IconeCodex = Prompt as unknown as LucideIcon
