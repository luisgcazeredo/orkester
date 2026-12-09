import { BookOpen, Bot, Clock, LayoutGrid, MessagesSquare, Settings, SquareKanban, Workflow } from 'lucide-react'
import { usarResumoDoChat } from '../estado/conversas'
import { PilulaDoChat } from '../paginas/chat/PilulaDoChat'
import { lazy, Suspense } from 'react'
import * as loja from '../estado/loja'
import {
  abrirNovaJanela, agrupar, apagarSelecao, definirEstiloDesenho, desagrupar, desfazer, duplicarSelecao, editar, empurrarSelecao,
  escolherFerramenta, alternarExplorador, escreverPaginaAtiva, lerEstado, refazer, selecionar, selecionarTudo, usarLoja
} from '../estado/loja'
import { cancelarGestos, emGesto, gestoDePonteiro } from '../quadro/arrasto'
import { criarAtalhos, escEhDoGesto, type Contexto } from '../quadro/atalhos'
import { colar, copiarSelecao } from '../ui/area'
import { abrirAtalhos } from '../ui/Atalhos'
import { enquadrarTudo, zoomPeloCentro } from '../ui/Controles'
import { abrirPaleta } from '../ui/Paleta'
import { voltarParaAListaDeFluxos } from '../paginas/fluxos/pedido'
import { menuAberto } from '../ui/MenuContexto'
import { Quadro } from '../quadro/Quadro'
import { BarraSelecao } from '../ui/BarraSelecao'
import { BarraFerramentas } from '../ui/BarraFerramentas'
import { BotaoLateral, CantoInferior, CantoSuperior } from '../ui/Controles'
import { VistaAndares } from '../ui/Andares'
import { atalhosDoLeitor } from '../paginas/leitor/atalhos'
import { pegarPedido } from '../paginas/leitor/pedido'
import { atalhosDoKanban } from '../paginas/kanban/atalhos'
import { pegarPedidoDoKanban } from '../paginas/abrir'
import { iniciarTemas } from '../paginas/temas/aplicar'
import { PAGINA_CONFIGURACOES } from '../paginas/configuracoes/abrir'
import { DIALOGOS } from './dialogos'
import { FronteiraDePagina } from './FronteiraDePagina'
import { acharPagina, ligarPaginaAtiva, paginaAtiva, paginasMontadas, PAGINA_INICIAL, registrarPagina, temPagina } from './paginas'

// A página ativa mora na loja (campo `paginaAtiva`), para a casca redesenhar quando ela mudar.
ligarPaginaAtiva({
  ler: () => lerEstado().paginaAtiva,
  escrever: escreverPaginaAtiva
})

function digitando(): boolean {
  return !!document.activeElement?.closest('input, textarea, [contenteditable], [data-teclado]')
}

/** O campo do terminal selecionado sozinho: ativo, o cartão é dono do teclado (ver terminal/CorpoXterm). */
function terminalComOTeclado(): HTMLElement | null {
  return document.querySelector('.no-terminal.selecionado.sozinho .xterm-helper-textarea')
}

/** Camadas do quadro que são donas do teclado: só as passageiras (Vista dos andares, Menu do Terminal), enquanto abertas. As fixas
 *  (Lateral, Explorador, Mini mapa) NÃO prendem o teclado por um clique: só calam o quadro com o foco num campo de texto
 *  (filtro, renomear), e isso já é o `digitando`. */
function camadaAberta(): boolean {
  return !!document.querySelector('.vista-andares, .menu-terminal')
}

/** Esc: fecha uma camada por vez — Menu do Terminal, depois a Vista dos andares. */
function fecharCamada(): void {
  if (document.querySelector('.menu-terminal')) window.dispatchEvent(new Event('ork:fechar-menu-terminal'))
  else if (document.querySelector('.vista-andares')) loja.abrirVistaAndares(false)
}

const lerContextoDoQuadro = (): Contexto => ({
  pagina: paginaAtiva(),
  digitando: digitando(),
  menuAberto: menuAberto(),
  dialogoAberto: !!document.querySelector('.dialogo-fundo'),
  terminalComTeclado: terminalComOTeclado() !== null,
  emGesto: emGesto(),
  gestoDePonteiro: gestoDePonteiro(),
  camadaAberta: camadaAberta()
})

/**
 * `keydown` na fase de CAPTURA (App.tsx): Esc no meio de um arrasto devolve tudo ao lugar e a tecla não chega ao terminal.
 * Na captura porque o xterm cancela o Esc dele (stopPropagation) e o ouvinte em bolha nunca o via. Fora do arrasto, não toca em nada.
 */
export function aoTeclarCedoNoQuadro(e: KeyboardEvent): void {
  if (!escEhDoGesto(e, lerContextoDoQuadro())) return
  e.preventDefault()
  e.stopPropagation()
  cancelarGestos()
}

const atalhosDoQuadro = criarAtalhos(
  lerContextoDoQuadro,
  {
    devolverFoco: () => terminalComOTeclado()?.focus(),
    cancelarGesto: cancelarGestos,
    fecharCamada,
    zoom: zoomPeloCentro,
    enquadrarTudo,
    desfazer,
    refazer,
    duplicar: duplicarSelecao,
    selecionarTudo,
    agrupar,
    desagrupar,
    copiar: (recortar) => void (recortar ? copiarSelecao(true) : copiarSelecao()),
    colar: () => void colar(),
    paleta: abrirPaleta,
    novaJanela: abrirNovaJanela,
    alternarExplorador,
    empurrar: empurrarSelecao,
    mostrarAtalhos: abrirAtalhos,
    apagar: apagarSelecao,
    escape: () => {
      cancelarGestos()
      selecionar(null)
      editar(null)
      loja.abrirVistaAndares(false)
      escolherFerramenta('selecionar')
    },
    borracha: () => definirEstiloDesenho({ ferramenta: 'borracha' }),
    ferramenta: escolherFerramenta
  }
)

// O Leitor (e o markdown-it dele) só carrega quando a página abre; os atalhos vêm de um módulo pequeno à parte.
// Se o carregamento falha, o pedido "abrir no Leitor" é descartado (irParaPagina já devolveu true) e a página mostra o erro
// em vez de deixar a tela em branco.
const LeitorPreguicoso = lazy(() =>
  import('../paginas/leitor/Leitor').then(
    (m) => ({ default: m.Leitor }),
    () => {
      pegarPedido()
      return { default: () => <p className="leitor-vazio" role="alert">Não deu para carregar o Leitor. Feche e abra o Orkester de novo.</p> }
    }
  )
)

function PaginaLeitor() {
  return (
    <Suspense fallback={null}>
      <LeitorPreguicoso />
    </Suspense>
  )
}

// Rotinas e Agentes também carregam sob demanda. Falha ao carregar: mostra o erro em vez de deixar a tela em branco.
const falhou = (nome: string) => () => ({ default: () => <p className="leitor-vazio" role="alert">Não deu para carregar {nome}. Feche e abra o Orkester de novo.</p> })
const RotinasPreguicosa = lazy(() => import('../paginas/rotinas/Rotinas').then((m) => ({ default: m.Rotinas }), falhou('as Rotinas')))
const AgentesPreguicosa = lazy(() => import('../paginas/agentes/Agentes').then((m) => ({ default: m.Agentes }), falhou('os Agentes')))
const ChatPreguicoso = lazy(() => import('../paginas/chat/PaginaChat').then((m) => ({ default: m.PaginaChat }), falhou('o Chat')))
const FluxosPreguicosa = lazy(() => import('../paginas/fluxos/Fluxos').then((m) => ({ default: m.Fluxos }), falhou('os Fluxos')))
const ConfiguracoesPreguicosa = lazy(() => import('../paginas/configuracoes/Configuracoes').then((m) => ({ default: m.Configuracoes }), falhou('as Configurações')))
// Kanban: se a página não carrega, o pedido do menu do cartão ("Ver tarefas dele") é descartado junto
const KanbanPreguicoso = lazy(() =>
  import('../paginas/kanban/PaginaKanban').then(
    (m) => ({ default: m.Kanban }),
    () => {
      pegarPedidoDoKanban()
      return falhou('o Kanban')()
    }
  )
)

function PaginaKanban() {
  return (
    <Suspense fallback={null}>
      <KanbanPreguicoso />
    </Suspense>
  )
}

function PaginaRotinas() {
  return (
    <Suspense fallback={null}>
      <RotinasPreguicosa />
    </Suspense>
  )
}

function PaginaChat() {
  return (
    <Suspense fallback={null}>
      <ChatPreguicoso />
    </Suspense>
  )
}

function PaginaFluxos() {
  return (
    <Suspense fallback={null}>
      <FluxosPreguicosa />
    </Suspense>
  )
}

function PaginaConfiguracoes() {
  return (
    <Suspense fallback={null}>
      <ConfiguracoesPreguicosa />
    </Suspense>
  )
}

function PaginaAgentes() {
  return (
    <Suspense fallback={null}>
      <AgentesPreguicosa />
    </Suspense>
  )
}

/** A página `quadro`: o corpo que o App tinha, sem mudança. */
function PaginaQuadro() {
  const carregado = usarLoja((e) => e.carregado)
  const temEspaco = usarLoja((e) => e.espaco !== null)
  const erroAoSalvar = usarLoja((e) => e.erroAoSalvar)
  const avisoNoQuadro = usarLoja((e) => e.avisoNoQuadro)
  return (
    <main className="area">
      {carregado && temEspaco && <Quadro />}
      {temEspaco && <VistaAndares />}
      <BotaoLateral />
      <BarraFerramentas />
      <CantoSuperior />
      {temEspaco && <CantoInferior />}
      {temEspaco && <PilulaDoChat />}
      {carregado && temEspaco && <BarraSelecao />}
      {erroAoSalvar && (
        <div className="pilula aviso-erro" title={erroAoSalvar}>
          Não consegui salvar. Tento de novo na próxima mudança.
        </div>
      )}
      {avisoNoQuadro && !erroAoSalvar && (
        <div className="pilula aviso-erro" role="status" data-aviso-no-quadro>
          {avisoNoQuadro}
        </div>
      )}
    </main>
  )
}

// o Fast Refresh reexecuta este módulo: sem a checagem, o registro lançaria por id repetido
if (!temPagina(PAGINA_INICIAL)) registrarPagina({ id: PAGINA_INICIAL, titulo: 'Quadro', icone: LayoutGrid, nativa: true, manterMontada: true, atalhos: atalhosDoQuadro, Componente: PaginaQuadro })
if (!temPagina('leitor')) registrarPagina({ id: 'leitor', titulo: 'Leitor de Markdown', icone: BookOpen, nativa: true, atalhos: atalhosDoLeitor, Componente: PaginaLeitor })
if (!temPagina('rotinas')) registrarPagina({ id: 'rotinas', titulo: 'Rotinas', icone: Clock, nativa: true, Componente: PaginaRotinas })
if (!temPagina('agentes')) registrarPagina({ id: 'agentes', titulo: 'Agentes', icone: Bot, nativa: true, Componente: PaginaAgentes })
if (!temPagina('kanban')) registrarPagina({ id: 'kanban', titulo: 'Kanban', icone: SquareKanban, nativa: true, atalhos: atalhosDoKanban, Componente: PaginaKanban })
if (!temPagina('chat')) registrarPagina({ id: 'chat', titulo: 'Chat', icone: MessagesSquare, nativa: true, usarContagem: () => usarResumoDoChat().esperamTodas, Componente: PaginaChat })
if (!temPagina('fluxos')) registrarPagina({ id: 'fluxos', titulo: 'Fluxos', icone: Workflow, nativa: true, aoReclicar: voltarParaAListaDeFluxos, Componente: PaginaFluxos })
// Configurações (1.9.6): sem ícone na lista da barra, quem abre é a engrenagem do pé. Temas e Conexões moram dentro dela.
if (!temPagina(PAGINA_CONFIGURACOES))
  registrarPagina({ id: PAGINA_CONFIGURACOES, titulo: 'Configurações', icone: Settings, nativa: true, naBarra: false, Componente: PaginaConfiguracoes })

// os temas do usuário e os plugins de CSS valem desde a partida, mesmo sem abrir a página (ver paginas/temas/aplicar.ts)
iniciarTemas()

/**
 * As páginas montadas: a ativa e as que pedem `manterMontada` (o quadro, para os terminais não caírem ao trocar).
 * As escondidas ficam no mesmo tamanho (só invisíveis e `inert`), para o terminal não ser redimensionado.
 */
export function Casca() {
  const ativa = usarLoja((e) => e.paginaAtiva)
  const ids = paginasMontadas(ativa)
  const emTela = ids.includes(ativa) ? ativa : PAGINA_INICIAL
  return (
    <div className="paginas">
      {ids.map((id) => {
        const { Componente: Pagina, titulo } = acharPagina(id)!
        return (
          <div key={id} className={`pagina ${id === emTela ? 'pagina-ativa' : 'pagina-escondida'}`} data-pagina={id} inert={id !== emTela}>
            <FronteiraDePagina nome={titulo}>
              <Pagina />
            </FronteiraDePagina>
          </div>
        )
      })}
    </div>
  )
}

/** Menus e diálogos, na ordem da lista. */
export function Dialogos() {
  return (
    <>
      {DIALOGOS.map(({ id, Componente }) => (
        <Componente key={id} />
      ))}
    </>
  )
}
