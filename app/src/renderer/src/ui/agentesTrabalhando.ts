// Quem está trabalhando agora (1.9.17, frente G). PURO: o botão do canto só desenha o que sai daqui.
import type { AgenteDoPanorama } from '../../../shared/api'

type Minimo = Pick<AgenteDoPanorama, 'id' | 'nome' | 'situacao' | 'desde'>

/** Só quem está `trabalhando` (pergunta, livre, encerrado e conversa dormente ficam de fora). Mais antigo primeiro; sem hora (`desde` nulo) por último; empate pelo nome. */
export function agentesTrabalhando<T extends Minimo>(todos: readonly T[]): T[] {
  const quando = (a: T): number => {
    const t = a.desde ? Date.parse(a.desde) : NaN
    return Number.isFinite(t) ? t : Infinity
  }
  return todos
    .filter((a) => a.situacao === 'trabalhando')
    .sort((a, b) => {
      const d = quando(a) - quando(b)
      if (d !== 0 && !Number.isNaN(d)) return d
      return a.nome.localeCompare(b.nome, 'pt-BR') || a.id.localeCompare(b.id)
    })
}

/** "há 5 min" do `desde`; sem hora conhecida, "". */
export function haQuantoTrabalha(desde: string | null | undefined, agora: number): string {
  const t = desde ? Date.parse(desde) : NaN
  if (!Number.isFinite(t)) return ''
  const s = Math.max(0, Math.round((agora - t) / 1000))
  if (s < 60) return 'agora há pouco'
  const min = Math.floor(s / 60)
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  return h < 48 ? `há ${h} h` : `há ${Math.floor(h / 24)} d`
}

/** Relê na hora quando a janela volta a ficar visível ou ganha foco (a leitura periódica pausa com a janela oculta). Devolve o desfazer. */
export function relerAoVoltar(
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'hidden'>,
  janela: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  reler: () => void
): () => void {
  const f = (): void => {
    if (!doc.hidden) reler()
  }
  doc.addEventListener('visibilitychange', f)
  janela.addEventListener('focus', f)
  return () => {
    doc.removeEventListener('visibilitychange', f)
    janela.removeEventListener('focus', f)
  }
}
