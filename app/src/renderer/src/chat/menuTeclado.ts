import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react'

/**
 * L6: teclado nos menus do chat (modo de permissão, Chat│Terminal). Ao abrir, o foco vai para o item marcado (ou o primeiro);
 * setas andam; Esc fecha e devolve o foco a quem abriu. O Esc só chega aqui com o foco dentro do menu: o Esc da barra
 * de escrita (que interrompe a rodada) não é tocado.
 */
export function usarMenuComTeclado(aberto: boolean, fechar: () => void, quemAbriu: RefObject<HTMLElement | null>): { ref: RefObject<HTMLDivElement | null>; aoTeclar: (e: KeyboardEvent) => void } {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const itens = ref.current?.querySelectorAll<HTMLButtonElement>('button[role^="menuitem"]')
    const marcado = ref.current?.querySelector<HTMLButtonElement>('button[aria-checked="true"], button.marcado')
    ;(marcado ?? itens?.[0])?.focus()
  }, [aberto])
  const aoTeclar = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      fechar()
      quemAbriu.current?.focus()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const itens = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button[role^="menuitem"]') ?? [])]
    if (!itens.length) return
    e.preventDefault()
    const i = itens.indexOf(document.activeElement as HTMLButtonElement)
    itens[(i + (e.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length].focus()
  }
  return { ref, aoTeclar }
}
