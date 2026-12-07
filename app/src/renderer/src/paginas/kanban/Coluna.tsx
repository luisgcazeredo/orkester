import { Fragment, useEffect, useMemo, useRef, useState, type PointerEvent as EventoDePonteiro } from 'react'
import { ChevronDown, ChevronRight, Folder, FolderOpen, MoreHorizontal, Plus, Timer } from 'lucide-react'
import type { AgenteDoKanban, Tarefa } from '../../../../shared/kanban'
import { DEMANDAS_VAZIA, textoDoCoordenador, type ColunaNaTela, type MaestroDaLeitura } from './filtros'
import { agruparEmPastas, estaRecolhida, mesmaPasta, pastaAtual, type Recolhidas } from './pastas'
import { TarefaNoKanban } from './TarefaNoKanban'
import type { Selo } from './auto'
import { limiteCurto, rotuloDoLimite } from './resumo'

// Uma coluna: cabeçalho com nome e contagem (duplo clique renomeia), as tarefas que passam nos filtros e, durante um
// arrasto que passa por ela, a vaga onde a tarefa vai cair. A coluna de entrada (Demandas) tem no topo o campo
// "+ Demanda": Enter cria e o campo continua aberto para a próxima, Esc fecha; vazia, ensina o próximo passo. A de
// delegar (a do coordenador do espaço, se ele tem um) diz no cabeçalho quem coordena e como está, que a função não está
// aberta ou que o espaço está sem coordenador; sem o coordenador aberto, ela não acende no arrasto. Pasta aberta: ícone
// no cabeçalho e as tarefas dela com uma borda à esquerda.

interface Props {
  coluna: ColunaNaTela
  agentes: readonly AgenteDoKanban[]
  /** O cartão vivo do coordenador (leitura). */
  maestro: MaestroDaLeitura | null
  /** A função que coordena o espaço (leitura); null = o espaço não tem coordenador. */
  coordenador: string | null
  /** As tarefas com o pedido da entrega ainda na caixa de quem recebe. */
  naFila: readonly number[]
  filtrando: boolean
  aberta: number | null
  /** Número da tarefa sendo arrastada (de qualquer coluna). */
  arrastada: number | null
  /** Índice da vaga nesta coluna (entre as visíveis, sem a arrastada); null = a soltura não é aqui. */
  vaga: number | null
  podeEditar: boolean
  /** Campo "+ Demanda" aberto (só na coluna de entrada). */
  demandaAberta: boolean
  aoAbrirDemanda: () => void
  aoFecharDemanda: () => void
  /** Cria a demanda; devolve o erro (ou null) para o campo mostrar. */
  aoCriarDemanda: (titulo: string) => Promise<string | null>
  aoApertar: (e: EventoDePonteiro<HTMLDivElement>, numero: number) => void
  aoAbrir: (numero: number) => void
  aoRenomear: (nome: string) => void
  /** O que o usuário deixou aberto ou recolhido (por coluna e pasta). */
  recolhidas: Recolhidas
  /** Há busca no topo: as pastas com resultado abrem. */
  buscando: boolean
  aoAlternarPasta: (colunaId: string, pasta: string, recolher: boolean) => void
  /** 1.9.7: o menu ⋯ da coluna (organizar em pastas por versão ou etiquetas, e o automático na coluna final). */
  aoMenu?: (x: number, y: number) => void
  /** 1.9.11: o selo "Auto · …" da tarefa (e o item, para dispensar o erro); null = sem selo. */
  seloDe?: (t: Tarefa) => { selo: Selo; itemId: string } | null
  aoDispensar?: (itemId: string) => void
  /** 1.9.12 (M5): cartões compactos (número e título). A coluna final é sempre compacta. */
  compacto?: boolean
}

function CampoDeDemanda({ aoCriar, aoFechar }: { aoCriar: (titulo: string) => Promise<string | null>; aoFechar: () => void }) {
  const [titulo, setTitulo] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [criando, setCriando] = useState(false)
  const campo = useRef<HTMLInputElement>(null)
  // foca ao abrir e de novo quando o pedido termina: o campo fica `disabled` enquanto cria, e desabilitado perde o foco
  // (focar dentro do próprio `criar`, antes de reabilitar, não pega) — sem isto a próxima demanda ou o Esc não chegam nele
  useEffect(() => {
    if (!criando) campo.current?.focus()
  }, [criando])
  const criar = async (): Promise<void> => {
    if (!titulo.trim() || criando) return
    setCriando(true)
    const falhou = await aoCriar(titulo.trim())
    setCriando(false)
    setErro(falhou)
    if (!falhou) setTitulo('')
  }
  return (
    <div className="kanban-demanda">
      <input
        ref={campo}
        className="kanban-demanda-campo"
        value={titulo}
        maxLength={120}
        placeholder="Nova demanda + Enter (Esc fecha)"
        aria-label="Nova demanda"
        disabled={criando}
        onChange={(e) => setTitulo(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void criar()
          } else if (e.key === 'Escape') {
            e.stopPropagation()
            aoFechar()
          }
        }}
      />
      {erro && (
        <p className="kanban-erro" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

export function Coluna(p: Props) {
  const { coluna, agentes, maestro, filtrando, aberta, arrastada, vaga, podeEditar, aoApertar, aoAbrir, aoRenomear } = p
  const [renomeando, setRenomeando] = useState(false)
  const [nome, setNome] = useState(coluna.nome)
  const delegar = coluna.papel === 'delegar'
  const entrada = coluna.papel === 'entrada'
  const contagem = filtrando || coluna.visiveis.length !== coluna.todas.length ? `${coluna.visiveis.length} de ${coluna.todas.length}` : String(coluna.todas.length)
  const terminar = (salvar: boolean): void => {
    setRenomeando(false)
    if (salvar && nome.trim() && nome.trim() !== coluna.nome) aoRenomear(nome.trim())
  }
  // 1.9.7 K2: as sem pasta no alto e depois as pastas (a mais nova primeiro); no Feito só a pasta atual nasce aberta
  const agrupada = useMemo(() => agruparEmPastas(coluna.visiveis), [coluna.visiveis])
  const atual = useMemo(() => (coluna.final ? pastaAtual(coluna.todas) : null), [coluna.final, coluna.todas])
  // a vaga conta só as que ficam (sem a arrastada): o índice bate com `posicaoDaSoltura` e com a ordem desenhada
  let restantes = 0
  const desenhar = (t: Tarefa) => {
    const indice = t.numero === arrastada ? -1 : restantes++
    const doAuto = p.seloDe?.(t) ?? null
    return (
      <Fragment key={t.numero}>
        {vaga !== null && indice === vaga && <div className="kanban-vaga" aria-hidden />}
        <TarefaNoKanban
          tarefa={t}
          agentes={agentes}
          naFila={p.naFila}
          final={coluna.final}
          coluna={{ nome: coluna.nome, final: coluna.final, alertaHoras: coluna.alertaHoras }}
          compacto={p.compacto}
          aberta={aberta === t.numero}
          arrastando={arrastada === t.numero}
          aoApertar={aoApertar}
          aoAbrir={aoAbrir}
          selo={doAuto?.selo}
          aoDispensar={doAuto?.selo.dispensavel && p.aoDispensar ? () => p.aoDispensar!(doAuto.itemId) : undefined}
        />
      </Fragment>
    )
  }
  return (
    <section className={`kanban-coluna ${vaga !== null ? 'alvo' : ''}`} data-coluna={coluna.id} data-papel={coluna.papel} data-limite-horas={coluna.alertaHoras} aria-label={`Coluna ${coluna.nome}`}>
      <header className="kanban-coluna-topo" onDoubleClick={() => podeEditar && (setNome(coluna.nome), setRenomeando(true))} title={podeEditar ? 'Duplo clique para renomear' : undefined}>
        {renomeando ? (
          <input
            className="kanban-coluna-renomear"
            autoFocus
            value={nome}
            maxLength={30}
            aria-label="Novo nome da coluna"
            onChange={(e) => setNome(e.target.value)}
            onBlur={() => terminar(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') terminar(true)
              else if (e.key === 'Escape') {
                e.stopPropagation()
                terminar(false)
              }
            }}
          />
        ) : (
          <h3 className="kanban-coluna-nome">{coluna.nome}</h3>
        )}
        <span className="kanban-coluna-contagem" title={contagem.includes('de') ? 'visíveis com os filtros, de todas na coluna' : 'tarefas na coluna'}>
          {contagem}
        </span>
        {coluna.alertaHoras && !coluna.final && (
          <span className="kanban-coluna-limite" data-limite-horas={coluna.alertaHoras} title={`Limite de tempo: ${rotuloDoLimite(coluna.alertaHoras)}. O cartão que passa disso fica em âmbar. Muda no ⋯ da coluna.`}>
            <Timer size={11} aria-hidden /> {limiteCurto(coluna.alertaHoras)}
          </span>
        )}
        {p.aoMenu && (
          <button
            type="button"
            className="kanban-icone kanban-coluna-mais"
            title="Menu da coluna: organizar em pastas e limite de tempo"
            aria-label={`Menu da coluna ${coluna.nome}`}
            data-acao="menu-coluna"
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              p.aoMenu!(r.left, r.bottom + 4)
            }}
          >
            <MoreHorizontal size={14} />
          </button>
        )}
      </header>
      {delegar && (
        <p
          className={`kanban-coluna-maestro ${maestro ? `situacao-${maestro.situacao ?? 'desconhecida'}` : 'sem-maestro'}`}
          data-maestro={maestro ? 'sim' : 'nao'}
          data-coordenador={maestro ? 'aberto' : p.coordenador ? 'fechado' : 'nenhum'}
          title={p.coordenador ? `Coordenador do espaço: a função "${p.coordenador}"` : 'Escolha um coordenador no ⋯ do Kanban, ou use "Entregar a…" na tarefa'}
        >
          {maestro && <span className="kanban-ponto" aria-hidden />}
          {textoDoCoordenador(maestro, p.coordenador)}
        </p>
      )}
      {entrada &&
        podeEditar &&
        (p.demandaAberta ? (
          <CampoDeDemanda aoCriar={p.aoCriarDemanda} aoFechar={p.aoFecharDemanda} />
        ) : (
          <button type="button" className="kanban-demanda-abrir" data-acao="abrir-demanda" title="Nova demanda (N)" onClick={p.aoAbrirDemanda}>
            <Plus size={14} aria-hidden /> Demanda
          </button>
        ))}
      <div className="kanban-coluna-lista">
        {agrupada.semPasta.map(desenhar)}
        {agrupada.pastas.map((g) => {
          const recolhida = estaRecolhida(p.recolhidas, coluna.id, g.nome, { final: coluna.final, atual: !!atual && mesmaPasta(atual, g.nome), buscando: p.buscando })
          return (
            <div key={g.nome} className={`kanban-pasta ${recolhida ? 'recolhida' : ''}`} data-pasta={g.nome}>
              <button
                type="button"
                className="kanban-pasta-topo"
                aria-expanded={!recolhida}
                title={recolhida ? 'Abrir a pasta' : 'Recolher a pasta'}
                disabled={p.buscando}
                onClick={() => p.aoAlternarPasta(coluna.id, g.nome, !recolhida)}
              >
                {recolhida ? <ChevronRight size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
                {recolhida ? <Folder size={13} aria-hidden className="kanban-pasta-icone" /> : <FolderOpen size={13} aria-hidden className="kanban-pasta-icone" />}
                <span className="kanban-pasta-nome">{g.nome}</span>
                <span className="kanban-pasta-contagem">{g.tarefas.length}</span>
              </button>
              {!recolhida && <div className="kanban-pasta-tarefas">{g.tarefas.map(desenhar)}</div>}
            </div>
          )
        })}
        {vaga !== null && vaga >= restantes && <div className="kanban-vaga" aria-hidden />}
        {!coluna.visiveis.length && vaga === null && <p className="kanban-coluna-vazia suave">{coluna.todas.length ? 'Nada com esses filtros.' : entrada ? DEMANDAS_VAZIA : 'Vazia.'}</p>}
      </div>
    </section>
  )
}
