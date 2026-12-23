import { useState } from 'react'
import { MoreHorizontal, X } from 'lucide-react'
import type { EstadoDoAuto, ItemDoAuto } from '../../../../shared/kanbanAuto'
import { LIMITE_MAXIMO, LIMITE_MINIMO } from '../../../../shared/kanbanAuto'
import { ID_DA_COLUNA_AUTO, agruparPorLote, autoEstreita, resumoDoItem, separarItens, seloDoAuto } from './auto'

// A coluna Auto (1.9.11, virtual: não é uma coluna do kanban.json). Fica logo depois da de entrada. Soltar uma tarefa
// aqui abre o "Rodar sozinha". No topo: quantas rodam agora e o limite (1 a 4, da máquina inteira). Na lista, os itens
// que esperam a vez (com ×), os que rodam agora (inclui "espera você", que não ocupa a vaga) e, recolhidos, os recentes
// (só os terminados: erro e feito). Com a fila vazia fica estreita (e abre
// sozinha durante um arrasto, para a soltura ter onde cair).

interface Props {
  estado: EstadoDoAuto
  podeEditar: boolean
  /** Há uma tarefa sendo arrastada: a coluna abre. */
  arrastando: boolean
  /** O arrasto está sobre esta coluna. */
  alvo: boolean
  aberta: number | null
  nomeDoCartao: (id: string) => string | undefined
  aoAbrirTarefa: (numero: number) => void
  aoMudarLimite: (valor: number) => Promise<string | null>
  aoTirar: (numero: number) => Promise<string | null>
  aoDispensar: (itemId: string) => Promise<string | null>
  /** (1.9.23) Tira da fila as do lote que ainda não começaram. */
  aoTirarLote: (loteId: string) => Promise<string | null>
  /** O ⋯ do cabeçalho (esconder a coluna neste espaço). */
  aoMenu: (x: number, y: number) => void
}

function Item({ item: i, p }: { item: ItemDoAuto; p: Props }) {
  const [erro, setErro] = useState<string | null>(null)
  const selo = seloDoAuto(i, i.cartao ? p.nomeDoCartao(i.cartao) : undefined, false)
  const esperaPasta = i.status === 'fila' && !!p.estado.esperandoPasta?.includes(i.id)
  const agir = async (f: () => Promise<string | null>): Promise<void> => setErro(await f())
  return (
    <div className={`kanban-auto-item status-${i.status} ${p.aberta === i.numero ? 'aberta' : ''}`} data-auto-item={i.id} data-status={i.status} data-numero={i.numero} data-lote={i.lote?.id}>
      <button type="button" className="kanban-auto-item-corpo" onClick={() => p.aoAbrirTarefa(i.numero)} title="Abrir a tarefa">
        <span className="kanban-numero">#{i.numero}</span>
        <span className="kanban-auto-titulo">{i.titulo}</span>
        <span className="kanban-auto-resumo suave">{resumoDoItem(i)}</span>
        {selo && i.status !== 'fila' && (
          <span className={`kanban-auto-estado tipo-${selo.tipo}`} data-auto-estado={selo.tipo} title={selo.texto}>
            {selo.texto}
          </span>
        )}
        {esperaPasta && (
          <span className="kanban-auto-estado tipo-fila" data-auto-estado="pasta" title="Outra tarefa está usando a mesma pasta: esta começa quando ela liberar">
            esperando a pasta
          </span>
        )}
        {i.aviso && <span className="kanban-auto-resumo suave">{i.aviso}</span>}
      </button>
      {i.status === 'fila' && p.podeEditar && (
        <button type="button" className="kanban-icone" data-acao="auto-tirar" aria-label={`Tirar a tarefa #${i.numero} da fila`} title="Tirar da fila" onClick={() => void agir(() => p.aoTirar(i.numero))}>
          <X size={14} />
        </button>
      )}
      {i.status === 'erro' && p.podeEditar && (
        <button type="button" className="kanban-botao kanban-auto-dispensar" data-acao="auto-dispensar" title="Esconde este erro; para rodar de novo, solte a tarefa na coluna outra vez" onClick={() => void agir(() => p.aoDispensar(i.id))}>
          Dispensar
        </button>
      )}
      {erro && (
        <p className="kanban-erro" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

export function ColunaAuto(p: Props) {
  const { estado } = p
  const [recentesAbertos, setRecentesAbertos] = useState<boolean | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const { lotes, soltos } = agruparPorLote(estado.itens)
  const { fila: naFila, rodando: rodandoItens, recentes } = separarItens(soltos)
  const esperando = separarItens(estado.itens).fila.length
  const estreita = autoEstreita(estado.itens, p.arrastando)
  // os recentes (terminados) abrem sozinhos enquanto há um erro à vista; o usuário pode fechar e abrir
  const abrirRecentes = recentesAbertos ?? recentes.some((i) => i.status === 'erro')
  const mudarLimite = async (valor: number): Promise<void> => setErro(await p.aoMudarLimite(valor))

  return (
    <section
      className={`kanban-coluna kanban-coluna-auto ${p.alvo ? 'alvo' : ''} ${estreita ? 'estreita' : ''}`}
      data-coluna={ID_DA_COLUNA_AUTO}
      data-papel="auto"
      data-vazia={estreita ? 'sim' : 'nao'}
      aria-label="Coluna Auto"
    >
      <header className="kanban-coluna-topo">
        <h3 className="kanban-coluna-nome">Auto</h3>
        <span className="kanban-coluna-contagem" title="Esperando a vez na fila">
          {esperando}
        </span>
        <button
          type="button"
          className="kanban-icone kanban-coluna-mais"
          aria-label="Menu da coluna Auto"
          title="Opções da coluna Auto"
          data-acao="menu-auto"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            p.aoMenu(r.left, r.bottom + 4)
          }}
        >
          <MoreHorizontal size={14} />
        </button>
      </header>
      {!estreita && (
        <div className="kanban-auto-limite" data-auto-uso>
          <span title="Rodando agora na máquina inteira, de todos os espaços">
            {estado.emUso} de {estado.limite} rodando
          </span>
          <label>
            <span className="suave" title="Quantas tarefas rodam ao mesmo tempo">Limite</span>
            <select
              value={estado.limite}
              disabled={!p.podeEditar}
              data-acao="auto-limite"
              aria-label="Quantas tarefas rodam ao mesmo tempo"
              onChange={(e) => void mudarLimite(Number(e.target.value))}
            >
              {Array.from({ length: LIMITE_MAXIMO - LIMITE_MINIMO + 1 }, (_, k) => LIMITE_MINIMO + k).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {erro && (
        <p className="kanban-erro" role="alert">
          {erro}
        </p>
      )}
      <div className="kanban-coluna-lista">
        {estreita ? (
          <p className="kanban-coluna-vazia suave">Solte aqui para rodar sozinha.</p>
        ) : (
          <>
            {lotes.map((l) => (
              <div key={l.id} className="kanban-auto-lote" role="group" aria-label={l.texto} data-auto-lote={l.id}>
                <p className="kanban-auto-grupo">
                  <span data-auto-lote-texto>{l.texto}</span>
                  <span className="espaco-flex" />
                  {l.temNaFila && p.podeEditar && (
                    <button
                      type="button"
                      className="kanban-botao kanban-auto-dispensar"
                      data-acao="auto-tirar-lote"
                      title="Tira da fila as que ainda não começaram; as que rodam continuam"
                      onClick={() => void p.aoTirarLote(l.id).then(setErro)}
                    >
                      Tirar o lote
                    </button>
                  )}
                </p>
                {l.itens.map((i) => (
                  <Item key={i.id} item={i} p={p} />
                ))}
              </div>
            ))}
            {naFila.map((i) => (
              <Item key={i.id} item={i} p={p} />
            ))}
            {!esperando && !p.arrastando && <p className="kanban-coluna-vazia suave">Fila vazia. Solte uma tarefa aqui.</p>}
            {p.arrastando && <p className="kanban-auto-soltar suave">Solte aqui para rodar sozinha.</p>}
            {rodandoItens.length > 0 && (
              <div className="kanban-auto-rodando" data-auto-rodando>
                <p className="kanban-auto-grupo">
                  Rodando <span className="kanban-pasta-contagem">{rodandoItens.length}</span>
                </p>
                {rodandoItens.map((i) => (
                  <Item key={i.id} item={i} p={p} />
                ))}
              </div>
            )}
            {recentes.length > 0 && (
              <div className="kanban-pasta kanban-auto-recentes" data-auto-recentes>
                <button type="button" className="kanban-pasta-topo" aria-expanded={abrirRecentes} onClick={() => setRecentesAbertos(!abrirRecentes)}>
                  <span className="kanban-pasta-nome">Recentes</span>
                  <span className="kanban-pasta-contagem">{recentes.length}</span>
                </button>
                {abrirRecentes && (
                  <div className="kanban-pasta-tarefas">
                    {[...recentes].reverse().map((i) => (
                      <Item key={i.id} item={i} p={p} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
