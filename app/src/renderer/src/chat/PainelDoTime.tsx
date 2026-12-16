import { useEffect, useMemo, useState } from 'react'
import { Loader, Plus, Square, SquareKanban, Users } from 'lucide-react'
import type { MembroDoTime, TimeDaConversa } from '../../../shared/api'
import type { PedidoSegurado } from '../../../shared/aprovacao'
import { COR_AGENTE } from '../nos/icones'
import { confirmar } from '../ui/Perguntas'
import '../estilos/chat.css'
import '../estilos/chat-aprovacao.css'
import { acaoNoPainel, aindaNaoAbriram, avisoDaBarraDoTime, grupoDe, linhasDoPainel, NOTA_CURTA_DA_CHAVE, notaLongaDaChave, ordenarTime, palavraDoEstado, recuoDoNivel, resumirTime, rotuloDaLinha, tempoNoEstado, textoDoResumo } from './dadosDoTime'
import { BotoesDoPedidoNaLinha } from './PedidoPreso'
import { esperasDoPainel, linhaDoPedido } from './usarAprovacao'
import { siglaDoAgente } from './siglaDoAgente'
import { FotoNoAvatar, usarFotoDaFuncao } from './ItemDoTime'

export { avisoDaBarraDoTime }

/**
 * 1.9.14 (D1-front): o painel do time ao lado da conversa do Maestro (312 px; 272 abaixo de 1100). Lê `window.ork.time`
 * e relê quando o principal avisa (`aoMudar`). A montagem na página e o que "abrir a conversa" faz são da página (Frente C):
 * o painel só avisa quem foi clicado. 1.9.15 (F2): a chave "Como o Maestro age" e os agentes pedidos que "ainda não abriram".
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
  /** a cor de cada um (a mesma da lista de conversas); a sigla é a do agente (siglaDoAgente), não a do título. */
  avatares?: ReadonlyMap<string, { sigla: string; matiz: number }>
  /** quem do time foi fechado (o principal não o lê mais): aparece "fechado" com Reabrir. */
  fechados?: ReadonlyArray<{ id: string; nome: string; funcao?: string }>
  aoReabrir?(id: string): void
  /** 1.9.15: a chave da raiz (`NoTerminal.aprovacao`); ausente = "Sozinho, você vê". */
  aprovacao?: 'pede'
  aoMudarAprovacao?(pede: boolean): void
  /** 1.9.15: os pedidos presos do time (os `abrir` viram "Ainda não abriu", tracejado). */
  pedidos?: readonly PedidoSegurado[]
  /** U1: "Ver pedido ›" na linha: leva à conversa raiz com o pedido. */
  aoVerPedido?(p: PedidoSegurado): void
  /** L1 (revisão do lote): o pedido que já está na barra à vista; a linha dele fica só com "Ver pedido ›". */
  naBarra?: string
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

/** Avatar sem estado (o "ainda não abriu" e o fechado): sigla ou, se a função tem foto, a foto. */
function AvatarSimples({ nome, funcao }: { nome: string; funcao?: string }) {
  const foto = usarFotoDaFuncao(funcao)
  return (
    <span className="time-avatar" aria-hidden="true">
      <FotoNoAvatar foto={foto}><span className="time-inicial">{siglaDoAgente(nome)}</span></FotoNoAvatar>
    </span>
  )
}

function Avatar({ m, av }: { m: MembroDoTime; av?: { sigla: string; matiz: number } }) {
  const g = grupoDe(m)
  // C1 (rodada 2): a sigla é a do AGENTE (a mesma do recado na conversa); da lista de conversas só vem a cor
  const inicial = siglaDoAgente(m.nome)
  const foto = usarFotoDaFuncao(m.funcao) // D14: a foto da função no lugar da sigla, no mesmo círculo
  const estilo = av ? ({ '--matiz': av.matiz } as React.CSSProperties) : { color: COR_AGENTE[m.agente] }
  return (
    <span className={`time-avatar${av ? ' com-matiz' : ''}`} aria-hidden="true" style={estilo}>
      <FotoNoAvatar foto={foto}><span className="time-inicial">{inicial}</span></FotoNoAvatar>
      <span className={`time-bolinha ${m.situacao}`}>{m.situacao === 'trabalhando' ? <Loader size={9} className="chat-giro" /> : null}</span>
      {g === 'maestro' ? <span className="time-maestro-marca" /> : null}
    </span>
  )
}

export function PainelDoTime({ raiz, time, carregou, aberto, aoAbrir, aoAbrirTarefa, aoNovoAgente, aoVerNoKanban, avatares, fechados = [], aoReabrir, aprovacao, aoMudarAprovacao, pedidos = [], aoVerPedido, naBarra }: PropsDoPainelDoTime) {
  const [parando, pôrParando] = useState(false)
  const membros = useMemo(() => ordenarTime(time?.membros ?? []), [time])
  const resumo = useMemo(() => resumirTime(membros), [membros])
  const agora = usarAgora(membros.length > 0)
  const maestro = membros.find((m) => m.nivel === 0)
  const naoAbriram = useMemo(() => aindaNaoAbriram(pedidos), [pedidos])
  // D7: em árvore: cada um logo abaixo de quem o abriu; o "ainda não abriu" entre os filhos de quem pediu
  const linhas = useMemo(() => linhasDoPainel(membros, naoAbriram), [membros, naoAbriram])
  // U1/U2: o que cada linha diz enquanto há pedido preso, e onde vão os botões
  const esperas = useMemo(() => esperasDoPainel(pedidos, membros), [pedidos, membros])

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
    <aside className="time-painel" data-teste="time-painel" aria-label={`Time, ${resumo.total + naoAbriram.length} ${resumo.total + naoAbriram.length === 1 ? 'agente' : 'agentes'}`}>
      <div className="time-topo">
        <strong className="time-titulo"><Users size={13} aria-hidden /> Time <span className="time-total">{resumo.total + naoAbriram.length}</span></strong>
        <button className="time-parar" data-teste="time-parar" onClick={() => void parar()} disabled={parando || !alguemRoda} title={`Interrompe ${maestro?.nome ? `o ${maestro.nome}` : 'o coordenador'} e todos os agentes do time. Nada é desfeito e ninguém é fechado.`}>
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
      {aoMudarAprovacao && <ChaveDaAprovacao nome={maestro?.nome} pede={aprovacao === 'pede'} aoMudar={aoMudarAprovacao} />}
      <ul className="time-lista" role="list">
        {linhas.map((l) => {
          if (l.tipo === 'pendente') {
            const p = l.p
            const espera = esperas.get(linhaDoPedido(p.id))
            // C6: o pendente fica um nível abaixo de quem pediu (o mesmo recuo e "↳" que ele terá depois de aberto)
            const recuo = recuoDoNivel((membros.find((m) => m.id === p.deId)?.nivel ?? 0) + 1)
            return (
              <li key={p.id} className="time-linha naoAbriu aprov-pendente espera aprov-espera" data-teste="time-linha-pedido" data-pedido={p.id} style={{ '--recuo': `${recuo.px}px` } as React.CSSProperties}>
                <div className="time-abrir aprov-pendente-corpo" role="group" aria-label={`${p.nome}, ainda não abriu: espera você aprovar o pedido de ${p.deNome}`}>
                  {recuo.seta && <span className="aprov-recuo-seta" aria-hidden>↳</span>}
                  <AvatarSimples nome={p.nome} funcao={p.funcao ?? p.nome} />
                  <span className="time-corpo">
                    <span className="time-nome-linha">
                      <span className="time-nome">{p.nome}</span>
                      {p.funcao ? <span className="time-selo">{p.funcao}</span> : null}
                    </span>
                    <span className="time-estado-linha"><span className="time-estado pergunta" data-teste="time-espera">○ {espera?.texto ?? `Espera você · ${p.deNome} pediu`}</span></span>
                    {/* D3: Aprovar / Recusar / Ver pedido › DENTRO da caixa tracejada, na coluna do nome */}
                    {espera?.botoes && <BotoesDoPedidoNaLinha pedido={espera.pedido} aoVer={aoVerPedido} soVer={espera.pedido.id === naBarra} />}
                  </span>
                </div>
                {p.tarefa ? (
                  <button className="time-tarefa" onClick={() => aoAbrirTarefa(p.tarefa!.numero)} title={`Abrir #${p.tarefa.numero} no Kanban`}>
                    <span className="time-tarefa-numero">#{p.tarefa.numero}</span> {p.tarefa.titulo ?? ''}
                  </button>
                ) : null}
              </li>
            )
          }
          const m = l.m
          const g = grupoDe(m)
          const tarefa = m.tarefas[0]
          const tempo = tempoNoEstado(m.desde, agora)
          const marcado = m.id === aberto
          const espera = esperas.get(m.id)
          const recuo = recuoDoNivel(m.nivel)
          const acao = acaoNoPainel(m)
          return (
            <li key={m.id} className={`time-linha ${g}${marcado ? ' marcada' : ''}${espera ? ' espera aprov-espera' : ''}`} data-teste="time-linha" data-id={m.id} data-situacao={m.situacao} data-espera={espera ? '' : undefined} style={{ '--recuo': `${recuo.px}px` } as React.CSSProperties}>
              <button className="time-abrir" onClick={() => aoAbrir(m)} aria-current={marcado ? 'true' : undefined} aria-label={rotuloDaLinha(m, agora, espera?.estado ? espera.texto : undefined)} title={rotuloDaLinha(m, agora, espera?.estado ? espera.texto : undefined)}>
                {recuo.seta && <span className="aprov-recuo-seta" aria-hidden>↳</span>}
                <Avatar m={m} av={avatares?.get(m.id)} />
                <span className="time-corpo">
                  <span className="time-nome-linha">
                    <span className="time-nome">{m.nome}</span>
                    {m.funcao ? <span className="time-selo">{m.funcao}</span> : null}
                    {tempo ? <span className="time-tempo">{tempo}</span> : null}
                  </span>
                  <span className="time-estado-linha">
                    {espera?.estado ? <span className="time-estado pergunta" data-teste="time-espera">{espera.texto}</span> : <span className={`time-estado ${m.situacao}`}>{palavraDoEstado(m)}</span>}
                  </span>
                  {/* C7: enquanto o pedido toma o lugar do estado, a última ação ("Começou a trabalhar") some: o pedido já é o que ele fez */}
                  {acao && !espera?.estado ? <span className="time-acao">{acao}</span> : null}
                  {/* M1 (revisão do lote): o ork dele já voltou; o pedido espera você, ele não */}
                  {espera && !espera.estado ? <span className="time-acao aprov-pediu" data-teste="time-pediu">{espera.texto}</span> : null}
                </span>
              </button>
              {espera?.botoes && <BotoesDoPedidoNaLinha pedido={espera.pedido} aoVer={aoVerPedido} soVer={espera.pedido.id === naBarra} />}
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
              <AvatarSimples nome={f.nome} funcao={f.funcao} />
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
          <SquareKanban size={13} /> Ver no Kanban
        </button>
      </div>
    </aside>
  )
}

/** 1.9.15 (tela C): "Como o Maestro age": Sozinho, você vê | Pede aprovação. Vale na hora (o portão lê a cada `ork`). */
function ChaveDaAprovacao({ nome, pede, aoMudar }: { nome?: string; pede: boolean; aoMudar(pede: boolean): void }) {
  const rotulo = `Como ${nome ? `o ${nome}` : 'esta conversa'} age`
  return (
    <div className="aprov-chave" data-teste="time-chave-aprovacao" data-pede={pede || undefined}>
      <span className="aprov-chave-rotulo" id="aprov-chave-rotulo">{rotulo}</span>
      <div className="aprov-segmentos" role="radiogroup" aria-labelledby="aprov-chave-rotulo">
        <button type="button" role="radio" aria-checked={!pede} className={!pede ? 'marcado' : ''} data-teste="time-sozinho" onClick={() => pede && aoMudar(false)}>
          Sozinho, você vê
        </button>
        <button type="button" role="radio" aria-checked={pede} className={pede ? 'marcado' : ''} data-teste="time-pede-aprovacao" onClick={() => !pede && aoMudar(true)}>
          Pede aprovação
        </button>
      </div>
      {/* E1: uma linha; o texto inteiro no title */}
      <p className="aprov-chave-nota" title={notaLongaDaChave(pede)}>{pede ? NOTA_CURTA_DA_CHAVE.pede : NOTA_CURTA_DA_CHAVE.sozinho}</p>
    </div>
  )
}
