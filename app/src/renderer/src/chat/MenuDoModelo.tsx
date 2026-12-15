import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { NoTerminal } from '../../../shared/modelo'
import { esforcoLegivel, esforcosDoMotor, idMarcadoDoCodex, modeloEfetivo, modelosDoMotor, nomeDoModelo, nomeNoMenu, rotuloDoModelo, type Esforco } from '../../../shared/modelos'
import { planoDoCartao } from '../../../shared/planos'
import { trocarModeloDoCartao } from '../estado/caixa'
import { lerEstado } from '../estado/loja'
import '../estilos/chat-aprovacao.css'
import { idMarcadoNoMenu } from './modeloDoMenu'
import { usarMenuComTeclado } from './menuTeclado'
import { usarModelosVistos } from './preferencias'
import { usarListaDeModelos } from './listaDeModelos'

/** Por que o menu está apagado com a conversa ocupada (a troca reabre o processo com `--resume`). */
export const MOTIVO_OCUPADO = 'Ele está trabalhando: troque quando ficar livre (a troca reabre a conversa).'
/** L1 (revisão F2): o estado da conversa ainda não chegou; sem ele, não se sabe se está livre. */
export const MOTIVO_SEM_ESTADO = 'Ainda lendo o estado da conversa: tente de novo em um instante.'
/** U2 (lote 1.9.15): ele pediu algo e o `ork` dele está parado no portão esperando você. */
export const MOTIVO_ESPERA = 'Ocupado: espera você aprovar.'

/**
 * 1.9.15 (D-11): a pílula "Opus 5.5 · alto" da barra vira botão. Menu com o modelo e o esforço (as mesmas listas da Nova
 * conversa: `MODELOS_PADRAO` e `esforcosDoMotor`); escolher faz a mesma troca do `ork modelo` (grava no cartão e reabre o
 * processo, que retoma a conversa). Só com a conversa livre: ocupada, o menu abre apagado e diz o motivo.
 */
export function MenuDoModelo({ no, rotulo, ocupado, motivo = MOTIVO_OCUPADO, real }: { no: NoTerminal; rotulo: string; ocupado: boolean; /** por que está apagado (padrão: trabalhando) */ motivo?: string; /** o modelo que o processo disse ao abrir (C3: marca o item quando o cartão está no padrão) */ real?: string }) {
  const [aberto, setAberto] = useState(false)
  const [aviso, setAviso] = useState('')
  const pilula = useRef<HTMLButtonElement>(null)
  const menu = usarMenuComTeclado(aberto, () => setAberto(false), pilula)
  // L1 (r2): o que o cartão RODA (campos ou --model/--effort da linha de comando), não só o que está nos campos
  const efetivo = modeloEfetivo(no.agente, no.comando, no.modelo, no.esforco)
  // 1.9.16: o menu é do motor do cartão: Claude (apelidos e versões) ou Codex (os ids que o servidor dá, sem apelido)
  const agente = no.agente === 'codex' ? 'codex' : 'claude'
  const lista = usarListaDeModelos()
  const modelos = modelosDoMotor(agente, lista)
  const esforcos = esforcosDoMotor(agente, efetivo.modelo, lista)
  const vistos = usarModelosVistos()
  const conhecido = !efetivo.modelo || modelos.some((m) => m.id === efetivo.modelo)
  const ids = modelos.map((m) => m.id)
  const idMarcado = agente === 'codex' ? idMarcadoDoCodex(efetivo.modelo, real, ids) : idMarcadoNoMenu(no, real, ids)
  const esforcoDito = efetivo.esforco
  // C3: nenhum segmento aceso = o esforço é o padrão do motor; a linha cinza diz isso (e qual é, quando se sabe)
  const esforcoPadrao = esforcoDito ? undefined : rotuloDoModelo(no, real, vistos)?.esforco?.texto

  // L5: com tudo apagado o foco vai ao próprio menu (o Esc dele fecha e o leitor lê o motivo)
  useEffect(() => {
    if (aberto && ocupado) menu.ref.current?.focus()
  }, [aberto, ocupado, menu.ref])

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(''), 6000)
    return () => clearTimeout(t)
  }, [aviso])

  const trocar = (pedido: { modelo?: string; esforco?: Esforco }): void => {
    setAberto(false)
    if (ocupado) return setAviso(motivo)
    const espaco = lerEstado().espaco
    const r = trocarModeloDoCartao({ alvo: no.id, ...pedido }, espaco ? planoDoCartao(espaco, no.id) : null)
    setAviso(r.ok ? '' : r.erro)
    pilula.current?.focus()
  }

  return (
    <span className="chat-modo-caixa aprov-modelo-caixa">
      <button
        ref={pilula}
        className="chat-pilula"
        data-teste="chat-modelo"
        data-ocupado={ocupado || undefined}
        aria-haspopup="menu"
        aria-expanded={aberto}
        title="Modelo e esforço deste agente: troca na hora, com a conversa livre"
        onClick={() => {
          // N6: esperando você aprovar, o menu não tem o que oferecer e, aberto, cobria Aprovar/Recusar (que ficam logo acima):
          // o motivo vai num aviso do tamanho de uma linha, sem abrir o menu
          if (motivo === MOTIVO_ESPERA && ocupado) {
            setAviso(motivo)
            return
          }
          setAberto((a) => !a)
        }}
        // L5: apagado, nenhum item recebe o foco; o Esc na pílula também fecha
        onKeyDown={(e) => {
          if (e.key === 'Escape' && aberto) {
            e.preventDefault()
            e.stopPropagation()
            setAberto(false)
          }
        }}
      >
        {rotulo} <ChevronDown size={10} />
      </button>
      {aberto && (
        <>
          <div className="chat-menu-fundo" onClick={() => setAberto(false)} />
          <div ref={menu.ref} onKeyDown={menu.aoTeclar} tabIndex={-1} className="chat-menu-modo aprov-menu-modelo" data-teste="chat-menu-modelo" role="menu" aria-label="Modelo e esforço">
            {ocupado && <p className="aprov-menu-motivo" data-teste="chat-modelo-motivo" role="status">{motivo}</p>}
            <div className="chat-menu-titulo">Modelo</div>
            {!conhecido && (
              <button role="menuitemradio" aria-checked className="chat-menu-item marcado" disabled>
                <span className="chat-menu-rotulo"><Check size={11} aria-hidden /> {nomeDoModelo(efetivo.modelo, vistos)}</span>
              </button>
            )}
            {modelos.map((m) => {
              const marcado = m.id === idMarcado
              return (
                <button key={m.id} role="menuitemradio" aria-checked={marcado} disabled={ocupado} className={`chat-menu-item${marcado ? ' marcado' : ''}`} data-modelo={m.id} onClick={() => !marcado && trocar({ modelo: m.id })}>
                  <span className="chat-menu-rotulo">{marcado && <Check size={11} aria-hidden />} {nomeNoMenu(m, vistos)}</span>
                </button>
              )
            })}
            <div className="chat-menu-sep" />
            <div className="chat-menu-titulo">Esforço</div>
            <div className="aprov-esforcos" role="group" aria-label="Esforço">
              {esforcos.map((e) => {
                const marcado = e === efetivo.esforco
                return (
                  <button key={e} role="menuitemradio" aria-checked={marcado} disabled={ocupado} className={`aprov-esforco${marcado ? ' marcado' : ''}`} data-esforco={e} onClick={() => !marcado && trocar({ esforco: e })}>
                    {esforcoLegivel(e)}
                  </button>
                )
              })}
            </div>
            {esforcoPadrao && <p className="aprov-esforco-padrao" data-teste="chat-esforco-padrao">Nenhum escolhido: {esforcoPadrao}</p>}
          </div>
        </>
      )}
      {aviso && (
        <span className="aprov-modelo-aviso" role="status" data-teste="chat-modelo-aviso" style={aviso === MOTIVO_ESPERA ? { position: 'static', display: 'block', marginTop: 4 } : undefined}>
          {aviso}
        </span>
      )}
    </span>
  )
}
