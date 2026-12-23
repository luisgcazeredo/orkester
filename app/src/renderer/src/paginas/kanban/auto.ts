import type { ItemDoAuto, OpcoesDoAuto, PermissaoDoAuto, ResultadoDoAuto, ResultadoDoLote } from '../../../../shared/kanbanAuto'
// Node executa as provas TypeScript direto e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo.
import { MAXIMO_DO_LOTE, podeEntrar, progressoDoLote } from '../../../../shared/kanbanAuto.ts'
import type { Coluna, Tarefa } from '../../../../shared/kanban'
// @ts-expect-error idem
import { funcaoDoCoordenador } from '../../../../shared/kanban.ts'

// Coluna Auto na tela (1.9.11): o que é puro e a prova confere sem Electron — qual item vale para cada tarefa, o texto do
// selo que ela leva e as regras do formulário "Rodar sozinha". A coluna em si (virtual) e o diálogo estão em ColunaAuto.tsx
// e DialogoRodarSozinha.tsx.

/** O `data-coluna` da coluna virtual: a soltura nela abre o formulário em vez de mover a tarefa. */
export const ID_DA_COLUNA_AUTO = '__auto__'

const ABERTOS: readonly ItemDoAuto['status'][] = ['fila', 'comecando', 'rodando']
export const estaAberto = (i: Pick<ItemDoAuto, 'status'>): boolean => ABERTOS.includes(i.status)

/**
 * O item que vale para cada tarefa: o aberto (fila, começando, rodando) se houver; senão o terminado mais recente
 * (`erro` ou `feito`). `cancelado` não aparece: foi o usuário quem tirou.
 */
export function itensPorTarefa(itens: readonly ItemDoAuto[]): Map<number, ItemDoAuto> {
  const mapa = new Map<number, ItemDoAuto>()
  for (const i of itens) {
    if (i.status === 'cancelado') continue
    const atual = mapa.get(i.numero)
    if (!atual) mapa.set(i.numero, i)
    else if (estaAberto(i) && !estaAberto(atual)) mapa.set(i.numero, i)
    else if (estaAberto(i) === estaAberto(atual) && i.criadoEm > atual.criadoEm) mapa.set(i.numero, i)
  }
  return mapa
}

/** A coluna Auto fica estreita com a fila vazia e nada recente, e abre sozinha durante um arrasto. */
export function autoEstreita(itens: readonly Pick<ItemDoAuto, 'status'>[], arrastando: boolean): boolean {
  return !arrastando && !itens.some((i) => i.status !== 'cancelado')
}

/** Onde a coluna Auto entra entre as colunas (por papel): logo depois da de entrada; sem coluna de entrada, em primeiro. */
export function indiceDaAuto(papeis: readonly (string | undefined)[]): number {
  const i = papeis.indexOf('entrada')
  return i < 0 ? 0 : i + 1
}

/**
 * A faixa fixa da coluna Auto na grade (1.9.11b): a mesma com a fila vazia, cheia ou durante um arrasto, para a coluna
 * não alargar (nem empurrar as outras) sob o mouse. 220 px é o mínimo em que o título e o motivo do erro se leem.
 */
export const FAIXA_DA_AUTO = '220px'

/** As faixas da grade com a Auto (`faixa`) no lugar dela; as outras colunas são `minmax(minimo, 1fr)`. */
export function gradeComAuto(papeis: readonly (string | undefined)[], minimo: number, faixa = '120px'): string {
  const faixas = papeis.map(() => `minmax(${minimo}px, 1fr)`)
  faixas.splice(indiceDaAuto(papeis), 0, faixa)
  return faixas.join(' ')
}

export type TipoDeSelo = 'fila' | 'comecando' | 'rodando' | 'espera' | 'erro' | 'feito'

export interface Selo {
  tipo: TipoDeSelo
  texto: string
  /** O erro tem "dispensar" (a tarefa pode entrar de novo sem ruído). */
  dispensavel: boolean
}

/**
 * O selo da tarefa (D3). `nomeDoCartao`: o nome do agente que roda; `naFinal`: a tarefa já está na coluna final (um
 * "entregou" antigo não polui o que já foi concluído). `null` = sem selo.
 */
export function seloDoAuto(item: ItemDoAuto | undefined, nomeDoCartao: string | undefined, naFinal: boolean, esperandoPasta = false): Selo | null {
  if (!item) return null
  const decisor = item.decisor ? ` · decisor: ${item.decisor.nome}` : ''
  switch (item.status) {
    case 'fila':
      return { tipo: 'fila', texto: esperandoPasta ? 'Auto · esperando a pasta' : 'Auto · na fila', dispensavel: false }
    case 'comecando':
      return { tipo: 'comecando', texto: 'Auto · começando', dispensavel: false }
    case 'rodando': {
      if (item.atencao === 'duvida') return { tipo: 'espera', texto: `Auto · espera você (dúvida)${decisor}`, dispensavel: false }
      if (item.atencao === 'pergunta') return { tipo: 'espera', texto: `Auto · espera você${decisor}`, dispensavel: false }
      const em = nomeDoCartao ? ` em ${nomeDoCartao}` : ''
      const lento = item.atencao === 'segundo-plano' ? ' · comando em segundo plano' : ''
      return { tipo: 'rodando', texto: `Auto · rodando${em}${lento}${decisor}`, dispensavel: false }
    }
    case 'erro':
      return { tipo: 'erro', texto: `Auto · erro: ${item.erro ?? 'não deu'}`, dispensavel: true }
    case 'feito':
      if (naFinal) return null
      return { tipo: 'feito', texto: item.fim === 'parou' ? 'Auto · parou sem entregar' : 'Auto · entregou', dispensavel: false }
    default:
      return null
  }
}

/**
 * Os itens da coluna em três grupos (1.9.11b): `fila` (esperando a vez), `rodando` (começando, rodando e "espera você",
 * que ainda ocupa vaga) e `recentes` (só os terminados: erro e feito). `cancelado` não aparece.
 */
export function separarItens<T extends Pick<ItemDoAuto, 'status'>>(itens: readonly T[]): { fila: T[]; rodando: T[]; recentes: T[] } {
  return {
    fila: itens.filter((i) => i.status === 'fila'),
    rodando: itens.filter((i) => i.status === 'comecando' || i.status === 'rodando'),
    recentes: itens.filter((i) => i.status === 'erro' || i.status === 'feito')
  }
}

/** Texto curto de "o que vai rodar" no item da coluna: motor, função e onde. */
export function resumoDoItem(i: Pick<ItemDoAuto, 'agente' | 'funcao' | 'onde'>): string {
  return [i.agente === 'codex' ? 'Codex' : 'Claude', i.funcao, i.onde === 'andar' ? 'andar novo' : 'pasta do espaço'].filter(Boolean).join(' · ')
}

// ---------------------------------------------------------------- o formulário

export const ROTULO_DA_PERMISSAO: Record<PermissaoDoAuto, string> = {
  auto: 'auto — um verificador do Claude aprova o que é seguro e barra o arriscado (padrão)',
  funcao: 'a da função (não muda o comando)',
  edicoes: 'aceitar edições',
  'sem-perguntas': 'sem perguntas (pula todas as permissões)'
}

/**
 * As permissões que o formulário oferece por motor (só o que o E0 mediu, plano §8): o Codex não tem "aceitar edições" e
 * não tem esforço (a chave por `-c` não foi verificada).
 */
export function permissoesDoMotor(agente: 'claude' | 'codex'): readonly PermissaoDoAuto[] {
  return agente === 'codex' ? ['auto', 'funcao', 'sem-perguntas'] : ['auto', 'funcao', 'edicoes', 'sem-perguntas']
}
export const temEsforco = (agente: 'claude' | 'codex'): boolean => agente === 'claude'

/** Troca de motor ou de lugar: a permissão que o motor não oferece, ou "sem perguntas" fora do andar novo, volta a "auto". */
export function permissaoValida(permissao: PermissaoDoAuto, agente: 'claude' | 'codex', onde: OpcoesDoAuto['onde']): PermissaoDoAuto {
  return permissoesDoMotor(agente).includes(permissao) ? permissaoParaOnde(permissao, onde) : 'auto'
}

/** A confiança do repositório do espaço: `raiz` é `null` onde não há git (a caixa não aparece), e `confiavel` diz se o Claude já confia. */
export interface ConfiancaDoRepositorio {
  confiavel: boolean
  raiz: string | null
}

/** Pede o "OK único" do repositório do espaço: só o Claude, só no andar novo, só onde há git e só se ainda não é confiável. */
export const pedeConfiarNoRepositorio = (agente: 'claude' | 'codex', onde: OpcoesDoAuto['onde'], c: ConfiancaDoRepositorio | null): boolean => agente === 'claude' && onde === 'andar' && !!c && !!c.raiz && !c.confiavel

/** O Codex num andar novo abre na pergunta de confiança do próprio Codex: o item fica "espera você". */
export const codexVaiPerguntar = (agente: 'claude' | 'codex', onde: OpcoesDoAuto['onde']): boolean => agente === 'codex' && onde === 'andar'

/** "Sem perguntas" só vale no andar novo: passando para a pasta do espaço, a escolha volta ao padrão. */
export function permissaoParaOnde(permissao: PermissaoDoAuto, onde: OpcoesDoAuto['onde']): PermissaoDoAuto {
  return permissao === 'sem-perguntas' && onde !== 'andar' ? 'auto' : permissao
}

/** A função que a lista sugere (sem marcar) para decidir dúvidas: a primeira com "decis" no nome. */
export function funcaoSugeridaParaDecidir(funcoes: readonly string[]): string | undefined {
  return funcoes.find((f) => /decis/i.test(f.normalize('NFD').replace(/[\u0300-\u036f]/g, '')))
}

/** O que o formulário manda ao `kanbanAuto.rodar` (campos vazios ficam de fora; `duvidas` só quando há decisor). */
export function opcoesDoFormulario(f: {
  agente: 'claude' | 'codex'
  funcao: string
  modelo: string
  esforco: string
  permissao: PermissaoDoAuto
  onde: OpcoesDoAuto['onde']
  decisor: string
}): OpcoesDoAuto {
  return {
    agente: f.agente,
    ...(f.funcao ? { funcao: f.funcao } : {}),
    ...(f.modelo ? { modelo: f.modelo } : {}),
    ...(f.esforco && temEsforco(f.agente) ? { esforco: f.esforco as OpcoesDoAuto['esforco'] } : {}),
    permissao: permissaoValida(f.permissao, f.agente, f.onde),
    onde: f.onde,
    ...(f.decisor ? { duvidas: { funcao: f.decisor } } : {})
  }
}

// ---------------------------------------------------------------- o lote (1.9.23)

/** As tarefas que o formulário de várias oferece: só as que o `podeEntrar` aceita, na ordem das colunas. */
export function candidatasDoLote(tarefas: readonly Tarefa[], colunas: readonly Coluna[], espacoId: string, itens: readonly ItemDoAuto[]): { numero: number; titulo: string }[] {
  const ordem = (t: Tarefa): number => colunas.findIndex((c) => c.id === t.coluna)
  return tarefas
    .filter((t) => podeEntrar(t, colunas, espacoId, itens) === null)
    .sort((a, b) => ordem(a) - ordem(b))
    .map((t) => ({ numero: t.numero, titulo: t.titulo }))
}

/** Marca ou desmarca uma tarefa, guardando a ordem em que foram marcadas; passando do máximo, nada muda. */
export function alternarNaEscolha(escolha: readonly number[], numero: number): number[] {
  if (escolha.includes(numero)) return escolha.filter((n) => n !== numero)
  return escolha.length >= MAXIMO_DO_LOTE ? [...escolha] : [...escolha, numero]
}

/**
 * Confirmar o formulário de várias: põe o lote e só então muda o limite, se a pessoa confirmou um diferente. Lote
 * recusado não mexe em nada. `erroDoLimite`: o lote entrou, mas o limite não mudou.
 */
export async function confirmarLote(
  api: { porVarias: () => Promise<ResultadoDoLote>; limite: (valor: number) => Promise<ResultadoDoAuto> },
  limiteAtual: number,
  limiteEscolhido: number
): Promise<ResultadoDoLote & { erroDoLimite?: string }> {
  const r = await api.porVarias()
  if (!r.ok || limiteEscolhido === limiteAtual) return r
  const l = await api.limite(limiteEscolhido)
  if (!l.ok) return { ...r, erroDoLimite: l.erro }
  // a contagem "X de Y rodando" do principal foi escrita antes de o limite mudar: sai, para o aviso não desmentir a coluna
  return { ...r, texto: r.texto.replace(/; \d+ de \d+ rodando\./, `; limite agora ${limiteEscolhido} ao mesmo tempo.`) }
}

export interface LoteNaColuna {
  id: string
  /** "Lote · 3 de 5 terminadas"; com erro ou cancelada, " · 1 com erro · 1 cancelada". */
  texto: string
  /** As que ainda não terminaram (na fila, começando, rodando), na ordem da fila. */
  itens: ItemDoAuto[]
  /** Há quem ainda não começou: aparece o "Tirar o lote". */
  temNaFila: boolean
}

/** A coluna mostra cada lote com tarefa em aberto como um conjunto; `soltos` são os itens fora desses conjuntos. */
export function agruparPorLote(itens: readonly ItemDoAuto[]): { lotes: LoteNaColuna[]; soltos: ItemDoAuto[] } {
  const ids = [...new Set(itens.filter((i) => i.lote && estaAberto(i)).map((i) => i.lote!.id))]
  const lotes = ids.map((id) => {
    const abertos = itens.filter((i) => i.lote?.id === id && estaAberto(i))
    const p = progressoDoLote(itens, id)!
    const comErro = p.comErro ? ` · ${p.comErro} com erro` : ''
    const canceladas = p.canceladas ? ` · ${p.canceladas} ${p.canceladas === 1 ? 'cancelada' : 'canceladas'}` : ''
    return { id, texto: `Lote · ${p.terminadas} de ${p.total} terminadas${comErro}${canceladas}`, itens: abertos, temNaFila: abertos.some((i) => i.status === 'fila') }
  })
  return { lotes, soltos: itens.filter((i) => !(estaAberto(i) && i.lote)) }
}

// ---------------------------------------------------------------- o coordenador (H19)

/** O espaço da janela com o coordenador que o principal acabou de gravar; outro espaço aberto fica como está. */
export function comCoordenador<E extends { id: string; coordenador?: string | null }>(espaco: E, espacoId: string, funcao: string | null): E {
  return espaco.id === espacoId ? { ...espaco, coordenador: funcaoDoCoordenador({ coordenador: funcao }) } : espaco
}
