import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Espaco, NoTerminal } from '../../../shared/modelo'
import type { DecisaoDeAprovacao, PedidoSegurado } from '../../../shared/aprovacao'
// Node executa as provas TypeScript diretamente e precisa da extensão; o bundler resolve a fonte normalmente.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { quemPede } from '../../../shared/aprovacao.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { mapearPlanos, planosComTerminais } from '../../../shared/planos.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { timeDe } from '../paginas/chat/operacoes.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { esforcoLegivel } from '../../../shared/modelos.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { palavraDoEstado, tempoNoEstado } from './dadosDoTime.ts'

// 1.9.15 (F2): "Pede aprovação" na janela. Em cima, o que é puro (textos do pedido, quem desliga a chave, que raiz é
// conversa em chat), com prova; embaixo, os pedidos presos do espaço lidos do principal (`window.ork.aprovacao`), uma
// leitura só para a janela inteira (a barra, o painel, a lista e o aviso fora do chat usam a mesma).

// ---------- puro ----------

/** O que ele quer fazer, sem o sujeito: "abrir um agente", "mover a #5 para Revisão". */
export function acaoDoPedido(p: Pick<PedidoSegurado, 'verbo' | 'detalhe'>): string {
  const d = p.detalhe
  const tarefa = d.tarefa?.numero !== undefined ? `a #${d.tarefa.numero}` : 'uma tarefa'
  switch (p.verbo) {
    case 'abrir':
      // 1.9.23: várias de uma vez: o título cita cada uma (a lista com os títulos vai na citação)
      if (d.auto && d.tarefas && d.tarefas.length > 1) {
        const n = d.tarefas.map((t) => `#${t.numero}`)
        return `rodar as tarefas ${n.slice(0, -1).join(', ')} e ${n[n.length - 1]} pela fila Auto (abre ${d.funcao || (d.agente ? nomeDoMotor(d.agente) : 'um agente')} para cada uma)`
      }
      // revisão E: a fila Auto abre um agente para rodar a tarefa sozinho
      if (d.auto) return `rodar a #${d.tarefa?.numero ?? '?'} pela fila Auto (abre ${d.funcao || (d.agente ? nomeDoMotor(d.agente) : 'um agente')})`
      if (d.partitura) return `subir o time “${d.partitura}”`
      if (d.trocar) return d.nome ? `trocar o agente de ${d.nome}` : 'trocar um agente'
      return 'abrir um agente'
    case 'fechar':
      // revisão E: `ork sair --com-as-minhas`: quem sai fecha junto os que abriu
      if (d.descendentes) return `sair e fechar junto ${d.descendentes === 1 ? 'o que abriu' : `os ${d.descendentes} que abriu`}`
      return d.nome ? `fechar ${d.nome}` : 'fechar um agente'
    case 'kanban criar':
      return 'criar uma tarefa'
    case 'kanban mover':
      return d.coluna ? `mover ${tarefa} para ${d.coluna}` : `mover ${tarefa}`
    case 'fluxo ligar':
      return d.fluxo ? `ligar o fluxo “${d.fluxo.nome}”` : 'ligar um fluxo'
    case 'fluxo rodar':
      return d.fluxo ? `rodar o fluxo “${d.fluxo.nome}”` : 'rodar um fluxo'
  }
}

/** O título do pedido preso: "Maestro 4 quer abrir um agente", "Arquiteto (time do Maestro 4) quer criar uma tarefa". */
export function tituloDoPedidoDeAprovacao(p: Pick<PedidoSegurado, 'deId' | 'deNome' | 'raiz' | 'raizNome' | 'verbo' | 'detalhe'>): string {
  return `${quemPede(p)} quer ${acaoDoPedido(p)}`
}

/**
 * M2a (Designer §7.1): o pedido de um cartão de FORA da conversa que se está olhando diz de onde vem: "Raiz fora (no Quadro) quer
 * abrir um agente"; com a cadeia já entre parênteses, "Filho (time do Raiz, no Quadro) quer …".
 */
export function tituloDoPedidoDeFora(p: Pick<PedidoSegurado, 'deId' | 'deNome' | 'raiz' | 'raizNome' | 'verbo' | 'detalhe'>): string {
  const quem = quemPede(p)
  const onde = quem.endsWith(')') ? `${quem.slice(0, -1)}, no Quadro)` : `${quem} (no Quadro)`
  return `${onde} quer ${acaoDoPedido(p)}`
}

/** A linha curta da lista de conversas: "Maestro 4 quer abrir o Revisor" (o nome do agente pedido, quando há). */
export function curtoDoPedido(p: Pick<PedidoSegurado, 'deNome' | 'verbo' | 'detalhe'>): string {
  const d = p.detalhe
  if (p.verbo === 'abrir' && !d.partitura && !d.trocar && !d.auto) {
    const quem = d.nome || d.funcao
    return `${p.deNome} quer abrir ${quem ? `o ${quem}` : 'um agente'}`
  }
  return `${p.deNome} quer ${acaoDoPedido(p)}`
}

export interface LinhaDoDetalhe {
  /** Em negrito, primeiro (o agente, a tarefa, o fluxo). Vazio = nada a destacar. */
  destaque: string
  /** O resto, separado por " · " na tela. */
  partes: string[]
  /** "para #367 Título": vira link para a tarefa. `antes`: a tarefa é o assunto (kanban mover) e vem primeiro, sem "para". */
  tarefa?: { numero: number; titulo?: string; antes?: true }
  /** A 1ª linha do pedido/descrição, entre aspas. */
  citacao?: string
}

/** Quem, modelo, onde, para qual tarefa e a 1ª linha (tela C). `legivel` traduz o id do modelo ("claude-sonnet-5-5" → "Sonnet 5.5"). */
export function detalheDoPedido(p: Pick<PedidoSegurado, 'verbo' | 'detalhe'>, legivel: (modelo: string) => string = (m) => m): LinhaDoDetalhe {
  const d = p.detalhe
  const partes: string[] = []
  let destaque = ''
  const tarefa = d.tarefa?.numero !== undefined ? { numero: d.tarefa.numero, ...(d.tarefa.titulo ? { titulo: d.tarefa.titulo } : {}) } : undefined
  if (p.verbo === 'abrir' && d.auto) {
    // o título já diz a tarefa e o agente; aqui o modelo e o link da tarefa
    if (d.modelo) partes.push(legivel(d.modelo) || d.modelo)
    if (d.esforco) partes.push(esforcoLegivel(d.esforco))
  } else if (p.verbo === 'abrir') {
    destaque = d.partitura ?? d.nome ?? d.funcao ?? (d.agente ? nomeDoMotor(d.agente) : '')
    if (d.funcao && d.funcao !== destaque) partes.push(d.funcao)
    if (d.agente && destaque !== nomeDoMotor(d.agente) && d.agente !== 'claude') partes.push(nomeDoMotor(d.agente))
    if (d.modelo) partes.push(legivel(d.modelo) || d.modelo)
    if (d.esforco) partes.push(esforcoLegivel(d.esforco))
    if (d.fora) partes.push('Só no chat')
  } else if (p.verbo === 'fechar') {
    // sair com os que abriu: quem sai já é o sujeito do título
    destaque = d.descendentes ? '' : d.nome ?? ''
  } else if (p.verbo === 'kanban criar') {
    destaque = d.titulo ?? ''
    if (d.coluna) partes.push(`em ${d.coluna}`)
  } else if (p.verbo === 'kanban mover') {
    if (d.coluna) partes.push(`para ${d.coluna}`)
    if (tarefa) return { destaque, partes, tarefa: { ...tarefa, antes: true } }
  } else {
    destaque = d.fluxo?.nome ?? ''
  }
  const citacao = d.primeiraLinha?.trim()
  return { destaque, partes, ...(tarefa ? { tarefa } : {}), ...(citacao ? { citacao } : {}) }
}

function nomeDoMotor(a: string): string {
  return a === 'claude' ? 'Claude' : a === 'codex' ? 'Codex' : a === 'shell' ? 'Shell' : a
}

/** Os pedidos que aparecem na conversa `raiz` (os do time dela que sobem até ela), em ordem de chegada. */
export function pedidosDaRaiz(todos: readonly PedidoSegurado[], raiz: string | null | undefined): PedidoSegurado[] {
  if (!raiz) return []
  return todos.filter((p) => p.raiz === raiz).sort((a, b) => a.em.localeCompare(b.em))
}

/**
 * Os pedidos de uma conversa da lista e do time dela (a chave pode estar num do meio: o pedido sobe até ele, que é do
 * time desta conversa). Para "Esperam você" e o "Ainda não abriu" do painel.
 */
export function pedidosDoTime(todos: readonly PedidoSegurado[], raiz: string, time: readonly string[]): PedidoSegurado[] {
  const ids = new Set([raiz, ...time])
  return todos.filter((p) => ids.has(p.raiz)).sort((a, b) => a.em.localeCompare(b.em))
}

/** A raiz é conversa em chat aberta (Claude ou, desde a 1.9.16, Codex: o pedido aparece na barra dela e SÓ nela)? Senão, vai para o aviso da janela (D1.7). */
export function raizTemChat(no: Pick<NoTerminal, 'agente' | 'motor' | 'fechada'> | undefined): boolean {
  return !!no && (no.agente === 'claude' || no.agente === 'codex') && no.motor === 'chat' && !no.fechada
}

/** Os pedidos cuja raiz NÃO é conversa em chat (terminal, shell, fechada ou fora desta janela): os do aviso da janela. */
export function pedidosForaDoChat(todos: readonly PedidoSegurado[], espaco: Espaco | null | undefined): PedidoSegurado[] {
  if (!espaco) return []
  const nos = new Map<string, NoTerminal>()
  for (const p of planosComTerminais(espaco)) for (const n of p.nos) if (n.tipo === 'terminal') nos.set(n.id, n)
  return todos.filter((p) => p.espacoId === espaco.id && !raizTemChat(nos.get(p.raiz))).sort((a, b) => a.em.localeCompare(b.em))
}

/**
 * Liga ou desliga a chave de um cartão (qualquer plano). Ligar = `aprovacao: 'pede'`; desligar tira a chave (ausente =
 * "Sozinho, você vê", como os dados antigos). Cartão igual volta o mesmo objeto (a firma do `sincronizar` não muda).
 */
export function comAprovacao(e: Espaco, ids: ReadonlySet<string>, pede: boolean): Espaco {
  return mapearPlanos(e, (p) => {
    if (!p.nos.some((n) => n.tipo === 'terminal' && ids.has(n.id))) return p
    return {
      ...p,
      nos: p.nos.map((n) => {
        if (n.tipo !== 'terminal' || !ids.has(n.id)) return n
        if (pede) return n.aprovacao === 'pede' ? n : { ...n, aprovacao: 'pede' as const }
        if (!n.aprovacao) return n
        const { aprovacao: _fora, ...sem } = n
        return sem
      })
    }
  })
}

/** "Aprovar sem perguntar nesta conversa" (D2.3): desliga a chave da raiz e de todo o time dela (descendentes por `criadoPor`). */
export function semAprovacaoNoTime(e: Espaco, raiz: string): Espaco {
  return comAprovacao(e, new Set([raiz, ...timeDe(e, raiz)]), false)
}

/** Revisão F2 (M2): quem da raiz e do time dela tem a chave agora (para religar exatamente esses se a decisão falhar). */
export function idsComChave(e: Espaco, raiz: string): string[] {
  const ids = new Set([raiz, ...timeDe(e, raiz)])
  const achados: string[] = []
  for (const p of planosComTerminais(e)) for (const n of p.nos) if (n.tipo === 'terminal' && ids.has(n.id) && n.aprovacao === 'pede') achados.push(n.id)
  return achados
}

/**
 * Revisão F2 (G1): o desfazer/refazer devolve o cartão da foto, mas a chave segue a de AGORA (como a `sessao`): Ctrl+Z
 * de um arrasto não pode religar nem desligar o portão calado. `agora` sem chave = tira a da foto.
 */
export function chaveDeAgora<T extends { aprovacao?: 'pede' }>(daFoto: T, agora: { aprovacao?: 'pede' }): T {
  if (agora.aprovacao === 'pede') return daFoto.aprovacao === 'pede' ? daFoto : { ...daFoto, aprovacao: 'pede' as const }
  if (!daFoto.aprovacao) return daFoto
  const { aprovacao: _tirada, ...sem } = daFoto
  return sem as T
}

/**
 * Revisão F2 (M1): os pedidos da barra da conversa `raiz`: os dela e os cuja raiz é alguém do time dela EM CHAT (quem
 * tem a chave no meio do time). Raiz do time fora do chat vai para o aviso da janela (nunca os dois). Ordem de chegada.
 */
export function pedidosDaBarra(todos: readonly PedidoSegurado[], espaco: Espaco | null | undefined, raiz: string): PedidoSegurado[] {
  if (!espaco) return pedidosDaRaiz(todos, raiz)
  const time = new Set(timeDe(espaco, raiz))
  const emChat = new Set<string>()
  for (const p of planosComTerminais(espaco)) for (const n of p.nos) if (n.tipo === 'terminal' && time.has(n.id) && raizTemChat(n)) emChat.add(n.id)
  return todos.filter((p) => p.raiz === raiz || emChat.has(p.raiz)).sort((a, b) => a.em.localeCompare(b.em))
}

// ---------- os pedidos presos do espaço (uma leitura por janela) ----------

let pedidos: readonly PedidoSegurado[] = []
let geracao = 0
let ligados = 0
let espacoLido: string | undefined
let desligarAviso: (() => void) | null = null
const ouvintes = new Set<() => void>()

function reler(): Promise<void> {
  const api = window.ork?.aprovacao
  if (!api) return Promise.resolve()
  const g = ++geracao
  return api.pendentes().then(
    (lista) => {
      if (g !== geracao) return // uma leitura mais nova já saiu
      pedidos = lista
      ouvintes.forEach((o) => o())
    },
    () => undefined
  )
}

function ligar(): () => void {
  if (ligados++ === 0) {
    void reler()
    desligarAviso = window.ork?.aprovacao?.aoMudar(() => void reler()) ?? null
  }
  return () => {
    if (--ligados > 0) return
    desligarAviso?.()
    desligarAviso = null
  }
}

/** Os pedidos de agora, sem assinar (para quem já re-renderiza por outro caminho, como a lista do Chat). */
export function pedidosAgora(): readonly PedidoSegurado[] {
  return pedidos
}

/** Os pedidos presos do espaço desta janela, ao vivo. Relê quando o espaço muda (a janela trocou de espaço). */
export function usarPedidosDeAprovacao(espacoId: string | undefined): readonly PedidoSegurado[] {
  useEffect(() => ligar(), [])
  useEffect(() => {
    // L7 (revisão): uma leitura quando a janela troca de espaço, não uma por tela que monta (o `ligar` já leu)
    if (espacoId && espacoId !== espacoLido) {
      espacoLido = espacoId
      void reler()
    }
  }, [espacoId])
  const todos = useSyncExternalStore(
    (o) => (ouvintes.add(o), () => void ouvintes.delete(o)),
    () => pedidos
  )
  return useMemo(() => (espacoId ? todos.filter((p) => p.espacoId === espacoId) : []), [todos, espacoId])
}

/** Decide pela janela (a única que decide). Erro de canal vira motivo, nunca exceção. */
export async function decidirPedido(d: DecisaoDeAprovacao): Promise<{ ok: true } | { ok: false; motivo: string }> {
  try {
    const r = await window.ork.aprovacao.decidir(d)
    // L3: só devolve depois de a lista tirar o pedido (o botão não volta a valer com o pedido ainda na tela)
    await reler()
    return r
  } catch (erro) {
    return { ok: false, motivo: erro instanceof Error ? erro.message : 'não deu para decidir agora' }
  }
}

// ---------- 1.9.15 · lote de ajustes (U1, U2): o pedido preso no painel, no cabeçalho e no menu do modelo ----------

export interface EsperaNaLinha {
  pedido: PedidoSegurado
  /** "Espera você · Filho-A pediu", "Espera você · pediu abrir Neto", "Espera você · Filho-A quer fechar". */
  texto: string
  /** Aprovar / Recusar / Ver pedido › ali mesmo (U1). Quem só pediu (o agente parado esperando) mostra o estado, sem botão. */
  botoes: boolean
  /**
   * O texto TOMA o lugar do estado da linha ("Espera você · …", em âmbar). Falso (revisão M1): o `ork` de quem pediu já voltou
   * (`aguarda: 'caixa'`): ele segue trabalhando ou livre, e o texto vai embaixo do estado, sem mentir sobre ele.
   */
  estado: boolean
}

/** A chave da linha tracejada "ainda não abriu" de um pedido `abrir` no mapa de `esperasDoPainel`. */
export const linhaDoPedido = (id: string): string => `pedido:${id}`

/**
 * U1/U2 (Designer, 1.9.15): o que cada linha do painel diz enquanto há pedido preso no time. Chave = id do membro, ou
 * `linhaDoPedido(id)` para o agente que ainda não abriu. Os botões vão na linha de quem o pedido muda: o tracejado do
 * `abrir`; a linha de quem vai ser fechado; nos outros verbos (tarefa, fluxo, troca), a de quem pediu. Quem pediu fica
 * "Espera você · …" (em âmbar, no lugar de "trabalhando"). Um pedido por linha: o mais antigo. Revisão M1: só enquanto o `ork` dele
 * espera (`aguarda: 'ork'`); com o pedido já na caixa, a linha de quem pediu não muda de estado.
 */
export function esperasDoPainel(pedidos: readonly PedidoSegurado[], membros: ReadonlyArray<{ id: string; nome: string }>): Map<string, EsperaNaLinha> {
  const linhas = new Map<string, EsperaNaLinha>()
  const ids = new Set(membros.map((m) => m.id))
  const por = (chave: string, e: EsperaNaLinha): void => void (linhas.has(chave) || linhas.set(chave, e))
  for (const p of [...pedidos].sort((a, b) => a.em.localeCompare(b.em))) {
    const d = p.detalhe
    if (p.verbo === 'abrir' && !d.trocar && !d.partitura && !d.auto) {
      por(linhaDoPedido(p.id), { pedido: p, texto: `Espera você · ${p.deNome} pediu`, botoes: true, estado: true })
      if (parado(p) && ids.has(p.deId)) por(p.deId, { pedido: p, texto: `Espera você · pediu abrir ${d.nome || d.funcao || 'um agente'}`, botoes: false, estado: true })
      continue
    }
    const alvo = p.verbo === 'fechar' && !d.descendentes && d.nome ? membros.find((m) => m.nome === d.nome && m.id !== p.deId) : undefined
    if (alvo) {
      por(alvo.id, { pedido: p, texto: `Espera você · ${p.deNome} quer fechar`, botoes: true, estado: true })
      if (parado(p) && ids.has(p.deId)) por(p.deId, { pedido: p, texto: `Espera você · pediu fechar ${alvo.nome}`, botoes: false, estado: true })
      continue
    }
    if (ids.has(p.deId)) por(p.deId, parado(p) ? { pedido: p, texto: `Espera você · quer ${acaoDoPedido(p)}`, botoes: true, estado: true } : { pedido: p, texto: `Pediu ${acaoDoPedido(p)}`, botoes: true, estado: false })
  }
  return linhas
}

/** Revisão M1: o `ork` de quem pediu ainda espera a resposta (aos 100 s o portão o solta com "está com o usuário" e vira 'caixa'). */
const parado = (p: Pick<PedidoSegurado, 'aguarda'>): boolean => p.aguarda === 'ork'

/**
 * U2: o pedido que deixa ESTE cartão parado (ele pediu e o `ork` dele espera a resposta). Enquanto houver, o cabeçalho diz
 * "espera você" e o menu do modelo fica apagado. O pedido de um filho não para a raiz: não conta aqui.
 */
export function pedidoQueEspera(todos: readonly PedidoSegurado[], id: string | null | undefined): PedidoSegurado | undefined {
  if (!id) return undefined
  return todos.filter((p) => p.deId === id && parado(p)).sort((a, b) => a.em.localeCompare(b.em))[0]
}

/** E6: quem o pedido de fechar tira do time, como o painel o vê (o `MembroDoTime` serve). */
export interface QuemVaiFechar {
  id: string
  nome: string
  agente: string
  situacao: 'encerrado' | 'trabalhando' | 'pergunta' | 'livre'
  desde?: string | null
  criadoPor?: string
  dormente?: true
}

/**
 * E6 (Designer): o pedido de fechar diz o que se perde: "Shell · livre há 9 min · aberto por Filho-A" (o nome vai em
 * destaque antes). Acha o alvo pelo nome no time; sem ele (time ainda não lido), nada a mais.
 */
export function oQueSePerde(p: Pick<PedidoSegurado, 'verbo' | 'detalhe' | 'deId'>, membros: readonly QuemVaiFechar[], agora: number): string[] {
  if (p.verbo !== 'fechar' || p.detalhe.descendentes || !p.detalhe.nome) return []
  const alvo = membros.find((m) => m.nome === p.detalhe.nome && m.id !== p.deId)
  if (!alvo) return []
  const tempo = tempoNoEstado(alvo.desde, agora)
  const pai = alvo.criadoPor ? membros.find((m) => m.id === alvo.criadoPor)?.nome : undefined
  return [nomeDoMotor(alvo.agente as NonNullable<PedidoSegurado['detalhe']['agente']>), `${palavraDoEstado(alvo)}${tempo ? ` há ${tempo}` : ''}`, pai ? `aberto por ${pai}` : ''].filter(Boolean)
}

/**
 * U3: no máximo `max` avisos empilhados na janela; o resto vira "+N pedido(s)". Revisão M2: o "+N" é clicável e passa a
 * mostrar o próximo (`deslocamento` gira a lista; volta ao começo depois do último).
 */
/** L4 (r2): com 2 ou menos pedidos o contador não existe e a fila fica na ordem (o mais antigo em cima): deslocamento 0. */
export const deslocamentoDoAviso = (n: number, deslocamento: number): number => (n <= 2 ? 0 : deslocamento)

export function avisosDaJanela<T>(fora: readonly T[], max = 2, deslocamento = 0): { mostrar: T[]; mais: number } {
  const n = fora.length
  const d = n ? ((deslocamento % n) + n) % n : 0
  const girada = [...fora.slice(d), ...fora.slice(0, d)]
  return { mostrar: girada.slice(0, max), mais: Math.max(0, n - max) }
}

/** U3: onde está o cartão que pediu ("Ver ›" leva até ele): no Quadro (algum andar), só no Chat, ou sumiu. */
export function ondeEstaOCartao(espaco: Espaco | null | undefined, id: string): 'quadro' | 'chat' | null {
  if (!espaco) return null
  if (espaco.fora?.nos.some((n) => n.id === id)) return 'chat'
  for (const p of planosComTerminais(espaco)) if (p !== espaco.fora && p.nos.some((n) => n.id === id)) return 'quadro'
  return null
}

// ---------- revisão do lote (L6, L1): abrir uma conversa na página Chat a partir de outro lugar ----------
const quemAbreConversa = new Set<(id: string) => void>()

/** A página Chat se inscreve; quem quer abrir uma conversa ("Ver ›" do aviso, "Ver pedido ›" do painel) chama `pedirConversa`. */
export function aoPedirConversa(ouvinte: (id: string) => void): () => void {
  quemAbreConversa.add(ouvinte)
  return () => void quemAbreConversa.delete(ouvinte)
}

export function pedirConversa(id: string): void {
  quemAbreConversa.forEach((o) => o(id))
}

/**
 * L1: leva o foco ao Aprovar do pedido na barra (rola até ela). A barra pode ainda não ter desenhado (a conversa acabou de ser
 * escolhida): tenta por até ~1 s.
 */
export function focarPedidoNaBarra(id: string, tentativas = 10): void {
  const botao = document.querySelector<HTMLButtonElement>(`[data-teste="aprov-pedido"][data-id="${CSS.escape(id)}"] [data-teste="aprov-aprovar"]`)
  if (botao) {
    botao.scrollIntoView({ block: 'nearest' })
    botao.focus()
    return
  }
  if (tentativas > 0) setTimeout(() => focarPedidoNaBarra(id, tentativas - 1), 100)
}

// ---------- revisão do lote M2: na página Chat com conversa aberta, o aviso entra acima da barra (não flutua) ----------
let barrasNaPagina = 0
const ouvintesDasBarras = new Set<() => void>()

/** A barra da conversa da PÁGINA Chat se marca enquanto está montada: os pedidos fora do chat vão para cima dela. */
export function usarMarcaDeBarraNaPagina(ligada: boolean): void {
  useEffect(() => {
    if (!ligada) return
    barrasNaPagina++
    ouvintesDasBarras.forEach((o) => o())
    return () => {
      barrasNaPagina--
      ouvintesDasBarras.forEach((o) => o())
    }
  }, [ligada])
}

/** Há uma barra de conversa na página Chat (então o aviso flutuante não aparece lá). */
export function usarTemBarraNaPagina(): boolean {
  return useSyncExternalStore(
    (o) => (ouvintesDasBarras.add(o), () => void ouvintesDasBarras.delete(o)),
    () => barrasNaPagina > 0
  )
}
