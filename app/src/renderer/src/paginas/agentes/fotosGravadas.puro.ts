// 1.9.16 (frente C, ajuste da revisão): a `foto` de cada função é do principal, não do Salvar da página.
// A página guarda lista/base locais; ao chegar `preferencias` mais nova (outra janela trocou a foto),
// só a `foto` é puxada da gravada — as outras edições não salvas ficam como estão.

interface ComFoto {
  id: string
  foto?: string
}

/** Troca a `foto` de cada item pela da gravada (mesmo id). Item sem par na gravada (ainda não salvo) fica; devolve a mesma lista se nada mudou. */
export function comFotosGravadas<T extends ComFoto>(itens: T[], gravadas: ReadonlyArray<ComFoto> | undefined): T[] {
  const porId = new Map((gravadas ?? []).map((g) => [g.id, g.foto]))
  let mudou = false
  const saida = itens.map((f) => {
    if (!porId.has(f.id) || porId.get(f.id) === f.foto) return f
    mudou = true
    const novo = { ...f }
    if (porId.get(f.id) === undefined) delete novo.foto
    else novo.foto = porId.get(f.id)
    return novo
  })
  return mudou ? saida : itens
}
