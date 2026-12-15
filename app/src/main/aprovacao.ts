import { ipcMain, webContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { FimDoPortao, PedidoSegurado, ViaDoPedido } from '../shared/aprovacao'
import type { OrigemDaResposta } from '../shared/permissaoDoChat'
import type { LinhaDoRegistro } from '../shared/linhaDoTime'
import { CANAIS_APROVACAO } from '../shared/api'
import { acharColuna } from '../shared/kanban'
import { chaveDoNome } from '../shared/fluxos/formato'
import { PASTA_DADOS } from './dados'
import { donoDe, espacoDaJanela } from './janelas'
import { sessaoPorId, type Sessao } from './terminais'
import { caixa, descendentesDe } from './espera'
import { colunasDoKanban, tarefasDoKanban } from './kanban'
import { servicoDeFluxos } from './fluxos'
import { agenteDoFluxo } from './fluxos/alcance'
import { novaLinhaNoRegistro } from './linhaDoTime'
import { espacoPorNome, type ResultadoDoComando } from './verbosDoAgente'
import { criarPortao, type CartaoDoPortao, type DecisaoNoRegistro, type FluxoDoPortao } from './portaoDaAprovacao'

// 1.9.15 (frente E-back): o portão de "Pedir minha aprovação antes", no processo principal. A LÓGICA (espera, fila,
// prazo, corridas) está em `portaoDaAprovacao.ts`, sem Electron, com prova (aprovacao.prova.mts); aqui só a cola.
// Chamado por `executar()` (main/cano.ts) ANTES do handler do verbo, para todo pedido com crachá (o `ork` e o MCP do
// Orkester no terminal de um agente), e por `executarComoUsuario` (MCP com chave + `origem`). Regras (detalhe em
// .contexto/1915-A0.md §2 e §6):
// - pede se `verboQuePede(verbo, pos)` e o cartão OU um ancestral (por `criadoPor`) tem `espec.aprovacao === 'pede'`;
//   a raiz do pedido é o ancestral MAIS ALTO com a chave ligada (é a conversa em que ele aparece). Corda não conta;
// - espera a decisão até `esperaDaVia(via)` (ork 100 s, MCP 25 s); aprovado → `seguir`; recusado → `recusar` com a nota;
// - passou o prazo ou o `ork` caiu (`cancelado()`): devolve `depois` e, quando o usuário decidir, roda `executarDepois()`
//   UMA vez e manda o resultado (ou a recusa) à caixa de QUEM PEDIU, como aviso do Orkester;
// - um preso por raiz (o 2º já sai `depois`); reenvio igual reaproveita; 30 min sem decisão → expira com aviso;
// - quem pediu foi interrompido/fechado: os pedidos dele caem; a raiz foi: os do time dela caem (ou mudam de raiz);
// - cada decisão vai ao registro (`aprovacao-aprovada|recusada`, com `pedido` = id);
// - só a janela decide (origem `janela`), como a fila de permissões da 1.9.13 (regra 1.9.11 §7).

/** O cartão como o portão o vê. Cartão apagado (na folga do Ctrl+Z) já não conta. */
function cartaoDe(s: Sessao | undefined): CartaoDoPortao | null {
  if (!s || s.fim) return null
  return {
    id: s.id,
    espacoId: s.espacoId,
    nome: s.espec.nome,
    ...(s.espec.criadoPor ? { criadoPor: s.espec.criadoPor } : {}),
    ...(s.espec.aprovacao === 'pede' ? { aprovacao: 'pede' as const } : {})
  }
}

/** O fluxo pelo nome, como `ork fluxo` acha (id, nome exato, senão começo único). Só leitura. */
function fluxoPeloNome(espacoId: string, nome: string): FluxoDoPortao | null {
  const procurado = nome.trim()
  if (!procurado) return null
  try {
    const lista = servicoDeFluxos.listar(espacoId).fluxos
    const k = chaveDoNome(procurado)
    const exatos = lista.filter((f) => chaveDoNome(f.nome) === k || f.id === procurado)
    const candidatos = exatos.length ? exatos : lista.filter((f) => chaveDoNome(f.nome).startsWith(k))
    if (candidatos.length !== 1) return null
    const f = servicoDeFluxos.ler(espacoId, candidatos[0].id)
    if (!f) return null
    return { id: f.id, nome: f.nome, versao: f.editadoPor?.em ?? f.criadoEm, deAgente: !!agenteDoFluxo(f) }
  } catch {
    return null
  }
}

/** A linha de decisão no registro de `~/.orkester/registro/<dia>.jsonl`, no formato de `registrar` (espera.ts). */
function gravarDecisao(d: DecisaoNoRegistro): void {
  try {
    const pasta = join(PASTA_DADOS, 'registro')
    mkdirSync(pasta, { recursive: true })
    const quando = new Date()
    const dia = `${quando.getFullYear()}-${String(quando.getMonth() + 1).padStart(2, '0')}-${String(quando.getDate()).padStart(2, '0')}`
    const linha: LinhaDoRegistro = {
      quando: quando.toISOString(),
      espaco: d.espacoId,
      de: d.deNome,
      para: null,
      comando: d.comando,
      texto: d.texto.slice(0, 4000),
      deId: d.deId,
      paraId: null,
      pedido: d.pedido,
      ...(d.tarefa !== undefined ? { tarefa: d.tarefa } : {})
    }
    appendFileSync(join(pasta, `${dia}.jsonl`), `${JSON.stringify(linha)}\n`, 'utf8')
    novaLinhaNoRegistro(linha)
  } catch {
    // registro é extra: não atrapalha a decisão
  }
}

const ouvintes = new Set<(espacoId: string) => void>()

function mudou(espacoId: string): void {
  for (const o of ouvintes) {
    try {
      o(espacoId)
    } catch {
      // um ouvinte com defeito não derruba os outros
    }
  }
  const dono = donoDe(espacoId)
  const janela = dono !== undefined ? webContents.fromId(dono) : undefined
  if (janela && !janela.isDestroyed()) janela.send(CANAIS_APROVACAO.mudou, espacoId)
}

const motor = criarPortao({
  relogio: {
    agora: () => Date.now(),
    depois: (ms, fn) => {
      const t = setTimeout(fn, ms)
      return () => clearTimeout(t)
    }
  },
  novoId: () => randomUUID(),
  cartao: (id) => cartaoDe(sessaoPorId(id)),
  espacoDaAcao: (eu, opcoes) => {
    if (typeof opcoes.espaco !== 'string') return eu.espacoId
    try {
      return espacoPorNome(opcoes.espaco).id
    } catch {
      return eu.espacoId
    }
  },
  fluxo: fluxoPeloNome,
  fluxoExiste: (espacoId, id) => {
    try {
      return !!servicoDeFluxos.ler(espacoId, id)
    } catch {
      return false
    }
  },
  descendentes: (id) => descendentesDe(id).length,
  tarefa: (espacoId, numero) => {
    const t = tarefasDoKanban(espacoId).tarefas.find((x) => x.numero === numero)
    return t ? { titulo: t.titulo } : null
  },
  colunaExiste: (espacoId, coluna) => !!acharColuna(colunasDoKanban(espacoId), coluna),
  avisar: (paraId, texto) => {
    caixa.enfileirar({ tipo: 'aviso', de: null, deNome: 'Orkester', para: paraId, texto })
    void caixa.rodada()
  },
  registrar: gravarDecisao,
  mudou
})

export interface ChamadaDoPortao {
  /** O nome do verbo já validado (`chamada.verbo.nome`). */
  verbo: string
  posicionais: string[]
  opcoes: Record<string, string | number | true>
  /** O `--arquivo`/pedido já lido pelo `ork`. */
  texto: string
  /** A1 (D1.2): `ork` espera `ESPERA_NO_ORK_MS`; `mcp` (chave + `origem`) espera `ESPERA_NO_MCP_MS`, abaixo dos 30 s do MCP. */
  via: ViaDoPedido
  /** Pela chave do usuário (MCP com `origem`): só assim `kanban auto rodar` pede (o agente é recusado pelo handler). */
  comoUsuario?: boolean
}

export async function portaoDaAprovacao(
  eu: Sessao,
  chamada: ChamadaDoPortao,
  cancelado: () => boolean,
  executarDepois: () => Promise<ResultadoDoComando>,
  aoAprovarATempo?: (pedido: string, comando: string) => void
): Promise<FimDoPortao> {
  const cartao = cartaoDe(eu)
  if (!cartao) return { tipo: 'seguir' }
  return motor.portao(cartao, chamada, cancelado, executarDepois, aoAprovarATempo)
}

/** Os pedidos presos que aparecem na conversa `raiz`; sem `raiz`, todos do espaço (A1, D1.7: o aviso da janela). */
export function pendentesDe(espacoId: string, raiz?: string): PedidoSegurado[] {
  return motor.pendentes(espacoId, raiz)
}

/** A decisão do usuário. Origem diferente de `janela` = recusa sem tocar em nada. */
export async function decidirAprovacao(origem: OrigemDaResposta, decisao: unknown): Promise<{ ok: true } | { ok: false; motivo: string }> {
  return motor.decidirDe(origem, decisao)
}

/**
 * Derruba os pedidos de `id` (interrompido, fechado) e os do time cuja raiz é `id` (com aviso a quem pediu; fechou e
 * quem pediu tem outra raiz com a chave = muda de raiz). Devolve quantos caíram. Quem chama: o "Parar" do chat (o
 * `time:parar` passa por ele) e o fim da sessão (main/terminais.ts).
 */
export function cancelarPedidosDe(id: string, motivo: 'interrompeu' | 'fechou'): number {
  return motor.cancelarDe(id, motivo)
}

/** O espaço foi apagado: esquece as versões de fluxo aprovadas nele (main/index.ts, junto do `encerrarDoEspaco`). */
export function esquecerAprovacoesDoEspaco(espacoId: string): void {
  motor.esquecerEspaco(espacoId)
}

/** Um pedido entrou ou saiu num espaço (vira `aprovacao:mudou` para a janela dona). */
export function aoMudarAprovacao(ouvinte: (espacoId: string) => void): () => void {
  ouvintes.add(ouvinte)
  return () => ouvintes.delete(ouvinte)
}

/** Liga os canais `aprovacao:*`: só a janela dona do espaço lê e decide os pedidos DELE. Chamado uma vez na subida do app. */
export function registrarAprovacao(): void {
  ipcMain.handle(CANAIS_APROVACAO.pendentes, (evento, raiz: unknown): PedidoSegurado[] => {
    const espacoId = espacoDaJanela(evento.sender.id)
    if (!espacoId) return []
    return motor.pendentes(espacoId, typeof raiz === 'string' && raiz ? raiz : undefined)
  })
  ipcMain.handle(CANAIS_APROVACAO.decidir, (evento, bruta: unknown) => {
    const espacoId = espacoDaJanela(evento.sender.id)
    const id = typeof bruta === 'object' && bruta !== null ? (bruta as { id?: unknown }).id : undefined
    // a janela só decide o que aparece nela (o pedido do espaço que ela é dona)
    if (!espacoId || typeof id !== 'string' || !motor.pendentes(espacoId).some((p) => p.id === id)) {
      return { ok: false, motivo: 'não há pedido esperando nesta janela' }
    }
    return motor.decidirDe('janela', bruta)
  })
}
