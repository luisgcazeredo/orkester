// 1.9.15 (revisão r2, M1): o texto que a Nova conversa devolve (o chat não abriu depois do "Confiar nesta pasta") chega à
// caixa de escrever que JÁ está na tela, com um aviso curto. Sem caixa montada, o aviso espera até ela montar. Puro (a
// prova roda no Node): quem escuta é a CaixaDoChat; quem devolve é `estado/conversas.ts`.

export const AVISO_DA_DEVOLUCAO = 'A 1ª mensagem não foi; ela voltou para a caixa.'

export function criarDevolucao() {
  const ouvintes = new Map<string, Set<(texto: string) => void>>()
  const pendentes = new Set<string>()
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
    /** Entrega `texto` (já mesclado com o que havia na caixa) a quem está olhando. Sem ninguém, o aviso fica pendente. */
    devolver(id: string, texto: string): boolean {
      const quem = ouvintes.get(id)
      if (quem?.size) {
        pendentes.delete(id)
        for (const f of [...quem]) f(texto)
        return true
      }
      pendentes.add(id)
      return false
    },
    /** A caixa acabou de montar: havia texto devolvido sem ela? Consome o aviso. */
    pegarPendente(id: string): boolean {
      return pendentes.delete(id)
    }
  }
}

export const devolucao = criarDevolucao()
