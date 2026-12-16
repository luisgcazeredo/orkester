import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { LIMITES_DO_RETRATO, type ArquivoDoRetrato, type LimitesDoRetrato, type Retrato } from '../shared/retratoDaPasta.ts'

// 1.9.17 (frente A): o coletor do retrato da pasta (o que `compararRetratos` compara). Assíncrono (o processo principal também
// move os terminais), sem shell e sem caminho fixo. Lê SÓ arquivos de texto, em largura (os rasos primeiro), pulando `.git` e
// `node_modules`, links simbólicos e o que passa dos tetos. É incremental: quem passa o retrato ANTERIOR só relê o arquivo cujo
// `mtime` ou tamanho mudou, então tirar um retrato por comando custa uns poucos `stat`, não uma leitura da pasta toda.

const PULAR = new Set(['.git', 'node_modules'])
/** Quantas entradas de pasta se examinam no máximo (pasta enorme, como o home: para cedo, nunca varre o disco). */
const MAX_ENTRADAS_EXAMINADAS = 20_000
/** Só os primeiros bytes dizem se é binário (um NUL). */
const BYTES_PARA_SABER = 8192

export interface ResultadoDaVarredura {
  retrato: Retrato
  /** Passou do teto de arquivos (ou de entradas examinadas): o que ficou de fora não entra em nenhum diff. */
  truncado: boolean
}

async function lerTexto(arquivo: string, tamanho: number): Promise<string | undefined> {
  const fd = await open(arquivo, 'r')
  try {
    const buf = Buffer.alloc(tamanho)
    const { bytesRead } = await fd.read(buf, 0, tamanho, 0)
    const lido = buf.subarray(0, bytesRead)
    if (lido.subarray(0, BYTES_PARA_SABER).includes(0)) return undefined // binário
    return lido.toString('utf8')
  } finally {
    await fd.close()
  }
}

/**
 * Varre `pasta` e devolve o retrato. `anterior`: o retrato de antes (reaproveita o texto de quem não mudou). `parar`: devolve
 * `true` quando não vale mais esperar (o chamador tem um prazo); o que já foi visto volta, marcado `truncado`.
 */
export async function varrerPasta(pasta: string, anterior?: Retrato | null, limites: LimitesDoRetrato = LIMITES_DO_RETRATO, parar?: () => boolean): Promise<ResultadoDaVarredura> {
  const retrato: Retrato = new Map()
  let truncado = false
  let examinadas = 0
  let bytes = 0
  const fila: string[] = [pasta]
  for (let i = 0; i < fila.length && !truncado; i++) {
    let nomes: import('node:fs').Dirent[]
    try {
      nomes = await readdir(fila[i], { withFileTypes: true })
    } catch {
      continue // pasta que sumiu ou sem permissão: segue
    }
    nomes.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const e of nomes) {
      if (parar?.() || ++examinadas > MAX_ENTRADAS_EXAMINADAS) {
        truncado = true
        break
      }
      if (e.isSymbolicLink()) continue
      const caminho = join(fila[i], e.name)
      if (e.isDirectory()) {
        if (!PULAR.has(e.name)) fila.push(caminho)
        continue
      }
      if (!e.isFile()) continue
      if (retrato.size >= limites.arquivos) {
        truncado = true
        break
      }
      try {
        const st = await stat(caminho)
        const velho = anterior?.get(caminho)
        let texto: string | undefined
        if (velho && velho.mtimeMs === st.mtimeMs && velho.tamanho === st.size) texto = velho.texto
        else if (st.size <= limites.bytesPorArquivo) {
          try {
            texto = await lerTexto(caminho, st.size)
          } catch {
            texto = undefined // travado (EBUSY/EPERM) ou sumiu na leitura: o arquivo FICA no retrato, sem texto (não vira "Write" depois)
          }
        }
        if (texto !== undefined) {
          const tam = Buffer.byteLength(texto, 'utf8') // o teto é em bytes, não em caracteres
          if (bytes + tam > limites.bytesNoTotal) texto = undefined // sem orçamento: o arquivo fica, o texto não
          else bytes += tam
        }
        const entrada: ArquivoDoRetrato = { mtimeMs: st.mtimeMs, tamanho: st.size, ...(texto !== undefined ? { texto } : {}) }
        retrato.set(caminho, entrada)
      } catch {
        // arquivo que sumiu entre o `readdir` e o `stat`: fica de fora
      }
    }
  }
  return { retrato, truncado }
}
