import { useEffect, useRef, useState } from 'react'
import { ArchiveRestore, X } from 'lucide-react'
import type { OperacaoDoKanban, ResultadoDoKanban, ResumoDaArquivada, Tarefa } from '../../../../shared/kanban'
import { quando } from './PainelDaTarefa'

// O arquivo morto no lugar do painel: a lista (com busca) e uma tarefa arquivada, só para ler e trazer de volta. As
// leituras vão direto pelo canal de aplicar (não gravam nada) e só se repetem quando a busca ou o total muda.

export function PainelDasArquivadas({ espacoId, total, abrir, fechar }: { espacoId: string; total: number; abrir: (numero: number) => void; fechar: () => void }) {
  const [busca, setBusca] = useState('')
  const [lido, setLido] = useState<{ lista: ResumoDaArquivada[]; achadas: number } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    let vale = true
    window.ork.kanban.aplicar(espacoId, { tipo: 'arquivadas', busca }).then(
      (r) => {
        if (!vale) return
        if (r.ok) setLido({ lista: r.arquivadas ?? [], achadas: r.achadas ?? 0 })
        setErro(r.ok ? null : r.erro)
      },
      (e: unknown) => vale && setErro(e instanceof Error ? e.message : String(e))
    )
    return () => {
      vale = false
    }
  }, [espacoId, busca, total])
  return (
    <aside className="kanban-painel" aria-label="Arquivo morto do kanban" data-painel-arquivo>
      <header className="kanban-painel-topo">
        <h3 className="kanban-painel-nome">Arquivadas ({total})</h3>
        <span className="espaco-flex" />
        <button type="button" className="kanban-icone" title="Fechar (Esc)" aria-label="Fechar as arquivadas" onClick={fechar}>
          <X size={16} />
        </button>
      </header>
      <div className="kanban-painel-corpo">
        <p className="suave kanban-dica">Concluídas antigas saem do quadro sozinhas e não contam no limite.</p>
        {total > 0 && <input type="search" value={busca} placeholder="Buscar título, descrição ou #número" aria-label="Buscar nas arquivadas" onChange={(e) => setBusca(e.target.value)} />}
        {lido && !lido.lista.length && <p className="suave kanban-dica">{busca ? 'Nada com essa busca.' : 'Nenhuma tarefa arquivada.'}</p>}
        <ul className="kanban-lixeira">
          {lido?.lista.map((t) => (
            <li key={t.numero} className="kanban-lixeira-item" data-arquivada={t.numero}>
              <div className="kanban-lixeira-dados">
                <span>
                  <span className="kanban-numero">#{t.numero}</span> {t.titulo}
                </span>
                <span className="suave">{t.concluidaEm ? `concluída em ${quando(t.concluidaEm)}` : ''}</span>
              </div>
              <button type="button" className="kanban-botao" data-acao="ver-arquivada" onClick={() => abrir(t.numero)}>
                Ver
              </button>
            </li>
          ))}
        </ul>
        {lido && lido.achadas > lido.lista.length && <p className="suave kanban-dica">Mostrando {lido.lista.length} de {lido.achadas}: use a busca.</p>}
        {erro && (
          <p className="kanban-erro" role="alert">
            {erro}
          </p>
        )}
      </div>
    </aside>
  )
}

interface PropsDaArquivada {
  numero: number
  espacoId: string
  podeEditar: boolean
  aplicar: (operacao: OperacaoDoKanban) => Promise<ResultadoDoKanban>
  fechar: () => void
}

export function PainelDaArquivada({ numero, espacoId, podeEditar, aplicar, fechar }: PropsDaArquivada) {
  const [tarefa, setTarefa] = useState<Tarefa | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const aoFechar = useRef(fechar)
  aoFechar.current = fechar
  useEffect(() => {
    let vale = true
    window.ork.kanban.aplicar(espacoId, { tipo: 'arquivada', numero }).then(
      (r) => {
        if (!vale) return
        if (r.ok && r.arquivada) setTarefa(r.arquivada)
        else aoFechar.current()
      },
      () => vale && aoFechar.current()
    )
    return () => {
      vale = false
    }
  }, [espacoId, numero])
  if (!tarefa) return null
  return (
    <aside className="kanban-painel" aria-label={`Tarefa arquivada #${numero}`} data-painel-arquivada={numero}>
      <header className="kanban-painel-topo">
        <h3 className="kanban-painel-nome">#{numero} · arquivada</h3>
        <span className="espaco-flex" />
        <button type="button" className="kanban-icone" title="Fechar (Esc)" aria-label="Fechar a tarefa arquivada" onClick={fechar}>
          <X size={16} />
        </button>
      </header>
      <div className="kanban-painel-corpo">
        <p>{tarefa.titulo}</p>
        {tarefa.concluidaEm && <p className="suave kanban-dica">Concluída em {quando(tarefa.concluidaEm)}</p>}
        <p style={{ whiteSpace: 'pre-wrap' }}>{tarefa.descricao || 'Sem descrição.'}</p>
        {tarefa.comentarios.map((c, i) => (
          <p key={i} style={{ whiteSpace: 'pre-wrap' }}>
            <span className="suave">
              {quando(c.em)} · {c.por.nome}:
            </span>{' '}
            {c.texto}
          </p>
        ))}
        {erro && (
          <p className="kanban-erro" role="alert">
            {erro}
          </p>
        )}
        {podeEditar && (
          <div className="kanban-acoes">
            <button
              type="button"
              className="kanban-botao"
              data-acao="desarquivar"
              onClick={async () => {
                const r = await aplicar({ tipo: 'desarquivar', numero })
                setErro(r.ok ? null : r.erro)
              }}
            >
              <ArchiveRestore size={13} aria-hidden /> Trazer de volta
            </button>
          </div>
        )}
      </div>
    </aside>
  )
}
