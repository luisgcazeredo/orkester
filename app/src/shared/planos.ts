import type { Andar, Espaco, Plano } from './modelo'

// 1.9.14 (A0): a ÚNICA lista dos planos que têm terminais — térreo, andares e o plano escondido `fora` (conversas só
// no Chat). Todo lugar que lista/percorre terminais passa por aqui; esquecer o `fora` mata o processo em 10 s
// (sincronizar), apaga o cache (limparHistoricosOrfaos) ou pula a confirmação de pasta. Os lugares de UI de andar
// (seletor de andar, paleta, menus) continuam com `e.andares`, de propósito: o `fora` nunca é desenhado.
// Tolerante a espaço lido do disco (andares ausente ou malformado): é o mesmo cuidado de `trocarPasta.ts:99`.

/** Onde um plano fica no espaço. */
export type OndeDoPlano = { tipo: 'terreo' } | { tipo: 'andar'; andar: Andar } | { tipo: 'fora' }

/** Forma mínima que os helpers aceitam (o `Espaco` inteiro, ou um `Pick` dele, ou o JSON do disco já tipado). */
export interface ComPlanos<P> {
  andares?: readonly P[]
  fora?: P
}

/** Plano vazio para criar o `fora` na 1ª conversa só no Chat. Câmera e desenhos ficam vazios: nunca são desenhados. */
export const planoForaVazio = (): Plano => ({ camera: { x: 0, y: 0, zoom: 1 }, nos: [], cordas: [], desenhos: [] })

/** Térreo, andares e `fora` (se houver), nesta ordem. Dado do disco: passe o tipo solto em `P`. */
export function planosComTerminais(e: Plano & ComPlanos<Plano>): Plano[]
export function planosComTerminais<P extends object>(e: P & ComPlanos<P>): P[]
export function planosComTerminais<P extends object>(e: P & ComPlanos<P>): P[] {
  const andares = Array.isArray(e.andares) ? (e.andares as readonly P[]) : []
  return [e, ...andares, ...(e.fora && typeof e.fora === 'object' ? [e.fora] : [])]
}

/** O cartão `id` é uma conversa só no Chat? */
export function ehFora(e: Pick<Espaco, 'fora'>, id: string): boolean {
  return !!e.fora?.nos.some((n) => n.id === id)
}

/** O plano (térreo, andar ou `fora`) onde o cartão está. Substitui `planoDoCartao` (abrirNoAndar.ts:23). */
export function planoDoCartao(e: Espaco, id: string): Plano | undefined {
  return planosComTerminais(e).find((p) => p.nos.some((n) => n.id === id))
}

/** Onde o plano fica. `undefined` = não é deste espaço (comparação por referência, como `mudarPlano`). */
export function ondeDoPlano(e: Espaco, plano: Plano): OndeDoPlano | undefined {
  if (plano === e) return { tipo: 'terreo' }
  if (e.fora && plano === e.fora) return { tipo: 'fora' }
  const andar = e.andares.find((a) => a === plano)
  return andar ? { tipo: 'andar', andar } : undefined
}

/**
 * Aplica `mudar` em todos os planos (térreo, andares, `fora`). Substitui os `{ ...e, ...f(e), andares: e.andares.map(...) }`
 * de transformacoes.ts:392, abrirNoAndar.ts:49, cartoesRecusados.ts:43 e renderer/estado/terminais.ts:73.
 * Espaço sem `fora` continua sem a chave (o JSON salvo não muda).
 */
export function mapearPlanos(e: Espaco, mudar: (p: Plano, onde: OndeDoPlano) => Plano): Espaco {
  const terreo = mudar(e, { tipo: 'terreo' })
  return {
    ...e,
    ...terreo,
    andares: e.andares.map((a) => ({ ...a, ...mudar(a, { tipo: 'andar', andar: a }) })),
    ...(e.fora ? { fora: mudar(e.fora, { tipo: 'fora' }) } : {})
  }
}

/**
 * Muda só o plano `alvo` (por referência). Substitui `mudarPlano` de transformacoes.ts:34 e o de abrirNoAndar.ts:68.
 * `alvo` fora do espaço = espaço igual (mesma referência).
 */
export function mudarPlano(e: Espaco, alvo: Plano, mudar: (p: Plano) => Plano): Espaco {
  if (alvo === e) return { ...e, ...mudar(e) }
  if (e.fora && alvo === e.fora) return { ...e, fora: mudar(e.fora) }
  if (!e.andares.includes(alvo as Andar)) return e
  return { ...e, andares: e.andares.map((a) => (a === alvo ? { ...a, ...mudar(a) } : a)) }
}

/** Quantas letras da 1ª mensagem viram o título da conversa (tela A do Designer, G3). */
export const LETRAS_DO_TITULO = 40

/**
 * O título da conversa na página Chat: o `titulo` renomeado; senão o começo da 1ª mensagem do usuário (uma linha,
 * espaços juntados, corte em palavra com "…"); senão o nome do agente.
 */
export function tituloDaConversa(no: { nome: string; titulo?: string }, primeiraMensagem?: string): string {
  const proprio = no.titulo?.trim()
  if (proprio) return proprio
  const linha = (primeiraMensagem ?? '').replace(/\s+/g, ' ').trim()
  if (!linha) return no.nome
  if (linha.length <= LETRAS_DO_TITULO) return linha
  const corte = linha.slice(0, LETRAS_DO_TITULO)
  const espaco = corte.lastIndexOf(' ')
  return `${(espaco > LETRAS_DO_TITULO / 2 ? corte.slice(0, espaco) : corte).trimEnd()}…`
}

/** O `fora` do espaço, criando-o vazio se ainda não existe (a 1ª conversa só no Chat). */
export function comFora(e: Espaco): Espaco & { fora: Plano } {
  return e.fora ? (e as Espaco & { fora: Plano }) : { ...e, fora: planoForaVazio() }
}
