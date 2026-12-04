import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Andar, ResultadoGit } from '../shared/modelo'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { acharNoPath } from '../shared/acharPrograma.ts'

// O git dos andares, sem Electron (as provas rodam direto no Node). `andares.ts` registra os canais e chama isto.

export interface Saida {
  codigo: number
  saida: string
  erro: string
}

export function git(pasta: string, args: string[]): Promise<Saida> {
  return new Promise((resolver) => {
    // GIT_OPTIONAL_LOCKS=0: `git status` não pega o index.lock só para atualizar o índice (a leitura a cada 5 s não
    // pode fazer o `git add`/`commit` de um agente falhar); mesmo cuidado do gitSeguro.ts
    execFile('git', args, { cwd: pasta, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }, (falha, saida, erro) => {
      const codigo = falha ? (typeof falha.code === 'number' ? falha.code : 1) : 0
      resolver({ codigo, saida: saida.trim(), erro: erro.trim() })
    })
  })
}

export async function ramoAtual(pasta: string): Promise<string> {
  return (await git(pasta, ['rev-parse', '--abbrev-ref', 'HEAD'])).saida
}

/** Nome de ramo a partir do nome do andar: "Arrumar login!" → "andar/arrumar-login". */
export function ramoDoNome(nome: string): string {
  const base = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return `andar/${base || 'novo'}`
}

/**
 * Cria o worktree de um andar num ramo novo e livre (andar/nome, andar/nome-2…), em `<pastaDados>/andares/<espaço>/`.
 * Só leva o que está no git: arquivos ignorados (como `.env`) não vêm para o andar. Quem chama já conferiu que a
 * `pastaEspaco` é um repositório. Falha do git: lança, e nada fica pela metade.
 */
export async function criarAndarGit(args: { espacoId: string; pastaEspaco: string; pastaDados: string; nome: string; andarId: string }): Promise<NonNullable<Andar['git']>> {
  const { espacoId, pastaEspaco, pastaDados, nome, andarId } = args
  let ramo = ramoDoNome(nome)
  for (let n = 2; (await git(pastaEspaco, ['rev-parse', '--verify', '--quiet', `refs/heads/${ramo}`])).codigo === 0; n++) {
    ramo = `${ramoDoNome(nome)}-${n}`
  }
  const pasta = join(pastaDados, 'andares', espacoId, ramo.replace('andar/', '') + '-' + andarId.slice(0, 6))
  mkdirSync(join(pastaDados, 'andares', espacoId), { recursive: true })
  const ramoBase = await ramoAtual(pastaEspaco)
  const r = await git(pastaEspaco, ['worktree', 'add', '-b', ramo, pasta])
  if (r.codigo !== 0) throw new Error(`git worktree falhou: ${r.erro || r.saida}`)
  return { ramo, pasta, ramoBase }
}

/**
 * Tira o worktree e, se pedido, o ramo. `forcar` descarta mudanças fora de commit; sem ele o git recusa se há.
 * `soSeJuntado`: o ramo sai com `-d` (só se já está dentro do principal; ramo recém-criado e sem commit está), e não `-D`.
 * É o desfazer do andar de um cartão que não abriu (B3).
 */
export async function apagarAndarGit(pastaEspaco: string, andar: { ramo: string; pasta: string }, opcoes: { apagarRamo: boolean; forcar: boolean; soSeJuntado?: boolean }): Promise<ResultadoGit> {
  const r = await git(pastaEspaco, ['worktree', 'remove', ...(opcoes.forcar ? ['--force'] : []), andar.pasta])
  if (r.codigo !== 0) return { ok: false, mensagem: `A pasta do andar não saiu (${r.erro}). Feche o que estiver usando "${andar.pasta}" e apague de novo.` }
  if (opcoes.apagarRamo) {
    const b = await git(pastaEspaco, ['branch', opcoes.soSeJuntado ? '-d' : '-D', andar.ramo])
    if (b.codigo !== 0) return { ok: true, mensagem: `Andar apagado; o ramo ficou: ${b.erro}` }
  }
  return { ok: true, mensagem: opcoes.apagarRamo ? 'Andar e ramo apagados.' : `Andar apagado; o ramo "${andar.ramo}" continua no projeto.` }
}

/**
 * O andar não tem trabalho dentro? Sem mudança (nem arquivo novo) e sem commit que só exista no ramo dele. É o que o Auto
 * confere antes de apagar o andar de uma tarefa que deu erro. Só lê; na dúvida (o git falhou), diz que tem trabalho.
 */
export async function andarSemTrabalho(pasta: string): Promise<{ vazio: true } | { vazio: false; motivo: string }> {
  const ramo = (await git(pasta, ['rev-parse', '--abbrev-ref', 'HEAD'])).saida
  if (!ramo || ramo === 'HEAD') return { vazio: false, motivo: 'não consegui ler o ramo do andar' }
  const estado = await git(pasta, ['status', '--porcelain', '--untracked-files=all'])
  if (estado.codigo !== 0) return { vazio: false, motivo: 'não consegui ler o estado do andar' }
  if (estado.saida) return { vazio: false, motivo: 'tem mudanças fora de commit' }
  // commits alcançáveis só por este ramo (nenhum outro ramo os tem): trabalho já commitado
  const proprios = await git(pasta, ['rev-list', '--max-count=1', ramo, '--not', `--exclude=${ramo}`, '--branches', '--remotes'])
  if (proprios.codigo !== 0) return { vazio: false, motivo: 'não consegui conferir os commits do andar' }
  if (proprios.saida) return { vazio: false, motivo: 'tem commits no ramo' }
  return { vazio: true }
}

/**
 * O programa (`claude`, `codex`) está no PATH? Devolve o caminho, ou `null`. É a conferência de "o Claude não está
 * instalado", feita ANTES de criar o andar. Só olha o disco (arquivo, não pasta); não roda o programa.
 */
export function programaNoPath(nome: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const path = env.PATH ?? env.Path ?? ''
  const pathext = process.platform === 'win32' ? (env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD') : undefined
  const ehArquivo = (c: string): boolean => {
    try {
      return existsSync(c) && statSync(c).isFile()
    } catch {
      return false
    }
  }
  return acharNoPath(nome, path, pathext, ehArquivo)
}
