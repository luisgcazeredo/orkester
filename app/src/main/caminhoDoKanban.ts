// Clique num caminho do texto de uma tarefa (1.9.12, M4). Parte pura do principal (só `node:fs` e `node:path`, sem
// Electron) para a prova rodar no Node. O renderer só manda o texto; aqui se decide TUDO: o texto não é confiável.
// Regras (as mesmas do Leitor, `leitorCaminhos`): dentro da pasta do espaço (ou de `~/.orkester/auto/`), pelo texto e
// pelo caminho REAL (link simbólico para fora é recusado); nada de `file:`, UNC nem esquema; `..` só se continuar dentro.
// Quem chama revela com `shell.showItemInFolder` (nunca abre nem executa) ou concede o .md ao Leitor.
import { realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { estaEmBaixo, ehMarkdown } from './leitorCaminhos.ts'

/** O que fazer com o caminho: `leitor` (um .md existente, já em caminho real) ou `mostrar` (qualquer outro arquivo ou pasta). */
export type DestinoDoCaminho = { ok: true; acao: 'leitor' | 'mostrar'; caminho: string } | { ok: false; erro: string }

export interface RaizesDoCaminho {
  /** A pasta do espaço (relativos partem dela). Vazia/ausente: o espaço não tem pasta. */
  espaco?: string
  /** `~/.orkester/auto/`: as entregas do Auto que o comentário cita por inteiro. */
  auto?: string
  /** A casa do usuário, só para `~/…`. */
  casa?: string
}

const MAXIMO = 1024
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\u0000-\u001f\u007f]/

function real(caminho: string): string | null {
  try {
    return realpathSync.native(caminho)
  } catch {
    return null
  }
}

/** Resolve o texto do clique. Nunca lança. */
export function destinoDoCaminho(texto: unknown, raizes: RaizesDoCaminho): DestinoDoCaminho {
  if (typeof texto !== 'string') return { ok: false, erro: 'Esse caminho não vale.' }
  const pedido = texto.trim()
  if (!pedido || pedido.length > MAXIMO || CONTROLE.test(pedido)) return { ok: false, erro: 'Esse caminho não vale.' }
  // `file:`, `mailto:`, qualquer esquema (2+ letras antes do `:`; `C:` é disco) e UNC (`\\srv`, `//srv`)
  if (/^[a-z][a-z0-9+.-]+:/i.test(pedido) || /^[\\/]{2}/.test(pedido)) return { ok: false, erro: `Esse caminho (${pedido}) não é da pasta do espaço.` }
  if (!raizes.espaco) return { ok: false, erro: 'Este espaço não tem pasta, então não achei esse caminho.' }

  // `\` e `/` valem igual no texto da tarefa (quem escreve não sabe em que sistema o app roda)
  let normal = pedido.replace(/\\/g, '/')
  if (normal === '~' || normal.startsWith('~/')) {
    if (!raizes.casa) return { ok: false, erro: `Esse caminho (${pedido}) não é da pasta do espaço.` }
    normal = join(raizes.casa, normal.slice(1))
  }
  const candidato = isAbsolute(normal) ? resolve(normal) : resolve(raizes.espaco, normal)

  const permitidas = [raizes.espaco, raizes.auto].filter((r): r is string => !!r)
  const raiz = permitidas.find((r) => estaEmBaixo(r, candidato))
  if (!raiz) return { ok: false, erro: `Esse caminho (${pedido}) está fora da pasta do espaço.` }

  // a frase fala da pasta certa: a do espaço ou a das entregas do Auto (`~/.orkester/auto`)
  const pasta = raiz === raizes.auto ? 'pasta das entregas do Auto' : 'pasta do espaço'
  const alvo = real(candidato)
  const raizReal = real(raiz)
  if (!alvo || !raizReal) return { ok: false, erro: `Não achei ${pedido} na ${pasta}.` }
  // o caminho REAL também tem de estar dentro (link simbólico para fora é recusado, como no Leitor)
  if (!estaEmBaixo(raizReal, alvo)) return { ok: false, erro: `Esse caminho (${pedido}) está fora da ${pasta}.` }

  let ehArquivo: boolean
  try {
    const info = statSync(alvo)
    if (!info.isFile() && !info.isDirectory()) return { ok: false, erro: `Não achei ${pedido} na ${pasta}.` }
    ehArquivo = info.isFile()
  } catch {
    return { ok: false, erro: `Não achei ${pedido} na ${pasta}.` }
  }
  return { ok: true, acao: ehArquivo && ehMarkdown(pedido) && ehMarkdown(alvo) ? 'leitor' : 'mostrar', caminho: alvo }
}
