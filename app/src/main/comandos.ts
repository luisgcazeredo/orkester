import { ipcMain } from 'electron'
import { createServer } from 'node:net'
import { CANAIS, CANAIS_AGENTES, CANAIS_CHAVES, primeiroPedidoDoCartao, type MotivoNaoPronto, type ResultadoDoPrimeiroPedido, type RespostaAoAgente, type ResumoContextoTerminal } from '../shared/api'
import type { ComandoDoMcp } from '../shared/chaves'
import { donoDe } from './janelas'
import { abrirCorreio } from './correio'
import { registroDoEnvio } from './envio'
import { acordarSessao, esperarSessao, esquecerRascunho, sessaoPorId, sessoesDoEspaco, telaDe, type Sessao } from './terminais'
import { PIPE, instalarComando, comandoDoMcp } from './instalarOrk'
import { sistema } from './so/index'
import { respostas, janelasProntas, esperar } from './quadroDoAgente'
import { prontoDepoisDaPergunta, PRAZO_DA_PERGUNTA_DA_ABERTURA } from './respostaDaJanela'
import { situacaoNaTela, contextoNaTela, aguardarPronto, digitarPedido, registrar, caixa, fecharCartoesDepoisDaResposta, reservarParaOPrimeiroPedido, quandoAContaLiberar, motivoParaOPrimeiroPedido } from './espera'
import { responderAoPedido, atender, publicarCano } from './cano'

const MAX_PEDIDO = 512 * 1024
const MAX_CONEXOES = 128

/**
 * A espera do primeiro pedido de um cartão da interface que abriu numa pergunta (1.9.9, U-obs2): a pergunta respondida
 * (`prontoDepoisDaPergunta`, provada) e, como na caixa, ninguém escrevendo no cartão — quem respondeu pode já estar
 * digitando nele, e colar por cima juntaria os dois textos. Tudo dentro do mesmo prazo.
 */
async function primeiroPedidoDepoisDaPergunta(s: Sessao): Promise<'pronto' | MotivoNaoPronto> {
  const limite = Date.now() + PRAZO_DA_PERGUNTA_DA_ABERTURA
  // 1.9.9 (A2): presa ao processo do começo; trocar o agente do cartão acaba a espera como `encerrado` (o pedido era do
  // agente antigo e não vai ao novo; o cartão ganha o selo de "não digitado")
  const geracao = s.geracao
  const mesmoProcesso = (): boolean => s.geracao === geracao
  const r = await prontoDepoisDaPergunta(() => aguardarPronto(s, 90_000, () => false), { prazoMs: PRAZO_DA_PERGUNTA_DA_ABERTURA, agora: Date.now, esperar, mesmoProcesso })
  if (r === 'pergunta-sem-resposta') return 'confirmar'
  if (r === 'trocado') return 'encerrado'
  if (r !== 'pronto') return r as MotivoNaoPronto
  // não é o da caixa: o cartão está reservado para este pedido, e para ela ficaria ocupado para sempre
  for (let motivo = await motivoParaOPrimeiroPedido(s); motivo; motivo = await motivoParaOPrimeiroPedido(s)) {
    if (motivo === 'encerrado' || !mesmoProcesso()) return 'encerrado'
    if (Date.now() >= limite) return motivo === 'pergunta' ? 'confirmar' : 'tempo'
    await esperar(1000)
  }
  return mesmoProcesso() ? 'pronto' : 'encerrado'
}

const comOuvinteDeFim = new WeakSet<object>()

export function registrarComandos(): void {
  instalarComando()
  ipcMain.handle(CANAIS_CHAVES.comando, (): ComandoDoMcp => comandoDoMcp())

  ipcMain.on(CANAIS_AGENTES.pronta, (evento) => {
    janelasProntas.add(evento.sender.id)
    // Recarregar preserva o WebContents, mas derruba o atendente do renderer; até ele se anunciar de novo não enviamos pedidos.
    const conteudo = evento.sender
    // Ouvintes uma vez por WebContents: recarregar anuncia `pronta` de novo e não pode empilhar ouvintes (MaxListeners).
    // O 'pronta' só cai quando a navegação do quadro principal é EFETIVADA (`did-navigate`: só o quadro principal, só outro
    // documento, inclusive recarga) ou o renderer cai. Não vale `did-start-loading` (dispara também quando um subquadro,
    // página '+' ou iframe, carrega: apagava o 'pronta' e todo `ork abrir` esperava 10 s e recusava) nem
    // `did-start-navigation` (vem ANTES do `will-navigate`, que cancela soltar arquivo no quadro e `<a href>`: a página
    // fica, não se anuncia de novo e a janela ficava sem 'pronta' para sempre). Ordem confirmada no cenário `janela-pronta`.
    if (!comOuvinteDeFim.has(conteudo)) {
      comOuvinteDeFim.add(conteudo)
      const cair = (): void => void janelasProntas.delete(conteudo.id)
      conteudo.on('did-navigate', cair)
      // Página de erro efetivada (vite caído, index.html que não carrega) emite `did-fail-load`, não `did-navigate`.
      // ERR_ABORTED (navegação cancelada) não emite `did-fail-load`: não derruba.
      conteudo.on('did-fail-load', (_e, _codigo, _texto, _url, principal) => {
        if (principal) cair()
      })
      conteudo.on('render-process-gone', cair)
      conteudo.once('destroyed', cair)
    }
  })

  /**
   * Cartão criado pela interface com uma função: o prompt dela é o primeiro pedido. Quem espera o agente
   * ficar pronto é o processo principal, que é quem lê a tela — a janela não sabe quando a abertura acabou.
   */
  ipcMain.handle(CANAIS.primeiroPedido, (_evento, id: unknown, texto: unknown): Promise<ResultadoDoPrimeiroPedido> => {
    // 2.0: pedido dado durante a troca de conta fica anotado até ser digitado (ou o motivo ser dito)
    let baixa: (() => void) | undefined
    /** O agente a quem o pedido foi feito: se o usuário trocar o do cartão durante a espera, ele não vai ao novo. */
    let agente: string | undefined
    let mudou = false
    const conferir = <P extends string>(s: Sessao, pronto: P): P | 'saiu' => {
      mudou = agente !== undefined && s.espec.agente !== agente
      return mudou ? 'saiu' : pronto
    }
    const anotar = (s: Sessao | undefined): void => {
      if (s && !baixa && typeof texto === 'string' && texto.trim()) {
        agente = s.espec.agente
        baixa = reservarParaOPrimeiroPedido(s, texto)
      }
    }
    return primeiroPedidoDoCartao<Sessao>({
      id,
      texto,
      // 1.9.14 (#381): conversa só no Chat guardada (dormente) nasce sem processo; acorda como o `chat:enviar` faz, senão
      // `esperarSessao` (que exige processo) estourava e o pedido voltava `sem-sessao` calado
      acharSessao: async (sid) => {
        const guardada = typeof sid === 'string' ? sessaoPorId(sid) : undefined
        if (guardada?.dormente) {
          anotar(guardada)
          await quandoAContaLiberar(guardada)
          await acordarSessao(guardada.id)
        }
        const s = await esperarSessao(sid, 5000)
        anotar(s)
        return s
      },
      aoSemSessao: (sid) => console.warn(`[orkester] primeiro pedido de "${typeof sid === 'string' ? sid : '?'}" NÃO digitado: não há processo para o cartão (ou o pedido era vazio)`),
      // nunca digita no meio de um diálogo (pergunta de confiar na pasta, por exemplo)
      aguardarPronto: async (s) => conferir(s, await aguardarPronto(s, 90_000, () => false)),
      // 1.9.9 (U-obs2): parado numa pergunta, o pedido fica guardado até ela ser respondida (até 10 min); não deu, o
      // cartão ganha o selo de "não digitado" (o aviso da interface), como antes
      esperarAPergunta: async (s) => conferir(s, await primeiroPedidoDepoisDaPergunta(s)),
      aoGuardar: (s) => registrar(s, null, 'primeiro-pedido-guardado', 'parou numa pergunta; o primeiro pedido espera a resposta'),
      digitar: digitarPedido,
      // o chamador recebe o status; o registro e o log continuam, e nada é reenviado
      registrar: (s, r) => {
        if (r.status === 'nao-pronto') {
          const porque = mudou ? 'o agente do cartão mudou' : `agente não ficou pronto (${r.motivo})`
          registrar(s, null, 'primeiro-pedido-nao-digitado', `${porque}; o primeiro pedido NÃO foi digitado`)
          console.warn(`[orkester] primeiro pedido de "${s.espec.nome}" não digitado: ${porque}`)
          return
        }
        if (r.status === 'sem-sessao') return
        const { comando, alerta } = registroDoEnvio('primeiro-pedido', r.status)
        registrar(s, null, comando, alerta ?? String(texto))
        if (alerta) console.warn(`[orkester] "${s.espec.nome}": ${alerta}`)
      }
    }).finally(() => baixa?.())
  })

  ipcMain.on(CANAIS_AGENTES.resposta, (evento, id: unknown, resposta: RespostaAoAgente) => {
    const pendente = typeof id === 'string' ? respostas.get(id) : undefined
    if (!pendente || pendente.janela !== evento.sender.id) return
    const valida = resposta && typeof resposta === 'object' && typeof resposta.ok === 'boolean'
    pendente.resolver(valida ? resposta : { ok: false, erro: 'resposta inválida da janela' })
  })

  ipcMain.handle(CANAIS.contextos, async (evento, espacoId: unknown): Promise<ResumoContextoTerminal[]> => {
    if (typeof espacoId !== 'string' || donoDe(espacoId) !== evento.sender.id) return []
    return Promise.all(
      sessoesDoEspaco(espacoId).map(async (s) => {
        // O painel precisa das duas leituras, mas o mesmo recorte de 80 linhas basta para situação e rodapé.
        const tela = await telaDe(s, 80)
        return {
          id: s.id,
          nome: s.espec.nome,
          agente: s.espec.agente,
          situacao: situacaoNaTela(s, tela),
          contexto: contextoNaTela(s, tela).contexto
        }
      })
    )
  })

  // a caixa de entrada: de segundo em segundo, entrega o que pode e confere quem parou sem entregar
  setInterval(() => void caixa.rodada(), 1000).unref()
  ipcMain.handle(CANAIS.caixas, (evento, espacoId: unknown) => {
    if (typeof espacoId !== 'string' || donoDe(espacoId) !== evento.sender.id) return {}
    const caixas: Record<string, ReturnType<typeof caixa.resumo>> = {}
    for (const s of sessoesDoEspaco(espacoId)) {
      const r = caixa.resumo(s.id)
      if (r.fila || r.misturado) caixas[s.id] = r
    }
    return caixas
  })
  ipcMain.on(CANAIS.liberarCaixa, (evento, id: unknown) => {
    const s = typeof id === 'string' ? sessaoPorId(id) : undefined
    if (!s || donoDe(s.espacoId) !== evento.sender.id) return
    // selo "misturou" (1.9.10): dispensar só apaga o aviso; o rascunho e o texto largado seguem segurando a fila.
    // O envelope (recado-antigo) com o campo ainda misturado faz o mesmo: a fila espera o campo limpar
    if (caixa.resumo(s.id).misturado || caixa.campoMisturado(s.id)) caixa.dispensarSelo(s.id)
    else {
      esquecerRascunho(s.id)
      caixa.liberar(s.id)
    }
    void caixa.rodada()
  })

  const servidor = createServer((socket) => {
    let recebido = ''
    let fechado = false
    socket.setEncoding('utf8')
    // o pedido chega de uma vez: quem conecta e não manda nada em 10 s é desligado
    socket.setTimeout(10_000, () => socket.destroy())
    socket.on('close', () => (fechado = true))
    socket.on('error', () => (fechado = true))
    const aoReceber = (parte: string): void => {
      recebido += parte
      if (recebido.length > MAX_PEDIDO) return void socket.destroy()
      const fim = recebido.indexOf('\n')
      if (fim < 0) return
      socket.off('data', aoReceber)
      // daqui em diante a espera é do comando (`ork esperar` pode levar até uma hora)
      socket.setTimeout(0)
      void atender(recebido.slice(0, fim), socket, () => fechado)
    }
    socket.on('data', aoReceber)
  })
  // O correio: o mesmo atendente do pipe, por arquivo, para o agente cujo sandbox recusa pipe (o Codex).
  abrirCorreio(async (linha) => {
    const { resposta, sair } = await responderAoPedido(linha, () => false)
    return { resposta, depois: sair ? () => fecharCartoesDepoisDaResposta(sair) : undefined }
  })

  servidor.maxConnections = MAX_CONEXOES
  servidor.on('error', (erro) => console.error('ork: o pipe não abriu', erro))
  servidor.listen(PIPE, () => {
    sistema.fecharSocket(PIPE) // 0600 só do dono (no Windows não faz nada)
    publicarCano()
  })
}
