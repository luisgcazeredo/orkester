// `ork git` (1.9.8, O2): o agente lê git pelo app. Motivo: o Codex trava pedindo permissão a cada `git diff`, e a
// regra dele (`codex-regras.ts`) não pode liberar `diff`/`log`/`show` porque `--output` grava arquivo fora do sandbox e
// a regra é por prefixo (não dá para barrar uma opção). Aqui dá: a lista é fechada.
//
// - Só leitura: `status`, `diff`, `log`, `show`, `ls-files`, `rev-parse` e `blame`. O subcomando vem sempre primeiro,
//   então nenhuma opção global do git (`-c`, `-C`, `--git-dir`, `--exec-path`…) chega antes dele.
// - Roda pelo `gitSeguro` (sem hooks, fsmonitor, pager, diff externo, filtros nem rede), na pasta do cartão, com
//   `--no-ext-diff`/`--no-textconv` onde o git aceita: nada da config do repositório executa.
// - Opções que gravam, leem arquivo de fora ou mudam de repositório são recusadas, também abreviadas (`--outp=`),
//   com `=` ou coladas (`-Ox`). Caminho fora da pasta do cartão (`..`, absoluto, `:/`) é recusado.
// - (1.9.9 R1) `--ignore-submodules=none|untracked` (e abreviações, com `=` ou espaço) é recusado: o `gitSeguro` passa
//   `--ignore-submodules=all` no diff e no status, e o git não entra no submódulo nem roda a config dele.
// - A saída volta com no máximo 200 KB, com aviso de corte.
//
// Sem `electron` de propósito: a prova roda em Node puro.
import { isAbsolute, relative, resolve } from 'node:path'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { gitSeguro } from './gitSeguro.ts'
import type { OpcoesGit, SaidaGit } from './gitSeguro'

export const SUBCOMANDOS_GIT = ['status', 'diff', 'log', 'show', 'ls-files', 'rev-parse', 'blame'] as const
type SubcomandoGit = (typeof SUBCOMANDOS_GIT)[number]

export const LIMITE_DA_SAIDA_GIT = 200 * 1024
const MAX_ARGUMENTOS = 64
const MAX_TAMANHO_DO_ARGUMENTO = 4096
const PRAZO_MS = 20_000

/**
 * Opções longas que gravam arquivo (`output`), leem arquivo de fora (`contents`, `*-file`, `*-from`, `orderfile`),
 * mudam de repositório ou de pasta (`git-dir`, `work-tree`, `no-index`) ou rodam programa (`ext-diff`, `textconv`,
 * `exec`), ou entram em submódulo (`recurse-submodules`). O git aceita abreviação única, então `--outp=` também é
 * recusado. (1.9.9) A comparação é com o nome inteiro ou com a abreviação dele: `--output-indicator-new` passa.
 */
const LONGAS_PROIBIDAS = [
  'output', 'output-directory', 'ext-diff', 'textconv', 'git-dir', 'work-tree', 'exec', 'exec-path', 'no-index', 'contents',
  'ignore-revs-file', 'exclude-from', 'exclude-per-directory', 'orderfile', 'pathspec-from-file', 'upload-pack',
  'receive-pack', 'config-env', 'namespace', 'super-prefix', 'open-files-in-pager', 'paginate', 'recurse-submodules'
]
/** Opções de verdade que são começo de uma proibida (o git não abrevia quando o nome é exato). */
const LONGAS_EXATAS_PERMITIDAS = new Set(['text', 'exclude', 'ignore-rev'])
/** `-c`/`-C` (config e pasta, como opção global; no log/diff, diff combinado e cópias) e `-O` (lê arquivo de ordem). */
const CURTAS_PROIBIDAS = new Set(['c', 'C', 'O'])
/** Curtas que levam valor colado: depois delas, o resto é valor (`-Sdois`, `-n5`). */
const CURTAS_COM_VALOR = new Set(['S', 'G', 'L', 'n', 'U', 'M', 'B', 'l', 'I', 'X'])

/** Antes dos argumentos do agente: nada de diff externo nem textconv (a config os poria para rodar). */
const SEGURANCA: Partial<Record<SubcomandoGit, string[]>> = {
  diff: ['--no-ext-diff', '--no-textconv'],
  log: ['--no-ext-diff', '--no-textconv'],
  show: ['--no-ext-diff', '--no-textconv'],
  blame: ['--no-textconv']
}

const USO = `ork git <${SUBCOMANDOS_GIT.join('|')}> [argumentos do git]`

function dentroDe(pasta: string, caminho: string): boolean {
  const r = relative(resolve(pasta), resolve(pasta, caminho))
  return r === '' || (!r.startsWith('..') && !isAbsolute(r))
}

const pareceAbsoluto = (t: string): boolean => /^([a-zA-Z]:)?[\\/]/.test(t) || isAbsolute(t)
const temVolta = (t: string): boolean => t.split(/[\\/]/).includes('..')

/** O caminho do argumento sai da pasta do cartão? Revisão com `..` (`a..b`) não é caminho e passa. */
function saiDaPasta(pasta: string, arg: string): boolean {
  if (arg.startsWith(':')) return true // pathspec mágica (`:/`, `:(top)`) e `:/mensagem`: a raiz do repositório
  if (pareceAbsoluto(arg)) return !dentroDe(pasta, arg)
  // `rev:caminho`: só `./` e `../` são relativos à pasta; o resto é da raiz do repositório (lido do próprio git)
  const doDoisPontos = /^[^:]+:(.*)$/.exec(arg)
  const caminho = doDoisPontos ? doDoisPontos[1] : arg
  if (doDoisPontos && pareceAbsoluto(caminho)) return true
  return temVolta(caminho) && !dentroDe(pasta, caminho)
}

/** `--ignore-submodules` com `none`/`untracked` manda o git calcular o estado do submódulo (roda git lá dentro, com a config dele). */
const IGNORAR_SUBMODULO_QUE_ENTRA = new Set(['none', 'untracked'])
const ehIgnorarSubmodulo = (nome: string): boolean => nome !== '' && 'ignore-submodules'.startsWith(nome)
const RECUSA_IGNORAR_SUBMODULO = '--ignore-submodules=none|untracked não vale no ork git (entra no submódulo e roda com a config dele); use =all ou =dirty'

function recusaDaLonga(arg: string, seguinte?: string): string | null {
  const [nomeBruto, ...doValor] = arg.slice(2).split('=')
  const nome = nomeBruto.toLowerCase()
  if (!nome) return null
  // (1.9.9 R1) com `=` (`--ignore-submodules=none`, `--ignore-sub=untracked`) ou com espaço (`--ignore-submodules none`)
  if (ehIgnorarSubmodulo(nome)) {
    const valor = (doValor.length ? doValor.join('=') : (seguinte ?? '')).toLowerCase()
    if (IGNORAR_SUBMODULO_QUE_ENTRA.has(valor)) return RECUSA_IGNORAR_SUBMODULO
  }
  if (LONGAS_EXATAS_PERMITIDAS.has(nome)) return null
  // (1.9.9) `--submodule` (= `log`), `=log` e `=diff` rodam o git dentro do submódulo, com a config dele; só `=short` passa
  if ('submodule'.startsWith(nome) && arg.slice(2).split('=')[1]?.toLowerCase() !== 'short') {
    return `--${nome} não vale no ork git (entra no submódulo e roda com a config dele); use --submodule=short`
  }
  const proibida = LONGAS_PROIBIDAS.find((p) => p.startsWith(nome))
  return proibida ? `--${nome} não vale no ork git (grava arquivo, lê arquivo de fora, muda de repositório, entra em submódulo ou roda programa)` : null
}

function recusaDaCurta(sub: SubcomandoGit, arg: string): string | null {
  for (const letra of arg.slice(1)) {
    if (CURTAS_PROIBIDAS.has(letra)) return `-${letra} não vale no ork git (use a forma longa da opção, se houver: --cached, --combined…)`
    if (sub === 'blame' && letra === 'S') return '-S não vale no ork git blame (lê um arquivo de revisões)'
    if (CURTAS_COM_VALOR.has(letra)) return null
  }
  return null
}

/** Confere o pedido sem rodar nada: `{ args }` prontos para o `gitSeguro`, ou `{ erro }` com a mensagem ao agente. */
export function conferirPedidoGit(pasta: string, pedido: readonly string[]): { args: string[] } | { erro: string } {
  if (!pedido.length || !pedido[0]) return { erro: `diga o que ler: ${USO}` }
  const sub = pedido[0].toLowerCase() as SubcomandoGit
  if (!SUBCOMANDOS_GIT.includes(sub)) return { erro: `ork git só lê: ${SUBCOMANDOS_GIT.join(', ')}. "${pedido[0].slice(0, 40)}" não vale (escrita é com o usuário ou o Publicador)` }
  const resto = pedido.slice(1)
  if (resto.length > MAX_ARGUMENTOS) return { erro: `no máximo ${MAX_ARGUMENTOS} argumentos` }
  let soCaminhos = false
  for (const [i, arg] of resto.entries()) {
    if (typeof arg !== 'string' || arg.length > MAX_TAMANHO_DO_ARGUMENTO || /[\0\r\n]/.test(arg)) return { erro: 'argumento inválido (uma linha, até 4 KB)' }
    if (!soCaminhos && arg === '--') {
      soCaminhos = true
      continue
    }
    if (!soCaminhos && arg.startsWith('--')) {
      const recusa = recusaDaLonga(arg, resto[i + 1])
      if (recusa) return { erro: recusa }
      continue
    }
    if (!soCaminhos && arg.startsWith('-') && arg.length > 1) {
      const recusa = recusaDaCurta(sub, arg)
      if (recusa) return { erro: recusa }
      continue
    }
    if (saiDaPasta(pasta, arg)) return { erro: `${arg.slice(0, 120)} está fora da pasta do cartão (${pasta}): o ork git só lê dentro dela` }
  }
  return { args: [sub, ...(SEGURANCA[sub] ?? []), ...resto] }
}

/** Corta em 200 KB (em bytes, sem partir uma letra) e diz que cortou. */
function cortar(texto: string): string {
  const bytes = Buffer.from(texto, 'utf8')
  if (bytes.length <= LIMITE_DA_SAIDA_GIT) return texto
  const parte = bytes.subarray(0, LIMITE_DA_SAIDA_GIT).toString('utf8').replace(/�+$/, '')
  return `${parte}\n[ork git: saída cortada em 200 KB de ${Math.ceil(bytes.length / 1024)} KB ou mais; peça menos (--stat, -n, um caminho)]`
}

type Git = (pasta: string, args: string[], opcoes?: OpcoesGit) => Promise<SaidaGit>

/**
 * `ork git …` na pasta do cartão. Recusa lança `Error` (o `ork` sai com 1). Erro do git (não é repositório, revisão
 * que não existe) também lança, com a mensagem dele; código ≠ 0 sem mensagem (`--exit-code`) volta como saída.
 */
export async function rodarGitDoAgente(pasta: string, pedido: readonly string[], git: Git = gitSeguro): Promise<string> {
  const conferido = conferirPedidoGit(pasta, pedido)
  if ('erro' in conferido) throw new Error(conferido.erro)
  // folga acima do limite: o que passar disso é cortado (o git morto pelo teto ainda devolve o que já tinha)
  const r = await git(pasta, conferido.args, { timeout: PRAZO_MS, maxBuffer: LIMITE_DA_SAIDA_GIT * 8 })
  if (r.codigo !== 0 && r.erro && Buffer.byteLength(r.saida) < LIMITE_DA_SAIDA_GIT) throw new Error(`git: ${r.erro.slice(0, 2000)}`)
  const saida = cortar(r.saida)
  if (r.codigo !== 0 && Buffer.byteLength(r.saida) < LIMITE_DA_SAIDA_GIT) return `${saida}\n(git saiu com código ${r.codigo})`
  return saida || '(git não mostrou nada)'
}
