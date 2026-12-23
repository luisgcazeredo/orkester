import { useEffect, useMemo, useRef } from 'react'
import { PRESETS_PADRAO } from '../../../shared/modelo'
import type { RespostaAoAgente } from '../../../shared/api'
import { centroDaTela } from '../quadro/geometria'
import { bloqueioDoCartao, enviarMensagem, ligarConversa, pastaConfiavelDoCartao, rascunhos, usarTodasAsVistas, vistaDe } from '../chat/usarChat'
import { comAprovacao, pedidosAgora, pedidosDoTime, usarPedidosDeAprovacao } from '../chat/usarAprovacao'
import { pedeAprovacaoPorPadrao } from '../chat/preferencias'
import { devolucao } from '../chat/devolucaoAoCampo'
import { primeiraEmEspera } from '../chat/primeiraEmEspera'
import type { PedidoSegurado } from '../../../shared/aprovacao'
import { apagar, criarNaEspaco, fechar, raizDoTime, reabrir, renomear, timeDe as timeDoEspaco, type NovaConversa } from '../paginas/chat/operacoes'
import { depoisDeEnviar, deveLerAConfianca, passoDaConfianca, passoDoCodex, rascunhoDaDesistencia, RITMO_DA_VISTA_MS, type EntregaDaPrimeira } from '../paginas/chat/novaConversa.puro'
import { contarSoNoChat, itensDaLista, type ItemDaLista } from '../paginas/chat/secoes'
import { agora, novoId } from './nos'
import { estado, mudarEspaco, planoAtual, usarLoja } from './nucleo'

// 1.9.14 (Frente C): a API de estado das conversas — criar, renomear, fechar/reabrir, apagar. SEM IPC novo (contrato do A0):
// a janela é dona do espaço, então tudo é `mudarEspaco` + o `sincronizar` que já roda; quem para/retoma o processo é o
// principal, lendo `fechada` e `fora` na espec. A conta de verdade mora em `paginas/chat/operacoes.ts` (pura, com prova).

export type { NovaConversa }
export type { EntregaDaPrimeira }

/**
 * Cria a conversa. Só no Chat (`onde: 'chat'`) vai para o plano `fora`; No Quadro vira cartão em chat, como o botão antigo.
 * Pelo MESMO `abrir` do `ork abrir --funcao`. O prompt da função + a 1ª mensagem saem como primeiro pedido quando o agente
 * ficar pronto (o principal espera). Claude e Codex têm chat: preset de shell volta com erro.
 */
export function criarConversa(
  o: NovaConversa,
  /** `pede`: a caixa "Pede minha aprovação" da Nova conversa (só nesta conversa). Ausente = o padrão de Configurações › Chat. */
  opcoes: { pede?: boolean } = {}
): RespostaAoAgente & { entrega?: Promise<EntregaDaPrimeira> } {
  const e = estado.espaco
  if (!e) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }
  const plano = planoAtual()
  const r = criarNaEspaco(e, o, {
    presets: estado.preferencias.presets,
    funcoes: estado.preferencias.funcoes ?? [],
    presetsPadrao: PRESETS_PADRAO,
    novoId,
    agora,
    // no Quadro, o cartão nasce no meio da tela (como os outros); só no Chat não tem lugar
    ...(o.onde === 'quadro' && plano ? { centro: centroDaTela(plano.camera) } : {})
  })
  if (!r.resposta.ok) return r.resposta
  // 1.9.15: a conversa nova (não a do "+ Agente", que já está sob a chave do time) nasce com a chave da caixa da Nova
  // conversa (que parte do padrão de Configurações › Chat) ou, sem caixa, com o padrão. Vai no mesmo `mudarEspaco`: a espec
  // chega ao principal com a chave antes da 1ª mensagem.
  const idNovo = r.resposta.id
  const comPadrao = !o.criador && idNovo && (opcoes.pede ?? pedeAprovacaoPorPadrao()) ? comAprovacao(r.espaco, new Set([idNovo]), true) : r.espaco
  // Só no Chat não entra no Ctrl+Z (o `fora` fica fora do desfazer); o cartão no Quadro entra, como todo cartão novo
  mudarEspaco(() => comPadrao, o.onde === 'chat' ? false : undefined)
  if (!r.primeiroPedido || !r.resposta.id) return r.resposta
  // Só no Chat a conversa nasce guardada (dormente, sem processo); No Quadro ou pelo "+ Agente", em pasta sem confiança, o
  // processo só existe depois do "Confiar". O caminho do primeiro pedido do cartão só acha conversa com processo e desistia
  // calado (D3). O envio do chat acorda, entrega e, sem confiança, guarda a mensagem; dá para esperar e dizer se falhou.
  const id = r.resposta.id
  const pedido = r.primeiroPedido
  // U8: pasta sem confiança → a mensagem fica guardada aqui e segue sozinha depois do "Confiar nesta pasta"
  const entrega = enviarComTentativas(id, pedido).then((feito) => {
    if (feito === 'sem-confianca') enviarDepoisDeConfiar(id, pedido, o.primeiraMensagem ?? '')
    return feito
  })
  return { ...r.resposta, entrega }
}

/**
 * O principal acabou de receber o espaço novo: a 1ª tentativa pode chegar antes de a conversa existir lá. Pasta sem
 * confiança (U8): o principal não abre o chat, então a tentativa nunca dá certo; quem já conhece o cartão e diz que a pasta
 * não é confiada encerra a espera na hora (em vez de deixar o modal em "Começando…" por 15 s).
 */
async function enviarComTentativas(id: string, texto: string): Promise<EntregaDaPrimeira> {
  // por tempo, não por contagem: com a máquina carregada o processo principal leva mais que 6 × 400 ms para registrar a
  // sessão (`falhou` = nada foi escrito, então repetir não duplica)
  const limite = Date.now() + 15_000
  do {
    if ((await enviarMensagem(id, texto)) !== 'falhou') return 'enviada'
    // `pasta: null` = o principal ainda não conhece o cartão (não é falta de confiança)
    // N1: Codex bloqueado (pasta sem confiança, sem codex…): não espera os 15 s; a 1ª mensagem fica guardada no cartão de bloqueio
    // A confiança do Claude (`~/.claude.json`) não vale para o Codex: ele só encerra pelo bloqueio; falha passageira segue a tentativa
    if (agenteDoCartao(id) === 'codex') {
      if (await bloqueioDoCartao(id)) return 'sem-confianca'
    } else {
      const c = await pastaConfiavelDoCartao(id).catch(() => null)
      if (c && c.pasta !== null && !c.confiavel) return 'sem-confianca'
    }
    await new Promise((r) => setTimeout(r, 400))
  } while (Date.now() < limite)
  return 'falhou'
}

/** O agente do cartão em qualquer plano do espaço aberto (`undefined` = não achou). */
const agenteDoCartao = (id: string): string | undefined => {
  const e = estado.espaco
  if (!e) return undefined
  for (const p of [e, ...e.andares, ...(e.fora ? [e.fora] : [])]) {
    for (const n of p.nos) if (n.tipo === 'terminal' && n.id === id) return n.agente
  }
  return undefined
}

/** O cartão em qualquer plano do espaço aberto na janela: `nenhum` = apagado; `fora-do-chat` = fechado ou virou terminal. */
const situacaoDoCartao = (id: string): 'chat' | 'fora-do-chat' | 'nenhum' => {
  const e = estado.espaco
  if (!e) return 'nenhum'
  for (const p of [e, ...e.andares, ...(e.fora ? [e.fora] : [])]) {
    for (const n of p.nos) if (n.tipo === 'terminal' && n.id === id) return n.fechada || n.motor !== 'chat' ? 'fora-do-chat' : 'chat'
  }
  return 'nenhum'
}

/**
 * U8: a conversa nasceu em pasta sem confiança e a 1ª mensagem ficou guardada aqui. Quando o usuário clica em "Confiar
 * nesta pasta" na faixa da conversa, ela segue sozinha. Nunca some calada (médio 5): se a espera acaba (30 min na janela,
 * "Abrir em terminal", conversa fechada) ou o chat não abre depois do Confiar, o texto vai para a caixa da conversa
 * (`rascunhos`), como o modal faz quando a mensagem não chega. Só uma conversa apagada é esquecida. Trocar de espaço na
 * janela é esperar: o cartão não se acha daqui, e o relógio dos 30 min para até voltar (teto de 6 h).
 *
 * Leitura da confiança (leve 6): a vista da conversa (em memória) é olhada a cada 0,5 s; o `~/.claude.json` só é lido
 * quando a faixa de bloqueio SAI da vista (é o que o "Confiar" faz) e, como relógio de segurança, a cada 10 s (o usuário
 * pode ter confiado por fora). A regra de cada olhada é `passoDaConfianca` / `deveLerAConfianca` (puras, com prova).
 */
export function enviarDepoisDeConfiar(id: string, pedido: string, mensagem = ''): void {
  const espacoId = estado.espaco?.id
  const comeco = Date.now()
  let ultimoRelogio = comeco
  let emCasaMs = 0
  let ultimaLeitura = comeco
  let codexDesde = false
  let confiavel = false
  let confiavelDesde = 0
  let bloqueioAntes: boolean | undefined = vistaDe(id)?.estado ? !!vistaDe(id)?.estado?.bloqueio : undefined
  // M1 (r2): além de guardar em `rascunhos` (a caixa que monta depois lê), entrega à caixa que JÁ está na tela e avisa
  // D3 (1.9.16): enquanto espera o Confiar, o cartão de bloqueio mostra o texto (com Copiar); sai ao enviar, devolver ou esquecer
  primeiraEmEspera.guardar(id, mensagem || pedido)
  const devolver = (): void => {
    primeiraEmEspera.soltar(id)
    const texto = rascunhoDaDesistencia(mensagem, pedido, rascunhos.get(id))
    rascunhos.set(id, texto)
    devolucao.devolver(id, texto)
  }
  const olhar = async (): Promise<void> => {
    const agora = Date.now()
    const noutroEspaco = estado.espaco?.id !== espacoId
    if (codexDesde || (!noutroEspaco && agenteDoCartao(id) === 'codex')) {
      // Codex (D3): sem laço de tentativas nem leitura de confiança; devolve ao rascunho quando o bloqueio sai ou vira terminal
      codexDesde = true
      const ev = vistaDe(id)?.estado
      const p = passoDoCodex({ noutroEspaco, cartao: situacaoDoCartao(id), bloqueioNaTela: ev ? !!ev.bloqueio : undefined, totalMs: agora - comeco })
      if (p === 'rascunho') return devolver()
      if (p === 'esquecer') return void primeiraEmEspera.soltar(id)
      return void setTimeout(() => void olhar(), RITMO_DA_VISTA_MS)
    }
    if (!noutroEspaco) emCasaMs += agora - ultimoRelogio
    ultimoRelogio = agora
    const estadoDaVista = vistaDe(id)?.estado
    const bloqueioAgora = estadoDaVista ? !!estadoDaVista.bloqueio : undefined
    if (!noutroEspaco && deveLerAConfianca({ bloqueioAntes, bloqueioAgora, desdeALeituraMs: agora - ultimaLeitura })) {
      ultimaLeitura = agora
      const c = await pastaConfiavelDoCartao(id).catch(() => null)
      confiavel = !!c && c.pasta !== null && c.confiavel
      if (confiavel && !confiavelDesde) confiavelDesde = Date.now()
      if (!confiavel) confiavelDesde = 0
    }
    bloqueioAntes = bloqueioAgora
    const passo = passoDaConfianca({
      noutroEspaco,
      cartao: situacaoDoCartao(id),
      confiavel,
      bloqueioNaTela: !!bloqueioAgora,
      esperouMs: emCasaMs,
      totalMs: agora - comeco,
      confiavelHaMs: confiavelDesde ? Date.now() - confiavelDesde : 0
    })
    if (passo === 'esperar') return void setTimeout(() => void olhar(), RITMO_DA_VISTA_MS)
    if (passo === 'rascunho') return devolver()
    if (passo === 'esquecer') return void primeiraEmEspera.soltar(id)
    // 'enviar': `falhou` = nada foi escrito (o chat não abriu em 15 s): o texto não some; `sem-confianca` = voltou a não confiar
    const depois = depoisDeEnviar(await enviarComTentativas(id, pedido))
    if (depois !== 'esperar' && depois !== 'rascunho') primeiraEmEspera.soltar(id)
    if (depois === 'rascunho') return devolver()
    if (depois === 'esperar') {
      confiavel = false
      confiavelDesde = 0
      ultimaLeitura = Date.now()
      setTimeout(() => void olhar(), RITMO_DA_VISTA_MS)
    }
  }
  setTimeout(() => void olhar(), RITMO_DA_VISTA_MS)
}

/** Troca o título da conversa. Vazio volta ao automático (a 1ª mensagem). */
export function renomearConversa(id: string, titulo: string): void {
  mudarEspaco((e) => renomear(e, id, titulo), false)
}

/** Fecha o agente: o processo para na hora, o cache fica e a conversa vai para "Fechadas". `comTime`: os que ele abriu também. */
export function fecharConversa(id: string, comTime: boolean): void {
  mudarEspaco((e) => fechar(e, id, comTime), false)
}

/** Reabre uma conversa fechada: o principal retoma com `--resume`. */
export function reabrirConversa(id: string): void {
  mudarEspaco((e) => reabrir(e, id), false)
}

/**
 * Apaga do Orkester (o histórico continua com o Claude; o cache sai no próximo `sincronizar`). `comTime`: o time vai junto.
 * `noDesfazer`: a conversa tem cartão no Quadro, então o Ctrl+Z a traz de volta, como apagar o cartão pela tecla.
 */
export function apagarConversa(id: string, comTime: boolean, noDesfazer = false): void {
  mudarEspaco((e) => apagar(e, id, comTime), noDesfazer ? undefined : false)
}

/** Os que `id` abriu (direta ou indiretamente), para a pergunta "fechar/apagar o time junto?". */
export function timeDe(id: string): string[] {
  return estado.espaco ? timeDoEspaco(estado.espaco, id) : []
}

/** O nome de cada um do time (para o diálogo dizer quem vai junto). */
export function nomesDoTime(id: string): string[] {
  const e = estado.espaco
  if (!e) return []
  const ids = new Set(timeDoEspaco(e, id))
  return itensDeTodos(e)
    .filter((n) => ids.has(n.id))
    .map((n) => n.nome)
}

const itensDeTodos = (e: NonNullable<typeof estado.espaco>): Array<{ id: string; nome: string }> =>
  [e, ...e.andares, ...(e.fora ? [e.fora] : [])].flatMap((p) => p.nos.flatMap((n) => (n.tipo === 'terminal' ? [{ id: n.id, nome: n.nome }] : [])))

/** A conversa à frente do time a que `id` pertence (para quem abre a página já num agente do time). */
export function raizDaConversa(id: string): string {
  return estado.espaco ? raizDoTime(estado.espaco, id) : id
}

// ---------- leitura ao vivo (a lista e a pílula do Quadro) ----------

/** Liga as conversas enquanto o componente existe (uma tela pode estar vendo, outra só contando quem espera). */
export function usarLigacao(ids: readonly string[]): void {
  // com o agente na chave: trocar Claude ↔ Codex religa a pílula e o agente novo chega à conversa
  const chave = ids.map((id) => `${id}:${agenteDoCartao(id) ?? ''}`).join('\u0001')
  const ligadas = useRef(new Map<string, { agente: string | undefined; soltar: () => void }>())
  useEffect(() => {
    // só o que mudou: soltar tudo e religar apagava da memória quem só a lista segurava (a fila e o "não lida" iam junto)
    const atuais = ligadas.current
    for (const id of ids) {
      // D4: quem liga primeiro define a conversa; sem o agente, um Claude pedia o histórico do Codex
      const agente = agenteDoCartao(id)
      const atual = atuais.get(id)
      if (atual && atual.agente === agente) continue
      // liga o novo ANTES de soltar o antigo: a conversa não chega a zero telas
      atuais.set(id, { agente, soltar: ligarConversa(id, agente) })
      atual?.soltar()
    }
    for (const [id, l] of atuais) {
      if (ids.includes(id)) continue
      l.soltar()
      atuais.delete(id)
    }
    // a chave é o conteúdo da lista
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])
  useEffect(() => {
    const atuais = ligadas.current
    return () => {
      atuais.forEach((l) => l.soltar())
      atuais.clear()
    }
  }, [])
}

/**
 * Quem espera você nesta conversa: `''` se é ela mesma, o nome de quem do time espera, ou `null`. Só enxerga o que está
 * ligado (quem está em chat); o painel do time (`time.ler`) vê também os que estão em terminal.
 */
export function quemEspera(item: ItemDaLista, nomes: ReadonlyMap<string, string>): string | null {
  if (item.no.fechada) return null
  if (vistaDe(item.no.id)?.estado?.situacao === 'pergunta') return ''
  for (const id of item.time) if (vistaDe(id)?.estado?.situacao === 'pergunta') return nomes.get(id) ?? 'alguém do time'
  // 1.9.15: um pedido de aprovação preso nesta conversa (ou no time dela) também espera você
  const pedido = pedidoDeAprovacaoDe(item)
  if (pedido) return pedido.deId === item.no.id ? '' : pedido.deNome
  return null
}

/** 1.9.15: o 1º pedido de aprovação preso nesta conversa ou no time dela (a linha da lista diz "X quer abrir o Y"). */
export function pedidoDeAprovacaoDe(item: ItemDaLista): PedidoSegurado | undefined {
  if (item.no.fechada) return undefined
  return pedidosDoTime(pedidosAgora(), item.no.id, item.time)[0]
}

/** Os ids que vale ligar para saber quem espera: as conversas abertas em chat e o time delas que está em chat. */
function idsParaLigar(e: NonNullable<typeof estado.espaco>, itens: readonly ItemDaLista[], soFora: boolean): string[] {
  const emChat = new Set<string>()
  for (const p of [e, ...e.andares, ...(e.fora ? [e.fora] : [])]) for (const n of p.nos) if (n.tipo === 'terminal' && (n.agente === 'claude' || n.agente === 'codex') && n.motor === 'chat' && !n.fechada) emChat.add(n.id)
  const ids = new Set<string>()
  for (const i of itens) {
    if (soFora && i.local.tipo !== 'fora') continue
    if (emChat.has(i.no.id)) ids.add(i.no.id)
    for (const m of i.time) if (emChat.has(m)) ids.add(m)
  }
  return [...ids]
}

export interface ResumoDoChat {
  /** Conversas só no Chat (abertas). */
  soNoChat: number
  /** Conversas só no Chat que esperam você (ela ou alguém do time dela). */
  esperamNoChat: number
  /** Todas as que esperam você, no Quadro e fora (o número do ícone do Chat). */
  esperamTodas: number
}

/** O resumo da pílula do Quadro e do número do ícone. Liga só as conversas que ainda não estão em tela. */
export function usarResumoDoChat(): ResumoDoChat {
  const espaco = usarLoja((e) => e.espaco)
  usarTodasAsVistas()
  usarPedidosDeAprovacao(espaco?.id) // o número do ícone conta também os pedidos de aprovação presos
  const itens = useMemo(() => (espaco ? itensDaLista(espaco) : []), [espaco])
  const ids = useMemo(() => (espaco ? idsParaLigar(espaco, itens, true) : []), [espaco, itens])
  usarLigacao(ids)
  const nomes = new Map<string, string>()
  const esperam = itens.filter((i) => quemEspera(i, nomes) !== null)
  return {
    soNoChat: contarSoNoChat(itens),
    esperamNoChat: esperam.filter((i) => i.local.tipo === 'fora').length,
    esperamTodas: esperam.length
  }
}

export { idsParaLigar }
