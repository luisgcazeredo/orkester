// 1.9.14 (A): a conversa só no Chat (plano `fora`) que ficou guardada. PURO (sem Electron, sem disco): a prova roda sem o app.
// Reabrir o app NÃO sobe o processo de cada conversa guardada (cada Claude em chat custa memória e vaga do teto): a conversa
// fica DORMENTE — mostra o histórico, aparece como "livre" e o processo (com --resume) sobe quando o usuário escreve.
import type { EventoDoChat } from '../shared/chat'
import type { EspecTerminal } from '../shared/api'

/** O texto que a conversa mostra quando o app fechou no meio de uma rodada. */
export const TEXTO_PAROU_AQUI = 'Parou aqui (o app fechou)'

/**
 * Nasce dormente: conversa de Claude em chat, no plano `fora`, que já tem conversa do Claude (`sessao`) e não está fechada.
 * Sem `sessao` é conversa nova (ainda não falou): abre na hora, como o cartão de chat do quadro.
 */
export function deveDormir(espec: Pick<EspecTerminal, 'agente' | 'motor' | 'fora' | 'fechada' | 'sessao'>): boolean {
  return !!espec.fora && !espec.fechada && espec.agente === 'claude' && espec.motor === 'chat' && !!espec.sessao
}

/**
 * O app fechou com a conversa trabalhando? Olha o último evento que conta: se for uma fala do usuário, do agente, uma
 * ferramenta ou um resultado, a rodada não chegou ao `fim`. Aviso, `fim` e vazio = nada a dizer (e o aviso gravado uma vez
 * impede de repetir). Troca de modo e decisão de permissão não contam.
 */
export function parouNoMeio(eventos: readonly EventoDoChat[]): boolean {
  for (let i = eventos.length - 1; i >= 0; i--) {
    const t = eventos[i].tipo
    if (t === 'modo' || t === 'permissao-resolvida') continue
    // 1.9.14 (M5): "Você → agente" é do usuário para outro agente: não deu rodada a este
    if (t === 'usuario' && (eventos[i] as { para?: string }).para) continue
    return t === 'usuario' || t === 'texto' || t === 'pensamento' || t === 'ferramenta' || t === 'resultado'
  }
  return false
}

/**
 * 1.9.14 (item 5): o campo `dormente` que a tela lê (estado do chat e retrato do panorama). Só vale sem processo: quem tem
 * processo está acordado mesmo que a marca ainda não tenha caído. A `situacao` não muda ('livre'): quem manda recado acorda.
 */
export const marcaDeDormente = (s: { processo?: unknown; dormente?: boolean }): { dormente?: true } => (!s.processo && s.dormente ? { dormente: true } : {})
