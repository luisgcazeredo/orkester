// Parte pura dos "Recentes" e do "soltar" do Leitor (sem DOM nem React): roda no Node na prova.
//
// Quem GUARDA os recentes (15, o mais novo primeiro) e concede a leitura é o principal (`leitor.recentes`); aqui só se
// organiza o que ele devolve para a tela: nome e pasta em tom suave, arquivo sumido, busca, e a triagem do que foi solto.
// Nada daqui confere segurança: um caminho daqui é só texto, e o principal confere o caminho real ao ler.

// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { normalizar } from './arvore.ts'

export const TETO_DE_RECENTES = 15

const chave = (c: string): string => c.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
const ultimo = (c: string): string => c.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? c

export interface Recente {
  caminho: string
  /** Nome do arquivo (`notas.md`). */
  nome: string
  /** Nome da pasta onde ele está (`Área de Trabalho`), para mostrar em tom suave ao lado. Vazio se não houver. */
  pasta: string
  /** O arquivo não está mais no disco: aparece riscado, com "não existe mais" e o ×. */
  sumiu: boolean
}

export function nomeDoArquivo(caminho: string): string {
  return ultimo(caminho)
}

/** O caminho da pasta que contém o arquivo (sem a barra do fim). Sem pasta (só o nome): vazio. */
export function pastaDoArquivo(caminho: string): string {
  const i = Math.max(caminho.lastIndexOf('\\'), caminho.lastIndexOf('/'))
  if (i < 0) return ''
  // `C:\a.md` → `C:\` (a raiz do disco mantém a barra, senão virava `C:`)
  return i > 0 && /^[a-z]:$/i.test(caminho.slice(0, i)) ? caminho.slice(0, i + 1) : caminho.slice(0, i)
}

/** Só o nome da pasta onde o arquivo está. */
export function nomeDaPastaDoArquivo(caminho: string): string {
  const pasta = pastaDoArquivo(caminho)
  return pasta ? ultimo(pasta) : ''
}

/**
 * A lista que o principal guarda (o mais recente primeiro) vira linhas da tela. Repetido some (fica o primeiro), vazio
 * some, e o teto vale também aqui (a tela não mostra mais que 15 mesmo que o arquivo de preferências venha maior).
 * `sumidos` são os caminhos que se sabe que não existem mais.
 */
export function montarRecentes(caminhos: readonly string[], sumidos: ReadonlySet<string> | readonly string[] = []): Recente[] {
  const fora = new Set([...sumidos].map(chave))
  const vistos = new Set<string>()
  const saida: Recente[] = []
  for (const caminho of caminhos) {
    const k = chave(caminho)
    if (!k || vistos.has(k)) continue
    vistos.add(k)
    saida.push({ caminho, nome: nomeDoArquivo(caminho), pasta: nomeDaPastaDoArquivo(caminho), sumiu: fora.has(k) })
    if (saida.length >= TETO_DE_RECENTES) break
  }
  return saida
}

/**
 * A busca da lateral também vale nos Recentes: cada palavra digitada (sem acento nem caixa) precisa estar no nome ou
 * na pasta. Quem casa no nome vem antes; dentro de cada grupo, a ordem de "mais recente primeiro" se mantém. Termo
 * vazio: devolve tudo como veio.
 */
export function filtrarRecentes(recentes: readonly Recente[], termo: string): Recente[] {
  const palavras = normalizar(termo).split(/\s+/).filter(Boolean)
  if (!palavras.length) return [...recentes]
  const noNome: Recente[] = []
  const soNaPasta: Recente[] = []
  for (const r of recentes) {
    const nome = normalizar(r.nome)
    if (palavras.every((p) => nome.includes(p))) noNome.push(r)
    else if (palavras.every((p) => normalizar(`${r.nome} ${r.pasta}`).includes(p))) soNaPasta.push(r)
  }
  return [...noNome, ...soNaPasta]
}

// ---------------------------------------------------------------- arrastar e soltar

export type TipoSolto = 'md' | 'pasta' | 'outro'

export const AVISO_SO_MD = 'O Leitor abre só arquivos .md.'

/** `.md` e `.markdown` (o mesmo filtro do seletor). */
export function ehMarkdown(nome: string): boolean {
  return /\.(md|markdown)$/i.test(nome)
}

/** Um item solto na página: pasta entra em "Suas pastas", `.md` abre, o resto é recusado com aviso. */
export function classificarSolto(item: { nome: string; ehPasta: boolean }): TipoSolto {
  if (item.ehPasta) return 'pasta'
  return ehMarkdown(item.nome) ? 'md' : 'outro'
}

export interface Soltos<T> {
  arquivos: T[]
  pastas: T[]
  /** Quantos itens não eram `.md` nem pasta. */
  outros: number
}

export function separarSoltos<T extends { nome: string; ehPasta: boolean }>(itens: readonly T[]): Soltos<T> {
  const s: Soltos<T> = { arquivos: [], pastas: [], outros: 0 }
  for (const item of itens) {
    const tipo = classificarSolto(item)
    if (tipo === 'md') s.arquivos.push(item)
    else if (tipo === 'pasta') s.pastas.push(item)
    else s.outros++
  }
  return s
}

/** O aviso do que sobrou do que foi solto, ou null se tudo era aproveitável. */
export function avisoDosSoltos(s: Soltos<unknown>): string | null {
  if (!s.outros) return null
  if (!s.arquivos.length && !s.pastas.length) return AVISO_SO_MD
  return `${AVISO_SO_MD} Deixei de fora ${s.outros === 1 ? '1 item' : `${s.outros} itens`}.`
}
