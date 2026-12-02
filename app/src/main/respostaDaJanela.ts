import type { RespostaAoAgente } from '../shared/api'

/** Um pedido à janela à espera da resposta (o `ipcMain` de `CANAIS_AGENTES.resposta` chama o `resolver`). */
export type Pendente = { janela: number; resolver: (r: RespostaAoAgente) => void }

/** A resposta, ou o prazo que acabou sem ela (`semResposta`: a janela pode fazer a ação depois). */
export type RespostaDaJanela = RespostaAoAgente | { ok: false; erro: string; semResposta: true }

/** Até quando uma resposta atrasada ainda é atendida (abrir e fechar). Nele, `depois` ouve `semResposta` e acabou. */
export const TETO_DA_RESPOSTA_ATRASADA = 10 * 60_000

/**
 * Manda o pedido à janela e espera a resposta até `prazo`. Pura (sem Electron), para ter prova: quem manda é `enviar`.
 *
 * `depois` (1.9.8): com a máquina carregada, a janela chegou a responder depois do prazo (25/11/2026, `ork abrir` e
 * `ork fechar`). O app desistia, descartava a resposta e dizia que falhou, mas a janela fazia a ação: o cartão
 * abria VAZIO (o pedido nunca era digitado) e o fechar dava erro falso. Com `depois`, o prazo responde `semResposta`
 * a quem chamou e a resposta atrasada continua tendo dono: chega em `depois`, uma vez só, até `tetoDepoisMs`.
 */
export function esperarRespostaDaJanela(d: {
  respostas: Map<string, Pendente>
  id: string
  janela: number
  prazo: number
  erroDoPrazo: string
  enviar: () => void
  depois?: (r: RespostaDaJanela) => void
  tetoDepoisMs?: number
}): Promise<RespostaDaJanela> {
  return new Promise((resolver) => {
    const limite = setTimeout(() => {
      d.respostas.delete(d.id)
      if (d.depois) esperarAtrasada(d.respostas, d.id, d.janela, d.depois, d.tetoDepoisMs ?? TETO_DA_RESPOSTA_ATRASADA)
      resolver({ ok: false, erro: d.erroDoPrazo, semResposta: true })
    }, d.prazo)
    d.respostas.set(d.id, {
      janela: d.janela,
      resolver: (r) => {
        clearTimeout(limite)
        d.respostas.delete(d.id)
        resolver(r)
      }
    })
    d.enviar()
  })
}

function esperarAtrasada(respostas: Map<string, Pendente>, id: string, janela: number, depois: (r: RespostaDaJanela) => void, teto: number): void {
  // no teto, quem esperava ouve que a resposta não vem mais (revisão Q3): o abrir avisa quem abriu, o fechar desmarca
  const fim = setTimeout(() => {
    respostas.delete(id)
    depois({ ok: false, erro: `a janela não respondeu em ${Math.round(teto / 60_000)} min`, semResposta: true })
  }, teto)
  // não segura o processo aberto só por isto
  fim.unref?.()
  respostas.set(id, {
    janela,
    resolver: (r) => {
      clearTimeout(fim)
      respostas.delete(id)
      depois(r)
    }
  })
}

/**
 * O fechar de um cartão pela janela (o do `ork sair`). Aceitou: `encerrar`. Recusou: `desmarcar` (o cartão segue vivo).
 * Prazo esgotado (1.9.8, Q3): a marca fica, porque a janela ainda pode fechar o cartão, e sem a marca a saída dele daria
 * o aviso falso "o agente saiu"; a resposta atrasada faz o mesmo que a de dentro do prazo.
 */
export async function fecharPelaJanela(
  pedir: (depois: (r: RespostaDaJanela) => void) => Promise<RespostaDaJanela>,
  d: { encerrar: () => void; desmarcar: () => void }
): Promise<RespostaDaJanela> {
  const responder = (r: RespostaDaJanela): void => (r.ok ? d.encerrar() : d.desmarcar())
  const r = await pedir(responder)
  if (r.ok || !('semResposta' in r)) responder(r)
  return r
}

/** O que `abertoDepoisDoPrazo` usa do app (o `ork abrir` liga às funções de verdade; a prova, a falsas). */
export interface DepoisDoAbrir<S> {
  /** a sessão do cartão que a janela criou (espera até ela aparecer) */
  sessao: (id: string) => Promise<S | undefined>
  nome: (s: S) => string
  /** o primeiro pedido, montado como no caminho normal (papel da função, linha da tarefa, --pedido); '' = nenhum */
  pedido: (s: S, papel: string) => string
  registrar: (s: S, pedido: string) => void
  pronto: (s: S) => Promise<string>
  /**
   * o pedido na fila do cartão, de quem abriu: o `concluir` da caixa abre a pendência quando ele entra. "Quem abriu" é
   * resolvido NA HORA (1.9.9, A1: `quemAbriuAgora`), porque um `ork passar` durante a espera muda o dono do cartão
   */
  enfileirarPedido: (s: S, texto: string) => void
  /** um aviso do Orkester a quem abriu (o dono atual de `sobre`, se houver: ver `quemAbriuAgora`) */
  avisar: (texto: string, sobre?: S) => void
  /** o cartão foi fechado de propósito (`ork fechar`, botão): a espera que acaba por isso não avisa ninguém (A3) */
  fechadoDeProposito?: (s: S) => boolean
  rodada: () => void
}

/**
 * Quem responde agora pelo cartão que `abriu` abriu (1.9.9, A1). O `ork passar` muda o dono (`criadoPor`) dos cartões
 * do antigo para o sucessor, mas uma espera de até 10 min guardava o id de quem abriu no começo: o pedido entrava com
 * `de` = antigo (a entrega ia para um cartão fechado) e o aviso não chegava a ninguém. Vale o dono de agora, se ele
 * ainda existe e não é o próprio cartão (passar o papel ao próprio filho tira o dono dele); senão, quem abriu.
 */
export function quemAbriuAgora(d: { abriu: string; cartao: string; dono: string | undefined; existe: (id: string) => boolean }): string {
  return d.dono && d.dono !== d.cartao && d.existe(d.dono) ? d.dono : d.abriu
}

/**
 * `ork abrir` cuja janela respondeu depois do prazo (1.9.8, Q3; caso real de 25/11, máquina carregada). Quem abriu
 * já ouviu "não repita", então o cartão não pode nascer vazio: o primeiro pedido entra na fila dele quando ele ficar
 * pronto. Se ele não ficar pronto, quem abriu recebe um aviso dizendo que o pedido NÃO foi enviado.
 */
export async function abertoDepoisDoPrazo<S>(r: RespostaDaJanela, d: DepoisDoAbrir<S>): Promise<void> {
  // recusa atrasada, teto sem resposta ou processo que não apareceu: quem abriu ouviu "não repita" e esperaria para
  // sempre uma entrega de um cartão que não existe (revisão Q3-1). Avisa sempre.
  const avisarQueNaoAbriu = (porque: string): void => {
    d.avisar(`O \`ork abrir\` que respondeu "janela lenta" não deu certo: ${porque}. O primeiro pedido NÃO foi enviado. Confira com \`ork quadro\` e abra de novo se precisar.`)
    d.rodada()
  }
  if (!r.ok) return avisarQueNaoAbriu(`o cartão NÃO abriu (${r.erro})`)
  if (!r.id) return avisarQueNaoAbriu('a janela não disse qual cartão criou')
  const novo = await d.sessao(r.id)
  if (!novo) return avisarQueNaoAbriu('a janela criou o cartão, mas o processo dele não apareceu')
  const pedido = d.pedido(novo, r.texto ?? '')
  d.registrar(novo, pedido)
  if (!pedido) return
  await pedidoQuandoPronto(novo, pedido, d, 'abriu depois do prazo da janela')
}

/** Quanto o primeiro pedido espera alguém responder à pergunta da abertura (1.9.9, U-obs2) antes de quem abriu ser avisado. */
export const PRAZO_DA_PERGUNTA_DA_ABERTURA = 10 * 60_000

/**
 * A espera de pronto de um cartão recém-aberto que **atravessa perguntas** (1.9.9, U-obs2): enquanto a leitura diz
 * `confirmar` (diálogo no pé: confiar na pasta, servidores MCP, atualização…), alguém pode responder (`ork teclas`, o
 * usuário), e ela lê de novo. Devolve a primeira leitura que não é pergunta (`pronto`, `encerrado`, `tempo`…), ou
 * `pergunta-sem-resposta` passado o `prazoMs`. Genérica: não sabe o texto de pergunta nenhuma, só o estado.
 */
export async function prontoDepoisDaPergunta(
  ler: () => Promise<string>,
  p: {
    prazoMs: number
    agora: () => number
    esperar: (ms: number) => Promise<void>
    intervaloMs?: number
    /**
     * O cartão ainda roda o processo do começo da espera (1.9.9, A2: a geração da sessão). Trocar o agente do cartão
     * reabre o processo no mesmo objeto e no mesmo instante, e a espera seguia com o agente novo: o pedido montado para
     * o antigo era digitado nele. Mudou: `trocado`, e nada é digitado.
     */
    mesmoProcesso?: () => boolean
  }
): Promise<string> {
  const desde = p.agora()
  for (;;) {
    if (p.mesmoProcesso && !p.mesmoProcesso()) return 'trocado'
    const estado = await ler()
    // a troca pode ter acontecido durante a leitura (que então leu o agente novo)
    if (p.mesmoProcesso && !p.mesmoProcesso()) return 'trocado'
    if (estado !== 'confirmar') return estado
    if (p.agora() - desde >= p.prazoMs) return 'pergunta-sem-resposta'
    await p.esperar(p.intervaloMs ?? 1000)
  }
}

/**
 * O primeiro pedido de um cartão recém-aberto que ainda não pode recebê-lo (1.9.8 janela lenta; 1.9.9 pergunta na
 * abertura): espera `d.pronto` e põe o pedido na fila do cartão (a caixa digita, e o `concluir` dela abre a pendência
 * de quem abriu). Não ficou pronto: quem abriu recebe um aviso com o começo do pedido. **Nunca some calado.**
 */
export async function pedidoQuandoPronto<S>(
  novo: S,
  pedido: string,
  d: Pick<DepoisDoAbrir<S>, 'nome' | 'pronto' | 'enfileirarPedido' | 'avisar' | 'fechadoDeProposito' | 'rodada'>,
  /** o que aconteceu na abertura, para o aviso: "abriu depois do prazo da janela", "abriu parado numa pergunta" */
  oQue: string
): Promise<void> {
  // A4: nada aqui pode lançar para fora (quem chama faz `void`): o que lançar vira o aviso, e o pedido nunca some calado
  let pronto: string
  try {
    pronto = await d.pronto(novo)
    if (pronto === 'pronto') {
      d.enfileirarPedido(novo, pedido)
      d.rodada()
      return
    }
  } catch (e) {
    pronto = `erro: ${e instanceof Error ? e.message : String(e)}`
  }
  // A3: fechado de propósito (por quem abriu, pelo usuário) não é falha a avisar; a caixa faz o mesmo com a pendência
  if (pronto === 'encerrado' && d.fechadoDeProposito?.(novo)) return
  try {
    const nome = d.nome(novo)
    const comeco = pedido.length > 160 ? `${pedido.slice(0, 160)}…` : pedido
    const porque =
      pronto === 'pergunta-sem-resposta'
        ? `ficou ${Math.round(PRAZO_DA_PERGUNTA_DA_ABERTURA / 60_000)} min parado numa pergunta sem resposta`
        : pronto === 'trocado'
          ? 'o agente do cartão foi trocado antes de ele ficar pronto'
          : pronto.startsWith('erro: ')
            ? `a espera deu ${pronto}`
            : `não ficou pronto (${pronto})`
    d.avisar(
      `"${nome}" ${oQue}, mas ${porque}; o primeiro pedido NÃO foi enviado. Veja com \`ork ver "${nome}"\` e mande com \`ork pedir\`. Começo do pedido: ${comeco}`,
      novo
    )
    d.rodada()
  } catch (e) {
    // sem caixa não há a quem avisar: fica no log do main, e não como rejeição sem dono
    console.error('[orkester] o aviso do primeiro pedido não saiu:', e)
  }
}
