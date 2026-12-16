// Chat (1.9.13), frente B: o pedido de permissão do agente (`control_request` `can_use_tool`, medido no E0.4) vira um
// CARTÃO para o usuário (edição · escrita · comando · outro) com diff unificado, e a resposta dele vira a linha do
// protocolo (`control_response`). Puro: sem disco, sem Electron (o arquivo atual chega pronto, lido pelo principal).
// Regra de sempre (1.9.11 §7): só o usuário responde; aqui só se monta, quem confere a origem é `main/permissoesDoChat.ts`.
// Sem import de VALOR de outro módulo (a prova roda com node --test; o tsc não aceita extensão .ts): as constantes de
// `chat.ts` que valem aqui são repetidas abaixo e a prova confere que continuam iguais.
import type { EventoDoChat, PedidoDePermissao, RespostaDePermissao, ModoDePermissao } from './chat'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { entradaComConteudo } from './conteudoDoDiff.ts' // puro e sem imports: a única exceção à regra acima

const NOTA_PADRAO_DO_DENY = 'O usuário rejeitou.'
/** O `message` do deny quando o usuário escreveu uma nota: a nota em si vai como FALA dele (o Claude ignora texto de erro de ferramenta, medido). */
const NOTA_DO_DENY_COM_FALA = 'O usuário recusou esta ação de propósito (não foi erro nem falha). A instrução dele sobre o que fazer no lugar chega na próxima mensagem dele, logo em seguida: siga-a quando chegar.'
const NOTAS_DO_FIM = {
  troca: 'Negado: o usuário trocou de modo (chat/terminal).',
  fechou: 'Negado: a conversa foi fechada.',
  interrompeu: 'Negado: o usuário interrompeu.'
} as const
/** As notas do app quando ele mesmo nega (iguais a `NOTA_DENY_*` de `chat.ts`: a prova confere). */
export { NOTA_PADRAO_DO_DENY as NOTA_PADRAO, NOTA_DO_DENY_COM_FALA, NOTAS_DO_FIM }

/** A fala do usuário que acompanha o deny com nota (mensagem de usuário logo depois, como no terminal: "não, e faça diferente"). */
export const falaDaRejeicao = (ferramenta: string, nota: string): string => `Rejeitei essa ação (${ferramenta}). ${nota}`
const MODOS_VALIDOS: readonly string[] = ['plan', 'default', 'acceptEdits', 'auto', 'bypassPermissions']
const MODOS_DA_APROVACAO: readonly string[] = ['auto', 'default', 'acceptEdits']
const modoValido =(m: unknown): m is ModoDePermissao => typeof m === 'string' && MODOS_VALIDOS.includes(m)

// ---------- canais da confiança da pasta (B4) ----------
/** Canais do B4. Registrados em `main/permissoesDoChat.ts`; a ponte do preload (`ApiChat`) vem da A0 (ver a ENTREGA). */
export const CANAIS_CONFIANCA_DO_CHAT = {
  /** (cartaoId) → `ConfiancaDaPasta` */
  pasta: 'chat:pasta-confiavel',
  /** (cartaoId) → `ResultadoDeConfiar` — só o clique do usuário em "Confiar nesta pasta" */
  confiar: 'chat:confiar-pasta'
} as const

export interface ConfiancaDaPasta {
  /** O Claude confia: na pasta do cartão, num ancestral OU na raiz do repositório dela (é por ela que ele decide, 1.9.11 #319). Sem isso o chat não abre (E0.8). */
  confiavel: boolean
  pasta: string | null
  /** Raiz do repositório git da pasta (andar/worktree incluído); `null` sem git. É o que "Confiar" grava quando existe. */
  raiz: string | null
}
/** `onde` = a chave gravada; `repositorio` = era a raiz do repositório (texto "Confiar no repositório (…)"), senão "Confiar nesta pasta (…)". */
export type ResultadoDeConfiar = { ok: true; jaConfiavel: boolean; onde: string; repositorio: boolean } | { ok: false; erro: string }

// ---------- o cartão ----------

export type TipoDoCartao = 'edicao' | 'escrita' | 'comando' | 'outro'

/** `@` = cabeçalho de trecho (`@@ -a,b +c,d @@`); ` ` contexto; `+` entrou; `-` saiu. */
export interface LinhaDeDiff {
  t: ' ' | '+' | '-' | '@'
  texto: string
}

export interface CartaoDePermissao {
  /** `request_id` do pedido (a resposta volta com ele). */
  id: string
  usoId: string
  tipo: TipoDoCartao
  ferramenta: string
  /** Frase do título sem o "Espera você": `quer editar app/x.ts +40 −8`. */
  titulo: string
  arquivo?: string
  /** Write em arquivo que não existe (só quando o principal conseguiu conferir). */
  novo?: boolean
  linhas: LinhaDeDiff[]
  mais: number
  menos: number
  /** Mais de `LIMITE_DO_DIFF_ABERTO` linhas: a tela mostra recolhido ("ver as N linhas"), com os botões à vista. */
  recolhido: boolean
  /** Passou do teto de linhas que vão para a tela (o resto não é enviado). */
  cortado?: boolean
  comando?: string
  descricao?: string
  /** Outras ferramentas: a entrada em até 3 linhas. */
  resumo?: string[]
  /** "Aceitar e não perguntar mais nesta conversa" faz sentido (edição/escrita). */
  sugereAceitarEdicoes: boolean
}

export const LIMITE_DO_DIFF_ABERTO = 100
const TETO_DE_LINHAS = 2000
const TETO_DA_LINHA = 2000
const CONTEXTO = 3
/** Acima disto (linhas × linhas) o diff fino sai caro: mostra tudo que saiu e tudo que entrou. */
const TETO_DA_GRADE = 4_000_000

const FERRAMENTAS_DE_COMANDO = new Set(['Bash', 'PowerShell'])
const FERRAMENTAS_DE_EDICAO = new Set(['Edit', 'MultiEdit', 'NotebookEdit'])

const texto = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

/** Linhas de um texto, sem a linha vazia que o `\n` final deixa. */
export function linhasDe(t: string): string[] {
  if (t === '') return []
  const l = t.split(/\r?\n/)
  if (l.length > 1 && l[l.length - 1] === '') l.pop()
  return l
}

type Op = { t: ' ' | '+' | '-'; texto: string }

/** Diferença linha a linha (prefixo e sufixo iguais saem antes; o meio por maior subsequência comum). */
export function opsDeDiff(a: string[], b: string[]): Op[] {
  let ini = 0
  while (ini < a.length && ini < b.length && a[ini] === b[ini]) ini++
  let fa = a.length
  let fb = b.length
  while (fa > ini && fb > ini && a[fa - 1] === b[fb - 1]) { fa--; fb-- }
  const ma = a.slice(ini, fa)
  const mb = b.slice(ini, fb)
  const ops: Op[] = a.slice(0, ini).map((x) => ({ t: ' ', texto: x }))
  if (ma.length * mb.length > TETO_DA_GRADE) {
    for (const x of ma) ops.push({ t: '-', texto: x })
    for (const x of mb) ops.push({ t: '+', texto: x })
  } else {
    const n = ma.length
    const m = mb.length
    const w = m + 1
    const g = new Uint32Array((n + 1) * w)
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        g[i * w + j] = ma[i] === mb[j] ? g[(i + 1) * w + j + 1]! + 1 : Math.max(g[(i + 1) * w + j]!, g[i * w + j + 1]!)
      }
    }
    let i = 0
    let j = 0
    while (i < n && j < m) {
      if (ma[i] === mb[j]) { ops.push({ t: ' ', texto: ma[i]! }); i++; j++ }
      else if (g[(i + 1) * w + j]! >= g[i * w + j + 1]!) ops.push({ t: '-', texto: ma[i++]! })
      else ops.push({ t: '+', texto: mb[j++]! })
    }
    while (i < n) ops.push({ t: '-', texto: ma[i++]! })
    while (j < m) ops.push({ t: '+', texto: mb[j++]! })
  }
  for (let k = fa; k < a.length; k++) ops.push({ t: ' ', texto: a[k]! })
  return ops
}

/** Diff unificado (trechos com 3 linhas de contexto). `inicio` = linha (base 1) onde o texto antigo começa no arquivo. */
export function diffUnificado(antigo: string, novo: string, inicio = 1): { linhas: LinhaDeDiff[]; mais: number; menos: number } {
  const ops = opsDeDiff(linhasDe(antigo), linhasDe(novo))
  const mudou: number[] = []
  ops.forEach((o, i) => { if (o.t !== ' ') mudou.push(i) })
  const linhas: LinhaDeDiff[] = []
  let mais = 0
  let menos = 0
  for (const o of ops) { if (o.t === '+') mais++; else if (o.t === '-') menos++ }
  if (mudou.length === 0) return { linhas, mais, menos }
  // posição (base 0) de cada op nas duas versões
  const noAntigo: number[] = []
  const noNovo: number[] = []
  let ia = 0
  let ib = 0
  for (const o of ops) {
    noAntigo.push(ia)
    noNovo.push(ib)
    if (o.t !== '+') ia++
    if (o.t !== '-') ib++
  }
  let s = 0
  while (s < mudou.length) {
    let e = s
    while (e + 1 < mudou.length && mudou[e + 1]! - mudou[e]! <= CONTEXTO * 2 + 1) e++
    const de = Math.max(0, mudou[s]! - CONTEXTO)
    const ate = Math.min(ops.length - 1, mudou[e]! + CONTEXTO)
    let nA = 0
    let nB = 0
    for (let k = de; k <= ate; k++) { if (ops[k]!.t !== '+') nA++; if (ops[k]!.t !== '-') nB++ }
    const a0 = nA === 0 ? noAntigo[de]! + inicio - 1 : noAntigo[de]! + inicio
    const b0 = nB === 0 ? noNovo[de]! + inicio - 1 : noNovo[de]! + inicio
    linhas.push({ t: '@', texto: `@@ -${a0},${nA} +${b0},${nB} @@` })
    for (let k = de; k <= ate; k++) linhas.push({ t: ops[k]!.t, texto: ops[k]!.texto })
    s = e + 1
  }
  return { linhas, mais, menos }
}

/** Só adições (arquivo novo ou texto sem versão antiga para comparar). */
function soAdicoes(novo: string): { linhas: LinhaDeDiff[]; mais: number; menos: number } {
  const l = linhasDe(novo)
  return { linhas: l.length ? [{ t: '@', texto: `@@ -0,0 +1,${l.length} @@` }, ...l.map((x) => ({ t: '+' as const, texto: x }))] : [], mais: l.length, menos: 0 }
}

/** Linha (base 1) onde `trecho` aparece no arquivo; 1 se não achar. */
function linhaDe(arquivo: string | null | undefined, trecho: string): number {
  if (!arquivo || !trecho) return 1
  const i = arquivo.indexOf(trecho)
  if (i < 0) return 1
  let n = 1
  for (let k = 0; k < i; k++) if (arquivo.charCodeAt(k) === 10) n++
  return n
}

const cortar = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n)}…` : s)

/** Contagem para o título: `+40 −8` (o menos só aparece se saiu algo). */
const contagem = (mais: number, menos: number): string => (menos > 0 ? `+${mais} −${menos}` : `+${mais}`)

/** A entrada de uma ferramenta que não conhecemos, em até 3 linhas curtas (sem JSON cru gigante). */
function resumoDaEntrada(entrada: Record<string, unknown>): string[] {
  const partes = Object.entries(entrada).map(([k, v]) => {
    const t = typeof v === 'string' ? v : JSON.stringify(v) ?? ''
    return `${k}: ${cortar(t.replace(/\s+/g, ' '), 160)}`
  })
  const fora = partes.length - 3
  return fora > 0 ? [...partes.slice(0, 2), `… mais ${fora + 1} campos`] : partes
}

interface Edicao { antigo: string; novo: string }
const lerEdicoes = (entrada: Record<string, unknown>): Edicao[] => {
  const lista = Array.isArray(entrada.edits) ? entrada.edits : []
  const fora: Edicao[] = []
  for (const e of lista) {
    if (!e || typeof e !== 'object') continue
    const r = e as Record<string, unknown>
    fora.push({ antigo: texto(r.old_string) ?? '', novo: texto(r.new_string) ?? '' })
  }
  return fora
}

function limitar(c: { linhas: LinhaDeDiff[]; mais: number; menos: number }): { linhas: LinhaDeDiff[]; mais: number; menos: number; cortado: boolean } {
  const cortado = c.linhas.length > TETO_DE_LINHAS
  const linhas = (cortado ? c.linhas.slice(0, TETO_DE_LINHAS) : c.linhas).map((l) => (l.texto.length > TETO_DA_LINHA ? { ...l, texto: `${l.texto.slice(0, TETO_DA_LINHA)}…` } : l))
  return { ...c, linhas, cortado }
}

/**
 * O pedido vira o cartão. `arquivoAtual` = o texto do arquivo hoje (lido pelo principal, só para `Write`/`Edit`):
 * `null` = o arquivo não existe (Write vira "criar"); `undefined` = não consegui ler (só mostra o que entra).
 */
export function montarCartao(pedido: PedidoDePermissao, arquivoAtual?: string | null): CartaoDePermissao {
  const f = pedido.ferramenta
  const e = f === 'Write' || f === 'Edit' ? entradaComConteudo(f, pedido.entrada ?? {}) : (pedido.entrada ?? {})
  const comum = { id: pedido.id, usoId: pedido.usoId, ferramenta: f }
  const nome = pedido.nomeExibido?.trim() || f

  if (FERRAMENTAS_DE_COMANDO.has(f)) {
    const comando = texto(e.command) ?? ''
    return {
      ...comum, tipo: 'comando', titulo: 'quer rodar um comando', linhas: [], mais: 0, menos: 0, recolhido: false,
      comando: cortar(comando, 4000), descricao: texto(e.description) ?? pedido.descricao, sugereAceitarEdicoes: false
    }
  }

  if (f === 'Write') {
    const arquivo = texto(e.file_path) ?? ''
    const conteudo = texto(e.content) ?? ''
    const novo = arquivoAtual === null
    const d = limitar(typeof arquivoAtual === 'string' ? diffUnificado(arquivoAtual, conteudo) : soAdicoes(conteudo))
    const verbo = novo ? 'criar' : typeof arquivoAtual === 'string' ? 'reescrever' : 'escrever em'
    return {
      ...comum, tipo: 'escrita', arquivo, ...(novo ? { novo: true } : {}), titulo: `quer ${verbo} ${arquivo || 'um arquivo'} ${contagem(d.mais, d.menos)}`,
      linhas: d.linhas, mais: d.mais, menos: d.menos, recolhido: d.linhas.length > LIMITE_DO_DIFF_ABERTO, ...(d.cortado ? { cortado: true } : {}), sugereAceitarEdicoes: true
    }
  }

  if (f === 'Edit' || f === 'MultiEdit') {
    const arquivo = texto(e.file_path) ?? ''
    const edicoes: Edicao[] = f === 'Edit' ? [{ antigo: texto(e.old_string) ?? '', novo: texto(e.new_string) ?? '' }] : lerEdicoes(e)
    const juntas: LinhaDeDiff[] = []
    let mais = 0
    let menos = 0
    for (const ed of edicoes) {
      const d = diffUnificado(ed.antigo, ed.novo, linhaDe(arquivoAtual, ed.antigo))
      juntas.push(...d.linhas)
      mais += d.mais
      menos += d.menos
    }
    const d = limitar({ linhas: juntas, mais, menos })
    const todas = e.replace_all === true && f === 'Edit' ? ' (todas as ocorrências)' : ''
    return {
      ...comum, tipo: 'edicao', arquivo, titulo: `quer editar ${arquivo || 'um arquivo'} ${contagem(mais, menos)}${todas}`,
      linhas: d.linhas, mais, menos, recolhido: d.linhas.length > LIMITE_DO_DIFF_ABERTO, ...(d.cortado ? { cortado: true } : {}), sugereAceitarEdicoes: true
    }
  }

  if (f === 'NotebookEdit') {
    const arquivo = texto(e.notebook_path) ?? ''
    const apagar = texto(e.edit_mode) === 'delete'
    const d = limitar(apagar ? { linhas: [], mais: 0, menos: 0 } : soAdicoes(texto(e.new_source) ?? ''))
    const celula = texto(e.cell_id) ? ` (célula ${texto(e.cell_id)})` : ''
    return {
      ...comum, tipo: 'edicao', arquivo, titulo: apagar ? `quer apagar uma célula de ${arquivo || 'um notebook'}${celula}` : `quer editar ${arquivo || 'um notebook'}${celula} ${contagem(d.mais, 0)}`,
      linhas: d.linhas, mais: d.mais, menos: 0, recolhido: d.linhas.length > LIMITE_DO_DIFF_ABERTO, ...(d.cortado ? { cortado: true } : {}), sugereAceitarEdicoes: true
    }
  }

  return {
    ...comum, tipo: 'outro', titulo: `quer usar ${nome}`, linhas: [], mais: 0, menos: 0, recolhido: false,
    descricao: pedido.descricao, resumo: resumoDaEntrada(e), sugereAceitarEdicoes: false
  }
}

/** Esta ferramenta mexe em arquivo e precisa do texto atual para o diff? (o principal lê só estas) */
export const caminhoParaLer = (pedido: PedidoDePermissao): string | null => {
  const e = pedido.entrada ?? {}
  if (pedido.ferramenta === 'Write' || pedido.ferramenta === 'Edit' || pedido.ferramenta === 'MultiEdit') return texto(e.file_path) ?? null
  return null
}

export const eDeEdicao = (ferramenta: string): boolean => ferramenta === 'Write' || FERRAMENTAS_DE_EDICAO.has(ferramenta)

// ---------- a resposta ----------

const TETO_DA_NOTA = 4000

/** Nota do `deny`: nunca vazia (nota vazia dá erro 400 da API, E0.4). */
export function notaDoDeny(nota: unknown): string {
  const t = typeof nota === 'string' ? nota.trim() : ''
  return cortar(t || NOTA_PADRAO_DO_DENY, TETO_DA_NOTA)
}

/**
 * Lê a resposta que veio da janela (não confiável): só os campos que importam e com tipo certo.
 * "Aceitar e não perguntar mais" só vale como `acceptEdits` (qualquer outro modo é ignorado); no `deny` o modo não vale.
 */
export function lerResposta(bruto: unknown): RespostaDePermissao | null {
  if (!bruto || typeof bruto !== 'object') return null
  const r = bruto as Record<string, unknown>
  if (typeof r.id !== 'string' || !r.id || typeof r.aceitar !== 'boolean') return null
  const fora: RespostaDePermissao = { id: r.id, aceitar: r.aceitar }
  if (!r.aceitar) {
    fora.nota = notaDoDeny(r.nota)
    if (r.comFala === true) fora.comFala = true
    return fora
  }
  if (typeof r.nota === 'string' && r.nota.trim()) fora.nota = cortar(r.nota.trim(), TETO_DA_NOTA)
  if (r.entradaNova && typeof r.entradaNova === 'object' && !Array.isArray(r.entradaNova)) fora.entradaNova = r.entradaNova as Record<string, unknown>
  // Só os modos que o cartão pede: Auto/Perguntar (aprovar plano) e Aceitar edições ("não perguntar mais"). `plan` e
  // `bypassPermissions` nunca saem de um clique de aprovação.
  if (modoValido(r.modo) && MODOS_DA_APROVACAO.includes(r.modo)) fora.modo = r.modo
  return fora
}

/** A linha do protocolo que responde ao pedido (`control_response`, formato medido no E0.4). */
export function montarControlResponse(pedido: Pick<PedidoDePermissao, 'id' | 'entrada'>, resposta: RespostaDePermissao): Record<string, unknown> {
  const interno = resposta.aceitar
    ? { behavior: 'allow', updatedInput: resposta.entradaNova ?? pedido.entrada ?? {} }
    : { behavior: 'deny', message: notaDoDeny(resposta.nota) }
  return { type: 'control_response', response: { subtype: 'success', request_id: pedido.id, response: interno } }
}

/** O `set_permission_mode` do protocolo (vale na hora, sem reabrir). `numero` torna o `request_id` único. */
export function montarMudancaDeModo(numero: number, modo: ModoDePermissao): Record<string, unknown> {
  return { type: 'control_request', request_id: `ork-modo-${numero}`, request: { subtype: 'set_permission_mode', mode: modo } }
}

// ---------- B2: a fila de pedidos de cada cartão ----------
// REGRA QUE NÃO MUDA (1.9.11 §7): o pedido só é respondido pelo USUÁRIO. Aqui isso é código: `responder` só aceita a
// origem `janela` (o IPC da janela do app, já filtrado por `ipcSeguro`); `ork`, MCP, caixa e qualquer outra são
// recusados e nada muda. Sem resposta, o pedido espera (sem prazo, E0.4).

/** Quem tenta responder. Só `janela` é o usuário. */
export type OrigemDaResposta = 'janela' | 'ork' | 'mcp' | 'caixa' | 'auto' | 'outra'
export type ResultadoDaResposta = { ok: true } | { ok: false; motivo: string }
export type MotivoDoFim = keyof typeof NOTAS_DO_FIM

export interface DepsDaFila {
  /** Escreve uma linha de protocolo na entrada do processo do cartão. `false` = não deu (processo morto). */
  enviar(cartaoId: string, mensagem: Record<string, unknown>): boolean
  /** O que a janela e o cache recebem (`permissao-resolvida`). */
  emitir(cartaoId: string, evento: EventoDoChat): void
  /** "Aceitar e não perguntar mais" mudou o modo: o dono do estado (motor) atualiza e avisa a janela. */
  aoMudarModo?(cartaoId: string, modo: ModoDePermissao): void
  /** A nota de "Rejeitar com nota" entra na conversa como mensagem DO USUÁRIO (vem logo depois do deny). */
  falar?(cartaoId: string, texto: string): void
}

/**
 * Os pedidos em espera de cada cartão, em ordem de chegada. O usuário responde o primeiro (o cartão mostra "1 de 2").
 * Quem abre e fecha o processo (`motorChat`/`terminais`) chama `chegou`, `negarTodos` e `esquecer`.
 */
export class FilaDePermissoes {
  private readonly filas = new Map<string, PedidoDePermissao[]>()
  private readonly deps: DepsDaFila
  private numero = 0

  constructor(deps: DepsDaFila) {
    this.deps = deps
  }

  /** Entra na fila. O mesmo `id` duas vezes não duplica. */
  chegou(cartaoId: string, pedido: PedidoDePermissao): void {
    const fila = this.filas.get(cartaoId) ?? []
    if (fila.some((p) => p.id === pedido.id)) return
    fila.push(pedido)
    this.filas.set(cartaoId, fila)
  }

  pendentes(cartaoId: string): PedidoDePermissao[] {
    return [...(this.filas.get(cartaoId) ?? [])]
  }

  /** O pedido que o usuário vê agora. */
  primeiro(cartaoId: string): PedidoDePermissao | undefined {
    return this.filas.get(cartaoId)?.[0]
  }

  /**
   * Responde ao PRIMEIRO pedido da fila. Origem diferente de `janela`: recusa sem tocar em nada. Resposta malformada,
   * id que não é o primeiro ou processo que não aceitou a linha: recusa (o pedido continua esperando).
   */
  responder(origem: OrigemDaResposta, cartaoId: string, bruta: unknown): ResultadoDaResposta {
    if (origem !== 'janela') return { ok: false, motivo: 'permissão só quem responde é o usuário, na janela do Orkester' }
    const resposta = lerResposta(bruta)
    if (!resposta) return { ok: false, motivo: 'resposta inválida' }
    const fila = this.filas.get(cartaoId)
    const alvo = fila?.[0]
    if (!fila || !alvo) return { ok: false, motivo: 'não há pedido esperando neste cartão' }
    if (alvo.id !== resposta.id) return { ok: false, motivo: 'esse pedido não é o primeiro da fila' }
    // só a nota que o usuário digitou fala (`comFala`); as notas fixas do app só vão no `message` do deny
    const fala = !resposta.aceitar && resposta.comFala && resposta.nota && resposta.nota !== NOTA_PADRAO_DO_DENY ? resposta.nota : null
    if (!this.deps.enviar(cartaoId, montarControlResponse(alvo, fala ? { ...resposta, nota: NOTA_DO_DENY_COM_FALA } : resposta))) return { ok: false, motivo: 'o agente deste cartão não está mais rodando' }
    fila.shift()
    if (fila.length === 0) this.filas.delete(cartaoId)
    if (fala) this.deps.falar?.(cartaoId, falaDaRejeicao(alvo.ferramenta, fala))
    this.deps.emitir(cartaoId, { tipo: 'permissao-resolvida', id: alvo.id, usoId: alvo.usoId, aceita: resposta.aceitar, ...(resposta.nota ? { nota: resposta.nota } : {}) })
    if (resposta.aceitar && resposta.modo) {
      // "Aceitar e não perguntar mais nesta conversa": vale na hora, sem reabrir
      this.deps.enviar(cartaoId, montarMudancaDeModo(++this.numero, resposta.modo))
      this.deps.aoMudarModo?.(cartaoId, resposta.modo)
    }
    return { ok: true }
  }

  /** Nega tudo o que está esperando (troca de motor, fechamento, interrupção) com a nota do motivo. Devolve quantos. */
  negarTodos(cartaoId: string, motivo: MotivoDoFim): number {
    const fila = this.filas.get(cartaoId)
    if (!fila || fila.length === 0) return 0
    this.filas.delete(cartaoId)
    const nota = NOTAS_DO_FIM[motivo]
    for (const p of fila) {
      // o processo pode já ter saído: a linha é tentada, e o evento sai de qualquer jeito (a conversa fica coerente)
      this.deps.enviar(cartaoId, montarControlResponse(p, { id: p.id, aceitar: false, nota }))
      this.deps.emitir(cartaoId, { tipo: 'permissao-resolvida', id: p.id, usoId: p.usoId, aceita: false, nota, ...(motivo === 'troca' ? { porTroca: true } : {}) })
    }
    return fila.length
  }

  /** O servidor resolveu o pedido por fora (turno acabou/interrompido): sai da fila SEM mandar nada, e a janela é avisada. */
  remover(cartaoId: string, id: string): boolean {
    const fila = this.filas.get(cartaoId)
    const i = fila?.findIndex((p) => p.id === id) ?? -1
    if (!fila || i < 0) return false
    const [p] = fila.splice(i, 1)
    if (fila.length === 0) this.filas.delete(cartaoId)
    this.deps.emitir(cartaoId, { tipo: 'permissao-resolvida', id: p.id, usoId: p.usoId, aceita: false })
    return true
  }

  /** O cartão acabou: some a fila sem mandar nada (nada para negar num processo que não existe). */
  esquecer(cartaoId: string): void {
    this.filas.delete(cartaoId)
  }
}
