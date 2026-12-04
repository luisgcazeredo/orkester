import type { PointerEvent as EventoDePonteiro } from 'react'
import { MessageSquare } from 'lucide-react'
import type { AgenteDoKanban, Tarefa } from '../../../../shared/kanban'
import { TEXTO_DA_SITUACAO, chipsNaTela, type Chip } from './filtros'
import { etiquetasDoCartao, haQuanto, resumoDaDescricao } from './resumo'
import type { Selo } from './auto'

// Uma tarefa na coluna: número e etiquetas (até 2 e +N, menos a igual à pasta), título (até 3 linhas), o resumo da descrição (1.9.11), um chip por agente da lista "trabalhando" (nome +
// ponto de situação; quem fechou fica cinza, sem sufixo; na coluna final nem aparece) e quantos comentários tem. Entregue a
// alguém (1.9.8b, em qualquer coluna), o primeiro chip é `→ X`, com `· na fila` enquanto o pedido espera na caixa
// dele. Clique (ou Enter) abre o painel; arrastar é com o ponteiro, a partir daqui (ver PaginaKanban).

interface Props {
  tarefa: Tarefa
  agentes: readonly AgenteDoKanban[]
  /** As tarefas com o pedido da entrega ainda na caixa de quem recebe (`naFila` da leitura). */
  naFila?: readonly number[]
  /** Coluna final: cartão compacto (sem resumo, sem "há X", sem chip de agente fechado). */
  final?: boolean
  aberta: boolean
  arrastando: boolean
  /** Fantasma que segue o ponteiro durante o arrasto: sem eventos e fora da ordem de tabulação. */
  fantasma?: boolean
  aoApertar?: (e: EventoDePonteiro<HTMLDivElement>, numero: number) => void
  aoAbrir?: (numero: number) => void
  /** 1.9.11: o selo da coluna Auto ("Auto · rodando em X", "espera você", "erro: …", "entregou"). */
  selo?: Selo | null
  /** Só no selo de erro: esconde o erro (a tarefa pode entrar de novo na fila sem ruído). */
  aoDispensar?: () => void
}

/** Agente que já não está aberto: o chip fica cinza, sem risco (1.9.11, P2). */
export const estaFechado = (c: Chip): boolean => c.situacao === 'sem-cartao' || c.situacao === 'encerrado'

// 1.9.11: fechado (sem cartão ou encerrado) não leva sufixo no cartão (a dica diz "fechado no quadro"); no painel
// (`painel`) o chip diz "· fechado no quadro". Numa pergunta, o chip diz "· espera resposta" (pede ação sua).
export function ChipDeAgente({ chip, extra, entrega, painel }: { chip: Chip; extra?: string; /** o chip `→ X` de quem recebeu */ entrega?: boolean; /** no painel da tarefa */ painel?: boolean }) {
  const sufixo = estaFechado(chip) ? (painel ? ' · fechado no quadro' : '') : extra ? ` · ${extra}` : chip.situacao === 'pergunta' ? ' · espera resposta' : ''
  return (
    <span className={`kanban-chip situacao-${chip.situacao}`} title={`${entrega ? 'Entregue a ' : ''}${chip.nome}: ${estaFechado(chip) ? 'fechado no quadro' : TEXTO_DA_SITUACAO[chip.situacao]}`} data-situacao={chip.situacao} data-id={chip.id} data-entrega={entrega ? 'sim' : undefined}>
      <span className="kanban-ponto" aria-hidden />
      <span className="kanban-chip-nome">{entrega ? `→ ${chip.nome}` : chip.nome}</span>
      {sufixo && <span className="kanban-chip-extra">{sufixo}</span>}
    </span>
  )
}

export function TarefaNoKanban({ tarefa: t, agentes, naFila, final, aberta, arrastando, fantasma, aoApertar, aoAbrir, selo, aoDispensar }: Props) {
  const { entrega, outros: todos } = chipsNaTela(t, agentes, naFila)
  // na coluna final quem trabalhou é histórico: o cartão não mostra agente fechado (o painel mostra)
  const chips = final ? todos.filter((c) => !estaFechado(c)) : todos
  const resumo = final ? '' : resumoDaDescricao(t.descricao)
  const { mostrar: etiquetas, mais: maisEtiquetas } = etiquetasDoCartao(t.etiquetas, t.pasta)
  const nomes = chips.map((c) => c.nome).join(', ')
  const classes = ['kanban-tarefa', aberta && 'aberta', arrastando && 'arrastando', fantasma && 'fantasma', selo?.tipo === 'fila' && 'na-fila-do-auto'].filter(Boolean).join(' ')
  return (
    <div
      className={classes}
      data-numero={fantasma ? undefined : t.numero}
      role={fantasma ? undefined : 'button'}
      tabIndex={fantasma ? -1 : 0}
      aria-hidden={fantasma || undefined}
      aria-label={fantasma ? undefined : `Tarefa #${t.numero}: ${t.titulo}${entrega ? `, entregue a ${entrega.nome}` : ''}${nomes ? `, com ${nomes}` : ''}${selo ? `, ${selo.texto}` : ''}`}
      aria-pressed={fantasma ? undefined : aberta}
      onPointerDown={fantasma ? undefined : (e) => aoApertar?.(e, t.numero)}
      onKeyDown={
        fantasma
          ? undefined
          : (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                aoAbrir?.(t.numero)
              }
            }
      }
    >
      <div className="kanban-tarefa-topo">
        <span className="kanban-numero">#{t.numero}</span>
        {(etiquetas.length > 0 || maisEtiquetas > 0) && (
          <span className="kanban-tarefa-etiquetas" aria-label="Etiquetas" title={t.etiquetas.join(', ')}>
            {etiquetas.map((e) => (
              <span key={e} className="kanban-tarefa-etiqueta">
                · {e}
              </span>
            ))}
            {maisEtiquetas > 0 && <span className="kanban-tarefa-etiqueta">+{maisEtiquetas}</span>}
          </span>
        )}
        <span className="espaco-flex" />
        {t.comentarios.length > 0 && (
          <span className="kanban-tarefa-comentarios" title={`${t.comentarios.length} comentário${t.comentarios.length === 1 ? '' : 's'}`}>
            <MessageSquare size={12} aria-hidden />
            {t.comentarios.length}
          </span>
        )}
      </div>
      <p className="kanban-tarefa-titulo" title={t.titulo}>
        {t.titulo}
      </p>
      {resumo && <p className="kanban-tarefa-resumo">{resumo}</p>}
      {selo && (
        <div className={`kanban-auto-selo tipo-${selo.tipo}`} data-auto-selo={selo.tipo} title={selo.texto}>
          <span className="kanban-auto-selo-texto">{selo.texto}</span>
          {aoDispensar && !fantasma && (
            <button
              type="button"
              className="kanban-auto-selo-dispensar"
              data-acao="auto-dispensar-selo"
              aria-label="Dispensar o erro do Auto"
              title="Dispensar o erro"
              // o clique não vira arrasto nem abre o painel da tarefa
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                aoDispensar()
              }}
            >
              dispensar
            </button>
          )}
        </div>
      )}
      {(entrega || chips.length > 0) && (
        <div className="kanban-chips" aria-label="Trabalhando nela">
          {entrega && <ChipDeAgente chip={entrega} entrega extra={entrega.naFila ? 'na fila' : undefined} />}
          {chips.map((c) => (
            <ChipDeAgente key={c.id} chip={c} />
          ))}
          {!final && <span className="kanban-tarefa-tempo" title="Última mudança nesta tarefa">{haQuanto(t.atualizadaEm, Date.now())}</span>}
        </div>
      )}
    </div>
  )
}
