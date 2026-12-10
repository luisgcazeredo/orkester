import { app, ipcMain, webContents, type IpcMainInvokeEvent } from 'electron'
import { modeloEfetivo } from '../shared/modelos'
import {
  CANAIS_PANORAMA,
  CANAIS_TIME,
  type AcaoNaRotina,
  type AgenteDoPanorama,
  type MembroDoTime,
  type Panorama,
  type ResultadoDoParar,
  type RotinaDoPanorama,
  type TimeDaConversa
} from '../shared/api'
import { motorDoCartao } from '../shared/chat'
import { lerPadraoDoMotor } from './modelos'
import { PASTA_DADOS, idsDosEspacos, rotinasSalvas } from './dados'
import { caixa, descendentesDe, situacao, situacaoNaTela } from './espera'
import { tarefasDosAgentesDo } from './kanban'
import { donoDe } from './janelas'
import { agirNaRotina, rotinasDoRelogio } from './rotinas'
import { acordarSessao, escreverNoProcesso, sessaoPorId, telaDe, todasAsSessoes, type Sessao } from './terminais'
import { chatDe } from './chatDoCartao'
import { marcaDeDormente } from './conversaDormente'
import { join } from 'node:path'
import { acaoDaMudanca, aoAnotarAcao, anotarAcao, gravarAcoesJa, ultimaAcaoDe, usarArquivoDeAcoes } from './ultimaAcao'
import { criarLimitador, criarRastroDeSituacao, guardarAviso, publicarVoceParaAgente } from './avisoDoTime'
import { aoMudarLinha, lerLinhaDoTime } from './linhaDoTime'
import { cancelarPedidosDe } from './aprovacao'

// Visão de todos os espaços para as páginas Agentes e Rotinas. SÓ LEITURA, exceto as ações de rotina. Os agentes vêm
// das sessões que o processo principal já tem (de qualquer janela); as rotinas, do relógio (espaços com janela) ou
// do disco (espaços sem janela, onde nada corre). Nada daqui digita em agente nem mexe no quadro.
//
// 1.9.14 (D1): o painel do time (`time:*`) mora aqui também. É o único trecho que age sobre agentes: parar (Esc / interromper)
// e escrever direto, e só para a raiz e quem descende dela, pedido pela janela dona do espaço.

const ACOES: readonly AcaoNaRotina[] = ['pausar', 'ligar', 'testar']

/** Quanto tempo o painel espera a caixa antes de dizer "na fila" (o recado entra quando o agente ficar livre). */
const ESPERA_DA_CAIXA_MS = 2500
/** Teto do que o usuário escreve a um agente do time de uma vez (o mesmo espírito do `chat.enviar`). */
const MAX_LETRAS_ESCRITAS = 16_000
/** De quanto em quanto tempo o principal confere se algum time mudou (o aviso em si sai no máximo 1 a cada 0,5 s). */
const CONFERE_A_CADA_MS = 1500

const rastro = criarRastroDeSituacao()

/** Olha a situação de agora de um cartão: marca o "desde" e, para quem roda em terminal, anota a mudança como última ação. */
function observar(s: Sessao, estado: string): { desde: string } {
  const antes = rastro.ultimo(s.id)
  const visto = rastro.ver(s.id, estado)
  if (visto.mudou && motorDoCartao(s.espec) !== 'chat') {
    const acao = acaoDaMudanca(antes, estado, ultimaAcaoDe(s.id))
    if (acao) anotarAcao(s.id, acao)
  }
  return visto
}

type TarefasPorEspaco = Map<string, ReturnType<typeof tarefasDosAgentesDo>>

async function retratoDe(s: Sessao, tarefas: TarefasPorEspaco): Promise<AgenteDoPanorama> {
  const estado = situacaoNaTela(s, await telaDe(s, 80))
  return {
    id: s.id,
    espacoId: s.espacoId,
    nome: s.espec.nome,
    funcao: s.espec.funcao,
    agente: s.espec.agente,
    // o que o processo roda (campos do cartão por cima do comando), não só os campos; vazio = padrão do motor
    ...modeloEfetivo(s.espec.agente, s.espec.comando, s.espec.modelo, s.espec.esforco),
    padraoDoMotor: lerPadraoDoMotor(s.espec.agente),
    situacao: estado,
    fila: caixa.resumo(s.id).fila,
    tarefas: tarefas.get(s.espacoId)?.[s.id] ?? [],
    // 1.9.14 (D1): o painel do time
    ...(s.espec.criadoPor ? { criadoPor: s.espec.criadoPor } : {}),
    ...(s.espec.fora ? { fora: true } : {}),
    ...marcaDeDormente(s),
    motor: motorDoCartao(s.espec),
    ultimaAcao: ultimaAcaoDe(s.id),
    desde: observar(s, estado).desde
  }
}

// o kanban de cada espaço uma vez só (1.9.5, S5: "#N título" no card da página Agentes)
const tarefasDe = (sessoes: Sessao[]): TarefasPorEspaco => new Map([...new Set(sessoes.map((s) => s.espacoId))].map((id) => [id, tarefasDosAgentesDo(id)]))

async function agentes(): Promise<AgenteDoPanorama[]> {
  const vivas = todasAsSessoes().filter((s) => !s.fim)
  const tarefas = tarefasDe(vivas)
  return Promise.all(vivas.map((s) => retratoDe(s, tarefas)))
}

function rotinas(): RotinaDoPanorama[] {
  return idsDosEspacos().flatMap((espacoId) => {
    const viva = rotinasDoRelogio(espacoId)
    const semJanela = donoDe(espacoId) === undefined
    const lista = viva ?? (semJanela ? rotinasSalvas(espacoId).rotinas : [])
    // cartão sem sessão (andar ainda não montado, por exemplo): o nome vem do disco, com janela ou sem
    return lista.map((r) => ({
      ...r,
      espacoId,
      nomeDoCartao: sessaoPorId(r.terminal)?.espec.nome ?? rotinasSalvas(espacoId).nomes[r.terminal] ?? null
    }))
  })
}

// ---------- o painel do time (1.9.14, D1) ----------

/** A raiz e quem descende dela, vivos, na ordem do principal (raiz primeiro). Sem a raiz viva = null. */
function membrosDoTime(raiz: string): Sessao[] | null {
  const r = sessaoPorId(raiz)
  if (!r || r.fim) return null
  return [r, ...descendentesDe(raiz).filter((s) => !s.fim)]
}

/** Quantos degraus até a raiz, seguindo `criadoPor` (teto contra ciclo ruim de propriedade). */
function nivelDe(s: Sessao, raiz: string): number {
  let nivel = 0
  let atual: Sessao | undefined = s
  while (atual && atual.id !== raiz && nivel < 32) {
    atual = atual.espec.criadoPor ? sessaoPorId(atual.espec.criadoPor) : undefined
    nivel++
  }
  return nivel
}

async function lerTime(raiz: string): Promise<TimeDaConversa | null> {
  const sessoes = membrosDoTime(raiz)
  if (!sessoes) return null
  const tarefas = tarefasDe(sessoes)
  const membros = await Promise.all(
    sessoes.map(async (s): Promise<MembroDoTime> => {
      const base = await retratoDe(s, tarefas)
      return { ...base, motor: motorDoCartao(s.espec), ultimaAcao: base.ultimaAcao ?? null, desde: base.desde ?? null, nivel: nivelDe(s, raiz) }
    })
  )
  return { raiz, membros }
}

/** Para um agente se ele está trabalhando: chat = `interromper`; terminal = Esc (o mesmo do `ork teclas esc`). Parado numa pergunta, não: quem responde é o usuário. */
async function pararUm(s: Sessao): Promise<boolean> {
  if ((await situacao(s)) !== 'trabalhando') return false
  if (motorDoCartao(s.espec) === 'chat') {
    const ponte = chatDe(s.id)
    const parou = !!ponte?.vivo() && (await ponte.interromper())
    if (parou) cancelarPedidosDe(s.id, 'interrompeu')
    return parou
  }
  escreverNoProcesso(s, '\x1b')
  cancelarPedidosDe(s.id, 'interrompeu')
  return true
}

async function pararTime(raiz: string, comRaiz: boolean): Promise<ResultadoDoParar> {
  const sessoes = membrosDoTime(raiz)
  if (!sessoes) return { parados: [], livres: [] }
  const alvos = comRaiz ? sessoes : sessoes.filter((s) => s.id !== raiz)
  const resultado = await Promise.all(alvos.map(async (s) => ({ id: s.id, parou: await pararUm(s).catch(() => false) })))
  for (const r of resultado) if (r.parou) anotarAcao(r.id, 'Foi parado pelo usuário')
  return { parados: resultado.filter((r) => r.parou).map((r) => r.id), livres: resultado.filter((r) => !r.parou).map((r) => r.id) }
}

/**
 * O usuário escreve direto a um agente do time. Chat: como `chat.enviar` (sem selo de quem mandou). Terminal: pela caixa,
 * como pedido do usuário (de: null, o texto vai como veio), que espera o agente ficar livre. Depois, a linha "Você → agente"
 * na conversa da raiz e o aviso guardado para o próximo recado do Maestro (sem dar rodada a ele).
 */
async function escreverNoTime(raiz: string, id: string, escrito: string): Promise<boolean> {
  const alvo = membrosDoTime(raiz)?.find((s) => s.id === id && s.id !== raiz)
  if (!alvo || !escrito.trim() || escrito.length > MAX_LETRAS_ESCRITAS) return false
  let entrou: boolean
  if (motorDoCartao(alvo.espec) === 'chat') {
    const ponte = chatDe(alvo.id)
    // 1.9.14 (M3): conversa guardada (dormente) acorda antes; teto cheio = não entrou
    if (!ponte?.vivo()) await acordarSessao(alvo.id)
    const viva = chatDe(alvo.id)
    entrou = !!viva?.vivo() && (await viva.enviar(escrito)) !== 'ficou'
  } else {
    const r = caixa.enfileirar({ tipo: 'pedido', de: null, deNome: 'Você', para: alvo.id, texto: escrito, espacoId: alvo.espacoId })
    // a caixa só digita com o agente livre: não deixa o painel pendurado; o recado segue na fila
    const fim = await Promise.race([r.fim, new Promise<'fila'>((fecha) => setTimeout(() => fecha('fila'), ESPERA_DA_CAIXA_MS))])
    entrou = fim === 'fila' || fim === 'entregue' || fim === 'incerto'
  }
  if (!entrou) return false
  anotarAcao(alvo.id, 'Recebeu uma mensagem do usuário')
  publicarVoceParaAgente(raiz, alvo.espec.nome, escrito)
  guardarAviso(raiz, alvo.espec.nome, escrito)
  return true
}

/** Só a janela dona do espaço da raiz mexe no time dela (como o chat). */
const daJanelaDona = (evento: IpcMainInvokeEvent, raiz: unknown): string | null => {
  const s = typeof raiz === 'string' ? sessaoPorId(raiz) : undefined
  return s && donoDe(s.espacoId) === evento.sender.id ? s.id : null
}

/** Avisa a janela dona do espaço que algo mudou nos times dele (já limitado a 1 a cada 0,5 s). */
const avisarMudou = criarLimitador((espacoId) => {
  const dono = donoDe(espacoId)
  const janela = dono !== undefined ? webContents.fromId(dono) : undefined
  if (janela && !janela.isDestroyed()) janela.send(CANAIS_TIME.mudou, espacoId)
})

let assinaturas = new Map<string, string>()

/** Confere as mudanças que ninguém anuncia (situação, tarefa, quem entrou ou saiu): compara a assinatura de cada espaço com a anterior. */
async function conferirTimes(): Promise<void> {
  const vivas = todasAsSessoes().filter((s) => !s.fim)
  // só quem está num time (tem criador, ou é criador de alguém) paga a leitura da tela
  const criadores = new Set(vivas.map((s) => s.espec.criadoPor).filter((c): c is string => !!c))
  const doTime = vivas.filter((s) => s.espec.criadoPor || criadores.has(s.id))
  const tarefas = tarefasDe(doTime)
  const porEspaco = new Map<string, string[]>()
  for (const s of doTime) {
    const estado = situacaoNaTela(s, await telaDe(s, 20))
    observar(s, estado)
    const t = (tarefas.get(s.espacoId)?.[s.id] ?? []).map((x) => x.numero).join('.')
    porEspaco.set(s.espacoId, [...(porEspaco.get(s.espacoId) ?? []), `${s.id}:${estado}:${t}:${motorDoCartao(s.espec)}:${!s.processo && s.dormente ? 'd' : ''}`])
  }
  const novas = new Map([...porEspaco].map(([espacoId, partes]) => [espacoId, partes.sort().join('|')]))
  for (const [espacoId, assinatura] of novas) if (assinaturas.get(espacoId) !== assinatura) avisarMudou(espacoId)
  for (const espacoId of assinaturas.keys()) if (!novas.has(espacoId)) avisarMudou(espacoId) // o último do time saiu
  assinaturas = novas
}

export function registrarPanorama(): void {
  ipcMain.handle(CANAIS_PANORAMA.ler, async (_evento, opcoes: unknown): Promise<Panorama> => ({
      // a página Rotinas não usa os agentes: pede sem eles e não paga a leitura da tela de cada sessão
      agentes: (opcoes as { agentes?: unknown } | undefined)?.agentes === false ? [] : await agentes(),
      rotinas: rotinas()
    }))
  ipcMain.handle(CANAIS_PANORAMA.rotina, (_evento, espacoId: unknown, id: unknown, acao: unknown) => {
    if (typeof espacoId !== 'string' || typeof id !== 'string' || !ACOES.includes(acao as AcaoNaRotina)) return 'erro'
    return agirNaRotina(espacoId, id, acao as AcaoNaRotina)
  })

  // 1.9.14 (D1): o painel do time
  ipcMain.handle(CANAIS_TIME.ler, async (evento, raiz: unknown): Promise<TimeDaConversa | null> => {
    const id = daJanelaDona(evento, raiz)
    return id ? lerTime(id) : null
  })
  ipcMain.handle(CANAIS_TIME.parar, async (evento, raiz: unknown, comRaiz: unknown): Promise<ResultadoDoParar> => {
    const id = daJanelaDona(evento, raiz)
    return id ? pararTime(id, comRaiz !== false) : { parados: [], livres: [] }
  })
  ipcMain.handle(CANAIS_TIME.escrever, async (evento, raiz: unknown, id: unknown, texto: unknown): Promise<boolean> => {
    const dono = daJanelaDona(evento, raiz)
    if (!dono || typeof id !== 'string' || typeof texto !== 'string') return false
    return escreverNoTime(dono, id, texto)
  })
  ipcMain.handle(CANAIS_TIME.linha, async (evento, raiz: unknown, desde: unknown) => {
    const id = daJanelaDona(evento, raiz)
    return id ? lerLinhaDoTime(id, typeof desde === 'string' ? desde : undefined) : null
  })
  // #383: a última ação sobrevive a fechar o app (arquivo pequeno em ~/.orkester; sem Electron na prova)
  usarArquivoDeAcoes(join(PASTA_DADOS, 'ultimas-acoes.json'))
  app.on('before-quit', gravarAcoesJa)
  // a última ação de alguém mudou: avisa a janela do espaço dele
  aoAnotarAcao((id) => {
    const s = sessaoPorId(id)
    if (s) avisarMudou(s.espacoId)
  })
  aoMudarLinha((espacoId) => {
    const dono = donoDe(espacoId)
    const janela = dono !== undefined ? webContents.fromId(dono) : undefined
    if (janela && !janela.isDestroyed()) janela.send(CANAIS_TIME.linhaMudou, espacoId)
  })
  setInterval(() => void conferirTimes().catch(() => {}), CONFERE_A_CADA_MS).unref()
}
