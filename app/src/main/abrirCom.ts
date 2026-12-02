/**
 * "Abrir com" do Windows (1.9.9 T4): quais arquivos da linha de comando o Leitor abre. Puro (sem Electron e sem
 * `node:`), para a prova rodar com `node --test`; o acesso ao disco chega por `ehArquivo`.
 *
 * O `argv` NÃO é de confiança: qualquer programa pode chamar o Orkester com qualquer coisa, e o Chromium ainda
 * acrescenta os flags dele no `second-instance`. Só passa caminho **absoluto** de um arquivo `.md`/`.markdown` que
 * **existe**: nunca flag, pasta, endereço (`orkester://`, `file://`, `https://`), caminho relativo, prefixo de
 * dispositivo (`\\?\`, `\\.\`) ou o próprio executável. O que passa vira concessão de um arquivo só, igual ao
 * seletor (`concederArquivo` em `leitor.ts`), que ainda confere o caminho real.
 */

/** Teto por chamada: "Abrir com" de muitos arquivos de uma vez abre os primeiros, sem afogar o Leitor. */
export const MAX_ARQUIVOS_DO_ARGV = 10
const MAX_CAMINHO = 1024

/** Caminho absoluto de Windows (`C:\…`) ou de rede (`\\srv\share\…`), ou de Unix (`/…`). */
function absoluto(caminho: string): boolean {
  if (/^[\\/]{2}[?.][\\/]/.test(caminho)) return false // \\?\ e \\.\: dispositivo, nunca
  return /^[a-z]:[\\/]/i.test(caminho) || /^[\\/]{2}[^\\/]+[\\/][^\\/]+[\\/]/.test(caminho) || /^\/[^/]/.test(caminho)
}

/** Os `.md` que o "Abrir com" pode abrir, na ordem em que vieram, sem repetidos. */
export function mdsDoArgv(argv: readonly unknown[], ehArquivo: (caminho: string) => boolean): string[] {
  const vistos = new Set<string>()
  const saida: string[] = []
  for (const item of argv) {
    if (typeof item !== 'string') continue
    const caminho = item.trim()
    if (!caminho || caminho.length > MAX_CAMINHO || caminho.startsWith('-')) continue
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f]/.test(caminho)) continue
    if (/^[a-z][a-z0-9+.-]+:/i.test(caminho)) continue // endereço (duas letras ou mais antes do ":"; "C:" é disco)
    if (!absoluto(caminho) || !/\.(md|markdown)$/i.test(caminho)) continue
    if (/(^|[\\/])\.\.?([\\/]|$)/.test(caminho)) continue // nada de . ou .. no meio
    const chave = caminho.replace(/\//g, '\\').toLowerCase()
    if (vistos.has(chave)) continue
    if (!ehArquivo(caminho)) continue // pasta com nome de .md, arquivo que não existe
    vistos.add(chave)
    saida.push(caminho)
    if (saida.length >= MAX_ARQUIVOS_DO_ARGV) break
  }
  return saida
}
