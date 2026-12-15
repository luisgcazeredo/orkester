import type { Espaco, NoTerminal, Plano } from '../../../../shared/modelo'
// Node executa as provas TypeScript diretamente e precisa da extensão; o bundler resolve a fonte normalmente.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { ondeDoPlano, planosComTerminais } from '../../../../shared/planos.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { raizDoTime, timeDe } from './operacoes.ts'

// 1.9.14 (Frente C): a lista da página Chat em seções — Esperam você · Só no chat · No Quadro (por andar) · Fechadas.
// Puro: a tela dá o que só ela sabe (estado ao vivo de cada conversa) por funções, e aqui nada toca em React nem na loja.

export interface ItemDaLista {
  no: NoTerminal
  /** `fora` = só no Chat (sem cartão); `quadro` = tem cartão, no andar `andar`. */
  local: { tipo: 'fora' } | { tipo: 'quadro'; andar: string }
  temCartao: boolean
  /** Quem este item abriu, direta ou indiretamente (o time não vira item da lista: só aparece aqui, em número). */
  time: string[]
}

export type IdDaSecao = 'esperam' | 'chat' | 'quadro' | 'fechadas'

export interface Secao {
  id: IdDaSecao
  titulo: string
  itens: ItemDaLista[]
  /** `quadro`: os mesmos itens, em subgrupos por andar (a ordem do espaço). */
  grupos?: Array<{ andar: string; itens: ItemDaLista[] }>
  /** Nasce recolhida (Fechadas). */
  recolhida?: boolean
}

const MAX_LISTA = 200

/** A conversa é de um agente com chat (1.9.16: Claude e Codex; o shell aparece só no Quadro). */
const ehClaude = (n: NoTerminal): boolean => n.agente === 'claude' || n.agente === 'codex'

/**
 * Todos os cartões de Claude do espaço, nos três lugares (térreo, andares, `fora`), menos os agentes de um time: quem foi
 * aberto por uma conversa em chat (por `criadoPor`, direto ou não) só aparece no painel dela, nunca como item da lista.
 * Filho de um Maestro que está em terminal continua na lista: sem conversa de chat para abrir o painel, ele ficaria
 * sem porta de entrada.
 */
export function itensDaLista(e: Espaco): ItemDaLista[] {
  const porId = new Map<string, NoTerminal>()
  for (const p of planosComTerminais(e) as Plano[]) for (const n of p.nos) if (n.tipo === 'terminal') porId.set(n.id, n)
  const ehTime = (n: NoTerminal): boolean => {
    const raiz = porId.get(raizDoTime(e, n.id))
    return !!raiz && raiz.id !== n.id && ehClaude(raiz) && raiz.motor === 'chat'
  }
  const itens: ItemDaLista[] = []
  planosComTerminais(e).forEach((p: Plano) => {
    const onde = ondeDoPlano(e, p)
    const local: ItemDaLista['local'] | null =
      onde?.tipo === 'fora' ? { tipo: 'fora' } : onde?.tipo === 'terreo' ? { tipo: 'quadro', andar: 'Andar 1' } : onde?.tipo === 'andar' ? { tipo: 'quadro', andar: onde.andar.nome || `Andar ${e.andares.indexOf(onde.andar) + 2}` } : null
    if (!local) return
    for (const n of p.nos) {
      if (n.tipo !== 'terminal' || !ehClaude(n) || ehTime(n)) continue
      itens.push({ no: n, local, temCartao: local.tipo === 'quadro', time: timeDe(e, n.id) })
    }
  })
  return itens
}

/** O mais novo primeiro, só para a seção "Só no chat" (no Quadro vale a ordem do espaço). */
const maisNovoPrimeiro = (a: ItemDaLista, b: ItemDaLista): number => (b.no.criadoEm ?? '').localeCompare(a.no.criadoEm ?? '')

export interface ContextoDaLista {
  /** `null` = ninguém espera você nesta conversa; `''` = é ela mesma; outro texto = o nome de quem do time espera. */
  quemEspera: (item: ItemDaLista) => string | null
  /** Tudo o que o filtro procura (título, nome, função, última fala). */
  texto: (item: ItemDaLista) => string
  filtro: string
}

/** As seções da lista, já filtradas. Seção vazia não existe no resultado. */
export function secoesDaLista(itens: readonly ItemDaLista[], ctx: ContextoDaLista): Secao[] {
  const f = ctx.filtro.trim().toLowerCase()
  const visiveis = (f ? itens.filter((i) => ctx.texto(i).toLowerCase().includes(f)) : [...itens]).slice(0, MAX_LISTA)
  const abertas = visiveis.filter((i) => !i.no.fechada)
  const esperam = abertas.filter((i) => ctx.quemEspera(i) !== null)
  const jaEsperam = new Set(esperam.map((i) => i.no.id))
  const resto = abertas.filter((i) => !jaEsperam.has(i.no.id))
  const soChat = resto.filter((i) => i.local.tipo === 'fora').sort(maisNovoPrimeiro)
  const noQuadro = resto.filter((i) => i.local.tipo === 'quadro')
  const grupos: NonNullable<Secao['grupos']> = []
  for (const i of noQuadro) {
    const andar = i.local.tipo === 'quadro' ? i.local.andar : ''
    const g = grupos.find((x) => x.andar === andar)
    if (g) g.itens.push(i)
    else grupos.push({ andar, itens: [i] })
  }
  const fechadas = visiveis.filter((i) => i.no.fechada)
  const secoes: Secao[] = [
    { id: 'esperam', titulo: 'Esperam você', itens: esperam },
    { id: 'chat', titulo: 'Só no chat', itens: soChat },
    { id: 'quadro', titulo: 'No Quadro', itens: noQuadro, grupos },
    { id: 'fechadas', titulo: 'Fechadas', itens: fechadas, recolhida: true }
  ]
  return secoes.filter((s) => s.itens.length > 0)
}

/** Quantas conversas só no Chat (sem cartão, abertas ou não fechadas) o espaço tem — o número da pílula do Quadro. */
export function contarSoNoChat(itens: readonly ItemDaLista[]): number {
  return itens.filter((i) => i.local.tipo === 'fora' && !i.no.fechada).length
}

/** A 1ª fala do usuário que não é o prompt da função (entregue como primeiro pedido junto com a 1ª mensagem). */
export function primeiraMensagemSua(falas: readonly string[], promptDaFuncao: string | undefined): string | undefined {
  const prompt = (promptDaFuncao ?? '').trim()
  for (const bruta of falas) {
    let t = bruta.trim()
    if (!t) continue
    if (prompt && t.startsWith(prompt)) t = t.slice(prompt.length).trim()
    if (t) return t
  }
  return undefined
}
