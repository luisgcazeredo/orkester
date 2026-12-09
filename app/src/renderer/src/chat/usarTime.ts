import { useCallback, useEffect, useRef, useState } from 'react'
import type { TimeDaConversa } from '../../../shared/api'

/**
 * Lê o time de uma conversa (`window.ork.time.ler`) e o mantém em dia. Uma leitura só por tela (o painel e a tarefa do
 * agente aberto usam o mesmo resultado); os avisos do principal são juntados (250 ms) e a resposta de uma raiz ou de uma
 * leitura que já ficou para trás é descartada (trocar de Maestro com uma leitura no ar não mostra o time do outro).
 */
export function usarTime(raiz: string | null, espacoId: string | undefined, versao?: number): { time: TimeDaConversa | null; carregou: boolean } {
  const [estado, pôr] = useState<{ raiz: string | null; time: TimeDaConversa | null; carregou: boolean }>({ raiz: null, time: null, carregou: false })
  const geracao = useRef(0)
  const reler = useCallback((): void => {
    if (!raiz || !window.ork.time) return
    const g = ++geracao.current
    const dela = (time: TimeDaConversa | null): void => {
      if (g === geracao.current) pôr({ raiz, time, carregou: true })
    }
    window.ork.time.ler(raiz).then(dela, () => dela(null))
  }, [raiz])
  useEffect(() => {
    geracao.current++
    if (!raiz) return
    reler()
    let t: ReturnType<typeof setTimeout> | undefined
    const desliga = window.ork.time.aoMudar((id) => {
      if (espacoId && id !== espacoId) return
      if (t) return // já tem uma leitura marcada: este aviso entra nela
      t = setTimeout(() => {
        t = undefined
        reler()
      }, 250)
    })
    return () => {
      if (t) clearTimeout(t)
      geracao.current++
      desliga()
    }
  }, [raiz, espacoId, versao, reler])
  // o time de OUTRA raiz nunca aparece sob esta
  return estado.raiz === raiz ? { time: estado.time, carregou: estado.carregou } : { time: null, carregou: false }
}
