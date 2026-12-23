// 1.9.23 (J07): "Mostrar a pasta do espaço / do andar" abre a própria pasta; o resto continua só revelando.
// `abrir` vira `shell.openPath`, que num arquivo o EXECUTA: por isso só vale para diretório que é pasta de
// espaço ou de andar. No Mac, pasta `.app` é um programa (abrir a roda): também só revela.

export interface OQueSeSabe {
  /** As pastas dos espaços e dos andares, como estão gravadas. */
  pastasDeEspacoEAndar: readonly string[]
  ehDiretorio: boolean
  noMac: boolean
}

export function comoMostrar(caminho: string, { pastasDeEspacoEAndar, ehDiretorio, noMac }: OQueSeSabe): 'abrir' | 'revelar' {
  if (!ehDiretorio || !pastasDeEspacoEAndar.includes(caminho)) return 'revelar'
  if (noMac && /\.app[\\/]*$/i.test(caminho)) return 'revelar'
  return 'abrir'
}
