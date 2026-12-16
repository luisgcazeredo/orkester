// Parte pura do painel do time (1.9.14 · D1-front): ordem das linhas, resumo de relance e tempo no estado.
// Sem React nem Electron, para a prova rodar direto no Node.
import type { MembroDoTime } from '../../../shared/api'
import type { PedidoSegurado } from '../../../shared/aprovacao'

export type GrupoDoTime = 'maestro' | 'espera' | 'trabalhando' | 'livre' | 'naoAbriu'

/** Em que grupo o membro cai. A raiz (nível 0) é sempre o Maestro; `encerrado` = ainda não abriu. */
export function grupoDe(m: Pick<MembroDoTime, 'nivel' | 'situacao'>): GrupoDoTime {
  if (m.nivel === 0) return 'maestro'
  if (m.situacao === 'pergunta') return 'espera'
  if (m.situacao === 'trabalhando') return 'trabalhando'
  if (m.situacao === 'livre') return 'livre'
  return 'naoAbriu'
}

const ORDEM: Record<GrupoDoTime, number> = { maestro: 0, espera: 1, trabalhando: 2, livre: 3, naoAbriu: 4 }

/** Maestro, espera você, trabalhando, livre, ainda não abriu. Dentro do grupo, a ordem que veio. Não altera a entrada. */
export function ordenarTime<T extends Pick<MembroDoTime, 'nivel' | 'situacao'>>(membros: readonly T[]): T[] {
  return membros
    .map((m, i) => ({ m, i }))
    .sort((a, b) => ORDEM[grupoDe(a.m)] - ORDEM[grupoDe(b.m)] || a.i - b.i)
    .map((x) => x.m)
}

export interface ResumoDoTime {
  total: number
  trabalhando: number
  espera: number
  livres: number
  naoAbriu: number
}

/** Conta todo mundo, Maestro incluso (o "Time N" do título também). */
export function resumirTime(membros: readonly Pick<MembroDoTime, 'nivel' | 'situacao'>[]): ResumoDoTime {
  const r: ResumoDoTime = { total: membros.length, trabalhando: 0, espera: 0, livres: 0, naoAbriu: 0 }
  for (const m of membros) {
    const s = m.situacao
    if (s === 'trabalhando') r.trabalhando++
    else if (s === 'pergunta') r.espera++
    else if (s === 'livre') r.livres++
    else r.naoAbriu++
  }
  return r
}

/** "1 trabalhando · 1 espera você · 1 livre"; só entram os que não são zero. Vazio se ninguém. */
export function textoDoResumo(r: ResumoDoTime): string {
  const p: string[] = []
  if (r.trabalhando) p.push(`${r.trabalhando} trabalhando`)
  if (r.espera) p.push(`${r.espera} ${r.espera === 1 ? 'espera' : 'esperam'} você`)
  if (r.livres) p.push(`${r.livres} ${r.livres === 1 ? 'livre' : 'livres'}`)
  if (r.naoAbriu) p.push(`${r.naoAbriu} ainda não ${r.naoAbriu === 1 ? 'abriu' : 'abriram'}`)
  return p.join(' · ')
}

export const PALAVRA_DO_GRUPO: Record<GrupoDoTime, string> = {
  maestro: '',
  espera: 'espera você',
  trabalhando: 'trabalhando',
  livre: 'livre',
  naoAbriu: 'ainda não abriu'
}

/** Estado em palavra de um membro (o Maestro também tem estado: vem da situação dele). */
export function palavraDoEstado(m: Pick<MembroDoTime, 'situacao'> & { dormente?: true }): string {
  if (m.dormente) return 'dormindo'
  return m.situacao === 'pergunta' ? 'espera você' : m.situacao === 'trabalhando' ? 'trabalhando' : m.situacao === 'livre' ? 'livre' : 'ainda não abriu'
}

/** Tempo no estado, curto ("42 s", "3 min", "1 h 5 min"); vazio se não se sabe. */
export function tempoNoEstado(desde: string | null | undefined, agora: number): string {
  if (!desde) return ''
  const t = Date.parse(desde)
  if (Number.isNaN(t)) return ''
  const s = Math.max(0, Math.round((agora - t) / 1000))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

/** Aviso da barra quando se escreve direto a um agente (não ao coordenador, que leva o nome real do cartão dele). */
export function avisoDaBarraDoTime(alvo: Pick<MembroDoTime, 'nivel'> | null | undefined, coordenador = 'o coordenador'): string {
  return alvo && alvo.nivel > 0 ? `(${coordenador} vê o que você mandar)` : ''
}

/** Leitura em voz alta da linha: "Designer, função X, espera você há 3 min, tarefa 365 Título, última ação…". */
export function rotuloDaLinha(m: MembroDoTime, agora: number, /** L5 (revisão do lote): "Espera você · …" no lugar do estado, como na tela */ espera?: string): string {
  const t = tempoNoEstado(m.desde, agora)
  const tarefa = m.tarefas[0]
  return [
    m.nome,
    m.funcao ? `função ${m.funcao}` : '',
    espera ?? `${palavraDoEstado(m)}${t ? ` há ${t}` : ''}`,
    tarefa ? `tarefa ${tarefa.numero}, ${tarefa.titulo}` : '',
    m.ultimaAcao ? `última ação: ${m.ultimaAcao.texto}` : ''
  ]
    .filter(Boolean)
    .join(', ')
}

/** 1.9.15: um agente pedido e ainda preso na aprovação (o painel mostra "Ainda não abriu", tracejado). */
export interface AindaNaoAbriu {
  /** o id do pedido (não há cartão ainda). */
  id: string
  nome: string
  funcao?: string
  tarefa?: { numero: number; titulo?: string }
  /** quem pediu (o Maestro ou alguém do time dele). */
  deNome: string
  /** C6: o cartão de quem pediu (para o recuo do nível dele + 1). */
  deId?: string
}

/**
 * Os pedidos de `abrir` presos (não `trocar`, time salvo nem fila Auto, que não são "um agente novo do time"), em ordem de chegada. O nome é
 * o `--nome`, senão a função, senão "Agente".
 */
export function aindaNaoAbriram(pedidos: ReadonlyArray<Pick<PedidoSegurado, 'id' | 'verbo' | 'detalhe' | 'deNome' | 'em'> & Partial<Pick<PedidoSegurado, 'deId'>>>): AindaNaoAbriu[] {
  return pedidos
    .filter((p) => p.verbo === 'abrir' && !p.detalhe.trocar && !p.detalhe.partitura && !p.detalhe.auto)
    .slice()
    .sort((a, b) => a.em.localeCompare(b.em))
    .map((p) => {
      const d = p.detalhe
      const tarefa = d.tarefa?.numero !== undefined ? { numero: d.tarefa.numero, ...(d.tarefa.titulo ? { titulo: d.tarefa.titulo } : {}) } : undefined
      const nome = d.nome || d.funcao || 'Agente'
      return { id: p.id, nome, ...(d.funcao && d.funcao !== nome ? { funcao: d.funcao } : {}), ...(tarefa ? { tarefa } : {}), deNome: p.deNome, ...(p.deId ? { deId: p.deId } : {}) }
    })
}

/** A frase da chave "Como o Maestro age" (D2.1: time = quem a conversa abriu, não as cordas). */
export const FRASE_DA_CHAVE = 'Vale na hora, para quem esta conversa abriu (e quem eles abriram), não para quem só está ligado.'

// ---------- 1.9.15 · lote de ajustes ----------

/** E1: a ajuda sob "Como … age" em 1 linha (o texto longo vai no `title`). */
export const NOTA_CURTA_DA_CHAVE = { pede: 'Pede: abrir, fechar e tarefas esperam você.', sozinho: 'Sozinho: faz e você vê.' } as const

/** E1: o texto longo da chave, no `title`. */
export function notaLongaDaChave(pede: boolean): string {
  return `${pede ? 'Abrir ou fechar agente, criar ou mover tarefa e ligar ou rodar fluxo esperam você.' : 'Faz sem perguntar (ele e o time dele); você vê tudo na conversa.'} ${FRASE_DA_CHAVE}`
}

// o que o principal anota quando a situação muda ou a ferramenta começa: com ele livre, mentem
const ACAO_EM_CURSO = new Set(['Começou a trabalhar', 'Espera sua resposta'])

/**
 * E9: livre, a linha mostra a última ação CONCLUÍDA: "Começou a trabalhar" vira "Terminou a rodada" e "Rodando X" vira
 * "Rodou X". Trabalhando ou esperando, o que veio.
 */
export function acaoNoPainel(m: Pick<MembroDoTime, 'situacao' | 'ultimaAcao'>): string {
  const t = m.ultimaAcao?.texto ?? ''
  if (m.situacao !== 'livre' || !t) return t
  if (ACAO_EM_CURSO.has(t)) return 'Terminou a rodada'
  return t.startsWith('Rodando ') ? `Rodou ${t.slice('Rodando '.length)}` : t
}

/** U4: recuo de 16 px por nível; o "↳" a partir do nível 2 (quem foi aberto por um filho). */
export function recuoDoNivel(nivel: number): { px: number; seta: boolean } {
  const n = Math.max(0, Math.floor(nivel))
  return { px: n * 16, seta: n >= 2 }
}

/**
 * U7: o subtítulo da conversa na lista é sempre "<agente> · <última fala ou estado>" (duas com o mesmo título se
 * distinguem pelo agente). Sem fala nem estado, só o agente (e a função, se for outra).
 */
export function subtituloDaConversa(c: { nome: string; funcao?: string; fala?: string; estado?: string }): string {
  const quem = c.funcao && c.funcao !== c.nome ? `${c.nome} (${c.funcao})` : c.nome
  const resto = (c.fala ?? '').trim() || (c.estado ?? '').trim()
  return resto ? `${quem} · ${resto}` : quem
}

// ---------- 1.9.16 · frente D ----------

/** D7: uma linha do painel em árvore: um membro, ou um "ainda não abriu" (pedido preso). */
export type LinhaDoPainel<M, P> = { tipo: 'membro'; m: M } | { tipo: 'pendente'; p: P }

/**
 * D7: o painel em árvore. A raiz em cima; abaixo de cada um, os filhos dele (`criadoPor`), entre irmãos na ordem de `ordenarTime`
 * (espera você, trabalhando, livre, ainda não abriu; empate = a ordem que veio). O "ainda não abriu" entra entre os filhos de quem
 * pediu (`deId`), no fim deles; o pedido de quem não está no painel vai para o fim da lista. Quem tem `criadoPor` fora do time
 * é filho da raiz. Não altera a entrada; ninguém some nem aparece duas vezes (ciclo de `criadoPor` cai no fim, na ordem).
 */
export function linhasDoPainel<M extends Pick<MembroDoTime, 'id' | 'nivel' | 'situacao'> & { criadoPor?: string }, P extends { deId?: string }>(membros: readonly M[], pendentes: readonly P[]): Array<LinhaDoPainel<M, P>> {
  const ordem = ordenarTime(membros)
  const ids = new Set(ordem.map((m) => m.id))
  const raiz = ordem.find((m) => m.nivel === 0)
  const filhosDe = new Map<string, M[]>()
  for (const m of ordem) {
    if (m === raiz) continue
    const pai = m.criadoPor && m.criadoPor !== m.id && ids.has(m.criadoPor) ? m.criadoPor : raiz?.id
    if (pai === undefined) continue
    const l = filhosDe.get(pai) ?? []
    l.push(m)
    filhosDe.set(pai, l)
  }
  const pendentesDe = new Map<string, P[]>()
  const soltos: P[] = []
  for (const p of pendentes) {
    if (p.deId && ids.has(p.deId)) pendentesDe.set(p.deId, [...(pendentesDe.get(p.deId) ?? []), p])
    else soltos.push(p)
  }
  const saida: Array<LinhaDoPainel<M, P>> = []
  const vistos = new Set<string>()
  const descer = (m: M): void => {
    if (vistos.has(m.id)) return
    vistos.add(m.id)
    saida.push({ tipo: 'membro', m })
    for (const f of filhosDe.get(m.id) ?? []) descer(f)
    for (const p of pendentesDe.get(m.id) ?? []) saida.push({ tipo: 'pendente', p })
  }
  if (raiz) descer(raiz)
  // sem raiz, ou preso num ciclo de criadoPor: no fim, na ordem de ordenarTime
  for (const m of ordem) descer(m)
  for (const p of soltos) saida.push({ tipo: 'pendente', p })
  return saida
}

/** D14: o arquivo de foto de cada cartão (pelo id e pelo nome, sem diferenciar maiúscula), via a função dele. `acharFoto` = `fotoDaFuncao(funcoes, nomeDaFuncao)`. */
export interface MapaDeFotos {
  porId: ReadonlyMap<string, string>
  porNome: ReadonlyMap<string, string>
}

export function mapaDeFotos(nos: Iterable<{ id: string; nome: string; funcao?: string }>, acharFoto: (funcao: string) => string | undefined): MapaDeFotos {
  const porId = new Map<string, string>()
  const porNome = new Map<string, string>()
  const vezes = new Map<string, number>()
  for (const n of nos) {
    const chave = n.nome.trim().toLowerCase()
    vezes.set(chave, (vezes.get(chave) ?? 0) + 1)
    const foto = n.funcao ? acharFoto(n.funcao) : undefined
    if (!foto) continue
    porId.set(n.id, foto)
    porNome.set(chave, foto)
  }
  // nome repetido (2+ cartões, com ou sem foto): pelo nome não dá para saber quem é → sem foto (1.9.17)
  for (const [chave, n] of vezes) if (n > 1) porNome.delete(chave)
  return { porId, porNome }
}

/** D14: a foto de quem tem `id` (preferido) ou, sem id, o nome (o recado que chega à raiz só traz o nome). Sem foto: undefined. */
export function fotoDoAgente(mapa: MapaDeFotos, id?: string | null, nome?: string): string | undefined {
  if (id) return mapa.porId.get(id)
  return nome ? mapa.porNome.get(nome.trim().toLowerCase()) : undefined
}

/** D4: quais pedidos da fila estão à vista: com 1, "k de n"; com 2, "k–k+1 de n" (traço U+2013). `inicio` é de 0. */
export function textoDaFila(inicio: number, aVista: number, total: number): string {
  return aVista <= 1 ? `${inicio + 1} de ${total}` : `${inicio + 1}–${inicio + aVista} de ${total}`
}
