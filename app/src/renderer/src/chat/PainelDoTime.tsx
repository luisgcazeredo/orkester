import { useEffect, useMemo, useState } from 'react'
import { Kanban, Loader, Plus, Square, Users } from 'lucide-react'
import type { MembroDoTime, TimeDaConversa } from '../../../shared/api'
import { COR_AGENTE } from '../nos/icones'
import { confirmar } from '../ui/Perguntas'
import '../estilos/chat.css'
import { avisoDaBarraDoTime, grupoDe, ordenarTime, palavraDoEstado, resumirTime, rotuloDaLinha, tempoNoEstado, textoDoResumo } from './dadosDoTime'

export { avisoDaBarraDoTime }

/**
 * 1.9.14 (D1-front): o painel do time ao lado da conversa do Maestro (312 px; 272 abaixo de 1100). Lê `window.ork.time`
 * e relê quando o principal avisa (`aoMudar`). A montagem na página e o que "abrir a conversa" faz são da página (Frente C):
 * o painel só avisa quem foi clicado. Sem a chave "Como o Maestro age" (é da 1.9.15).
 */
export interface PropsDoPainelDoTime {
  /** id do cartão do Maestro (a raiz do time). */
  raiz: string
  /** o time lido (uma leitura por tela: quem monta o painel passa o resultado de `usarTime`). */
  time: TimeDaConversa | null
  carregou: boolean
  /** a linha marcada (a conversa aberta agora); a raiz quando é a do Maestro. */
  aberto: string
  aoAbrir(membro: MembroDoTime): void
  /** abre a tarefa no Kanban. */
  aoAbrirTarefa(numero: number): void
  /** "+ Agente": a Nova conversa da C já "no time de <Maestro>". */
  aoNovoAgente(maestro: MembroDoTime): void
  aoVerNoKanban(): void
  /** sigla e cor de cada um, as mesmas da lista de conversas (únicas). */
  avatares?: ReadonlyMap<string, { sigla: string; matiz: number }>
  /** quem do time foi fechado (o principal não o lê mais): aparece "fechado" com Reabrir. */
  fechados?: ReadonlyArray<{ id: string; nome: string; funcao?: string }>
  aoReabrir?(id: string): void
}

function usarAgora(ligado: boolean): number {
  const [agora, pôr] = useState(() => Date.now())
  useEffect(() => {
    if (!ligado) return
    const t = setInterval(() => pôr(Date.now()), 15000)
    return () => clearInterval(t)
  }, [ligado])
  return agora
}

function Avatar({ m, av }: { m: MembroDoTime; av?: { sigla: string; matiz: number } }) {
  const g = grupoDe(m)
  const inicial = av?.sigla ?? (m.nome.trim()[0] ?? '?').toUpperCase()
  const estilo = av ? ({ '--matiz': av.matiz } as React.CSSProperties) : { color: COR_AGENTE[m.agente] }
  return (
    <span className={`time-avatar${av ? ' com-matiz' : ''}`} aria-hidden="true" style={estilo}>
      <span className="time-inicial">{inicial}</span>
      <span className={`time-bolinha ${m.situacao}`}>{m.situacao === 'trabalhando' ? <Loader size={9} className="chat-giro" /> : null}</span>
      {g === 'maestro' ? <span className="time-maestro-marca" /> : null}
    </span>
  )
}

export function PainelDoTime({ raiz, time, carregou, aberto, aoAbrir, aoAbrirTarefa, aoNovoAgente, aoVerNoKanban, avatares, fechados = [], aoReabrir }: PropsDoPainelDoTime) {
  const [parando, pôrParando] = useState(false)
  const membros = useMemo(() => ordenarTime(time?.membros ?? []), [time])
  const resumo = useMemo(() => resumirTime(membros), [membros])
  const agora = usarAgora(membros.length > 0)
  const maestro = membros.find((m) => m.nivel === 0)

  if (!time) {
    return (
      <aside className="time-painel" data-teste="time-painel" aria-label="Time">
        <div className="time-topo">
          <strong className="time-titulo">Time</strong>
        </div>
        <p className="time-vazio">{carregou ? 'Esta conversa não está aberta.' : 'Carregando…'}</p>
      </aside>
    )
  }

  const parar = async (): Promise<void> => {
    // 2 ou mais trabalhando: a rodada de todos se perde; pergunta antes (1 só é o que o botão diz)
    if (resumo.trabalhando + resumo.espera >= 2) {
      const r = await confirmar({
        titulo: 'Parar todos?',
        mensagem: `Interrompe ${resumo.trabalhando + resumo.espera} agentes no meio da rodada. Nada é desfeito e ninguém é fechado, mas o que estava em curso se perde.`,
        botoes: [
          { rotulo: 'Cancelar', valor: 'cancelar' },
          { rotulo: 'Parar todos', valor: 'parar', perigo: true }
        ]
      })
      if (r.botao !== 'parar') return
    }
    pôrParando(true)
    window.ork.time
      .parar(raiz, true)
      .catch(() => undefined)
      .finally(() => pôrParando(false))
  }
  const alguemRoda = resumo.trabalhando > 0 || resumo.espera > 0

  return (
    <aside className="time-painel" data-teste="time-painel" aria-label={`Time, ${resumo.total} ${resumo.total === 1 ? 'agente' : 'agentes'}`}>
      <div className="time-topo">
        <strong className="time-titulo"><Users size={13} aria-hidden /> Time <span className="time-total">{resumo.total}</span></strong>
        <button className="time-parar" data-teste="time-parar" onClick={() => void parar()} disabled={parando || !alguemRoda} title="Interrompe o Maestro e todos os agentes do time. Nada é desfeito e ninguém é fechado.">
          <Square size={9} fill="currentColor" /> Parar todos
        </button>
      </div>
      <p className="time-resumo" data-teste="time-resumo" aria-label={textoDoResumo(resumo) || undefined}>
        {resumo.total <= 1 ? (
          'Ninguém no time ainda.'
        ) : (
          <>
            {resumo.trabalhando > 0 && <span className="time-conta"><i className="time-ponto trabalhando" /> {resumo.trabalhando} trabalhando</span>}
            {resumo.espera > 0 && <span className="time-conta"><i className="time-ponto pergunta" /> {resumo.espera} {resumo.espera === 1 ? 'espera' : 'esperam'} você</span>}
            {resumo.livres > 0 && <span className="time-conta"><i className="time-ponto livre" /> {resumo.livres} {resumo.livres === 1 ? 'livre' : 'livres'}</span>}
            {resumo.naoAbriu > 0 && <span className="time-conta"><i className="time-ponto" /> {resumo.naoAbriu} ainda não {resumo.naoAbriu === 1 ? 'abriu' : 'abriram'}</span>}
          </>
        )}
      </p>
      <ul className="time-lista" role="list">
        {membros.map((m) => {
          const g = grupoDe(m)
          const tarefa = m.tarefas[0]
          const tempo = tempoNoEstado(m.desde, agora)
          const marcado = m.id === aberto
          return (
            <li key={m.id} className={`time-linha ${g}${marcado ? ' marcada' : ''}`} data-teste="time-linha" data-id={m.id} data-situacao={m.situacao}>
              <button className="time-abrir" onClick={() => aoAbrir(m)} aria-current={marcado ? 'true' : undefined} aria-label={rotuloDaLinha(m, agora)} title={rotuloDaLinha(m, agora)}>
                <Avatar m={m} av={avatares?.get(m.id)} />
                <span className="time-corpo">
                  <span className="time-nome-linha">
                    <span className="time-nome">{m.nome}</span>
                    {m.funcao ? <span className="time-selo">{m.funcao}</span> : null}
                    {tempo ? <span className="time-tempo">{tempo}</span> : null}
                  </span>
                  <span className="time-estado-linha">
                    <span className={`time-estado ${m.situacao}`}>{palavraDoEstado(m)}</span>
                  </span>
                  {m.ultimaAcao ? <span className="time-acao">{m.ultimaAcao.texto}</span> : null}
                </span>
              </button>
              {tarefa ? (
                <button className="time-tarefa" onClick={() => aoAbrirTarefa(tarefa.numero)} title={`Abrir #${tarefa.numero} no Kanban`}>
                  <span className="time-tarefa-numero">#{tarefa.numero}</span> {tarefa.titulo}
                </button>
              ) : null}
            </li>
          )
        })}
        {fechados.map((f) => (
          <li key={f.id} className="time-linha fechado" data-teste="time-linha-fechado" data-id={f.id}>
            <div className="time-abrir time-fechado-corpo">
              <span className="time-avatar" aria-hidden="true">
                <span className="time-inicial">{(f.nome.trim()[0] ?? '?').toUpperCase()}</span>
              </span>
              <span className="time-corpo">
                <span className="time-nome-linha">
                  <span className="time-nome">{f.nome}</span>
                  {f.funcao ? <span className="time-selo">{f.funcao}</span> : null}
                </span>
                <span className="time-estado-linha">fechado</span>
              </span>
              <button className="time-botao" data-teste="time-reabrir" onClick={() => aoReabrir?.(f.id)}>Reabrir</button>
            </div>
          </li>
        ))}
      </ul>
      <div className="time-rodape">
        <button className="time-botao" data-teste="time-novo-agente" onClick={() => maestro && aoNovoAgente(maestro)} disabled={!maestro}>
          <Plus size={12} /> Agente
        </button>
        <button className="time-botao" data-teste="time-ver-kanban" onClick={aoVerNoKanban}>
          <Kanban size={12} /> Ver no Kanban
        </button>
      </div>
    </aside>
  )
}
