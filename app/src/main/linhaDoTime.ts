import { closeSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DIAS_DO_REGISTRO_NA_LINHA, type ItemDoTime, type LinhaDoRegistro, type LinhaDoTempoDoTime } from '../shared/linhaDoTime'
import { PASTA_DADOS } from './dados'
import { tarefasDoKanban } from './kanban'
import { descendentesDe } from './espera'
import { sessaoPorId, sessoesDoEspaco } from './terminais'
import { itensDaLinhaPuros, membrosDoRegistro } from './linhaDoTime.puro'
import { criarLimitador } from './avisoDoTime'
import { acrescentarRegistro, lerTodosSeguros, type CacheDeRegistro } from './leituraRegistro.puro'

const cacheDoRegistro = new Map<string, CacheDeRegistro>()
function diaMaisAntigo(): string {
  const data = new Date()
  data.setDate(data.getDate() - DIAS_DO_REGISTRO_NA_LINHA)
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
}
function lerArquivoDoRegistro(caminho: string): LinhaDoRegistro[] {
  const tamanho = statSync(caminho).size
  const cache = cacheDoRegistro.get(caminho)
  if (cache?.ate === tamanho) return cache.linhas
  const inicio = cache && tamanho > cache.ate ? cache.ate : 0
  const texto = inicio > 0 ? (() => {
    const dados = Buffer.alloc(tamanho - inicio)
    const arquivo = openSync(caminho, 'r')
    let lidos = 0
    try { lidos = readSync(arquivo, dados, 0, dados.length, inicio) } finally { closeSync(arquivo) }
    return dados.subarray(0, lidos).toString('utf8')
  })() : readFileSync(caminho, 'utf8')
  const proximo = acrescentarRegistro(cache, inicio, texto)
  if (!proximo) return cache?.linhas ?? []
  cacheDoRegistro.set(caminho, proximo)
  return proximo.linhas
}

// 1.9.15 (A0 → frente D2-back): o leitor da linha do tempo do time.
// Junta, em ordem de hora: o registro (`~/.orkester/registro/<dia>.jsonl`, até DIAS_DO_REGISTRO_NA_LINHA dias) e os
// comentários das tarefas do time (kanban do espaço da raiz). Time = raiz + quem ela e os dela abriram (linhas `abrir`
// com `deId` no time, em ordem; reserva por nome nas linhas antigas sem id) + descendentes vivos (`descendentesDe`).
// Entra: pedir → recado; entregar → entrega; comentário → comentario; abrir/fechar/kanban criar|mover/passar/sair/motor →
// acao (frase curta). Não entra: caixa-*, teclas, limpar, primeiro-pedido-*, rotina. `naConversaDaRaiz` quando
// `paraId === raiz` em recado/entrega (a caixa já pôs na conversa dela). Aprovação: `aprovacao-*` não vira item; marca
// `aprovacao` na ação com o mesmo `pedido`. Ao vivo: `registrar()` chama `novaLinhaNoRegistro` (1 linha em espera.ts) e o
// kanban, ao gravar comentário, chama `novoComentarioNoKanban`; os dois viram `time:linha-mudou` (≤ 1/s por espaço).
// Corpo vazio aqui: a frente D2-back preenche, com prova de `itensDaLinha` sem Electron.

/** Puro: as linhas do registro + comentários → itens do time da `raiz`, depois de `desde`. */
export function itensDaLinha(
  raiz: string,
  linhas: readonly LinhaDoRegistro[],
  comentarios: readonly ItemDoTime[],
  vivos: ReadonlyMap<string, string>,
  desde?: string
): ItemDoTime[] {
  return itensDaLinhaPuros(raiz, linhas, comentarios, vivos, desde)
}

/** Lê o disco e monta a linha do tempo (o handler de `time:linha`). */
export async function lerLinhaDoTime(raiz: string, desde?: string): Promise<LinhaDoTempoDoTime | null> {
  const raizViva = sessaoPorId(raiz)
  const pasta = join(PASTA_DADOS, 'registro')
  let linhas: LinhaDoRegistro[] = []
  try {
    const primeiroDia = diaMaisAntigo()
    const caminhos = readdirSync(pasta).filter((nome) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(nome) && nome.slice(0, 10) >= primeiroDia).map((nome) => join(pasta, nome))
    const ativos = new Set(caminhos)
    for (const caminho of cacheDoRegistro.keys()) if (!ativos.has(caminho)) cacheDoRegistro.delete(caminho)
    linhas = lerTodosSeguros(caminhos, lerArquivoDoRegistro)
  } catch {}
  if (!raizViva && !linhas.some((linha) => linha.deId === raiz || linha.paraId === raiz)) return null
  const espaco = raizViva?.espacoId ?? linhas.find((linha) => linha.deId === raiz || linha.paraId === raiz)?.espaco
  if (!espaco) return null
  const vivos = new Map<string, string>(sessoesDoEspaco(espaco).map((s) => [s.id, s.espec.nome]))
  const descendentes = raizViva ? descendentesDe(raiz) : []
  for (const s of descendentes) vivos.set(s.id, s.espec.nome)
  const linhasDoEspaco = linhas.filter((linha) => linha.espaco === espaco)
  const membros = membrosDoRegistro(raiz, linhasDoEspaco, vivos, new Set(descendentes.map((s) => s.id)))
  const comentarios: ItemDoTime[] = tarefasDoKanban(espaco).tarefas
    .filter((tarefa) => [tarefa.criadaPor.id, tarefa.atualizadaPor.id, tarefa.delegada?.id, ...tarefa.trabalhando.map((pessoa) => pessoa.id)].some((id) => !!id && membros.ids.has(id)))
    .flatMap((tarefa) => tarefa.comentarios.map((comentario, indice) => ({ id: `comentario:${tarefa.numero}:${comentario.em}:${indice}`, em: new Date(comentario.em).toISOString(), tipo: 'comentario' as const, deId: comentario.por.id ?? null, deNome: comentario.por.nome, paraId: null, paraNome: null, texto: comentario.texto, tarefa: tarefa.numero })))
  const itens = itensDaLinhaPuros(raiz, linhasDoEspaco, comentarios, vivos, desde, membros.ids)
  return { raiz, itens, ate: itens.at(-1)?.em ?? null }
}

/** `registrar()` acabou de gravar esta linha. Nunca lança. */
const ouvintes = new Set<(espacoId: string) => void>()
const avisar = criarLimitador((espacoId) => { for (const ouvinte of ouvintes) try { ouvinte(espacoId) } catch {} }, 1000)
export function novaLinhaNoRegistro(linha: LinhaDoRegistro): void { avisar(linha.espaco) }

/** O kanban gravou um comentário (de agente ou do usuário) neste espaço. Nunca lança. */
export function novoComentarioNoKanban(espacoId: string): void { avisar(espacoId) }

/** Avisa a janela dona (vira `time:linha-mudou`). */
export function aoMudarLinha(ouvinte: (espacoId: string) => void): () => void {
  ouvintes.add(ouvinte)
  return () => ouvintes.delete(ouvinte)
}
