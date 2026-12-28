import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Gauge } from 'lucide-react'
import type { EstadoDoUso, MotorDaConta, UsoDaConta } from '../../../shared/usoDaConta'
import '../estilos/uso.css'
import { LinhaDaConta, TrocaDeContaNaTela } from './TrocarConta'
import { haQuanto, NOME_DA_CONTA, porcento, resetaEm, resumoDoSelo, rotuloDaJanela, textoDaCincoH, textoDaFonte, textoSemDado, tomDoUso } from './usoFormato'

// ---------- "Mostrar uso da conta" (Configurações › Geral): só desta janela (localStorage), padrão ligado ----------

const CHAVE = 'orkester.uso.mostrar'
const ouvintes = new Set<() => void>()
const lerPreferencia = (): boolean => {
  try {
    return localStorage.getItem(CHAVE) !== 'nao'
  } catch {
    return true
  }
}
let mostrar = lerPreferencia()

export function definirMostrarUso(ligado: boolean): void {
  mostrar = ligado
  try {
    localStorage.setItem(CHAVE, ligado ? 'sim' : 'nao')
  } catch {
    // sem armazenamento: vale até fechar a janela
  }
  ouvintes.forEach((o) => o())
}

export function usarMostrarUso(): boolean {
  return useSyncExternalStore(
    (o) => (ouvintes.add(o), () => void ouvintes.delete(o)),
    () => mostrar
  )
}

// ---------- o estado vindo do processo principal ----------

function usarUso(): EstadoDoUso {
  const [estado, setEstado] = useState<EstadoDoUso>([])
  useEffect(() => {
    const api = window.ork.uso
    if (!api) return
    let vivo = true
    void api.ler().then((e) => vivo && setEstado(e), () => undefined)
    const cancelar = api.aoMudar((e) => vivo && setEstado(e))
    return () => {
      vivo = false
      cancelar()
    }
  }, [])
  return estado
}

/** Um relógio que só anda enquanto quem o usa está na tela (o "há 5 min" e as janelas que zeram). */
function usarAgora(passoMs: number): number {
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), passoMs)
    return () => clearInterval(t)
  }, [passoMs])
  return agora
}

/** Tira as janelas que já zeraram desde a última vez que o principal olhou. */
const aindaValem = (u: UsoDaConta, agora: number): UsoDaConta | undefined => {
  const janelas = u.janelas.filter((j) => j.reseta === undefined || j.reseta > agora)
  return janelas.length > 0 || u.naoSeAplica?.length ? { ...u, janelas } : undefined
}

function Barra({ usado }: { usado: number }) {
  return (
    <span className="uso-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(usado)}>
      <span className={`uso-barra-cheio uso-${tomDoUso(usado)}`} style={{ width: `${Math.max(2, Math.min(100, usado))}%` }} />
    </span>
  )
}

function ContaNoPainel({ motor, uso, agora, fechar }: { motor: MotorDaConta; uso: UsoDaConta | undefined; agora: number; fechar: () => void }) {
  return (
    <section className="uso-conta" data-uso-conta={motor}>
      <h4 className="uso-conta-titulo">
        {NOME_DA_CONTA[motor]}
        {uso?.plano && <span className="uso-nota"> · plano {uso.plano}</span>}
      </h4>
      <LinhaDaConta motor={motor} fecharPainel={fechar} />
      {!uso ? (
        <p className="uso-nota" data-uso-sem-dado>
          {textoSemDado(motor)}
        </p>
      ) : (
        <>
          {uso.janelas.map((j) => (
            <div className="uso-linha" key={`${j.janela}${j.modelo ?? ''}`} data-uso-janela={j.modelo ? `${j.janela}:${j.modelo}` : j.janela}>
              <span className="uso-rotulo">{rotuloDaJanela(j)}</span>
              <Barra usado={j.usado} />
              <b className={`uso-valor uso-${tomDoUso(j.usado)}`}>{porcento(j.usado)}</b>
              <span className="uso-reseta">{resetaEm(j.reseta, agora)}</span>
            </div>
          ))}
          {textoDaCincoH(uso) && (
            <div className="uso-linha" data-uso-janela="5h" data-uso-nao-se-aplica={uso.naoSeAplica?.includes('5h') ? '' : undefined}>
              <span className="uso-rotulo">5 h</span>
              <span className="uso-nota">{textoDaCincoH(uso)}</span>
            </div>
          )}
          <p className="uso-nota">
            Atualizado {haQuanto(uso.em, agora)} · {textoDaFonte(uso)}
          </p>
        </>
      )}
    </section>
  )
}

function Painel({ estado, ancora, fechar }: { estado: EstadoDoUso; ancora: HTMLElement; fechar: () => void }) {
  const agora = usarAgora(30_000)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const fora = (e: MouseEvent): void => {
      const alvo = e.target as Node
      if (!ref.current?.contains(alvo) && !ancora.contains(alvo)) fechar()
    }
    const tecla = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') fechar()
    }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', tecla)
    }
  }, [ancora, fechar])
  const r = ancora.getBoundingClientRect()
  const validos = estado.map((u) => aindaValem(u, agora)).filter((u): u is UsoDaConta => !!u)
  return createPortal(
    <div ref={ref} className="uso-painel" role="dialog" aria-label="Uso da conta" data-uso-painel style={{ right: Math.max(8, window.innerWidth - r.right), bottom: Math.max(8, window.innerHeight - r.top + 8) }}>
      <h3 className="uso-painel-titulo">Uso da conta</h3>
      <ContaNoPainel motor="claude" uso={validos.find((u) => u.motor === 'claude')} agora={agora} fechar={fechar} />
      <ContaNoPainel motor="codex" uso={validos.find((u) => u.motor === 'codex')} agora={agora} fechar={fechar} />
      <p className="uso-nota uso-rodape">Os números vêm das conversas que você já faz. O Orkester não abre nenhum programa por conta própria para medir.</p>
    </div>,
    // D6 (1.9.16): as cores do tema moram na classe `.app`, não no `body`: fora dela `--painel` não existe e o fundo ficava transparente
    ancora.closest<HTMLElement>('.app') ?? document.body
  )
}

/**
 * O velocímetro no canto de baixo à direita (1.9.17, G): abre o painel com as janelas de cada conta (5 h, semana) e pede
 * ao principal uma releitura do Codex (máx. 1/min). Desligado em Configurações › Geral: nada montado.
 */
export function VelocimetroDoUso() {
  const mostrar = usarMostrarUso()
  return (
    <>
      {mostrar && window.ork.uso ? <VelocimetroLigado /> : null}
      <TrocaDeContaNaTela />
    </>
  )
}

function VelocimetroLigado() {
  const estado = usarUso()
  const agora = usarAgora(60_000)
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  const validos = estado.map((u) => aindaValem(u, agora)).filter((u): u is UsoDaConta => !!u)
  const abrir = (): void => {
    if (!aberto) void window.ork.uso?.ler(true).catch(() => undefined) // o principal responde pelo `uso:mudou` se achar número novo
    setAberto(!aberto)
  }
  const texto = resumoDoSelo(validos)
  const resumo = texto ? `Uso da conta: ${texto}` : 'Uso da conta'
  return (
    <>
      <button ref={botao} type="button" className={`botao-redondo ${aberto ? 'ativo' : ''}`} title={resumo} aria-label={resumo} aria-expanded={aberto} data-uso-velocimetro onClick={abrir}>
        <Gauge size={17} />
      </button>
      {aberto && botao.current && <Painel estado={estado} ancora={botao.current} fechar={() => setAberto(false)} />}
    </>
  )
}
