import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, type Dirent } from 'node:fs'
import { rename } from 'node:fs/promises'
import { dirname, join, relative, resolve, isAbsolute } from 'node:path'

// Regras puras da pasta de um andar com git (sem electron: dá para provar com node --test).

export interface Worktree {
  pasta: string
  ramo: string | null
}

/** Os worktrees de `git worktree list --porcelain`. */
export function lerWorktrees(texto: string): Worktree[] {
  return texto
    .split(/\r?\n\r?\n/)
    .map((bloco) => ({
      pasta: /^worktree (.+)$/m.exec(bloco)?.[1] ?? '',
      ramo: /^branch refs\/heads\/(.+)$/m.exec(bloco)?.[1] ?? null
    }))
    .filter((w) => w.pasta)
}

export const mesmoCaminho = (a: string, b: string): boolean => resolve(a).toLowerCase() === resolve(b).toLowerCase()

/** `pasta` fica DENTRO de `raiz` (nunca a própria raiz, nunca fora dela). */
export function dentroDe(raiz: string, pasta: string): boolean {
  const r = relative(resolve(raiz).toLowerCase(), resolve(pasta).toLowerCase())
  return !!r && !r.startsWith('..') && !isAbsolute(r)
}

/**
 * Situação da pasta do andar frente ao git:
 * - 'confere': há um worktree nesta pasta com este ramo;
 * - 'sem-pasta': a pasta já não existe e nenhum worktree usa o ramo;
 * - 'sobra': o que fica quando `git worktree remove` desregistra o worktree e não consegue apagar a pasta (no Windows,
 *   uma pasta que é o cwd de um processo não sai, e fica vazia). Só vale se TUDO isto bate: a pasta existe; nenhum
 *   worktree está nela, acima ou abaixo dela, nem usa o ramo; ela é filha DIRETA da pasta dos andares deste espaço
 *   (as duas regras pelo texto E pelo caminho real: nome curto e junção não passam); não é um repositório próprio
 *   (`.git` pasta); e está vazia ou o `.git` arquivo dela aponta para `<.git comum>/worktrees/…` deste repositório, num
 *   registro que não é de worktree listado. Pode ser apagada para terminar (com arquivos, só confirmando);
 * - 'diferente': qualquer outra coisa (o app não mexe).
 */
export function classificarPasta(entrada: {
  worktrees: Worktree[]
  pasta: string
  ramo: string
  raizDosAndares: string
  /** a pasta `.git` comum do repositório do espaço (`git rev-parse --git-common-dir`, absoluta); sem ela, só a vazia é sobra */
  gitComum?: string | null
  existe?: (c: string) => boolean
  ehRepositorioProprio?: (c: string) => boolean
  arquivos?: (c: string) => string[]
  gitArquivo?: (c: string) => string | null
  /** o caminho real (atalho, junção e nome curto 8.3 resolvidos); sem ele, `realpathSync.native` (ou o texto, se falhar) */
  real?: (c: string) => string
}): 'confere' | 'sem-pasta' | 'sobra' | 'diferente' {
  const existe = entrada.existe ?? existsSync
  const ehRepositorioProprio = entrada.ehRepositorioProprio ?? temPastaGit
  const listar = entrada.arquivos ?? arquivosDaPasta
  const lerGitArquivo = entrada.gitArquivo ?? apontamentoDoGit
  const real = entrada.real ?? caminhoReal
  const { worktrees, pasta, ramo } = entrada
  const daPasta = worktrees.find((w) => mesmoCaminho(w.pasta, pasta))
  if (daPasta) return daPasta.ramo === ramo ? 'confere' : 'diferente'
  if (worktrees.some((w) => w.ramo === ramo)) return 'diferente'
  if (!existe(pasta)) return 'sem-pasta'
  // primeiro só pelo texto (nada de disco fora de andares/<espaço>), depois pelo caminho real
  if (!mesmoCaminho(dirname(resolve(pasta)), entrada.raizDosAndares)) return 'diferente'
  if (worktrees.some((w) => dentroDe(w.pasta, pasta) || dentroDe(pasta, w.pasta))) return 'diferente'
  // B-p1: o andar pode ter gravado o nome curto (ARRUMA~1) ou uma junção da pasta de um andar vivo: pelo texto não
  // casa com nada, e a sobra apagaria o worktree vivo. Pelo caminho real, a pasta tem de seguir filha direta da pasta
  // dos andares e fora (nem igual, nem acima, nem abaixo) de todo worktree listado.
  const pastaReal = real(pasta)
  if (!mesmoCaminho(dirname(pastaReal), real(entrada.raizDosAndares))) return 'diferente'
  if (
    worktrees.some((w) => {
      const r = real(w.pasta)
      return mesmoCaminho(r, pastaReal) || dentroDe(r, pastaReal) || dentroDe(pastaReal, r)
    })
  ) {
    return 'diferente'
  }
  if (ehRepositorioProprio(pasta)) return 'diferente'
  const alvo = lerGitArquivo(pasta)
  if (alvo === null) return listar(pasta).length === 0 ? 'sobra' : 'diferente'
  if (!alvo || !entrada.gitComum || !dentroDe(resolve(entrada.gitComum, 'worktrees'), alvo)) return 'diferente'
  // B-p1: o `.git` aponta para o registro de um worktree listado (vivo): é a cópia dele, não uma sobra
  const deUmVivo = worktrees.some((w) => {
    const dele = lerGitArquivo(w.pasta)
    return !!dele && mesmoCaminho(dele, alvo)
  })
  return deUmVivo ? 'diferente' : 'sobra'
}

/** Caminho real (`realpathSync.native`: junção, atalho e nome curto 8.3 resolvidos); se não dá, o texto resolvido. */
function caminhoReal(caminho: string): string {
  try {
    return realpathSync.native(caminho)
  } catch {
    return resolve(caminho)
  }
}

/**
 * O que há dentro da pasta (caminhos relativos, sem o `.git` arquivo de worktree), até `limite` itens: para de andar
 * ao chegar no limite (a pílula do andar pergunta a cada 5 s, e a pasta pode ser um checkout inteiro).
 */
export function arquivosDaPasta(pasta: string, limite = 200): string[] {
  const achados: string[] = []
  const andar = (relativa: string): void => {
    let itens: Dirent[]
    try {
      itens = readdirSync(resolve(pasta, relativa), { withFileTypes: true })
    } catch {
      return
    }
    for (const item of itens) {
      if (achados.length >= limite) return
      if (!relativa && item.name === '.git') continue
      const caminho = relativa ? join(relativa, item.name) : item.name
      achados.push(caminho)
      if (item.isDirectory()) andar(caminho)
    }
  }
  andar('')
  return achados
}

/** O caminho do `gitdir:` do `.git` ARQUIVO da pasta (o de um worktree), ou null se não há esse arquivo. */
function apontamentoDoGit(pasta: string): string | null {
  try {
    const arquivo = resolve(pasta, '.git')
    if (!lstatSync(arquivo).isFile()) return null
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(arquivo, 'utf8'))
    return m ? resolve(pasta, m[1]) : ''
  } catch {
    return null
  }
}

/** Há um `.git` que é PASTA (um repositório de verdade). O `.git` arquivo de um worktree esquecido não conta. */
function temPastaGit(pasta: string): boolean {
  try {
    return lstatSync(resolve(pasta, '.git')).isDirectory()
  } catch {
    return false
  }
}

/** O nome provisório que `pastaEmUso` usa (a mensagem de "mexa à mão" aponta para ele quando a volta falhou). */
export const provisoriaDe = (pasta: string): string => `${pasta}.ork-em-uso-${process.pid}`

/**
 * A pasta está presa por algum processo? No Windows, uma pasta que é o cwd de um processo (ou que tem arquivo aberto)
 * não pode ser renomeada nem apagada: renomeia e desfaz na hora para saber, antes de mexer no git. Devolve o código do
 * erro (EPERM, EBUSY, EACCES…) ou null se está livre. Em outros sistemas o cwd não prende e quase sempre dá null.
 * Assíncrona: as novas tentativas de desfazer esperam sem travar o processo principal.
 */
export async function pastaEmUso(pasta: string): Promise<string | null> {
  if (!existsSync(pasta)) return null
  const provisorio = provisoriaDe(pasta)
  try {
    await rename(pasta, provisorio)
  } catch (erro) {
    return (erro as NodeJS.ErrnoException).code ?? 'EPERM'
  }
  // desfaz: quem prendesse a pasta neste instante prenderia a provisória; tenta algumas vezes antes de desistir. Se
  // desistir, a pasta some com o worktree ainda listado, e o próximo Juntar/Apagar para antes de mexer (pastaSumiu)
  for (let i = 0; ; i++) {
    try {
      await rename(provisorio, pasta)
      return null
    } catch (erro) {
      if (i >= 20) throw new Error(`a pasta do andar ficou em "${provisorio}" (${(erro as Error).message}); renomeie de volta para "${pasta}"`)
      await new Promise((r) => setTimeout(r, 50))
    }
  }
}
