import { execFile } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { sistema } from './so/index.ts'

// O "OK único" do Claude (1.9.11, decisão 1 do Luís): o Claude herda a confiança da pasta de cima (medido no E0), então
// basta marcar UMA pasta, a RAIZ do repositório do espaço (1.9.11, §11: é por ela que o Claude pergunta), em `projects["<pasta>"].hasTrustDialogAccepted` do `~/.claude.json`.
// Esse arquivo é do usuário e vários Claudes o regravam: aqui só se mexe numa chave, lendo e trocando por inteiro, e se
// ele mudou no meio do caminho NADA é gravado (tenta de novo do zero, no máximo `TENTATIVAS` vezes). Só roda quando o
// usuário clica. Nunca devolve nem registra o conteúdo do arquivo. As provas usam um arquivo falso, nunca o de verdade.

const TENTATIVAS = 3

export type ResultadoDaConfianca = { ok: true; jaConfiavel: boolean } | { ok: false; motivo: string }

/** A chave que o Claude usa: a pasta com barras `/`, sem barra no fim (como as que ele mesmo grava). */
export function chaveDaPasta(pasta: string): string {
  const t = pasta.trim().split(String.fromCharCode(92)).join('/')
  return t.length > 1 ? t.replace(/\/+$/, '') : t
}

// maiúscula e minúscula só valem como iguais onde o sistema as trata assim (decide a camada `so`: Windows sim; Linux e Mac não, a chave do Claude é exata)
const mesma = (a: string, b: string): boolean => {
  const x = chaveDaPasta(a)
  const y = chaveDaPasta(b)
  return sistema.nomesIguais(x, y)
}

const eLinkSimbolico = (arquivo: string): boolean => {
  try {
    return lstatSync(arquivo).isSymbolicLink()
  } catch {
    return false
  }
}

type Projetos = Record<string, { hasTrustDialogAccepted?: unknown } & Record<string, unknown>>

function lerProjetos(texto: string): { raiz: Record<string, unknown>; projetos: Projetos } | null {
  try {
    const raiz = JSON.parse(texto) as unknown
    if (!raiz || typeof raiz !== 'object' || Array.isArray(raiz)) return null
    const r = raiz as Record<string, unknown>
    const p = r.projects
    if (p !== undefined && (!p || typeof p !== 'object' || Array.isArray(p))) return null
    return { raiz: r, projetos: (p ?? {}) as Projetos }
  } catch {
    return null
  }
}

/** A pasta, ou alguma pasta acima dela, já está marcada como confiável? (É assim que o Claude confere.) */
export function pastaConfiavel(arquivo: string, pasta: string): boolean {
  let texto: string
  try {
    texto = readFileSync(arquivo, 'utf8')
  } catch {
    return false
  }
  const lido = lerProjetos(texto)
  if (!lido) return false
  const confiaveis = Object.keys(lido.projetos).filter((k) => lido.projetos[k]?.hasTrustDialogAccepted === true)
  let atual = chaveDaPasta(pasta)
  for (;;) {
    if (confiaveis.some((k) => mesma(k, atual))) return true
    const acima = atual.replace(/\/[^/]*$/, '')
    if (!acima || acima === atual || /^[A-Za-z]:$/.test(acima)) return confiaveis.some((k) => mesma(k, acima || '/'))
    atual = acima
  }
}

/**
 * Marca `pasta` como confiável no arquivo do Claude. Já confiável (ela ou uma de cima): não grava nada.
 * Troca atômica: escreve ao lado e renomeia por cima, e só se o arquivo continua como foi lido.
 */
export function confiarNaPasta(arquivo: string, pasta: string, gancho?: { depoisDeEscrever?: (tentativa: number) => void }): ResultadoDaConfianca {
  if (!pasta.trim()) return { ok: false, motivo: 'sem pasta para confiar' }
  if (!existsSync(arquivo)) return { ok: false, motivo: 'não achei o arquivo de configuração do Claude; abra o Claude uma vez e tente de novo' }
  // o `rename` trocaria o link por um arquivo comum e o link (dotfiles) quebraria: nesse caso nada é gravado
  if (eLinkSimbolico(arquivo)) return { ok: false, motivo: 'o arquivo de configuração do Claude é um link simbólico; não vou trocá-lo. Marque a pasta como confiável abrindo o Claude nela uma vez' }
  const chave = chaveDaPasta(pasta)
  for (let tentativa = 0; tentativa < TENTATIVAS; tentativa++) {
    let texto: string
    let antes: { size: number; mtimeMs: number }
    try {
      antes = statSync(arquivo)
      texto = readFileSync(arquivo, 'utf8')
    } catch {
      return { ok: false, motivo: 'não consegui ler o arquivo de configuração do Claude' }
    }
    const lido = lerProjetos(texto)
    if (!lido) return { ok: false, motivo: 'o arquivo de configuração do Claude não está num formato que eu entenda; nada foi mudado' }
    if (pastaConfiavel(arquivo, pasta)) return { ok: true, jaConfiavel: true }

    const existente = Object.keys(lido.projetos).find((k) => mesma(k, chave))
    const alvo = existente ?? chave
    const projetos: Projetos = { ...lido.projetos, [alvo]: { ...(lido.projetos[alvo] ?? {}), hasTrustDialogAccepted: true } }
    const crlf = texto.includes('\r\n')
    let novo = JSON.stringify({ ...lido.raiz, projects: projetos }, null, 2)
    if (crlf) novo = novo.replace(/\n/g, '\r\n')
    const provisorio = join(dirname(arquivo), `.ork-confianca-${process.pid}-${Date.now()}.tmp`)
    try {
      writeFileSync(provisorio, novo, { encoding: 'utf8', mode: 0o600 })
      gancho?.depoisDeEscrever?.(tentativa) // só as provas: simula outro Claude gravando no meio
      // só troca se o arquivo continua como foi lido (tamanho, hora e texto); senão, nada é gravado e volta a ler
      if (eLinkSimbolico(arquivo)) {
        rmSync(provisorio, { force: true })
        return { ok: false, motivo: 'o arquivo de configuração do Claude virou um link simbólico; nada foi mudado' }
      }
      const agora = statSync(arquivo)
      if (agora.size !== antes.size || agora.mtimeMs !== antes.mtimeMs || readFileSync(arquivo, 'utf8') !== texto) {
        rmSync(provisorio, { force: true })
        continue
      }
      renameSync(provisorio, arquivo)
      return { ok: true, jaConfiavel: false }
    } catch {
      rmSync(provisorio, { force: true })
      return { ok: false, motivo: 'não consegui gravar o arquivo de configuração do Claude; nada foi mudado' }
    }
  }
  return { ok: false, motivo: 'o arquivo de configuração do Claude mudou enquanto eu o lia (outro Claude está gravando); nada foi mudado, tente de novo' }
}

/** Letra do disco em maiúscula e barras `/`, como o Claude grava a chave (a conferência já ignora caixa no Windows). */
export function raizNormalizada(caminho: string): string {
  return chaveDaPasta(caminho).replace(/^([a-z]):/, (_t, l: string) => `${l.toUpperCase()}:`)
}

/**
 * A raiz do repositório git que contém `pasta` (é por ela que o Claude pergunta, mesmo num andar/worktree), ou `null`
 * se a pasta não está num repositório. `execFile`, sem shell.
 */
export function raizDoRepositorio(pasta: string): Promise<string | null> {
  return new Promise((resolver) => {
    if (!pasta.trim()) return resolver(null)
    execFile('git', ['rev-parse', '--show-toplevel'], { cwd: pasta, windowsHide: true, encoding: 'utf8', timeout: 15_000 }, (falha, saida) => {
      const linha = falha ? '' : saida.trim().split(/\r?\n/)[0]?.trim() ?? ''
      resolver(linha ? raizNormalizada(linha) : null)
    })
  })
}

/**
 * O arquivo .claude.json do usuário (a confiança das pastas fica nele). Um só lugar para quem lê e para quem grava.
 * No autoteste, ORK_CLAUDE_JSON_FALSO aponta para um arquivo de mentira: a confiança roda de verdade sem tocar no do usuário.
 */
export const arquivoDoClaude = (): string => (process.argv.includes('--autoteste') && process.env.ORK_CLAUDE_JSON_FALSO) || join(homedir(), '.claude.json')
