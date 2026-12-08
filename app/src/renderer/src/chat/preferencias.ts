import { useSyncExternalStore } from 'react'

// Preferências do chat que moram só nesta janela (localStorage). Padrão: ligado.
const CHAVE_CODIGO = 'orkester.chat.codigo-ao-vivo'
const ouvintes = new Set<() => void>()

function ler(): boolean {
  try {
    return localStorage.getItem(CHAVE_CODIGO) !== 'nao'
  } catch {
    return true
  }
}

let valor = ler()

/** "Mostrar o código sendo escrito" (Configurações › Chat). Desligado: só a linha "Escrevendo x.ts…". */
export function definirCodigoAoVivo(ligado: boolean): void {
  valor = ligado
  try {
    localStorage.setItem(CHAVE_CODIGO, ligado ? 'sim' : 'nao')
  } catch {
    // sem armazenamento: vale só até fechar a janela
  }
  ouvintes.forEach((o) => o())
}

export function usarCodigoAoVivo(): boolean {
  return useSyncExternalStore(
    (o) => (ouvintes.add(o), () => void ouvintes.delete(o)),
    () => valor
  )
}
