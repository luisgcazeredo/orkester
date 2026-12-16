import { useEffect, useRef, useState } from 'react'
import { Activity, Map as IconeMapa, Minus, Moon, PanelLeft, PanelRight, Plus, Scan, Sun } from 'lucide-react'
import type { AgenteDoPanorama } from '../../../shared/api'
import { temaEscuro, temaOposto } from '../../../shared/temas'
import {
  alternarExplorador,
  alternarLateral,
  alternarMiniMapa,
  definirCamera,
  definirTema,
  abrirEspaco,
  enquadrarNo,
  lerEstado,
  planoAtual,
  planoDe,
  usarLoja
} from '../estado/loja'
import { IconeDoAgente } from '../nos/IconeDoAgente'
import { irParaPagina } from '../casca/paginas'
import { usarPanorama } from '../paginas/panorama'
import { agentesTrabalhando, haQuantoTrabalha, relerAoVoltar } from './agentesTrabalhando'
import { VelocimetroDoUso } from './UsoDaConta'
import { BotaoAndares, IndicadorAndar } from './Andares'
import {
  caixaDoDesenho,
  caixaDoNo,
  enquadrar,
  lerViewport,
  telaParaQuadro,
  uniao,
  zoomEm,
  type Caixa
} from '../quadro/geometria'

function caixaDoConteudo(): Caixa | null {
  const plano = planoAtual()
  if (!plano) return null
  return uniao([...plano.nos.map(caixaDoNo), ...plano.desenhos.map(caixaDoDesenho)])
}

export function zoomPeloCentro(fator: number | 'inicial'): void {
  const cam = planoAtual()!.camera
  const { largura, altura } = lerViewport()
  const zoom = fator === 'inicial' ? 1 : cam.zoom * fator
  definirCamera(zoomEm(cam, zoom, { x: largura / 2, y: altura / 2 }))
}

export function enquadrarTudo(): void {
  const caixa = caixaDoConteudo()
  if (caixa) definirCamera(enquadrar(caixa))
}

export function BotaoLateral() {
  return (
    <div className="canto-esquerdo">
      <button className="botao-redondo" title="Mostrar ou esconder os espaços" onClick={alternarLateral}>
        <PanelLeft size={17} />
      </button>
      <IndicadorAndar />
    </div>
  )
}

export function CantoSuperior() {
  const tema = usarLoja((e) => e.preferencias.tema)
  const explorador = usarLoja((e) => e.explorador.aberto)
  return (
    <div className="canto-superior">
      <button
        className={`botao-redondo ${explorador ? 'ativo' : ''}`}
        title="Arquivos e pastas (Ctrl+Shift+E)"
        onClick={alternarExplorador}
      >
        <PanelRight size={16} />
      </button>
      <button className="botao-redondo" title="Ver tudo" onClick={enquadrarTudo}>
        <Scan size={16} />
      </button>
      <button
        className="botao-redondo"
        title={temaEscuro(tema) ? 'Tema claro' : 'Tema escuro'}
        onClick={() => definirTema(temaOposto(tema))}
      >
        {temaEscuro(tema) ? <Sun size={16} /> : <Moon size={16} />}
      </button>
    </div>
  )
}

function MiniMapa() {
  const espaco = usarLoja((e) => (e.espaco ? planoDe(e.espaco) : null))!
  const { largura, altura } = lerViewport()
  const visivel: Caixa = (() => {
    const a = telaParaQuadro({ x: 0, y: 0 }, espaco.camera)
    return { x: a.x, y: a.y, largura: largura / espaco.camera.zoom, altura: altura / espaco.camera.zoom }
  })()
  const tudo = uniao([visivel, ...espaco.nos.map(caixaDoNo), ...espaco.desenhos.map(caixaDoDesenho)])!
  const L = 200
  const A = 130
  const escala = Math.min(L / tudo.largura, A / tudo.altura) * 0.9
  const ox = (L - tudo.largura * escala) / 2 - tudo.x * escala
  const oy = (A - tudo.altura * escala) / 2 - tudo.y * escala
  const ret = (c: Caixa) => ({ x: c.x * escala + ox, y: c.y * escala + oy, width: c.largura * escala, height: c.altura * escala })

  return (
    <svg
      className="mini-mapa"
      width={L}
      height={A}
      onPointerDown={(e) => {
        const caixa = e.currentTarget.getBoundingClientRect()
        const alvo = { x: (e.clientX - caixa.left - ox) / escala, y: (e.clientY - caixa.top - oy) / escala }
        const cam = espaco.camera
        definirCamera({ ...cam, x: largura / 2 - alvo.x * cam.zoom, y: altura / 2 - alvo.y * cam.zoom })
      }}
    >
      {espaco.nos.map((n) => (
        <rect key={n.id} {...ret(caixaDoNo(n))} rx={2} className={`mini-no mini-${n.tipo}`} />
      ))}
      <rect {...ret(visivel)} rx={3} className="mini-visivel" />
    </svg>
  )
}

function AgentesTrabalhando() {
  const { panorama, recarregar } = usarPanorama()
  const espacoAtual = usarLoja((e) => e.espaco?.id)
  const [aberto, definirAberto] = useState(false)
  const [agora, definirAgora] = useState(() => Date.now())
  const caixa = useRef<HTMLDivElement>(null)
  const lista = agentesTrabalhando(panorama?.agentes ?? [])

  useEffect(() => {
    if (!aberto) return
    definirAgora(Date.now())
    const relogio = window.setInterval(() => definirAgora(Date.now()), 30_000)
    const tecla = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        definirAberto(false)
        e.stopPropagation()
      }
    }
    const fora = (e: PointerEvent): void => {
      if (!caixa.current?.contains(e.target as Node)) definirAberto(false)
    }
    document.addEventListener('keydown', tecla)
    document.addEventListener('pointerdown', fora)
    return () => {
      window.clearInterval(relogio)
      document.removeEventListener('keydown', tecla)
      document.removeEventListener('pointerdown', fora)
    }
  }, [aberto])

  // janela oculta pausa a leitura: ao voltar (visível/foco) relê já, para não mostrar lista velha
  useEffect(() => relerAoVoltar(document, window, recarregar), [recarregar])

  // outro espaço: a janela passa para ele (como o seletor do Kanban); se ele abriu em outra janela, aquela vem à frente e aqui não enquadra
  const ir = async (agente: AgenteDoPanorama): Promise<void> => {
    definirAberto(false)
    if (agente.espacoId !== espacoAtual) await abrirEspaco(agente.espacoId)
    if (lerEstado().espaco?.id !== agente.espacoId) return
    irParaPagina('quadro')
    requestAnimationFrame(() => enquadrarNo(agente.id))
  }

  return (
    <div className="contexto-caixa" ref={caixa}>
      {aberto && (
        <section className="painel-contexto" aria-label="Agentes trabalhando agora" data-agentes-trabalhando-painel>
          <header>Agentes trabalhando agora</header>
          {lista.length ? (
            lista.map((agente) => {
              const desde = haQuantoTrabalha(agente.desde, agora)
              return (
                <button className="contexto-terminal" key={agente.id} title={agente.nome} data-agente-trabalhando={agente.id} onClick={() => void ir(agente)}>
                  <IconeDoAgente agente={agente.agente} />
                  <span className="contexto-nome">{agente.nome}</span>
                  <span className="contexto-situacao trabalhando">trabalhando</span>
                  <span className="contexto-valor">{desde}</span>
                </button>
              )
            })
          ) : (
            <p className="contexto-vazio">Ninguém trabalhando agora.</p>
          )}
        </section>
      )}
      <button
        className={`botao-redondo botao-com-selo ${aberto ? 'ativo' : ''}`}
        title={lista.length ? `Agentes trabalhando agora: ${lista.length}` : 'Agentes trabalhando agora: ninguém'}
        aria-label="Agentes trabalhando agora"
        aria-expanded={aberto}
        data-agentes-trabalhando
        onClick={() => definirAberto((valor) => !valor)}
      >
        <Activity size={17} />
        {lista.length > 0 && <span className="selo-contagem">{lista.length > 99 ? '99+' : lista.length}</span>}
      </button>
    </div>
  )
}

export function CantoInferior() {
  const zoom = usarLoja((e) => (e.espaco ? planoDe(e.espaco).camera.zoom : 1))
  const aberto = usarLoja((e) => e.miniMapa)
  return (
    <div className="canto-inferior">
      {aberto && <MiniMapa />}
      <div className="canto-inferior-linha">
        <BotaoAndares />
        <button className={`botao-redondo ${aberto ? 'ativo' : ''}`} title="Mini-mapa" onClick={alternarMiniMapa}>
          <IconeMapa size={16} />
        </button>
        <VelocimetroDoUso />
        <AgentesTrabalhando />
        <div className="pilula zoom">
          <button title="Diminuir (Ctrl -)" onClick={() => zoomPeloCentro(1 / 1.2)}>
            <Minus size={16} />
          </button>
          <button className="zoom-valor" title="Voltar a 100% (Ctrl 0)" onClick={() => zoomPeloCentro('inicial')}>
            {Math.round(zoom * 100)}%
          </button>
          <button title="Aumentar (Ctrl +)" onClick={() => zoomPeloCentro(1.2)}>
            <Plus size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
