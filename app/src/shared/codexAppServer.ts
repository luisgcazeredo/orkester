// Codex em chat (1.9.16, frente A): tipos do `codex app-server` (stdio, JSON-RPC uma linha por mensagem) e a tabela de modos.
// Formato MEDIDO no E0 com codex-cli 0.177.4 (.contexto/1916-plano-tecnico.md §1 C1–C10 e .contexto/1916-E0.md).
// Aqui só TIPOS e a TABELA DE MODOS (o contrato da A0). O leitor (`LeitorDoCodex`: aviso do app-server → `EventoDoChat`) é da frente A.
// Tudo tolerante: mensagem que não se entende vira nada, nunca erro (o protocolo é experimental: 0.172 → 0.177 em 6 dias).
import type { EventoDoChat, ModoDePermissao, ResultadoDaRodada } from './chat'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { separarAviso } from './chat.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { conteudoDoDiff } from './conteudoDoDiff.ts'

/** Versão em que o formato foi medido. A frente A testa com o `codex-falso` gravado desta versão. */
export const CODEX_VERSAO_MEDIDA = '0.177.4'

// ---------- JSON-RPC ----------

export type IdRpc = number | string
/** Cliente → servidor (pedido com resposta) ou aviso (sem `id`). */
export interface PedidoRpc<P = unknown> { id?: IdRpc; method: string; params?: P }
/** Servidor → cliente: resposta a um pedido nosso. */
export interface RespostaRpc<R = unknown> { id: IdRpc; result?: R; error?: { code?: number; message?: string } }
/** Servidor → cliente: aviso (`method` sem `id`) ou pedido do servidor (`method` COM `id`, ex. aprovação; responder `{id, result}`). */
export interface MensagemDoServidor { id?: IdRpc; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { code?: number; message?: string } }

// ---------- modos ----------

export type PoliticaDeAprovacao = 'untrusted' | 'on-request' | 'never'
/** `thread/start.sandbox` (texto) */
export type SandboxDoCodex = 'read-only' | 'workspace-write' | 'danger-full-access'
/** `turn/start.sandboxPolicy` (objeto; `readOnly`/`workspaceWrite`/`dangerFullAccess`). `excludeTmpdirEnvVar` só existe em `workspaceWrite`. */
export type PoliticaDeSandbox = { type: 'readOnly' } | { type: 'workspaceWrite'; excludeTmpdirEnvVar?: boolean } | { type: 'dangerFullAccess' }

export interface ModoDoCodex {
  approvalPolicy: PoliticaDeAprovacao
  sandbox: SandboxDoCodex
}

/**
 * Tabela de modos REVISADA pelo E0 (item 2a; vale sobre a do §1 do plano). Aplicada no PRÓXIMO `turn/start`
 * (`approvalPolicy` + `sandboxPolicy`), nunca no meio do turno (trocar no meio não foi medido).
 * - plan: só lê (`read-only`) e pede quando precisar (`on-request`); o modelo se recusa a escrever.
 * - default: grava na pasta e PERGUNTA a cada comando (`untrusted`).
 * - acceptEdits e auto: grava na pasta sem perguntar (`on-request`; no Windows a edição é comando do PowerShell, não `fileChange`).
 * - bypassPermissions: tudo liberado (`danger-full-access` + `never`).
 * `workspace-write` deixa gravar no TEMP do usuário por padrão (E0.2c); quem quiser fechar usa `excludeTmpdirEnvVar: true`.
 */
export const MODOS_DO_CODEX: Readonly<Record<ModoDePermissao, ModoDoCodex>> = {
  plan: { approvalPolicy: 'on-request', sandbox: 'read-only' },
  default: { approvalPolicy: 'untrusted', sandbox: 'workspace-write' },
  acceptEdits: { approvalPolicy: 'on-request', sandbox: 'workspace-write' },
  auto: { approvalPolicy: 'on-request', sandbox: 'workspace-write' },
  bypassPermissions: { approvalPolicy: 'never', sandbox: 'danger-full-access' }
}

export const modoDoCodex = (modo: ModoDePermissao): ModoDoCodex => MODOS_DO_CODEX[modo] ?? MODOS_DO_CODEX.default

/** O `sandboxPolicy` do `turn/start` para um modo. */
export function sandboxDoTurno(modo: ModoDePermissao): PoliticaDeSandbox {
  const { sandbox } = modoDoCodex(modo)
  return sandbox === 'read-only' ? { type: 'readOnly' } : sandbox === 'workspace-write' ? { type: 'workspaceWrite' } : { type: 'dangerFullAccess' }
}

// ---------- decisões de aprovação ----------

/** O que o servidor oferece em `availableDecisions`. No Windows: `accept`, `acceptWithExecpolicyAmendment`, `cancel`. */
export type DecisaoDoCodex = 'accept' | 'acceptForSession' | 'acceptWithExecpolicyAmendment' | 'decline' | 'cancel'
/** Respondemos SÓ com estas (`decline` não vem na lista mas é aceito: o item sai `declined`). `acceptForSession` e `acceptWithExecpolicyAmendment` NÃO se usam (E0.2b). */
export const DECISOES_USADAS: readonly DecisaoDoCodex[] = ['accept', 'decline', 'cancel']

/** Pedidos do servidor (têm `id`). `item/tool/requestUserInput` e `item/permissions/requestApproval`: responder `cancel` por ora. */
export const PEDIDOS_DO_SERVIDOR = [
  'item/commandExecution/requestApproval',
  'item/fileChange/requestApproval',
  'item/permissions/requestApproval',
  'item/tool/requestUserInput'
] as const
export type PedidoDoServidor = (typeof PEDIDOS_DO_SERVIDOR)[number]

/** `item/commandExecution/requestApproval.params` (medido; o resto é ignorado). */
export interface PedidoDeComandoDoCodex {
  threadId: string
  turnId: string
  itemId: string
  command: string
  cwd: string
  commandActions?: Array<{ type: string; command?: string }>
  availableDecisions?: string[]
}

// ---------- o que a janela do app-server entrega para o uso da conta (C6) ----------

/** `account/rateLimits/read` (resposta) e `account/rateLimits/updated` (`params`): `primary` ≈ 5 h, `secondary` ≈ semana. Inteiro 0–100. */
export interface LimiteDoCodex { usedPercent: number; windowDurationMins: number; /** SEGUNDOS desde 1970 (o `reseta` do uso da conta é em ms: multiplicar por 1000) */ resetsAt?: number }
export interface LimitesDoCodex { primary?: LimiteDoCodex | null; secondary?: LimiteDoCodex | null; planType?: string | null }

// ---------- o que se manda ao app-server (pedidos puros, frente A) ----------

export interface OpcoesDoTurno {
  threadId: string
  texto: string
  modo: ModoDePermissao
  /** Ausente = o do config do usuário. */
  modelo?: string
  /** `low`/`medium`/`high`… Vai em TODO turno (sem ele vale o `high` do config do usuário, E0.5). Ausente = não manda. */
  esforco?: string
}

const entradaDeTexto = (texto: string): Array<{ type: 'text'; text: string; text_elements: never[] }> => [{ type: 'text', text: texto, text_elements: [] }]

export const pedidoInitialize = (id: IdRpc, versaoDoApp: string): PedidoRpc => ({
  id,
  method: 'initialize',
  params: { clientInfo: { name: 'orkester', title: 'Orkester', version: versaoDoApp }, capabilities: null }
})

export const avisoInitialized = (): PedidoRpc => ({ method: 'initialized' })

/** `thread/start`: pasta, modelo (se o cartão tem) e o modo (`approvalPolicy` + `sandbox`), como medido no E0. */
export const pedidoThreadStart = (id: IdRpc, o: { cwd: string; modo: ModoDePermissao; modelo?: string }): PedidoRpc => {
  const { approvalPolicy, sandbox } = modoDoCodex(o.modo)
  return { id, method: 'thread/start', params: { cwd: o.cwd, ...(o.modelo ? { model: o.modelo } : {}), approvalPolicy, sandbox, ephemeral: false } }
}

/** `thread/resume`: SEMPRE com o modelo do cartão (sem ele o Codex retoma com o do config e avisa, E0 C4). `excludeTurns` não devolve o histórico (o cache do Orkester é a conversa na tela). */
export const pedidoThreadResume = (id: IdRpc, o: { threadId: string; modelo?: string }): PedidoRpc => ({
  id,
  method: 'thread/resume',
  params: { threadId: o.threadId, ...(o.modelo ? { model: o.modelo } : {}), excludeTurns: true }
})

/**
 * 1.9.17: `thread/items/list` (medido no E0.2, 0.177.4): uma página do histórico da thread, SEM `thread/resume` e sem gravar nada
 * nela. `cursor` ausente = a 1ª página. O servidor corta em ~100 por página mesmo pedindo mais.
 */
export const pedidoThreadItemsList = (id: IdRpc, o: { threadId: string; cursor?: string | null; limite?: number; /** `sortDirection: 'desc'` (medido no 0.177.4; sem ele vem do mais antigo) */ maisNovoPrimeiro?: boolean }): PedidoRpc => ({
  id,
  method: 'thread/items/list',
  params: { threadId: o.threadId, ...(o.limite ? { limit: o.limite } : {}), ...(o.cursor ? { cursor: o.cursor } : {}), ...(o.maisNovoPrimeiro ? { sortDirection: 'desc' } : {}) }
})

/** A resposta de uma página → as entradas e o cursor da seguinte (`undefined` = acabou). Tolerante: o que não se entende vira nada. */
export function paginaDeItens(resultado: unknown): { entradas: Array<{ turnId: string; item: unknown; startedAtMs?: number; completedAtMs?: number }>; proximo?: string } {
  const r = objeto(resultado)
  const dados = Array.isArray(r?.data) ? r.data : []
  const entradas = dados.flatMap((d) => {
    const e = objeto(d)
    if (!e || e.item === undefined || e.item === null) return []
    const ini = typeof e.startedAtMs === 'number' ? e.startedAtMs : undefined
    const fim = typeof e.completedAtMs === 'number' ? e.completedAtMs : undefined
    return [{ turnId: texto(e.turnId), item: e.item, ...(ini !== undefined ? { startedAtMs: ini } : {}), ...(fim !== undefined ? { completedAtMs: fim } : {}) }]
  })
  const proximo = texto(r?.nextCursor)
  return { entradas, ...(proximo ? { proximo } : {}) }
}

/** `turn/start`: texto + esforço + o modo de agora (vale a partir deste turno, regras 5 e tabela de modos) + o modelo do cartão. */
export const pedidoTurnStart = (id: IdRpc, o: OpcoesDoTurno): PedidoRpc => {
  const { approvalPolicy } = modoDoCodex(o.modo)
  return {
    id,
    method: 'turn/start',
    params: {
      threadId: o.threadId,
      input: entradaDeTexto(o.texto),
      ...(o.esforco ? { effort: o.esforco } : {}),
      ...(o.modelo ? { model: o.modelo } : {}),
      approvalPolicy,
      sandboxPolicy: sandboxDoTurno(o.modo)
    }
  }
}

/** `turn/steer`: mensagem com o turno aberto (E0.6). */
export const pedidoTurnSteer = (id: IdRpc, o: { threadId: string; turnId: string; texto: string }): PedidoRpc => ({
  id,
  method: 'turn/steer',
  params: { threadId: o.threadId, expectedTurnId: o.turnId, input: entradaDeTexto(o.texto) }
})

export const pedidoTurnInterrupt = (id: IdRpc, o: { threadId: string; turnId: string }): PedidoRpc => ({ id, method: 'turn/interrupt', params: { threadId: o.threadId, turnId: o.turnId } })

/** Resposta a um pedido do servidor (aprovação): `{id, result: {decision}}` (E0). */
export const respostaDeDecisao = (id: IdRpc, decision: DecisaoDoCodex): RespostaRpc => ({ id, result: { decision } })
/** Pedido do servidor que o Orkester não atende (permissão extra, pergunta ao usuário): erro, para o Codex não esperar para sempre. */
export const respostaNaoSuportada = (id: IdRpc): RespostaRpc => ({ id, error: { code: -32601, message: 'não suportado pelo Orkester' } })

// ---------- normalizações ----------

type Json = Record<string, unknown>
const objeto = (v: unknown): Json | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null)
const texto = (v: unknown): string => (typeof v === 'string' ? v : '')

/** `userAgent` do `initialize` ("orkester/0.177.4 (Windows…)") → "0.177.4". */
export function versaoDoCodex(userAgent: unknown): string | undefined {
  const m = texto(userAgent).match(/\/(\d+\.\d+\.\d+[\w.+-]*)/)
  return m?.[1]
}

/**
 * `availableDecisions` como o servidor manda: texto (`accept`) ou objeto com uma chave (`{acceptWithExecpolicyAmendment: {…}}`).
 * Vira lista de nomes. Sem a lista (ou vazia): `undefined` (a tela cai nos botões de hoje).
 */
export function decisoesOferecidas(bruto: unknown): string[] | undefined {
  if (!Array.isArray(bruto)) return undefined
  const nomes = bruto.map((d) => (typeof d === 'string' ? d : (Object.keys(objeto(d) ?? {})[0] ?? ''))).filter(Boolean)
  return nomes.length ? nomes : undefined
}

/** Estado do `turn.status` do app-server → resultado da rodada. */
const RESULTADO_DO_TURNO: Record<string, ResultadoDaRodada> = { completed: 'ok', interrupted: 'interrompida', failed: 'erro' }

/** O nome da ferramenta de um comando: o shell do Codex no Windows é o PowerShell; fora dele, `Bash`. */
const ehPowerShell = (comando: string): boolean => /powershell|pwsh/i.test(comando)

/** O comando como a pessoa o leu: `commandActions[0].command` (sem o invólucro `powershell.exe -Command '…'`), senão o comando inteiro. */
function comandoLegivel(comando: string, acoes: unknown): string {
  const a = Array.isArray(acoes) ? objeto(acoes[0]) : null
  const limpo = texto(a?.command).trim()
  return limpo || comando
}

/** Os blocos de texto de uma mensagem do usuário (`content: [{type:'text', text}]`). */
function textoDoUsuario(conteudo: unknown): string {
  if (!Array.isArray(conteudo)) return ''
  return conteudo
    .map((b) => {
      const o = objeto(b)
      return o && o.type === 'text' ? texto(o.text) : ''
    })
    .filter(Boolean)
    .join('\n')
}

export { conteudoDoDiff }

/**
 * `fileChange` por ESQUEMA (no Windows o Codex edita por comando do PowerShell, E0.2a; nada disto foi visto ao vivo):
 * `changes: [{path, kind: {type: add|update|delete}, diff}]` → uma ferramenta `Write` (arquivo novo) ou `Edit`.
 */
function ferramentaDeArquivo(item: Json): { nome: string; entrada: Json } {
  const mudancas = Array.isArray(item.changes) ? item.changes.map(objeto).filter((m): m is Json => !!m) : []
  const primeira = mudancas[0]
  const tipo = texto(objeto(primeira?.kind)?.type) || texto(primeira?.kind)
  const nome = tipo === 'add' ? 'Write' : 'Edit'
  const diff = texto(primeira?.diff)
  return {
    nome,
    entrada: {
      file_path: texto(primeira?.path),
      ...(mudancas.length ? { diff, ...(tipo ? { tipo } : {}) } : {}),
      ...(mudancas.length > 1 ? { arquivos: mudancas.map((m) => texto(m.path)).filter(Boolean) } : {})
    }
  }
}

// ---------- o leitor ----------

/** Resposta de `initialize`/`thread/start`/`thread/resume` → o evento `iniciou` do chat. */
export function iniciouDaThread(thread: unknown, versao: string | undefined, modo: ModoDePermissao): EventoDoChat | null {
  const t = objeto(thread)
  const id = texto(t?.id)
  if (!t || !id) return null
  return { tipo: 'iniciou', sessao: id, ...(texto(t.model) ? { modelo: texto(t.model) } : {}), modo, ...(versao ? { versao } : {}) }
}

/**
 * Normalizador: um aviso (ou pedido) do app-server vira zero ou mais eventos do chat. Guarda só o que precisa entre as
 * mensagens: o número do bloco de texto de cada fala, os itens de arquivo (para o pedido de aprovação ter o que mostrar)
 * e os comandos vistos. Tolerante: método que não conhece, campo faltando, tipo errado = nada (0.172 → 0.177 em 6 dias).
 * Não trata as RESPOSTAS (`result`) aos nossos pedidos: isso é do motor.
 */
export class LeitorDoCodex {
  private blocos = new Map<string, number>()
  private proximoBloco = 1
  private arquivos = new Map<string, Json>()
  private comandos = new Set<string>()

  lerObjeto(m: MensagemDoServidor): EventoDoChat[] {
    try {
      if (!m || typeof m.method !== 'string') return []
      const p = objeto(m.params) ?? {}
      switch (m.method) {
        case 'item/started':
          return this.itemComecou(objeto(p.item))
        case 'item/completed':
          return this.itemAcabou(objeto(p.item))
        case 'item/agentMessage/delta': {
          const delta = texto(p.delta)
          const id = texto(p.itemId)
          if (!delta || !id) return []
          let bloco = this.blocos.get(id)
          if (!bloco) this.blocos.set(id, (bloco = this.proximoBloco++))
          return [{ tipo: 'texto-delta', bloco, texto: delta }]
        }
        case 'turn/completed':
          return this.turnoAcabou(objeto(p.turn))
        case 'error': {
          const e = objeto(p.error)
          // `willRetry`: o Codex tenta de novo sozinho; só o erro final vira aviso
          return p.willRetry === true ? [] : [{ tipo: 'aviso', texto: `O Codex deu erro: ${texto(e?.message) || 'sem detalhe'}`, grave: true }]
        }
        case 'item/commandExecution/requestApproval':
        case 'item/fileChange/requestApproval':
          return m.id === undefined ? [] : this.pedido(m.method, String(m.id), p)
        default:
          return []
      }
    } catch {
      return []
    }
  }

  private itemComecou(item: Json | null): EventoDoChat[] {
    if (!item) return []
    const id = texto(item.id)
    switch (item.type) {
      case 'userMessage': {
        const t = separarAviso(textoDoUsuario(item.content))
        return t.texto || t.aviso ? [{ tipo: 'usuario', texto: t.texto, ...(t.aviso ? { aviso: t.aviso } : {}) }] : []
      }
      case 'commandExecution': {
        if (!id) return []
        this.comandos.add(id)
        const comando = texto(item.command)
        return [{ tipo: 'ferramenta', id, nome: ehPowerShell(comando) ? 'PowerShell' : 'Bash', entrada: { command: comandoLegivel(comando, item.commandActions), cwd: texto(item.cwd) } }]
      }
      case 'fileChange': {
        if (!id) return []
        this.arquivos.set(id, item)
        if (this.arquivos.size > 200) this.arquivos.delete(this.arquivos.keys().next().value as string)
        const f = ferramentaDeArquivo(item)
        return [{ tipo: 'ferramenta', id, nome: f.nome, entrada: f.entrada }]
      }
      default:
        return []
    }
  }

  private itemAcabou(item: Json | null): EventoDoChat[] {
    if (!item) return []
    const id = texto(item.id)
    switch (item.type) {
      case 'agentMessage': {
        this.blocos.delete(id)
        const t = texto(item.text)
        return t ? [{ tipo: 'texto', texto: t }] : []
      }
      case 'reasoning': {
        const resumo = Array.isArray(item.summary) ? item.summary.map(texto).filter(Boolean).join('\n') : ''
        return [{ tipo: 'pensamento', texto: resumo }]
      }
      case 'commandExecution': {
        if (!id) return []
        this.comandos.delete(id)
        const estado = texto(item.status)
        const saida = texto(item.aggregatedOutput)
        const recusado = estado === 'declined'
        const falhou = estado === 'failed' || (typeof item.exitCode === 'number' && item.exitCode !== 0)
        return [{ tipo: 'resultado', id, erro: recusado || falhou, texto: recusado ? 'recusado' : saida }]
      }
      case 'fileChange': {
        if (!id) return []
        this.arquivos.delete(id)
        const estado = texto(item.status)
        return [{ tipo: 'resultado', id, erro: estado === 'declined' || estado === 'failed', texto: estado === 'declined' ? 'recusado' : '' }]
      }
      default:
        return []
    }
  }

  private turnoAcabou(turno: Json | null): EventoDoChat[] {
    if (!turno) return []
    this.blocos.clear()
    const resultado = RESULTADO_DO_TURNO[texto(turno.status)] ?? 'ok'
    const erro = objeto(turno.error)
    const duracaoMs = typeof turno.durationMs === 'number' ? turno.durationMs : undefined
    return [{ tipo: 'fim', resultado, ...(resultado === 'erro' ? { erro: texto(erro?.message) || 'a rodada falhou' } : {}), ...(duracaoMs !== undefined ? { duracaoMs } : {}) }]
  }

  private pedido(metodo: string, id: string, p: Json): EventoDoChat[] {
    const usoId = texto(p.itemId)
    const decisoes = decisoesOferecidas(p.availableDecisions)
    if (metodo === 'item/commandExecution/requestApproval') {
      const comando = texto(p.command)
      if (!comando) return []
      const nome = ehPowerShell(comando) ? 'PowerShell' : 'Bash'
      return [
        {
          tipo: 'permissao',
          pedido: {
            id,
            usoId,
            ferramenta: nome,
            entrada: { command: comandoLegivel(comando, p.commandActions), cwd: texto(p.cwd) },
            ...(texto(p.reason) ? { descricao: texto(p.reason) } : {}),
            sugestoes: [],
            ...(decisoes ? { decisoes } : {})
          }
        }
      ]
    }
    const item = this.arquivos.get(usoId)
    const f = item ? ferramentaDeArquivo(item) : { nome: 'Edit', entrada: {} }
    return [
      {
        tipo: 'permissao',
        pedido: { id, usoId, ferramenta: f.nome, entrada: f.entrada, ...(texto(p.reason) ? { descricao: texto(p.reason) } : {}), sugestoes: [], ...(decisoes ? { decisoes } : {}) }
      }
    ]
  }
}

/** Os métodos de pedido do servidor que o Orkester atende com uma decisão de aprovação. */
export const PEDIDOS_DE_APROVACAO: readonly string[] = ['item/commandExecution/requestApproval', 'item/fileChange/requestApproval']
