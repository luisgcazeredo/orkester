// 1.9.16 (D3): a 1ª mensagem de uma conversa que nasceu em pasta sem confiança fica guardada em `estado/conversas.ts` até o
// Confiar; enquanto isso o cartão de bloqueio mostra o texto (com Copiar), como mostra a mensagem devolvida. Puro: sem React,
// sem Electron (a prova roda no Node). Quem guarda é `enviarDepoisDeConfiar`; quem lê é o `CartaoDeBloqueio`.

export function criarPrimeiraEmEspera() {
  const textos = new Map<string, string>()
  const assinantes = new Map<string, Set<() => void>>()
  const avisar = (id: string): void => {
    for (const f of [...(assinantes.get(id) ?? [])]) f()
  }
  return {
    guardar(id: string, texto: string): void {
      const t = texto.trim()
      if (!t) return
      textos.set(id, t)
      avisar(id)
    },
    /** Foi enviada, devolvida à caixa ou a conversa acabou: some do cartão de bloqueio. */
    soltar(id: string): void {
      if (textos.delete(id)) avisar(id)
    },
    ler(id: string): string {
      return textos.get(id) ?? ''
    },
    assinar(id: string, aoMudar: () => void): () => void {
      const c = assinantes.get(id) ?? new Set()
      c.add(aoMudar)
      assinantes.set(id, c)
      return () => {
        c.delete(aoMudar)
        if (!c.size) assinantes.delete(id)
      }
    }
  }
}

export const primeiraEmEspera = criarPrimeiraEmEspera()
