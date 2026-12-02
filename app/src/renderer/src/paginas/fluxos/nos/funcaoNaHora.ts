// "O agente com a função…" no seletor de agente dos fluxos (1.9.9, F2b): a lista de funções que o seletor oferece e o
// texto das opções. Puro, para ter prova. Quem é o agente da função, na hora do disparo, é do main (`resolverAgente`).

/** O mesmo critério do `escolherMaestro`: sem caixa nem acento, sem espaço nas pontas. */
export const chaveDaFuncao = (nome: string | undefined): string =>
  (nome ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLocaleLowerCase('pt-BR')

/** As funções guardadas e depois as dos cartões abertos, sem repetir (vale a grafia da primeira) e sem nome vazio. */
export function funcoesDoSeletor(guardadas: readonly string[], dosCartoes: readonly string[]): string[] {
  const vistas = new Set<string>()
  const saida: string[] = []
  for (const nome of [...guardadas, ...dosCartoes]) {
    const limpo = nome.trim()
    const chave = chaveDaFuncao(limpo)
    if (!chave || vistas.has(chave)) continue
    vistas.add(chave)
    saida.push(limpo)
  }
  return saida
}

/** A função está na lista do seletor? */
export const funcaoNaLista = (nome: string, lista: readonly string[]): boolean => lista.some((f) => chaveDaFuncao(f) === chaveDaFuncao(nome))

/** O texto da opção: `função Revisor`. */
export const rotuloDaFuncao = (nome: string): string => `função ${nome}`

/** A função que saiu da lista (nem guardada, nem em cartão aberto): a escolha fica, avisando. */
export const rotuloDaFuncaoSemAgente = (nome: string): string => `função ${nome} (nenhum agente aberto)`

/** O valor da opção no `<select>`. Não bate com id de cartão (`^[A-Za-z0-9_-]+$`) nem com `maestro`. */
export const valorDaOpcaoDeFuncao = (nome: string): string => `funcao:${nome}`
export const nomeDaOpcaoDeFuncao = (valor: string): string | undefined => (valor.startsWith('funcao:') ? valor.slice('funcao:'.length) : undefined)
