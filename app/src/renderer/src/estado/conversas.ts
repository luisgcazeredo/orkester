import { useEffect, useMemo } from 'react'
import { PRESETS_PADRAO } from '../../../shared/modelo'
import type { RespostaAoAgente } from '../../../shared/api'
import { centroDaTela } from '../quadro/geometria'
import { enviarMensagem, ligarConversa, usarTodasAsVistas, vistaDe } from '../chat/usarChat'
import { apagar, criarNaEspaco, fechar, raizDoTime, reabrir, renomear, timeDe as timeDoEspaco, type NovaConversa } from '../paginas/chat/operacoes'
import { contarSoNoChat, itensDaLista, type ItemDaLista } from '../paginas/chat/secoes'
import { entregarPrimeiroPedido } from './espacos'
import { agora, novoId } from './nos'
import { estado, mudarEspaco, planoAtual, usarLoja } from './nucleo'

// 1.9.14 (Frente C): a API de estado das conversas — criar, renomear, fechar/reabrir, apagar. SEM IPC novo (contrato do A0):
// a janela é dona do espaço, então tudo é `mudarEspaco` + o `sincronizar` que já roda; quem para/retoma o processo é o
// principal, lendo `fechada` e `fora` na espec. A conta de verdade mora em `paginas/chat/operacoes.ts` (pura, com prova).

export type { NovaConversa }

/**
 * Cria a conversa. Só no Chat (`onde: 'chat'`) vai para o plano `fora`; No Quadro vira cartão em chat, como o botão antigo.
 * Pelo MESMO `abrir` do `ork abrir --funcao`. O prompt da função + a 1ª mensagem saem como primeiro pedido quando o agente
 * ficar pronto (o principal espera). Só Claude tem chat: preset de outro motor volta com erro.
 */
export function criarConversa(o: NovaConversa): RespostaAoAgente & { entrega?: Promise<boolean> } {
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
  // Só no Chat não entra no Ctrl+Z (o `fora` fica fora do desfazer); o cartão no Quadro entra, como todo cartão novo
  mudarEspaco(() => r.espaco, o.onde === 'chat' ? false : undefined)
  if (!r.primeiroPedido || !r.resposta.id) return r.resposta
  // Só no Chat: a conversa nasce guardada (dormente: tem a sessão do Claude desde o começo, mas nenhum processo), e o
  // caminho do primeiro pedido (o do cartão do Quadro) só acha conversa com processo, então dizia "sem sessão" calado.
  // O envio do chat acorda a conversa e entrega; dá para esperar e dizer se falhou.
  if (o.onde === 'chat' && !o.criador) return { ...r.resposta, entrega: enviarComTentativas(r.resposta.id, r.primeiroPedido) }
  entregarPrimeiroPedido(r.resposta.id, r.primeiroPedido)
  return r.resposta
}

/** O principal acabou de receber o espaço novo: a 1ª tentativa pode chegar antes de a conversa existir lá. */
async function enviarComTentativas(id: string, texto: string): Promise<boolean> {
  // por tempo, não por contagem: com a máquina carregada o processo principal leva mais que 6 × 400 ms para registrar a
  // sessão (`falhou` = nada foi escrito, então repetir não duplica)
  const limite = Date.now() + 15_000
  do {
    if ((await enviarMensagem(id, texto)) !== 'falhou') return true
    await new Promise((r) => setTimeout(r, 400))
  } while (Date.now() < limite)
  return false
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
  const chave = ids.join('\u0001')
  useEffect(() => {
    const soltar = ids.map((id) => ligarConversa(id))
    return () => soltar.forEach((s) => s())
    // a chave é o conteúdo da lista
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])
}

/**
 * Quem espera você nesta conversa: `''` se é ela mesma, o nome de quem do time espera, ou `null`. Só enxerga o que está
 * ligado (quem está em chat); o painel do time (`time.ler`) vê também os que estão em terminal.
 */
export function quemEspera(item: ItemDaLista, nomes: ReadonlyMap<string, string>): string | null {
  if (item.no.fechada) return null
  if (vistaDe(item.no.id)?.estado?.situacao === 'pergunta') return ''
  for (const id of item.time) if (vistaDe(id)?.estado?.situacao === 'pergunta') return nomes.get(id) ?? 'alguém do time'
  return null
}

/** Os ids que vale ligar para saber quem espera: as conversas abertas em chat e o time delas que está em chat. */
function idsParaLigar(e: NonNullable<typeof estado.espaco>, itens: readonly ItemDaLista[], soFora: boolean): string[] {
  const emChat = new Set<string>()
  for (const p of [e, ...e.andares, ...(e.fora ? [e.fora] : [])]) for (const n of p.nos) if (n.tipo === 'terminal' && n.agente === 'claude' && n.motor === 'chat' && !n.fechada) emChat.add(n.id)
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
