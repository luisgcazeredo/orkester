// 1.9.15 (revisão r2, M1): o texto que a Nova conversa devolve (o chat não abriu depois do "Confiar nesta pasta") chega à
// caixa de escrever que JÁ está na tela, com um aviso curto. Sem caixa montada, o aviso espera até ela montar. Puro (a
// prova roda no Node): quem escuta é a CaixaDoChat; quem devolve é `estado/conversas.ts`.
// 1.9.16 (D12, r3 S1/S3): o aviso vale 15 s para TODA caixa da conversa que montar nesse tempo (cartão e página), não só a 1ª; sai
// quando alguém envia (`esquecer`) ou vence, e o vencido não fica guardado.

export const AVISO_DA_DEVOLUCAO = 'A 1ª mensagem não foi; ela voltou para a caixa.'

/** Quanto tempo o aviso da devolução vale para quem montar depois. */
export const VALIDADE_DO_AVISO_MS = 15_000

export function criarDevolucao() {
  const ouvintes = new Map<string, Set<(texto: string) => void>>()
  /** conversa → quando foi devolvido. */
  const pendentes = new Map<string, number>()
  /** 1.9.16 (D12): quem quer saber quando o aviso de uma conversa acaba (esquecer ou vencer): toda caixa dela. */
  const assinantes = new Map<string, Set<() => void>>()
  const avisar = (id: string): void => {
    for (const f of [...(assinantes.get(id) ?? [])]) f()
  }
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const limpar = (agora: number): void => {
    const vencidos: string[] = []
    for (const [id, quando] of pendentes) if (agora - quando > VALIDADE_DO_AVISO_MS) vencidos.push(id)
    // o vencido não deixa timer vivo nem entrada em `timers` (pelo timer ou pela leitura, o mesmo caminho)
    for (const id of vencidos) {
      pendentes.delete(id)
      clearTimeout(timers.get(id))
      timers.delete(id)
    }
    for (const id of vencidos) avisar(id)
  }
  return {
    /** A caixa montada da conversa `id` quer receber o texto devolvido. Devolve quem desfaz. */
    ouvir(id: string, aoDevolver: (texto: string) => void): () => void {
      const conjunto = ouvintes.get(id) ?? new Set()
      conjunto.add(aoDevolver)
      ouvintes.set(id, conjunto)
      return () => {
        conjunto.delete(aoDevolver)
        if (!conjunto.size) ouvintes.delete(id)
      }
    },
    /** Entrega `texto` (já mesclado com o que havia na caixa) a quem está olhando. O aviso fica guardado 15 s para quem montar depois. */
    devolver(id: string, texto: string, agora = Date.now()): boolean {
      limpar(agora)
      pendentes.set(id, agora)
      // vence sozinho: avisa as caixas montadas mesmo que ninguém pergunte
      clearTimeout(timers.get(id))
      const t = setTimeout(() => limpar(agora + VALIDADE_DO_AVISO_MS + 1), VALIDADE_DO_AVISO_MS + 1)
      ;(t as { unref?: () => void }).unref?.()
      timers.set(id, t)
      const quem = ouvintes.get(id)
      if (quem?.size) {
        for (const f of [...quem]) f(texto)
        return true
      }
      return false
    },
    /** A caixa acabou de montar: houve texto devolvido nos últimos 15 s? Não consome (a outra caixa também pergunta); o vencido sai do mapa. */
    pegarPendente(id: string, agora = Date.now()): boolean {
      limpar(agora)
      return pendentes.has(id)
    },
    /** Enviou: o aviso acabou, em todas as caixas que montarem depois. */
    esquecer(id: string): void {
      const tinha = pendentes.delete(id)
      clearTimeout(timers.get(id))
      timers.delete(id)
      if (tinha) avisar(id)
    },
    /** Hora da devolução (ms) se o aviso ainda vale em `agora`, senão `null`. Fonte única: toda caixa mostra só até `quando` + 15 s. */
    quando(id: string, agora = Date.now()): number | null {
      limpar(agora)
      return pendentes.get(id) ?? null
    },
    /** A caixa quer ser avisada quando o aviso da conversa acabar (enviou em qualquer caixa, ou venceu). Devolve quem desfaz. */
    assinar(id: string, aoMudar: () => void): () => void {
      const c = assinantes.get(id) ?? new Set()
      c.add(aoMudar)
      assinantes.set(id, c)
      return () => {
        c.delete(aoMudar)
        if (!c.size) assinantes.delete(id)
      }
    },
    /** Quantas conversas têm aviso guardado agora (para a prova). */
    guardados(): number {
      return pendentes.size
    },
    /** Quantos timers de vencimento seguem armados (para a prova: vencido ou esquecido não deixa nenhum). */
    timersArmados(): number {
      return timers.size
    }
  }
}

export const devolucao = criarDevolucao()
