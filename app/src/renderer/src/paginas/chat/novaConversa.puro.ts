// 1.9.15 (F3, #410): as regras de texto e de estado da "Nova conversa" que não dependem de tela. Puro, com prova
// (`novaConversa.prova.mts`): a caixa "Pede minha aprovação" (#403), os rótulos dos cards (E3/E4) e a espera da "Confiar nesta
// pasta" (U8). Sem imports: quem chama passa os textos já prontos.

export const NOTA_DA_CHAVE = 'Só nesta conversa · o padrão fica em'
export const LINK_DA_CHAVE = 'Configurações › Chat'
export const TEXTO_PEDE = 'Pede aprovação'
export const TEXTO_SOZINHO = 'Sozinho, você vê'

export type AgenteDaNova = 'claude' | 'codex' | 'shell'

export type CaixaDaChave =
  /** A caixa de marcar, com o padrão de Configurações › Chat. */
  | { tipo: 'marcavel'; marcada: boolean }
  /** Codex e PowerShell (sem chat): a caixa fica, apagada, junto com o card. */
  | { tipo: 'apagada'; marcada: false; motivo: string }
  /** "+ Agente": nasce no time e herda a chave; uma caixa ali mentiria. */
  | { tipo: 'segue'; texto: string }

export interface NoParaAChave {
  id: string
  nome: string
  criadoPor?: string
  aprovacao?: 'pede'
}

/**
 * De quem o time herda a chave: sobe por `criadoPor` a partir do criador e para no 1º que tem a chave ligada. Ninguém
 * tem: o próprio criador, em "Sozinho". (O portão sobe do mesmo jeito: só por `criadoPor`, nunca por corda.)
 */
export function chaveDoTime(criadorId: string, nos: readonly NoParaAChave[]): { de: string; pede: boolean } {
  const porId = new Map(nos.map((n) => [n.id, n] as const))
  const visto = new Set<string>()
  let atual = porId.get(criadorId)
  const primeiro = atual
  while (atual && !visto.has(atual.id)) {
    if (atual.aprovacao === 'pede') return { de: atual.nome, pede: true }
    visto.add(atual.id)
    atual = atual.criadoPor ? porId.get(atual.criadoPor) : undefined
  }
  return { de: primeiro?.nome ?? '', pede: false }
}

export function caixaDaChave(e: { agente: AgenteDaNova; marcada: boolean; noTime?: { de: string; pede: boolean } }): CaixaDaChave {
  if (e.noTime) return { tipo: 'segue', texto: `Segue a chave de ${e.noTime.de} (${e.noTime.pede ? TEXTO_PEDE : TEXTO_SOZINHO})` }
  if (e.agente !== 'claude') return { tipo: 'apagada', marcada: false, motivo: 'Sem chat por enquanto: a chave vale só para conversa em chat' }
  return { tipo: 'marcavel', marcada: e.marcada }
}

/**
 * A 3ª linha do card (o que ele vai usar). Card apagado: nada (o motivo já está na 2ª linha). Sem nada dito em lugar
 * nenhum: "padrão do Claude" (só vale para o Claude; o Codex e o terminal nunca mostram isso).
 */
export function rotuloDoCard(e: { apagado: boolean; agente: AgenteDaNova; texto: string }): string {
  if (e.apagado) return ''
  if (e.agente === 'shell') return 'terminal'
  return e.texto || (e.agente === 'claude' ? 'padrão do Claude' : '')
}

/** "Haiku 5.5 · baixo": o modelo e o esforço, já em português, com um ponto no meio. Nada dito = vazio. */
export const rotuloDaEscolha = (modelo?: string, esforco?: string): string => [modelo, esforco].filter(Boolean).join(' · ')

// ---------- U8: pasta sem confiança ----------

/** O que a criação disse: a mensagem chegou, não chegou, ou a pasta não é confiada (e o chat não abre assim). */
export type EntregaDaPrimeira = 'enviada' | 'falhou' | 'sem-confianca'

export type DepoisDaCriacao =
  /** Fecha o modal e abre a conversa. */
  | { acao: 'abrir' }
  /** Fecha o modal, abre a conversa na faixa "Confiar nesta pasta" e guarda a mensagem para depois do Confiar. */
  | { acao: 'abrir-e-esperar-confianca' }
  /** A conversa existe, a mensagem não chegou: o modal fica com o aviso e o texto na caixa dela. */
  | { acao: 'avisar' }

export function depoisDaCriacao(entrega: EntregaDaPrimeira): DepoisDaCriacao {
  if (entrega === 'enviada') return { acao: 'abrir' }
  if (entrega === 'sem-confianca') return { acao: 'abrir-e-esperar-confianca' }
  return { acao: 'avisar' }
}

export const ESPERA_DA_CONFIANCA_MS = 30 * 60_000
/** Longe da janela do espaço (o usuário foi para outro espaço): espera pela volta, mas não para sempre. */
export const ESPERA_EM_OUTRO_ESPACO_MS = 6 * 60 * 60_000
/** Depois do Confiar, o cartão reabre o chat sozinho: dá esse tempo a ele antes de mandar a mensagem. */
export const TEMPO_DO_CHAT_ABRIR_MS = 20_000
/** O arquivo do Claude (`~/.claude.json`) é lido no principal a cada leitura: o relógio de segurança é lento. */
export const INTERVALO_DA_LEITURA_MS = 10_000
/** A vista da conversa (em memória, sem IPC) é olhada nesse ritmo para ver a faixa de bloqueio sair. */
export const RITMO_DA_VISTA_MS = 500

export type PassoDaConfianca =
  /** Ainda não: olha de novo. */
  | 'esperar'
  /** Manda a mensagem guardada. */
  | 'enviar'
  /** Para de esperar e põe a mensagem na caixa da conversa (nunca some calada). */
  | 'rascunho'
  /** A conversa foi apagada: não há caixa para onde devolver. */
  | 'esquecer'

/**
 * A mensagem guardada vai sozinha depois do "Confiar". Decide a cada olhada. `confiavel` vem da pasta do cartão;
 * `bloqueioNaTela` é a faixa ainda de pé na conversa (o chat ainda reabrindo). `noutroEspaco`: a janela está em outro
 * espaço, então o cartão não se acha daqui, e isso é esperar, não "sumiu". `cartao`: `nenhum` = apagado; `fora-do-chat` =
 * fechado ou virou terminal. Nunca manda enquanto a pasta não é confiada.
 */
export function passoDaConfianca(e: {
  noutroEspaco: boolean
  cartao: 'chat' | 'fora-do-chat' | 'nenhum'
  confiavel: boolean
  bloqueioNaTela: boolean
  /** Tempo esperado com a janela neste espaço (o de fora não conta para os 30 min). */
  esperouMs: number
  /** Tempo total desde que a mensagem foi guardada. */
  totalMs: number
  confiavelHaMs: number
}): PassoDaConfianca {
  if (e.noutroEspaco) return e.totalMs >= ESPERA_EM_OUTRO_ESPACO_MS ? 'rascunho' : 'esperar'
  if (e.cartao === 'nenhum') return 'esquecer'
  if (e.cartao === 'fora-do-chat' || e.esperouMs >= ESPERA_DA_CONFIANCA_MS) return 'rascunho'
  if (!e.confiavel) return 'esperar'
  if (e.bloqueioNaTela && e.confiavelHaMs < TEMPO_DO_CHAT_ABRIR_MS) return 'esperar'
  return 'enviar'
}

/**
 * Quando ler a confiança de verdade (IPC + arquivo). Só quando a faixa de bloqueio sai da vista da conversa (é o que o
 * "Confiar" faz) e, como relógio de segurança (o usuário pode ter confiado por fora, a conversa pode nem estar à vista),
 * a cada `INTERVALO_DA_LEITURA_MS`. Antes eram ~1 500 leituras em 30 min; agora são ~180 no pior caso e 1 no caso comum.
 */
export const deveLerAConfianca = (e: { bloqueioAntes?: boolean; bloqueioAgora?: boolean; desdeALeituraMs: number }): boolean =>
  (e.bloqueioAntes === true && e.bloqueioAgora === false) || e.desdeALeituraMs >= INTERVALO_DA_LEITURA_MS

/** O resultado de mandar depois do Confiar: segue esperando só se a pasta voltou a não ser confiada; falhou vira rascunho. */
export const depoisDeEnviar = (r: EntregaDaPrimeira): 'pronto' | 'esperar' | 'rascunho' => (r === 'enviada' ? 'pronto' : r === 'sem-confianca' ? 'esperar' : 'rascunho')

/** O que vai para a caixa da conversa: a mensagem do usuário (não o prompt da função junto), e o que já havia lá fica depois. */
export const rascunhoDaDesistencia = (mensagem: string, pedido: string, jaNaCaixa = ''): string => [mensagem.trim() || pedido.trim(), jaNaCaixa.trim()].filter(Boolean).join('\n')

// ---------- o link "Configurações › Chat" ----------

export const VALIDADE_DO_TEXTO_GUARDADO_MS = 15 * 60_000

/** O texto digitado na Nova conversa que ficou guardado ao abrir Configurações: volta uma vez, e só se for recente. */
export function textoGuardadoQueVolta(g: { texto: string; em: number } | null, agora: number): string {
  return g && agora - g.em <= VALIDADE_DO_TEXTO_GUARDADO_MS ? g.texto : ''
}
