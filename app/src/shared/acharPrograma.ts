/**
 * Acha um programa no PATH sem rodar nada (puro: quem chama dá o PATH, o PATHEXT e o `existe`). Serve para dizer
 * "o Claude não está instalado" ANTES de criar o andar, em vez de abrir um cartão que morre na hora.
 *
 * Windows (PATHEXT dado, com `;`): tenta o nome com cada extensão (o nome já com extensão da lista vale como está).
 * POSIX (sem PATHEXT, com `:`): tenta o nome puro. Devolve o primeiro caminho que existe, ou `null`.
 */
export function acharNoPath(nome: string, path: string, pathext: string | undefined, existe: (caminho: string) => boolean): string | null {
  const alvo = nome.trim()
  if (!alvo || /[\\/]/.test(alvo)) return null
  const windows = !!pathext?.trim()
  const separador = windows ? ';' : ':'
  const extensoes = windows ? pathext!.split(';').map((e) => e.trim()).filter(Boolean) : []
  const jaTem = windows && extensoes.some((e) => alvo.toLowerCase().endsWith(e.toLowerCase()))
  const nomes = !windows || jaTem ? [alvo] : extensoes.map((e) => alvo + e.toLowerCase())
  for (const bruta of path.split(separador)) {
    const pasta = bruta.trim().replace(/^"(.*)"$/, '$1')
    if (!pasta) continue
    const junta = pasta.endsWith('/') || pasta.endsWith('\\') ? '' : windows && pasta.includes('\\') ? '\\' : '/'
    for (const n of nomes) {
      const caminho = pasta + junta + n
      if (existe(caminho)) return caminho
    }
  }
  return null
}
