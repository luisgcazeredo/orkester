import type { EventoDoChat } from '../shared/chat'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { MARCA_DO_AVISO } from '../shared/chat.ts'

// 1.9.14 (D1): as peças puras do painel do time. Sem Electron: dá para provar com `node --test`.
//  · o limitador do aviso `time:mudou` (no máximo 1 por espaço a cada 0,5 s, sem perder o último);
//  · o "desde quando" de cada agente na situação de agora;
//  · o aviso guardado do "escrever direto a um agente" (vai junto com o próximo recado/mensagem que o Maestro receber);
//  · o publicador da linha "Você → <agente>" na conversa do Maestro (ligado por terminais.ts, que é quem tem `publicarDoChat`).

/** O mínimo entre dois `time:mudou` do mesmo espaço (decisão do Maestro: 0,5 s). */
export const INTERVALO_DO_AVISO = 500

export interface RelogioDoLimitador {
  agora(): number
  agendar(f: () => void, ms: number): unknown
}

const relogioDoSistema: RelogioDoLimitador = { agora: () => Date.now(), agendar: (f, ms) => setTimeout(f, ms) }

/**
 * Deixa passar o primeiro aviso na hora e junta os que vierem em seguida num só, que sai quando o intervalo acaba.
 * Nada se perde (o último estado sempre chega) e nunca há dois avisos da mesma chave a menos de `ms` um do outro.
 */
export function criarLimitador(emitir: (chave: string) => void, ms = INTERVALO_DO_AVISO, relogio: RelogioDoLimitador = relogioDoSistema): (chave: string) => void {
  const ultimo = new Map<string, number>()
  const agendados = new Set<string>()
  return (chave) => {
    if (agendados.has(chave)) return // já há um à espera: ele leva esta mudança também
    const falta = (ultimo.get(chave) ?? -Infinity) + ms - relogio.agora()
    if (falta <= 0) {
      ultimo.set(chave, relogio.agora())
      emitir(chave)
      return
    }
    agendados.add(chave)
    relogio.agendar(() => {
      agendados.delete(chave)
      ultimo.set(chave, relogio.agora())
      emitir(chave)
    }, falta)
  }
}

/** Desde quando cada cartão está na situação de agora: muda quando a situação muda; a primeira leitura marca "agora". */
export function criarRastroDeSituacao(): {
  ver(id: string, situacao: string, agora?: Date): { desde: string; mudou: boolean }
  /** O que se sabia antes de a próxima `ver` olhar (para quem quer saber DE onde a situação mudou). */
  ultimo(id: string): { situacao: string; desde: string } | undefined
  esquecer(id: string): void
} {
  const vistos = new Map<string, { situacao: string; desde: string }>()
  return {
    ver(id, situacao, agora = new Date()) {
      const antes = vistos.get(id)
      if (antes && antes.situacao === situacao) return { desde: antes.desde, mudou: false }
      const novo = { situacao, desde: agora.toISOString() }
      vistos.set(id, novo)
      return { desde: novo.desde, mudou: true }
    },
    ultimo: (id) => vistos.get(id),
    esquecer(id) {
      vistos.delete(id)
    }
  }
}

// ---------- escrever direto a um agente do time ----------

/** Quantos avisos ficam guardados por Maestro (os mais velhos saem: o Maestro não precisa de um romance). */
const MAX_AVISOS = 5
/** Quanto do que o usuário escreveu vai citado no aviso ao Maestro. */
const LETRAS_CITADAS = 300

const avisos = new Map<string, string[]>()

/** Uma linha do aviso que o Maestro recebe: "[ork · aviso] O usuário escreveu direto a <agente>: «…»" (o mesmo molde dos outros avisos do Orkester). */
export function textoDoAviso(agente: string, escrito: string): string {
  const limpo = escrito.replace(/\s+/g, ' ').trim()
  const citado = limpo.length > LETRAS_CITADAS ? `${limpo.slice(0, LETRAS_CITADAS - 1).trimEnd()}…` : limpo
  return `${MARCA_DO_AVISO} O usuário escreveu direto a ${agente}: «${citado}»`
}

/** Guarda o aviso para a próxima mensagem/recado da `raiz`. Não dá rodada a ninguém (decisão do Maestro, 09/12). */
export function guardarAviso(raiz: string, agente: string, escrito: string): void {
  const fila = avisos.get(raiz) ?? []
  fila.push(textoDoAviso(agente, escrito))
  avisos.set(raiz, fila.slice(-MAX_AVISOS))
}

/** Há aviso guardado para a `raiz`? (não tira). */
/** Comando de barra (/compact…) tem de ser a primeira coisa da mensagem: nele o aviso espera o próximo recado. */
export const ehComandoDeBarra = (texto: string): boolean => texto.trimStart().startsWith('/')

export const temAviso = (raiz: string): boolean => (avisos.get(raiz)?.length ?? 0) > 0

/**
 * Tira os avisos guardados da `raiz` e os junta (um por linha); null = nada guardado. É o que quem entrega o próximo
 * recado/mensagem ao Maestro acrescenta ao texto, uma vez só.
 */
export function tomarAviso(raiz: string): string | null {
  const fila = avisos.get(raiz)
  if (!fila?.length) return null
  avisos.delete(raiz)
  return fila.join('\n')
}

/**
 * O texto que segue ao Maestro: o bloco de avisos ANTES do recado, separado por uma linha em branco (item 2 da validação:
 * colado no fim, o modelo não o reconhecia). A tela tira o bloco do balão com `separarAviso`.
 */
export const comAviso = (texto: string, aviso: string | null): string => (aviso ? `${aviso}\n\n${texto}` : texto)

/** `ork passar`: os avisos guardados do antigo passam ao sucessor (o antigo vai embora). */
export function passarAvisos(de: string, para: string): void {
  const fila = avisos.get(de)
  if (!fila?.length || de === para) return
  avisos.delete(de)
  avisos.set(para, [...(avisos.get(para) ?? []), ...fila].slice(-MAX_AVISOS))
}

/** Entrega que não saiu: o aviso volta ao começo da fila (não se perde nem passa do limite). */
export function devolverAviso(raiz: string, texto: string): void {
  const linhas = texto.split('\n').filter(Boolean)
  if (!linhas.length) return
  avisos.set(raiz, [...linhas, ...(avisos.get(raiz) ?? [])].slice(-MAX_AVISOS))
}

/** O Maestro foi embora: o que estava guardado para ele não vale mais. */
export function esquecerAvisos(raiz: string): void {
  avisos.delete(raiz)
}

// ---------- a linha "Você → <agente>" na conversa do Maestro ----------

type Publicador = (raiz: string, evento: EventoDoChat) => void
let publicador: Publicador | null = null

/** `terminais.ts` liga uma vez: `(id, ev) => publicarDoChat(sessaoPorId(id), ev)`. Sem isso, a linha só não aparece. */
export function ligarPublicador(fn: Publicador | null): void {
  publicador = fn
}

/** Põe "Você → <agente>" na conversa da raiz (evento `usuario` com `para`). false = ninguém ligou o publicador. */
export function publicarVoceParaAgente(raiz: string, agente: string, escrito: string): boolean {
  if (!publicador) return false
  try {
    publicador(raiz, { tipo: 'usuario', texto: escrito, para: agente })
    return true
  } catch {
    return false
  }
}
