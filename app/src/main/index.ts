import { app, BrowserWindow, dialog, ipcMain, Menu, powerMonitor, screen, session, shell, type Rectangle } from 'electron'
import { statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { CANAIS_APP, CANAIS_LEITOR, CANAIS_MODELOS } from '../shared/api'
import { lerModelos } from './modelos'
import { registrarUsoDaConta } from './usoDaConta'
import { mdsDoArgv } from './abrirCom'
import { lerRespostaAoFechar, perguntaAoFechar, type Fechamento } from './fecharJanela'
import { registrarAndares } from './andares'
import { pararRotinas, registrarRotinas } from './rotinas'
import { acrescentarUsoDeCredencial, cofreDeCredenciais, motorDoCodigo, pararFluxos, registrarFluxos } from './fluxos'
import { registrarCredenciais } from './fluxos/credenciais'
import { importadorMcpFora, registroMcpFora } from './mcpFora'
import { registrarMcpFora } from './mcpFora/registro'
import { registrarPanorama } from './panorama'
import { esquecerAprovacoesDoEspaco, registrarAprovacao } from './aprovacao'
import { registrarArea, registrarEsquemas, servirImagens } from './area'
import { registrarFotosDasFuncoes } from './fotosDasFuncoes'
import { instalarIpcSeguro } from './ipcSeguro'
import { anexarPagina, ehParticaoDePagina, guardarPagina, paginaAnexada, paginasQueUsamCredencial, registrarPaginas, gravarDadosDasPaginasJa } from './paginas'
import { gravarAcoesJa } from './ultimaAcao'
import { registrarChaves } from './chaves'
import { registrarPortais } from './portais'
import { registrarTemas } from './temas'
import { registrarKanban } from './kanban'
import { itensAbertosDoAuto, pararKanbanAuto, tarefasProntasDoAuto, registrarKanbanAuto } from './kanbanAuto'
import { registrarCodigo } from './codigo'
import { concederArquivo, registrarLeitor } from './leitor'
import { registrarComandos } from './comandos'
import { fecharCano } from './cano'
import { fecharCorreio } from './correio'
import { gravarSessaoDeJanelas, idsDosEspacos, lerSessaoDeJanelas, quandoApagarEspaco, registrarDados } from './dados'
import { encerrarNavegador, registrarNavegador, soltarAbasDaJanela } from './navegador'
import { acompanharJanela, configurarJanelas, gravarSessaoAgora, lembrarInicial, reabrirJanelas, registrarJanelas, soltarJanela } from './janelas'
import { janelasParaAbrir } from '../shared/janelas'
import { encerrarDoEspaco, encerrarTodos, registrarTerminais } from './terminais'
import { esperarSaidas, saidasPendentes } from './saidaDosPty'
import { prepararSaida } from './prepararSaida'
import { rodarAutoteste, rodarMedicao } from './ferramentas-dev'
import { contarAutoCom, iniciarBandeja, oQueParaAoFechar } from './bandeja'
import type { Bandeja } from './regrasDaBandeja'
import { sistema } from './so/index'

/**
 * Endurecimento do executável (fuses, em `package.json` → `build.electronFuses`), decidido em 06/11/2026:
 * ficam **desligados** o `NODE_OPTIONS` e os argumentos de inspeção, fica **ligada** a criptografia de
 * cookies e o app só carrega de dentro do `.asar`. O `runAsNode` continua **ligado**, e não é descuido: o
 * node-pty faz `fork` do próprio executável para listar os consoles do ConPTY, e o Electron liga
 * `ELECTRON_RUN_AS_NODE` nesse filho — desligar o fuse quebra todo terminal do app. A validação de
 * integridade do asar também fica fora: o node-pty roda desempacotado (`asarUnpack`) e ela exigiria
 * assinatura, que este app não tem.
 */
const autoteste = process.argv.includes('--autoteste')
// Medição de memória: sobe sem janela, abre muitos terminais, mede e sai (npm run medir).
const medindo = process.argv.includes('--medir')
// Prévia (scripts/previa.mjs): o app local aberto para o Luís mexer antes de instalar. Roda com ORK_DADOS próprio
// (outra pasta de dados = outro perfil do Chromium = outra trava de instância e outro pipe), então convive com o
// Orkester instalado. Só muda a janela: título "PRÉVIA" e abrir maximizada na tela que não é a principal.
const previa = process.env.ORK_PREVIA === '1'
// Bancada da verificação de fora (scripts/bancada.mjs): a prévia com a depuração remota do Chromium aberta, para um
// script mexer na tela. Só liga com as TRÊS condições juntas: ORK_PREVIA=1, ORK_CDP com uma porta válida e app NÃO
// empacotado, e sempre em 127.0.0.1. O instalado nunca passa daqui (isPackaged), e o ambiente sozinho não basta.
const portaCdp = Number(process.env.ORK_CDP)
if (previa && !app.isPackaged && Number.isInteger(portaCdp) && portaCdp >= 1024 && portaCdp <= 65535) {
  app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1')
  app.commandLine.appendSwitch('remote-debugging-port', String(portaCdp))
}
// O que vai antes do " · Orkester" no título da janela da prévia (`previa.mjs --titulo`); a bancada usa VERIFICAÇÃO.
const tituloDaPrevia = (process.env.ORK_TITULO ?? '').trim().slice(0, 30) || 'PRÉVIA'
// No autoteste a janela pode ficar atrás de outras; sem isto o Windows para de desenhá-la e o print sai velho.
if (autoteste) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
// E o autoteste usa um perfil do Chromium só dele: com o app instalado aberto, os dois disputavam o mesmo
// perfil e a rodada morria sem dizer nada — ficava um log vazio, que já custou rodadas para entender.
// Pasta POR RODADA (dois autotestes ao mesmo tempo não disputam o GPUPersistentCache): dentro de ORK_DADOS quando
// existir (some junto com ela), senão em %TEMP% com o pid, que a rodada apaga antes do app.exit (autoteste/index.ts; process.on('exit') não dispara com app.exit).
const pastaChromiumDoAutoteste = process.env.ORK_DADOS ? resolve(process.env.ORK_DADOS, 'chromium-autoteste') : join(tmpdir(), `orkester-autoteste-chromium-${process.pid}`)
if (autoteste) app.setPath('userData', pastaChromiumDoAutoteste)
// Com ORK_DADOS (cópia de teste, conferir-saida) o perfil do Chromium vai junto da pasta de dados: a trava de
// instância única é por perfil, então outra pasta de dados é outra instância e não cede a vez ao app instalado.
// Sem ORK_DADOS nada muda: o perfil padrão segue único e o app do Luís continua com uma instância só.
if (!autoteste && process.env.ORK_DADOS) app.setPath('userData', resolve(process.env.ORK_DADOS, 'chromium'))
const ehWeb = (endereco: string): boolean => {
  try {
    return ['https:', 'http:'].includes(new URL(endereco).protocol)
  } catch {
    return false
  }
}

function abrirNoNavegador(endereco: string): void {
  if (ehWeb(endereco)) shell.openExternal(new URL(endereco).href)
}

/**
 * Pede à janela que salve o que estiver pendente e diz o que ela respondeu: `pode` (gravou, ou não respondeu em 5 s,
 * travada, e não há o que esperar), `falhou` (tentou e a gravação falhou) ou `rascunho-de-fluxo` (o editor de Fluxos
 * tem mudanças não salvas; a janela responde na hora, sem perguntar nada, então o prazo não corta a pergunta do main).
 */
function pedirFechamento(janela: BrowserWindow): Promise<Fechamento> {
  return new Promise((resolver) => {
    const pronto = (_evento: unknown, resposta?: unknown): void => {
      clearTimeout(limite)
      janela.webContents.ipc.removeListener(CANAIS_APP.podeFechar, pronto)
      resolver(lerRespostaAoFechar(resposta))
    }
    const limite = setTimeout(() => pronto(null, true), 5000)
    janela.webContents.ipc.on(CANAIS_APP.podeFechar, pronto)
    janela.webContents.send(CANAIS_APP.vaiFechar)
  })
}

/** O autoteste: `true` = nada a perguntar ao fechar. */
const pedirSalvamento = async (janela: BrowserWindow): Promise<boolean> => (await pedirFechamento(janela)).tipo === 'pode'

let autotesteRodando = false

/**
 * As janelas do app (as de `criarJanela`). A "última janela" é a última destas, e não a última `BrowserWindow`:
 * uma janela escondida de ajudante (o nó Código dos Fluxos) não pode segurar o app vivo sem janela e sem ícone.
 */
const janelasDoApp = new Set<BrowserWindow>()
/** Criada no `whenReady`. Fluxo ligado + última janela fechada = o app fica na bandeja (main/bandeja.ts). */
let bandeja: Bandeja | null = null

/** No autoteste a janela abre no segundo monitor (se houver), para não cobrir o que se está vendo no principal. */
function posicaoAutoteste(largura: number, altura: number): { x?: number; y?: number } {
  const principal = screen.getPrimaryDisplay()
  const outra = screen.getAllDisplays().find((tela) => tela.id !== principal.id)
  if (!outra) return {}
  const area = outra.workArea
  return {
    x: area.x + Math.max(0, Math.round((area.width - largura) / 2)),
    y: area.y + Math.max(0, Math.round((area.height - altura) / 2))
  }
}

/** Prévia: a janela nasce na área útil da tela não principal (uma tela só → a principal) e depois maximiza. */
function posicaoDaPrevia(): { x: number; y: number } {
  const principal = screen.getPrimaryDisplay()
  const area = (screen.getAllDisplays().find((tela) => tela.id !== principal.id) ?? principal).workArea
  return { x: area.x + 40, y: area.y + 40 }
}

/**
 * Uma janela do app. `espacoInicial`: o espaço que ela mostra ao abrir (null = o último usado).
 * `caixa`: onde ela estava na sessão passada; sem ela, a janela nasce deslocada da que está na frente.
 */
function criarJanela(espacoInicial: string | null = null, caixa?: Partial<Rectangle> & { maximizada?: boolean }, semFoco = false): BrowserWindow {
  // uma janela voltou (Abrir da bandeja, atalho, Ctrl+Shift+N): o ícone da bandeja some e a sessão volta a ser gravada
  bandeja?.voltou()
  // janela nova aparece um pouco deslocada da que está na frente, para não esconder uma atrás da outra
  const frente = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const posicao = previa
    ? posicaoDaPrevia()
    : caixa
    ? { x: caixa.x, y: caixa.y }
    : frente && !frente.isDestroyed() && !frente.isMaximized()
      ? { x: frente.getBounds().x + 36, y: frente.getBounds().y + 36 }
      : autoteste
        ? posicaoAutoteste(1280, 820)
        : {}
  const janela = new BrowserWindow({
    width: caixa?.width ?? 1280,
    height: caixa?.height ?? 820,
    ...posicao,
    minWidth: 640,
    minHeight: 420,
    title: previa ? `${tituloDaPrevia} · Orkester` : 'Orkester',
    // Windows e Mac instalados: o ícone vem do próprio .exe / .app. Linux instalado: não há .exe, então a janela
    // leva o png que o empacotador copia para resources/icon.png (extraResources).
    icon: app.isPackaged
      ? sistema.nome === 'linux'
        ? join(process.resourcesPath, 'icon.png')
        : undefined
      : join(__dirname, '../../build/icon.png'),
    backgroundColor: '#1E1E1E',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // portais (navegador no quadro); cada um é conferido em `will-attach-webview`
      webviewTag: true,
      backgroundThrottling: !autoteste,
      additionalArguments: autoteste ? ['--autoteste'] : []
    }
  })

  janela.once('ready-to-show', () => {
    if (caixa?.maximizada || previa) janela.maximize()
    // Auto (1.9.11): a janela que ele abre não rouba o foco de quem está usando o computador
    if (semFoco) janela.showInactive()
    else janela.show()
  })
  // a página troca o título (espaço aberto); na prévia ele sempre começa com PRÉVIA, para não confundir com o instalado
  if (previa) {
    janela.on('page-title-updated', (evento, titulo) => {
      evento.preventDefault()
      janela.setTitle(`${tituloDaPrevia} · ${titulo}`)
    })
  }
  const idConteudo = janela.webContents.id
  lembrarInicial(idConteudo, espacoInicial)
  acompanharJanela(janela)
  janelasDoApp.add(janela)
  janela.on('closed', () => {
    soltarJanela(idConteudo)
    soltarAbasDaJanela(idConteudo)
    janelasDoApp.delete(janela)
    if (janelasDoApp.size === 0) aoFecharUltima()
  })

  // A janela tem acesso a terminais: nunca pode virar uma página de fora. Links vão para o navegador.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    abrirNoNavegador(url)
    return { action: 'deny' }
  })
  janela.webContents.on('will-navigate', (evento, url) => {
    if (url === janela.webContents.getURL()) return
    evento.preventDefault()
    abrirNoNavegador(url)
  })

  // Página "+" (1.9.5): só a do registro, com a cópia conferida; o main força preload, sandbox e o resto.
  // Portal só abre site (http/https), sem preload e sem Node, isolado do app.
  janela.webContents.on('will-attach-webview', (evento, preferencias, parametros) => {
    if (ehParticaoDePagina(parametros.partition)) {
      if (!anexarPagina(preferencias, parametros)) evento.preventDefault()
      return
    }
    delete preferencias.preload
    preferencias.nodeIntegration = false
    preferencias.nodeIntegrationInSubFrames = false
    preferencias.contextIsolation = true
    preferencias.sandbox = true
    if (!ehWeb(parametros.src) || parametros.partition !== 'persist:portal') evento.preventDefault()
  })
  // a página anexada ganha o canal dela (guest.ipc), os eventos e a vigia de trava e memória
  janela.webContents.on('did-attach-webview', (_evento, guest) => paginaAnexada(guest))

  // Fechar: a janela salva o que estiver pendente e só então fecha; se não conseguir salvar, pergunta.
  let podeFechar = autoteste
  let fechando = false
  // Saída vinda do sistema (logout/desligar): o aviso de fluxos/Auto do Linux não pode segurar o desligamento
  let saidaDoSistema = false
  const marcarSaidaDoSistema = (): void => {
    saidaDoSistema = true
  }
  janela.on('session-end' as never, marcarSaidaDoSistema)
  if (sistema.nome === 'linux') powerMonitor.once('shutdown', marcarSaidaDoSistema)
  async function tentarFechar(): Promise<void> {
    // falha de salvar ou rascunho de fluxo: o texto e os botões vêm de fecharJanela.ts
    const pergunta = perguntaAoFechar(await pedirFechamento(janela))
    if (pergunta) {
      const { response } = await dialog.showMessageBox(janela, {
        type: 'warning',
        title: 'Orkester',
        message: pergunta.mensagem,
        detail: pergunta.detalhe,
        buttons: pergunta.botoes.map((b) => b.texto),
        defaultId: 0,
        cancelId: pergunta.cancelar
      })
      const acao = pergunta.botoes[response]?.acao ?? 'ficar'
      if (acao === 'tentar') return tentarFechar()
      if (acao === 'ficar') return
    }
    // Linux (1.9.21): a bandeja não segura o app; avisa antes de sair o que vai parar
    if (!autoteste && !medindo && !saidaDoSistema && janelasDoApp.size === 1 && janelasDoApp.has(janela)) {
      const para = oQueParaAoFechar()
      if (para && para.ligados + para.auto > 0) {
        const partes = [para.ligados > 0 ? 'fluxos ligados' : '', para.auto > 0 ? 'tarefas no Auto' : ''].filter(Boolean).join(' e ')
        const { response } = await dialog.showMessageBox(janela, {
          type: 'warning',
          title: 'Orkester',
          message: `Há ${partes}; ao fechar, eles param.`,
          detail: 'Neste sistema o Orkester não fica na bandeja. Feche só se puder parar tudo.',
          buttons: ['Fechar e parar', 'Voltar'],
          defaultId: 1,
          cancelId: 1
        })
        if (response !== 0) return
      }
    }
    podeFechar = true
    // a última janela: o ícone da bandeja nasce **antes** de ela sumir (incidente de 10/11: app vivo sem ícone)
    if (janelasDoApp.size === 1 && janelasDoApp.has(janela)) {
      try {
        bandeja?.preparar({ autoteste, medindo })
      } catch {
        /* sem ícone: ao fechar, o app sai pelo caminho de sempre */
      }
    }
    if (!janela.isDestroyed()) janela.close()
  }
  janela.on('close', (evento) => {
    if (podeFechar) return
    evento.preventDefault()
    if (fechando) return
    fechando = true
    void tentarFechar().finally(() => (fechando = false))
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    janela.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    janela.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // o autoteste roda na primeira janela; as outras que ele abrir são só parte do teste
  if (autoteste && !autotesteRodando) {
    autotesteRodando = true
    janela.webContents.once('did-finish-load', () => rodarAutoteste(janela, pedirSalvamento))
  }
  return janela
}

/**
 * Abre o que estava aberto da última vez. O autoteste sempre começa com uma janela só, para a rodada
 * não depender do que ficou do dia anterior.
 */
function abrirAsJanelasDaSessao(): void {
  if (autoteste) {
    criarJanela()
    return
  }
  const telas = screen.getAllDisplays().map((t) => ({ x: t.workArea.x, y: t.workArea.y, largura: t.workArea.width, altura: t.workArea.height }))
  const lista = janelasParaAbrir(lerSessaoDeJanelas(), idsDosEspacos(), telas)
  if (lista.length === 0) criarJanela()
  else reabrirJanelas(lista)
}

// Dentro do portal: janelas novas vão para o navegador do sistema; o site não sai de http/https.
// Página "+" (achada pela sessão): nenhuma janela nova e navegação só dentro de ork-pagina://<id>/.
app.on('web-contents-created', (_evento, conteudo) => {
  // a janela do nó Código (S4) é travada pelo próprio motor dele, antes de qualquer outra regra
  if (motorDoCodigo.guardar(conteudo)) return
  if (conteudo.getType() !== 'webview') return
  if (guardarPagina(conteudo)) return
  conteudo.setWindowOpenHandler(({ url }) => {
    abrirNoNavegador(url)
    return { action: 'deny' }
  })
  conteudo.on('will-navigate', (evento, url) => {
    if (!ehWeb(url)) evento.preventDefault()
  })
})

// Guarda central do IPC (1.9.5): antes de qualquer `registrar*`, todo canal do ipcMain passa a aceitar só a janela
// do app. Portal e página "+" são webview: um renderer deles comprometido não chama terminal, dados nem git.
instalarIpcSeguro(ipcMain)

// antes de o app ficar pronto: os esquemas próprios (imagens do quadro e páginas "+") são declarados cedo, numa chamada
registrarEsquemas()

// Sem o menu padrão do Electron: os atalhos dele (zoom da página, recarregar) brigam com os do quadro.
Menu.setApplicationMenu(null)

// ---- "Abrir com" do Windows (1.9.9 T4): um .md na linha de comando abre no Leitor ----
// O instalador só põe o Orkester na lista "Abrir com" (build/abrir-com.nsh), sem tomar o padrão do .md. O caminho
// chega no argv da 1ª abertura e no `second-instance` das outras; `mdsDoArgv` (abrirCom.ts) só deixa passar .md
// absoluto que existe, e `concederArquivo` (leitor.ts) confere o caminho real e o põe nos Recentes.

/** A janela do app que esteve em foco por último: é ela que recebe o arquivo quando há várias. */
let ultimaEmFoco: BrowserWindow | null = null
app.on('browser-window-focus', (_evento, janela) => {
  if (janelasDoApp.has(janela)) ultimaEmFoco = janela
})

function janelaDoPedido(): BrowserWindow | undefined {
  if (ultimaEmFoco && !ultimaEmFoco.isDestroyed() && janelasDoApp.has(ultimaEmFoco)) return ultimaEmFoco
  return [...janelasDoApp].at(-1)
}

const ehArquivo = (caminho: string): boolean => {
  try {
    return statSync(caminho).isFile()
  } catch {
    return false
  }
}

/** Concede cada arquivo e pede à janela que o abra no Leitor; se ela ainda está carregando, espera (o preload guarda). */
function abrirNoLeitorDaJanela(janela: BrowserWindow | undefined, arquivos: string[]): void {
  if (!janela || arquivos.length === 0) return
  const conteudo = janela.webContents
  for (const caminho of arquivos) {
    const r = concederArquivo(caminho)
    if ('erro' in r) {
      console.warn(`[abrir com] ${r.erro} ${JSON.stringify(caminho)}`)
      continue
    }
    const enviar = (): void => {
      if (!conteudo.isDestroyed()) conteudo.send(CANAIS_LEITOR.pedirAbrir, r.caminho)
    }
    if (conteudo.isLoading() || !conteudo.getURL()) conteudo.once('did-finish-load', enviar)
    else enviar()
  }
}

// Um processo só: abrir o atalho de novo traz a janela que já está aberta (mais janelas: Ctrl+Shift+N).
if (!autoteste && !medindo && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_evento, argv) => {
    const arquivos = autoteste || medindo ? [] : mdsDoArgv(argv, ehArquivo)
    // só na bandeja (sem janela do app): o atalho reabre a sessão, como o "Abrir" do ícone
    if (janelasDoApp.size === 0) {
      if (!bandeja?.ativa() || bandeja.saindo()) return
      abrirAsJanelasDaSessao()
      abrirNoLeitorDaJanela(janelaDoPedido(), arquivos)
      return
    }
    const janela = arquivos.length ? janelaDoPedido() : [...janelasDoApp][0]
    if (janela) {
      if (janela.isMinimized()) janela.restore()
      janela.focus()
    }
    abrirNoLeitorDaJanela(janela, arquivos)
  })

  app.whenReady().then(() => {
    // o portal se apresenta como Chrome comum: com "Electron" no nome, sites como o login do Google recusam
    const portal = session.fromPartition('persist:portal')
    portal.setUserAgent(portal.getUserAgent().replace(/ (Electron|Orkester)\/\S+/gi, ''))
    // Na bandeja a sessão de janelas fica congelada: a carência de `janelas.ts` tiraria da lista, 8 s depois, as
    // janelas que fecharam ao ir para a bandeja, e o "Abrir" (ou a próxima vez que o app subir) viria vazio.
    configurarJanelas(criarJanela, idsDosEspacos, (s) => {
      if (!bandeja?.ativa()) gravarSessaoDeJanelas(s)
    })
    bandeja = iniciarBandeja({
      abrir: () => {
        const janela = [...janelasDoApp][0]
        if (!janela) abrirAsJanelasDaSessao()
        else {
          if (janela.isMinimized()) janela.restore()
          janela.focus()
        }
      },
      sair: sairDoApp
    })
    registrarJanelas()
    registrarDados()
    registrarChaves()
    registrarPortais()
    registrarTemas()
    registrarKanban()
    // Auto (1.9.11): a fila conta como motivo para ficar na bandeja, e o vigia roda a cada 5 s
    contarAutoCom(itensAbertosDoAuto, tarefasProntasDoAuto)
    registrarKanbanAuto()
    registrarAndares()
    registrarArea()
    registrarNavegador()
    servirImagens()
    registrarTerminais()
    registrarComandos()
    registrarCodigo()
    registrarLeitor()
    registrarRotinas()
    registrarFluxos()
    registrarCredenciais(ipcMain, cofreDeCredenciais)
    // MCP de fora (1.9.7): só a janela cadastra (o ipcSeguro já guarda os canais); apagar credencial lista os servidores
    registrarMcpFora(ipcMain, registroMcpFora, importadorMcpFora)
    acrescentarUsoDeCredencial((id) => registroMcpFora.usandoCredencial(id))
    acrescentarUsoDeCredencial(paginasQueUsamCredencial)
    registrarPanorama()
    registrarAprovacao()
    registrarPaginas()
    registrarUsoDaConta(ipcMain)
    ipcMain.handle(CANAIS_MODELOS.ler, () => lerModelos())
    registrarFotosDasFuncoes()
    quandoApagarEspaco((id) => {
      encerrarDoEspaco(id)
      esquecerAprovacoesDoEspaco(id)
    })
    if (medindo) void rodarMedicao()
    else {
      abrirAsJanelasDaSessao()
      // "Abrir com" com o app fechado: o arquivo veio no argv desta abertura
      if (!autoteste) abrirNoLeitorDaJanela(janelaDoPedido(), mdsDoArgv(process.argv.slice(1), ehArquivo))
    }
  })
}

// Sair: a sessão de janelas vai para o disco sem esperar o adiamento de meio segundo.
app.on('before-quit', () => {
  if (!autoteste && !medindo) gravarSessaoAgora()
  // nada do que os agentes conversaram pelo correio fica no disco depois que o app sai
  fecharCorreio(); fecharCano()
  // o Auto para o vigia: o que estava rodando fica gravado e vira erro na próxima abertura (nunca roda sozinho de novo)
  pararKanbanAuto()
  // os servidores MCP de fora (stdio) morrem com a árvore inteira (o `cmd /c npx` deixa netos)
  registroMcpFora.encerrarTudoJa()
})

/**
 * Última janela fechada: o app sai. **E sai mesmo** — nada no caminho da saída pode segurá-lo.
 *
 * Em 10/11/2026 o Luís fechou a janela e o processo ficou vivo, sem janela e sem ícone em lugar nenhum: a
 * única saída era o Gerenciador de Tarefas, e a atualização não instalava porque o app "estava aberto". A
 * causa foi um await sem prazo no fechamento do Chrome do portal (consertado em `navegador.ts`), mas a
 * lição é mais geral: **sair não pode depender de todo o resto ter corrido bem.** Por isso o prazo duro
 * abaixo, que mata o processo mesmo que algo novo trave aqui amanhã.
 */
let saindoDoApp = false
function sairDoApp(): void {
  if (saindoDoApp) return
  saindoDoApp = true
  // O prazo duro é a **primeira** coisa: armá-lo depois de `encerrarTodos()` deixava de fora justamente o
  // que pode travar (o kill do node-pty no Windows tem caso documentado de deadlock). Achado na revisão de
  // 10/11/2026 — a rede de segurança estava pendurada abaixo do buraco.
  //
  // E o caminho à força apaga o correio antes de sair: `app.exit` não dispara o `before-quit`, então sem
  // isto a pasta com os recados dos agentes ficaria em `%TEMP%` exatamente no caso em que prometemos que
  // ela não fica.
  const forca = setTimeout(() => {
    if (saidasPendentes() > 0) console.warn(`[saída] prazo de 5 s estourado com ${saidasPendentes()} terminal(is) sem avisar a saída`)
    fecharCorreio(); fecharCano()
    registroMcpFora.encerrarTudoJa()
    // 2.0 R4: o `app.exit` também desmonta o Node. Matar muitos terminais numa máquina carregada passa dos 5 s, e o
    // temporizador dispara antes de o laço entregar os avisos: mais até 1 s para eles (sem terminal, sai na hora)
    void esperarSaidas(1000).finally(() => {
      // o `app.exit` pula o `before-quit`: o que ele gravaria (dados das páginas "+", última ação) vai aqui
      for (const gravar of [gravarDadosDasPaginasJa, gravarAcoesJa]) {
        try {
          gravar()
        } catch (e) {
          console.warn('[saída] não gravou antes de sair à força:', e)
        }
      }
      app.exit(0)
    })
  }, 5000)
  forca.unref()
  pararRotinas()
  pararFluxos()
  // antes de fechar os agentes: o vigia não pode ver os terminais morrendo e contar isso como erro de cada tarefa
  pararKanbanAuto()
  encerrarTodos()
  // os servidores MCP de fora depois dos agentes. É síncrono, com prazo (Revisão C, R1): um taskkill em lote e, só se
  // precisar, uma lista do sistema (2,5 s, N2). Pior caso 4,5 s (`PIOR_CASO_NA_SAIDA_MS`), menos que os 5 s do prazo duro,
  // mas a chamada trava o processo e o timer de cima só dispara depois dela: no caminho anormal a janela congela até
  // 4,5 s e o `encerrarNavegador` abaixo fica só com o que sobrar dos 5 s
  registroMcpFora.encerrarTudoJa()
  // o Chrome do app fecha direito antes (sem o aviso de "não foi fechado corretamente" na próxima vez). Junto, sem
  // somar tempo: os avisos de saída dos terminais e a descarga do armazenamento (2.0 R4)
  void Promise.allSettled([encerrarNavegador(), prepararSaida()]).finally(() => {
    saidaPreparada = true
    app.quit()
  })
}

// `app.quit` que não veio do `sairDoApp` (Dock do Mac, por exemplo): com terminal devendo o aviso, sai pelo caminho dele
let saidaPreparada = false
app.on('will-quit', (evento) => {
  if (saidaPreparada || saidasPendentes() === 0) return
  evento.preventDefault()
  // já em andamento: quem vai chamar o `quit` é o próprio `sairDoApp`
  sairDoApp()
})

/**
 * A última janela do app fechou. Com fluxo ligado o app fica na bandeja: nada de `encerrarTodos`, os agentes e os
 * fluxos seguem vivos. Sem fluxo ligado (ou no autoteste e na medição, ou se o ícone não nascer) sai pelo caminho
 * de sempre, o de cima, com o prazo de 5 s. "Sair" do ícone e os ligados chegando a 0 na bandeja também vão por ele.
 * Roda uma vez por fechamento: o `closed` da última janela e o `window-all-closed` chamam os dois.
 */
function aoFecharUltima(): void {
  if (saindoDoApp || janelasDoApp.size > 0 || bandeja?.ativa()) return
  try {
    if (bandeja && !autoteste && !medindo) {
      // a sessão como estava ao fechar vai para o disco antes de congelar (na bandeja ela não é regravada)
      gravarSessaoAgora()
      if (bandeja.entrar({ autoteste, medindo }) === 'bandeja') return
    }
  } catch {
    /* qualquer tropeço da bandeja: sai */
  }
  sairDoApp()
}

app.on('window-all-closed', aoFecharUltima)
