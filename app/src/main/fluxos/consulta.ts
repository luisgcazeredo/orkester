// O nó "Consultar o Orkester" (plano-fluxos-dados §3): só leitura, só no espaço do fluxo. Puro: o mundo (kanban,
// espaço salvo, sessões abertas, notas, fluxos e execuções) chega por `FontesDaConsulta`, sempre pedido com o id do
// espaço do fluxo, e a prova roda no Node com um espaço falso. Nada aqui escreve.
//
// "um" acha uma coisa (nada, ou mais de uma no cartão pelo nome = erro do nó); "vários" devolve de 0 até `limite`
// fichas (e `total`: quantas casaram). As fichas são as de shared/fluxos/fichas.ts: nada de comando, sessão, pasta de
// disco, credencial ou tela do terminal.
import type { Coluna, Tarefa } from '../../shared/kanban'
import type { Andar, No, NoTerminal } from '../../shared/modelo'
import type { AjustesDaConsulta, FluxoGravado, Referencia, ResumoDaExecucao } from '../../shared/fluxos/tipos'
import type { CartaoDoQuadro, EstadoDoAgente, FichaDeAgente, NoDoAgente } from '../../shared/fluxos/fichas'
import type { ResultadoDaConsulta } from '../../shared/fluxos/executor'
import type { AgenteAchado } from './agente'
// Node executa as provas TypeScript diretamente e precisa da extensão nestes imports de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { fichaDeAgente, fichaDeAndar, fichaDeCartao, fichaDeColuna, fichaDeEspaco, fichaDeExecucao, fichaDeFluxo, fichaDeTarefa, NOME_DO_TERREO } from '../../shared/fluxos/fichas.ts'
// @ts-expect-error idem
import { MAX_EXECUCOES_DA_CONSULTA, REF_COORDENADOR, REF_FUNCAO } from '../../shared/fluxos/nos.ts'
// @ts-expect-error idem
import { agenteDoFluxo, CARTAO_QUE_SUMIU } from './alcance.ts'
// @ts-expect-error idem
import { alcanceParaPreferir } from './agente.ts'
// @ts-expect-error idem
import { nomeNoCabecalho } from '../../shared/automacoes.ts'
// @ts-expect-error idem
import { planosComTerminais } from '../../shared/planos.ts'

/** O espaço salvo, no que a consulta lê (o arquivo: o que acabou de mudar na tela pode levar uns segundos). */
export interface EspacoDaConsulta {
  id: string
  nome: string
  nos: readonly No[]
  andares: readonly (Pick<Andar, 'id' | 'nome' | 'status'> & { git: { ramo: string } | null; nos: readonly No[] })[]
  /** 1.9.14: o plano escondido das conversas só no Chat (sem andar, sem desenho): os agentes dele também são do espaço. */
  fora?: { nos: readonly No[] }
}

/** Um cartão de agente aberto agora no espaço (as sessões, ao vivo). */
export interface AgenteAberto {
  no: NoDoAgente
  situacao: Exclude<EstadoDoAgente, 'fechado'>
  fila: number
}

export interface FontesDaConsulta {
  kanban(espacoId: string): { colunas: readonly Coluna[]; tarefas: readonly Tarefa[] }
  espaco(espacoId: string): EspacoDaConsulta | null
  /** Só chamado quando o recurso é agente (lê a tela de cada um). */
  abertos(espacoId: string): Promise<AgenteAberto[]> | AgenteAberto[]
  /** O texto do post-it (arquivo em `notas/` do espaço); vazio se não houver. */
  textoDaNota(espacoId: string, arquivo: string): string
  fluxos(espacoId: string): { fluxos: readonly FluxoGravado[]; pastas: readonly { id: string; nome: string }[]; ultimas: Readonly<Record<string, ResumoDaExecucao>> }
  execucoes(espacoId: string, fluxoId: string, limite: number): ResumoDaExecucao[]
  /** O coordenador vivo do espaço agora. */
  maestro(espacoId: string): string | undefined
  /**
   * Quem é o agente de uma referência agora, ou o porquê de não haver ninguém: a regra única de main/fluxos/agente.ts
   * (função, coordenador, espaço sem coordenador). Ausente: só o `maestro` acima, e função nenhuma.
   */
  agente?(espacoId: string, ref: Referencia, preferir?: ReadonlySet<string>): AgenteAchado
  /** Todos os cartões de uma referência agora (a função traz todos os vivos dela). Ausente: só o `agente` acima. */
  todos?(espacoId: string, ref: Referencia): string[]
  /** "criado pelo usuário"… (main/fluxos/autoria.ts). */
  autoria(f: FluxoGravado): string
  /** Os ids ligados ao agente agora (cordas e os que ele abriu); `null` = sem sessão aberta neste espaço. */
  alcanceDe(espacoId: string, agente: string): ReadonlySet<string> | null
}

const normalizar = (t: string): string =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ')
    .trim()
const contem = (onde: string, procurado: string): boolean => normalizar(onde).includes(normalizar(procurado))

class ErroDaConsulta extends Error {}

/** O cartão de agora de uma referência de agente (função, coordenador ou o próprio id), ou o porquê de não haver ninguém. */
function acharNaConsulta(f: FontesDaConsulta, espacoId: string, ref: Referencia, preferir?: ReadonlySet<string>): AgenteAchado {
  if (f.agente) return f.agente(espacoId, ref, preferir)
  if (ref.id === REF_COORDENADOR) {
    const id = f.maestro(espacoId)
    return id ? { id } : { sem: 'não há coordenador aberto neste espaço' }
  }
  if (ref.id === REF_FUNCAO) return { sem: `nenhum agente com a função "${nomeNoCabecalho(ref.nome)}" aberto neste espaço` }
  return ref.id ? { id: ref.id } : { sem: 'escolha o agente no nó' }
}
/** Os ids do responsável do filtro de tarefas: da função, todos os agentes dela (D2); do resto, o de sempre. */
const idsDoResponsavel = (f: FontesDaConsulta, espacoId: string, ref: Referencia): string[] => {
  if (ref.id === REF_FUNCAO && f.todos) return f.todos(espacoId, ref)
  const r = acharNaConsulta(f, espacoId, ref)
  return 'id' in r ? [r.id] : []
}

/** O que a consulta enxerga de um plano: `andar` null = térreo ou `fora`; `fora` marca as conversas só no Chat (1.9.14). */
type PlanoDaConsulta = { andar: EspacoDaConsulta['andares'][number] | null; nos: readonly No[]; fora?: true }

/** Os planos do espaço (térreo, andares e `fora`, pelo helper único), térreo primeiro. */
function planos(e: EspacoDaConsulta): PlanoDaConsulta[] {
  type P = { nos: readonly No[] }
  return planosComTerminais<P>(e as unknown as P & { andares?: readonly P[]; fora?: P }).map((p): PlanoDaConsulta => {
    if ((p as unknown) === e) return { andar: null, nos: e.nos }
    if (e.fora && (p as unknown) === e.fora) return { andar: null, nos: p.nos, fora: true }
    return { andar: p as unknown as EspacoDaConsulta['andares'][number], nos: p.nos }
  })
}

/** Os agentes do espaço: os cartões de terminal do arquivo (abertos com a situação de agora, os outros "fechado") e os abertos que o arquivo ainda não tem. */
async function agentesDo(f: FontesDaConsulta, espacoId: string): Promise<(FichaDeAgente & { fora?: true })[]> {
  const abertos = new Map((await f.abertos(espacoId)).map((a) => [a.no.id, a]))
  const { tarefas } = f.kanban(espacoId)
  const espaco = f.espaco(espacoId)
  const saida: (FichaDeAgente & { fora?: true })[] = []
  const vistos = new Set<string>()
  for (const { andar, nos, fora } of espaco ? planos(espaco) : []) {
    for (const no of nos) {
      if (no.tipo !== 'terminal' || vistos.has(no.id)) continue
      vistos.add(no.id)
      const aberto = abertos.get(no.id)
      const ficha = fichaDeAgente({ no: aberto?.no ?? (no as NoTerminal), situacao: aberto?.situacao, fila: aberto?.fila, andar, tarefas })
      saida.push(fora ? { ...ficha, fora: true } : ficha)
    }
  }
  for (const a of abertos.values()) {
    if (!vistos.has(a.no.id)) saida.push(fichaDeAgente({ no: a.no, situacao: a.situacao, fila: a.fila, tarefas }))
  }
  return saida
}

function cartoesDo(f: FontesDaConsulta, espacoId: string) {
  const espaco = f.espaco(espacoId)
  return (espaco ? planos(espaco) : []).flatMap(({ andar, nos }) =>
    nos.filter((n): n is CartaoDoQuadro => n.tipo !== 'terminal').map((n) => fichaDeCartao(n, andar, n.tipo === 'postit' ? f.textoDaNota(espacoId, n.arquivo) : undefined))
  )
}

/** O fluxo pelo nome (vazio = o deste nó), no espaço do fluxo. */
function acharFluxo(lista: readonly FluxoGravado[], nome: string | undefined, este: FluxoGravado): FluxoGravado {
  if (!nome?.trim()) return lista.find((x) => x.id === este.id) ?? este
  const achado = lista.filter((x) => normalizar(x.nome) === normalizar(nome))
  if (!achado.length) throw new ErroDaConsulta(`o fluxo "${nome}" não existe neste espaço`)
  return achado[0]
}

const varios = (fichas: readonly object[], limite: number): ResultadoDaConsulta => ({ itens: fichas.slice(0, limite) as Record<string, unknown>[], total: fichas.length })
const um = (ficha: object): ResultadoDaConsulta => ({ itens: [ficha as Record<string, unknown>], total: 1 })

/**
 * A consulta de um item (os ajustes já resolvidos para ele). Erro do nó = lança. `fluxo`: o fluxo que roda (o "este"
 * de fluxo e de execução). O espaço é sempre o do fluxo.
 */
export async function consultar(f: FontesDaConsulta, espacoId: string, fluxo: FluxoGravado, a: AjustesDaConsulta): Promise<ResultadoDaConsulta> {
  switch (a.recurso) {
    case 'tarefa': {
      const { colunas, tarefas } = f.kanban(espacoId)
      if (a.operacao === 'um') {
        const n = Number(String(a.numero ?? '').trim().replace(/^#/, ''))
        if (!Number.isInteger(n) || n < 1) throw new ErroDaConsulta(`número de tarefa inválido: "${a.numero ?? ''}"`)
        const t = tarefas.find((x) => x.numero === n)
        if (!t) throw new ErroDaConsulta(`a tarefa #${n} não existe neste espaço`)
        return um(fichaDeTarefa(t, colunas))
      }
      const responsaveis = a.responsavel ? idsDoResponsavel(f, espacoId, a.responsavel) : undefined
      if (a.responsavel && !responsaveis?.length) return varios([], a.limite)
      const achadas = tarefas
        .filter((t) => a.concluidas || t.concluidaEm === undefined)
        .filter((t) => !a.coluna || t.coluna === a.coluna.id)
        .filter((t) => !a.etiqueta || t.etiquetas.some((e) => normalizar(e) === normalizar(a.etiqueta!)))
        .filter((t) => !responsaveis || t.trabalhando.some((p) => responsaveis.includes(p.id)))
        .filter((t) => !a.contem || contem(t.titulo, a.contem) || contem(t.descricao, a.contem))
        .sort((x, y) => y.numero - x.numero)
      return varios(
        achadas.map((t) => fichaDeTarefa(t, colunas)),
        a.limite
      )
    }
    case 'coluna': {
      const { colunas, tarefas } = f.kanban(espacoId)
      if (a.operacao === 'um') {
        const c = colunas.find((x) => x.id === a.coluna?.id)
        if (!c) throw new ErroDaConsulta(`a coluna "${a.coluna?.nome ?? ''}" não existe mais no kanban`)
        return um(fichaDeColuna(c, tarefas))
      }
      return varios(
        colunas.map((c) => fichaDeColuna(c, tarefas)),
        a.limite
      )
    }
    case 'agente': {
      const todos = await agentesDo(f, espacoId)
      if (a.operacao === 'um') {
        if (!a.agente) throw new ErroDaConsulta('diga o agente')
        // fluxo de agente: "o agente com a função X" escolhe primeiro entre os que o autor alcança (D2)
        const autorDoFluxo = agenteDoFluxo(fluxo)
        const preferir = alcanceParaPreferir(autorDoFluxo, autorDoFluxo ? f.alcanceDe(espacoId, autorDoFluxo) : null)
        const achou = acharNaConsulta(f, espacoId, a.agente, preferir)
        if (!('id' in achou)) throw new ErroDaConsulta(achou.sem)
        const id = achou.id
        const achado = todos.find((x) => x.id === id)
        if (!achado) throw new ErroDaConsulta(`o agente "${a.agente?.nome ?? id}" não está neste espaço`)
        return um(achado)
      }
      // fluxo feito ou editado por agente: só quem o `ork` do autor alcança, conferido agora (1.9.8)
      const autor = agenteDoFluxo(fluxo)
      let alcance: ReadonlySet<string> | undefined
      if (autor) {
        const ligados = f.alcanceDe(espacoId, autor)
        if (!ligados) throw new ErroDaConsulta(`o agente que fez este fluxo ("${nomeNoCabecalho(todos.find((x) => x.id === autor)?.nome ?? fluxo.editadoPor?.nome ?? fluxo.criadoPor?.nome ?? CARTAO_QUE_SUMIU)}") está sem sessão aberta: não dá para saber quem ele alcança`)
        alcance = ligados
      }
      return varios(
        todos.filter((x) => (!alcance || x.id === autor || alcance.has(x.id)) && (!a.tipo || x.tipo === a.tipo) && (!a.estado || x.estado === a.estado) && (!a.funcao || normalizar(x.funcao) === normalizar(a.funcao))),
        a.limite
      )
    }
    case 'cartao': {
      const todos = cartoesDo(f, espacoId)
      if (a.operacao === 'um') {
        const nome = a.nome ?? ''
        const achados = todos.filter((c) => normalizar(c.nome) === normalizar(nome))
        if (!achados.length) throw new ErroDaConsulta(`nenhum cartão se chama "${nome}" neste espaço`)
        if (achados.length > 1) throw new ErroDaConsulta(`${achados.length} cartões se chamam "${nome}": use "vários" com outro filtro`)
        return um(achados[0])
      }
      return varios(
        todos.filter((c) => (!a.tipo || c.tipo === a.tipo) && (!a.andar || normalizar(c.andar.nome) === normalizar(a.andar)) && (!a.contem || contem(c.nome, a.contem) || contem(c.texto, a.contem))),
        a.limite
      )
    }
    case 'andar': {
      const espaco = f.espaco(espacoId)
      const todos = espaco ? planos(espaco).map(({ andar, nos }) => fichaDeAndar(andar, nos.length)) : [fichaDeAndar(null, 0)]
      if (a.operacao === 'um') {
        const achado = todos.find((x) => normalizar(x.nome) === normalizar(a.nome ?? ''))
        if (!achado) throw new ErroDaConsulta(`o andar "${a.nome ?? ''}" não existe neste espaço (o de baixo se chama "${NOME_DO_TERREO}")`)
        return um(achado)
      }
      return varios(todos, a.limite)
    }
    case 'espaco':
      return um(fichaDeEspaco({ id: espacoId, nome: f.espaco(espacoId)?.nome ?? '' }))
    case 'fluxo': {
      const l = f.fluxos(espacoId)
      const ficha = (x: FluxoGravado) => fichaDeFluxo(x, { pastas: l.pastas, autoria: f.autoria(x), ultima: l.ultimas[x.id] ?? null })
      if (a.operacao === 'um') return um(ficha(acharFluxo(l.fluxos, a.nome, fluxo)))
      return varios(
        l.fluxos.filter((x) => !a.ligados || x.ligado).map(ficha),
        a.limite
      )
    }
    case 'execucao': {
      const alvo = acharFluxo(f.fluxos(espacoId).fluxos, a.fluxo, fluxo)
      const limite = Math.min(a.limite, MAX_EXECUCOES_DA_CONSULTA)
      const lista = f.execucoes(espacoId, alvo.id, limite)
      return varios(
        lista.map((r) => fichaDeExecucao(r, alvo)),
        limite
      )
    }
  }
}
