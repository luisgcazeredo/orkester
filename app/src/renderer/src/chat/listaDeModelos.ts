import { useEffect, useState } from 'react'
import { MODELOS_PADRAO, type ListaDeModelos } from '../../../shared/modelos'

// 1.9.16: a lista de modelos vem do principal (`modelos:ler`: override do usuário > cache do Codex > padrão do app).
// Se o canal falhar, vale `MODELOS_PADRAO`. Lida uma vez por janela e guardada.
let guardada: ListaDeModelos | null = null
let lendo: Promise<void> | null = null
const ouvintes = new Set<() => void>()

function ler(): void {
  if (guardada || lendo) return
  lendo = window.ork.modelos
    .ler()
    .then((l) => {
      if (l && Array.isArray(l.claude) && Array.isArray(l.codex)) guardada = l
    })
    .catch(() => undefined)
    .finally(() => {
      lendo = null
      ouvintes.forEach((o) => o())
    })
}

export function usarListaDeModelos(): ListaDeModelos {
  const [, forcar] = useState(0)
  useEffect(() => {
    const o = (): void => forcar((n) => n + 1)
    ouvintes.add(o)
    ler()
    return () => void ouvintes.delete(o)
  }, [])
  return guardada ?? MODELOS_PADRAO
}
