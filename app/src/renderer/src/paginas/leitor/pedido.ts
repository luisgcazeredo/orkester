// "Abra X" para o Leitor, sem montar o Leitor antes da hora. Quem pede (o visor de código) guarda o pedido aqui e
// troca de página; o Leitor, ao montar, pega o pedido pendente (e, se já estiver montado, é avisado). Módulo puro e
// pequeno de propósito: o visor o importa sem puxar o Leitor nem o markdown-it.
//
// O pedido é só uma INTENÇÃO, não confiável: `link` vem do texto de um arquivo. Quem resolve e confere o alvo é o
// principal (`leitor:ler` e `leitor:ler-link`), nunca este módulo nem o renderer.

export interface PedidoAoLeitor {
  /** O .md de onde o pedido sai (caminho absoluto): é o que se abre, ou a origem de `link`. */
  de: string
  /** Link relativo (`data-md`) clicado dentro de `de`: abre o alvo dele em vez de `de`. */
  link?: string
}

let pendente: PedidoAoLeitor | null = null
const ouvintes = new Set<() => void>()

export function pedirAoLeitor(pedido: PedidoAoLeitor): void {
  pendente = pedido
  ouvintes.forEach((o) => o())
}

/** Entrega o pedido pendente e o esquece (cada pedido é atendido uma vez). */
export function pegarPedido(): PedidoAoLeitor | null {
  const p = pendente
  pendente = null
  return p
}

/**
 * Guarda o pedido e troca para a página do Leitor com `ir`. Se a troca não acontece (página não registrada), o pedido
 * é descartado, para não virar uma abertura "fantasma" quando o Leitor montar mais tarde. Devolve se trocou.
 */
export function pedirEIr(pedido: PedidoAoLeitor, ir: (pagina: string) => boolean): boolean {
  pedirAoLeitor(pedido)
  const foi = ir('leitor')
  if (!foi) pegarPedido()
  return foi
}

/** Avisa o Leitor já montado de que chegou um pedido. A função devolvida cancela. */
export function aoChegarPedido(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte)
  return () => void ouvintes.delete(ouvinte)
}

const chave = (c: string): string => c.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()

/**
 * A raiz do Leitor (espaço ou fixada) que contém `caminho`; a mais específica se houver mais de uma. Só pelo texto:
 * o principal confere o caminho real ao ler. Nenhuma contém: null (o Leitor avisa e NÃO fixa nada sozinho).
 */
export function raizDoCaminho(raizes: readonly string[], caminho: string): string | null {
  const alvo = chave(caminho)
  let melhor: string | null = null
  for (const r of raizes) {
    const k = chave(r)
    if (k && alvo.startsWith(`${k}/`) && (!melhor || k.length > chave(melhor).length)) melhor = r
  }
  return melhor
}

/** O aviso vem com o botão "Adicionar a pasta X…" (a tela mostra); o texto só diz o motivo. */
export const AVISO_FORA_DAS_PASTAS = 'Esse arquivo está fora das pastas do Leitor.'

/** Aviso de link que vai para fora do que foi aberto; a tela mostra este texto (o do principal vem em minúscula). */
export const AVISO_LINK_PARA_FORA = 'Esse link vai para fora do que você abriu.'

/** Depois de confirmar uma pasta, o link ainda cai fora: a pasta escolhida não contém o alvo. */
export const AVISO_PASTA_SEM_O_ALVO = 'Essa pasta não contém o arquivo do link. Adicione a pasta onde ele está.'

/** Link que ficou esperando a confirmação da pasta: de onde partiu e o que o link diz. */
export interface LinkPendente {
  raiz: string | null
  de: string
  valor: string
}

/**
 * Depois de a pasta ser concedida, o que fazer com o link que esperava? Só quem o main aceitar abre (`caminhoConcedido`):
 * recusa de novo → aviso (com a pasta do alvo, se ele disser); aceito → abre na hora.
 */
export function depoisDeConceder(
  pendente: LinkPendente | undefined,
  releitura: { erro?: string; fora?: string } | null
): { acao: 'nada' } | { acao: 'abrir' } | { acao: 'avisar'; texto: string; pasta?: string } {
  if (!pendente || !releitura) return { acao: 'nada' }
  if (!leituraRecusada(releitura)) return { acao: 'abrir' }
  if (releitura.fora) return { acao: 'avisar', texto: AVISO_PASTA_SEM_O_ALVO, pasta: releitura.fora }
  return { acao: 'avisar', texto: textoDaRecusa(releitura) }
}

/**
 * O principal recusou a leitura? Recusa é ter `erro`, com ou sem `caminho`: ele devolve o caminho pedido mesmo ao
 * recusar (arquivo fora das pastas, não é .md…), então olhar só o `caminho` deixava a recusa passar por arquivo aberto.
 */
export function leituraRecusada(t: { erro?: string } | null | undefined): boolean {
  return !!t?.erro
}

/** Primeira letra maiúscula: o principal manda frases de erro em minúscula, a tela as mostra como aviso. */
export function comoFrase(texto: string): string {
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto
}

/** O texto do aviso de uma leitura recusada. Link para fora (`fora`) usa o texto da tela; o resto, o do principal. */
export function textoDaRecusa(t: { erro?: string; fora?: string }): string {
  if (t.fora) return AVISO_LINK_PARA_FORA
  return t.erro ? comoFrase(t.erro) : AVISO_LINK_PARA_FORA
}

/** Há um pedido esperando o Leitor? (só espia, não consome.) O pedido ganha do "voltar ao que estava aberto". */
export function haPedidoPendente(): boolean {
  return pendente !== null
}

/**
 * A releitura da vigia só vale se o arquivo vigiado ainda é o que está em tela (não passa à frente de outra abertura).
 * Compara a raiz E o caminho: o mesmo caminho lido por outra raiz é outro documento. Raiz `null` é o arquivo solto
 * (aberto sem pasta): solto e "dentro de uma pasta" também são documentos diferentes.
 */
export function vigiaAindaVale(
  mostrado: { raiz: string | null; caminho: string } | null | undefined,
  vigiado: { raiz: string | null; caminho: string }
): boolean {
  const mesmaRaiz = mostrado ? (mostrado.raiz === null || vigiado.raiz === null ? mostrado.raiz === vigiado.raiz : chave(mostrado.raiz) === chave(vigiado.raiz)) : false
  return !!mostrado && chave(mostrado.caminho) === chave(vigiado.caminho) && mesmaRaiz
}
