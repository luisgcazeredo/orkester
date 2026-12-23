// Kanban · coluna Auto (1.9.11): a fila de tarefas que rodam sozinhas. Aqui só o que é puro (tipos, estados, regras e
// textos), para a prova rodar com `node --test` sem Electron. O laço (fila, vigia, janela) está em `main/kanbanAuto.ts`.
//
// A coluna Auto é virtual: o `kanban.json` não muda de formato. A fila mora em `~/.orkester/kanban-auto.json`.
import type { Agente } from './modelo'
import type { Esforco } from './modelos'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { bloco, bytes, citar, colunaDoPapel, cortarBytes, escritoPorAgente, linha, REGRAS_PADRAO, textoDoPedido, type Coluna, type Comentario, type Tarefa } from './kanban.ts'

/** O limite de tarefas rodando ao mesmo tempo (na máquina inteira, não por espaço). */
export const LIMITE_MINIMO = 1
export const LIMITE_MAXIMO = 4
export const LIMITE_PADRAO = 1
/** Quantos itens já terminados o arquivo guarda (feito, erro, cancelado). */
export const TERMINADOS_GUARDADOS = 40
/** Quantos comentários mais recentes entram no pedido. */
export const COMENTARIOS_NO_PEDIDO = 5
/** O comentário da entrega leva até isto (bytes); a entrega inteira vai para um arquivo. */
export const BYTES_DO_COMENTARIO_DE_ENTREGA = 2048
/** Quanto o agente espera o decisor antes de devolver a dúvida ao usuário. */
export const MINUTOS_DE_ESPERA_DO_DECISOR = 10
/** De quanto em quanto o vigia olha os itens rodando. */
export const PASSO_DO_VIGIA = 5000
/** (1.9.23) Quantas tarefas um lote leva, no máximo (`porVarias`: de 2 a este número). */
export const MAXIMO_DO_LOTE = 8

/**
 * A permissão da CLI na sessão do Auto. `auto`: o próprio Claude/Codex decide o que é seguro (padrão do formulário);
 * `funcao`: a da função ou do preset (não mexe no comando); `edicoes`: aceitar edições; `sem-perguntas`: pula todas
 * as permissões (só no andar novo, com aviso vermelho). `aplicarPermissao` (shared/modelos.ts) traduz para as flags.
 */
export type PermissaoDoAuto = 'auto' | 'funcao' | 'edicoes' | 'sem-perguntas'
export const PERMISSOES_DO_AUTO: readonly PermissaoDoAuto[] = ['auto', 'funcao', 'edicoes', 'sem-perguntas']

/** Onde a tarefa roda: num andar novo (worktree + ramo) ou direto na pasta do espaço. */
export type OndeDoAuto = 'andar' | 'espaco'

/**
 * Em que pé o item está:
 *  - `fila`: esperando a vez (é o que a coluna Auto mostra);  - `comecando`: o app confere e abre (curto);
 *  - `rodando`: o agente trabalha (inclui "espera você", ver `atencao`);
 *  - `feito`: terminou (`fim` diz como);  - `erro`: não deu (`erro` diz por quê);  - `cancelado`: saiu antes de começar.
 */
export type StatusDoAuto = 'fila' | 'comecando' | 'rodando' | 'feito' | 'erro' | 'cancelado'
export const STATUS_ABERTOS: readonly StatusDoAuto[] = ['fila', 'comecando', 'rodando']

/** O que pede o usuário num item rodando: pergunta da CLI, comando em segundo plano há muito, ou dúvida do agente (`--duvida`). */
export type AtencaoDoAuto = 'pergunta' | 'segundo-plano' | 'duvida'

/** Como o item terminou: o agente mandou `ork entregar`, ou parou sem mandar (a tela foi a rede de segurança). */
export type FimDoAuto = 'entregou' | 'parou'

/** Para onde vão as dúvidas de trabalho: o usuário (padrão) ou um agente com a função dita. Nenhuma função é obrigatória. */
export type DuvidasDoAuto = 'usuario' | { funcao: string }

/** O decisor ligado a este item (A0+). `abertoPeloAuto`: nasceu por causa dele, então fecha com o último que o usa. */
export interface DecisorDoItem {
  cartao: string
  nome: string
  abertoPeloAuto: boolean
}

/** O que o usuário escolhe no "Rodar sozinha" (o que a fila grava em cada item, fora o que é do item). */
export interface OpcoesDoAuto {
  agente: 'claude' | 'codex'
  funcao?: string
  modelo?: string
  esforco?: Esforco
  permissao: PermissaoDoAuto
  onde: OndeDoAuto
  /** Padrão `'usuario'`. */
  duvidas?: DuvidasDoAuto
}

export interface LoteDoItem {
  id: string
  total: number
}

export interface ItemDoAuto extends Required<Pick<OpcoesDoAuto, 'agente' | 'permissao' | 'onde'>>, Pick<OpcoesDoAuto, 'funcao' | 'modelo' | 'esforco'> {
  /** Único na fila (nunca reutilizado). */
  id: string
  espacoId: string
  /** O número da tarefa no kanban do espaço. */
  numero: number
  /** O título como era ao entrar (para a coluna mostrar mesmo se a tarefa mudar ou sumir). */
  titulo: string
  criadoEm: number
  status: StatusDoAuto
  duvidas: DuvidasDoAuto
  /** (1.9.23) Entrou junto com outras por `porVarias`. `total`: as do lote, menos as tiradas antes de começar e as dispensadas. */
  lote?: LoteDoItem
  decisor?: DecisorDoItem
  atencao?: AtencaoDoAuto
  /** A coluna de onde a tarefa saiu ao começar (id): se der erro, ela volta para lá. */
  origem?: string
  /** O cartão do agente (id da sessão) e, no andar novo, o andar e a pasta dele. */
  cartao?: string
  andarId?: string
  pasta?: string
  fim?: FimDoAuto
  /** Em `erro` e `cancelado`: o motivo, em português claro. */
  erro?: string
  /** Aviso que não muda o estado (ex.: o kanban não tem coluna de revisão: a tarefa ficou onde estava). */
  aviso?: string
  /** A entrega inteira, quando passou do comentário (`~/.orkester/auto/<item>-entrega.md`). */
  entrega?: string
  inicio?: number
  termino?: number
}

/** O arquivo `~/.orkester/kanban-auto.json`. O lote mora em cada item (`ItemDoAuto.lote`); este `lote` segue reservado. */
export interface ArquivoDoAuto {
  versao: 1
  limite: number
  itens: ItemDoAuto[]
  lote?: unknown
}

/** O que a janela vê do Auto de um espaço. */
export interface EstadoDoAuto {
  limite: number
  /** Quantos itens estão `comecando` ou `rodando` na máquina inteira (o limite vale para todos os espaços). */
  emUso: number
  /** Só os do espaço pedido, do mais antigo ao mais novo: abertos primeiro, depois os terminados recentes. */
  itens: ItemDoAuto[]
  /** (1.9.23) Ids dos itens na fila que só não começam porque outra tarefa está usando a mesma pasta. */
  esperandoPasta?: string[]
}

export type ResultadoDoAuto = { ok: true; texto: string; item?: ItemDoAuto } | { ok: false; erro: string }

/** (1.9.23) A resposta de `porVarias`. `ok: false` = nada entrou. `entraram` e `recusadas` são números de tarefa. */
export type ResultadoDoLote = { ok: true; texto: string; entraram: number[]; recusadas: { numero: number; erro: string }[] } | { ok: false; erro: string }

/** Quem pede: o agente só vê; pôr na fila, tirar, limite e dispensar são do usuário (página, MCP com chave, `ork` do usuário). */
export const ERRO_AGENTE_NO_AUTO = 'pôr na fila abre agente, e isso é do usuário: peça a ele (ork kanban auto é só de leitura para agentes)'

// ---------------------------------------------------------------- transições

/** Os fatos que mudam um item. A cola (main) só traduz o que aconteceu no mundo para um destes. */
export type EventoDoItem =
  | { tipo: 'comecar'; em: number }
  | { tipo: 'abriu'; cartao: string; andarId?: string; pasta?: string; decisor?: DecisorDoItem; origem?: string }
  | { tipo: 'falhou'; erro: string; em: number }
  | { tipo: 'entregou'; em: number; entrega?: string; aviso?: string }
  | { tipo: 'parou'; em: number; aviso?: string }
  /** O cartão fechou ou o processo saiu antes de entregar, ou o app caiu. */
  | { tipo: 'encerrou'; erro: string; em: number }
  | { tipo: 'atencao'; atencao: AtencaoDoAuto }
  /** O agente voltou a trabalhar (o usuário respondeu): some o "espera você". */
  | { tipo: 'voltou' }
  | { tipo: 'cancelar'; motivo: string; em: number }

export type ResultadoDaTransicao = { ok: true; item: ItemDoAuto } | { ok: false; erro: string }

const ROTULO: Record<StatusDoAuto, string> = { fila: 'na fila', comecando: 'começando', rodando: 'rodando', feito: 'terminado', erro: 'com erro', cancelado: 'cancelado' }

const abertos = (status: StatusDoAuto): boolean => STATUS_ABERTOS.includes(status)

/** Aplica um fato a um item. Recusa o que não é válido (ex.: `entregou` num item que está na fila). Não muda o recebido. */
export function transicao(item: ItemDoAuto, evento: EventoDoItem): ResultadoDaTransicao {
  const recusa = (): ResultadoDaTransicao => ({ ok: false, erro: `"${evento.tipo}" não vale para a tarefa #${item.numero}, que está ${ROTULO[item.status]}` })
  const s = item.status
  switch (evento.tipo) {
    case 'comecar':
      return s === 'fila' ? { ok: true, item: { ...item, status: 'comecando', inicio: evento.em } } : recusa()
    case 'abriu': {
      if (s !== 'comecando') return recusa()
      const { cartao, andarId, pasta, decisor, origem } = evento
      return { ok: true, item: { ...item, status: 'rodando', cartao, ...(andarId ? { andarId } : {}), ...(pasta ? { pasta } : {}), ...(decisor ? { decisor } : {}), ...(origem ? { origem } : {}) } }
    }
    case 'falhou':
      return s === 'comecando' ? { ok: true, item: terminado({ ...item, status: 'erro', erro: evento.erro }, evento.em) } : recusa()
    case 'entregou':
    case 'parou': {
      if (s !== 'rodando') return recusa()
      const fim: FimDoAuto = evento.tipo === 'entregou' ? 'entregou' : 'parou'
      const novo: ItemDoAuto = { ...item, status: 'feito', fim }
      if (evento.tipo === 'entregou' && evento.entrega) novo.entrega = evento.entrega
      if (evento.aviso) novo.aviso = evento.aviso
      return { ok: true, item: terminado(novo, evento.em) }
    }
    case 'encerrou':
      return abertos(s) && s !== 'fila' ? { ok: true, item: terminado({ ...item, status: 'erro', erro: evento.erro }, evento.em) } : recusa()
    case 'atencao':
      return s === 'rodando' ? { ok: true, item: { ...item, atencao: evento.atencao } } : recusa()
    case 'voltou': {
      if (s !== 'rodando') return recusa()
      const { atencao: _tirada, ...resto } = item
      return { ok: true, item: resto }
    }
    case 'cancelar':
      return s === 'fila' || s === 'comecando' ? { ok: true, item: terminado({ ...item, status: 'cancelado', erro: evento.motivo }, evento.em) } : recusa()
  }
}

/** Terminar tira o "espera você" (não há mais com quem esperar) e carimba o fim. */
function terminado(item: ItemDoAuto, em: number): ItemDoAuto {
  const { atencao: _tirada, ...resto } = item
  return { ...resto, termino: em }
}

/** Limite entre `LIMITE_MINIMO` e `LIMITE_MAXIMO`, inteiro. Fora disso: recusa (não ajusta em silêncio). */
export function conferirLimite(valor: unknown): { ok: true; limite: number } | { ok: false; erro: string } {
  const n = typeof valor === 'string' && /^\s*\d+\s*$/.test(valor) ? Number(valor) : valor
  if (typeof n !== 'number' || !Number.isInteger(n) || n < LIMITE_MINIMO || n > LIMITE_MAXIMO) return { ok: false, erro: `o limite é um número inteiro de ${LIMITE_MINIMO} a ${LIMITE_MAXIMO}` }
  return { ok: true, limite: n }
}

/**
 * O item espera o usuário (pergunta da CLI ou dúvida sem decisor)? Quem espera NÃO ocupa vaga (decisão do Luís, 04/12):
 * a próxima da fila começa. Comando em segundo plano segue ocupando: o agente está trabalhando.
 */
export const esperaVoce = (i: Pick<ItemDoAuto, 'atencao'>): boolean => i.atencao === 'pergunta' || i.atencao === 'duvida'

/**
 * Quantos itens ocupam vaga (começando, ou rodando sem esperar você). Quando o usuário responde e o item volta a
 * trabalhar, ele volta a contar: pode passar do limite por um tempo, e nada é fechado por isso; a fila só não começa
 * outro até o uso cair abaixo do limite.
 */
export const emUso = (itens: readonly ItemDoAuto[]): number => itens.filter((i) => i.status === 'comecando' || (i.status === 'rodando' && !esperaVoce(i))).length

/** A pasta em que o item trabalha, numa chave que dá para comparar (caminho real). `null` = andar próprio, não disputa. */
export type PastaDoItem = (item: ItemDoAuto) => string | null

/** Os itens da fila que esperam a pasta: outro, começando ou rodando, está nela. Quem "espera você" libera a vaga, mas segura a pasta. */
export function esperandoAPasta(itens: readonly ItemDoAuto[], pastaDe: PastaDoItem): ItemDoAuto[] {
  const presas = new Set<string>()
  for (const i of itens) {
    if (i.status !== 'comecando' && i.status !== 'rodando') continue
    const pasta = pastaDe(i)
    if (pasta !== null) presas.add(pasta)
  }
  return itens.filter((i) => {
    if (i.status !== 'fila') return false
    const pasta = pastaDe(i)
    return pasta !== null && presas.has(pasta)
  })
}

/**
 * O próximo item da fila a começar (o mais antigo em `fila`), ou `null` se o limite já está cheio ou não há quem possa.
 * Com `pastaDe`, quem espera uma pasta ocupada é pulado: a próxima que pode começar passa na frente.
 */
export function proximoDaFila(itens: readonly ItemDoAuto[], limite: number, pastaDe?: PastaDoItem): ItemDoAuto | null {
  const l = conferirLimite(limite)
  if (!l.ok || emUso(itens) >= l.limite) return null
  const esperam = new Set(pastaDe ? esperandoAPasta(itens, pastaDe) : [])
  let melhor: ItemDoAuto | null = null
  for (const i of itens) if (i.status === 'fila' && !esperam.has(i) && (!melhor || i.criadoEm < melhor.criadoEm)) melhor = i
  return melhor
}

/**
 * A contagem do lote: `null` se não sobrou item dele. Erro e cancelada são contadas à parte (`podar` as guarda enquanto o
 * lote está aberto); `terminadas` é o resto do total que não está em aberto.
 */
export function progressoDoLote(itens: readonly ItemDoAuto[], loteId: string): { total: number; terminadas: number; comErro: number; canceladas: number } | null {
  const doLote = itens.filter((i) => i.lote?.id === loteId)
  if (!doLote.length) return null
  const total = Math.max(...doLote.map((i) => i.lote!.total))
  const comErro = doLote.filter((i) => i.status === 'erro').length
  const canceladas = doLote.filter((i) => i.status === 'cancelado').length
  return { total, terminadas: Math.max(0, total - doLote.filter((i) => abertos(i.status)).length - comErro - canceladas), comErro, canceladas }
}

/**
 * O limite que o formulário de várias tarefas já traz marcado: com o limite em 1 e 2 ou mais escolhidas, 2 (decisão do
 * Luís, 22/12). Só no andar novo: na pasta do espaço roda uma por vez, então o limite fica como está. É só a proposta: o
 * limite muda quando a pessoa confirma (`ApiKanbanAuto.limite`), nunca antes.
 */
export const limiteProposto = (limite: number, escolhidas: number, onde: OndeDoAuto): number => (limite === 1 && escolhidas >= 2 && onde === 'andar' ? 2 : limite)

/**
 * A tarefa pode entrar na fila? (decisão 4) Fora da coluna final, sem ninguém em `trabalhando`, sem `delegada` e sem
 * item `fila`/`comecando`/`rodando` do mesmo espaço e número. `null` = pode; texto = o motivo da recusa.
 */
export function podeEntrar(tarefa: Pick<Tarefa, 'numero' | 'coluna' | 'trabalhando' | 'delegada'>, colunas: readonly Coluna[], espacoId: string, itens: readonly ItemDoAuto[]): string | null {
  const n = tarefa.numero
  const ja = itens.find((i) => i.espacoId === espacoId && i.numero === n && abertos(i.status))
  if (ja) return `a #${n} já está no Auto (${ROTULO[ja.status]})`
  const coluna = colunas.find((c) => c.id === tarefa.coluna)
  if (coluna?.final) return `a #${n} está em ${coluna.nome}: volte-a para uma coluna de trabalho antes`
  if (tarefa.trabalhando.length > 0) return `a #${n} já tem quem trabalhe nela (${tarefa.trabalhando.map((p) => p.nome).join(', ')})`
  if (tarefa.delegada) return `a #${n} está entregue a "${tarefa.delegada.nome}": retire a entrega antes`
  return null
}

const TEXTO_FECHOU = 'o Orkester fechou com a tarefa rodando'

const ehTexto = (v: unknown): v is string => typeof v === 'string'
const ehNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const texto = (v: unknown, max: number): string | undefined => (ehTexto(v) && v.trim() ? v.slice(0, max) : undefined)

/** Um item do disco, ou `null` se não presta. Só guarda campos conhecidos (nada de lixo vindo do arquivo). */
function itemLido(bruto: unknown, agora: number): ItemDoAuto | null {
  if (typeof bruto !== 'object' || bruto === null) return null
  const x = bruto as Record<string, unknown>
  const status = x.status
  if (!ehTexto(x.id) || !x.id || !ehTexto(x.espacoId) || !x.espacoId) return null
  if (!ehNumero(x.numero) || !Number.isInteger(x.numero) || x.numero < 1) return null
  if (!ehTexto(status) || !(['fila', 'comecando', 'rodando', 'feito', 'erro', 'cancelado'] as const).includes(status as StatusDoAuto)) return null
  if (x.agente !== 'claude' && x.agente !== 'codex') return null
  if (!PERMISSOES_DO_AUTO.includes(x.permissao as PermissaoDoAuto)) return null
  if (x.onde !== 'andar' && x.onde !== 'espaco') return null
  const d = x.duvidas
  const duvidas: DuvidasDoAuto = typeof d === 'object' && d !== null && ehTexto((d as { funcao?: unknown }).funcao) && (d as { funcao: string }).funcao.trim() ? { funcao: (d as { funcao: string }).funcao.slice(0, 80) } : 'usuario'
  const item: ItemDoAuto = {
    id: x.id.slice(0, 80),
    espacoId: x.espacoId.slice(0, 80),
    numero: x.numero,
    titulo: texto(x.titulo, 200) ?? `#${x.numero}`,
    criadoEm: ehNumero(x.criadoEm) ? x.criadoEm : agora,
    status: status as StatusDoAuto,
    agente: x.agente,
    permissao: x.permissao as PermissaoDoAuto,
    onde: x.onde,
    duvidas
  }
  for (const campo of ['funcao', 'modelo', 'esforco', 'origem', 'cartao', 'andarId', 'pasta', 'erro', 'aviso', 'entrega'] as const) {
    const v = texto(x[campo], campo === 'pasta' || campo === 'entrega' ? 1000 : 400)
    if (v !== undefined) (item as unknown as Record<string, unknown>)[campo] = v
  }
  const a = x.atencao
  if (a === 'pergunta' || a === 'segundo-plano' || a === 'duvida') item.atencao = a
  if (x.fim === 'entregou' || x.fim === 'parou') item.fim = x.fim
  const lote = x.lote as { id?: unknown; total?: unknown } | undefined
  if (lote && ehTexto(lote.id) && lote.id && ehNumero(lote.total) && Number.isInteger(lote.total) && lote.total >= 1 && lote.total <= MAXIMO_DO_LOTE) {
    item.lote = { id: lote.id.slice(0, 80), total: lote.total }
  }
  const dec = x.decisor as { cartao?: unknown; nome?: unknown; abertoPeloAuto?: unknown } | undefined
  if (dec && ehTexto(dec.cartao) && ehTexto(dec.nome)) item.decisor = { cartao: dec.cartao, nome: dec.nome, abertoPeloAuto: dec.abertoPeloAuto === true }
  if (ehNumero(x.inicio)) item.inicio = x.inicio
  if (ehNumero(x.termino)) item.termino = x.termino
  return item
}

/** Os ids dos itens que o arquivo guarda como `comecando` ou `rodando` (o app fechou com eles de pé: `carregar` os vira `erro`). */
export function idsQueRodavam(json: unknown): string[] {
  const itens = typeof json === 'object' && json !== null ? (json as { itens?: unknown }).itens : undefined
  const ids: string[] = []
  for (const bruto of Array.isArray(itens) ? itens : []) {
    const i = itemLido(bruto, 0)
    if (i && (i.status === 'comecando' || i.status === 'rodando')) ids.push(i.id)
  }
  return ids
}

/**
 * Lê o arquivo do disco. Valida tudo; o que estava `comecando` ou `rodando` vira `erro` ("o Orkester fechou com a tarefa
 * rodando") e **nunca volta à fila**. Poda os terminados em `TERMINADOS_GUARDADOS`. Arquivo estranho: vazio, com o padrão.
 */
export function carregar(json: unknown, agora: number): ArquivoDoAuto {
  const x = typeof json === 'object' && json !== null ? (json as Record<string, unknown>) : {}
  const l = conferirLimite(x.limite)
  const vistos = new Set<string>()
  const abertosVistos = new Set<string>()
  const itens: ItemDoAuto[] = []
  for (const bruto of Array.isArray(x.itens) ? x.itens : []) {
    let item = itemLido(bruto, agora)
    if (!item || vistos.has(item.id)) continue
    vistos.add(item.id)
    if (item.status === 'comecando' || item.status === 'rodando') {
      item = terminado({ ...item, status: 'erro', erro: TEXTO_FECHOU }, agora)
    }
    // a mesma tarefa não entra duas vezes: se o arquivo traz dois itens abertos dela, só o primeiro vale
    if (abertos(item.status)) {
      const chave = `${item.espacoId}#${item.numero}`
      if (abertosVistos.has(chave)) continue
      abertosVistos.add(chave)
    }
    itens.push(item)
  }
  const arquivo: ArquivoDoAuto = { versao: 1, limite: l.ok ? l.limite : LIMITE_PADRAO, itens: podar(itens) }
  if (x.lote !== undefined) arquivo.lote = x.lote
  return arquivo
}

/**
 * Nome do arquivo da entrega inteira (`~/.orkester/auto/<nome>`): um por item, só com letras, números, `.`, `-` e `_`
 * (nunca barra nem `..` vindos do texto). Se o id tinha outro caractere, um sufixo do id original evita que dois ids
 * diferentes caiam no mesmo nome.
 */
export function nomeDoArquivoDeEntrega(itemId: string): string {
  const id = String(itemId)
  const limpo = id.replace(/[^\w.-]/g, '_').replace(/\.{2,}/g, '_').replace(/^\./, '_') || 'item'
  let marca = ''
  if (limpo !== id) {
    let h = 5381
    for (const letra of id) h = ((h * 33) ^ letra.charCodeAt(0)) >>> 0
    marca = `-${h.toString(36)}`
  }
  return `${limpo}${marca}-entrega.md`
}

/**
 * Mantém todos os abertos, as fechadas de lote que ainda tem alguma em aberto (a contagem do lote precisa delas) e só os
 * `TERMINADOS_GUARDADOS` terminados mais recentes dos demais (a ordem do arquivo não muda).
 */
export function podar(itens: readonly ItemDoAuto[]): ItemDoAuto[] {
  const lotesAbertos = new Set(itens.filter((i) => i.lote && abertos(i.status)).map((i) => i.lote!.id))
  const presa = (i: ItemDoAuto): boolean => abertos(i.status) || (!!i.lote && lotesAbertos.has(i.lote.id))
  const terminados = itens.filter((i) => !presa(i))
  if (terminados.length <= TERMINADOS_GUARDADOS) return [...itens]
  const quando = (i: ItemDoAuto): number => i.termino ?? i.criadoEm
  const fica = new Set([...terminados].sort((a, b) => quando(b) - quando(a)).slice(0, TERMINADOS_GUARDADOS))
  return itens.filter((i) => presa(i) || fica.has(i))
}

// ---------------------------------------------------------------- o pedido (A3 e A3+)

/** Onde o agente trabalha, para o texto do pedido. */
export type LugarDoPedido = { onde: 'andar'; ramo: string; pasta: string } | { onde: 'espaco'; pasta: string }

/** O que o pedido sabe do decisor. */
export interface DecisorNoPedido {
  nome: string
}

const COMENTARIO_NO_PEDIDO = 800

/** O cabeçalho que abre toda pergunta ao decisor: a tarefa e a regra do que ele decide ou devolve. */
export function cabecalhoDaDuvida(numero: number): string {
  return `[ork · dúvida da tarefa #${numero}, rodando no Auto] Decida só o que é técnico e dá para desfazer; responda com \`ork entregar\`, numa linha: \`DECIDIDO: <a escolha> — <o porquê>\` ou \`É DO USUÁRIO: <o porquê>\`. É do usuário: produto ou o que ele vê, dinheiro, acesso ou conta externa, apagar o que não é da tarefa, push ou publicação, e o que você não tem certeza.`
}

/**
 * O pedido que o agente do Auto recebe (contrato no plano §2 A3 e §7.1 A3+): `[ork · tarefa #N do kanban, rodando
 * sozinha (coluna Auto)]`, o bloco citado da tarefa, os `COMENTARIOS_NO_PEDIDO` mais recentes (citados, com o autor),
 * as regras de quem roda sozinho e o bloco de dúvidas (com ou sem decisor).
 */
export function textoDoPedidoAuto(
  tarefa: Pick<Tarefa, 'numero' | 'titulo' | 'descricao' | 'tituloPor' | 'descricaoPor' | 'criadaPor'>,
  comentarios: readonly Comentario[],
  colunas: readonly Coluna[],
  lugar: LugarDoPedido,
  decisor?: DecisorNoPedido
): string {
  const n = tarefa.numero
  const revisao = colunaDoPapel(colunas, 'revisao')?.nome ?? 'Revisão'
  const recentes = comentarios.slice(-COMENTARIOS_NO_PEDIDO)
  const dosComentarios = recentes.length
    ? [
        `--- tarefa #${n}: comentários mais recentes: início ---`,
        ...recentes.map((c) => {
          const quando = Number.isFinite(c.em) ? new Date(c.em).toISOString().slice(0, 16).replace('T', ' ') : ''
          const por = `${linha(c.por.nome)}${escritoPorAgente(c.por) ? ' (agente)' : ''}`
          const t = bloco(c.texto)
          return citar(`${quando} · ${por}: ${bytes(t) > COMENTARIO_NO_PEDIDO ? `${cortarBytes(t, COMENTARIO_NO_PEDIDO)}…` : t}`)
        }),
        `--- tarefa #${n}: comentários mais recentes: fim ---`
      ]
    : []
  const ondeTexto =
    lugar.onde === 'andar'
      ? `Trabalhe só nesta pasta (andar novo, ramo ${linha(lugar.ramo)}): ${linha(lugar.pasta)}.`
      : `Trabalhe só nesta pasta (a pasta do espaço): ${linha(lugar.pasta)}.`
  const duvidas = decisor
    ? [
        `Dúvida de trabalho (técnica, que dá para desfazer): pergunte ao decisor "${linha(decisor.nome)}" com \`ork pedir "${linha(decisor.nome)}" --arquivo <arquivo>\`, começando o arquivo pelo cabeçalho abaixo, e siga com a resposta. Registre cada decisão com \`ork kanban comentar ${n} "Decidido com ${linha(decisor.nome)}: …"\`. Se ele responder \`É DO USUÁRIO\`, ou não responder em ${MINUTOS_DE_ESPERA_DO_DECISOR} min, rode \`ork entregar --duvida "a pergunta"\` e pare.`,
        citar(cabecalhoDaDuvida(n)),
        'Pedido de aprovação da CLI não é dúvida: não peça a ninguém.'
      ]
    : [
        'Dúvida que só o usuário resolve: rode `ork entregar --duvida "a pergunta"` e pare. Pedido de aprovação da CLI não é dúvida: não peça a ninguém.'
      ]
  return [
    textoDoPedido(tarefa, colunas, REGRAS_PADRAO, 'auto'),
    ...dosComentarios,
    `Você está rodando sozinho, sem o usuário olhando. ${ondeTexto} Arquivos fora do git (como \`.env\`) não vieram para cá: não os copie nem os procure. Faça a tarefa de ponta a ponta e rode as verificações do projeto. **Não faça push nem PR**, não mexa em outras tarefas e não mova nada para Feito. Ao terminar, ou se travar: \`ork entregar\` com o que mudou, onde e o que conferir. O Orkester comenta na tarefa e a leva para ${revisao}.`,
    ...duvidas
  ].join('\n')
}

/** O papel curto do decisor (plano §7.2). É digitado quando o Auto abre o decisor, e a regra também vai no cabeçalho de cada pergunta. */
export const PAPEL_DO_DECISOR = [
  'Você é o decisor das dúvidas de trabalho de agentes que rodam tarefas do kanban sozinhos (coluna Auto). Chega uma pergunta por vez, por `ork pedir`. Responda com `ork entregar`, numa linha: `DECIDIDO: <a escolha> — <o porquê, em uma frase>` ou `É DO USUÁRIO: <o porquê>`.',
  'Decida só o que é técnico e dá para desfazer (como fazer, onde pôr, qual de dois caminhos equivalentes).',
  'Devolva ao usuário: produto ou o que ele vê, dinheiro, acesso ou conta externa, apagar o que não é da tarefa, push ou publicação, e qualquer coisa de que você não tenha certeza.',
  'Nunca aprove pedido de permissão da CLI de outro agente e nunca use `ork teclas` nele. Não mexa no kanban nem nos arquivos dele: você só responde.'
].join('\n')

/**
 * Quem fecha o decisor (A5): o que o Auto abriu fecha quando o último item que o usa termina; o que já estava aberto nunca
 * é fechado. `outros`: os demais itens da fila (qualquer status; só contam os abertos que usam o mesmo cartão).
 */
export function decisorDeveFechar(item: ItemDoAuto, outros: readonly ItemDoAuto[]): boolean {
  const d = item.decisor
  if (!d || !d.abertoPeloAuto) return false
  return !outros.some((o) => o.id !== item.id && abertos(o.status) && o.decisor?.cartao === d.cartao)
}

const semAcento = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** A função do decisor existe entre as funções do espaço? Conferido **antes** de criar o andar. `null` = ok. */
export function conferirDecisor(duvidas: DuvidasDoAuto, funcoes: readonly string[]): string | null {
  if (duvidas === 'usuario') return null
  const f = semAcento(duvidas.funcao)
  if (!f) return 'diga a função do decisor (ou deixe as dúvidas para você)'
  return funcoes.some((x) => semAcento(x) === f) ? null : `a função "${duvidas.funcao}" não existe neste espaço; nada foi criado`
}

/** O agente que o motor usa; só Claude e Codex rodam no Auto (shell não). */
export const AGENTES_DO_AUTO: readonly Exclude<Agente, 'shell'>[] = ['claude', 'codex']
