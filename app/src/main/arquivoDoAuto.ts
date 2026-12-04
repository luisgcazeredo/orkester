// O arquivo da fila do Auto (revisão A+C, 7): lê e grava, e só a PRIMEIRA gravação depois de uma leitura ilegível guarda a
// cópia `.ruim`. Antes, toda gravação copiava o arquivo atual por cima do `.ruim`, e a cópia do corrompido se perdia na
// segunda gravação. Sem Electron, para ter prova.
export interface EntradaDoArquivoDoAuto {
  ler(): string
  existe(): boolean
  /** `guardarRuim`: o arquivo atual é o ilegível; guarde uma cópia `.ruim` antes de trocá-lo. */
  gravar(valor: unknown, guardarRuim: boolean): void
}

export function criarArquivoDoAuto(io: EntradaDoArquivoDoAuto): { ler(): unknown; gravar(valor: unknown): void } {
  let ilegivel = false
  return {
    ler() {
      try {
        const v: unknown = JSON.parse(io.ler())
        ilegivel = false
        return v
      } catch {
        // não existe: nada a guardar. Existe e não abriu: a próxima gravação guarda uma cópia
        ilegivel = io.existe()
        return undefined
      }
    },
    gravar(valor) {
      io.gravar(valor, ilegivel)
      // só depois de gravar de verdade (se falhou, a próxima tenta guardar de novo)
      ilegivel = false
    }
  }
}
