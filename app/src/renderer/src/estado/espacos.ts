import { type Funcao, type Partitura, type Tema } from '../../../shared/modelo'
import { planosComTerminais } from '../../../shared/planos'
import type { Destaque } from '../../../shared/temas'
import { type AvisoJanelas, type ResultadoDoPrimeiroPedido } from '../../../shared/api'
import { pedidoParaDigitarAgora } from '../../../shared/pedidoPendente'
import { nomesDosOutrosPlanos } from '../../../shared/quadro/agente'
import { aplicarPartitura, MAX_PARTITURAS, partituraDe } from '../../../shared/quadro/partituras'
import { contarAntesDeTrocar, manterPastaDoEspaco, recusaDaTroca, trocarPastaNoEspaco, type AntesDeTrocarPasta } from '../../../shared/trocarPasta'
import { podeSairAgora } from '../casca/paginas'
import { avisar } from '../ui/Perguntas'
import { irParaAndar } from './andares'
import { atenderAgente } from './caixa'
import { agora, novoId } from './nos'
import { aplicarRecusas, linhaDasRecusas } from '../../../shared/cartoesRecusados'
import { cancelarSalvamentoPendente, cortarHistorico, definir, estado, mostrarAvisoNoQuadro, mudarEspaco, mudarPlano, NADA, planoAtual, registrarHistorico, salvando, salvarAgora, type StatusDoAviso, zerarHistorico } from './nucleo'
import { anotarDisparo, aplicarPausa } from './rotinas'
import { anotarSessoes } from './terminais'
import { carregarEAnunciar } from '../../../shared/janelaPronta'

// ---------- início e espaços ----------

export async function iniciar(): Promise<void> {
  window.ork.janelas.aoAvisar(receberAviso)
  window.ork.terminal.aoDescobrirSessao((id, sessao) => anotarSessoes({ [id]: sessao }))
  // M-ORK-06 (1.9.9): o atendente é instalado já, mas a janela só se anuncia "pronta" ao main DEPOIS de carregar o
  // espaço (`carregarEAnunciar` abaixo). Assim um `ork abrir --espaco X` com X sem janela espera dentro do `abrirJanelaPronta`
  // (prazo limpo: "não ficou pronta em N s; nada foi feito") e nenhum pedido fica segurado aqui para rodar depois
  // do prazo de quem pediu (revisão V1, item 2).
  window.ork.agentes.aoPedir((pedido) => atenderAgente(pedido))
  window.ork.rotinas.aoAcontecer(anotarDisparo)
  window.ork.panorama.aoPausar(aplicarPausa)
  await carregarEAnunciar(async () => {
    const [preferencias, janela, espacos, inicio] = await Promise.all([
      window.ork.dados.carregarPreferencias(),
      window.ork.dados.carregarEstado(),
      window.ork.dados.listarEspacos(),
      window.ork.janelas.inicio()
    ])
    definir({
      preferencias,
      espacos,
      lateralAberta: janela.lateralAberta,
      emOutrasJanelas: inicio.abertosEmOutras,
      explorador: { aberto: janela.explorador?.aberto ?? false, raizes: janela.explorador?.raizes ?? [], expandidas: [] }
    })
    // o espaço pedido para esta janela; senão o último usado, se estiver livre; senão o primeiro livre
    const livre = (id: string | null): boolean => !!id && espacos.some((e) => e.id === id) && !inicio.abertosEmOutras.includes(id)
    const ativo = [inicio.espacoId, janela.espacoAtivo, ...espacos.map((e) => e.id)].find(livre)
    if (ativo) await abrirEspaco(ativo)
  }, () => window.ork.agentes.pronta())
  definir({ carregado: true })
}

/** O que as outras janelas (pelo processo principal) avisam. */
function receberAviso(aviso: AvisoJanelas): void {
  switch (aviso.tipo) {
    case 'lista':
      void window.ork.dados.listarEspacos().then((espacos) => definir({ espacos }))
      return
    case 'resumo':
      definir({ espacos: estado.espacos.map((r) => (r.id === aviso.resumo.id ? aviso.resumo : r)) })
      return
    case 'abertos':
      definir({ emOutrasJanelas: aviso.ids })
      return
    case 'renomear':
      // ECB #5 (1.9.10): o aviso que chega com o espaço ainda sendo aberto aqui espera ele aparecer (o principal também gravou no disco)
      if (estado.espaco?.id !== aviso.espacoId) {
        if (abrindoId === aviso.espacoId) renomeacoesDoQueAbre.push(aviso)
        return
      }
      if (aviso.nome) void renomearEspaco(aviso.espacoId, aviso.nome)
      if (aviso.pasta) void trocarPastaDoEspaco(aviso.espacoId, aviso.pasta)
      return
    case 'cartoes-recusados':
      // C1: o main não gravou esses cartões com a pasta ampla recusada; a tela fica igual ao disco (sem desfazer)
      if (estado.espaco?.id !== aviso.espacoId || !aviso.recusas.length) return
      mudarEspaco((e) => aplicarRecusas(e, aviso.recusas), false)
      definir({ selecao: { ...estado.selecao, nos: estado.selecao.nos.filter((id) => !aviso.recusas.some((r) => r.noId === id && r.tipo === 'pasta' && !r.volta)) } })
      mostrarAvisoNoQuadro(linhaDasRecusas(aviso.recusas))
      return
    case 'preferencias':
      void window.ork.dados.carregarPreferencias().then((preferencias) => definir({ preferencias }))
  }
}

/** Abre uma janela nova (com o espaço pedido, ou com o primeiro livre). */
export function abrirNovaJanela(espacoId: string | null = null): void {
  void window.ork.janelas.nova(espacoId)
}

let pedidoDeAbertura = 0
/** O espaço que esta janela está abrindo agora, e os avisos de `renomear` que chegaram nesse meio tempo. */
let abrindoId: string | null = null
let renomeacoesDoQueAbre: Extract<AvisoJanelas, { tipo: 'renomear' }>[] = []

export async function abrirEspaco(id: string, andarId?: string | null): Promise<void> {
  if (estado.espaco?.id === id) {
    if (andarId !== undefined) irParaAndar(andarId)
    return
  }
  // rascunho não salvo na página (editor de Fluxos): a mesma guarda da troca de página pergunta antes, e refaz esta
  // abertura se a pessoa deixar. Aberto em outra janela não pergunta: ela só vem para a frente e esta fica como está.
  if (!estado.emOutrasJanelas.includes(id) && !podeSairAgora(() => void abrirEspaco(id, andarId))) return
  // cliques rápidos em vários espaços: vale só o último
  const pedido = ++pedidoDeAbertura
  // não salvou: fica onde está (o aviso de erro aparece) para a mudança não se perder
  if (!(await salvarAgora())) return
  // aberto em outra janela: ela vem para a frente e esta fica como está
  if (pedido !== pedidoDeAbertura) return
  abrindoId = id
  renomeacoesDoQueAbre = []
  if (!(await window.ork.janelas.reservar(id))) {
    if (pedido === pedidoDeAbertura) abrindoId = null
    return
  }
  const carregado = await window.ork.dados.carregarEspaco(id)
  if (!carregado || pedido !== pedidoDeAbertura) {
    if (pedido === pedidoDeAbertura) abrindoId = null
    // desistiu (outro clique veio depois, ou não carregou): devolve a reserva, se não for o que está à mostra
    if (estado.espaco?.id !== id) void window.ork.janelas.soltar(id)
    return
  }
  // o espaço de antes só é devolvido agora, depois de salvo e com o novo já carregado
  const anterior = estado.espaco?.id
  zerarHistorico()
  definir({
    espaco: carregado.espaco,
    notas: carregado.notas,
    selecao: NADA,
    editando: null,
    ferramenta: 'selecionar',
    vistaAndares: false
  })
  if (anterior && anterior !== id) void window.ork.janelas.soltar(anterior)
  // ECB #5: o que chegou enquanto abria vale agora (a pasta nova, o nome novo)
  const guardados = renomeacoesDoQueAbre.filter((a) => a.espacoId === id)
  abrindoId = null
  renomeacoesDoQueAbre = []
  for (const a of guardados) receberAviso(a)
  if (andarId !== undefined) irParaAndar(andarId)
  salvarJanela()
}

export async function criarEspaco(nome: string, pasta: string): Promise<void> {
  const resumo = await window.ork.dados.criarEspaco(nome, pasta)
  definir({ espacos: [...estado.espacos, resumo] })
  await abrirEspaco(resumo.id)
}

export async function renomearEspaco(id: string, nome: string): Promise<void> {
  const limpo = nome.trim()
  if (!limpo) return
  if (estado.espaco?.id === id) {
    mudarEspaco((e) => ({ ...e, nome: limpo }), false)
    definir({ espacos: estado.espacos.map((r) => (r.id === id ? { ...r, nome: limpo } : r)) })
    return
  }
  // aberto em outra janela ou fechado: o processo principal cuida (e avisa todas as janelas)
  await window.ork.dados.renomearEspaco(id, limpo)
}

// ---------- pasta do espaço (1.9.9) ----------

/** O que conta antes de `Trocar a pasta…`: o espaço aberto aqui, pela janela (o disco pode estar atrasado); os outros, pelo disco. */
export async function antesDeTrocarPasta(id: string): Promise<AntesDeTrocarPasta> {
  return estado.espaco?.id === id ? contarAntesDeTrocar(estado.espaco) : window.ork.dados.antesDeTrocarPasta(id)
}

/**
 * Troca a pasta pelo caminho do Renomear: aberto aqui, a janela muda e grava (o salvamento automático não desfaz);
 * aberto em outra janela ou fechado, o principal cuida (e avisa todas). Quem pergunta antes é o menu.
 */
export async function trocarPastaDoEspaco(id: string, nova: string): Promise<void> {
  if (estado.espaco?.id === id) {
    // a janela dona pode ter andares que o disco (e a janela que pediu) ainda não viram: recusa dizendo o motivo
    const recusa = recusaDaTroca(contarAntesDeTrocar(estado.espaco))
    if (recusa) return avisar('Trocar a pasta', recusa)
    mudarEspaco((e) => trocarPastaNoEspaco(e, nova), false)
    // ECB #6: o Ctrl+Z não atravessa a troca (senão solta os terminais presos na pasta antiga)
    cortarHistorico()
    definir({ espacos: estado.espacos.map((r) => (r.id === id ? { ...r, pasta: nova } : r)) })
    await salvarAgora()
    return
  }
  await window.ork.dados.renomearEspaco(id, '', nova)
}

/** 1ª abertura, `Usar <pasta>`: fica a pasta de agora e a pergunta não volta. */
export async function manterPastaDoEspacoAberto(): Promise<void> {
  if (!estado.espaco?.escolherPasta) return
  mudarEspaco(manterPastaDoEspaco, false)
  await salvarAgora()
}

/** Apaga o espaço do app. Se era o aberto, abre outro (ou fica vazio). */
export async function apagarEspaco(id: string): Promise<void> {
  if (estado.espaco?.id === id) {
    cancelarSalvamentoPendente()
    await salvando
  }
  await window.ork.dados.apagarEspaco(id)
  // um salvamento que já estava na fila quando o espaço sumiu falha ("aberto em outra janela"): o erro era do espaço apagado
  // e, sem esta limpeza, ficava preso em `erroAoSalvar` e `abrirEspaco` recusava abrir qualquer espaço depois (sem espaço aberto, `salvarAgora` só olha esse erro)
  if (estado.espaco?.id === id) await salvando
  const espacos = estado.espacos.filter((e) => e.id !== id)
  if (estado.espaco?.id === id) {
    definir({ espaco: null, notas: {}, espacos, selecao: NADA, editando: null, erroAoSalvar: null })
    zerarHistorico()
    // o próximo livre (os abertos em outras janelas são delas)
    const livre = espacos.find((e) => !estado.emOutrasJanelas.includes(e.id))
    if (livre) await abrirEspaco(livre.id)
    else salvarJanela()
  } else definir({ espacos })
}

let salvandoJanela: Promise<void> = Promise.resolve()

function salvarJanela(): Promise<void> {
  const { aberto, raizes } = estado.explorador
  salvandoJanela = window.ork.dados
    .salvarEstado({
      versao: 1,
      espacoAtivo: estado.espaco?.id ?? null,
      lateralAberta: estado.lateralAberta,
      explorador: { aberto, raizes }
    })
    .catch(() => undefined)
  return salvandoJanela
}

/**
 * O processo principal só lista e lê pasta que está salva (no quadro ou no estado da janela): quem vai ler
 * espera por isto antes de pedir. Sem isso, a pasta recém-aberta é recusada na primeira leitura.
 */
export async function prepararLeitura(): Promise<void> {
  await Promise.all([salvarAgora(), salvandoJanela])
}

export function alternarExplorador(): void {
  definir({ explorador: { ...estado.explorador, aberto: !estado.explorador.aberto } })
  void salvarJanela()
}

/** Põe uma pasta no explorador. Devolve quando o estado já está salvo, para a leitura não ser recusada. */
export async function adicionarRaizExplorador(pasta: string): Promise<void> {
  const { raizes } = estado.explorador
  if (!raizes.includes(pasta)) {
    definir({ explorador: { ...estado.explorador, aberto: true, raizes: [...raizes, pasta] } })
  }
  await salvarJanela()
}

export function removerRaizExplorador(pasta: string): void {
  const explorador = estado.explorador
  definir({
    explorador: {
      ...explorador,
      raizes: explorador.raizes.filter((r) => r !== pasta),
      expandidas: explorador.expandidas.filter((p) => p !== pasta)
    }
  })
  void salvarJanela()
}

export function alternarPastaExplorador(caminho: string): void {
  const { expandidas } = estado.explorador
  definir({
    explorador: {
      ...estado.explorador,
      expandidas: expandidas.includes(caminho) ? expandidas.filter((p) => p !== caminho) : [...expandidas, caminho]
    }
  })
}

export function alternarLateral(): void {
  definir({ lateralAberta: !estado.lateralAberta })
  salvarJanela()
}

// Cada uma destas manda **só o campo que mexeu**: o principal junta com o disco. Mandar o objeto
// inteiro fazia a janela com a cópia velha apagar o que a outra tinha acabado de gravar.
export function definirTema(tema: Tema): void {
  definir({ preferencias: { ...estado.preferencias, tema } })
  void window.ork.dados.salvarPreferencias({ tema })
}

/** A cor de destaque (1.9.4): vale na janela na hora e fica nas preferências (todas as janelas). */
export function definirDestaque(destaque: Destaque): void {
  definir({ preferencias: { ...estado.preferencias, destaque } })
  void window.ork.dados.salvarPreferencias({ destaque })
}

/** Presets de agente (o botão de terminal): ficam nas preferências, valem para todas as janelas. */
export function alternarLinhasDoCodigo(): void {
  const linhasDoCodigo = estado.preferencias.linhasDoCodigo === false
  definir({ preferencias: { ...estado.preferencias, linhasDoCodigo } })
  void window.ork.dados.salvarPreferencias({ linhasDoCodigo })
}

/** As funções (papéis) ficam nas preferências, como os presets: valem em todos os espaços. */
export function definirFuncoes(funcoes: Funcao[]): void {
  definir({ preferencias: { ...estado.preferencias, funcoes } })
  void window.ork.dados.salvarPreferencias({ funcoes })
}

/** As partituras (times salvos) moram nas preferências, como as funções: valem em todos os espaços. */
export function definirPartituras(partituras: Partitura[]): void {
  definir({ preferencias: { ...estado.preferencias, partituras } })
  void window.ork.dados.salvarPreferencias({ partituras })
}

/**
 * As pastas fixadas do Leitor moram nas preferências. Grava no disco (o principal pode recusar: então lança e a loja
 * fica como estava) e só então atualiza a loja, que é a fonte única que o Leitor lê.
 */
export async function definirPastasDoLeitor(pastas: string[]): Promise<void> {
  await window.ork.dados.salvarPreferencias({ leitor: { pastas } })
  definir({ preferencias: { ...estado.preferencias, leitor: { ...estado.preferencias.leitor, pastas } } })
}

/** Guarda como partitura os cartões escolhidos (ou todos os do andar, com `ids` nulo). */
export function salvarPartitura(nome: string, ids: string[] | null): string | null {
  const plano = planoAtual()
  if (!plano) return 'nenhum espaço aberto'
  const guardadas = estado.preferencias.partituras ?? []
  if (guardadas.length >= MAX_PARTITURAS) return `você já tem ${guardadas.length} partituras guardadas (o limite é ${MAX_PARTITURAS})`
  const feita = partituraDe(plano, estado.notas, nome, ids, { novoId, agora })
  if (typeof feita === 'string') return feita
  // mesmo nome: a partitura nova toma o lugar da velha, como um "salvar em cima"
  definirPartituras([...guardadas.filter((p) => p.nome.toLowerCase() !== feita.nome.toLowerCase()), feita])
  return null
}

/**
 * Sobe uma partitura no andar à mostra. `dono` é o cartão do agente que pediu; sem ele, o time é do usuário.
 *
 * **Quem sobe decide se entra no desfazer.** O time que o usuário sobe entra: um Ctrl+Z tira ele inteiro,
 * como qualquer cartão que ele põe no quadro. O time que um agente sobe fica fora, pela regra que já valia
 * para o `ork abrir`: são sessões vivas, e o desfazer do usuário não mata sessão de agente no meio do
 * trabalho (ver `aplicarInstantaneo`). Quem subiu fecha com `ork fechar`. Mexer em cartão que já existe
 * (mover, arrumar, nome, anotar) continua entrando no desfazer, mesmo vindo de agente.
 */
export function subirPartitura(
  partitura: Partitura,
  x: number,
  y: number,
  dono?: string
): { erro: string } | { ids: string[]; texto: string } {
  const plano = planoAtual()
  if (!plano) return { erro: 'nenhum espaço aberto' }
  const feito = aplicarPartitura(plano, estado.notas, partitura, x, y, {
    novoId,
    agora,
    funcoes: estado.preferencias.funcoes ?? [],
    presets: estado.preferencias.presets,
    dono,
    nomesDeOutrosPlanos: estado.espaco ? nomesDosOutrosPlanos(estado.espaco, plano) : []
  })
  if ('erro' in feito) return feito
  if (!dono) registrarHistorico()
  definir({ notas: feito.notas })
  mudarPlano(() => feito.plano, false)
  definir({ selecao: { ...NADA, nos: feito.ids }, editando: null })
  // o prompt de cada função é entregue pelo processo principal, que sabe quando o agente ficou pronto
  for (const pedido of feito.pedidos) entregarPrimeiroPedido(pedido.id, pedido.texto)
  return { ids: feito.ids, texto: feito.texto }
}

/** Chave de um aviso: espaço + cartão, para que ids iguais em espaços diferentes nunca se misturem. */
export function chaveDoAviso(espacoId: string | undefined, cartaoId: string): string {
  return `${espacoId ?? ''}${cartaoId}`
}

export function existeTerminal(id: string): boolean {
  const e = estado.espaco
  return !!e && planosComTerminais(e).some((p) => p.nos.some((n) => n.tipo === 'terminal' && n.id === id))
}

/** Anota o aviso de um primeiro pedido não confirmado (nunca é chamada para um pedido que saiu). */
export function anotarAvisoDoPrimeiroPedido(espacoId: string, cartaoId: string, status: StatusDoAviso): void {
  // o espaço aberto é o único que dá para conferir: cartão apagado enquanto a resposta vinha não ganha aviso
  if (estado.espaco?.id === espacoId && !existeTerminal(cartaoId)) return
  definir({ avisosDoPrimeiroPedido: { ...estado.avisosDoPrimeiroPedido, [chaveDoAviso(espacoId, cartaoId)]: status } })
}

/**
 * Pedidos à espera da resposta do processo principal, por chave (espaço + cartão). Quem dispensa o aviso tira a
 * marca: a resposta que chegar depois não encontra a sua marca e não recria o selo.
 */
const pedidosEmVoo = new Map<string, symbol>()

/** O texto de cada primeiro pedido que ainda não saiu, para o "Digitar agora" do selo. Some quando sai ou é dispensado. */
const textosPendentes = new Map<string, string>()

function tirarAviso(chave: string): void {
  pedidosEmVoo.delete(chave)
  if (!(chave in estado.avisosDoPrimeiroPedido)) return
  const { [chave]: _tirado, ...resto } = estado.avisosDoPrimeiroPedido
  definir({ avisosDoPrimeiroPedido: resto })
}

/** Tira o aviso (dispensado pelo usuário, ou o pedido saiu). Só remove: não registra nada no lugar. */
export function dispensarAvisoDoPrimeiroPedido(espacoId: string, cartaoId: string): void {
  const chave = chaveDoAviso(espacoId, cartaoId)
  textosPendentes.delete(chave)
  tirarAviso(chave)
}

/**
 * "Digitar agora" do selo: o usuário resolveu a pergunta que prendia o agente (MCP novo, confiar na pasta…) e manda
 * digitar o pedido de novo. Só vale se nada foi digitado (ver `podeDigitarAgora`); o selo some e, se o agente ainda
 * não estiver pronto, volta com o novo resultado.
 */
export function digitarPedidoAgora(espacoId: string, cartaoId: string): void {
  const chave = chaveDoAviso(espacoId, cartaoId)
  const texto = pedidoParaDigitarAgora(estado.avisosDoPrimeiroPedido[chave], textosPendentes.get(chave))
  if (texto === null) return
  tirarAviso(chave)
  entregarPrimeiroPedido(cartaoId, texto)
}

/** Manda o primeiro pedido; se o processo principal não confirmar que saiu, o cartão ganha um selo de aviso. */
export function entregarPrimeiroPedido(
  id: string,
  texto: string,
  enviar: (id: string, texto: string) => Promise<ResultadoDoPrimeiroPedido> = window.ork.terminal.primeiroPedido
): void {
  const espacoId = estado.espaco?.id
  if (!espacoId) return
  const chave = chaveDoAviso(espacoId, id)
  const marca = Symbol(chave)
  pedidosEmVoo.set(chave, marca)
  textosPendentes.set(chave, texto)
  // a marca some quando o usuário dispensa (ou outro pedido do mesmo cartão a troca): resposta sem marca é descartada
  const vale = (): boolean => pedidosEmVoo.get(chave) === marca
  enviar(id, texto)
    .then((r) => {
      if (!vale()) return
      pedidosEmVoo.delete(chave)
      if (r.status === 'saiu') dispensarAvisoDoPrimeiroPedido(espacoId, id)
      else anotarAvisoDoPrimeiroPedido(espacoId, id, r.status)
    })
    .catch((erro) => {
      // falha no canal: não dá para saber se algo foi digitado; o aviso próprio diz isso, sem fingir que saiu
      console.warn(`[orkester] primeiro pedido de "${id}": não deu para confirmar o envio`, erro)
      if (!vale()) return
      pedidosEmVoo.delete(chave)
      anotarAvisoDoPrimeiroPedido(espacoId, id, 'erro')
    })
}
