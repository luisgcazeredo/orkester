// A leitura "ao vivo" da pílula do andar (git): lê agora, lê de novo logo, lê a cada passo e lê ao voltar a ficar visível.
//
// O passo NÃO olha `document.hidden`: no Electron, uma janela só coberta por outra (ou numa tela sem foco) conta como
// escondida, e a pílula parava de se atualizar com a vista de Andares aberta (V2, M-ES-22). A leitura é barata
// (alguns `git` de leitura), então roda sempre; a janela minimizada que o usuário não vê só custa isso.

export interface AmbienteDaLeitura {
  setInterval(fn: () => void, ms: number): unknown
  clearInterval(id: unknown): void
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(id: unknown): void
  /** Avisa quando a janela volta a ficar visível; devolve quem desliga o ouvinte. */
  aoVoltarAVer(fn: () => void): () => void
}

export const PASSO_DA_LEITURA_MS = 5000
export const REPETE_LOGO_MS = 1200

/** Liga as leituras e devolve quem desliga todas. */
export function iniciarLeituras(ler: () => void, amb: AmbienteDaLeitura): () => void {
  // a primeira leitura cobre o que já existe; a segunda, logo depois, cobre o andar novo ainda não salvo
  ler()
  const logo = amb.setTimeout(ler, REPETE_LOGO_MS)
  const passo = amb.setInterval(ler, PASSO_DA_LEITURA_MS)
  const desligarVisivel = amb.aoVoltarAVer(ler)
  return () => {
    amb.clearTimeout(logo)
    amb.clearInterval(passo)
    desligarVisivel()
  }
}
