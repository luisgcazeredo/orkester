// Chat (1.9.13, frente C): o que a caixa, o `ork` e o MCP precisam saber de um cartão em modo chat.
//
// PURO (sem Electron, sem disco, sem importar `terminais.ts`): a prova roda sem o app. Quem abre o processo do chat
// (frente A, `motorChat.ts`) registra aqui uma **ponte** por cartão; a caixa, `situacao`, `ork teclas`, `ork motor` e o MCP
// só falam com a ponte. Assim o contrato da caixa não muda (1.9.13 §0.6): as dependências dela é que ramificam pelo motor.
//
// Regra que não muda (1.9.11 §7): pedido de permissão só o USUÁRIO responde (IPC da janela). Nada aqui responde permissão.
import type { SituacaoDoAgente } from '../shared/automacoes'
import type { EstadoDoChat, MotorDoCartao, QuandoTrocar, ResultadoDaTroca } from '../shared/chat'
import type { ResultadoDoEnvio } from './envio'

/** O que o motor do chat (A) oferece por cartão. Só isto; o resto do motor é dele. */
export interface PonteDoChat {
  /** O processo do chat está vivo (aceita mensagem). */
  vivo(): boolean
  /** Estado de agora: `situacao` (rodada aberta → trabalhando, permissão pendente → pergunta, ocioso → livre). */
  estado(): EstadoDoChat
  /**
   * Manda uma mensagem de usuário e confirma pelo eco (`--replay-user-messages`): `saiu` quando o eco volta,
   * `incerto` se não voltar em ~10 s, `ficou` se nem foi (processo morto). `de` = quem mandou (selo "de <nome>" no chat).
   */
  enviar(texto: string, de?: string): Promise<ResultadoDoEnvio>
  /** `interrupt` do protocolo: para a rodada, nada é desfeito. */
  interromper(): Promise<boolean>
}

/** Troca chat ⇄ terminal (a `trocarMotor` da frente A, no processo principal). */
export type TrocadorDeMotor = (id: string, alvo: MotorDoCartao, quando: QuandoTrocar) => Promise<ResultadoDaTroca>

const pontes = new Map<string, PonteDoChat>()
let trocador: TrocadorDeMotor | null = null

/** A frente A chama quando o processo do chat nasce. */
export function registrarChat(id: string, ponte: PonteDoChat): void {
  pontes.set(id, ponte)
}
/** A frente A chama quando o processo do chat sai ou é trocado por terminal (só tira se ainda for a mesma ponte). */
export function tirarChat(id: string, ponte?: PonteDoChat): void {
  if (!ponte || pontes.get(id) === ponte) pontes.delete(id)
}
export const chatDe = (id: string): PonteDoChat | undefined => pontes.get(id)
/** A frente A chama uma vez, ao subir o app. */
export function definirTrocadorDeMotor(fn: TrocadorDeMotor | null): void {
  trocador = fn
}
export const trocadorDeMotor = (): TrocadorDeMotor | null => trocador

/** O cartão é de chat? (Ausente = terminal: quadro antigo abre igual, sem migração.) */
export const emModoChat = (espec: { motor?: MotorDoCartao }): boolean => espec.motor === 'chat'

// ---------- situação ----------

/**
 * A situação de um cartão em chat: sai do estado da conversa, nunca da tela. Sem processo, sem ponte ou ponte morta =
 * `encerrado` (a caixa não entrega a quem não existe).
 */
export function situacaoDoCartaoEmChat(temProcesso: boolean, ponte: PonteDoChat | undefined): SituacaoDoAgente {
  if (!temProcesso || !ponte || !ponte.vivo()) return 'encerrado'
  return ponte.estado().situacao
}

// ---------- quem mandou (selo "de <nome>") ----------

const ORIGENS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^\[ork · entrega de "([^"\n]+)"\]/, (m) => m[1]],
  [/^\[ork · recado da página "([^"\n]+)"\]/, (m) => `página ${m[1]}`],
  [/^\[ork · recado do fluxo "([^"\n]+)"\]/, (m) => `fluxo ${m[1]}`],
  [/^\[ork · kanban\]/, () => 'kanban'],
  [/^\[ork · aviso do Orkester\]/, () => 'Orkester']
]

/** Quem mandou um recado, lido do cabeçalho que a caixa põe (`textoDoRecado`). Pedido não tem cabeçalho: ver `lembrarOrigem`. */
export function origemDoCabecalho(texto: string): string | undefined {
  for (const [padrao, nome] of ORIGENS) {
    const m = texto.match(padrao)
    if (m) return nome(m)
  }
  return undefined
}

const origens = new Map<string, { de: string; ate: number }>()
const VALE_MS = 10 * 60_000
const chaveDaOrigem = (para: string, texto: string): string => `${para}\u0000${texto}`

/** O `ork pedir` anota quem pediu (o texto do pedido vai cru, sem cabeçalho); a caixa digita depois e `origemDe` devolve. */
export function lembrarOrigem(para: string, texto: string, de: string, agora = Date.now()): void {
  for (const [k, v] of origens) if (v.ate < agora) origens.delete(k)
  origens.set(chaveDaOrigem(para, texto), { de, ate: agora + VALE_MS })
}

/** Quem mandou este texto a este cartão: o cabeçalho, ou o que `lembrarOrigem` anotou. Anotado vale uma vez só. */
export function origemDe(para: string, texto: string, agora = Date.now(), gastar = true): string | undefined {
  // o que o `ork pedir` anotou vale ANTES do cabeçalho: um pedido que começa com `[ork · aviso do Orkester]` não falsifica o selo (revisão B+C, 6)
  const k = chaveDaOrigem(para, texto)
  const achou = origens.get(k)
  if (gastar) origens.delete(k)
  if (achou && achou.ate >= agora) return achou.de
  return origemDoCabecalho(texto)
}

/** Gasta a anotação de um pedido já enviado (enquanto não saiu, ela fica para a próxima tentativa). */
export function gastarOrigem(para: string, texto: string): void {
  origens.delete(chaveDaOrigem(para, texto))
}

// ---------- as dependências da caixa que mudam com o motor ----------

/**
 * O pedaço de `DependenciasDaCaixa` (caixa.ts) que fala com o destino. Cartão em chat: não há campo de tela, então
 * `retomar` = `sem-marca`, `marcaNoCampo` = false, `campo` = `sem-campo`, `segundoPlano` = falso (o `-p` não tem rodapé).
 * `digitar` manda a mensagem em JSON e confirma pelo eco; nunca `ficou` por rascunho (a caixa do chat é separada).
 */
export function depsDaCaixaEmChat(achar: (id: string) => PonteDoChat | undefined) {
  return {
    segundoPlano: async (_id: string): Promise<boolean> => false,
    digitar: async (id: string, texto: string): Promise<ResultadoDoEnvio> => {
      const p = achar(id)
      if (!p || !p.vivo()) return 'ficou'
      // permissão pendente: a mensagem esperaria atrás dela; a caixa já não entrega nesse estado, mas o destino pode ter mudado
      if (p.estado().situacao === 'pergunta') return 'ficou'
      const r = await p.enviar(texto, origemDe(id, texto, Date.now(), false))
      if (r !== 'ficou') gastarOrigem(id, texto)
      return r
    },
    // `ficou` no chat garante que NADA foi escrito: reenviar com ele livre não duplica (revisão B+C, 5). Ocupado ou morto: espera.
    retomar: async (id: string, texto: string): Promise<ResultadoDoEnvio | 'sem-marca'> => {
      const p = achar(id)
      if (!p || !p.vivo() || p.estado().situacao !== 'livre') return 'sem-marca'
      const r = await p.enviar(texto, origemDe(id, texto, Date.now(), false))
      if (r !== 'ficou') gastarOrigem(id, texto)
      return r
    },
    marcaNoCampo: async (_id: string, _texto: string): Promise<boolean> => false,
    campo: async (_id: string, _texto: string): Promise<'com-marca' | 'sem-marca' | 'sem-campo'> => 'sem-campo'
  }
}

// ---------- ork teclas ----------

/** O que `ork teclas` faz num cartão em chat: `esc` interrompe, `enter` não tem campo, o resto é recusado. */
export function planoDeTeclasNoChat(nome: string, teclas: string[], situacao?: SituacaoDoAgente): { interromper: boolean } {
  let interromper = false
  for (const t of teclas.map((x) => x.toLowerCase())) {
    if (t === 'esc') interromper = true
    else if (t !== 'enter') throw new Error(`"${nome}" está em modo chat: não há tela para apertar teclas. Use \`ork pedir "${nome}" "texto"\` (só \`esc\` interrompe a rodada).`)
  }
  // interromper com um pedido de permissão aberto negaria, em nome do usuário, um pedido que só ele responde (revisão B+C, 2)
  if (interromper && situacao === 'pergunta') {
    throw new Error(`"${nome}" espera o usuário aceitar ou rejeitar um pedido de permissão: só ele responde, e esc não foi enviado. Avise o usuário.`)
  }
  return { interromper }
}

// ---------- ork motor ----------

export const NOMES_DO_MOTOR: Record<MotorDoCartao, string> = { chat: 'chat', terminal: 'terminal' }

/** `chat`/`terminal` (sem caixa nem acento errado); qualquer outra coisa é erro de uso. */
export function lerMotorPedido(texto: string | undefined): MotorDoCartao {
  const t = (texto ?? '').trim().toLowerCase()
  if (t === 'chat' || t === 'terminal') return t
  throw new Error('diga o motor: chat ou terminal (ork motor <cartão> chat|terminal)')
}

/** `terminar` (padrão: livre troca na hora, ocupado arma e troca quando ele terminar) ou `interromper` (só o usuário). */
export function lerQuandoTrocar(texto: string | number | true | undefined, porUsuario: boolean): QuandoTrocar {
  if (texto === undefined) return 'terminar'
  const t = String(texto).trim().toLowerCase()
  if (t === 'terminar') return 'terminar'
  if (t === 'interromper') {
    if (!porUsuario) throw new Error('só o usuário interrompe o trabalho de um cartão para trocar o motor: use --quando terminar')
    return 'interromper'
  }
  throw new Error('--quando é terminar ou interromper')
}

/**
 * As recusas de `ork motor`, na ordem: regra de quem pode (agente: só cartão que ele abriu e nunca o próprio; usuário:
 * qualquer um) e o que o cartão aceita (só Claude tem chat; o motor pedido já é o atual). `null` = pode trocar.
 */
export function recusaDeMotor(
  alvo: { id: string; nome: string; agente: string; motor?: MotorDoCartao; criadoPor?: string },
  quem: { tipo: 'agente'; id: string } | { tipo: 'usuario' },
  pedido: MotorDoCartao
): string | null {
  if (quem.tipo === 'agente') {
    if (alvo.id === quem.id) return 'você não troca o seu próprio cartão: isso encerraria você no meio deste comando'
    if (alvo.criadoPor !== quem.id) return `"${alvo.nome}" não foi aberto por você: só o dono troca o motor de um cartão (ou o usuário, pelo cartão ou pelo MCP)`
  }
  if (alvo.agente !== 'claude') {
    return alvo.agente === 'codex'
      ? `"${alvo.nome}" é um Codex: o chat é só do Claude por enquanto (o Codex segue em terminal)`
      : `"${alvo.nome}" é um shell: não tem chat`
  }
  const atual: MotorDoCartao = alvo.motor === 'chat' ? 'chat' : 'terminal'
  if (atual === pedido) return `"${alvo.nome}" já está em ${NOMES_DO_MOTOR[atual]}`
  return null
}

/** A frase de volta de `ork motor`, para quem chamou saber o que aconteceu. */
export function textoDaTroca(nome: string, alvo: MotorDoCartao, r: ResultadoDaTroca): string {
  if (!r.ok && r.bloqueio === 'sem-confianca') {
    throw new Error(
      `não troquei "${nome}" para ${NOMES_DO_MOTOR[alvo]}: o Claude ainda não confia na pasta dele, e o chat só abre em pasta confiada. ` +
        'O usuário precisa confiar pela tela ("Confiar no repositório" ou "Confiar nesta pasta", no cartão), ou o cartão fica em terminal; o cartão não foi mexido.'
    )
  }
  if (!r.ok) throw new Error(`não troquei "${nome}" para ${NOMES_DO_MOTOR[alvo]}: ${r.motivo}`)
  return r.quando === 'armada'
    ? `"${nome}" está trabalhando: a troca para ${NOMES_DO_MOTOR[alvo]} fica armada e acontece quando ele terminar (a conversa continua, é a mesma).`
    : `"${nome}" agora está em ${NOMES_DO_MOTOR[alvo]}; a conversa continua (é a mesma).`
}
