// 1.9.17 (frente A): "o que o comando mudou na pasta", PURO (sem disco). No Windows o Codex edita arquivo por um comando do
// PowerShell (`Get-Content` → `ForEach-Object` → `Set-Content`) e o evento NÃO diz qual arquivo (E0.1, codex 0.177.4): não
// chega `fileChange`, `patchUpdated` nem `turn/diff`. Por isso o motor tira um retrato da pasta quando o comando começa e
// compara quando ele acaba. Quem lê o disco é `main/retratoDaPasta.ts`; aqui só se compara.

/** O que se sabe de um arquivo da pasta. `texto` ausente = binário, grande demais ou fora do orçamento de memória (não entra no diff). */
export interface ArquivoDoRetrato {
  mtimeMs: number
  tamanho: number
  texto?: string
}
export type Retrato = Map<string, ArquivoDoRetrato>

/** Um arquivo que o comando criou (`antigo` ausente) ou mudou. `antigo` e `conteudo` já vão normalizados (LF, sem BOM). */
export interface MudancaDeArquivo {
  arquivo: string
  antigo?: string
  conteudo: string
}

/** Os tetos do retrato: quantos arquivos, quanto de cada um e quanto texto no total. Acima, o arquivo some do diff (e o retrato avisa). */
export interface LimitesDoRetrato {
  arquivos: number
  bytesPorArquivo: number
  bytesNoTotal: number
}
export const LIMITES_DO_RETRATO: LimitesDoRetrato = { arquivos: 2000, bytesPorArquivo: 512 * 1024, bytesNoTotal: 32 * 1024 * 1024 }
/** No máximo isto de arquivos mudados vira evento por comando (o visor mostra um só; um `git checkout` não vira enxurrada). */
export const MAX_MUDANCAS_POR_COMANDO = 5

/**
 * O `Set-Content -Encoding utf8` do PowerShell 5 põe BOM e troca LF por CRLF: um arquivo que só mudou nisso NÃO mudou para a
 * pessoa. Compara-se e mostra-se o texto normalizado (sem BOM, só LF).
 */
export const normalizarTexto = (s: string): string => s.replace(/^﻿/, '').replace(/\r\n?/g, '\n')

/**
 * Os arquivos que `depois` tem de novo ou diferente de `antes`, em ordem do caminho. Só texto dos dois lados: binário e
 * arquivo sem texto guardado ficam de fora. Arquivo apagado não entra (não há código novo a mostrar). Arquivo que só
 * mudou de BOM ou de fim de linha não entra. Arquivo que já existia mas não tinha texto no retrato `antes` não entra
 * (não dá para saber o que mudou nele). `antesIncompleto` (o retrato de antes parou no teto): arquivo ausente de `antes` só é
 * novo se foi tocado depois de `tiradoEm`; senão ele só ficou de fora do teto e NÃO vira "Write" falso.
 */
export function compararRetratos(antes: Retrato, depois: Retrato, antesIncompleto?: { tiradoEm: number }): MudancaDeArquivo[] {
  const saida: MudancaDeArquivo[] = []
  for (const [arquivo, novo] of [...depois].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    if (novo.texto === undefined) continue
    const velho = antes.get(arquivo)
    if (!velho) {
      if (antesIncompleto && novo.mtimeMs < antesIncompleto.tiradoEm) continue
      saida.push({ arquivo, conteudo: normalizarTexto(novo.texto) })
      continue
    }
    if (velho.mtimeMs === novo.mtimeMs && velho.tamanho === novo.tamanho) continue
    if (velho.texto === undefined) continue
    const a = normalizarTexto(velho.texto)
    const b = normalizarTexto(novo.texto)
    if (a !== b) saida.push({ arquivo, antigo: a, conteudo: b })
  }
  return saida
}

/** Acima disto (linhas do miolo × linhas do miolo) o diff não procura as linhas iguais no meio: troca o miolo todo. */
const MAX_CELULAS_DO_DIFF = 250_000

/**
 * O diff unificado (um trecho só) entre dois textos já normalizados: é o formato do `diff` que o `apply_patch` do Codex dá e que a
 * tela já desenha ("1 arquivo mudado +1 −0"). Tira o começo e o fim iguais, acha as linhas iguais do meio (LCS, com teto) e leva
 * até 3 linhas de contexto de cada lado. Textos iguais → ''.
 */
export function diffUnificado(antigo: string, novo: string, contexto = 3): string {
  const a = antigo.split('\n')
  const b = novo.split('\n')
  if (a[a.length - 1] === '') a.pop()
  if (b[b.length - 1] === '') b.pop()
  let ini = 0
  while (ini < a.length && ini < b.length && a[ini] === b[ini]) ini++
  let fa = a.length
  let fb = b.length
  while (fa > ini && fb > ini && a[fa - 1] === b[fb - 1]) {
    fa--
    fb--
  }
  if (ini === fa && ini === fb) return ''
  const comeco = Math.max(0, ini - contexto)
  const linhas: string[] = a.slice(comeco, ini).map((l) => ` ${l}`)
  const ma = a.slice(ini, fa)
  const mb = b.slice(ini, fb)
  if (ma.length * mb.length > MAX_CELULAS_DO_DIFF) {
    for (const l of ma) linhas.push(`-${l}`)
    for (const l of mb) linhas.push(`+${l}`)
  } else {
    // LCS pelo fim: lcs[i][j] = tamanho da maior subsequência comum de ma[i..] e mb[j..]
    const lcs = Array.from({ length: ma.length + 1 }, () => new Uint32Array(mb.length + 1))
    for (let i = ma.length - 1; i >= 0; i--) for (let j = mb.length - 1; j >= 0; j--) lcs[i][j] = ma[i] === mb[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    let i = 0
    let j = 0
    while (i < ma.length || j < mb.length) {
      if (i < ma.length && j < mb.length && ma[i] === mb[j]) {
        linhas.push(` ${ma[i]}`)
        i++
        j++
      } else if (i < ma.length && (j === mb.length || lcs[i + 1][j] >= lcs[i][j + 1])) linhas.push(`-${ma[i++]}`)
      else linhas.push(`+${mb[j++]}`)
    }
  }
  const depois = a.slice(fa, fa + contexto)
  for (const l of depois) linhas.push(` ${l}`)
  const tira = linhas.filter((l) => l[0] === '-').length
  const poe = linhas.filter((l) => l[0] === '+').length
  const ctx = linhas.length - tira - poe
  return `@@ -${comeco + 1},${ctx + tira} +${comeco + 1},${ctx + poe} @@\n${linhas.join('\n')}\n`
}
