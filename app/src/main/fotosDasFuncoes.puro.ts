// 1.9.16 (frente C): a parte pura da foto da função (a prova roda no Node, sem Electron).
// A foto vive em `~/.orkester/funcoes/fotos/<idDaFuncao>-<8 hex>.png` (128×128). O sufixo muda a cada troca: sem cache velho.

export const LADO_DA_FOTO = 128
export const BYTES_MAXIMOS = 5 * 1024 * 1024
export const LADO_MAXIMO = 4096

/** Nome de arquivo de foto que o app aceita servir/apagar. */
export const FOTO_VALIDA = /^[A-Za-z0-9_-]{1,80}-[0-9a-f]{8}\.png$/
export const ID_DE_FUNCAO_VALIDO = /^[A-Za-z0-9_-]{1,80}$/

export const nomeDaFoto = (idDaFuncao: string, sufixoHex: string): string => `${idDaFuncao}-${sufixoHex}.png`

/** A função dona de um nome de arquivo de foto, ou null se o nome não é de foto. */
export function idDaFoto(arquivo: string): string | null {
  if (!FOTO_VALIDA.test(arquivo)) return null
  return arquivo.slice(0, arquivo.length - '-00000000.png'.length)
}

export type FormatoDaImagem = 'png' | 'jpeg' | 'webp'
export interface Tamanho {
  formato: FormatoDaImagem
  largura: number
  altura: number
}

/** Largura e altura lidas do cabeçalho (PNG, JPEG, WebP), antes de decodificar: barra a "bomba" de descompressão. */
export function lerTamanho(b: Buffer): Tamanho | null {
  if (b.length >= 24 && b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && b.subarray(12, 16).toString('ascii') === 'IHDR') {
    return { formato: 'png', largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) }
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++
        continue
      }
      const marca = b[i + 1]
      if (marca === 0xff) {
        i++
        continue
      }
      if (marca === 0xd8 || marca === 0x01 || (marca >= 0xd0 && marca <= 0xd7)) {
        i += 2
        continue
      }
      const tamanho = b.readUInt16BE(i + 2)
      // SOF0..SOF15, menos DHT (c4), JPG (c8) e DAC (cc)
      if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc) {
        return { formato: 'jpeg', altura: b.readUInt16BE(i + 5), largura: b.readUInt16BE(i + 7) }
      }
      if (tamanho < 2) return null
      i += 2 + tamanho
    }
    return null
  }
  if (b.length >= 30 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') {
    const tipo = b.subarray(12, 16).toString('ascii')
    if (tipo === 'VP8X') return { formato: 'webp', largura: 1 + b.readUIntLE(24, 3), altura: 1 + b.readUIntLE(27, 3) }
    if (tipo === 'VP8L' && b[20] === 0x2f) {
      const v = b.readUInt32LE(21)
      return { formato: 'webp', largura: (v & 0x3fff) + 1, altura: ((v >> 14) & 0x3fff) + 1 }
    }
    if (tipo === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      return { formato: 'webp', largura: b.readUInt16LE(26) & 0x3fff, altura: b.readUInt16LE(28) & 0x3fff }
    }
  }
  return null
}

/** Por que a imagem não serve, ou null se serve. Tudo é conferido antes de decodificar. */
export function recusaDaImagem(b: Buffer, bytes = b.length): string | null {
  if (bytes > BYTES_MAXIMOS) return `a imagem tem ${(bytes / 1024 / 1024).toFixed(1)} MB; o limite é 5 MB`
  const t = lerTamanho(b)
  if (!t) return 'só serve imagem PNG, JPG ou WebP'
  if (t.largura < 1 || t.altura < 1) return 'a imagem está vazia'
  if (t.largura > LADO_MAXIMO || t.altura > LADO_MAXIMO) return `a imagem tem ${t.largura}×${t.altura}; o lado máximo é ${LADO_MAXIMO} px`
  return null
}

/** O quadrado central da imagem (a foto é sempre quadrada). */
export function recorteCentral(largura: number, altura: number): { x: number; y: number; largura: number; altura: number } {
  const lado = Math.min(largura, altura)
  return { x: Math.floor((largura - lado) / 2), y: Math.floor((altura - lado) / 2), largura: lado, altura: lado }
}

/** Fotos do disco que nenhuma função usa mais: sem dono, ou que não são a foto atual do dono. */
export function fotosOrfas(arquivos: readonly string[], funcoes: ReadonlyArray<{ id: string; foto?: string }>): string[] {
  const atual = new Map(funcoes.map((f) => [f.id, f.foto]))
  return arquivos.filter((a) => {
    const dono = idDaFoto(a)
    return dono !== null && atual.get(dono) !== a
  })
}

/** A lista de funções com a foto de uma delas trocada (ou tirada). Não mexe nas outras nem na lista original. */
export function comFoto<T extends { id: string; foto?: string }>(funcoes: readonly T[], id: string, foto: string | undefined): T[] {
  return funcoes.map((f) => {
    if (f.id !== id) return f
    const { foto: _velha, ...resto } = f
    return (foto ? { ...resto, foto } : resto) as T
  })
}
