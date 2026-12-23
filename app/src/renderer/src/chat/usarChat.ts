import { useSyncExternalStore } from 'react'
import type { ApiChat, BloqueioDoChat, EstadoDoChat, EventoDoChat, MotorDoCartao, QuandoTrocar, RespostaDePermissao, ResultadoDaTroca } from '../../../shared/chat'
import type { CartaoDePermissao } from '../../../shared/permissaoDoChat'
import { aplicar, aplicarItens, MODELO_VAZIO, type ModeloDaConversa } from './linhaDoTempo'
import { decidirHistorico, devePedirQuandoOEstadoChega, deveImportarHistoricoCodex, eventosQueFaltam, type SituacaoDoHistorico } from './historicoCodexTela'

// O estado de cada conversa na janela (1.9.13, frente D). Uma conversa é ligada por quantas telas a mostram (cartão do
// Quadro, página Chat): a primeira liga ao processo principal, a última desliga. O processo continua rodando sem a janela.
// O texto chegando e o código ao vivo vêm aos pedaços: a tela só é avisada umas 8 vezes por segundo.

export interface VistaDaConversa {
  modelo: ModeloDaConversa
  estado: EstadoDoChat | null
  /** O diff que o principal montou contra o arquivo de hoje, por pedido (`request_id`). Sem ele, a tela calcula só pelo pedido. */
  cartoes: Record<string, CartaoDePermissao>
  /** Quantas falas vieram de rodadas feitas no terminal. */
  mensagensDoTerminal: number
  /** Mensagens que o usuário mandou com o agente ocupado: entram quando ele terminar. */
  fila: string[]
  /** `ligar` voltou nulo: o cartão não tem conversa (processo fechado, motor em terminal). */
  semConversa: boolean
  carregando: boolean
  /** 1.9.17: o histórico do Codex (app-server) chegando; o retrato do cache já está na tela. */
  historicoCodex: SituacaoDoHistorico
  /** O histórico passou do teto: só a cauda veio. */
  historicoTruncado: boolean
  /** Por que o histórico não veio (o retrato do cache fica). */
  historicoMotivo: string
  /** Deu `fim` com ninguém olhando. */
  naoLida: boolean
}

interface Interno {
  refs: number
  vista: VistaDaConversa
  desligar?: () => void
  /** Quem está olhando agora (para a marca "não lida"). */
  vendo: number
  agendado: ReturnType<typeof setTimeout> | null
  vistosAteOFim: number
  /** Quando a última mensagem da fila foi mandada e o agente ainda não mostrou `trabalhando` (M6: uma por vez). */
  enviandoDesde: number
  /** Eventos que chegaram enquanto o histórico do Codex vinha: reaplicados por cima dele. */
  durante?: EventoDoChat[]
  /** O agente que o último a dizer informou (só o Codex tem histórico a importar). */
  agente?: string
  /** Sobe quando o agente muda: a resposta de um histórico pedido antes disso é descartada. */
  trocas?: number
  /** O retrato inicial já foi aplicado: a importação do `ligar` cuida do 1º pedido; um estado que chega antes dele não pede por conta própria. */
  retratoAplicado?: boolean
}

/** O que você estava escrevendo em cada barra (a barra desmonta quando o cartão sai da tela). Também recebe de volta a fila que não saiu. */
export const rascunhos = new Map<string, string>()
const ESPERA_DO_ENVIO_MS = 15_000

const INTERVALO = 125
const conversas = new Map<string, Interno>()
const ouvintes = new Map<string, Set<() => void>>()
const ouvintesGerais = new Set<() => void>()

/** A API do chat. Só no autoteste (`window.ork.autoteste`) a ponte de mentira `window.__chatDeTeste` vale; em produção nunca (L8). */
function api(): ApiChat {
  return (window.ork.autoteste ? (window as unknown as { __chatDeTeste?: ApiChat }).__chatDeTeste : undefined) ?? window.ork.chat
}

const vazia = (): VistaDaConversa => ({ modelo: MODELO_VAZIO, estado: null, cartoes: {}, mensagensDoTerminal: 0, fila: [], semConversa: false, carregando: true, historicoCodex: 'nenhum', historicoTruncado: false, historicoMotivo: '', naoLida: false })

let versaoGeral = 0

function avisar(id: string): void {
  versaoGeral++
  ouvintes.get(id)?.forEach((o) => o())
  ouvintesGerais.forEach((o) => o())
}

function mudar(id: string, parcial: Partial<VistaDaConversa>, devagar = false): void {
  const c = conversas.get(id)
  if (!c) return
  c.vista = { ...c.vista, ...parcial }
  if (!devagar) {
    if (c.agendado) clearTimeout(c.agendado)
    c.agendado = null
    avisar(id)
  } else if (!c.agendado) {
    c.agendado = setTimeout(() => {
      c.agendado = null
      avisar(id)
    }, INTERVALO)
  }
}

function receber(id: string, ev: EventoDoChat): void {
  const c = conversas.get(id)
  if (!c) return
  if (ev.tipo === 'estado') {
    if (ev.estado.situacao !== 'livre') c.enviandoDesde = 0 // ele começou: a próxima da fila pode esperar a vez dela
    mudar(id, { estado: ev.estado })
    void drenarFila(id)
    if (c.retratoAplicado && devePedirQuandoOEstadoChega(c.vista.historicoCodex, ev.estado, c.agente)) void importarHistoricoDoCodex(id, c, ev.estado, c.agente)
    return
  }
  c.durante?.push(ev)
  const modelo = aplicar(c.vista.modelo, ev, Date.now())
  const cartoes = ev.tipo === 'permissao' && ev.cartao ? { ...c.vista.cartoes, [ev.pedido.id]: ev.cartao } : ev.tipo === 'permissao-resolvida' && c.vista.cartoes[ev.id] ? Object.fromEntries(Object.entries(c.vista.cartoes).filter(([k]) => k !== ev.id)) : c.vista.cartoes
  const naoLida = ev.tipo === 'fim' && c.vendo === 0 ? true : c.vista.naoLida
  mudar(id, { modelo, naoLida, cartoes }, ev.tipo === 'texto-delta' || ev.tipo === 'ao-vivo')
}

/** Estado livre com mensagem na fila: manda a próxima (uma por vez). */
async function drenarFila(id: string): Promise<void> {
  const c = conversas.get(id)
  if (!c || !c.vista.fila.length) return
  const situacao = c.vista.estado?.situacao
  if (situacao !== 'livre') return
  // M6: dois `livre` seguidos não mandam duas de uma vez; só depois de ver o agente começar (ou de 15 s sem ele começar)
  if (c.enviandoDesde && Date.now() - c.enviandoDesde < ESPERA_DO_ENVIO_MS) return
  const [proxima, ...resto] = c.vista.fila
  mudar(id, { fila: resto })
  c.enviandoDesde = Date.now()
  const ok = await api().enviar(id, proxima).catch(() => false)
  if (!ok && conversas.get(id) === c) {
    c.enviandoDesde = 0
    mudar(id, { fila: [proxima, ...c.vista.fila] }) // não saiu: volta ao começo da fila
  }
}

/**
 * Lê de novo o retrato da conversa no principal e põe no lugar do que a tela tem (modelo, estado, pedidos). Serve a quem
 * muda o estado por fora do fluxo de eventos (Confiar na pasta: o chat abre depois do clique): a tela não depende de
 * o evento chegar para sair do bloqueio. Devolve o estado lido, ou null se não há conversa.
 */
export async function religarConversa(id: string): Promise<EstadoDoChat | null> {
  const c = conversas.get(id)
  if (!c) return null
  const retrato = await api().ligar(id).catch(() => null)
  if (!retrato || conversas.get(id) !== c) return null
  const cartoes: VistaDaConversa['cartoes'] = {}
  for (const item of retrato.itens) if (item.evento.tipo === 'permissao' && item.evento.cartao) cartoes[item.evento.pedido.id] = item.evento.cartao
  mudar(id, { modelo: aplicarItens(retrato.itens, Date.now()), estado: retrato.estado, cartoes, mensagensDoTerminal: retrato.mensagensDoTerminal, semConversa: false, carregando: false })
  return retrato.estado
}

/**
 * 1l (1.9.16): o principal trocou o PROCESSO do cartão (outro agente, modelo ou esforço) e apagou o cache da conversa; a vista que a
 * tela já tinha seguia mostrando a conversa do agente que saiu. As mensagens da janela ao principal mantêm a ordem: chamado logo
 * depois do `terminal.trocar`, o retrato já vem do processo novo. Sem tela ligada à conversa, não faz nada.
 */
export function religarDepoisDaTroca(id: string): void {
  void religarConversa(id)
}


/**
 * 1.9.17: depois do retrato, o histórico do Codex. O cache já está na tela; troca pelo resultado quando ele chega, e o que
 * chegou ao vivo nesse meio tempo é reaplicado por cima. Falha: o retrato fica e o motivo vai na vista.
 */
async function importarHistoricoDoCodex(id: string, c: Interno, estado: EstadoDoChat | null, agente?: string): Promise<void> {
  if (!deveImportarHistoricoCodex(estado, agente) || c.vista.historicoCodex === 'carregando') return
  const trocas = c.trocas
  c.durante = []
  mudar(id, { historicoCodex: 'carregando', historicoMotivo: '' })
  const r = await api().importarHistoricoCodex(id).catch(() => null)
  // o agente mudou enquanto vinha (mesmo que tenha voltado): não é mais desta conversa, e `durante` já é de outro pedido
  if (c.trocas !== trocas) return
  const guardados = c.durante ?? []
  c.durante = undefined
  if (conversas.get(id) !== c) return
  const d = decidirHistorico(r)
  if (!d.trocar || !r || !r.ok) return mudar(id, { historicoCodex: d.situacao, historicoMotivo: d.motivo })
  const base = aplicarItens(r.itens, Date.now())
  const modelo = eventosQueFaltam(guardados, r.itens).reduce((m, ev) => (ev.tipo === 'estado' ? m : aplicar(m, ev, Date.now())), base)
  mudar(id, { modelo, mensagensDoTerminal: d.mensagensDoTerminal ?? 0, historicoCodex: 'pronto', historicoTruncado: d.truncado, historicoMotivo: '' })
}

/** Liga uma tela à conversa. Devolve a função que a solta. `agente`: só com `codex` o histórico é pedido; vale o último informado. */
export function ligarConversa(id: string, agente?: string): () => void {
  let c = conversas.get(id)
  if (!c) {
    c = { refs: 0, vista: vazia(), vendo: 0, agendado: null, vistosAteOFim: 0, enviandoDesde: 0 }
    conversas.set(id, c)
  }
  c.refs++
  // D4: a conversa já ligada adota o agente informado depois (outra tela, ou a troca Claude ↔ Codex); virou Codex, pede o que faltou
  if (c.refs > 1 && agente !== undefined && agente !== c.agente) {
    c.agente = agente
    c.trocas = (c.trocas ?? 0) + 1
    c.durante = undefined
    mudar(id, { historicoCodex: 'nenhum', historicoTruncado: false, historicoMotivo: '' })
    if (c.retratoAplicado && devePedirQuandoOEstadoChega(c.vista.historicoCodex, c.vista.estado, agente)) void importarHistoricoDoCodex(id, c, c.vista.estado, agente)
  }
  if (c.refs === 1) {
    const mesmo = c
    mesmo.agente = agente
    const guardados: EventoDoChat[] = []
    let pronto = false
    mesmo.desligar = api().aoEvento(id, (ev) => (pronto ? receber(id, ev) : guardados.push(ev)))
    api()
      .ligar(id)
      .then(
        (retrato) => {
          if (conversas.get(id) !== mesmo) return
          if (!retrato) {
            pronto = true
            mudar(id, { semConversa: true, carregando: false })
            return
          }
          const cartoes: VistaDaConversa['cartoes'] = {}
          for (const item of retrato.itens) if (item.evento.tipo === 'permissao' && item.evento.cartao) cartoes[item.evento.pedido.id] = item.evento.cartao
          mudar(id, { modelo: aplicarItens(retrato.itens, Date.now()), estado: retrato.estado, cartoes, mensagensDoTerminal: retrato.mensagensDoTerminal, semConversa: false, carregando: false })
          pronto = true
          mesmo.retratoAplicado = true
          guardados.forEach((g) => receber(id, g))
          void importarHistoricoDoCodex(id, mesmo, mesmo.vista.estado ?? retrato.estado, mesmo.agente)
        },
        () => {
          pronto = true
          if (conversas.get(id) === mesmo) mudar(id, { semConversa: true, carregando: false })
        }
      )
  }
  let solto = false
  return () => {
    if (solto) return
    solto = true
    const atual = conversas.get(id)
    if (!atual) return
    atual.refs--
    if (atual.refs <= 0) {
      // M6: a fila mora aqui; sem tela ela se perderia. O que não saiu volta para a barra de escrita.
      if (atual.vista.fila.length) rascunhos.set(id, [rascunhos.get(id), ...atual.vista.fila].filter(Boolean).join('\n'))
      atual.desligar?.()
      if (atual.agendado) clearTimeout(atual.agendado)
      conversas.delete(id)
      versaoGeral++
      try {
        api().desligar(id)
      } catch {
        // a janela fechando
      }
    }
  }
}

// uma função de assinar POR conversa, sempre a mesma: com uma nova a cada desenho, o React desligava e religava a
// assinatura em todo render (e cada cartão em chat desenha a cada evento)
const assinantes = new Map<string, (ouvinte: () => void) => () => void>()
const assinar = (id: string): ((ouvinte: () => void) => () => void) => {
  let f = assinantes.get(id)
  if (!f) {
    f = (ouvinte) => {
      let s = ouvintes.get(id)
      if (!s) ouvintes.set(id, (s = new Set()))
      s.add(ouvinte)
      return () => void s!.delete(ouvinte)
    }
    assinantes.set(id, f)
  }
  return f
}

const SEM_VISTA: VistaDaConversa = { ...vazia(), carregando: false, semConversa: true }

/** A vista de uma conversa (já ligada por `ligarConversa`). */
export function usarVista(id: string): VistaDaConversa {
  return useSyncExternalStore(assinar(id), () => conversas.get(id)?.vista ?? SEM_VISTA)
}

/** Muda quando QUALQUER conversa ligada muda (a lista da página Chat). */
export function usarTodasAsVistas(): number {
  // M2: um contador que sobe a cada aviso (a soma de tamanhos não mudava quando só o estado mudava: trabalhando → pergunta)
  return useSyncExternalStore((o) => (ouvintesGerais.add(o), () => void ouvintesGerais.delete(o)), () => versaoGeral)
}

export function vistaDe(id: string): VistaDaConversa | undefined {
  return conversas.get(id)?.vista
}

/** A tela da conversa está à vista: zera a marca "não lida". */
export function estouVendo(id: string, vendo: boolean): void {
  const c = conversas.get(id)
  if (!c) return
  c.vendo += vendo ? 1 : -1
  if (vendo && c.vista.naoLida) mudar(id, { naoLida: false })
}

// ---------- ações da tela ----------

/** Manda a mensagem: com o agente livre vai na hora; ocupado, fica na fila e entra quando ele terminar. */
export async function enviarMensagem(id: string, texto: string): Promise<'enviada' | 'na-fila' | 'falhou'> {
  const limpo = texto.trim()
  if (!limpo) return 'falhou'
  const c = conversas.get(id)
  const situacao = c?.vista.estado?.situacao
  if (c && (situacao === 'trabalhando' || situacao === 'pergunta')) {
    mudar(id, { fila: [...c.vista.fila, limpo] })
    return 'na-fila'
  }
  const ok = await api().enviar(id, limpo).catch(() => false)
  return ok ? 'enviada' : 'falhou'
}

/** N1 (1.9.16): o chat do cartão está bloqueado agora (lê o retrato no principal; sem tela ligada também). `null` = sem bloqueio ou sem conversa. */
export const bloqueioDoCartao = (id: string): Promise<BloqueioDoChat | null> =>
  api()
    .ligar(id)
    .then((r) => r?.estado?.bloqueio ?? null)
    .catch(() => null)

export function tirarDaFila(id: string, indice: number): void {
  const c = conversas.get(id)
  if (c) mudar(id, { fila: c.vista.fila.filter((_, i) => i !== indice) })
}

export const interromper = (id: string): Promise<boolean> => api().interromper(id).catch(() => false)
export const mudarModoDoChat = (id: string, modo: Parameters<ApiChat['mudarModo']>[1]): Promise<boolean> => api().mudarModo(id, modo).catch(() => false)
export const responderPermissao = (id: string, r: RespostaDePermissao): Promise<boolean> => api().responderPermissao(id, r).catch(() => false)
export const desarmarTroca = (id: string): void => api().desarmarTroca(id)
export const trocarMotorDoCartao = (id: string, alvo: MotorDoCartao, quando: QuandoTrocar): Promise<ResultadoDaTroca> =>
  api()
    .trocarMotor(id, alvo, quando)
    .catch((e: unknown): ResultadoDaTroca => ({ ok: false, motivo: e instanceof Error ? e.message : 'não deu para trocar' }))

/** B4: o Claude confia na pasta do cartão? E "Confiar nesta pasta": só o clique do usuário (grava uma chave no ~/.claude.json). */
export const pastaConfiavelDoCartao = (id: string): ReturnType<ApiChat['pastaConfiavel']> => api().pastaConfiavel(id)
export const confiarNaPastaDoCartao = (id: string): ReturnType<ApiChat['confiarNaPasta']> => api().confiarNaPasta(id)
