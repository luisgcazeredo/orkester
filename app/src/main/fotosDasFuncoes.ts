import { BrowserWindow, dialog, ipcMain, nativeImage, type WebContents } from 'electron'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CANAIS_FUNCOES, type ResultadoDaFoto } from '../shared/api'
import type { Funcao } from '../shared/modelo'
import { PASTA_DADOS, gravarJsonAtomico } from './dados'
import { avisarTodas } from './janelas'
import { BYTES_MAXIMOS, ID_DE_FUNCAO_VALIDO, LADO_DA_FOTO, comFoto, fotosOrfas, idDaFoto, lerTamanho, nomeDaFoto, recorteCentral, recusaDaImagem } from './fotosDasFuncoes.puro'

// 1.9.16 (frente C): foto de cada função. Escolher (seletor do sistema) ou tirar, guardada em 128×128 PNG.
// Nunca vai ao Quadro, ao catálogo nem à partitura: só o nome da função viaja.

export const PASTA_DAS_FOTOS = join(PASTA_DADOS, 'funcoes', 'fotos')
const ARQUIVO_DAS_PREFERENCIAS = join(PASTA_DADOS, 'preferencias.json')

function lerPreferencias(): Record<string, unknown> | null {
  try {
    const p = JSON.parse(readFileSync(ARQUIVO_DAS_PREFERENCIAS, 'utf8')) as Record<string, unknown>
    return p && typeof p === 'object' ? p : null
  } catch {
    return null
  }
}

const funcoesGravadas = (p: Record<string, unknown> | null): Funcao[] => (Array.isArray(p?.funcoes) ? (p!.funcoes as Funcao[]) : [])

function arquivosDeFoto(): string[] {
  try {
    return readdirSync(PASTA_DAS_FOTOS).filter((a) => idDaFoto(a) !== null)
  } catch {
    return []
  }
}

/** Apaga as fotos que nenhuma função usa mais. Roda ao abrir o app e a cada escolher/tirar. */
export function limparFotosOrfas(): void {
  const funcoes = funcoesGravadas(lerPreferencias())
  for (const a of fotosOrfas(arquivosDeFoto(), funcoes)) rmSync(join(PASTA_DAS_FOTOS, a), { force: true })
}

/** Grava a foto nova (ou tira, com `undefined`) na config. Se a função não está na config (ainda não salva), nada muda lá. */
function gravarNaConfig(id: string, foto: string | undefined, origem: WebContents | null): void {
  const p = lerPreferencias()
  if (!p) return
  const funcoes = funcoesGravadas(p)
  if (!funcoes.some((f) => f.id === id)) return
  gravarJsonAtomico(ARQUIVO_DAS_PREFERENCIAS, { ...p, funcoes: comFoto(funcoes, id, foto) }, false)
  avisarTodas({ tipo: 'preferencias' }, origem ?? undefined)
}

/** Recorta ao centro e reduz a 128×128. Devolve o PNG, ou o motivo de não dar. */
function prepararFoto(bytes: Buffer): Buffer | string {
  const tam = lerTamanho(bytes)
  const imagem = nativeImage.createFromBuffer(bytes)
  if (!tam || imagem.isEmpty()) return 'não consegui abrir essa imagem'
  const { width, height } = imagem.getSize()
  const r = recorteCentral(width, height)
  return imagem
    .crop({ x: r.x, y: r.y, width: r.largura, height: r.altura })
    .resize({ width: LADO_DA_FOTO, height: LADO_DA_FOTO, quality: 'best' })
    .toPNG()
}

export function registrarFotosDasFuncoes(): void {
  limparFotosOrfas()

  ipcMain.handle(CANAIS_FUNCOES.escolherFoto, async (evento, id: unknown): Promise<ResultadoDaFoto> => {
    if (typeof id !== 'string' || !ID_DE_FUNCAO_VALIDO.test(id)) return { ok: false, motivo: 'função inválida' }
    const janela = BrowserWindow.fromWebContents(evento.sender)
    const opcoes = { properties: ['openFile' as const], filters: [{ name: 'Imagem', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] }
    const escolha = janela ? await dialog.showOpenDialog(janela, opcoes) : await dialog.showOpenDialog(opcoes)
    if (escolha.canceled || !escolha.filePaths[0]) return { ok: false, cancelou: true }
    const caminho = escolha.filePaths[0]
    try {
      // o tamanho em disco é conferido antes de ler: um arquivo de centenas de MB não entra na memória
      const bytesNoDisco = statSync(caminho).size
      if (bytesNoDisco > BYTES_MAXIMOS) return { ok: false, motivo: recusaDaImagem(Buffer.alloc(0), bytesNoDisco)! }
      const original = readFileSync(caminho)
      const recusa = recusaDaImagem(original)
      if (recusa) return { ok: false, motivo: recusa }
      const png = prepararFoto(original)
      if (typeof png === 'string') return { ok: false, motivo: png }
      mkdirSync(PASTA_DAS_FOTOS, { recursive: true })
      const arquivo = nomeDaFoto(id, randomBytes(4).toString('hex'))
      writeFileSync(join(PASTA_DAS_FOTOS, arquivo), png)
      // a foto antiga sai do disco (a nova já está gravada)
      for (const a of arquivosDeFoto()) if (a !== arquivo && idDaFoto(a) === id) rmSync(join(PASTA_DAS_FOTOS, a), { force: true })
      gravarNaConfig(id, arquivo, evento.sender)
      return { ok: true, foto: arquivo }
    } catch (e) {
      return { ok: false, motivo: `não consegui guardar a foto: ${e instanceof Error ? e.message : 'erro'}` }
    }
  })

  ipcMain.handle(CANAIS_FUNCOES.tirarFoto, async (evento, id: unknown): Promise<boolean> => {
    if (typeof id !== 'string' || !ID_DE_FUNCAO_VALIDO.test(id)) return false
    // também limpa a de uma função já apagada da lista (a página chama depois de salvar)
    for (const a of arquivosDeFoto()) if (idDaFoto(a) === id) rmSync(join(PASTA_DAS_FOTOS, a), { force: true })
    gravarNaConfig(id, undefined, evento.sender)
    return true
  })
}

export const fotoExiste = (arquivo: string): boolean => idDaFoto(arquivo) !== null && existsSync(join(PASTA_DAS_FOTOS, arquivo))
