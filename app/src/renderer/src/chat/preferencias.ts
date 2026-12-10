import { useSyncExternalStore } from 'react'
import { lerModeloDoClaude } from '../../../shared/modelos'

// Preferências do chat que moram só nesta janela (localStorage). Padrão: ligado.
const CHAVE_CODIGO = 'orkester.chat.codigo-ao-vivo'
const ouvintes = new Set<() => void>()

function ler(): boolean {
  try {
    return localStorage.getItem(CHAVE_CODIGO) !== 'nao'
  } catch {
    return true
  }
}

let valor = ler()

/** "Mostrar o código sendo escrito" (Configurações › Chat). Desligado: só a linha "Escrevendo x.ts…". */
export function definirCodigoAoVivo(ligado: boolean): void {
  valor = ligado
  try {
    localStorage.setItem(CHAVE_CODIGO, ligado ? 'sim' : 'nao')
  } catch {
    // sem armazenamento: vale só até fechar a janela
  }
  ouvintes.forEach((o) => o())
}

export function usarCodigoAoVivo(): boolean {
  return useSyncExternalStore(
    (o) => (ouvintes.add(o), () => void ouvintes.delete(o)),
    () => valor
  )
}

// ---------- 1.9.15: "Pede aprovação" na conversa nova (Configurações › Chat) ----------

const CHAVE_APROVACAO = 'orkester.chat.pede-aprovacao'
const ouvintesDaAprovacao = new Set<() => void>()

function lerAprovacao(): boolean {
  try {
    return localStorage.getItem(CHAVE_APROVACAO) === 'sim'
  } catch {
    return false
  }
}

let aprovacaoPadrao = lerAprovacao()

/**
 * A conversa nova nasce em "Pede aprovação"? Padrão: não ("Sozinho, você vê", como antes). Conversa que já existe não muda.
 * L2 (revisão F2): relê o localStorage na hora (outra janela pode ter mudado o padrão).
 */
export function pedeAprovacaoPorPadrao(): boolean {
  const lido = lerAprovacao()
  if (lido !== aprovacaoPadrao) {
    aprovacaoPadrao = lido
    ouvintesDaAprovacao.forEach((o) => o())
  }
  return aprovacaoPadrao
}

// L2: Configurações aberta nesta janela acompanha a mudança feita em outra (o evento `storage` só chega às OUTRAS janelas)
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === CHAVE_APROVACAO) void pedeAprovacaoPorPadrao()
  })
}

export function definirAprovacaoPadrao(pede: boolean): void {
  aprovacaoPadrao = pede
  try {
    localStorage.setItem(CHAVE_APROVACAO, pede ? 'sim' : 'nao')
  } catch {
    // sem armazenamento: vale só até fechar a janela
  }
  ouvintesDaAprovacao.forEach((o) => o())
}

export function usarAprovacaoPadrao(): boolean {
  return useSyncExternalStore(
    (o) => (ouvintesDaAprovacao.add(o), () => void ouvintesDaAprovacao.delete(o)),
    () => aprovacaoPadrao
  )
}

// ---------- 1.9.15 (E3): os modelos que já se viu rodando ----------
// A lista de modelos do Claude só tem apelidos ("haiku"); a versão ("5.5") só o processo diz ao abrir. O último id visto de
// cada família fica guardado, para o menu e a Nova conversa dizerem "Haiku 5.5 (o mais novo)" sem processo aberto.

const CHAVE_MODELOS = 'orkester.chat.modelos-vistos'
const ouvintesDosModelos = new Set<() => void>()
let modelosVistos: readonly string[] = lerModelosVistos()

function lerModelosVistos(): readonly string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CHAVE_MODELOS) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 80).slice(0, 12) : []
  } catch {
    return []
  }
}

/** O processo disse o modelo (`estado.modelo`): guarda como o mais novo da família. Id que não é do Claude não entra. */
export function lembrarModeloVisto(id: string | undefined): void {
  const lido = lerModeloDoClaude(id)
  if (!id || !lido?.versao || modelosVistos[0] === id) return
  const outros = modelosVistos.filter((m) => lerModeloDoClaude(m)?.familia !== lido.familia)
  modelosVistos = [id, ...outros].slice(0, 12)
  try {
    localStorage.setItem(CHAVE_MODELOS, JSON.stringify(modelosVistos))
  } catch {
    // sem armazenamento: vale só até fechar a janela
  }
  ouvintesDosModelos.forEach((o) => o())
}

/** Os ids vistos (o mais recente primeiro), para `nomeDoModelo` / `nomeNoMenu` / `rotuloDoModelo` (shared/modelos). */
export function usarModelosVistos(): readonly string[] {
  return useSyncExternalStore(
    (o) => (ouvintesDosModelos.add(o), () => void ouvintesDosModelos.delete(o)),
    () => modelosVistos
  )
}

/**
 * Lote 1.9.15: a mesma frase de ação em Configurações › Chat e na caixa da Nova conversa ("Pede minha aprovação antes de
 * …"). Com os fluxos nos dois (decisão do Maestro).
 */
export const ACOES_QUE_PEDEM = 'abrir ou fechar agentes, criar ou mover tarefas e ligar ou rodar fluxos'
