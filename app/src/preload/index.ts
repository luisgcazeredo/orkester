import { contextBridge, ipcRenderer, webUtils } from 'electron'
import {
  CANAIS,
  CANAIS_AGENTES,
  CANAIS_ANDARES,
  CANAIS_CHAT,
  CANAIS_APP,
  CANAIS_AREA,
  CANAIS_CODIGO,
  CANAIS_DADOS,
  CANAIS_JANELAS,
  CANAIS_LEITOR,
  CANAIS_ROTINAS,
  CANAL_AVISO,
  CANAIS_PORTAL,
  type ApiAndares,
  type ApiArea,
  type ApiCodigo,
  type ApiDados,
  type ApiJanelas,
  type ApiLeitor,
  type ApiPortal,
  type ApiRotinas,
  type ApiPanorama,
  type ApiTime,
  type ApiAprovacao,
  type AvisoDePausa,
  CANAIS_PANORAMA,
  CANAIS_TIME,
  CANAIS_APROVACAO,
  type AvisoRotina,
  type AvisoPortal,
  type AvisoJanelas,
  type MudancaArquivo,
  type ApiOrkester,
  type PedidoDoAgente, CANAIS_CHAVES, type ApiChaves, CANAIS_FUNCOES, type ApiFuncoes, CANAIS_PORTAIS, type ApiPortais, CANAIS_TEMAS, type ApiTemas, CANAIS_KANBAN, type ApiKanban, CANAIS_KANBAN_AUTO, type ApiKanbanAuto, CANAIS_FLUXOS, type ApiFluxos, CANAIS_CREDENCIAIS, type ApiCredenciais, type ResumoDaCaixa, type RespostaAoFechar, CANAIS_PAGINAS, type ApiPaginas, CANAIS_MCP_FORA, CANAL_MCP_FORA_MUDOU, type ApiMcpFora, type SaidaDoTerminal, CANAIS_MODELOS, type ApiModelos } from '../shared/api'
import { CANAIS_CONFIANCA_DO_CHAT } from '../shared/permissaoDoChat'
import { CANAIS_USO, type ApiUso, type EstadoDoUso } from '../shared/usoDaConta'
import { CANAIS_CONTA, type ApiConta, type EstadoDaConta } from '../shared/conta'
import type { ApiChat, EventoDoChat, ModoDePermissao, MotorDoCartao } from '../shared/chat'

/** Cada canal vira uma função que chama o processo principal e devolve a resposta. */
function chamadas<T>(canais: Record<string, string>): T {
  return Object.fromEntries(
    Object.entries(canais).map(([nome, canal]) => [nome, (...args: unknown[]) => ipcRenderer.invoke(canal, ...args)])
  ) as T
}

const dados = chamadas<ApiDados>(CANAIS_DADOS)
const andares = chamadas<ApiAndares>(CANAIS_ANDARES)
const area = chamadas<ApiArea>(CANAIS_AREA)
const rotinas: ApiRotinas = {
  definir: (espacoId, lista) => ipcRenderer.send(CANAIS_ROTINAS.definir, espacoId, lista),
  aoAcontecer: (ouvinte) => {
    ipcRenderer.on(CANAIS_ROTINAS.aviso, (_evento, aviso: AvisoRotina) => ouvinte(aviso))
  }
}

const panorama: ApiPanorama = {
  ler: (opcoes) => ipcRenderer.invoke(CANAIS_PANORAMA.ler, opcoes),
  agirNaRotina: (espacoId, id, acao) => ipcRenderer.invoke(CANAIS_PANORAMA.rotina, espacoId, id, acao),
  aoPausar: (ouvinte) => {
    ipcRenderer.on(CANAIS_PANORAMA.pausou, (_evento, aviso: AvisoDePausa) => ouvinte(aviso))
  }
}

// 1.9.14 (D1): painel do time. Os handlers são de main/panorama.ts (frente D1).
const time: ApiTime = {
  ler: (raiz) => ipcRenderer.invoke(CANAIS_TIME.ler, raiz),
  parar: (raiz, comRaiz) => ipcRenderer.invoke(CANAIS_TIME.parar, raiz, comRaiz),
  escrever: (raiz, id, texto) => ipcRenderer.invoke(CANAIS_TIME.escrever, raiz, id, texto),
  aoMudar: (ouvinte) => {
    const f = (_evento: unknown, espacoId: string): void => ouvinte(espacoId)
    ipcRenderer.on(CANAIS_TIME.mudou, f)
    return () => ipcRenderer.removeListener(CANAIS_TIME.mudou, f)
  },
  // 1.9.15 (D2): handlers em main/panorama.ts, lendo main/linhaDoTime.ts
  linha: (raiz, desde) => ipcRenderer.invoke(CANAIS_TIME.linha, raiz, desde),
  aoLinha: (ouvinte) => {
    const f = (_evento: unknown, espacoId: string): void => ouvinte(espacoId)
    ipcRenderer.on(CANAIS_TIME.linhaMudou, f)
    return () => ipcRenderer.removeListener(CANAIS_TIME.linhaMudou, f)
  }
}

// 1.9.15 (E): "Pedir minha aprovação antes". Handlers em main/aprovacao.ts (frente E-back).
const aprovacao: ApiAprovacao = {
  pendentes: (raiz) => ipcRenderer.invoke(CANAIS_APROVACAO.pendentes, raiz),
  decidir: (decisao) => ipcRenderer.invoke(CANAIS_APROVACAO.decidir, decisao),
  aoMudar: (ouvinte) => {
    const f = (_evento: unknown, espacoId: string): void => ouvinte(espacoId)
    ipcRenderer.on(CANAIS_APROVACAO.mudou, f)
    return () => ipcRenderer.removeListener(CANAIS_APROVACAO.mudou, f)
  }
}

const janelas: ApiJanelas = {
  ...chamadas<Omit<ApiJanelas, 'aoAvisar'>>(CANAIS_JANELAS),
  aoAvisar: (ouvinte) => {
    ipcRenderer.on(CANAL_AVISO, (_evento, aviso: AvisoJanelas) => ouvinte(aviso))
  }
}

// Um ouvinte de IPC por canal, repassando só para o cartão daquele terminal:
// com muitos terminais, a saída de um não acorda os outros.
function distribuidor<T>(canal: string) {
  const porTerminal = new Map<string, Set<(valor: T) => void>>()
  ipcRenderer.on(canal, (_evento, id: string, valor: T) => {
    porTerminal.get(id)?.forEach((ouvinte) => ouvinte(valor))
  })
  return (id: string, ouvinte: (valor: T) => void): (() => void) => {
    let ouvintes = porTerminal.get(id)
    if (!ouvintes) porTerminal.set(id, (ouvintes = new Set()))
    ouvintes.add(ouvinte)
    return () => {
      ouvintes.delete(ouvinte)
      if (ouvintes.size === 0) porTerminal.delete(id)
    }
  }
}

const avisosDoPortal = distribuidor<AvisoPortal>(CANAIS_PORTAL.aviso)
const portal: ApiPortal = {
  disponivel: () => ipcRenderer.invoke(CANAIS_PORTAL.disponivel),
  abrir: (noId, url, alvo) => ipcRenderer.invoke(CANAIS_PORTAL.abrir, noId, url, alvo),
  // eventos frequentes (mouse, tamanho) vão sem esperar resposta
  tamanho: (noId, largura, altura, escala) => ipcRenderer.send(CANAIS_PORTAL.tamanho, noId, largura, altura, escala),
  visivel: (noId, sim) => ipcRenderer.send(CANAIS_PORTAL.visivel, noId, sim),
  entrada: (noId, entrada) => ipcRenderer.send(CANAIS_PORTAL.entrada, noId, entrada),
  navegar: (noId, navegacao) => ipcRenderer.send(CANAIS_PORTAL.navegar, noId, navegacao),
  responderDialogo: (noId, aceitar, texto) => ipcRenderer.send(CANAIS_PORTAL.responderDialogo, noId, aceitar, texto),
  alternarJanela: (noId) => ipcRenderer.send(CANAIS_PORTAL.alternarJanela, noId),
  fechar: (noId) => ipcRenderer.send(CANAIS_PORTAL.fechar, noId),
  aoAvisar: avisosDoPortal
}

// Avisos de gravação chegam pela pasta vigiada, com a mesma distribuição dos terminais: cada cartão de
// código só é acordado pela pasta dele.
const avisosDeCodigo = distribuidor<MudancaArquivo>(CANAIS_CODIGO.aviso)

// Página nova (primeira carga ou recarga): o preload roda de novo, mas o `webContents` é o mesmo lá no
// principal, com as vigias da página anterior ainda presas a ele. Este aviso sai **antes** de qualquer
// cartão pedir vigia, e é o que faz o principal soltar o que era da página velha. Sem isto, cada recarga
// somava uma assinatura por pasta e o aviso de gravação chegava repetido.
ipcRenderer.send(CANAIS_CODIGO.paginaNova)
const codigo: ApiCodigo = {
  vigiar: (pasta, ouvinte) => {
    const sair = avisosDeCodigo(pasta, ouvinte)
    ipcRenderer.send(CANAIS_CODIGO.vigiar, pasta)
    return () => {
      sair()
      ipcRenderer.send(CANAIS_CODIGO.pararDeVigiar, pasta)
    }
  },
  vigiavel: (pasta) => ipcRenderer.invoke(CANAIS_CODIGO.vigiavel, pasta),
  recentes: (pasta) => ipcRenderer.invoke(CANAIS_CODIGO.recentes, pasta),
  ler: (caminho) => ipcRenderer.invoke(CANAIS_CODIGO.ler, caminho),
  diff: (caminho) => ipcRenderer.invoke(CANAIS_CODIGO.diff, caminho)
}

// Leitor de Markdown: um aviso de mudança por vez (a janela vigia um arquivo só).
const ouvintesDoLeitor = new Set<(caminho: string) => void>()
ipcRenderer.on(CANAIS_LEITOR.aviso, (_evento, caminho: string) => ouvintesDoLeitor.forEach((o) => o(caminho)))
// Pedido de fora ("Abrir com"): chega cedo, às vezes antes de a página ouvir. Vira FILA (até 10; passou, sai o mais
// velho) e é entregue em ordem a quem ouvir: "Abrir com" de 3 arquivos com a janela carregando abre os 3, não só o último.
const ouvintesDePedido = new Set<(caminho: string) => void>()
const MAX_PEDIDOS_GUARDADOS = 10
const pedidosGuardados: string[] = []
ipcRenderer.on(CANAIS_LEITOR.pedirAbrir, (_evento, caminho: unknown) => {
  if (typeof caminho !== 'string' || !caminho) return
  if (ouvintesDePedido.size > 0) return ouvintesDePedido.forEach((o) => o(caminho))
  pedidosGuardados.push(caminho)
  if (pedidosGuardados.length > MAX_PEDIDOS_GUARDADOS) pedidosGuardados.shift()
})
const leitor: ApiLeitor = {
  arvore: (raiz) => ipcRenderer.invoke(CANAIS_LEITOR.arvore, raiz),
  ler: (raiz, caminho, abrindo) => ipcRenderer.invoke(CANAIS_LEITOR.ler, raiz, caminho, abrindo === true),
  lerLink: (raiz, mdAtual, valor) => ipcRenderer.invoke(CANAIS_LEITOR.lerLink, raiz, mdAtual, valor),
  vigiar: (raiz, caminho, ouvinte) => {
    ouvintesDoLeitor.add(ouvinte)
    ipcRenderer.send(CANAIS_LEITOR.vigiar, raiz, caminho)
    return () => {
      ouvintesDoLeitor.delete(ouvinte)
      ipcRenderer.send(CANAIS_LEITOR.pararDeVigiar)
    }
  },
  externo: (endereco) => ipcRenderer.invoke(CANAIS_LEITOR.externo, endereco),
  abrirArquivo: () => ipcRenderer.invoke(CANAIS_LEITOR.abrirArquivo),
  adicionarPasta: (sugestao) => ipcRenderer.invoke(CANAIS_LEITOR.adicionarPasta, sugestao),
  // O caminho sai do File aqui, no preload: um File montado pela página (sem arquivo no disco) dá "" e é recusado.
  // A página nunca manda um caminho em texto para este canal.
  soltar: async (arquivo) => {
    let caminho = ''
    try {
      caminho = webUtils.getPathForFile(arquivo)
    } catch {
      caminho = ''
    }
    if (!caminho) return { erro: 'Esse item não veio do disco.' }
    return ipcRenderer.invoke(CANAIS_LEITOR.soltar, caminho)
  },
  esquecer: (alvo) => ipcRenderer.invoke(CANAIS_LEITOR.esquecer, alvo),
  recentes: () => ipcRenderer.invoke(CANAIS_LEITOR.recentes),
  mostrarNaPasta: (caminho) => ipcRenderer.invoke(CANAIS_LEITOR.mostrarNaPasta, caminho),
  aoPedirAbrir: (ouvinte) => {
    ouvintesDePedido.add(ouvinte)
    for (const caminho of pedidosGuardados.splice(0)) ouvinte(caminho)
    return () => void ouvintesDePedido.delete(ouvinte)
  }
}

// O cofre das chaves de usuário: a aba de configurações cria, lista e revoga por aqui.
const chaves: ApiChaves = {
  listar: () => ipcRenderer.invoke(CANAIS_CHAVES.listar),
  criar: (nome) => ipcRenderer.invoke(CANAIS_CHAVES.criar, nome),
  revogar: (id) => ipcRenderer.invoke(CANAIS_CHAVES.revogar, id),
  comandoDoMcp: () => ipcRenderer.invoke(CANAIS_CHAVES.comando),
  salvarListaDeFerramentas: () => ipcRenderer.invoke(CANAIS_CHAVES.salvarLista)
}

// Os portais do navegador embutido: a página Conexões lista as partições e limpa o login de uma.
const portais: ApiPortais = {
  listar: () => ipcRenderer.invoke(CANAIS_PORTAIS.listar),
  limpar: (particao) => ipcRenderer.invoke(CANAIS_PORTAIS.limpar, particao)
}

// Temas do usuário e plugins de CSS: a página Temas lê e pede mudanças; o principal valida e grava.
const temas = chamadas<ApiTemas>(CANAIS_TEMAS)

// Kanban do espaço: a página lê e pede mudanças; o principal é o dono do arquivo e avisa as janelas.
const kanban = chamadas<ApiKanban>(CANAIS_KANBAN)

// Coluna Auto do Kanban (1.9.11): a fila de tarefas que rodam sozinhas; o principal é o dono dela.
const kanbanAuto = chamadas<ApiKanbanAuto>(CANAIS_KANBAN_AUTO)

// Fluxos do espaço: a página lê e pede mudanças; o principal é o dono dos arquivos, roda o motor e avisa as janelas.
const { mudou: canalDosFluxos, execucaoMudou: canalDasExecucoes, ...canaisDosFluxos } = CANAIS_FLUXOS
const ouvintesDosFluxos = new Set<(espacoId: string, aviso?: string, tipo?: 'erro') => void>()
const ouvintesDasExecucoes = new Set<(espacoId: string, fluxoId: string, execId: string) => void>()
ipcRenderer.on(canalDosFluxos, (_evento, espacoId: string, aviso?: string, tipo?: 'erro') => ouvintesDosFluxos.forEach((o) => o(espacoId, aviso, tipo)))
ipcRenderer.on(canalDasExecucoes, (_evento, espacoId: string, fluxoId: string, execId: string) => ouvintesDasExecucoes.forEach((o) => o(espacoId, fluxoId, execId)))
const fluxos: ApiFluxos = {
  ...chamadas<Omit<ApiFluxos, 'aoMudar' | 'aoMudarExecucao'>>(canaisDosFluxos),
  aoMudar: (ouvinte) => {
    ouvintesDosFluxos.add(ouvinte)
    return () => void ouvintesDosFluxos.delete(ouvinte)
  },
  aoMudarExecucao: (ouvinte) => {
    ouvintesDasExecucoes.add(ouvinte)
    return () => void ouvintesDasExecucoes.delete(ouvinte)
  }
}

// Credenciais dos fluxos (globais, cifradas no main): o valor só vai da janela para o main, nunca volta.
const credenciais = chamadas<ApiCredenciais>(CANAIS_CREDENCIAIS)

// Páginas "+": a janela lista, propõe, aceita e revoga; o main é o dono do registro e confere tudo. `tema` só avisa.
const { tema: canalDoTema, ...canaisDePaginas } = CANAIS_PAGINAS
const paginas: ApiPaginas = {
  ...chamadas<Omit<ApiPaginas, 'tema'>>(canaisDePaginas),
  tema: (tokens) => ipcRenderer.send(canalDoTema, tokens)
}

// Servidores MCP de fora (1.9.7): só a janela do app cadastra; o main é o dono do registro, do cofre e dos processos.
// (1.9.8) `aoMudar`: o main avisa quando a lista muda, e a aba relê.
const ouvintesDoMcpFora = new Set<() => void>()
ipcRenderer.on(CANAL_MCP_FORA_MUDOU, () => ouvintesDoMcpFora.forEach((o) => o()))
const mcpFora: ApiMcpFora = {
  ...chamadas<Omit<ApiMcpFora, 'aoMudar'>>(CANAIS_MCP_FORA),
  aoMudar: (ouvinte) => {
    ouvintesDoMcpFora.add(ouvinte)
    return () => void ouvintesDoMcpFora.delete(ouvinte)
  }
}

// 1.9.13: chat. Os eventos chegam por cartão (mesmo distribuidor dos terminais); a mudança de motor/modo vai para quem ouve.
const eventosDoChat = distribuidor<EventoDoChat>(CANAIS_CHAT.evento)
const chat: ApiChat = {
  disponivel: (agente) => ipcRenderer.invoke(CANAIS_CHAT.disponivel, agente),
  importarHistoricoCodex: (id) => ipcRenderer.invoke(CANAIS_CHAT.importarHistoricoCodex, id),
  ligar: (id) => ipcRenderer.invoke(CANAIS_CHAT.ligar, id),
  desligar: (id) => ipcRenderer.send(CANAIS_CHAT.desligar, id),
  enviar: (id, texto) => ipcRenderer.invoke(CANAIS_CHAT.enviar, id, texto),
  interromper: (id) => ipcRenderer.invoke(CANAIS_CHAT.interromper, id),
  mudarModo: (id, modo) => ipcRenderer.invoke(CANAIS_CHAT.mudarModo, id, modo),
  trocarMotor: (id, alvo, quando) => ipcRenderer.invoke(CANAIS_CHAT.trocarMotor, id, alvo, quando),
  desarmarTroca: (id) => ipcRenderer.send(CANAIS_CHAT.desarmarTroca, id),
  responderPermissao: (id, resposta) => ipcRenderer.invoke(CANAIS_CHAT.responderPermissao, id, resposta),
  pastaConfiavel: (id) => ipcRenderer.invoke(CANAIS_CONFIANCA_DO_CHAT.pasta, id),
  confiarNaPasta: (id) => ipcRenderer.invoke(CANAIS_CONFIANCA_DO_CHAT.confiar, id),
  aoEvento: eventosDoChat,
  aoMudarCartao: (ouvinte) => {
    ipcRenderer.on(CANAIS_CHAT.mudou, (_evento, id: string, mudanca: { motor?: MotorDoCartao; modo?: ModoDePermissao }) => ouvinte(id, mudanca))
  }
}

// 1.9.16: foto das funções e uso da conta.
const funcoes = chamadas<ApiFuncoes>(CANAIS_FUNCOES)
const ouvintesDoUso = new Set<(uso: EstadoDoUso) => void>()
ipcRenderer.on(CANAIS_USO.mudou, (_evento, uso: EstadoDoUso) => ouvintesDoUso.forEach((o) => o(uso)))
const uso: ApiUso = {
  ler: (atualizar) => ipcRenderer.invoke(CANAIS_USO.ler, atualizar === true),
  aoMudar: (ouvinte) => {
    ouvintesDoUso.add(ouvinte)
    return () => void ouvintesDoUso.delete(ouvinte)
  }
}

// 2.0: troca de conta.
const ouvintesDaConta = new Set<(estado: EstadoDaConta) => void>()
ipcRenderer.on(CANAIS_CONTA.mudou, (_evento, estado: EstadoDaConta) => ouvintesDaConta.forEach((o) => o(estado)))
const ouvintesDoLogin = new Set<(dados: string) => void>()
ipcRenderer.on(CANAIS_CONTA.dados, (_evento, dados: string) => ouvintesDoLogin.forEach((o) => o(dados)))
const conta: ApiConta = {
  estado: () => ipcRenderer.invoke(CANAIS_CONTA.estado),
  preparar: (motor) => ipcRenderer.invoke(CANAIS_CONTA.preparar, motor),
  trocar: (motor) => ipcRenderer.invoke(CANAIS_CONTA.trocar, motor),
  cancelar: (motor) => ipcRenderer.invoke(CANAIS_CONTA.cancelar, motor),
  adiar: (motor, id) => ipcRenderer.invoke(CANAIS_CONTA.adiar, motor, id),
  aoMudar: (ouvinte) => {
    ouvintesDaConta.add(ouvinte)
    return () => void ouvintesDaConta.delete(ouvinte)
  },
  tela: () => ipcRenderer.invoke(CANAIS_CONTA.tela),
  aoDados: (ouvinte) => {
    ouvintesDoLogin.add(ouvinte)
    return () => void ouvintesDoLogin.delete(ouvinte)
  },
  escrever: (dados) => ipcRenderer.send(CANAIS_CONTA.escrever, dados),
  redimensionar: (colunas, linhas) => ipcRenderer.send(CANAIS_CONTA.redimensionar, colunas, linhas)
}

// A janela não tem acesso ao Node: só a estas funções, nesta forma.
const modelos: ApiModelos = { ler: () => ipcRenderer.invoke(CANAIS_MODELOS.ler) }

const api: ApiOrkester = {
  modelos,
  chat,
  funcoes,
  uso,
  conta,
  terminal: {
    sincronizar: (espacoId, terminais, cordas) => ipcRenderer.invoke(CANAIS.sincronizar, espacoId, terminais, cordas),
    ligar: (id) => ipcRenderer.invoke(CANAIS.ligar, id),
    desligar: (id) => ipcRenderer.send(CANAIS.desligar, id),
    escrever: (id, dados) => ipcRenderer.send(CANAIS.escrever, id, dados),
    redimensionar: (id, colunas, linhas) => ipcRenderer.send(CANAIS.redimensionar, id, colunas, linhas),
    reiniciar: (id) => ipcRenderer.invoke(CANAIS.reiniciar, id),
    aoReceber: distribuidor<string>(CANAIS.dados),
    aoSair: distribuidor<SaidaDoTerminal>(CANAIS.saida),
    aoDescobrirSessao: (ouvinte) => {
      ipcRenderer.on(CANAIS.sessao, (_evento, id: string, sessao: string) => ouvinte(id, sessao))
    },
    aoMudarCaixa: (ouvinte) => {
      ipcRenderer.on(CANAIS.caixa, (_evento, id: string, resumo: ResumoDaCaixa) => ouvinte(id, resumo))
    },
    caixas: (espacoId) => ipcRenderer.invoke(CANAIS.caixas, espacoId),
    liberarCaixa: (id) => ipcRenderer.send(CANAIS.liberarCaixa, id),
    contextos: (espacoId) => ipcRenderer.invoke(CANAIS.contextos, espacoId),
    primeiroPedido: (id, texto) => ipcRenderer.invoke(CANAIS.primeiroPedido, id, texto),
    trocar: (id, antes) => ipcRenderer.send(CANAIS.trocar, id, antes)
  },
  agentes: {
    aoPedir: (atender) => {
      ipcRenderer.on(CANAIS_AGENTES.pedido, async (_evento, id: string, pedido: PedidoDoAgente) => {
        const resposta = await Promise.resolve(atender(pedido)).catch((erro: unknown) => ({
          ok: false as const,
          erro: erro instanceof Error ? erro.message : String(erro)
        }))
        ipcRenderer.send(CANAIS_AGENTES.resposta, id, resposta)
      })
    },
    // Só depois do espaço carregado (ver ApiAgentes.pronta): a janela nova ainda pode estar carregando quando um agente pede um cartão neste espaço.
    pronta: () => ipcRenderer.send(CANAIS_AGENTES.pronta)
  },
  dados,
  codigo,
  leitor,
  chaves,
  portais,
  temas,
  kanban,
  kanbanAuto,
  fluxos,
  credenciais,
  paginas,
  mcpFora,
  andares,
  area,
  janelas,
  rotinas,
  panorama,
  time,
  aprovacao,
  portal,
  aoPedirFechar: (salvar) => {
    ipcRenderer.on(CANAIS_APP.vaiFechar, async () => {
      const gravou = await salvar().catch((): RespostaAoFechar => false)
      ipcRenderer.send(CANAIS_APP.podeFechar, gravou)
    })
  },
  autoteste: process.argv.includes('--autoteste')
}

contextBridge.exposeInMainWorld('ork', api)
