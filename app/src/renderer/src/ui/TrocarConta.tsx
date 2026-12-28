import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import type { EstadoDaConta, PreparoDaTroca } from '../../../shared/conta'
import { abrirEspaco, lerEstado, usarLoja } from '../estado/loja'
import { enquadrarNo } from '../estado/selecao'
import { irParaPagina } from '../casca/paginas'
import { temaXtermComCores } from '../terminal/temaXterm'
import { usarCoresDoTerminal } from '../paginas/temas/aplicar'
import { Dialogo } from './Dialogo'
import { contaComOrganizacao, fraseDoFim, MOTIVO_DA_ESPERA, podeVer, textoDosAdiados, tituloDaEspera, type FimDaTroca } from './usoFormato'

// Trocar a conta do Claude (2.0): o e-mail e o botão no painel do velocímetro, a confirmação e o cartão de andamento.
// O cartão NÃO é modal: enquanto a troca espera, o usuário precisa do quadro para responder a quem está numa pergunta.

interface Loja {
  conta: EstadoDaConta | null
  /** A confirmação aberta. */
  preparo: PreparoDaTroca | null
  /** Como terminou a última troca vista por esta janela, até o usuário fechar. */
  fim: FimDaTroca | null
}

let loja: Loja = { conta: null, preparo: null, fim: null }
const ouvintes = new Set<() => void>()
const mudar = (parte: Partial<Loja>): void => {
  loja = { ...loja, ...parte }
  ouvintes.forEach((o) => o())
}

const emCurso = (c: EstadoDaConta | null): boolean => !!c && c.troca.fase !== 'parada' && c.troca.fase !== 'falhou'

/** O fim só vem da passagem de um estado para outro: um `falhou` velho, relido, não reabre o cartão. */
function aoMudarDoPrincipal(nova: EstadoDaConta): void {
  const antes = loja.conta?.troca.fase
  const t = nova.troca
  let fim = loja.fim
  const adiados = t.adiados?.map((a) => a.nome)
  const c = nova.contas.find((x) => x.motor === t.motor)
  if (t.fase === 'falhou') fim = { codigo: t.codigo, erro: t.erro, adiados }
  else if (t.fase !== 'parada') fim = null
  else if (t.codigo === 'mesma-conta') fim = { codigo: t.codigo, erro: t.aviso }
  // `aviso` numa troca parada também é sucesso com porém (cancelou tarde, só a organização mudou)
  else if (antes === 'reabrindo' || t.aviso) fim = { trocou: true, codigo: t.codigo, aviso: t.aviso, email: c?.email, organizacao: c?.organizacao, adiados }
  mudar({ conta: nova, fim })
}

let assinada = false
function assinar(o: () => void): () => void {
  if (!assinada && window.ork.conta) {
    assinada = true
    window.ork.conta.aoMudar(aoMudarDoPrincipal)
  }
  ouvintes.add(o)
  return () => void ouvintes.delete(o)
}
const usarTroca = (): Loja => useSyncExternalStore(assinar, () => loja)

/** Só quando o usuário abre o painel: ler o estado faz o principal rodar `claude auth status`. */
async function lerConta(): Promise<void> {
  const c = await window.ork.conta?.estado()
  if (c) mudar({ conta: c })
}

const focarVelocimetro = (): void => void requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-uso-velocimetro]')?.focus())

/** No painel do velocímetro: a conta em uso e o botão (Claude) ou a linha que diz que ainda não dá (Codex). */
export function LinhaDaConta({ motor, fecharPainel }: { motor: 'claude' | 'codex'; fecharPainel: () => void }) {
  const { conta } = usarTroca()
  const [conferindo, setConferindo] = useState(false)
  const [recusa, setRecusa] = useState('')
  useEffect(() => {
    if (motor === 'claude') void lerConta().catch(() => undefined)
  }, [motor])
  if (!window.ork.conta) return null
  if (motor === 'codex')
    return (
      <p className="uso-nota" data-conta-codex>
        Trocar de conta ainda não dá no Codex.
      </p>
    )
  const c = conta?.contas.find((x) => x.motor === 'claude')
  const trocando = emCurso(conta)
  const pedir = async (): Promise<void> => {
    setConferindo(true)
    setRecusa('')
    try {
      const preparo = await window.ork.conta.preparar('claude')
      if (!preparo.podeTrocar) setRecusa(preparo.motivo ?? 'Agora não dá para trocar de conta.')
      else {
        mudar({ preparo, fim: null })
        fecharPainel()
      }
    } catch {
      setRecusa('Não consegui conferir a conta. Tente de novo.')
    } finally {
      setConferindo(false)
    }
  }
  const impedida = c && !c.podeTrocar ? c.motivo : recusa
  return (
    <div className="conta-linha">
      <span className="conta-email" data-conta-email>
        {c?.email ? contaComOrganizacao(c.email, c.organizacao) : c ? 'Conta ainda não identificada' : 'Conferindo a conta…'}
      </span>
      <button type="button" className="conta-botao" data-conta-trocar disabled={!c?.podeTrocar || conferindo || trocando} onClick={() => void pedir()}>
        {trocando ? 'Trocando…' : conferindo ? 'Conferindo…' : 'Trocar de conta'}
      </button>
      {impedida && (
        <p className="uso-nota conta-impedida" role="status" data-conta-impedida>
          {impedida}
        </p>
      )}
    </div>
  )
}

function Confirmacao({ preparo }: { preparo: PreparoDaTroca }) {
  const [erro, setErro] = useState('')
  const [indo, setIndo] = useState(false)
  const fechar = (): void => {
    mudar({ preparo: null })
    focarVelocimetro()
  }
  const confirmar = async (): Promise<void> => {
    setIndo(true)
    try {
      const r = await window.ork.conta.trocar('claude')
      if (r.ok) fechar()
      else setErro(r.motivo)
    } catch {
      setErro('Não consegui começar a troca. Tente de novo.')
    } finally {
      setIndo(false)
    }
  }
  return (
    <Dialogo titulo="Trocar de conta do Claude" aoFechar={fechar}>
      <div data-conta-confirmar>
        {preparo.email && <p className="dialogo-texto conta-email">Conta em uso: {contaComOrganizacao(preparo.email, preparo.organizacao)}</p>}
        <ul className="conta-pontos">
          <li>Vale para o computador inteiro: o Claude do VSCode e dos outros terminais muda junto.</li>
          <li>As conversas abertas seguem na conta nova, que passa a receber o histórico delas.</li>
          <li>Quem está respondendo termina antes.</li>
          <li>O que um agente deixou rodando em segundo plano para.</li>
        </ul>
        {preparo.emSegundoPlano.length > 0 && (
          <p className="dialogo-texto conta-email" data-conta-segundo-plano>
            Com algo em segundo plano agora: {preparo.emSegundoPlano.join(', ')}.
          </p>
        )}
        {erro && (
          <p className="dialogo-texto conta-erro" role="alert">
            {erro}
          </p>
        )}
      </div>
      <div className="dialogo-acoes">
        <button type="button" onClick={fechar}>
          Cancelar
        </button>
        <button type="button" className="conta-principal" data-conta-confirmar-botao disabled={indo} onClick={() => void confirmar()}>
          Trocar de conta
        </button>
      </div>
    </Dialogo>
  )
}

/** O terminal do `claude auth login`. Shift+Tab sai dele (o resto do teclado é do programa). */
function TelaDoLogin() {
  const caixa = useRef<HTMLDivElement>(null)
  const tema = usarLoja((e) => e.preferencias.tema)
  const cores = usarCoresDoTerminal(tema)
  const termRef = useRef<Terminal | null>(null)
  useEffect(() => {
    const terminal = new Terminal({ fontFamily: "'Cascadia Mono', Consolas, 'DejaVu Sans Mono', monospace", fontSize: 12, cursorBlink: true, theme: temaXtermComCores(tema, cores) })
    termRef.current = terminal
    const ajuste = new FitAddon()
    terminal.loadAddon(ajuste)
    terminal.open(caixa.current!)
    terminal.attachCustomKeyEventHandler((e) => {
      if (e.key === 'Tab' && e.shiftKey) return false
      if (e.type !== 'keydown' || !e.ctrlKey || e.altKey || e.metaKey) return true
      const tecla = e.key.toLowerCase()
      if (tecla === 'c' && (terminal.hasSelection() || e.shiftKey)) {
        if (terminal.hasSelection()) void navigator.clipboard.writeText(terminal.getSelection())
        terminal.clearSelection()
        return false
      }
      return tecla !== 'v'
    })
    const digitado = terminal.onData((d) => window.ork.conta.escrever(d))
    const redimensionado = terminal.onResize(({ cols, rows }) => window.ork.conta.redimensionar(cols, rows))
    const ajustar = (): void => {
      const p = ajuste.proposeDimensions()
      if (p && p.cols >= 2 && p.rows >= 2) terminal.resize(p.cols, p.rows)
    }
    // o que chega antes de `tela()` responder já vem dentro dela (o principal guarda antes de mandar)
    let ligado = false
    let vivo = true
    const desligar = window.ork.conta.aoDados((d) => ligado && terminal.write(d))
    void window.ork.conta.tela().then((t) => {
      if (!vivo) return
      terminal.write(t)
      ligado = true
    })
    ajustar()
    const observador = new ResizeObserver(ajustar)
    observador.observe(caixa.current!)
    terminal.focus()
    // o autoteste lê o que o terminal mostra
    if (window.ork.autoteste) (window as unknown as { __loginDaConta?: Terminal }).__loginDaConta = terminal
    return () => {
      vivo = false
      observador.disconnect()
      desligar()
      digitado.dispose()
      redimensionado.dispose()
      const doTeste = window as unknown as { __loginDaConta?: Terminal }
      if (doTeste.__loginDaConta === terminal) delete doTeste.__loginDaConta
      terminal.dispose()
      termRef.current = null
    }
    // o tema inicial entra aqui; mudanças têm efeito próprio
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (termRef.current) termRef.current.options.theme = temaXtermComCores(tema, cores)
  }, [tema, cores])
  return <div className="conta-terminal" ref={caixa} data-conta-terminal />
}

/** Leva ao cartão de quem está parado numa pergunta, inclusive se ele mora em outro espaço ou só no Chat. */
async function verAgente(id: string): Promise<void> {
  const espacoId = (await window.ork.panorama.ler({ agentes: true })).agentes.find((a) => a.id === id)?.espacoId
  if (espacoId && lerEstado().espaco?.id !== espacoId) await abrirEspaco(espacoId)
  const e = lerEstado().espaco
  if (!e || (espacoId && e.id !== espacoId)) return // abriu em outra janela: ela veio para a frente
  const noQuadro = [...e.nos, ...e.andares.flatMap((a) => a.nos)].some((n) => n.id === id)
  irParaPagina(noQuadro ? 'quadro' : 'chat')
  if (noQuadro) requestAnimationFrame(() => enquadrarNo(id))
}

function Cartao({ conta, fim }: { conta: EstadoDaConta | null; fim: FimDaTroca | null }) {
  const [recolhido, setRecolhido] = useState(false)
  const troca = conta?.troca
  const fase = emCurso(conta) ? troca!.fase : null
  // cada fase nova aparece aberta: o login não pode começar escondido
  useEffect(() => setRecolhido(false), [fase])
  if (!fase && !fim) return null
  const frase = fim && !fase ? fraseDoFim(fim) : null
  const titulo = frase ? frase.titulo : fase === 'esperando' ? tituloDaEspera(troca!.faltam.length) : fase === 'entrando' ? 'Entre na outra conta' : 'Reabrindo os agentes…'
  return (
    <section className="conta-cartao" aria-label="Troca de conta do Claude" data-conta-cartao data-conta-fase={fase ?? 'fim'}>
      <header className="conta-cabeca">
        <h3 role="status" data-conta-titulo>
          {titulo}
        </h3>
        {fase && (
          <button type="button" className="conta-botao" aria-expanded={!recolhido} onClick={() => setRecolhido(!recolhido)}>
            {recolhido ? 'Mostrar' : 'Recolher'}
          </button>
        )}
      </header>
      {frase && (
        <p className="conta-texto conta-email" data-conta-fim>
          {frase.texto}
        </p>
      )}
      {!recolhido && fase === 'reabrindo' && (
        <p className="conta-texto" data-conta-reabrindo>
          {[troca!.aviso, 'A conta já trocou. Cada agente reabre quando ficar livre.', textoDosAdiados(troca!.adiados?.map((a) => a.nome))].filter(Boolean).join(' ')}
        </p>
      )}
      {!recolhido && fase && fase !== 'entrando' && troca!.faltam.length > 0 && (
        <ul className="conta-faltam">
          {troca!.faltam.map((a) => (
            <li key={a.id} data-conta-falta={a.id}>
              <span className="conta-email">
                <b>{a.nome}</b> · {MOTIVO_DA_ESPERA[a.motivo]}
              </span>
              <span className="conta-botoes">
                {podeVer(a.motivo) && (
                  <button type="button" className="conta-botao" data-conta-ver aria-label={`Ver ${a.nome}`} onClick={() => void verAgente(a.id)}>
                    Ver
                  </button>
                )}
                {fase === 'reabrindo' && (
                  <button type="button" className="conta-botao" data-conta-adiar aria-label={`Deixar ${a.nome} para depois`} onClick={() => void window.ork.conta.adiar('claude', a.id)}>
                    Deixar este para depois
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!recolhido && fase === 'entrando' && (
        <>
          <p className="conta-texto">Siga o que aparece abaixo. Se o navegador entrar sozinho na conta antiga, saia dela ou use uma janela anônima.</p>
          <TelaDoLogin />
          <p className="uso-nota">Shift+Tab sai do terminal.</p>
        </>
      )}
      <footer className="conta-acoes">
        {(fase === 'esperando' || fase === 'entrando') && (
          <button type="button" className="conta-botao" data-conta-cancelar onClick={() => void window.ork.conta.cancelar('claude')}>
            Cancelar a troca
          </button>
        )}
        {frase && (
          <button type="button" className="conta-botao" data-conta-fechar onClick={() => (mudar({ fim: null }), focarVelocimetro())}>
            Fechar
          </button>
        )}
      </footer>
    </section>
  )
}

/** Montado sempre (mesmo com o velocímetro desligado): uma troca em curso não pode ficar sem tela. */
export function TrocaDeContaNaTela() {
  const { conta, preparo, fim } = usarTroca()
  // janela recarregada ou aberta no meio: o principal não repete um aviso igual, então pergunta ao montar (a conferência
  // do `auth status` não é forçada: vale o intervalo de 30 s do principal)
  useEffect(() => void lerConta().catch(() => undefined), [])
  if (!window.ork.conta || (!preparo && !fim && !emCurso(conta))) return null
  return createPortal(
    <>
      <Cartao conta={conta} fim={fim} />
      {preparo && <Confirmacao preparo={preparo} />}
    </>,
    document.querySelector<HTMLElement>('.app') ?? document.body
  )
}
