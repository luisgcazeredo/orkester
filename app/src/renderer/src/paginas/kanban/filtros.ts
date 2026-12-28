// Kanban (página): o que cada coluna mostra com os filtros do topo, os chips de quem trabalha em cada tarefa (e o
// `→ X` de quem a recebeu), a lista do "Entregar a…" e a posição em que uma tarefa arrastada cai. Puro (sem DOM, sem React): a
// `filtros.prova` roda no Node. Palavra: o item do kanban é **tarefa**; **cartão** é o do agente no quadro.
import type { AgenteDoKanban, ArquivoDoKanban, Coluna, LeituraDoKanban, Posicao, Tarefa } from '../../../../shared/kanban'

/** Sete dias: "esconder Feito com mais de 7 dias". */
export const FEITO_ANTIGO_MS = 7 * 24 * 60 * 60 * 1000

export interface FiltroDaPagina {
  /** Título, descrição ou número (`12`, `#12`). Sem caixa nem acento. */
  busca: string
  /** `todos`, `ninguem` (ninguém na lista `trabalhando`) ou o id do cartão de quem está na lista. */
  quem: string
  /** `''` = todas; senão o nome da etiqueta (sem caixa nem acento). */
  etiqueta: string
  /** `''` = todas; `SEM_PASTA` = as sem pasta; senão o nome da pasta (sem caixa nem acento). */
  pasta: string
  /** Esconde da coluna final o que foi concluído há mais de 7 dias. */
  esconderFeitoAntigo: boolean
}

/** O valor do filtro de pasta que pede só as tarefas sem pasta. */
export const SEM_PASTA = '--sem-pasta--'

export const FILTRO_INICIAL: FiltroDaPagina = { busca: '', quem: 'todos', etiqueta: '', pasta: '', esconderFeitoAntigo: true }

const normalizar = (texto: string): string =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim()

/** Algum filtro além do "esconder Feito antigo" (que é o padrão) está ligado. */
export function filtrando(f: FiltroDaPagina): boolean {
  return !!f.busca.trim() || f.quem !== 'todos' || !!f.etiqueta || !!f.pasta
}

/** A tarefa passa nos filtros? `final`: ela está na coluna final. */
export function passaNoFiltro(t: Tarefa, f: FiltroDaPagina, final: boolean, agora: number): boolean {
  if (f.quem === 'ninguem' ? t.trabalhando.length > 0 : f.quem !== 'todos' && !t.trabalhando.some((p) => p.id === f.quem)) return false
  if (f.etiqueta && !t.etiquetas.some((e) => normalizar(e) === normalizar(f.etiqueta))) return false
  if (f.pasta) {
    if (f.pasta === SEM_PASTA ? !!t.pasta?.trim() : normalizar(t.pasta ?? '') !== normalizar(f.pasta)) return false
  }
  // trazida de volta do arquivo morto há pouco conta como recente: senão voltaria escondida
  if (final && f.esconderFeitoAntigo && agora - Math.max(t.concluidaEm ?? t.atualizadaEm, t.desarquivadaEm ?? 0) > FEITO_ANTIGO_MS) return false
  const b = normalizar(f.busca)
  if (b) {
    const numero = b.replace(/^#/, '')
    if (/^\d+$/.test(numero)) return String(t.numero) === numero || normalizar(t.titulo).includes(b)
    return normalizar(t.titulo).includes(b) || normalizar(t.descricao).includes(b) || normalizar(t.pasta ?? '').includes(b)
  }
  return true
}

export interface ColunaNaTela {
  id: string
  nome: string
  final: boolean
  papel?: Coluna['papel']
  /** 1.9.12: o limite de tempo da coluna em horas (ausente = sem limite). */
  alertaHoras?: number
  /** Todas as tarefas da coluna, na ordem. */
  todas: Tarefa[]
  /** As que passam nos filtros, na ordem. */
  visiveis: Tarefa[]
}

/** As colunas do arquivo, cada uma com as tarefas em ordem e as que passam nos filtros. */
export function colunasNaTela(arquivo: ArquivoDoKanban, f: FiltroDaPagina, agora: number): ColunaNaTela[] {
  return arquivo.colunas.map((c) => {
    const todas = arquivo.tarefas.filter((t) => t.coluna === c.id).sort((a, b) => a.ordem - b.ordem || a.numero - b.numero)
    return { id: c.id, nome: c.nome, final: !!c.final, papel: c.papel, ...(c.alertaHoras ? { alertaHoras: c.alertaHoras } : {}), todas, visiveis: todas.filter((t) => passaNoFiltro(t, f, !!c.final, agora)) }
  })
}

/** A coluna com o papel pedido (há no máximo uma de cada). */
export function colunaDoPapel(arquivo: Pick<ArquivoDoKanban, 'colunas'>, papel: NonNullable<Coluna['papel']>): Coluna | undefined {
  return arquivo.colunas.find((c) => c.papel === papel)
}

/** As etiquetas em uso, sem repetir (sem caixa nem acento), em ordem alfabética. */
export function etiquetasEmUso(arquivo: ArquivoDoKanban): string[] {
  const vistas = new Map<string, string>()
  for (const t of arquivo.tarefas) for (const e of t.etiquetas) if (!vistas.has(normalizar(e))) vistas.set(normalizar(e), e)
  return [...vistas.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

/** O ponto de cada chip. `sem-cartao`: o cartão do agente foi apagado (a tarefa guarda o nome). */
export type SituacaoDoChip = NonNullable<AgenteDoKanban['situacao']> | 'sem-cartao' | 'desconhecida'

export const TEXTO_DA_SITUACAO: Record<SituacaoDoChip, string> = {
  livre: 'livre',
  trabalhando: 'ocupado',
  pergunta: 'numa pergunta',
  encerrado: 'fechado',
  'sem-cartao': 'fechado no quadro',
  desconhecida: 'situação desconhecida'
}

/** Um chip: quem, o nome a mostrar e o ponto. */
export interface Chip {
  id: string
  nome: string
  situacao: SituacaoDoChip
}

/** A situação vem da leitura; o nome é o de agora, se o cartão existe, senão o guardado na tarefa. */
export function chipDe(p: { id: string; nome: string }, agentes: readonly AgenteDoKanban[]): Chip {
  const vivo = agentes.find((a) => a.id === p.id)
  return { id: p.id, nome: vivo?.nome ?? p.nome, situacao: vivo ? (vivo.situacao ?? 'desconhecida') : 'sem-cartao' }
}

/** Os chips da lista `trabalhando`, na ordem em que entraram. Quem fechou continua na lista (chip apagado). */
export function chipsDaTarefa(t: Pick<Tarefa, 'trabalhando'>, agentes: readonly AgenteDoKanban[]): Chip[] {
  return t.trabalhando.map((p) => chipDe(p, agentes))
}

/** Quem está na lista de alguma tarefa e cujo cartão saiu do quadro (entra no filtro pelo nome guardado). */
export function semCartao(arquivo: ArquivoDoKanban, agentes: readonly AgenteDoKanban[]): [string, string][] {
  const vistos = new Map<string, string>()
  for (const t of arquivo.tarefas) for (const p of t.trabalhando) if (!agentes.some((a) => a.id === p.id) && !vistos.has(p.id)) vistos.set(p.id, p.nome)
  return [...vistos.entries()]
}

export type MaestroDaLeitura = NonNullable<LeituraDoKanban['maestro']>

/**
 * O cabeçalho da coluna de delegar (1.9.8b): `→ Nome (livre · fila 2)` com o coordenador aberto; `<Função> não está
 * aberto` quando o espaço tem coordenador mas nenhum cartão vivo dele; `sem coordenador` quando o espaço não tem
 * (`funcao` null). Nunca diz "Maestro" por conta própria: só o nome que o usuário deu à função ou ao cartão.
 */
export function textoDoCoordenador(m: MaestroDaLeitura | null | undefined, funcao: string | null): string {
  if (m) {
    const situacao = TEXTO_DA_SITUACAO[m.situacao ?? 'desconhecida']
    return `→ ${m.nome} (${situacao}${m.fila ? ` · fila ${m.fila}` : ''})`
  }
  return funcao ? `${funcao} não está aberto` : 'sem coordenador'
}

/** O chip `→ X` da tarefa entregue (a qualquer agente ou ao coordenador). `naFila`: o pedido ainda espera na caixa dele. */
export type ChipDaEntrega = Chip & { naFila: boolean }

/**
 * Os chips da tarefa na tela (1.9.8b): o da entrega (`→ X`, em qualquer coluna; `· na fila` só com a tarefa no
 * `naFila` da leitura) e os de "trabalhando" sem repetir quem recebeu a entrega (ele também está na lista).
 */
export function chipsNaTela(
  t: Pick<Tarefa, 'numero' | 'trabalhando' | 'delegada'>,
  agentes: readonly AgenteDoKanban[],
  naFila: readonly number[] = []
): { entrega: ChipDaEntrega | null; outros: Chip[] } {
  const entrega = t.delegada ? { ...chipDe(t.delegada, agentes), naFila: naFila.includes(t.numero) } : null
  const outros = chipsDaTarefa(t, agentes).filter((c) => c.id !== entrega?.id)
  return { entrega, outros }
}

/**
 * A linha sob o botão, depois de entregar: `Entregue a X · 30/11 10:42`, mais `· na fila (ocupado)` só enquanto o pedido
 * espera na caixa (`naFila` da leitura). Neutra: fora da fila não afirma que ele "recebeu" (pode ter fechado).
 */
export function textoDaEntrega(nome: string, quando: string, naFila: boolean): string {
  return `Entregue a ${nome} · ${quando}${naFila ? ' · na fila (ocupado)' : ''}`
}

/**
 * O coordenador que o "Entregar a…" destaca: só se o kanban tem a coluna de delegar (entregar a ele = arrastar para
 * ela, e ele distribui). Sem a coluna, null: ele aparece como qualquer agente, com a função e a situação.
 */
export function coordenadorNaEntrega<T>(maestro: T | null | undefined, arquivo: Pick<ArquivoDoKanban, 'colunas'>): T | null {
  return maestro && colunaDoPapel(arquivo, 'delegar') ? maestro : null
}

/** 1.9.14: o agente está numa conversa só no Chat (plano `fora`); a lista do "Entregar a…" diz isso no rótulo. */
export const ROTULO_FORA_DO_QUADRO = 'fora do quadro'

/** `fora` vem do espec do cartão (`AgenteDoKanban.fora`, preenchido por `agenteDoKanban`). */
interface ComMarcaDeFora {
  fora?: boolean
}

/** Uma linha da lista do "Entregar a…". */
export interface OpcaoDeEntrega {
  id: string
  nome: string
  /** `Nome · coordenador · distribui`, ou `Nome · Função · situação` (sem a função, se o cartão não tem). */
  rotulo: string
  coordenador: boolean
}

const ORDEM_DA_SITUACAO: Record<string, number> = { livre: 0, trabalhando: 1, pergunta: 2 }
const SITUACAO_NA_ENTREGA: Record<string, string> = { livre: 'livre', trabalhando: 'ocupado: entra na fila', pergunta: 'numa pergunta' }

/**
 * Quem pode receber a tarefa pelo "Entregar a…": Claude ou Codex com o cartão aberto (shell e fechado, nunca), menos
 * quem já a recebeu. O coordenador vem primeiro, só se houver um aberto e passado aqui (`coordenadorNaEntrega`: só
 * com a coluna de delegar); os outros pela situação (livres, ocupados,
 * numa pergunta) e pelo nome. `funcaoDe`: a função de cada cartão (o Quadro sabe; a leitura não traz).
 */
export function opcoesDeEntrega(
  agentes: readonly (AgenteDoKanban & ComMarcaDeFora)[],
  coordenador: Pick<MaestroDaLeitura, 'id'> | null | undefined,
  jaRecebeu: string | undefined,
  funcaoDe: (id: string) => string | undefined = () => undefined
): OpcaoDeEntrega[] {
  const vivos = agentes.filter((a) => a.agente !== 'shell' && a.situacao !== 'encerrado' && a.id !== jaRecebeu)
  const coord = coordenador ? vivos.find((a) => a.id === coordenador.id) : undefined
  const outros = vivos
    .filter((a) => a !== coord)
    .sort((a, b) => (ORDEM_DA_SITUACAO[a.situacao ?? ''] ?? 3) - (ORDEM_DA_SITUACAO[b.situacao ?? ''] ?? 3) || a.nome.localeCompare(b.nome, 'pt-BR'))
  const linha = (a: AgenteDoKanban & ComMarcaDeFora): OpcaoDeEntrega => {
    const funcao = funcaoDe(a.id)?.trim()
    const situacao = SITUACAO_NA_ENTREGA[a.situacao ?? '']
    return { id: a.id, nome: a.nome, rotulo: [a.nome, funcao, a.fora ? ROTULO_FORA_DO_QUADRO : '', situacao].filter(Boolean).join(' · '), coordenador: false }
  }
  return [...(coord ? [{ id: coord.id, nome: coord.nome, rotulo: `${coord.nome} · coordenador · distribui`, coordenador: true }] : []), ...outros.map(linha)]
}

/** A dica do botão desligado: ninguém para receber. */
export const SEM_AGENTE_PARA_ENTREGAR = 'Nenhum agente aberto neste espaço. Abra um no Quadro (Terminal › Claude Code).'

/** O texto da coluna de entrada vazia (sem tarefa nenhuma, não só filtrada). */
export const DEMANDAS_VAZIA = 'Nenhuma demanda. Crie com + Demanda (N) e entregue a um agente.'

/** A frase do "Coordenador do espaço…" (⋯ do Kanban). */
export const FRASE_DO_COORDENADOR =
  'Opcional: um agente que recebe as demandas arrastadas para a coluna dele e distribui. Sem coordenador, use "Entregar a…".'

/**
 * As escolhas do "Coordenador do espaço…": as funções guardadas, sem repetir (sem caixa nem acento), e a de agora se
 * ela não está entre elas (o espaço de antes usa "Maestro" mesmo sem a função guardada).
 */
export function funcoesParaCoordenar(funcoes: readonly string[], atual: string | null): string[] {
  const vistas = new Map<string, string>()
  for (const f of [...funcoes, ...(atual ? [atual] : [])]) if (f.trim() && !vistas.has(normalizar(f))) vistas.set(normalizar(f), f.trim())
  return [...vistas.values()]
}

/**
 * Onde a tarefa arrastada cai, em termos da operação `mover`. A tela mostra só as `visiveis` (filtros); a soltura
 * diz o índice entre elas, sem contar a arrastada (0 = antes da primeira; o tamanho = depois da última). O `mover` conta a
 * posição na coluna INTEIRA sem a tarefa arrastada (1 = topo): cair antes da visível X é ficar no lugar de X.
 */
export function posicaoDaSoltura(todas: readonly number[], visiveis: readonly number[], indiceVisivel: number, arrastada: number): Posicao {
  const semEla = todas.filter((n) => n !== arrastada)
  const vistas = visiveis.filter((n) => n !== arrastada)
  if (!vistas.length) return 'fim'
  if (indiceVisivel >= vistas.length) {
    const ultima = semEla.indexOf(vistas[vistas.length - 1])
    return ultima + 2 > semEla.length ? 'fim' : ultima + 2
  }
  const alvo = semEla.indexOf(vistas[Math.max(0, indiceVisivel)])
  return alvo <= 0 ? 'topo' : alvo + 1
}

/** A soltura não muda nada (mesma coluna, mesmo lugar)? Evita gravar e "atualizar" à toa. */
export function soltouNoMesmoLugar(todas: readonly number[], arrastada: number, posicao: Posicao): boolean {
  const atual = todas.indexOf(arrastada)
  if (atual < 0) return false
  const tamanho = todas.length - 1
  const destino = posicao === 'topo' ? 0 : posicao === 'fim' ? tamanho : Math.min(Math.max(1, posicao), tamanho + 1) - 1
  return destino === atual
}
