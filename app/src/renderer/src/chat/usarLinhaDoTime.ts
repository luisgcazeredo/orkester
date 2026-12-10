import { useEffect, useState } from 'react'
import type { ItemDoTime } from '../../../shared/linhaDoTime'
import { mesclarLinha } from './linhaDoTempo'

const SEM_ITENS: readonly ItemDoTime[] = []

/**
 * 1.9.15 (F1): a linha do tempo do time de uma conversa (`window.ork.time.linha`), mantida em dia. A primeira leitura é a
 * inteira; depois, cada aviso (`aoLinha`, ≤ 1 por segundo) pede só o que veio depois do último item (`desde` = `ate`) e junta
 * sem repetir. Uma leitura por vez: aviso no meio de uma leitura marca "mais uma" e ela roda quando a anterior acaba.
 * `raiz` nulo (conversa sem time na tela, cartão do Quadro) = não lê nada.
 */
export function usarLinhaDoTime(raiz: string | null, espacoId: string | undefined): readonly ItemDoTime[] {
  const [estado, pôr] = useState<{ raiz: string | null; itens: readonly ItemDoTime[] }>({ raiz: null, itens: SEM_ITENS })
  useEffect(() => {
    if (!raiz || !window.ork.time?.linha) return
    let vivo = true
    let lendo = false
    let outra = false
    let ate: string | undefined
    const ler = (): void => {
      if (lendo) {
        outra = true
        return
      }
      lendo = true
      window.ork.time.linha(raiz, ate).then(
        (r) => {
          if (!vivo) return
          if (r) {
            if (r.ate) ate = r.ate
            pôr((e) => ({ raiz, itens: mesclarLinha(e.raiz === raiz ? e.itens : SEM_ITENS, r.itens) }))
          }
        },
        () => undefined
      ).finally(() => {
        lendo = false
        if (vivo && outra) {
          outra = false
          ler()
        }
      })
    }
    ler()
    const desliga = window.ork.time.aoLinha((id) => {
      if (espacoId && id !== espacoId) return
      ler()
    })
    return () => {
      vivo = false
      desliga()
    }
  }, [raiz, espacoId])
  // os itens de OUTRA raiz nunca aparecem sob esta
  return estado.raiz === raiz ? estado.itens : SEM_ITENS
}
