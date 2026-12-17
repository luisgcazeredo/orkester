// Gera os ícones do app SEM a placa branca, a partir do desenho da bandeja:
//   build/tray.png  (fonte única, versionada; igual a identidade/orkester-bandeja-512.png)
//   → desenho CENTRALIZADO (centro da caixa visível = centro da imagem) em build/tray-centrada.png (usada pela
//     bandeja), build/icon.png (512), build/icon.ico (16/24/32/48/64/128/256), build/icon.icns (16 a 512, com @2x)
//
// Só Node: lê e escreve PNG com scripts/png.mjs, reduz por média de área (com alfa pré-multiplicado, para a
// borda transparente não sujar de branco) e monta o .ico e o .icns na mão. Quem troca o desenho roda só este.
//
// Rodar de dentro de app/: npm run icones            (escreve os 3 arquivos em build/)
//                          npm run icones -- --previa <arquivo.png>   (só a prévia sobre fundo escuro e claro)
// Opção: --contorno  acrescenta um halo claro fino ATRÁS do símbolo nos tamanhos ≤ 32 px (só se a prévia mostrar
// que o desenho some no fundo escuro; por padrão fica desligado).
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { escreverPng, lerPng } from './png.mjs'

const raiz = join(import.meta.dirname, '..')
const FONTE = join(raiz, 'build', 'tray.png')
const BUILD = join(raiz, 'build')

export const MEDIDAS_ICO = [16, 24, 32, 48, 64, 128, 256]
// tipo do .icns → lado em pixels (ic11..ic14 são as versões @2x de 16/32/128/256)
export const TIPOS_ICNS = [
  ['icp4', 16],
  ['icp5', 32],
  ['icp6', 64],
  ['ic07', 128],
  ['ic08', 256],
  ['ic09', 512],
  ['ic11', 32],
  ['ic12', 64],
  ['ic13', 256],
  ['ic14', 512]
]

/** Caixa dos pixels visíveis (alfa > 0): { x0, y0, x1, y1 } inclusivos, ou null se a imagem for vazia. */
export function caixaVisivel(img) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1]
  for (let y = 0; y < img.altura; y++) {
    for (let x = 0; x < img.largura; x++) {
      if (img.pixels[(y * img.largura + x) * 4 + 3] === 0) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 }
}

/** Desloca o desenho (sem mudar o tamanho nem a margem) para o centro da caixa visível ficar no centro da imagem. */
export function centralizar(img) {
  const c = caixaVisivel(img)
  if (!c) return img
  const dx = Math.round(img.largura / 2 - (c.x0 + c.x1 + 1) / 2)
  const dy = Math.round(img.altura / 2 - (c.y0 + c.y1 + 1) / 2)
  if (!dx && !dy) return img
  const fora = Buffer.alloc(img.pixels.length)
  for (let y = 0; y < img.altura; y++) {
    const yy = y + dy
    if (yy < 0 || yy >= img.altura) continue
    for (let x = 0; x < img.largura; x++) {
      const xx = x + dx
      if (xx < 0 || xx >= img.largura) continue
      const o = (y * img.largura + x) * 4
      img.pixels.copy(fora, (yy * img.largura + xx) * 4, o, o + 4)
    }
  }
  return { ...img, pixels: fora }
}

/** Reduz (ou, se preciso, amplia) por média de área, com alfa pré-multiplicado. */
export function redimensionar(img, lado) {
  if (img.largura === lado && img.altura === lado) return { ...img, pixels: Buffer.from(img.pixels) }
  const fora = Buffer.alloc(lado * lado * 4)
  const passo = img.largura / lado
  for (let y = 0; y < lado; y++) {
    const y0 = y * passo
    const y1 = y0 + passo
    for (let x = 0; x < lado; x++) {
      const x0 = x * passo
      const x1 = x0 + passo
      let [r, g, b, a, peso] = [0, 0, 0, 0, 0]
      for (let sy = Math.floor(y0); sy < Math.min(Math.ceil(y1), img.altura); sy++) {
        const hy = Math.min(sy + 1, y1) - Math.max(sy, y0)
        for (let sx = Math.floor(x0); sx < Math.min(Math.ceil(x1), img.largura); sx++) {
          const w = hy * (Math.min(sx + 1, x1) - Math.max(sx, x0))
          const i = (sy * img.largura + sx) * 4
          const alfa = img.pixels[i + 3] / 255
          r += img.pixels[i] * alfa * w
          g += img.pixels[i + 1] * alfa * w
          b += img.pixels[i + 2] * alfa * w
          a += alfa * w
          peso += w
        }
      }
      const o = (y * lado + x) * 4
      if (a > 0) {
        fora[o] = Math.round(r / a)
        fora[o + 1] = Math.round(g / a)
        fora[o + 2] = Math.round(b / a)
      }
      fora[o + 3] = Math.round((a / peso) * 255)
    }
  }
  return { largura: lado, altura: lado, pixels: fora }
}

/** Halo claro e fino atrás do símbolo (dilatação do alfa), para tamanhos pequenos sobre fundo escuro. */
export function comContorno(img, raio) {
  const { largura: n, pixels } = img
  const fora = Buffer.from(pixels)
  const halo = [0xf2, 0xf4, 0xff]
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let maior = 0
      for (let dy = -raio; dy <= raio; dy++) {
        for (let dx = -raio; dx <= raio; dx++) {
          if (dx * dx + dy * dy > raio * raio) continue
          const yy = y + dy
          const xx = x + dx
          if (yy < 0 || xx < 0 || yy >= n || xx >= n) continue
          maior = Math.max(maior, pixels[(yy * n + xx) * 4 + 3])
        }
      }
      const i = (y * n + x) * 4
      const a = pixels[i + 3] / 255
      const h = (maior / 255) * 0.9 // cobertura do halo
      const saida = a + h * (1 - a)
      if (saida <= 0) continue
      for (let c = 0; c < 3; c++) fora[i + c] = Math.round((pixels[i + c] * a + halo[c] * h * (1 - a)) / saida)
      fora[i + 3] = Math.round(saida * 255)
    }
  }
  return { ...img, pixels: fora }
}

/** PNG em memória (mesmo escritor do png.mjs, mas sem passar por arquivo). */
function pngEmBuffer(img) {
  const tmp = join(process.env.TEMP ?? process.env.TMPDIR ?? '/tmp', `ork-icone-${process.pid}-${img.largura}.png`)
  escreverPng(tmp, img)
  return import('node:fs').then((fs) => {
    const b = fs.readFileSync(tmp)
    fs.rmSync(tmp, { force: true })
    return b
  })
}

export async function montarIco(imagens) {
  const pngs = await Promise.all(imagens.map(pngEmBuffer))
  const cab = Buffer.alloc(6)
  cab.writeUInt16LE(1, 2) // tipo: ícone
  cab.writeUInt16LE(imagens.length, 4)
  let desloc = 6 + 16 * imagens.length
  const entradas = imagens.map((img, i) => {
    const e = Buffer.alloc(16)
    e[0] = img.largura >= 256 ? 0 : img.largura // 0 = 256
    e[1] = img.altura >= 256 ? 0 : img.altura
    e.writeUInt16LE(1, 4) // planos
    e.writeUInt16LE(32, 6) // bits por pixel
    e.writeUInt32LE(pngs[i].length, 8)
    e.writeUInt32LE(desloc, 12)
    desloc += pngs[i].length
    return e
  })
  return Buffer.concat([cab, ...entradas, ...pngs])
}

export async function montarIcns(porLado) {
  const blocos = []
  for (const [tipo, lado] of TIPOS_ICNS) {
    const png = await pngEmBuffer(porLado.get(lado))
    const cab = Buffer.alloc(8)
    cab.write(tipo, 0, 'ascii')
    cab.writeUInt32BE(8 + png.length, 4)
    blocos.push(cab, png)
  }
  const corpo = Buffer.concat(blocos)
  const cab = Buffer.alloc(8)
  cab.write('icns', 0, 'ascii')
  cab.writeUInt32BE(8 + corpo.length, 4)
  return Buffer.concat([cab, corpo])
}

/** Todas as medidas de que os três formatos precisam, já com o contorno nas pequenas se pedido. */
export function gerarMedidas(fonte, { contorno = false } = {}) {
  const lados = new Set([...MEDIDAS_ICO, ...TIPOS_ICNS.map(([, l]) => l), 512])
  const mapa = new Map()
  for (const lado of lados) {
    let img = redimensionar(fonte, lado)
    if (contorno && lado <= 32) img = comContorno(img, lado <= 16 ? 1 : 1)
    mapa.set(lado, img)
  }
  return mapa
}

/** Prévia: cada tamanho em tamanho real e ampliado 4x (vizinho mais próximo), sobre escuro e claro. */
export function previa(mapa, caminho) {
  const tamanhos = [16, 24, 32, 48, 256]
  const fundos = [
    [0x1e, 0x1e, 0x1e],
    [0x2b, 0x2b, 0x2b],
    [0xf3, 0xf3, 0xf3],
    [0xff, 0xff, 0xff]
  ]
  const pad = 16
  const colunas = tamanhos.map((t) => (t <= 48 ? t * 4 : t))
  const largura = pad + colunas.reduce((s, c) => s + c + pad, 0) + 0
  const faixaAltura = 256 + pad * 2 + 48 + pad
  const altura = faixaAltura * 2
  const pixels = Buffer.alloc(largura * altura * 4)
  const pintar = (x, y, [r, g, b]) => {
    const i = (y * largura + x) * 4
    pixels[i] = r
    pixels[i + 1] = g
    pixels[i + 2] = b
    pixels[i + 3] = 255
  }
  const compor = (img, ox, oy, zoom, fundo) => {
    for (let y = 0; y < img.altura * zoom; y++) {
      for (let x = 0; x < img.largura * zoom; x++) {
        const i = ((Math.floor(y / zoom) * img.largura) + Math.floor(x / zoom)) * 4
        const a = img.pixels[i + 3] / 255
        const c = [0, 1, 2].map((k) => Math.round(img.pixels[i + k] * a + fundo[k] * (1 - a)))
        pintar(ox + x, oy + y, c)
      }
    }
  }
  // quatro faixas lado a lado em duas linhas: escuro (#1e1e1e e #2b2b2b) em cima, claro embaixo
  for (let linha = 0; linha < 2; linha++) {
    const fundo = fundos[linha === 0 ? 0 : 2]
    for (let y = linha * faixaAltura; y < (linha + 1) * faixaAltura; y++) for (let x = 0; x < largura; x++) pintar(x, y, fundo)
    let x = pad
    tamanhos.forEach((t, k) => {
      const zoom = t <= 48 ? 4 : 1
      const oy = linha * faixaAltura + pad
      compor(mapa.get(t), x, oy, zoom, fundo)
      // o tamanho real (1x) logo abaixo, como aparece na barra de tarefas
      if (t <= 48) compor(mapa.get(t), x, oy + 256 + pad, 1, fundo)
      x += colunas[k] + pad
    })
  }
  escreverPng(caminho, { largura, altura, pixels })
}

async function principal() {
  const args = process.argv.slice(2)
  const contorno = args.includes('--contorno')
  const i = args.indexOf('--previa')
  const fonte = centralizar(lerPng(FONTE))
  const mapa = gerarMedidas(fonte, { contorno })
  if (i >= 0) {
    const alvo = args[i + 1]
    if (!alvo) throw new Error('--previa precisa do caminho do arquivo')
    mkdirSync(dirname(alvo), { recursive: true })
    previa(mapa, alvo)
    console.log(`gerar-icones: prévia em ${alvo}`)
    return
  }
  mkdirSync(BUILD, { recursive: true })
  escreverPng(join(BUILD, 'icon.png'), mapa.get(512))
  escreverPng(join(BUILD, 'tray-centrada.png'), fonte) // a bandeja usa esta; tray.png segue como fonte intocada
  writeFileSync(join(BUILD, 'icon.ico'), await montarIco(MEDIDAS_ICO.map((l) => mapa.get(l))))
  writeFileSync(join(BUILD, 'icon.icns'), await montarIcns(mapa))
  console.log(`gerar-icones: build/icon.png, icon.ico (${MEDIDAS_ICO.join('/')}) e icon.icns escritos${contorno ? ' (com contorno nas pequenas)' : ''}`)
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) await principal()
