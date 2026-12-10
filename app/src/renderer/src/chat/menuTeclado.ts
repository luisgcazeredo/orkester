import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import { focoAoAbrir, focoDaSeta, type ItemDoMenu } from './menuTecladoPuro'

const lerItens = (raiz: HTMLElement | null): { botoes: HTMLButtonElement[]; itens: ItemDoMenu[] } => {
  const botoes = [...(raiz?.querySelectorAll<HTMLButtonElement>('button[role^="menuitem"]') ?? [])]
  return { botoes, itens: botoes.map((b) => ({ marcado: b.getAttribute('aria-checked') === 'true' || b.classList.contains('marcado'), apagado: b.disabled })) }
}

/**
 * L6: teclado nos menus do chat (modo de permissão, Chat│Terminal). Ao abrir, o foco vai para o item marcado (ou o primeiro);
 * setas andam; Esc fecha e devolve o foco a quem abriu. O Esc só chega aqui com o foco dentro do menu: o Esc da barra
 * de escrita (que interrompe a rodada) não é tocado.
 */
export function usarMenuComTeclado(aberto: boolean, fechar: () => void, quemAbriu: RefObject<HTMLElement | null>): { ref: RefObject<HTMLDivElement | null>; aoTeclar: (e: KeyboardEvent) => void } {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    // L3 (r2): item apagado não recebe foco: cai no marcado habilitado ou no 1º habilitado
    const { botoes, itens } = lerItens(ref.current)
    botoes[focoAoAbrir(itens)]?.focus()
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
    const { botoes, itens } = lerItens(ref.current)
    if (!botoes.length) return
    e.preventDefault()
    botoes[focoDaSeta(itens, botoes.indexOf(document.activeElement as HTMLButtonElement), e.key === 'ArrowDown' ? 1 : -1)]?.focus()
  }
  return { ref, aoTeclar }
}
