// Trocar Chat ⇄ Terminal (1.9.13): as decisões da troca, sem Electron (a prova roda com o claude de mentira).
// Regra de ouro (E0.3): duas pontas vivas na mesma conversa bifurcam em silêncio. Por isso só se abre o lado novo
// depois de CONFIRMAR que o antigo morreu; sem confirmação, a troca falha com aviso e nada novo abre.
import type { ResultadoDaTroca } from '../shared/chat'

export const TEMPOS_DA_TROCA = { chatSaida: 5000, terminalPrompt: 6000, depoisDoKill: 3000, depoisDaArvore: 2000 }

export type Fechamento = { ok: true } | { ok: false; motivo: string; /** nada foi mexido: o cartão segue como estava */ semEfeito: boolean }

export const MOTIVO_RASCUNHO = 'Tem um rascunho no campo do terminal: envie ou apague antes de trocar'

/** Espera `cond` ficar verdadeira por até `ms`. */
export async function ate(cond: () => boolean | Promise<boolean>, ms: number, passo = 60): Promise<boolean> {
  for (const limite = Date.now() + ms; Date.now() < limite; await new Promise((r) => setTimeout(r, passo))) if (await cond()) return true
  return await cond()
}

export interface LadoChat {
  readonly pid: number
  fecharEntrada(): void
  aguardarSaida(ms: number): Promise<boolean>
  kill(): void
}

/** Fecha o chat de verdade: entrada fechada → espera → kill → árvore inteira. Só devolve ok com o processo morto. */
export async function fecharChat(m: LadoChat, matarArvore: (pid: number) => void, t = TEMPOS_DA_TROCA): Promise<Fechamento> {
  m.fecharEntrada()
  if (await m.aguardarSaida(t.chatSaida)) return { ok: true }
  m.kill()
  if (await m.aguardarSaida(t.depoisDoKill)) return { ok: true }
  matarArvore(m.pid)
  if (await m.aguardarSaida(t.depoisDaArvore)) return { ok: true }
  return { ok: false, semEfeito: false, motivo: 'O Claude do chat não fechou nem à força. Reabra o cartão.' }
}

export interface LadoTerminal {
  /** Há texto do usuário no campo do TUI? */
  rascunho(): boolean | Promise<boolean>
  digitar(texto: string): void
  voltouAoPrompt(): Promise<boolean>
  /** O processo do pty já saiu (onExit)? */
  morreu(): boolean
  matar(): void
  matarArvore(): void
}

/**
 * Fecha o Claude do terminal digitando `/exit` (o pty é um shell). NUNCA digita sobre um rascunho: o texto do usuário
 * viraria um prompt de verdade com o `/exit` colado no fim. Só devolve ok com o pty morto.
 */
export async function fecharTerminal(l: LadoTerminal, t = TEMPOS_DA_TROCA): Promise<Fechamento> {
  if (await l.rascunho()) return { ok: false, semEfeito: true, motivo: MOTIVO_RASCUNHO }
  l.digitar('/exit\r')
  await ate(async () => l.morreu() || (await l.voltouAoPrompt()), t.terminalPrompt)
  if (!l.morreu()) {
    l.matar()
    l.matarArvore()
    await ate(() => l.morreu(), t.depoisDoKill)
  }
  return l.morreu() ? { ok: true } : { ok: false, semEfeito: false, motivo: 'O terminal não fechou a tempo, então não abri o chat (duas pontas na mesma conversa a bifurcariam). Tente de novo.' }
}

export interface DepsDaVigia {
  /** Ainda é esta troca que está armada? */
  armada(): boolean
  /** `livre`/`encerrado` libera a troca. */
  situacao(): Promise<string>
  executar(): Promise<ResultadoDaTroca>
  /** A troca armada falhou: avisa o usuário (a marca "→ Terminal ao terminar" some, então tem de dizer por quê). */
  aoFalhar(motivo: string): void
  desarmar(): void
  intervalo?: number
}

/** A troca "quando terminar": olha o agente até ficar livre, executa e, se falhar, diz. Devolve a função que para. */
export function vigiarTroca(d: DepsDaVigia): () => void {
  let olhando = false
  const t = setInterval(() => {
    if (olhando) return
    olhando = true
    void (async () => {
      try {
        if (!d.armada()) return clearInterval(t)
        const sit = await d.situacao()
        if (sit !== 'livre' && sit !== 'encerrado') return
        clearInterval(t)
        d.desarmar()
        const r = await d.executar()
        if (!r.ok) d.aoFalhar(r.motivo)
      } catch (e) {
        clearInterval(t)
        d.aoFalhar(e instanceof Error ? e.message : String(e))
      } finally {
        olhando = false
      }
    })()
  }, d.intervalo ?? 800)
  t.unref?.()
  return () => clearInterval(t)
}
