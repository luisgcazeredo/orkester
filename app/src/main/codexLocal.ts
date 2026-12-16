// O Codex desta máquina para o chat (1.9.16, frente A): qual programa abre o `app-server` e se a pasta é confiável.
// PURO: sem Electron, sem ler disco por conta própria (as dependências vêm de quem chama; a prova passa as dela).
// Regras 8 e 9 do A0: o app-server NÃO confere a confiança da pasta, então o Orkester faz a porta; o binário é achado
// SEM shell e SEM caminho fixo; sempre `app-server` por stdio, nunca `daemon`/`proxy`. O `config.toml` só é LIDO.
import { posix, win32 } from 'node:path'

// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { acharNoPath } from '../shared/acharPrograma.ts'

export type ProgramaDoCodex =
  | { arquivo: string; prefixo: string[]; falso: boolean }
  | { erro: string; bloqueio: 'sem-codex' | 'sem-suporte' }

export interface DepsDoPrograma {
  env: NodeJS.ProcessEnv
  plataforma: NodeJS.Platform
  arquitetura: string
  ehArquivo(caminho: string): boolean
  /** O destino final de um atalho (link simbólico); `null` se não der. Só usado fora do Windows. */
  realpath(caminho: string): string | null
  /** Autoteste: o `ORK_CODEX_FALSO` (caminho do script de mentira) já conferido; `undefined` fora do autoteste. */
  falso?: string
  /** O Node que abre o script de mentira (o executável do Electron com `ELECTRON_RUN_AS_NODE`). */
  node: string
}

/** Pacote do `@openai/codex` por plataforma: nome do pacote e pasta do alvo (medido no Windows x64; o resto é dedução). */
const ALVOS: Record<string, { pacote: string; alvo: string }> = {
  'win32-x64': { pacote: 'codex-win32-x64', alvo: 'x86_64-pc-windows-msvc' },
  'win32-arm64': { pacote: 'codex-win32-arm64', alvo: 'aarch64-pc-windows-msvc' },
  'darwin-x64': { pacote: 'codex-darwin-x64', alvo: 'x86_64-apple-darwin' },
  'darwin-arm64': { pacote: 'codex-darwin-arm64', alvo: 'aarch64-apple-darwin' },
  'linux-x64': { pacote: 'codex-linux-x64', alvo: 'x86_64-unknown-linux-musl' },
  'linux-arm64': { pacote: 'codex-linux-arm64', alvo: 'aarch64-unknown-linux-musl' }
}

/** Caminhos da plataforma ALVO (não da máquina que roda): a prova simula os 4 alvos em qualquer sistema. */
const caminhosDe = (plataforma: string): typeof posix => (plataforma === 'win32' ? win32 : posix)

/** Onde o `codex` nativo mora dentro do pacote (e ao lado dele), na ordem em que se procura. */
export function candidatosDoBinario(pacote: string, plataforma: string, arquitetura: string): string[] {
  const a = ALVOS[`${plataforma}-${arquitetura}`]
  if (!a) return []
  const { join, dirname } = caminhosDe(plataforma)
  const exe = plataforma === 'win32' ? 'codex.exe' : 'codex'
  return [
    join(pacote, 'node_modules', '@openai', a.pacote, 'vendor', a.alvo, 'bin', exe), // medido no E0 (Windows x64)
    join(dirname(pacote), a.pacote, 'vendor', a.alvo, 'bin', exe), // pacote da plataforma ao lado (instalação achatada)
    join(pacote, 'vendor', a.alvo, 'bin', exe)
  ]
}

/** A pasta do pacote `@openai/codex` a partir do que o PATH achou (o atalho do npm), ou `null`. */
function pacoteDoAtalho(achado: string, d: DepsDoPrograma): string | null {
  const { join, dirname } = caminhosDe(d.plataforma)
  const direto = (base: string): string | null => {
    const pacote = join(base, 'node_modules', '@openai', 'codex')
    return d.ehArquivo(join(pacote, 'package.json')) ? pacote : null
  }
  if (d.plataforma === 'win32') return direto(dirname(achado))
  // mac/linux: `codex` é um link para `…/node_modules/@openai/codex/bin/codex.js`
  const real = d.realpath(achado) ?? achado
  const m = real.replace(/\\/g, '/').match(/^(.*\/@openai\/codex)\/bin\/[^/]+$/)
  return m && d.ehArquivo(join(m[1], 'package.json')) ? m[1] : null
}

/**
 * Mac/Linux: o app aberto pelo Finder/menu não herda o PATH do shell (vem só `/usr/bin:/bin…`), então o `codex` do npm ou
 * do Homebrew não aparece. Procura também nas pastas usuais de instalação global (sem usuário fixo: parte do HOME).
 */
export function pathDoCodex(env: NodeJS.ProcessEnv, plataforma: NodeJS.Platform): string {
  const base = env.PATH ?? env.Path ?? ''
  if (plataforma === 'win32') return base
  const casa = (env.HOME ?? '').replace(/\/+$/, '')
  const extras = ['/opt/homebrew/bin', '/usr/local/bin', ...(casa ? [`${casa}/.local/bin`, `${casa}/.npm-global/bin`, `${casa}/.bun/bin`] : [])]
  const ja = new Set(base.split(':').filter(Boolean))
  return [base, ...extras.filter((e) => !ja.has(e))].filter(Boolean).join(':')
}

const SEM_CODEX = 'O Codex não está instalado neste computador (não achei "codex" no PATH). Instale o Codex CLI ou abra em terminal.'

/**
 * Qual programa abre o chat do Codex. Autoteste e prova trocam pelo de mentira (`ORK_CODEX_FALSO`). O de verdade: `codex.exe` no
 * PATH → é o nativo; senão, a partir do atalho do npm (`codex.cmd`), o `codex.exe` do pacote da plataforma por `join`. Nunca um
 * `.cmd` (o spawn é sem shell). Sem o nativo, bloqueio `sem-codex` com a frase para o usuário.
 */
export function programaDoCodex(d: DepsDoPrograma): ProgramaDoCodex {
  if (d.falso) return { arquivo: d.node, prefixo: [d.falso, 'app-server'], falso: true }
  const path = pathDoCodex(d.env, d.plataforma)
  const pathext = d.plataforma === 'win32' ? (d.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD') : undefined
  const achado = acharNoPath('codex', path, pathext, d.ehArquivo) as string | null
  if (!achado) return { erro: SEM_CODEX, bloqueio: 'sem-codex' }
  if (d.plataforma === 'win32' && /\.exe$/i.test(achado)) return { arquivo: achado, prefixo: ['app-server'], falso: false }
  const pacote = pacoteDoAtalho(achado, d)
  const nativo = pacote ? candidatosDoBinario(pacote, d.plataforma, d.arquitetura).find((c) => d.ehArquivo(c)) : undefined
  if (nativo) return { arquivo: nativo, prefixo: ['app-server'], falso: false }
  // mac/linux: instalação que não é a do npm (Homebrew, binário baixado): o `codex` do PATH já é o executável nativo.
  if (d.plataforma !== 'win32' && !pacote && !/\.[cm]?js$/i.test(d.realpath(achado) ?? achado)) return { arquivo: achado, prefixo: ['app-server'], falso: false }
  return {
    erro: `Achei o Codex (${achado}), mas não o programa nativo dele (@openai/codex-${d.plataforma}-${d.arquitetura}). Reinstale o Codex CLI ou abra em terminal.`,
    bloqueio: 'sem-codex'
  }
}

// ---------- confiança da pasta (regra 8) ----------

const SEM_BARRA_FINAL = (p: string): string => (p.length > 1 ? p.replace(/[\\/]+$/, '') : p)

/** Caminho comparável: barras iguais, sem `\\?\`, sem barra no fim; no Windows, sem diferença de caixa. */
export function caminhoComparavel(p: string, plataforma: NodeJS.Platform): string {
  const t = SEM_BARRA_FINAL(p.trim().replace(/^\\\\\?\\/, '').replace(/\\/g, '/'))
  return plataforma === 'win32' ? t.toLowerCase() : t
}

/** `a` é `b` ou está dentro de `b`. */
const dentroOuIgual = (a: string, b: string): boolean => a === b || a.startsWith(`${b}/`) || (b.endsWith('/') && a.startsWith(b))

/** Aspas de TOML: `"..."` com escapes (`\\`, `\"`, `\uXXXX`) ou `'...'` literal. */
function desfazerAspas(bruto: string): string {
  if (bruto.startsWith("'")) return bruto.slice(1, -1)
  return bruto.slice(1, -1).replace(/\\(["\\/bfnrt]|u[0-9a-fA-F]{4})/g, (_t, e: string) => {
    if (e[0] === 'u') return String.fromCharCode(parseInt(e.slice(1), 16))
    return ({ b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' } as Record<string, string>)[e] ?? e
  })
}

/**
 * As pastas que o `config.toml` do Codex marca como confiáveis: tabelas `[projects."<caminho>"]` (ou com aspas simples)
 * com `trust_level = "trusted"`. Leitura tolerante de só estas chaves (não é um parser de TOML inteiro).
 */
export function projetosConfiaveis(toml: string): string[] {
  const achadas: string[] = []
  let atual: string | null = null
  for (const bruta of toml.split(/\r?\n/)) {
    const linha = bruta.trim()
    if (!linha || linha.startsWith('#')) continue
    const cab = linha.match(/^\[\s*projects\s*\.\s*("(?:[^"\\]|\\.)*"|'[^']*')\s*\]\s*(?:#.*)?$/)
    if (cab) {
      atual = desfazerAspas(cab[1])
      continue
    }
    if (linha.startsWith('[')) {
      atual = null
      continue
    }
    if (atual && /^trust_level\s*=\s*("trusted"|'trusted')\s*(?:#.*)?$/.test(linha)) achadas.push(atual)
  }
  return achadas
}

export interface DepsDaConfiancaDoCodex {
  plataforma: NodeJS.Platform
  /** O texto do `config.toml` do Codex (SÓ leitura). `null` = não existe ou não deu para ler. */
  configToml(): string | null
  /** A raiz do repositório git da pasta (pode ser uma pasta de andar), ou `null` sem git. */
  raizDoRepositorio(pasta: string): Promise<string | null>
}

export interface ConfiancaDoCodex {
  confiavel: boolean
  /** Por que confia (para o aviso e a prova). */
  porque?: 'config' | 'repositorio'
}

/**
 * O Codex confia nesta pasta? O app-server não pergunta (C5), então o Orkester pergunta por ele: confiável = a pasta (ou uma
 * acima) está no `config.toml` com `trust_level = "trusted"`, ou ela está dentro de um repositório git. Senão, o chat não abre.
 * O Orkester nunca grava o `config.toml`.
 */
export async function confiancaDoCodex(d: DepsDaConfiancaDoCodex, pasta: string): Promise<ConfiancaDoCodex> {
  const alvo = caminhoComparavel(pasta, d.plataforma)
  const toml = d.configToml()
  if (toml && projetosConfiaveis(toml).some((p) => dentroOuIgual(alvo, caminhoComparavel(p, d.plataforma)))) return { confiavel: true, porque: 'config' }
  const raiz = await d.raizDoRepositorio(pasta)
  if (raiz) return { confiavel: true, porque: 'repositorio' }
  return { confiavel: false }
}

/** D5 (decisão do Luís): o Codex 0.177 roda em pasta fora da lista sem perguntar; o chat abre e só diz isto, sem bloqueio. */
export const NOTA_PASTA_FORA_DA_LISTA_DO_CODEX = 'Esta pasta não está na lista de confiáveis do Codex; ele roda aqui assim mesmo.'

