import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as EventoDeMouse } from 'react'
import { ArchiveRestore, ChevronDown, Crosshair, Pencil, Send, Trash2, X } from 'lucide-react'
import type { AgenteDoKanban, ArquivoDoKanban, OperacaoDoKanban, Quem, ResultadoDoKanban, Tarefa } from '../../../../shared/kanban'
import { renderizarMarkdown } from '../../../../shared/markdown'
import { nomeNaTela, pastaParaGravar, separarEtiquetas, textoDoRodape } from './etiquetas'
import { abrirMenu } from '../../ui/MenuContexto'
import { SEM_AGENTE_PARA_ENTREGAR, TEXTO_DA_SITUACAO, chipDe, chipsDaTarefa, coordenadorNaEntrega, etiquetasEmUso, opcoesDeEntrega, textoDaEntrega, type Chip, type MaestroDaLeitura } from './filtros'
import { ChipDeAgente, estaFechado } from './TarefaNoKanban'
import { descricaoSoCaminho } from './resumo'

// Painel à direita com a tarefa inteira: título, "Entregar a… ▾" (1.9.8b: o pedido completo a qualquer agente aberto,
// o coordenador primeiro se houver; em todas as colunas menos a final) e a coluna (a alternativa ao arrasto pelo
// teclado), a quem foi entregue (com Retirar), a descrição (o que quem recebe lê; prévia em Markdown + editar),
// "Trabalhando nela" (um chip por agente, ✕ tira da lista, "Ir ao cartão" vai ao do agente no quadro; "+ só marcar na
// lista" só avisa), comentários, etiquetas, pasta, quem criou (e quem mexeu por último, se foi outro ou em outra hora)
// e Apagar (vai para a lixeira). Esc fecha.

const dois = (n: number): string => String(n).padStart(2, '0')
export function quando(ms: number): string {
  const d = new Date(ms)
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} ${dois(d.getHours())}:${dois(d.getMinutes())}`
}
const quem = (q: Quem): string => nomeNaTela(q)

/** Link da prévia: http(s) e mailto abrem no navegador (o principal revalida); o resto não vai a lugar nenhum. */
function cliqueNaPrevia(e: EventoDeMouse<HTMLDivElement>): void {
  const a = (e.target as HTMLElement).closest('a')
  if (!a) return
  e.preventDefault()
  const externo = a.getAttribute('data-externo')
  if (externo) void window.ork.leitor.externo(externo)
}

const MODELO_DA_DESCRICAO = 'O que é: (uma frase; aparece no cartão)\nPor quê:\nPronto quando:'

/** Um comentário: o longo é cortado em 4 linhas, com "ver mais" (1.9.11, P10). */
function ComentarioDaTarefa({ c }: { c: Tarefa['comentarios'][number] }) {
  const [aberto, setAberto] = useState(false)
  const [longo, setLongo] = useState(false)
  const texto = useRef<HTMLParagraphElement>(null)
  // mede com o corte ligado: se o texto passa das 4 linhas, aparece o botão
  useLayoutEffect(() => {
    const p = texto.current
    if (p && !aberto) setLongo(p.scrollHeight > p.clientHeight + 1)
  }, [c.texto, aberto])
  return (
    <li className="kanban-comentario">
      <span className="kanban-comentario-quem">
        {quem(c.por)} <span className="suave">· {quando(c.em)}</span>
      </span>
      <p ref={texto} className={aberto ? undefined : 'cortado'}>
        {c.texto}
      </p>
      {(longo || aberto) && (
        <button type="button" className="kanban-link" data-acao="ver-mais" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
          {aberto ? 'ver menos' : 'ver mais'}
        </button>
      )}
    </li>
  )
}

interface Props {
  tarefa: Tarefa
  arquivo: ArquivoDoKanban
  agentes: readonly AgenteDoKanban[]
  podeEditar: boolean
  aplicar: (op: OperacaoDoKanban) => Promise<ResultadoDoKanban>
  fechar: () => void
  irAoCartao: (id: string) => void
  /** As pastas que já existem no kanban: as sugestões do campo Pasta (1.9.7). */
  pastas?: readonly string[]
  /** O cartão vivo do coordenador do espaço (leitura): vem primeiro no "Entregar a…". */
  maestro?: MaestroDaLeitura | null
  /** As tarefas com o pedido da entrega ainda na caixa de quem recebe (leitura). */
  naFila?: readonly number[]
  /** A função de cada cartão (o Quadro sabe; a leitura do kanban não traz). */
  funcaoDe?: (id: string) => string | undefined
  /** Entregou (o aviso "#N entregue a X · Desfazer" é da página). */
  aoEntregar?: (numero: number, nome: string) => void
}

export function PainelDaTarefa({ tarefa: t, arquivo, agentes, podeEditar, aplicar, fechar, irAoCartao, pastas = [], maestro, naFila = [], funcaoDe, aoEntregar }: Props) {
  const [titulo, setTitulo] = useState(t.titulo)
  const [editandoDescricao, setEditandoDescricao] = useState(false)
  const [descricao, setDescricao] = useState(t.descricao)
  const [comentario, setComentario] = useState('')
  const [etiqueta, setEtiqueta] = useState('')
  const [avisoDaEtiqueta, setAvisoDaEtiqueta] = useState<string | null>(null)
  const [pasta, setPasta] = useState(t.pasta ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const campoDoTitulo = useRef<HTMLTextAreaElement>(null)
  // o título é uma caixa que quebra a linha e cresce sozinha (1.9.11, P7). Mede ao abrir, ao trocar de tarefa, ao
  // redimensionar e quando a fonte termina de carregar; nunca menos que uma linha inteira (line-height + padding + borda).
  const medirTitulo = (): void => {
    const c = campoDoTitulo.current
    if (!c) return
    const e = getComputedStyle(c)
    const linha = parseFloat(e.lineHeight) || parseFloat(e.fontSize) * 1.3
    const minimo = Math.ceil(linha + parseFloat(e.paddingTop) + parseFloat(e.paddingBottom) + parseFloat(e.borderTopWidth) + parseFloat(e.borderBottomWidth))
    c.style.height = 'auto'
    c.style.height = `${Math.max(c.scrollHeight, minimo)}px`
  }
  useLayoutEffect(medirTitulo, [titulo, t.numero])
  useEffect(() => {
    const c = campoDoTitulo.current
    if (!c) return
    // o painel abre ganhando largura: mede de novo no quadro seguinte e quando a fonte chega
    const q = requestAnimationFrame(medirTitulo)
    void document.fonts?.ready.then(medirTitulo)
    if (typeof ResizeObserver === 'undefined') return () => cancelAnimationFrame(q)
    let largura = c.clientWidth
    const o = new ResizeObserver(() => {
      if (c.clientWidth === largura) return
      largura = c.clientWidth
      medirTitulo()
    })
    o.observe(c)
    return () => (cancelAnimationFrame(q), o.disconnect())
  }, [t.numero])

  // outra tarefa, ou a mesma mudada por fora (agente, MCP): os campos que a pessoa não está editando acompanham
  useEffect(() => {
    if (!document.activeElement?.closest('.kanban-painel-titulo')) setTitulo(t.titulo)
  }, [t.numero, t.titulo])
  useEffect(() => {
    if (!editandoDescricao) setDescricao(t.descricao)
  }, [t.numero, t.descricao, editandoDescricao])
  useEffect(() => {
    if (!document.activeElement?.closest('.kanban-painel-pasta')) setPasta(t.pasta ?? '')
  }, [t.numero, t.pasta])
  useEffect(() => {
    setEditandoDescricao(false)
    setComentario('')
    setEtiqueta('')
    setAvisoDaEtiqueta(null)
    setErro(null)
  }, [t.numero])

  const pedir = async (op: OperacaoDoKanban): Promise<boolean> => {
    const r = await aplicar(op)
    setErro(r.ok ? null : r.erro)
    return r.ok
  }
  // o título também grava no Enter (direto, sem depender do blur); `tituloEnviado` segura o 2º envio do mesmo valor
  const tituloEnviado = useRef<string | null>(null)
  const salvarTitulo = (): void => {
    const novo = titulo.trim()
    if (novo === tituloEnviado.current) return
    if (!novo || novo === t.titulo) return setTitulo(t.titulo)
    tituloEnviado.current = novo
    void pedir({ tipo: 'editar', numero: t.numero, titulo: novo }).then(() => (tituloEnviado.current = null))
  }
  // a pasta grava no Enter (direto, sem depender do blur: com a janela sem foco do sistema o blur pode nem vir) e ao
  // sair do campo; `pastaEnviada` segura o 2º envio do mesmo valor (Enter e, logo depois, o blur)
  const pastaEnviada = useRef<string | null>(null)
  const salvarPasta = (): void => {
    const nova = pastaParaGravar(pasta, t.pasta, pastaEnviada.current)
    if (nova === undefined) return
    pastaEnviada.current = nova ?? ''
    const antes = t.pasta ?? ''
    // null tira a tarefa da pasta; sem ok, o erro aparece no painel e o campo volta ao que estava
    void pedir({ tipo: 'editar', numero: t.numero, pasta: nova }).then((ok) => {
      pastaEnviada.current = null
      if (!ok) setPasta(antes)
    })
  }
  const comentar = async (): Promise<void> => {
    if (comentario.trim() && (await pedir({ tipo: 'comentar', numero: t.numero, texto: comentario }))) setComentario('')
  }
  // 1.9.7: `a, b, c` de uma vez (separa pela vírgula, respeita 8 e 24); o aviso diz o que ficou de fora ou foi cortado
  const porEtiqueta = async (): Promise<void> => {
    const { novas, aviso } = separarEtiquetas(etiqueta, t.etiquetas)
    if (!novas.length) return setAvisoDaEtiqueta(aviso)
    if (await pedir({ tipo: 'editar', numero: t.numero, etiquetasMais: novas })) {
      setEtiqueta('')
      setAvisoDaEtiqueta(aviso)
    }
  }
  // as sugestões: as etiquetas em uso no espaço que a tarefa ainda não tem nem já foram digitadas; com vírgula, a
  // sugestão completa só o último pedaço (o valor da opção leva o que já está antes da última vírgula)
  const emUso = useMemo(() => etiquetasEmUso(arquivo), [arquivo])
  const corte = etiqueta.lastIndexOf(',')
  const prefixo = corte < 0 ? '' : `${etiqueta.slice(0, corte + 1).trimEnd()} `
  const jaTem = [...t.etiquetas, ...etiqueta.slice(0, Math.max(corte, 0)).split(',')].map((e) => e.trim().toLocaleLowerCase('pt-BR'))
  const sugestoes = emUso.filter((e) => !jaTem.includes(e.toLocaleLowerCase('pt-BR'))).slice(0, 50)

  const candidatos = agentes.filter((a) => a.agente !== 'shell' && !t.trabalhando.some((p) => p.id === a.id))
  const chips = chipsDaTarefa(t, agentes)
  const delegada = t.delegada ? chipDe(t.delegada, agentes) : null
  // 1.9.8b "Entregar a…": em todas as colunas menos a final; quem já recebeu sai da lista (o botão vira "a outro…")
  const colunaDela = arquivo.colunas.find((c) => c.id === t.coluna)
  const naFinal = !!colunaDela?.final
  // o aviso "Nenhum agente aberto…" só na coluna de entrada (Demandas), onde entregar é o próximo passo
  const entrada = colunaDela?.papel === 'entrada'
  const soCaminho = !naFinal && descricaoSoCaminho(t.descricao)
  const ninguemAberto = chips.length > 0 && chips.every(estaFechado)
  const opcoes = opcoesDeEntrega(agentes, coordenadorNaEntrega(maestro, arquivo), t.delegada?.id, funcaoDe)
  const entregar = async (id: string, nome: string): Promise<void> => {
    if (await pedir({ tipo: 'entregar', numero: t.numero, para: id })) aoEntregar?.(t.numero, nome)
  }
  const abrirEntrega = (x: number, y: number): void =>
    abrirMenu(
      x,
      y,
      opcoes.map((o) => ({ rotulo: o.rotulo, acao: () => void entregar(o.id, o.nome) }))
    )
  const previa = useMemo(() => (t.descricao ? renderizarMarkdown(t.descricao, { quebras: true }) : ''), [t.descricao])
  const linhaDoChip = (c: Chip, soltar?: () => void) => (
    <li key={c.id} className="kanban-trabalhando-item" data-trabalhando={c.id}>
      <ChipDeAgente chip={c} painel />
      <span className="espaco-flex" />
      {c.situacao !== 'sem-cartao' && (
        <button type="button" className="kanban-botao kanban-ir" data-acao="ir-ao-cartao" onClick={() => irAoCartao(c.id)}>
          <Crosshair size={13} aria-hidden /> Ir ao cartão
        </button>
      )}
      {soltar && podeEditar && (
        <button type="button" className="kanban-icone" data-acao="soltar" aria-label={`Tirar ${c.nome} da lista`} title="Tirar da lista" onClick={soltar}>
          <X size={13} />
        </button>
      )}
    </li>
  )

  return (
    <aside className="kanban-painel" aria-label={`Tarefa #${t.numero}`} data-painel-tarefa={t.numero}>
      <header className="kanban-painel-topo">
        <span className="kanban-numero">#{t.numero}</span>
        <span className="espaco-flex" />
        <button type="button" className="kanban-icone" title="Fechar (Esc)" aria-label="Fechar o painel" onClick={fechar}>
          <X size={16} />
        </button>
      </header>
      <div className="kanban-painel-corpo">
        <textarea
          ref={campoDoTitulo}
          className="kanban-painel-titulo"
          rows={1}
          value={titulo}
          maxLength={120}
          aria-label="Título"
          disabled={!podeEditar}
          onChange={(e) => setTitulo(e.target.value.replace(/\s*\n+\s*/g, ' '))}
          onBlur={salvarTitulo}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            salvarTitulo()
            ;(e.target as HTMLTextAreaElement).blur()
          }}
        />

        <div className="kanban-painel-campos">
          {podeEditar && !naFinal && (
            <button
              type="button"
              className={`kanban-botao kanban-entregar${opcoes.length ? ' primario' : ''}`}
              data-acao="entregar"
              disabled={!opcoes.length}
              aria-haspopup="menu"
              title={opcoes.length ? 'Manda o pedido completo a um agente aberto' : delegada ? `Só ${delegada.nome} está aberto, e já recebeu. Abra outro agente no Quadro para entregar a outro.` : SEM_AGENTE_PARA_ENTREGAR}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                abrirEntrega(r.left, r.bottom + 4)
              }}
            >
              <Send size={13} aria-hidden /> {t.delegada ? 'Entregar a outro…' : 'Entregar a…'} <ChevronDown size={13} aria-hidden />
            </button>
          )}
          <label>
            <span>Coluna</span>
            <select value={t.coluna} disabled={!podeEditar} data-campo="coluna" onChange={(e) => void pedir({ tipo: 'mover', numero: t.numero, coluna: e.target.value, posicao: 'fim' })}>
              {arquivo.colunas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        {podeEditar && !naFinal && !opcoes.length && !t.delegada && entrada && (
          <p className="suave kanban-dica" data-dica="sem-agente">
            {SEM_AGENTE_PARA_ENTREGAR}
          </p>
        )}
        {delegada && t.delegada && (
          <p className="suave kanban-delegada" data-delegada={delegada.id}>
            <span>
              {textoDaEntrega(delegada.nome, quando(t.delegada.em), naFila.includes(t.numero))}
              {delegada.situacao === 'sem-cartao' ? ' (fechado no quadro)' : ''}
            </span>
            {podeEditar && !naFinal && (
              <button
                type="button"
                className="kanban-link"
                data-acao="retirar"
                title="Tira a tarefa de quem recebeu e a devolve para onde estava"
                onClick={() => void pedir({ tipo: 'entregar', numero: t.numero, para: 'ninguem' })}
              >
                Retirar
              </button>
            )}
          </p>
        )}

        <section className="kanban-painel-secao">
          <h4>
            Descrição
            {podeEditar && !editandoDescricao && (
              <button type="button" className="kanban-icone" title="Editar a descrição" aria-label="Editar a descrição" data-acao="editar-descricao" onClick={() => setEditandoDescricao(true)}>
                <Pencil size={13} />
              </button>
            )}
          </h4>
          {editandoDescricao ? (
            <>
              <textarea className="kanban-descricao-campo" autoFocus rows={8} value={descricao} placeholder={MODELO_DA_DESCRICAO} aria-label="Descrição (Markdown)" onChange={(e) => setDescricao(e.target.value)} />
              <div className="kanban-acoes">
                <button
                  type="button"
                  className="kanban-botao primario"
                  onClick={async () => {
                    if (descricao === t.descricao || (await pedir({ tipo: 'editar', numero: t.numero, descricao }))) setEditandoDescricao(false)
                  }}
                >
                  Salvar
                </button>
                <button type="button" className="kanban-botao" onClick={() => (setDescricao(t.descricao), setEditandoDescricao(false))}>
                  Cancelar
                </button>
              </div>
            </>
          ) : previa ? (
            <>
              {/* HTML do markdown-it com `html: false` e links sem href (shared/markdown.ts): o texto não é de confiança */}
              <div className="kanban-descricao md-corpo" onClick={cliqueNaPrevia} dangerouslySetInnerHTML={{ __html: previa }} />
              {podeEditar && soCaminho && (
                <p className="suave kanban-dica kanban-descricao-aviso" data-aviso="so-caminho">
                  <span>A descrição é só um caminho. Escreva em uma frase o que é a tarefa (ela aparece no cartão); o caminho pode ficar no fim.</span>
                  <button type="button" className="kanban-link" data-acao="escrever-descricao" onClick={() => setEditandoDescricao(true)}>
                    Escrever
                  </button>
                </p>
              )}
            </>
          ) : podeEditar && !naFinal ? (
            <p className="suave kanban-dica">
              <button type="button" className="kanban-link" data-acao="escrever-descricao" onClick={() => setEditandoDescricao(true)}>
                Escrever o que é
              </button>
            </p>
          ) : (
            <p className="suave kanban-dica">Sem descrição.</p>
          )}
        </section>

        <section className="kanban-painel-secao">
          <h4>{ninguemAberto ? 'Trabalhou nela' : 'Trabalhando nela'} ({chips.length})</h4>
          {chips.length > 0 ? (
            <ul className="kanban-trabalhando">{chips.map((c) => linhaDoChip(c, () => void pedir({ tipo: 'soltar', numero: t.numero, quem: c.id })))}</ul>
          ) : (
            <p className="suave kanban-dica">{naFinal ? 'Ninguém.' : 'Ninguém ainda. Use "Entregar a…" acima, ou um agente pega sozinho.'}</p>
          )}
          {podeEditar && candidatos.length > 0 && (
            <select
              className="kanban-por-agente"
              value=""
              data-campo="por-agente"
              aria-label="Só marcar um agente na lista (avisa, sem pedido)"
              title="Entregar manda o pedido completo; marcar manda só um aviso"
              onChange={(e) => e.target.value && void pedir({ tipo: 'atribuir', numero: t.numero, responsavel: e.target.value })}
            >
              <option value="">+ só marcar na lista (avisa, sem pedido)</option>
              {candidatos.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                  {a.situacao ? ` · ${TEXTO_DA_SITUACAO[a.situacao]}` : ''}
                </option>
              ))}
            </select>
          )}
        </section>

        <section className="kanban-painel-secao">
          <h4>Comentários ({t.comentarios.length})</h4>
          <ol className="kanban-comentarios">
            {t.comentarios.map((c, i) => (
              <ComentarioDaTarefa key={`${t.numero}-${c.em}-${i}`} c={c} />
            ))}
          </ol>
          {podeEditar && (
            <>
              <textarea
                className="kanban-comentario-campo"
                rows={3}
                value={comentario}
                placeholder="Comentar (Ctrl+Enter envia)"
                aria-label="Novo comentário"
                onChange={(e) => setComentario(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void comentar()
                }}
              />
              <div className="kanban-acoes">
                <button type="button" className="kanban-botao primario" data-acao="comentar" disabled={!comentario.trim()} onClick={() => void comentar()}>
                  Comentar
                </button>
              </div>
            </>
          )}
        </section>

        <section className="kanban-painel-secao">
          <h4>Etiquetas</h4>
          <ul className="kanban-etiquetas">
            {t.etiquetas.map((e) => (
              <li key={e} className="kanban-etiqueta">
                {e}
                {podeEditar && (
                  <button type="button" className="kanban-etiqueta-tirar" aria-label={`Tirar a etiqueta ${e}`} title="Tirar" onClick={() => void pedir({ tipo: 'editar', numero: t.numero, etiquetasMenos: [e] })}>
                    <X size={11} />
                  </button>
                )}
              </li>
            ))}
            {!t.etiquetas.length && <li className="suave kanban-dica">nenhuma</li>}
          </ul>
          {podeEditar && t.etiquetas.length < 8 && (
            <>
              <input
                className="kanban-etiqueta-nova"
                list={`kanban-etiquetas-${t.numero}`}
                value={etiqueta}
                maxLength={8 * 26}
                placeholder="nova etiqueta + Enter (várias: a, b)"
                aria-label="Nova etiqueta (várias separadas por vírgula)"
                data-campo="etiquetas"
                onChange={(e) => {
                  setEtiqueta(e.target.value)
                  setAvisoDaEtiqueta(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void porEtiqueta()
                }}
              />
              <datalist id={`kanban-etiquetas-${t.numero}`}>
                {sugestoes.map((e) => (
                  <option key={e} value={prefixo + e} />
                ))}
              </datalist>
            </>
          )}
          {avisoDaEtiqueta && (
            <p className="kanban-dica suave" data-aviso-etiquetas>
              {avisoDaEtiqueta}
            </p>
          )}
        </section>

        <section className="kanban-painel-secao kanban-painel-pasta">
          <h4>Pasta</h4>
          <input
            className="kanban-pasta-campo"
            list={`kanban-pastas-${t.numero}`}
            value={pasta}
            maxLength={40}
            disabled={!podeEditar}
            placeholder="sem pasta (escolha ou digite + Enter)"
            aria-label="Pasta"
            data-campo="pasta"
            onChange={(e) => setPasta(e.target.value)}
            onBlur={salvarPasta}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              salvarPasta()
              ;(e.target as HTMLInputElement).blur()
            }}
          />
          <datalist id={`kanban-pastas-${t.numero}`}>
            {pastas.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </section>

        {erro && (
          <p className="kanban-erro" role="alert">
            {erro}
          </p>
        )}

        <p className="suave kanban-meta">{textoDoRodape(t, quando)}</p>
        {podeEditar && (
          <div className="kanban-acoes">
            <button
              type="button"
              className="kanban-botao perigo"
              data-acao="apagar"
              onClick={async () => {
                if (await pedir({ tipo: 'apagar', numero: t.numero })) fechar()
              }}
            >
              <Trash2 size={13} aria-hidden /> Apagar (vai para a lixeira)
            </button>
          </div>
        )}
      </div>
    </aside>
  )
}

interface PropsLixeira {
  arquivo: ArquivoDoKanban
  podeEditar: boolean
  aplicar: (op: OperacaoDoKanban) => Promise<ResultadoDoKanban>
  esvaziar: () => void
  fechar: () => void
}

/** A lixeira no lugar do painel: as apagadas (as 50 mais recentes), restaurar uma ou esvaziar. */
export function PainelDaLixeira({ arquivo, podeEditar, aplicar, esvaziar, fechar }: PropsLixeira) {
  const [erro, setErro] = useState<string | null>(null)
  const lista = [...arquivo.lixeira].reverse()
  return (
    <aside className="kanban-painel" aria-label="Lixeira do kanban" data-painel-lixeira>
      <header className="kanban-painel-topo">
        <h3 className="kanban-painel-nome">Lixeira ({lista.length})</h3>
        <span className="espaco-flex" />
        <button type="button" className="kanban-icone" title="Fechar (Esc)" aria-label="Fechar a lixeira" onClick={fechar}>
          <X size={16} />
        </button>
      </header>
      <div className="kanban-painel-corpo">
        {!lista.length && <p className="suave kanban-dica">A lixeira está vazia.</p>}
        <ul className="kanban-lixeira">
          {lista.map((t) => (
            <li key={t.numero} className="kanban-lixeira-item" data-lixeira={t.numero}>
              <div className="kanban-lixeira-dados">
                <span>
                  <span className="kanban-numero">#{t.numero}</span> {t.titulo}
                </span>
                <span className="suave">{t.apagadaEm ? `apagada por ${t.apagadaPor ? quem(t.apagadaPor) : 'alguém'} em ${quando(t.apagadaEm)}` : ''}</span>
              </div>
              {podeEditar && (
                <button
                  type="button"
                  className="kanban-botao"
                  data-acao="restaurar"
                  onClick={async () => {
                    const r = await aplicar({ tipo: 'restaurar', numero: t.numero })
                    setErro(r.ok ? null : r.erro)
                  }}
                >
                  <ArchiveRestore size={13} aria-hidden /> Restaurar
                </button>
              )}
            </li>
          ))}
        </ul>
        {erro && (
          <p className="kanban-erro" role="alert">
            {erro}
          </p>
        )}
        {podeEditar && lista.length > 0 && (
          <div className="kanban-acoes">
            <button type="button" className="kanban-botao perigo" onClick={esvaziar}>
              <Trash2 size={13} aria-hidden /> Esvaziar a lixeira
            </button>
          </div>
        )}
      </div>
    </aside>
  )
}
