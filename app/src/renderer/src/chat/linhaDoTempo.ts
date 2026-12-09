// A conversa do chat (1.9.13, frente D): puro, sem React e sem Electron. Junta os eventos normalizados que o
// processo principal manda (`EventoDoChat`) num modelo que a tela desenha, e tem as contas de texto da tela
// (verbos das ações, resumo do grupo, linhas do diff). Desenho: `.contexto/1913-chat-design.md`.
import type { EventoDoChat, ItemDoRetrato, ModoDePermissao, PedidoDePermissao, ResultadoDaRodada } from '../../../shared/chat'

// ---------- o modelo ----------

export type EstadoDaAcao = 'rodando' | 'feita' | 'erro' | 'espera' | 'aceita' | 'rejeitada'

export interface Acao {
  id: string
  nome: string
  entrada: Record<string, unknown>
  estado: EstadoDaAcao
  /** Texto do resultado (saída do comando, erro). */
  saida?: string
  /** Nota do usuário numa rejeição. */
  nota?: string
  inicio: number
  fim?: number
  /** Ação de um subagente: a linha dela fica dentro do grupo dele (aqui só marcamos). */
  pai?: string
  /** TodoWrite e afins: não entram no grupo (a faixa da lista cuida). */
  oculta?: boolean
}

/** Veio de rodada feita no terminal (lida do .jsonl do Claude): a tela agrupa em "── do terminal · N mensagens ──". */
interface DoTerminal {
  doTerminal?: true
  /** Veio do retrato ao ligar a conversa: o `em` é a hora em que a tela abriu, não a da mensagem (a hora não se mostra). */
  deRetrato?: true
}

export type Entrada = DoTerminal &
  (
    | { tipo: 'usuario'; texto: string; de?: string; /** 1.9.14: "Você → <para>": escrito direto a um agente do time. */ para?: string; /** 1.9.14: avisos do Orkester que foram junto com a mensagem, já tirados do texto (a tela os desenha à parte). */ aviso?: string; em: number }
    | { tipo: 'texto'; texto: string; em: number }
    | { tipo: 'pensamento'; texto: string; em: number }
    | { tipo: 'acao'; acao: Acao }
    | { tipo: 'aviso'; texto: string; grave: boolean; em: number }
    | { tipo: 'fim'; resultado: ResultadoDaRodada; erro?: string; duracaoMs?: number; em: number }
  )

/** O código sendo escrito agora (acumulador do `input_json_delta`, já extraído pelo processo principal). */
export interface AoVivo {
  id: string
  nome: string
  arquivo?: string
  conteudo?: string
  antigo?: string
  comando?: string
  bytes: number
}

export interface TarefaDaLista {
  texto: string
  estado: 'pendente' | 'andando' | 'feita'
}

export interface ModeloDaConversa {
  entradas: Entrada[]
  /** Fala em construção (`texto-delta`), ainda sem a mensagem completa. */
  parcial?: { bloco: number; texto: string }
  aoVivo?: AoVivo
  tarefas: TarefaDaLista[]
  /** Quando a rodada aberta começou (ms). Sem ela, nada roda. */
  rodandoDesde?: number
  /** Deu `fim` e ninguém viu: ponto de "não lida". */
  chegouFim: number
}

export const MODELO_VAZIO: ModeloDaConversa = { entradas: [], tarefas: [], chegouFim: 0 }

const TETO_DE_ENTRADAS = 4000

const FERRAMENTAS_DE_EDICAO = ['Edit', 'MultiEdit', 'Write', 'NotebookEdit']
const FERRAMENTAS_DE_COMANDO = ['Bash', 'PowerShell']
const ehEdicao = (nome: string): boolean => FERRAMENTAS_DE_EDICAO.includes(nome)
const ehComando = (nome: string): boolean => FERRAMENTAS_DE_COMANDO.includes(nome)
/** TodoWrite (a faixa da lista cuida) e ToolSearch (carrega ferramenta; nome interno que não diz nada ao usuário) não entram nos grupos. */
const ehOcultaPorNome = (nome: string): boolean => nome === 'TodoWrite' || nome === 'ToolSearch'

function texto(x: unknown): string {
  return typeof x === 'string' ? x : ''
}

function acharAcao(entradas: Entrada[], id: string): Acao | undefined {
  for (let i = entradas.length - 1; i >= 0; i--) {
    const e = entradas[i]
    if (e.tipo === 'acao' && e.acao.id === id) return e.acao
  }
  return undefined
}

/** Troca uma ação por uma cópia mudada, sem tocar nas outras entradas. */
function mudarAcao(entradas: Entrada[], id: string, mudar: (a: Acao) => Acao): Entrada[] {
  for (let i = entradas.length - 1; i >= 0; i--) {
    const e = entradas[i]
    if (e.tipo === 'acao' && e.acao.id === id) {
      const copia = entradas.slice()
      copia[i] = { tipo: 'acao', acao: mudar(e.acao) }
      return copia
    }
  }
  return entradas
}

function tarefasDe(entrada: Record<string, unknown>): TarefaDaLista[] | null {
  const lista = entrada.todos
  if (!Array.isArray(lista)) return null
  return lista.flatMap((t) => {
    if (!t || typeof t !== 'object') return []
    const o = t as Record<string, unknown>
    const estado = o.status === 'completed' ? 'feita' : o.status === 'in_progress' ? 'andando' : 'pendente'
    const t1 = estado === 'andando' ? texto(o.activeForm) || texto(o.content) : texto(o.content)
    return t1 ? [{ texto: t1, estado } as TarefaDaLista] : []
  })
}

/** Põe um evento no modelo. Puro: devolve um modelo novo (as listas só são copiadas onde mudam). */
export function aplicar(m: ModeloDaConversa, ev: EventoDoChat, agora: number): ModeloDaConversa {
  const corta = (entradas: Entrada[]): Entrada[] => (entradas.length > TETO_DE_ENTRADAS ? entradas.slice(-TETO_DE_ENTRADAS) : entradas)
  switch (ev.tipo) {
    case 'usuario':
      return { ...m, entradas: corta([...m.entradas, { tipo: 'usuario', texto: ev.texto, de: ev.de, ...(ev.para ? { para: ev.para } : {}), ...(ev.aviso ? { aviso: ev.aviso } : {}), em: agora }]), parcial: undefined, ...(ev.para ? { rodandoDesde: m.rodandoDesde } : { rodandoDesde: agora }), tarefas: m.tarefas }
    case 'texto-delta': {
      const antes = m.parcial && m.parcial.bloco === ev.bloco ? m.parcial.texto : ''
      return { ...m, parcial: { bloco: ev.bloco, texto: antes + ev.texto }, rodandoDesde: m.rodandoDesde ?? agora }
    }
    case 'texto': {
      const ultima = m.entradas[m.entradas.length - 1]
      if (ultima?.tipo === 'texto' && ultima.texto === ev.texto) return { ...m, parcial: undefined }
      return { ...m, entradas: corta([...m.entradas, { tipo: 'texto', texto: ev.texto, em: agora }]), parcial: undefined, rodandoDesde: m.rodandoDesde ?? agora }
    }
    case 'pensamento': {
      const ultima = m.entradas[m.entradas.length - 1]
      if (ultima?.tipo === 'pensamento') {
        const copia = m.entradas.slice()
        copia[copia.length - 1] = { ...ultima, texto: ultima.texto + ev.texto }
        return { ...m, entradas: copia }
      }
      return { ...m, entradas: corta([...m.entradas, { tipo: 'pensamento', texto: ev.texto, em: agora }]), rodandoDesde: m.rodandoDesde ?? agora }
    }
    case 'ferramenta-inicio': {
      if (acharAcao(m.entradas, ev.id)) return m
      const acao: Acao = { id: ev.id, nome: ev.nome, entrada: {}, estado: 'rodando', inicio: agora, oculta: ehOcultaPorNome(ev.nome) }
      return { ...m, entradas: corta([...m.entradas, { tipo: 'acao', acao }]), rodandoDesde: m.rodandoDesde ?? agora }
    }
    case 'ao-vivo':
      return {
        ...m,
        aoVivo: { id: ev.id, nome: ev.nome, arquivo: ev.arquivo, conteudo: ev.conteudo, antigo: ev.antigo, comando: ev.comando, bytes: ev.bytes },
        rodandoDesde: m.rodandoDesde ?? agora
      }
    case 'ferramenta': {
      const tarefas = ev.nome === 'TodoWrite' ? tarefasDe(ev.entrada) ?? m.tarefas : m.tarefas
      const aoVivo = m.aoVivo && m.aoVivo.id === ev.id ? undefined : m.aoVivo
      if (acharAcao(m.entradas, ev.id)) {
        return { ...m, aoVivo, tarefas, entradas: mudarAcao(m.entradas, ev.id, (a) => ({ ...a, nome: ev.nome, entrada: ev.entrada, pai: ev.pai ?? a.pai })) }
      }
      const acao: Acao = { id: ev.id, nome: ev.nome, entrada: ev.entrada, estado: 'rodando', inicio: agora, pai: ev.pai, oculta: ehOcultaPorNome(ev.nome) }
      return { ...m, aoVivo, tarefas, entradas: corta([...m.entradas, { tipo: 'acao', acao }]), rodandoDesde: m.rodandoDesde ?? agora }
    }
    case 'resultado':
      return {
        ...m,
        entradas: mudarAcao(m.entradas, ev.id, (a) =>
          // um pedido negado já marcou `rejeitada`: o resultado de erro que vem junto não apaga isso; um aceito por você continua "aceito" (a linha "✓ … aceito por você")
          a.estado === 'rejeitada' ? { ...a, saida: ev.texto, fim: agora } : { ...a, estado: ev.erro ? 'erro' : a.estado === 'aceita' ? 'aceita' : 'feita', saida: ev.texto, fim: agora }
        )
      }
    case 'permissao':
      return { ...m, entradas: mudarAcao(m.entradas, ev.pedido.usoId, (a) => ({ ...a, estado: 'espera', entrada: Object.keys(a.entrada).length ? a.entrada : ev.pedido.entrada })) }
    case 'permissao-resolvida':
      return {
        ...m,
        aoVivo: m.aoVivo && m.aoVivo.id === ev.usoId ? undefined : m.aoVivo,
        entradas: mudarAcao(m.entradas, ev.usoId, (a) => ({ ...a, estado: ev.aceita ? 'aceita' : 'rejeitada', nota: ev.nota, fim: a.fim ?? agora }))
      }
    case 'fim': {
      // ação que ficou "rodando" (rodada interrompida) deixa de rodar
      const entradas = m.entradas.map((e): Entrada => (e.tipo === 'acao' && (e.acao.estado === 'rodando' || e.acao.estado === 'espera') ? { tipo: 'acao', acao: { ...e.acao, estado: ev.resultado === 'ok' ? 'feita' : 'erro', fim: agora } } : e))
      // a fala cortada de uma rodada interrompida FICA (E0.7)
      if (m.parcial?.texto.trim()) entradas.push({ tipo: 'texto', texto: m.parcial.texto, em: agora })
      entradas.push({ tipo: 'fim', resultado: ev.resultado, erro: ev.erro, duracaoMs: ev.duracaoMs ?? (m.rodandoDesde ? agora - m.rodandoDesde : undefined), em: agora })
      return { ...m, entradas: corta(entradas), parcial: undefined, aoVivo: undefined, rodandoDesde: undefined, chegouFim: m.chegouFim + 1 }
    }
    case 'aviso':
      return { ...m, entradas: corta([...m.entradas, { tipo: 'aviso', texto: ev.texto, grave: !!ev.grave, em: agora }]) }
    case 'iniciou':
    case 'modo':
    case 'estado':
      return m
  }
}

export function aplicarTodos(eventos: EventoDoChat[], agora: number): ModeloDaConversa {
  let m = MODELO_VAZIO
  for (const e of eventos) m = aplicar(m, e, agora)
  return m
}

/** O retrato que o principal manda ao ligar: eventos em ordem; os que vieram do terminal ficam marcados. */
export function aplicarItens(itens: ItemDoRetrato[], agora: number): ModeloDaConversa {
  let m = MODELO_VAZIO
  let n = 0
  for (const item of itens) {
    const antes = m.entradas.length
    // `em` próprio por item: a chave React de cada rodada (e a ordem) não se repete (L1)
    m = aplicar(m, item.evento, agora + n++)
    if (m.entradas.length > antes) {
      const entradas = m.entradas.slice()
      for (let i = antes; i < entradas.length; i++) entradas[i] = { ...entradas[i], deRetrato: true, ...(item.doTerminal ? { doTerminal: true } : {}) } as Entrada
      m = { ...m, entradas }
    }
  }
  return m
}

// ---------- rodadas ----------

export interface Rodada {
  /** A rodada inteira veio do terminal. */
  doTerminal?: boolean
  usuario?: Extract<Entrada, { tipo: 'usuario' }>
  corpo: Entrada[]
  fim?: Extract<Entrada, { tipo: 'fim' }>
  /** A última da lista e sem `fim`: ainda pode estar trabalhando (quem diz é o estado do app). */
  aberta: boolean
}

const mesmaRodada = (a: Rodada, b: Rodada): boolean => a.fim === b.fim && a.aberta === b.aberta && a.doTerminal === b.doTerminal && a.corpo.length === b.corpo.length && a.corpo.every((e, i) => e === b.corpo[i])

/**
 * Corta a lista de entradas em rodadas: cada mensagem do usuário abre uma; o `fim` fecha.
 * `anteriores` (M5): a rodada que não mudou volta como o MESMO objeto, e a tela só refaz a última.
 */
export function rodadasDe(entradas: Entrada[], anteriores: readonly Rodada[] = []): Rodada[] {
  const rodadas: Rodada[] = []
  let atual: Rodada | null = null
  for (const e of entradas) {
    if (e.tipo === 'usuario') {
      atual = { usuario: e, corpo: [], aberta: true, doTerminal: !!e.doTerminal }
      rodadas.push(atual)
      continue
    }
    if (!atual || atual.fim) {
      // fala sem mensagem do usuário antes (retomada, aviso): rodada sem cabeça
      atual = { corpo: [], aberta: true, doTerminal: !!e.doTerminal }
      rodadas.push(atual)
    }
    if (e.tipo === 'fim') {
      atual.fim = e
      atual.aberta = false
    } else atual.corpo.push(e)
  }
  if (!anteriores.length) return rodadas
  const cabeca = (r: Rodada): Entrada | undefined => r.usuario ?? r.corpo[0] ?? r.fim
  const porCabeca = new Map<Entrada, Rodada>()
  for (const r of anteriores) {
    const c = cabeca(r)
    if (c) porCabeca.set(c, r)
  }
  return rodadas.map((r) => {
    const antes = porCabeca.get(cabeca(r) as Entrada)
    return antes && mesmaRodada(antes, r) ? antes : r
  })
}

/** Um grupo: as ações/pensamentos seguidos entre duas falas. */
export interface Grupo {
  tipo: 'grupo'
  itens: Array<Extract<Entrada, { tipo: 'acao' | 'pensamento' }>>
}
export type PedacoDaRodada = Extract<Entrada, { tipo: 'texto' | 'aviso' }> | Grupo

/** Junta ações e pensamentos seguidos em grupos. Ação oculta (TodoWrite) some; pedido em espera não entra no grupo. */
export function agrupar(corpo: Entrada[], ocultarId?: string): PedacoDaRodada[] {
  const saida: PedacoDaRodada[] = []
  for (const e of corpo) {
    if (e.tipo === 'texto' || e.tipo === 'aviso') {
      saida.push(e)
      continue
    }
    if (e.tipo === 'acao' && (e.acao.oculta || e.acao.estado === 'espera' || e.acao.id === ocultarId)) continue
    if (e.tipo !== 'acao' && e.tipo !== 'pensamento') continue
    const ultimo = saida[saida.length - 1]
    if (ultimo && 'itens' in ultimo) ultimo.itens.push(e)
    else saida.push({ tipo: 'grupo', itens: [e] })
  }
  return saida
}

/** Acaba a rodada recolhida: só a última fala fica à mostra; o resto entra no cabeçalho do trabalho. */
export function recolherRodada(r: Rodada): { trabalho: PedacoDaRodada[]; resposta?: Extract<Entrada, { tipo: 'texto' }>; avisos: Array<Extract<Entrada, { tipo: 'aviso' }>> } {
  const avisos = r.corpo.filter((e): e is Extract<Entrada, { tipo: 'aviso' }> => e.tipo === 'aviso')
  let ultimo = -1
  r.corpo.forEach((e, i) => {
    if (e.tipo === 'texto') ultimo = i
  })
  const resposta = ultimo >= 0 ? (r.corpo[ultimo] as Extract<Entrada, { tipo: 'texto' }>) : undefined
  // a fala só é "a resposta" se nenhuma ação veio depois dela
  const acaoDepois = ultimo >= 0 && r.corpo.slice(ultimo + 1).some((e) => e.tipo === 'acao' && !e.acao.oculta)
  const trabalhoBruto = r.corpo.filter((e, i) => e.tipo !== 'aviso' && !(i === ultimo && !acaoDepois))
  return { trabalho: agrupar(trabalhoBruto), resposta: acaoDepois ? undefined : resposta, avisos }
}

// ---------- texto das ações ----------

export type TipoDeAcao = 'leu' | 'buscou' | 'rodou' | 'editou' | 'web' | 'subagente' | 'usou' | 'plano'

export function tipoDe(nome: string): TipoDeAcao {
  if (nome === 'Read') return 'leu'
  if (nome === 'Grep' || nome === 'Glob') return 'buscou'
  if (ehComando(nome)) return 'rodou'
  if (ehEdicao(nome)) return 'editou'
  if (nome === 'WebFetch' || nome === 'WebSearch') return 'web'
  if (nome === 'Task' || nome === 'Agent') return 'subagente'
  return 'usou'
}

/** G1: o arquivo interno onde o Claude grava o plano (`~/.claude/plans/<nome-gerado>.md`) não é "arquivo editado": é "o plano". */
export const ehArquivoDoPlano = (caminho: string): boolean => /[\\/]\.claude[\\/]plans[\\/]/.test(caminho)

/** Como `tipoDe`, mas olhando o arquivo: a gravação do plano é do tipo `plano`. */
export const tipoDaAcao = (a: Pick<Acao, 'nome' | 'entrada'>): TipoDeAcao => (ehEdicao(a.nome) && ehArquivoDoPlano(arquivoDaAcao(a)) ? 'plano' : tipoDe(a.nome))

export function nomeDoArquivo(caminho: string): string {
  const partes = caminho.split(/[\\/]/).filter(Boolean)
  return partes[partes.length - 1] ?? caminho
}

function linhasDe(t: string): string[] {
  if (!t) return []
  const l = t.replace(/\r\n/g, '\n').split('\n')
  if (l[l.length - 1] === '') l.pop()
  return l
}
export const contarLinhas = (t: string): number => linhasDe(t).length

export interface LinhaDoDiff {
  /** `@` = cabeçalho de trecho (`@@ -a,b +c,d @@`), só nos diffs que o principal calcula (cartão da frente B). */
  sinal: '+' | '-' | ' ' | '@'
  texto: string
}

/** As linhas do diff que o principal montou (contra o arquivo de hoje) no formato da tela. */
export const linhasDoCartao = (linhas: ReadonlyArray<{ t: ' ' | '+' | '-' | '@'; texto: string }>): LinhaDoDiff[] => linhas.map((l) => ({ sinal: l.t, texto: l.texto }))

/** O que mudou numa edição, só pelo pedido (sem ler o arquivo): o que sai em `-`, o que entra em `+`. */
export function linhasDoDiff(nome: string, entrada: Record<string, unknown>): LinhaDoDiff[] {
  const sai = (t: unknown): LinhaDoDiff[] => linhasDe(texto(t)).map((l) => ({ sinal: '-', texto: l }))
  const entra = (t: unknown): LinhaDoDiff[] => linhasDe(texto(t)).map((l) => ({ sinal: '+', texto: l }))
  if (nome === 'Write') return entra(entrada.content)
  if (nome === 'Edit') return [...sai(entrada.old_string), ...entra(entrada.new_string)]
  if (nome === 'MultiEdit') {
    const edicoes = Array.isArray(entrada.edits) ? entrada.edits : []
    return edicoes.flatMap((e) => {
      const o = (e ?? {}) as Record<string, unknown>
      return [...sai(o.old_string), ...entra(o.new_string)]
    })
  }
  if (nome === 'NotebookEdit') return entra(entrada.new_source)
  return []
}

export function maisMenos(linhas: LinhaDoDiff[]): { mais: number; menos: number } {
  let mais = 0
  let menos = 0
  for (const l of linhas) {
    if (l.sinal === '+') mais++
    else if (l.sinal === '-') menos++
  }
  return { mais, menos }
}

export const rotuloDeMaisMenos = (mm: { mais: number; menos: number }): string => `+${mm.mais}${mm.menos ? ` −${mm.menos}` : ''}`

export function arquivoDaAcao(a: Pick<Acao, 'nome' | 'entrada'>): string {
  const e = a.entrada
  return texto(e.file_path) || texto(e.notebook_path) || texto(e.path)
}

function curto(t: string, max: number): string {
  const um = t.replace(/\s+/g, ' ').trim()
  return um.length > max ? `${um.slice(0, max - 1)}…` : um
}

function hostDe(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return curto(url, 40)
  }
}

export interface DescricaoDaAcao {
  /** Frase pronta: "Leu login.ts", "Rodando npm test…". */
  frase: string
  /** Pedaço fino à direita: "+40 −8", "14 s", "código 2". */
  fino?: string
}

export function duracaoCurta(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  const r = s % 60
  if (m < 60) return r ? `${m} min ${r} s` : `${m} min`
  const h = Math.floor(m / 60)
  return `${h} h ${m % 60} min`
}

/** Verbo no presente contínuo enquanto roda e no passado ao terminar (tabela do §2.2 do desenho). */
export function descreverAcao(a: Acao, agora?: number): DescricaoDaAcao {
  const rodando = a.estado === 'rodando' || a.estado === 'espera'
  const e = a.entrada
  const alvo = arquivoDaAcao(a)
  const arq = alvo ? nomeDoArquivo(alvo) : ''
  const tempo = a.fim !== undefined ? duracaoCurta(a.fim - a.inicio) : agora !== undefined ? duracaoCurta(agora - a.inicio) : undefined
  switch (tipoDaAcao(a)) {
    case 'plano':
      return { frase: rodando ? 'Escrevendo o plano…' : 'Escreveu o plano' }
    case 'leu':
      return { frase: rodando ? `Lendo ${arq || 'arquivo'}…` : `Leu ${arq || 'arquivo'}` }
    case 'buscou': {
      const p = curto(texto(e.pattern) || texto(e.query), 50)
      if (a.nome === 'Glob') return { frase: rodando ? `Procurando ${p}…` : `Procurou ${p}` }
      return { frase: rodando ? `Buscando "${p}"…` : `Buscou "${p}"` }
    }
    case 'rodou': {
      const c = curto(texto(e.command), 70)
      const codigo = a.estado === 'erro' ? /(?:exit|código|code)\D{0,6}(\d+)/i.exec(a.saida ?? '')?.[1] : undefined
      if (rodando) return { frase: `Rodando ${c || 'um comando'}…`, fino: tempo }
      return { frase: `Rodou ${c || 'um comando'}`, fino: [codigo ? `código ${codigo}` : '', tempo].filter(Boolean).join(' · ') || undefined }
    }
    case 'editou': {
      const mm = rotuloDeMaisMenos(maisMenos(linhasDoDiff(a.nome, e)))
      if (a.estado === 'rejeitada') return { frase: `Rejeitado por você: ${arq}`, fino: mm }
      if (rodando) return { frase: `Escrevendo em ${arq || 'arquivo'}…`, fino: mm }
      return { frase: a.nome === 'Write' ? `Escreveu ${arq}` : `Editou ${arq}`, fino: mm }
    }
    case 'web': {
      const f = a.nome === 'WebSearch' ? curto(texto(e.query), 50) : hostDe(texto(e.url))
      if (a.nome === 'WebSearch') return { frase: rodando ? `Pesquisando "${f}"…` : `Pesquisou "${f}"` }
      return { frase: rodando ? `Lendo ${f}…` : `Leu ${f}` }
    }
    case 'subagente': {
      const d = curto(texto(e.description) || texto(e.prompt), 60)
      return { frase: `Subagente: ${d || 'trabalhando'}`, fino: tempo }
    }
    default: {
      if (a.nome === 'Skill') return { frase: `Usou a habilidade ${texto(e.skill) || texto(e.name)}` }
      const mcp = /^mcp__([^_]+(?:_[^_]+)*)__(.+)$/.exec(a.nome)
      if (mcp) return { frase: rodando ? `Usando ${mcp[1]}: ${mcp[2]}…` : `Usou ${mcp[1]}: ${mcp[2]}` }
      return { frase: rodando ? `Usando ${a.nome}…` : `Usou ${a.nome}` }
    }
  }
}

/** Rótulo do grupo recolhido: "Leu 3 arquivos · buscou "senha"". No máximo 4 tipos (o resto vira "+N"). */
export function rotuloDoGrupo(itens: Grupo['itens']): string {
  const acoes = itens.flatMap((i) => (i.tipo === 'acao' ? [i.acao] : []))
  const ordem: TipoDeAcao[] = []
  const por = new Map<TipoDeAcao, Acao[]>()
  for (const a of acoes) {
    const t = tipoDaAcao(a)
    if (!por.has(t)) {
      por.set(t, [])
      ordem.push(t)
    }
    por.get(t)!.push(a)
  }
  const partes = ordem.map((t) => {
    const l = por.get(t)!
    const n = l.length
    switch (t) {
      case 'plano':
        return 'escreveu o plano'
      case 'leu': {
        const arqs = new Set(l.map((a) => arquivoDaAcao(a)))
        return arqs.size === 1 ? `leu ${nomeDoArquivo([...arqs][0])}` : `leu ${arqs.size} arquivos`
      }
      case 'buscou':
        return n === 1 ? `buscou "${curto(texto(l[0].entrada.pattern) || texto(l[0].entrada.query), 30)}"` : `buscou ${n} vezes`
      case 'rodou':
        return n === 1 ? `rodou ${curto(texto(l[0].entrada.command), 40)}` : `rodou ${n} comandos`
      case 'editou': {
        const arqs = new Set(l.map((a) => arquivoDaAcao(a)))
        return arqs.size === 1 ? `editou ${nomeDoArquivo([...arqs][0])}` : `editou ${arqs.size} arquivos`
      }
      case 'web':
        return n === 1 ? 'foi à web' : `foi à web ${n} vezes`
      case 'subagente':
        return n === 1 ? 'chamou um subagente' : `chamou ${n} subagentes`
      default:
        return n === 1 ? `usou ${l[0].nome.replace(/^mcp__/, '').replace(/__/g, ': ')}` : `usou ${n} ferramentas`
    }
  })
  const pensou = itens.some((i) => i.tipo === 'pensamento')
  if (!partes.length) return pensou ? 'Pensou' : 'Trabalhou'
  const mostradas = partes.slice(0, 4)
  const resto = partes.length - mostradas.length
  const frase = mostradas.join(' · ') + (resto ? ` · +${resto}` : '')
  return frase.charAt(0).toUpperCase() + frase.slice(1)
}

/** "Trabalhou 2 min 10 s · leu 6 · rodou 3 · editou 2" (contagens, sem nomes). */
export function rotuloDoTrabalho(trabalho: PedacoDaRodada[], duracaoMs: number | undefined): string {
  const contagem = new Map<TipoDeAcao, Set<string>>()
  const ordem: TipoDeAcao[] = []
  for (const p of trabalho) {
    if (!('itens' in p)) continue
    for (const i of p.itens) {
      if (i.tipo !== 'acao') continue
      const t = tipoDaAcao(i.acao)
      if (!contagem.has(t)) {
        contagem.set(t, new Set())
        ordem.push(t)
      }
      // leitura e edição contam arquivos distintos; o resto conta ações
      contagem.get(t)!.add(t === 'leu' || t === 'editou' ? arquivoDaAcao(i.acao) || i.acao.id : i.acao.id)
    }
  }
  const nomes: Record<TipoDeAcao, string> = { leu: 'leu', buscou: 'buscou', rodou: 'rodou', editou: 'editou', web: 'web', subagente: 'subagentes', usou: 'usou', plano: 'escreveu o plano' }
  const partes = ordem.slice(0, 4).map((t) => (t === 'plano' ? nomes.plano : `${nomes[t]} ${contagem.get(t)!.size}`))
  if (ordem.length > 4) partes.push(`+${ordem.length - 4}`)
  return [duracaoMs !== undefined ? `Trabalhou ${duracaoCurta(duracaoMs)}` : 'Trabalhou', ...partes].join(' · ')
}

export interface ArquivoMudado {
  caminho: string
  mais: number
  menos: number
  acoes: Acao[]
}

/** Arquivos que a rodada mudou (edições aceitas ou feitas; rejeitadas e com erro ficam de fora). Soma no mesmo arquivo. */
export function arquivosMudados(corpo: Entrada[]): ArquivoMudado[] {
  const mapa = new Map<string, ArquivoMudado>()
  for (const e of corpo) {
    if (e.tipo !== 'acao' || !ehEdicao(e.acao.nome)) continue
    if (e.acao.estado === 'rejeitada' || e.acao.estado === 'erro' || e.acao.estado === 'espera') continue
    const caminho = arquivoDaAcao(e.acao)
    if (!caminho || ehArquivoDoPlano(caminho)) continue
    const mm = maisMenos(linhasDoDiff(e.acao.nome, e.acao.entrada))
    const atual = mapa.get(caminho) ?? { caminho, mais: 0, menos: 0, acoes: [] }
    atual.mais += mm.mais
    atual.menos += mm.menos
    atual.acoes.push(e.acao)
    mapa.set(caminho, atual)
  }
  return [...mapa.values()]
}

// ---------- o pedido de permissão ----------

export type TipoDoPedido = 'edicao' | 'comando' | 'pergunta' | 'plano' | 'outro'

export function tipoDoPedido(p: Pick<PedidoDePermissao, 'ferramenta'>): TipoDoPedido {
  if (ehEdicao(p.ferramenta)) return 'edicao'
  if (ehComando(p.ferramenta)) return 'comando'
  if (p.ferramenta === 'AskUserQuestion') return 'pergunta'
  if (p.ferramenta === 'ExitPlanMode') return 'plano'
  return 'outro'
}

export interface PerguntaDoAgente {
  pergunta: string
  titulo?: string
  varias: boolean
  opcoes: Array<{ rotulo: string; descricao?: string }>
}

export function perguntasDe(entrada: Record<string, unknown>): PerguntaDoAgente[] {
  const lista = Array.isArray(entrada.questions) ? entrada.questions : []
  return lista.flatMap((q) => {
    const o = (q ?? {}) as Record<string, unknown>
    const pergunta = texto(o.question)
    if (!pergunta) return []
    const opcoes = (Array.isArray(o.options) ? o.options : []).flatMap((x) => {
      const op = (x ?? {}) as Record<string, unknown>
      return texto(op.label) ? [{ rotulo: texto(op.label), descricao: texto(op.description) || undefined }] : []
    })
    return [{ pergunta, titulo: texto(o.header) || undefined, varias: o.multiSelect === true, opcoes }]
  })
}

/** Últimos 3 pedaços do caminho ("…/src/chat/x.ts"): o título do pedido não ocupa a linha com a pasta inteira. */
export function caminhoCurto(caminho: string): string {
  const partes = caminho.split(/[\\/]/).filter(Boolean)
  return partes.length > 3 ? `…/${partes.slice(-3).join('/')}` : caminho
}

export function tituloDoPedido(p: PedidoDePermissao): string {
  const tipo = tipoDoPedido(p)
  if (tipo === 'edicao') {
    const arq = arquivoDaAcao({ nome: p.ferramenta, entrada: p.entrada })
    const mm = rotuloDeMaisMenos(maisMenos(linhasDoDiff(p.ferramenta, p.entrada)))
    return `quer ${p.ferramenta === 'Write' ? 'escrever' : 'editar'} ${arq ? caminhoCurto(arq) : 'um arquivo'}  ${mm}`
  }
  if (tipo === 'comando') return 'quer rodar um comando'
  if (tipo === 'pergunta') return 'O Claude pergunta'
  if (tipo === 'plano') return 'Plano pronto'
  return `quer usar ${p.nomeExibido || p.ferramenta}`
}

/** Resposta ao `AskUserQuestion`: o app devolve a entrada com `answers` (texto da pergunta → rótulo escolhido). */
export function entradaComRespostas(entrada: Record<string, unknown>, respostas: Record<string, string>): Record<string, unknown> {
  return { ...entrada, answers: respostas }
}

// ---------- modos ----------

export interface InfoDoModo {
  modo: ModoDePermissao
  rotulo: string
  descricao: string
  perigo?: boolean
}

/** Do mais cuidadoso ao mais solto (§3.2 do desenho). `dontAsk` não entra. */
export const MODOS_DO_CHAT: readonly InfoDoModo[] = [
  { modo: 'plan', rotulo: 'Planejar', descricao: 'Só lê e monta um plano. Nada muda até você aprovar.' },
  { modo: 'default', rotulo: 'Perguntar', descricao: 'Pede seu OK antes de editar arquivo e da maioria dos comandos.' },
  { modo: 'acceptEdits', rotulo: 'Aceitar edições', descricao: 'Edita os arquivos da pasta sem perguntar; comando ainda pergunta.' },
  { modo: 'auto', rotulo: 'Auto', descricao: 'Um verificador do Claude revê cada ação e barra a arriscada. Quase não pergunta.' },
  { modo: 'bypassPermissions', rotulo: 'Sem perguntas', descricao: 'Faz tudo sem pedir. Só numa pasta que você aceita desfazer.', perigo: true }
]

export const infoDoModo = (m: ModoDePermissao): InfoDoModo => MODOS_DO_CHAT.find((x) => x.modo === m) ?? MODOS_DO_CHAT[3]

// ---------- placa (zoom longe / cartão baixo) ----------

/** Abaixo deste zoom, ou com menos de 300 px de altura, o cartão mostra a placa no lugar da conversa. */
export const ZOOM_DA_PLACA = 0.6
export const ALTURA_DA_PLACA = 300
export const usarPlaca = (zoom: number, alturaDoCartao: number): boolean => zoom < ZOOM_DA_PLACA || alturaDoCartao < ALTURA_DA_PLACA

/** Linha interna do Claude, não fala (igual a `eFalaInterna` de `shared/historicoDoClaude.ts`: sem import de valor aqui, a prova confere). */
export const eFalaInterna = (t: string): boolean => /^\[Request interrupted by user[^\]]*\]$/.test(t.trim()) || /^No response requested\.?$/.test(t.trim())

/** Última fala do agente, para a placa e para a lista da página. */
export function ultimaFala(m: ModeloDaConversa): string {
  if (m.parcial?.texto.trim() && !eFalaInterna(m.parcial.texto)) return m.parcial.texto.trim()
  for (let i = m.entradas.length - 1; i >= 0; i--) {
    const e = m.entradas[i]
    if (e.tipo === 'texto' && !eFalaInterna(e.texto)) return e.texto.trim()
  }
  return ''
}

/** O que está acontecendo agora, na ordem do §2.3: espera você › comando › escrevendo › subagente › pensando › trabalhando. */
export function atividadeAgora(m: ModeloDaConversa, pendentes: number, agora: number): string {
  if (pendentes > 0) return 'Espera você'
  const abertas = m.entradas.flatMap((e) => (e.tipo === 'acao' && e.acao.estado === 'rodando' && !e.acao.oculta ? [e.acao] : []))
  const prioridade = (a: Acao): number => (ehComando(a.nome) ? 0 : ehEdicao(a.nome) ? 1 : tipoDe(a.nome) === 'subagente' ? 2 : 3)
  const a = abertas.slice().sort((x, y) => prioridade(x) - prioridade(y))[0]
  if (m.aoVivo && (!a || a.id === m.aoVivo.id || prioridade(a) > 1)) {
    const arq = m.aoVivo.arquivo ? nomeDoArquivo(m.aoVivo.arquivo) : ''
    const n = contarLinhas(m.aoVivo.conteudo ?? '')
    if (arq) return `Escrevendo ${arq}${n ? ` · ${n} linhas` : ''}`
  }
  if (a) {
    const d = descreverAcao(a, agora)
    return d.fino ? `${d.frase.replace(/…$/, '')} · ${d.fino}` : d.frase.replace(/…$/, '')
  }
  // o texto da resposta já está saindo: não é mais "Pensando"
  if (m.parcial?.texto.trim()) return 'Respondendo…'
  const ultima = m.entradas[m.entradas.length - 1]
  if (ultima?.tipo === 'pensamento') return 'Pensando'
  return 'Trabalhando'
}

// ---------- 1.9.14 · polimento (G1, G3, M1, M4) ----------

/** M4: a fala que o app manda ao Claude depois de uma rejeição com nota (`falaDaRejeicao` em shared/permissaoDoChat.ts). */
export function notaDeRejeicao(texto: string): { ferramenta: string; nota: string } | null {
  const m = /^Rejeitei essa ação \(([^)]+)\)\. ([\s\S]*)$/.exec(texto.trim())
  return m ? { ferramenta: m[1], nota: m[2].trim() } : null
}

/** M4: a linha da tela no lugar do balão: `✗ Você rejeitou editar x · nota: "…"` (o arquivo vem da ação rejeitada mais recente dessa ferramenta). */
export function linhaDaRejeicao(r: { ferramenta: string; nota: string }, anteriores: Entrada[]): string {
  let alvo = ''
  for (let i = anteriores.length - 1; i >= 0; i--) {
    const e = anteriores[i]
    if (e.tipo === 'acao' && e.acao.nome === r.ferramenta && e.acao.estado === 'rejeitada') {
      alvo = nomeDoArquivo(arquivoDaAcao(e.acao)) || curto(texto(e.acao.entrada.command), 40)
      break
    }
  }
  const verbo = ehEdicao(r.ferramenta) ? (r.ferramenta === 'Write' ? 'escrever' : 'editar') : ehComando(r.ferramenta) ? 'rodar' : 'usar'
  const o = alvo || (ehComando(r.ferramenta) ? 'o comando' : r.ferramenta)
  return `✗ Você rejeitou ${verbo} ${o} · nota: “${r.nota}”`
}

/** G3: o título da conversa = o começo da sua 1ª mensagem (recado de outro agente não conta). Vazio se ainda não houve. */
export function tituloDaConversa(entradas: readonly Entrada[], max = 40): string {
  for (const e of entradas) {
    if (e.tipo !== 'usuario' || e.de || e.para) continue
    const t = e.texto.replace(/\s+/g, ' ').trim()
    if (!t || notaDeRejeicao(t)) continue
    return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
  }
  return ''
}

/** M1/M5: "claude-opus-5-5" → "Opus 5.5". Id que não conhecemos volta como veio (sem o prefixo "claude-"). */
export function modeloLegivel(id: string | undefined): string {
  if (!id) return ''
  const m = /^(?:claude-)?(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?/i.exec(id)
  if (!m) return id.replace(/^claude-/, '')
  return `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${m[3] && m[3].length < 3 ? `.${m[3]}` : ''}`
}

/**
 * Recado do Orkester (entrega, aviso, kanban, página, fluxo): o cabeçalho `[ork · …]` vira o título curto do cartão e o resto
 * é o corpo. Texto que não começa com o cabeçalho: `null` (é fala comum).
 */
export function recadoDoOrkester(texto: string): { titulo: string; corpo: string } | null {
  const m = /^\[ork · (entrega de "([^"\n]+)"|recado da página "([^"\n]+)"|recado do fluxo "([^"\n]+)"|kanban|aviso do Orkester)\]\s*/.exec(texto)
  if (!m) return null
  const titulo = m[2] ? `Entrega de ${m[2]}` : m[3] ? `Recado da página ${m[3]}` : m[4] ? `Recado do fluxo ${m[4]}` : m[1] === 'kanban' ? 'Kanban' : 'Aviso do Orkester'
  return { titulo, corpo: texto.slice(m[0].length).trim() }
}

/** G1: quantos passos tem o plano (itens de lista; sem lista, 0). */
export const passosDoPlano = (plano: string): number => (plano.match(/^\s*(?:\d+[.)]|[-*])\s+/gm) ?? []).length

/** Texto curto de um instante (HH:MM) para a hora sob o seu balão. */
export const horaCurta = (ms: number): string => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
