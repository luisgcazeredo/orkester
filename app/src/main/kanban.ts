// Kanban do espaço (1.9.4): o arquivo `kanban.json` na pasta do espaço, os canais da página e o `ork kanban`.
// A decisão do que vale está em shared/kanban.ts; aqui só disco, quem é quem, aviso às janelas e à caixa.
//
// Dono dos dados = processo principal, não a janela (diferente do quadro): ler → aplicar → gravar é síncrono aqui,
// então dois agentes mexendo juntos não se atropelam e o MCP mexe num espaço sem janela aberta.
import { ipcMain, shell } from 'electron'
import { readFileSync } from 'node:fs'
import * as kanbanAuto from './kanbanAuto'
import { arquivadasDe, gravarComArquivo, lerArquivoMorto, NOME_DO_ARQUIVO_MORTO, tirarDoArquivo, type ArquivoMorto } from './kanbanArquivo'
import { QUEM_DO_AUTO } from './kanbanAuto'
import { depoisDeApagar, filaSegura, moverPeloAutoCom, recusaAoApagar, type ResultadoDoMoverPeloAuto } from './kanbanAutoVerbos'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { CANAIS_KANBAN, type ResultadoDoCaminho } from '../shared/api'
import { respostaComAvisos } from './avisoDoKanban'
import { destinoDoCaminho } from './caminhoDoKanban'
import { concederArquivo } from './leitor'
import {
  acaoDoKanban,
  aplicarOperacao,
  buscarArquivadas,
  numeroDaTarefa,
  tarefaArquivada,
  colunaDoPapel,
  colunasComCoordenador,
  COORDENADOR_LEGADO,
  escolherMaestro,
  funcaoDoCoordenador,
  kanbanVazio,
  LIMITES_DO_KANBAN,
  normalizar,
  lerArquivoDoKanban,
  linhaDaTarefaNoPedido,
  mudancasDeColuna,
  opcaoTexto,
  operacaoDoComando,
  tarefaParaDelegar,
  tarefasDosAgentes,
  textoDaTarefa,
  textoDoKanban,
  agenteDoKanban,
  type AgenteDoKanban,
  type ArquivoDoKanban,
  type AvisoDoKanban,
  type Coluna,
  type LeituraDoKanban,
  type PapelDaColuna,
  type Pessoa,
  type Quem,
  type RegrasDoKanban,
  type ResultadoDoKanban,
  type OperacaoDoKanban,
  type Tarefa,
  type TarefaDoAgente
} from '../shared/kanban'
import { coordenadorDoEspaco, gravarCoordenador, gravarJsonAtomico, idsDosEspacos, lerEspacoSalvo, PASTA_DADOS } from './dados'
import { emitir } from './eventosDeAutomacao'
import { caixa, situacaoNaTela } from './espera'
import { avisarTodas, exigirDono } from './janelas'
import { sessaoPorId, sessoesDoEspaco, telaDe } from './terminais'
import { novoComentarioNoKanban } from './linhaDoTime'
import { mudancasDoKanban } from '../shared/linhaDoTime'
import { registrar } from './espera'

/**
 * As permissões que o Luís ainda está decidindo (desenho 1.9.4, seção 12), num lugar só. Trocar aqui muda o
 * `ork`, o MCP e a página juntos.
 *  - 12.1 atribuir: só avisa o responsável pela caixa (`[ork · kanban]`); não vira pedido. Mudar isso é trocar o
 *    `avisar` abaixo por um `porNaCaixa(..., 'pedido', ...)`.
 *  - 12.2 `agenteEmOutroEspaco`: `nada` = o agente só vê e mexe no kanban do próprio espaço; `ler` = lê os outros.
 *  - 12.3 `apagar`: `qualquer` agente do espaço apaga (vai para a lixeira); `autor` = só quem criou ou o usuário.
 *  - K3 `feito`: quem leva para a coluna final. `maestro` (decisão do Luís, 19/11) = o usuário e o agente de função
 *    Maestro do espaço; `usuario` = só o usuário (página ou MCP).
 */
export const PERMISSOES_DO_KANBAN: { agenteEmOutroEspaco: 'nada' | 'ler' } & RegrasDoKanban = {
  agenteEmOutroEspaco: 'nada',
  apagar: 'qualquer',
  feito: 'maestro'
}

/** O usuário pela tela. Sem id: não é agente, não tem "eu" nem recebe aviso. */
const USUARIO: Quem = { nome: 'Usuário' }

/** A fila do Auto vista pelo kanban (C2). As leituras que não podem quebrar o caminho de todo mundo avisam e seguem (`filaSegura`). */
const filaDoAuto = () => filaSegura(kanbanAuto, (aviso) => console.warn(`[kanban-auto] ${aviso}`)) // na hora do uso: kanbanAuto também importa este módulo

/**
 * O Auto (1.9.11) comenta numa tarefa e a leva para a coluna do papel (Revisão), como "Auto" (sem id: a autoridade do
 * usuário, que a soltou na coluna). Achada pelo papel, nunca pelo nome; sem coluna do papel, só comenta e avisa.
 */
export function moverPeloAuto(espacoId: string, numero: number, papel: PapelDaColuna, comentario: string): ResultadoDoMoverPeloAuto {
  return moverPeloAutoCom(
    (operacao) => {
      const r = aplicarNoKanban(espacoId, operacao, QUEM_DO_AUTO)
      return r.ok ? { ok: true, texto: r.texto } : { ok: false, erro: r.erro }
    },
    ler(espacoId).arquivo.colunas,
    numero,
    papel,
    comentario
  )
}

// ---------- disco ----------

function arquivoDo(espacoId: string): string {
  // só espaço que existe: um id inventado não cria pasta nenhuma
  if (typeof espacoId !== 'string' || !idsDosEspacos().includes(espacoId)) throw new Error('espaço não encontrado')
  return join(PASTA_DADOS, 'espacos', espacoId, 'kanban.json')
}

/**
 * Kanban que ainda não existe: sem coordenador, 4 colunas; com o do legado ("Maestro"), as 5 de sempre; com outra
 * função, a coluna de delegar se chama `→ <Função>`.
 */
function vazioDo(espacoId: string): ArquivoDoKanban {
  const funcao = coordenadorDoEspaco(espacoId)
  if (funcao === null) return kanbanVazio(false)
  if (normalizar(funcao) === normalizar(COORDENADOR_LEGADO)) return kanbanVazio(true)
  return colunasComCoordenador(kanbanVazio(false), funcao).arquivo
}

const mortoDe = (espacoId: string): string => join(arquivoDo(espacoId), '..', NOME_DO_ARQUIVO_MORTO)
const lerMorto = (espacoId: string): ArquivoMorto => lerArquivoMorto(mortoDe(espacoId), tarefaArquivada)

/** O quadro, com o `proximo` nunca abaixo do que já foi arquivado (kanban.json perdido ou voltado de cópia). */
function ler(espacoId: string): ReturnType<typeof lerArquivoDoKanban> {
  const lido = lerDoQuadro(espacoId)
  const { maior } = lerMorto(espacoId)
  return maior < lido.arquivo.proximo ? lido : { ...lido, arquivo: { ...lido.arquivo, proximo: maior + 1 } }
}

function lerDoQuadro(espacoId: string): ReturnType<typeof lerArquivoDoKanban> {
  let texto: string
  try {
    texto = readFileSync(arquivoDo(espacoId), 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { arquivo: vazioDo(espacoId) } // nasce na 1ª gravação
    throw e
  }
  try {
    return lerArquivoDoKanban(JSON.parse(texto))
  } catch {
    // ilegível: começa vazio; o arquivo ruim só é trocado na próxima gravação, que antes guarda uma cópia `.ruim`
    return { arquivo: vazioDo(espacoId), ruim: true }
  }
}

/** Grava num temporário e troca de nome: um desligamento no meio não corrompe o arquivo (`gravarJsonAtomico`). */
function gravar(espacoId: string, conteudo: ArquivoDoKanban, guardarRuim: boolean): void {
  gravarJsonAtomico(arquivoDo(espacoId), conteudo, guardarRuim)
}

/**
 * O que não pode ir para o arquivo morto: recado da tarefa ainda na caixa, e tarefa no Auto (aberta, com erro ainda não
 * dispensado, ou de um lote que ainda tem uma aberta). `null` = não dá para saber ou não dá para gravar no morto: não se
 * arquiva nada agora.
 */
function presasDo(espacoId: string, morto: ArquivoMorto): Set<number> | null {
  if (morto.travado) return null
  const presas = new Set<number>()
  for (const chave of naFila.keys()) if (chave.startsWith(`${espacoId}#`)) presas.add(Number(chave.slice(espacoId.length + 1)))
  try {
    const { itens } = kanbanAuto.estadoDoAuto(espacoId)
    const abertos = itens.filter((i) => i.status === 'fila' || i.status === 'comecando' || i.status === 'rodando')
    const lotes = new Set(abertos.map((i) => i.lote?.id).filter(Boolean))
    // o erro ainda aparece na tarefa (com "dispensar"), e o Auto ainda escreve nela ao devolvê-la
    for (const i of itens) if (abertos.includes(i) || i.status === 'erro' || (i.lote && lotes.has(i.lote.id))) presas.add(i.numero)
  } catch (e) {
    console.warn(`[kanban] sem a fila do Auto, nada vai para o arquivo morto agora: ${e instanceof Error ? e.message : String(e)}`)
    return null
  }
  return presas
}

// ---------- quem é quem ----------

/** Os agentes do espaço, para resolver nomes; só o cartão sem processo leva a situação (`encerrado`: não recebe entrega). */
function agentesDo(espacoId: string): AgenteDoKanban[] {
  return sessoesDoEspaco(espacoId).map((s) => agenteDoKanban(s, !s.processo || s.fim ? { situacao: 'encerrado' } : {}))
}

/** Com situação e fila, como a página Agentes os vê (`main/panorama.ts`). */
async function agentesComSituacao(espacoId: string): Promise<AgenteDoKanban[]> {
  return Promise.all(
    sessoesDoEspaco(espacoId).map(async (s) =>
      agenteDoKanban(s, { situacao: s.processo ? situacaoNaTela(s, await telaDe(s, 80)) : 'encerrado', fila: caixa.resumo(s.id).fila })
    )
  )
}

/**
 * O coordenador do espaço (1.9.8b; o nome da função é o de antes): cartão vivo (com processo) de Claude ou Codex cuja
 * função é a que o espaço escolheu (`coordenadorDoEspaco`: sem o campo, "Maestro"; `null`, ninguém). Regra em
 * `escolherMaestro`; shell nunca. É a quem a coluna de delegar entrega, quem recebe o recado para cartão fechado
 * (`espera.maestroDe`) e quem, pela regra `feito`, também pode levar à coluna final.
 */
export function maestroDo(espacoId: string): Pessoa | null {
  return escolherMaestro(
    sessoesDoEspaco(espacoId).map((s) => ({
      id: s.id,
      nome: s.espec.nome,
      funcao: s.espec.funcao,
      criadoPor: s.espec.criadoPor,
      agente: s.espec.agente,
      vivo: !!s.processo && !s.fim
    })),
    coordenadorDoEspaco(espacoId)
  )
}

// ---------- aplicar ----------

/** Quem pôs uma demanda na caixa do Maestro: o usuário, sem pendência (de `null`: ninguém espera `ork entregar`). */
const DE_NOME_DO_PEDIDO = 'Usuário (kanban)'

/**
 * O que está na caixa por tarefa delegada (`<espaço>#<n>`): o pedido ainda não digitado e o aviso de retirada ainda
 * na fila. Some quando o recado sai da fila (entregue, cancelado ou sem destino). Só em memória, como a caixa.
 */
type NaFilaDaTarefa = { pedido?: { para: string; id: string }; retirada?: { para: string; id: string } }
const naFila = new Map<string, NaFilaDaTarefa>()

function lembrar(chave: string, qual: 'pedido' | 'retirada', para: string, r: { id: string; fim: Promise<unknown> }): void {
  naFila.set(chave, { ...naFila.get(chave), [qual]: { para, id: r.id } })
  void r.fim.then(() => {
    const atual = naFila.get(chave)
    if (atual?.[qual]?.id !== r.id) return
    const resto: NaFilaDaTarefa = { ...atual, [qual]: undefined }
    if (resto.pedido || resto.retirada) naFila.set(chave, resto)
    else naFila.delete(chave)
  })
}

/** Tira da fila o recado lembrado (se ainda não foi digitado). true = tirado. */
function cancelarNaFila(chave: string, qual: 'pedido' | 'retirada', para: string): boolean {
  const lembrado = naFila.get(chave)?.[qual]
  return !!lembrado && lembrado.para === para && caixa.cancelar(para, lembrado.id)
}

/**
 * Recado na caixa: `kanban` é aviso (sem pendência, sem recibo, atrás de entregas e pedidos); `pedido` é a demanda
 * delegada ao Maestro, com `de: null` (o usuário). Um de cada vez, só com o destino livre. Devolve o nome de quem
 * vai receber, ou null se o cartão não está rodando (ou se nada precisou ir).
 *  - retirada: o pedido desta tarefa ainda na fila sai dela, e o Maestro nem fica sabendo; já entregue, vai o aviso;
 *  - pedido de novo (delegou, retirou, delegou): uma retirada ainda na fila sai (chegaria depois do pedido novo, que
 *    passa na frente dos avisos, e o cancelaria) e um pedido antigo ainda na fila também (não vai duas vezes);
 *  - pedido nunca vai a um shell (o PowerShell executaria cada linha); `escolherMaestro` já não elege shell.
 */
function porNaCaixa(espacoId: string, aviso: AvisoDoKanban, por: Quem): string | null {
  const alvo = sessaoPorId(aviso.para)
  if (!alvo || alvo.fim || !alvo.processo) return null
  const chave = aviso.numero === undefined ? null : `${espacoId}#${aviso.numero}`
  if (aviso.tipo === 'pedido') {
    if (alvo.espec.agente === 'shell') return null
    if (chave) {
      cancelarNaFila(chave, 'retirada', aviso.para)
      cancelarNaFila(chave, 'pedido', aviso.para)
    }
    const r = caixa.enfileirar({ tipo: 'pedido', de: null, deNome: DE_NOME_DO_PEDIDO, para: aviso.para, texto: aviso.texto })
    if (chave) lembrar(chave, 'pedido', aviso.para, r)
    return alvo.espec.nome
  }
  if (aviso.retirada && chave && cancelarNaFila(chave, 'pedido', aviso.para)) return null
  const r = caixa.enfileirar({ tipo: 'kanban', de: por.id ?? null, deNome: por.nome, para: aviso.para, texto: aviso.texto })
  if (aviso.retirada && chave) lembrar(chave, 'retirada', aviso.para, r)
  return alvo.espec.nome
}

/**
 * Lê, aplica e grava de uma vez (síncrono até a gravação): dois pedidos não se atropelam. Avisa as janelas
 * (`exceto` = a que pediu, que já tem o resultado) e põe os recados que a mudança gerou na caixa de cada um.
 */
export function aplicarNoKanban(
  espacoId: string,
  operacao: unknown,
  por: Quem,
  exceto?: Electron.WebContents,
  // só o principal: uma mudança que não é operação do `ork` (o coordenador criando a coluna dele); uma função não
  // atravessa o IPC, então a página e o MCP nunca chegam aqui
  mudanca?: (arquivo: ArquivoDoKanban) => ResultadoDoKanban
): ResultadoDoKanban & { avisados?: string[] } {
  const lido = ler(espacoId)
  if (lido.soLeitura) return { ok: false, erro: lido.soLeitura }
  // Auto (1.9.11, C2): apagar uma tarefa que está rodando sozinha é recusado (a cola; o `aplicarOperacao` puro não muda)
  const recusa = mudanca ? null : recusaAoApagar(filaDoAuto(), espacoId, operacao)
  if (recusa) return { ok: false, erro: recusa }
  const morto = lerMorto(espacoId)
  const arquivadas = arquivadasDe(morto, lido.arquivo)
  // leituras do arquivo morto: respondem sem gravar
  const pedida = mudanca ? null : (operacao as Partial<Extract<OperacaoDoKanban, { tipo: 'arquivadas' | 'arquivada' }>> | null)
  if (pedida?.tipo === 'arquivadas') {
    const { lista, achadas } = buscarArquivadas([...arquivadas.values()], pedida.busca)
    return { ok: true, arquivo: lido.arquivo, texto: `${achadas} no arquivo morto.`, arquivadas: lista, achadas }
  }
  if (pedida?.tipo === 'arquivada') {
    const n = numeroDaTarefa(pedida.numero)
    const t = n === null ? undefined : arquivadas.get(n)
    return t ? { ok: true, arquivo: lido.arquivo, texto: `#${t.numero} no arquivo morto.`, numero: t.numero, arquivada: t } : { ok: false, erro: `a #${n ?? '?'} não está no arquivo morto` }
  }
  const presas = presasDo(espacoId, morto)
  // a marca da automação não vai para o arquivo (`criadaPor`/`atualizadaPor`): só decide o evento abaixo
  const { automacao: _marca, ...quem } = por
  const r = mudanca ? mudanca(lido.arquivo) : aplicarOperacao(lido.arquivo, operacao, {
    por: quem,
    agora: Date.now(),
    agentes: agentesDo(espacoId),
    maestro: maestroDo(espacoId),
    coordenador: coordenadorDoEspaco(espacoId),
    regras: PERMISSOES_DO_KANBAN,
    presas,
    morto: (n) => arquivadas.get(n)
  })
  if (!r.ok) return r
  let gravado: ReturnType<typeof gravarComArquivo>
  try {
    gravado = gravarComArquivo(mortoDe(espacoId), r.arquivo, presas, (q) => gravar(espacoId, q, !!lido.ruim), (aviso) => console.warn(`[kanban] ${aviso}`), { quadro: lido.arquivo, morto })
  } catch (e) {
    return { ok: false, erro: `não consegui gravar o kanban: ${e instanceof Error ? e.message : String(e)}` }
  }
  if (!mudanca && (operacao as { tipo?: unknown } | null)?.tipo === 'desarquivar' && r.numero !== undefined) {
    try {
      tirarDoArquivo(mortoDe(espacoId), r.numero)
    } catch (e) {
      console.warn(`[kanban] #${r.numero} voltou, mas o arquivo morto não foi atualizado (o quadro vence): ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  avisarTodas({ tipo: 'kanban', espacoId }, exceto)
  // Auto: a tarefa apagada que só estava na fila sai da fila junto
  if (!mudanca) depoisDeApagar(filaDoAuto(), espacoId, operacao)
  emitirMudancasDeColuna(espacoId, lido.arquivo, r.arquivo, por)
  if (por.id) {
    const autor = sessaoPorId(por.id)
    if (autor) for (const mudancaDoKanban of mudancasDoKanban(lido.arquivo, r.arquivo)) {
      const texto = mudancaDoKanban.comando === 'kanban mover' ? `para ${mudancaDoKanban.coluna ?? ''}`.trim() : mudancaDoKanban.titulo
      registrar(autor, null, mudancaDoKanban.comando, texto, mudancaDoKanban.numero)
    }
  }
  const comentariosAntes = new Set(lido.arquivo.tarefas.flatMap((t) => t.comentarios.map((c) => `${t.numero}:${c.em}`)))
  if (r.arquivo.tarefas.some((t) => t.comentarios.some((c) => !comentariosAntes.has(`${t.numero}:${c.em}`)))) novoComentarioNoKanban(espacoId)
  const usadas = avisoDeColunasQueSairam(espacoId, lido.arquivo, r.arquivo)
  if (usadas) r.texto = `${r.texto} ${usadas}`
  const { quadro, arquivadas: quantas } = gravado
  if (quantas) r.texto = `${r.texto} ${quantas === 1 ? '1 concluída antiga foi' : `${quantas} concluídas antigas foram`} para o arquivo morto.`
  // quem chamou recebe o quadro como ficou gravado; os eventos acima olham a mudança antes da separação
  const resultado = { ...r, arquivo: quadro }
  if (!r.avisos?.length) return resultado
  const avisados = r.avisos.map((a) => porNaCaixa(espacoId, a, quem)).filter((n): n is string => !!n)
  void caixa.rodada()
  return { ...resultado, avisados }
}

/** Os Fluxos (main/fluxos/index.ts) dizem o que fazer quando colunas saem do kanban; sem eles, nada. */
let quandoSairem: (espacoId: string, colunas: { id: string; nome: string }[]) => string | null = () => null
export function aoSairemColunas(fn: typeof quandoSairem): void {
  quandoSairem = fn
}

/**
 * 1.9.6 D1: coluna apagada (pelo `ork kanban coluna apagar`, pelo MCP ou pela tela) que um fluxo usa → os ligados
 * desligam e a frase "usada pelos fluxos …" vai junto do resultado. Avisa, não impede. Falha aqui não desfaz o kanban.
 */
function avisoDeColunasQueSairam(espacoId: string, antes: ArquivoDoKanban, depois: ArquivoDoKanban): string | null {
  const sairam = antes.colunas.filter((c) => !depois.colunas.some((d) => d.id === c.id)).map((c) => ({ id: c.id, nome: c.nome }))
  if (!sairam.length) return null
  try {
    return quandoSairem(espacoId, sairam)
  } catch {
    return null
  }
}

/**
 * Automações (1.9.6): cada tarefa que mudou de coluna vira um evento. Criar não conta (não havia coluna antes).
 * Movimento feito por uma automação vai marcado (`por: 'automacao'`) e nenhuma regra dispara nele.
 */
function emitirMudancasDeColuna(espacoId: string, antes: ArquivoDoKanban, depois: ArquivoDoKanban, por: Quem): void {
  const quem = por.automacao ? 'automacao' : por.id ? 'agente' : 'usuario'
  for (const m of mudancasDeColuna(antes, depois)) {
    emitir(espacoId, { tipo: 'kanban', ...m, por: quem, quem: por.nome, ...(por.id && !por.automacao ? { agente: por.id } : {}) }, por.automacao?.cadeia ?? [])
  }
}

/** As tarefas do espaço com o pedido da entrega ainda na caixa (não digitado): o "· na fila" da página. */
function tarefasNaFila(espacoId: string): number[] {
  const prefixo = `${espacoId}#`
  const saida: number[] = []
  for (const [chave, fila] of naFila) if (chave.startsWith(prefixo) && fila.pedido) saida.push(Number(chave.slice(prefixo.length)))
  return saida.filter((n) => Number.isSafeInteger(n)).sort((a, b) => a - b)
}

export async function lerKanban(espacoId: string): Promise<LeituraDoKanban> {
  const lido = ler(espacoId)
  const agentes = await agentesComSituacao(espacoId)
  const m = maestroDo(espacoId)
  const visto = m ? agentes.find((a) => a.id === m.id) : undefined
  const maestro = m ? { id: m.id, nome: m.nome, situacao: visto?.situacao ?? ('livre' as const), fila: visto?.fila ?? 0 } : null
  return {
    arquivo: lido.arquivo,
    agentes,
    maestro,
    coordenador: coordenadorDoEspaco(espacoId),
    naFila: tarefasNaFila(espacoId),
    arquivadas: arquivadasDe(lerMorto(espacoId), lido.arquivo).size,
    ...(lido.soLeitura ? { soLeitura: lido.soLeitura } : {})
  }
}

// ---------- quem está em quê (1.9.5, S5) ----------

/**
 * `ork abrir/pedir --tarefa N` (e o `abrir_cartao` do MCP): confere a tarefa do kanban do espaço ANTES de abrir ou
 * pedir. Inexistente, na lixeira, em Feito ou kanban só leitura = erro, e nada muda.
 */
export function conferirTarefa(espacoId: string, valor: unknown): Tarefa {
  const lido = ler(espacoId)
  if (lido.soLeitura) throw new Error(lido.soLeitura)
  const t = tarefaParaDelegar(lido.arquivo, valor)
  const n = numeroDaTarefa(valor)
  if (typeof t === 'string' && n !== null && arquivadasDe(lerMorto(espacoId), lido.arquivo).has(n)) {
    throw new Error(`a #${n} está no arquivo morto (concluída; o usuário a traz de volta na página Kanban); nada foi aberto nem pedido`)
  }
  if (typeof t === 'string') throw new Error(t)
  return t
}

/**
 * Põe o agente na lista `trabalhando` da tarefa (um `pegar` por ele, sem aviso na caixa: o pedido já cita a tarefa)
 * e devolve a linha que abre o pedido. Erro = lança, e o kanban não muda.
 */
export function porNaTarefa(espacoId: string, numero: number, agenteId: string, por: Quem): { texto: string; linha: string } {
  const r = aplicarNoKanban(espacoId, { tipo: 'pegar', numero, para: agenteId }, por)
  if (!r.ok) throw new Error(r.erro)
  const t = r.arquivo.tarefas.find((x) => x.numero === numero)
  return { texto: r.texto, linha: t ? linhaDaTarefaNoPedido(t, r.arquivo.colunas) : `Tarefa #${numero} do kanban.` }
}

/** As colunas do kanban do espaço (as automações, 1.9.6, resolvem e mostram colunas por elas). Erro = as padrão. */
export function colunasDoKanban(espacoId: string): Coluna[] {
  try {
    return ler(espacoId).arquivo.colunas
  } catch {
    return kanbanVazio().colunas
  }
}

/**
 * As colunas e as tarefas do kanban do espaço (sem a lixeira), só leitura: as fichas dos fluxos (gatilho, nó Tarefa e
 * Consultar). Arquivo que não existe ou ilegível = as colunas padrão e nenhuma tarefa.
 */
export function tarefasDoKanban(espacoId: string): { colunas: Coluna[]; tarefas: Tarefa[] } {
  try {
    const { colunas, tarefas } = ler(espacoId).arquivo
    return { colunas, tarefas }
  } catch {
    return { colunas: kanbanVazio().colunas, tarefas: [] }
  }
}

/** As tarefas abertas de cada agente do espaço (id do cartão → da mais recente para a mais antiga), para a página Agentes. */
export function tarefasDosAgentesDo(espacoId: string): Record<string, TarefaDoAgente[]> {
  try {
    return tarefasDosAgentes(ler(espacoId).arquivo)
  } catch {
    return {} // espaço que sumiu ou arquivo ilegível: só não mostra
  }
}

/**
 * ⋯ do Kanban › Coordenador do espaço… (1.9.8b): grava a função (ou `null`) no espaço e, com uma função, cria a coluna
 * `→ <Função>` se o kanban não tem a de delegar e cabe uma. Tirar não apaga a coluna (é do usuário).
 */
export function definirCoordenador(espacoId: string, pedida: unknown): { ok: true; texto: string } | { ok: false; erro: string } {
  if (pedida !== null && typeof pedida !== 'string') return { ok: false, erro: 'diga o nome da função, ou nenhum' }
  const funcao = pedida === null ? null : funcaoDoCoordenador({ coordenador: pedida })
  if (!gravarCoordenador(espacoId, funcao)) return { ok: false, erro: 'espaço não encontrado' }
  let coluna = ''
  if (funcao !== null && !colunaDoPapel(ler(espacoId).arquivo.colunas, 'delegar')) {
    // pelo único caminho que grava o kanban (o mesmo de toda operação)
    const r = aplicarNoKanban(espacoId, null, USUARIO, undefined, (arquivo) => {
      const { arquivo: novo, criada } = colunasComCoordenador(arquivo, funcao)
      if (!criada) return { ok: false, erro: `não coube a coluna (no máximo ${LIMITES_DO_KANBAN.colunas}): use "Entregar a…"` }
      return { ok: true, arquivo: novo, texto: `Coluna "${criada.nome}" criada depois de ${colunaDoPapel(novo.colunas, 'entrada')?.nome ?? 'Demandas'}.` }
    })
    coluna = r.ok ? ` ${r.texto}` : ` A coluna não foi criada: ${r.erro}.`
  } else if (funcao === null) {
    // a coluna de delegar fica até o usuário apagar (vazia, pelo ⋯); sem coordenador ninguém aceita tarefa nela
    const sobra = colunaDoPapel(ler(espacoId).arquivo.colunas, 'delegar')
    if (sobra) coluna = ` A coluna "${sobra.nome}" fica sem uso: apague-a no ⋯ do Kanban (Apagar coluna), se não quiser mais; ao escolher um coordenador de novo, ela volta.`
  }
  avisarTodas({ tipo: 'kanban', espacoId })
  return {
    ok: true,
    texto: funcao === null ? `Este espaço ficou sem coordenador: entregue as tarefas com "Entregar a…".${coluna}` :`Coordenador do espaço: a função "${funcao}".${coluna}`
  }
}

/**
 * (1.9.12) Clique num caminho do texto da tarefa. O renderer só manda o texto; aqui se resolve (`destinoDoCaminho`:
 * dentro da pasta do espaço ou de ~/.orkester/auto/, pelo caminho real, sem .., UNC, file: nem link para fora).
 * .md existente → concede ao Leitor; o resto → só REVELA na pasta (`showItemInFolder`: nunca abre nem executa).
 */
export function abrirCaminhoDoKanban(espacoId: string, texto: unknown): ResultadoDoCaminho {
  const d = destinoDoCaminho(texto, { espaco: lerEspacoSalvo(espacoId)?.pasta, auto: join(PASTA_DADOS, 'auto'), casa: homedir() })
  if (!d.ok) return { ok: false, erro: d.erro }
  if (d.acao === 'mostrar') {
    shell.showItemInFolder(d.caminho)
    return { ok: true, acao: 'mostrar' }
  }
  const concessao = concederArquivo(d.caminho)
  return 'erro' in concessao ? { ok: false, erro: concessao.erro } : { ok: true, acao: 'leitor', de: concessao.caminho }
}

export function registrarKanban(): void {
  ipcMain.handle(CANAIS_KANBAN.abrirCaminho, (evento, espacoId: unknown, caminho: unknown): ResultadoDoCaminho => {
    try {
      exigirDono(evento, String(espacoId))
      return abrirCaminhoDoKanban(String(espacoId), caminho)
    } catch (e) {
      return { ok: false, erro: e instanceof Error ? e.message : String(e) }
    }
  })
  ipcMain.handle(CANAIS_KANBAN.ler, (_evento, espacoId: unknown): Promise<LeituraDoKanban> => lerKanban(String(espacoId)))
  ipcMain.handle(CANAIS_KANBAN.coordenador, (evento, espacoId: unknown, funcao: unknown) => {
    try {
      exigirDono(evento, String(espacoId))
      return definirCoordenador(String(espacoId), funcao)
    } catch (e) {
      return { ok: false, erro: e instanceof Error ? e.message : String(e) }
    }
  })
  ipcMain.handle(CANAIS_KANBAN.aplicar, (evento, espacoId: unknown, operacao: unknown): ResultadoDoKanban => {
    try {
      // a página só mexe no espaço da própria janela
      exigirDono(evento, String(espacoId))
      return aplicarNoKanban(String(espacoId), operacao, USUARIO, evento.sender)
    } catch (e) {
      return { ok: false, erro: e instanceof Error ? e.message : String(e) }
    }
  })
}

// ---------- o `ork kanban` (agente e chave de usuário) ----------

export { acaoDoKanban }

/**
 * Um `ork kanban …` já validado pelo registro. `por` é o agente (com id) ou o cliente MCP (sem id). `texto` é o
 * conteúdo do `--arquivo`, que o `ork` lê do lado de quem chamou (vale como descrição ou comentário).
 */
export async function rodarKanban(
  espacoId: string,
  por: Quem,
  pos: string[],
  opcoes: Record<string, string | number | true>,
  texto: string
): Promise<string> {
  const acao = acaoDoKanban(pos)
  const resto = pos.slice(1)
  if (acao === 'ver') {
    const { arquivo: kanban } = ler(espacoId)
    const agentes = await agentesComSituacao(espacoId)
    const arquivadas = arquivadasDe(lerMorto(espacoId), kanban)
    if (resto[0]) {
      const n = numeroDaTarefa(resto[0])
      return textoDaTarefa(kanban, resto[0], agentes, n === null ? undefined : arquivadas.get(n))
    }
    const texto = textoDoKanban(kanban, agentes, { coluna: opcaoTexto(opcoes.coluna), para: opcaoTexto(opcoes.para), etiqueta: opcaoTexto(opcoes.etiqueta) }, por.id)
    return arquivadas.size ? `${texto}\n\nNo arquivo morto (concluídas antigas): ${arquivadas.size}. Uma delas: ork kanban ver <n>.` : texto
  }
  const op = operacaoDoComando(acao, resto, opcoes, texto)
  const r = aplicarNoKanban(espacoId, op, por)
  if (!r.ok) throw new Error(r.erro)
  const resposta = r.avisados?.length ? `${r.texto} Na caixa de: ${r.avisados.map((n) => `"${n}"`).join(', ')}.` : r.texto
  // (1.9.12, M6) o aviso do texto (só criar e editar; não bloqueia): `avisoDoKanban.ts`
  return respostaComAvisos(resposta, op)
}
