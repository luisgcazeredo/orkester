// 1.9.15 (frente E-back): o motor de "Pedir minha aprovação antes", SEM Electron (dependências injetadas, relógio
// incluído), para a prova rodar no Node com relógio falso. A cola com as sessões, a caixa, o registro e o IPC está em
// `main/aprovacao.ts`; as regras de fundo, em .contexto/1915-A0.md §2 e §6.
//
// O que este arquivo garante (as corridas):
// - um pedido decidido sai do mapa ANTES de qualquer efeito: a 2ª decisão do mesmo id não acha nada ("não há pedido");
// - a ação tardia (`executarDepois`) só é guardada no pedido que ficou; o reenvio igual devolve `depois` sem guardar a
//   dele; então a ação aprovada roda UMA vez, venha a decisão antes ou depois do prazo do `ork`/MCP ou da queda;
// - prazo do `ork`/MCP, queda (`cancelado()`), decisão, expiração e cancelamento mudam o pedido em código síncrono (um
//   passo do laço do Node): não há meio-termo em que dois deles vejam o mesmo pedido "ainda esperando";
// - o resultado tardio (aprovado, recusado, expirou, cancelado pela raiz) vai à caixa de QUEM PEDIU (`deId`).
import { AsyncLocalStorage } from 'node:async_hooks'
import type { DecisaoDeAprovacao, DetalheDoPedido, FimDoPortao, PedidoSegurado, VerboQuePede, ViaDoPedido } from '../shared/aprovacao'
import type { Agente } from '../shared/modelo'
import type { Esforco } from '../shared/modelos'
import type { MotorDoCartao } from '../shared/chat'
// Node executa as provas TypeScript diretamente e precisa da extensão nestes imports de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { esperaDaVia, PRAZO_DO_PEDIDO_MS, TEXTOS_DA_APROVACAO, verboQuePede } from '../shared/aprovacao.ts'

/** O que o portão precisa saber de um cartão. `null` em `cartao()` = não existe (fechado, apagado). */
export interface CartaoDoPortao {
  id: string
  espacoId: string
  nome: string
  criadoPor?: string
  aprovacao?: 'pede'
}

/** O fluxo citado em `fluxo ligar|rodar`, já achado pelo nome. `deAgente`: o último autor de conteúdo é um agente. */
export interface FluxoDoPortao {
  id: string
  nome: string
  /** `editadoPor.em ?? criadoEm`: muda quando o conteúdo muda. */
  versao: string
  deAgente: boolean
}

/** Uma linha de decisão no registro (a cola grava em `~/.orkester/registro`). */
export interface DecisaoNoRegistro {
  /** Quem PEDIU (o leitor da linha do tempo marca "você aprovou" na 1ª ação dele com o mesmo verbo logo depois). */
  deId: string
  deNome: string
  /** O espaço de quem pediu. */
  espacoId: string
  comando: 'aprovacao-aprovada' | 'aprovacao-recusada'
  /** `<verbo> · <o que era>[ · nota]`. */
  texto: string
  pedido: string
  tarefa?: number
}

/**
 * 1.9.16 (#412/#424): a ação que o portão liberou leva o id do pedido no registro. O id viaja COM a execução, sem fila:
 * o handler aprovado roda dentro de `comPedidoEmCurso` (AsyncLocalStorage) e o `registrar()` lê dali (`pedidoDaAcao`),
 * só se o comando for o do pedido e uma vez.
 * - aprovação TARDIA: `executarTarde` roda o `executarDepois` dentro do contexto. Revalidação que barra = nada liberado.
 * - aprovação a TEMPO: o handler roda em `cano.ts`; o portão avisa o cano (`aoAprovarATempo`) e o cano roda o handler no
 *   mesmo contexto. Duas chamadas simultâneas do mesmo cartão não se atrapalham: cada execução leva o seu id.
 */
/** O pedido aprovado que está rodando (aprovação tardia): o id viaja com a execução até o `registrar()`. */
interface PedidoEmCurso {
  deId: string
  comando: string
  pedido: string
  usado: boolean
}
const pedidoEmCurso = new AsyncLocalStorage<PedidoEmCurso>()
export function comPedidoEmCurso<T>(deId: string, comando: string, pedido: string, fn: () => Promise<T>): Promise<T> {
  return pedidoEmCurso.run({ deId, comando, pedido, usado: false }, fn)
}
/** O id do pedido que liberou esta ação (do autor `deId`, comando `comando`), ou undefined. Consome. */
export function pedidoDaAcao(deId: string, comando: string): string | undefined {
  const c = pedidoEmCurso.getStore()
  if (c && c.deId === deId && c.comando === comando && !c.usado) {
    c.usado = true
    return c.pedido
  }
  return undefined // fora de uma execução aprovada, ou outro autor/comando: não leva id
}

export interface Relogio {
  agora(): number
  /** Chama `fn` daqui a `ms`; devolve o "desmarcar". */
  depois(ms: number, fn: () => void): () => void
}

export interface DepsDoPortao {
  relogio: Relogio
  novoId(): string
  cartao(id: string): CartaoDoPortao | null
  /** O espaço onde a ação cai (o `--espaco` do MCP pelo usuário; senão o de quem pede). */
  espacoDaAcao(eu: CartaoDoPortao, opcoes: Record<string, string | number | true>): string
  /** Só leitura. `null` = não achou (o handler dá o erro de sempre). */
  fluxo(espacoId: string, nome: string): FluxoDoPortao | null
  /** O fluxo ainda existe? (limpa a lembrança das versões aprovadas dos fluxos apagados) */
  fluxoExiste(espacoId: string, id: string): boolean
  /** Quantos cartões vivos `id` abriu, em qualquer profundidade (`ork sair --com-as-minhas` fecha todos). */
  descendentes(id: string): number
  /** O título da tarefa, ou `null` se ela não existe. */
  tarefa(espacoId: string, numero: number): { titulo: string } | null
  colunaExiste(espacoId: string, coluna: string): boolean
  /** Um aviso do Orkester na caixa de `paraId` (quem pediu). */
  avisar(paraId: string, texto: string): void
  registrar(linha: DecisaoNoRegistro): void
  /** Um pedido entrou, saiu ou mudou de raiz neste espaço. */
  mudou(espacoId: string): void
}

export interface ChamadaDoMotor {
  verbo: string
  posicionais: string[]
  opcoes: Record<string, string | number | true>
  texto: string
  via: ViaDoPedido
  /** Pela chave do usuário (MCP com `origem`). Só assim o `kanban auto rodar` roda (o agente recebe recusa do handler). */
  comoUsuario?: boolean
}

/** De quanto em quanto tempo o portão olha se o `ork` (ou o MCP) desistiu. */
export const OLHAR_CANCELADO_MS = 200
/** revisão E (10/12): mais que isto esperando numa raiz = recusa na hora (memória, timers e o alcance do "sem perguntar"). */
export const TETO_DE_PRESOS_POR_RAIZ = 20
export const TEXTO_MUITOS_PEDIDOS = `Há muitos pedidos esperando o usuário (${TETO_DE_PRESOS_POR_RAIZ}) nesta conversa. Nada foi feito: espere ele decidir os que já estão lá antes de pedir mais.`
/** O texto da 1ª linha no pedido. */
const TETO_DA_LINHA = 160
const AGENTES: readonly string[] = ['claude', 'codex', 'shell']

type Resultado = { saida: string }

interface Preso {
  p: PedidoSegurado
  /** autor + verbo + detalhe: o reenvio igual reaproveita. */
  chave: string
  /** O espaço onde a ação cai (revalidação). */
  espacoDaAcao: string
  /** O espaço de quem pediu (o registro). */
  espacoDoDe: string
  /** O comando que a ação grava no registro (`sair --com-as-minhas` é segurado como `fechar`, mas grava `sair`). */
  comando: string
  /** Só enquanto o `ork` espera (`aguarda: 'ork'`). */
  resolver?: (fim: FimDoPortao) => void
  /** Aprovado a tempo: avisa o cano com o id e o comando, para ele rodar o handler dentro de `comPedidoEmCurso`. */
  aoAprovarATempo?: (pedido: string, comando: string) => void
  /** Só no pedido que ficou: é o que roda depois da aprovação tardia. */
  executarDepois: () => Promise<Resultado>
  pararPrazo: () => void
}

const texto = (v: string | number | true | undefined): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

function primeiraLinhaDe(t: string | undefined): string | undefined {
  const linha = (t ?? '').split(/\r?\n/).map((l) => l.trim()).find(Boolean)
  if (!linha) return undefined
  return linha.length > TETO_DA_LINHA ? `${linha.slice(0, TETO_DA_LINHA - 1)}…` : linha
}

/** "3 tarefas: #12 Título · #15 · …": todos os números aparecem; o que encurta é o título. */
function citarTarefas(tarefas: readonly { numero: number; titulo?: string }[]): string {
  const curto = (t: string): string => (t.length > 40 ? `${t.slice(0, 39)}…` : t)
  return `${tarefas.length} tarefas: ${tarefas.map((t) => (t.titulo ? `#${t.numero} ${curto(t.titulo)}` : `#${t.numero}`)).join(' · ')}`
}

/** "#12, #15 e #18". */
const listarTarefas = (tarefas: readonly { numero: number }[]): string => {
  const n = tarefas.map((t) => `#${t.numero}`)
  return `${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}`
}

/** O que cada verbo mostra, a partir das opções já validadas (não do texto do comando). */
export function detalheDaChamada(
  verbo: VerboQuePede,
  c: Pick<ChamadaDoMotor, 'verbo' | 'posicionais' | 'opcoes' | 'texto'>,
  tituloDaTarefa: (numero: number) => string | undefined
): DetalheDoPedido {
  const { posicionais: pos, opcoes } = c
  const d: DetalheDoPedido = {}
  const comTarefa = (numero: number): void => {
    const titulo = tituloDaTarefa(numero)
    d.tarefa = titulo === undefined ? { numero } : { numero, titulo }
  }
  const v = c.verbo.trim().toLowerCase()
  if (verbo === 'abrir') {
    if (v === 'trocar') {
      d.trocar = true
      if (pos[0]) d.nome = pos[0]
      const agente = String(pos[1] ?? '').toLowerCase()
      if (AGENTES.includes(agente)) d.agente = agente as Agente
      return d
    }
    if (v === 'kanban') {
      // kanban auto rodar <n>: a fila Auto abre um agente para a tarefa
      d.auto = true
      // todas as pedidas, na ordem (sem repetir): quem aprova precisa ver cada uma
      const numeros = [...new Set(pos.slice(2).map((p) => Number(String(p).trim().replace(/^#/, ''))).filter((n) => Number.isInteger(n) && n > 0))]
      if (numeros.length === 1) comTarefa(numeros[0]!)
      else if (numeros.length > 1) {
        d.tarefas = numeros.map((numero) => {
          const titulo = tituloDaTarefa(numero)
          return titulo === undefined ? { numero } : { numero, titulo }
        })
        d.primeiraLinha = citarTarefas(d.tarefas)
      }
      const agente = texto(opcoes.agente)
      if (agente && AGENTES.includes(agente)) d.agente = agente as Agente
      const funcao = texto(opcoes.funcao)
      if (funcao) d.funcao = funcao
      const modelo = texto(opcoes.modelo)
      if (modelo) d.modelo = modelo
      const esforco = texto(opcoes.esforco)
      if (esforco) d.esforco = esforco as Esforco
      return d
    }
    if (v === 'partitura') {
      const nome = pos.slice(1).join(' ').trim()
      if (nome) d.partitura = nome
      return d
    }
    const agente = String(pos[0] ?? '').toLowerCase()
    if (AGENTES.includes(agente)) d.agente = agente as Agente
    const nome = texto(opcoes.nome)
    if (nome) d.nome = nome.slice(0, 80)
    const funcao = texto(opcoes.funcao)
    if (funcao) d.funcao = funcao
    const modelo = texto(opcoes.modelo)
    if (modelo) d.modelo = modelo
    const esforco = texto(opcoes.esforco)
    if (esforco) d.esforco = esforco as Esforco
    if (opcoes.fora === true) d.fora = true
    const motor = texto(opcoes.motor)
    if (motor === 'chat' || motor === 'terminal') d.motor = motor as MotorDoCartao
    if (typeof opcoes.tarefa === 'number') comTarefa(opcoes.tarefa)
    else if (typeof opcoes.tarefa === 'string' && /^\d+$/.test(opcoes.tarefa.trim().replace(/^#/, ''))) comTarefa(Number(opcoes.tarefa.trim().replace(/^#/, '')))
    const linha = primeiraLinhaDe(c.texto)
    if (linha) d.primeiraLinha = linha
    return d
  }
  if (verbo === 'fechar') {
    if (pos[0]) d.nome = pos[0]
    return d
  }
  if (verbo === 'kanban criar') {
    const titulo = pos.slice(1).join(' ').trim() || texto(opcoes.titulo)
    if (titulo) d.titulo = titulo
    const coluna = texto(opcoes.coluna)
    if (coluna) d.coluna = coluna
    const linha = primeiraLinhaDe(texto(opcoes.descricao) ?? c.texto)
    if (linha) d.primeiraLinha = linha
    return d
  }
  if (verbo === 'kanban mover') {
    const n = Number(String(pos[1] ?? '').replace(/^#/, ''))
    if (Number.isInteger(n) && n > 0) comTarefa(n)
    const coluna = pos.slice(2).join(' ').trim() || texto(opcoes.coluna)
    if (coluna) d.coluna = coluna
    return d
  }
  return d
}

/** "abrir claude \"Revisor\"", "mover a #12 para Revisão"…: o que era, para os avisos e o registro. */
export function oQueEra(p: Pick<PedidoSegurado, 'verbo' | 'detalhe'>): string {
  const d = p.detalhe
  const nomeado = (n?: string): string => (n ? ` "${n}"` : '')
  switch (p.verbo) {
    case 'abrir':
      if (d.trocar) return `trocar o agente de${nomeado(d.nome)} para ${d.agente ?? 'outro'}`
      if (d.partitura) return `subir o time salvo${nomeado(d.partitura)}`
      if (d.auto && d.tarefas) return `rodar as tarefas ${listarTarefas(d.tarefas)} pela fila Auto (abre ${d.agente ?? 'um agente'}${d.funcao ? ` "${d.funcao}"` : ''} para cada uma)`
      if (d.auto) return `rodar a #${d.tarefa?.numero ?? '?'} pela fila Auto (abre ${d.agente ?? 'um agente'}${d.funcao ? ` "${d.funcao}"` : ''})`
      return `abrir ${d.agente ?? (d.funcao ? `a função "${d.funcao}"` : 'um agente')}${nomeado(d.nome)}${d.tarefa ? ` para a #${d.tarefa.numero}` : ''}`
    case 'fechar':
      if (d.descendentes) return `sair${d.nome ? ` (${d.nome})` : ''} e fechar junto ${d.descendentes === 1 ? 'o cartão que abriu' : `os ${d.descendentes} cartões que abriu`}`
      return `fechar${nomeado(d.nome)}`
    case 'kanban criar':
      return `criar a tarefa${nomeado(d.titulo)}${d.coluna ? ` em ${d.coluna}` : ''}`
    case 'kanban mover':
      return `mover a #${d.tarefa?.numero ?? '?'}${d.coluna ? ` para ${d.coluna}` : ''}`
    case 'fluxo ligar':
      return `ligar o fluxo${nomeado(d.fluxo?.nome)}`
    case 'fluxo rodar':
      return `rodar o fluxo${nomeado(d.fluxo?.nome)}`
  }
}

/** A decisão crua (IPC) → `DecisaoDeAprovacao`, ou null. A nota vai até 2000 letras. */
export function lerDecisao(bruta: unknown): DecisaoDeAprovacao | null {
  if (typeof bruta !== 'object' || bruta === null) return null
  const x = bruta as Record<string, unknown>
  if (typeof x.id !== 'string' || !x.id || x.id.length > 100 || typeof x.aprovar !== 'boolean') return null
  if (x.aprovar) return x.semPerguntar === true ? { id: x.id, aprovar: true, semPerguntar: true } : { id: x.id, aprovar: true }
  const nota = typeof x.nota === 'string' ? x.nota.trim().slice(0, 2000) : ''
  return nota ? { id: x.id, aprovar: false, nota } : { id: x.id, aprovar: false }
}

export function criarPortao(deps: DepsDoPortao) {
  /** Em ordem de chegada (a janela mostra o 1º e "mais N"). */
  const presos = new Map<string, Preso>()
  /**
   * D1.3: fluxo → versão aprovada (em memória: reabrir o app pede de novo uma vez). Revisão E (10/12): o fluxo apagado sai
   * (`podarFluxos`, a cada aprovação e a cada pedido de fluxo) e o espaço apagado leva os dele (`esquecerEspaco`).
   */
  const fluxosAprovados = new Map<string, { versao: string; espacoId: string }>()

  function podarFluxos(): void {
    for (const [id, f] of fluxosAprovados) if (!deps.fluxoExiste(f.espacoId, id)) fluxosAprovados.delete(id)
  }

  /**
   * O que a chamada pede, ou null. Além de `verboQuePede` (shared/aprovacao.ts), duas regras que dependem de quem chama
   * (revisão E, 10/12): `ork sair --com-as-minhas` com abertos vivos fecha a árvore inteira = `fechar` (sozinho, sai sem
   * pedir); `kanban auto rodar` só pede pela chave do usuário: o agente pelo `ork` recebe a recusa do handler, e
   * segurá-lo seria pedir ao usuário uma coisa que não vai rodar.
   */
  function verboDaChamada(eu: CartaoDoPortao, c: ChamadaDoMotor): VerboQuePede | null {
    const v = c.verbo.trim().toLowerCase()
    if (v === 'sair') return c.opcoes['com-as-minhas'] === true && deps.descendentes(eu.id) > 0 ? 'fechar' : null
    const verbo = verboQuePede(c.verbo, c.posicionais) as VerboQuePede | null
    if (verbo === 'abrir' && v === 'kanban' && !c.comoUsuario) return null
    return verbo
  }
  const { relogio } = deps

  /** O ancestral MAIS ALTO (por `criadoPor`) com a chave, começando no próprio cartão. `excluir`: um que está saindo. */
  function raizDe(id: string, excluir?: string): CartaoDoPortao | null {
    let raiz: CartaoDoPortao | null = null
    const vistos = new Set<string>()
    let atual = deps.cartao(id)
    while (atual && !vistos.has(atual.id)) {
      vistos.add(atual.id)
      if (atual.id !== excluir && atual.aprovacao === 'pede') raiz = atual
      atual = atual.criadoPor ? deps.cartao(atual.criadoPor) : null
    }
    return raiz
  }

  function tirar(preso: Preso): boolean {
    if (presos.get(preso.p.id) !== preso) return false
    presos.delete(preso.p.id)
    preso.pararPrazo()
    deps.mudou(preso.p.espacoId)
    return true
  }

  function avisarQuemPediu(p: PedidoSegurado, t: string): void {
    // quem pediu já fechou: não há caixa para avisar
    if (deps.cartao(p.deId)) deps.avisar(p.deId, t)
  }

  function textoDaRecusa(nota?: string): string {
    return nota ? `O usuário recusou: ${nota}` : TEXTOS_DA_APROVACAO.recusou
  }

  /** Antes da ação tardia: quem pediu existe, a tarefa e a coluna também. Devolve o motivo, ou null. */
  function motivoParaNaoFazer(preso: Preso): string | null {
    const { p } = preso
    if (!deps.cartao(p.deId)) return `"${p.deNome}" foi fechado`
    const n = p.detalhe.tarefa?.numero
    if (n !== undefined && !deps.tarefa(preso.espacoDaAcao, n)) return `a tarefa #${n} não existe mais`
    // várias: a que sumiu o Auto recusa sozinho; só não faz nada se sumiram todas
    if (p.detalhe.tarefas?.every((t) => !deps.tarefa(preso.espacoDaAcao, t.numero))) return 'nenhuma das tarefas pedidas existe mais'
    if ((p.verbo === 'kanban mover' || p.verbo === 'kanban criar') && p.detalhe.coluna && !deps.colunaExiste(preso.espacoDaAcao, p.detalhe.coluna)) {
      return `a coluna "${p.detalhe.coluna}" não existe mais`
    }
    return null
  }

  async function executarTarde(preso: Preso): Promise<void> {
    const { p } = preso
    const oque = oQueEra(p)
    const motivo = motivoParaNaoFazer(preso)
    if (motivo) return avisarQuemPediu(p, `${TEXTOS_DA_APROVACAO.naoValeMais} ${oque} (${motivo}).`)
    try {
      const r = await comPedidoEmCurso(p.deId, preso.comando, p.id, () => preso.executarDepois())
      avisarQuemPediu(p, `O usuário aprovou: ${oque}. Já foi feito.${r.saida ? `\n${r.saida}` : ''}`)
    } catch (erro) {
      avisarQuemPediu(p, `O usuário aprovou: ${oque}, mas deu erro: ${erro instanceof Error ? erro.message : String(erro)}`)
    }
  }

  /** Decide UM pedido. Tirar do mapa vem antes de tudo: é a trava da ação única. */
  function aplicar(preso: Preso, aprovar: boolean, nota?: string): void {
    if (!tirar(preso)) return
    const { p } = preso
    deps.registrar({
      deId: p.deId,
      deNome: p.deNome,
      espacoId: preso.espacoDoDe,
      comando: aprovar ? 'aprovacao-aprovada' : 'aprovacao-recusada',
      texto: [p.verbo, oQueEra(p), nota ?? ''].filter(Boolean).join(' · '),
      pedido: p.id,
      ...(p.detalhe.tarefa?.numero !== undefined ? { tarefa: p.detalhe.tarefa.numero } : {})
    })
    if (aprovar && p.detalhe.fluxo) {
      podarFluxos()
      fluxosAprovados.set(p.detalhe.fluxo.id, { versao: p.detalhe.fluxo.versao, espacoId: preso.espacoDaAcao })
    }
    if (preso.resolver) {
      // o `ork` ainda espera: ele mesmo segue (o handler roda no `executar`) ou recebe a recusa
      const resolver = preso.resolver
      preso.resolver = undefined
      // a tempo: o handler roda em cano.ts, fora do portão; o cano roda o handler com este id (comPedidoEmCurso)
      if (aprovar) preso.aoAprovarATempo?.(p.id, preso.comando)
      resolver(aprovar ? { tipo: 'seguir' } : { tipo: 'recusar', texto: textoDaRecusa(nota) })
      return
    }
    if (!aprovar) return avisarQuemPediu(p, `${textoDaRecusa(nota)} (era: ${oQueEra(p)})`)
    void executarTarde(preso)
  }

  function expirar(preso: Preso): void {
    if (!tirar(preso)) return
    if (preso.resolver) {
      const resolver = preso.resolver
      preso.resolver = undefined
      return resolver({ tipo: 'recusar', texto: TEXTOS_DA_APROVACAO.expirou })
    }
    avisarQuemPediu(preso.p, `${TEXTOS_DA_APROVACAO.expirou} (era: ${oQueEra(preso.p)})`)
  }

  /**
   * O portão: chamado antes do handler de todo verbo com crachá (e do MCP com `origem`). `seguir` = executa como sempre.
   * `executarDepois` roda o handler fora do `ork` (só se a aprovação vier depois do prazo ou da queda).
   */
  async function portao(eu: CartaoDoPortao, chamada: ChamadaDoMotor, cancelado: () => boolean, executarDepois: () => Promise<Resultado>, aoAprovarATempo?: (pedido: string, comando: string) => void): Promise<FimDoPortao> {
    const verbo = verboDaChamada(eu, chamada)
    if (!verbo) return { tipo: 'seguir' }
    const raiz = raizDe(eu.id)
    if (!raiz) return { tipo: 'seguir' }
    const espacoDaAcao = deps.espacoDaAcao(eu, chamada.opcoes)
    const sair = chamada.verbo.trim().toLowerCase() === 'sair'
    const detalhe = sair ? { nome: eu.nome, descendentes: deps.descendentes(eu.id) } : detalheDaChamada(verbo, chamada, (n) => deps.tarefa(espacoDaAcao, n)?.titulo)
    if (verbo === 'fluxo ligar' || verbo === 'fluxo rodar') {
      podarFluxos()
      const f = deps.fluxo(espacoDaAcao, chamada.posicionais.slice(1).join(' ').trim())
      // não achou (o handler dá o erro), fluxo do usuário, ou esta versão já foi aprovada: segue
      if (!f || !f.deAgente || fluxosAprovados.get(f.id)?.versao === f.versao) return { tipo: 'seguir' }
      detalhe.fluxo = { id: f.id, nome: f.nome, versao: f.versao }
    }
    const chave = JSON.stringify([eu.id, verbo, espacoDaAcao, detalhe])
    // reenvio igual (o modelo repetiu): o pedido que já existe vale; nada novo, nada a mais para rodar
    for (const x of presos.values()) if (x.chave === chave) return { tipo: 'depois', saida: TEXTOS_DA_APROVACAO.depois }
    const daRaiz = [...presos.values()].filter((x) => x.p.raiz === raiz.id).length
    // revisão E: teto da fila por raiz (o reenvio igual, acima, continua reaproveitando)
    if (daRaiz >= TETO_DE_PRESOS_POR_RAIZ) return { tipo: 'recusar', texto: TEXTO_MUITOS_PEDIDOS }
    const agora = relogio.agora()
    const fila = daRaiz > 0
    const p: PedidoSegurado = {
      id: deps.novoId(),
      espacoId: raiz.espacoId,
      deId: eu.id,
      deNome: eu.nome,
      raiz: raiz.id,
      raizNome: raiz.nome,
      via: chamada.via,
      expiraEm: new Date(agora + PRAZO_DO_PEDIDO_MS).toISOString(),
      verbo,
      detalhe,
      em: new Date(agora).toISOString(),
      // D1.4: já há um preso nesta raiz → este entra na fila e o `ork` não espera
      aguarda: fila ? 'caixa' : 'ork'
    }
    const preso: Preso = { p, chave, espacoDaAcao, espacoDoDe: eu.espacoId, comando: sair ? 'sair' : verbo, executarDepois, aoAprovarATempo, pararPrazo: () => {} }
    presos.set(p.id, preso)
    preso.pararPrazo = relogio.depois(PRAZO_DO_PEDIDO_MS, () => expirar(preso))
    deps.mudou(p.espacoId)
    if (fila) return { tipo: 'depois', saida: TEXTOS_DA_APROVACAO.depois }

    return new Promise<FimDoPortao>((resolve) => {
      let pararEspera = (): void => {}
      let pararOlhar = (): void => {}
      const fim = (f: FimDoPortao): void => {
        pararEspera()
        pararOlhar()
        resolve(f)
      }
      preso.resolver = fim
      // prazo do `ork`/MCP ou queda: o pedido fica, e a decisão vai pela caixa
      const soltar = (): void => {
        if (preso.resolver !== fim) return
        preso.resolver = undefined
        p.aguarda = 'caixa'
        deps.mudou(p.espacoId)
        fim({ tipo: 'depois', saida: TEXTOS_DA_APROVACAO.depois })
      }
      pararEspera = relogio.depois(esperaDaVia(chamada.via), soltar)
      const olhar = (): void => {
        if (preso.resolver !== fim) return
        if (cancelado()) return soltar()
        pararOlhar = relogio.depois(OLHAR_CANCELADO_MS, olhar)
      }
      olhar()
    })
  }

  function pendentes(espacoId: string, raiz?: string): PedidoSegurado[] {
    return [...presos.values()].filter((x) => x.p.espacoId === espacoId && (raiz === undefined || x.p.raiz === raiz)).map((x) => ({ ...x.p, detalhe: { ...x.p.detalhe } }))
  }

  /** `semPerguntar`: aprova também os outros presos da mesma raiz (D2.3). */
  function decidir(d: DecisaoDeAprovacao): { ok: true } | { ok: false; motivo: string } {
    const preso = presos.get(d.id)
    if (!preso) return { ok: false, motivo: 'não há pedido esperando (já foi decidido, expirou ou foi cancelado)' }
    const alvos = d.aprovar && d.semPerguntar ? [preso, ...[...presos.values()].filter((x) => x !== preso && x.p.raiz === preso.p.raiz)] : [preso]
    for (const x of alvos) aplicar(x, d.aprovar, d.aprovar ? undefined : d.nota)
    return { ok: true }
  }

  /**
   * Quem pediu foi interrompido/fechado: os pedidos dele caem (sem aviso: o próprio usuário o parou). A raiz foi
   * interrompida/fechada: os pedidos do time dela caem com aviso a quem pediu, exceto (fechou) se quem pediu está vivo
   * e tem outra raiz com a chave (ex.: depois de `ork passar`): aí o pedido muda de raiz e continua.
   */
  function cancelarDe(id: string, motivo: 'interrompeu' | 'fechou'): number {
    let n = 0
    for (const preso of [...presos.values()]) {
      const { p } = preso
      if (p.deId === id) {
        if (!tirar(preso)) continue
        n++
        if (preso.resolver) {
          const resolver = preso.resolver
          preso.resolver = undefined
          resolver({ tipo: 'recusar', texto: TEXTOS_DA_APROVACAO[motivo] })
        }
        continue
      }
      if (p.raiz !== id) continue
      const nova = motivo === 'fechou' && deps.cartao(p.deId) ? raizDe(p.deId, id) : null
      if (nova) {
        const espacoAntes = p.espacoId
        p.raiz = nova.id
        p.raizNome = nova.nome
        p.espacoId = nova.espacoId
        deps.mudou(espacoAntes)
        if (nova.espacoId !== espacoAntes) deps.mudou(nova.espacoId)
        continue
      }
      if (!tirar(preso)) continue
      n++
      if (preso.resolver) {
        const resolver = preso.resolver
        preso.resolver = undefined
        resolver({ tipo: 'recusar', texto: TEXTOS_DA_APROVACAO.raizFechou })
      } else avisarQuemPediu(p, `${TEXTOS_DA_APROVACAO.raizFechou} (era: ${oQueEra(p)})`)
    }
    return n
  }

  /** A decisão como chega do IPC: só a janela decide (regra 1.9.11 §7); o resto é recusado sem tocar em nada. */
  function decidirDe(origem: string, bruta: unknown): { ok: true } | { ok: false; motivo: string } {
    if (origem !== 'janela') return { ok: false, motivo: 'só o usuário decide, pela janela do Orkester' }
    const d = lerDecisao(bruta)
    if (!d) return { ok: false, motivo: 'decisão inválida' }
    return decidir(d)
  }

  /** O espaço foi apagado: as versões aprovadas dos fluxos dele somem (os presos caem pelo fim das sessões). */
  function esquecerEspaco(espacoId: string): void {
    for (const [id, f] of fluxosAprovados) if (f.espacoId === espacoId) fluxosAprovados.delete(id)
  }

  return { portao, pendentes, decidir, decidirDe, cancelarDe, raizDe, esquecerEspaco, quantos: () => presos.size, fluxosLembrados: () => fluxosAprovados.size }
}

export type PortaoDaAprovacao = ReturnType<typeof criarPortao>
