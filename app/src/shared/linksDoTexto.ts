// Links dentro do texto do kanban (1.9.12, M4): descrição e comentários. Puro (sem DOM, sem Electron). Só ACHA os
// pedaços; quem confere se o caminho vale é o principal (`ApiKanban.abrirCaminho`). Nada vira `href`.

/** Um pedaço do texto: texto solto, um endereço http(s) ou um caminho (arquivo ou pasta). */
export type PedacoDoTexto =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'externo'; texto: string; url: string }
  | { tipo: 'caminho'; texto: string; caminho: string }

/**
 * Parte `texto` em pedaços na ordem, sem perder nem repetir nenhuma letra (juntar os `texto` devolve o original).
 * http(s) vale solto; caminho vale com `/` ou `\` no meio ou com extensão (`tarefa.md` solto NÃO é site; `1.9.11` não é
 * arquivo); com espaço no nome só entre crases. `mailto:`, `file:` e UNC ficam `texto`. Pontuação no fim fica fora.
 */
export type PartirTexto = (texto: string) => PedacoDoTexto[]

const COMPRIMENTO_MAXIMO = 1024
const SO_ESQUEMA = /^[a-z][a-z0-9+.-]+:/i // 2+ letras antes do `:` (`C:\x` é disco, não esquema)
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\u0000-\u001f\u007f]/
const ABRE = /[[(<"'*]/
const FECHA = /[\])>"'*.,;:!?]/
const EXTENSAO = /\.[a-z][a-z0-9]{1,4}$/i // sem separador: precisa de 2 a 5 letras/dígitos começando por letra (`e.g` e `1.9.11` ficam fora)
const EXTENSAO_COM_PASTA = /\.[a-z][a-z0-9]{0,4}$/i
// Sem separador, só estas extensões contam (`Node.js`, `Sr.Silva`, `loja.app` e e-mail ficam texto)
const EXTENSOES_DE_ARQUIVO = new Set([
  'md', 'markdown', 'txt', 'json', 'jsonc', 'ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs', 'log', 'csv', 'tsv', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg',
  'pdf', 'yml', 'yaml', 'toml', 'html', 'css', 'scss', 'sh', 'ps1', 'bat', 'sql', 'xml', 'py', 'rs', 'go', 'java', 'c', 'h', 'cpp', 'zip', 'env', 'lock'
])
// `Node.js`, `Next.js`… são nomes de tecnologia, não arquivo
const NOMES_DE_TECNOLOGIA = new Set(['node', 'next', 'nuxt', 'vue', 'react', 'angular', 'three', 'chart', 'express', 'nest', 'deno', 'bun', 'socket', 'alpine', 'ember', 'backbone', 'd3', 'p5', 'anime', 'moment', 'lodash'])
const COMECA_COMO_COMANDO = /^(git|npm|npx|pnpm|yarn|node|ork|cd|ls|cat|rm|mv|cp|code|python|pip|tsc|echo)\s/i
const TEM_SEPARADOR = /[\\/]/

/** O texto (já sem pontuação em volta) é http(s) com endereço de verdade. */
function ehEnderecoHttp(s: string): boolean {
  if (!/^https?:\/\//i.test(s)) return false
  try {
    return new URL(s).hostname.length > 0
  } catch {
    return false
  }
}

/** Parece um caminho (arquivo ou pasta)? Só pelo texto: quem confere se existe e se vale é o principal. */
function pareceCaminho(s: string, comEspaco: boolean): boolean {
  if (!s || s.length > COMPRIMENTO_MAXIMO || CONTROLE.test(s)) return false
  if (s.startsWith('\\\\') || s.startsWith('//')) return false // UNC
  if (/^file:/i.test(s) || SO_ESQUEMA.test(s)) return false // file:, mailto:, javascript:, qualquer esquema
  if (/\s/.test(s)) {
    // com espaço no nome só entre crases, e comando de terminal (`git diff a/b.ts`) não é caminho
    if (!comEspaco || COMECA_COMO_COMANDO.test(s) || /\s--?[a-z]/i.test(s)) return false
  }
  const marcado = /^(\.{1,2}[\\/]|[\\/]|~[\\/]|[a-z]:[\\/])/i.test(s)
  if (TEM_SEPARADOR.test(s)) {
    const separadores = (s.match(/[\\/]/g) ?? []).length
    // `entrada/saída` e `e/ou` são palavras; pasta de verdade tem 2 separadores, extensão ou começa como caminho
    return marcado || separadores >= 2 || EXTENSAO_COM_PASTA.test(s)
  }
  if (s.includes('@')) return false // e-mail
  const m = EXTENSAO.exec(s)
  if (!m || m.index === 0) return false
  if (!/[\p{L}\p{N}]/u.test(s[m.index - 1])) return false // `não-.md`: o nome precisa terminar em letra ou número
  const extensao = m[0].slice(1).toLowerCase()
  if (!EXTENSOES_DE_ARQUIVO.has(extensao)) return false // `exemplo.com`, `loja.app`, `Sr.Silva`
  return !(extensao === 'js' && NOMES_DE_TECNOLOGIA.has(s.slice(0, m.index).toLowerCase()))
}

/** Corta a pontuação do começo e do fim de um pedaço sem espaço; devolve o miolo e onde ele fica no pedaço. */
function miolo(token: string): { ini: number; fim: number } {
  let ini = 0
  // `[texto](endereço)` colado: o endereço é o que vem depois de `](`
  const abre = token.startsWith('[') ? token.indexOf('](') : -1
  if (abre >= 0) ini = abre + 2
  let fim = token.length
  while (ini < fim && ABRE.test(token[ini])) ini++
  while (fim > ini && FECHA.test(token[fim - 1])) {
    // `)` do fim só sai se não fechar um `(` do próprio endereço (`…/wiki/A_(b)`)
    if (token[fim - 1] === ')') {
      const meio = token.slice(ini, fim)
      if ((meio.match(/\(/g) ?? []).length >= (meio.match(/\)/g) ?? []).length) break
    }
    fim--
  }
  return { ini, fim }
}

export const partirTexto: PartirTexto = (texto) => {
  const pedacos: PedacoDoTexto[] = []
  let cursor = 0
  const soltar = (ate: number): void => {
    if (ate > cursor) pedacos.push({ tipo: 'texto', texto: texto.slice(cursor, ate) })
    cursor = ate
  }
  const ligar = (de: number, ate: number, comEspaco: boolean): void => {
    const trecho = texto.slice(de, ate)
    let pedaco: PedacoDoTexto | null = null
    if (ehEnderecoHttp(trecho)) pedaco = { tipo: 'externo', texto: trecho, url: trecho }
    else if (pareceCaminho(trecho, comEspaco)) pedaco = { tipo: 'caminho', texto: trecho, caminho: trecho }
    if (!pedaco) return
    soltar(de)
    pedacos.push(pedaco)
    cursor = ate
  }
  // `[rótulo com várias palavras](endereço)` ou `[rótulo](<endereço com espaço>)`: só o endereço vira link
  for (const m of texto.matchAll(/`([^`\n]+)`|\[[^\]\n]*\]\(((?:[^()\s]|\([^()\s]*\))+|<[^>\n]+>|(?:[^()\n]|\([^()\n]*\))+)\)|\S+/g)) {
    const inicio = m.index
    if (m[1] !== undefined) {
      // exemplo de link escrito em código (`[c](C:\x)`) fica como foi escrito
      if (m[1] === m[1].trim() && !/^\[[^\]]*\]\(/.test(m[1])) ligar(inicio + 1, inicio + 1 + m[1].length, true)
      continue
    }
    if (m[2] !== undefined) {
      const dentro = m[2].startsWith('<')
      const comeco = inicio + m[0].length - 1 - m[2].length
      if (dentro) ligar(comeco + 1, comeco + m[2].length - 1, true)
      else ligar(comeco, comeco + m[2].length, /\s/.test(m[2]))
      continue
    }
    const { ini, fim } = miolo(m[0])
    if (fim > ini) ligar(inicio + ini, inicio + fim, false)
  }
  soltar(texto.length)
  return pedacos
}
