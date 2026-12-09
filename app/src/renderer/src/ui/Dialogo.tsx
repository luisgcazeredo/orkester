import { useEffect, useRef, type ReactNode } from 'react'

const FOCAVEIS = 'button:not(:disabled), [href], input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

export function Dialogo({ titulo, aoFechar, children }: { titulo: string; aoFechar: () => void; children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const tecla = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') aoFechar()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [aoFechar])

  // Teclado: o foco entra no diálogo (se ninguém lá dentro já o pegou), o Tab não sai dele e, ao fechar, volta a quem abriu.
  useEffect(() => {
    const quemAbriu = document.activeElement as HTMLElement | null
    const el = caixa.current
    if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>(FOCAVEIS)?.focus()
    return () => {
      if (quemAbriu?.isConnected) quemAbriu.focus()
    }
  }, [])
  const prender = (e: React.KeyboardEvent): void => {
    if (e.key !== 'Tab') return
    const itens = [...(caixa.current?.querySelectorAll<HTMLElement>(FOCAVEIS) ?? [])]
    if (!itens.length) return
    const primeiro = itens[0]
    const ultimo = itens[itens.length - 1]
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault()
      ultimo.focus()
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault()
      primeiro.focus()
    }
  }

  return (
    <div className="dialogo-fundo" onPointerDown={aoFechar}>
      <div ref={caixa} className="dialogo" role="dialog" aria-modal="true" aria-label={titulo} onKeyDown={prender} onPointerDown={(e) => e.stopPropagation()}>
        <h3>{titulo}</h3>
        {children}
      </div>
    </div>
  )
}
