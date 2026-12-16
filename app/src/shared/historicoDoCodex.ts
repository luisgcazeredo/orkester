// 1.9.17 (A0, frente A): o histórico de uma conversa do Codex lido pelo app-server, em ItemDoHistorico (o mesmo do
// Claude, para `mesclarHistorico`). Puro: sem processo, sem Electron.
// Medido (E0.2 1.9.17, codex 0.177.4): `thread/items/list {threadId, limit, cursor}` → `{data: EntradaDoCodex[], nextCursor}`,
// no máximo ~100 por página; `item` tem o MESMO formato dos eventos ao vivo (o `LeitorDoCodex` serve).
import type { EventoDoChat } from './chat'
import type { ItemDoHistorico } from './historicoDoClaude'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { LeitorDoCodex } from './codexAppServer.ts'

/** Uma linha de `thread/items/list`. `item` fica `unknown`: quem traduz é o leitor do Codex (tolerante). */
export interface EntradaDoCodex {
  turnId: string
  item: unknown
  startedAtMs?: number
  completedAtMs?: number
}

/** Pedido por página (o servidor corta em ~100 mesmo pedindo mais). */
export const PAGINA_DO_CODEX = 100
/** Teto de páginas lidas por importação (≈ 2000 itens; passou = só a cauda, `truncado`). */
export const MAX_PAGINAS_DO_CODEX = 20

/** Teto de cada campo da entrada de uma ferramenta. A FALA não é cortada: o cache do chat guarda o texto inteiro e a mescla compara por texto (cortar de um lado só duplicava a resposta longa). */
const MAX_CAMPO = 300

const cortar = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max)}…` : s)
const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)

/** A entrada de uma ferramenta como o histórico do Claude a guarda: só o que diz "o que foi feito" (comando, arquivo), cortado. */
function entradaResumida(entrada: Record<string, unknown>): Record<string, unknown> {
  const saida: Record<string, unknown> = {}
  for (const campo of ['command', 'file_path'] as const) {
    const v = entrada[campo]
    if (typeof v === 'string' && v) saida[campo] = cortar(v, MAX_CAMPO)
  }
  return saida
}

/** `agentMessage` só entra se for a resposta final (`phase: final_answer`); sem `phase` (formato mais antigo) também vale. */
const ehRespostaFinal = (item: Record<string, unknown>): boolean => item.phase === undefined || item.phase === null || item.phase === 'final_answer'

/**
 * As entradas (em ordem) → itens do histórico com a hora `startedAtMs` (ausente: `completedAtMs`; nenhum: pula). Só
 * falas (`userMessage`, `agentMessage` final) e ferramentas (`commandExecution`, `fileChange`, com id = `item.id`, que é
 * o mesmo `usoId` do chat ao vivo: `mesclarHistorico` descarta o que o cache já tem). `reasoning`, comentários do agente e
 * tipos que não conhece ficam de fora. Tolerante: item mal-formado é pulado, nunca erro. Todos saem `doTerminal`.
 */
export function itensDoCodex(entradas: EntradaDoCodex[]): ItemDoHistorico[] {
  const leitor = new LeitorDoCodex()
  const saida: ItemDoHistorico[] = []
  for (const entrada of entradas ?? []) {
    try {
      const item = objeto(entrada?.item)
      if (!item) continue
      const t = typeof entrada.startedAtMs === 'number' ? entrada.startedAtMs : typeof entrada.completedAtMs === 'number' ? entrada.completedAtMs : 0
      if (!(t > 0)) continue
      let eventos: EventoDoChat[] = []
      if (item.type === 'agentMessage') {
        if (!ehRespostaFinal(item)) continue
        eventos = leitor.lerObjeto({ method: 'item/completed', params: { item } })
      } else if (item.type === 'userMessage' || item.type === 'commandExecution' || item.type === 'fileChange') {
        eventos = leitor.lerObjeto({ method: 'item/started', params: { item } })
      }
      for (const ev of eventos) {
        if (ev.tipo === 'usuario' || ev.tipo === 'texto') saida.push({ t, doTerminal: true, evento: ev })
        else if (ev.tipo === 'ferramenta') saida.push({ t, doTerminal: true, evento: { ...ev, entrada: entradaResumida(ev.entrada) } })
      }
    } catch {
      // um item que não se entende nunca derruba a importação
    }
  }
  return saida
}
