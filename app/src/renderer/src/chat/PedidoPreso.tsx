import { useEffect, useMemo, useRef, useState } from 'react'
import { Users } from 'lucide-react'
import type { PedidoSegurado } from '../../../shared/aprovacao'
import { abrirKanban } from '../paginas/abrir'
import { desligarAprovacaoDoTime, religarAprovacao } from '../estado/terminais'
import { enquadrarNo, lerEstado } from '../estado/loja'
import '../estilos/chat-aprovacao.css'
import { nomeDoModelo } from '../../../shared/modelos'
import { usarTime } from './usarTime'
import { decidirPedido, detalheDoPedido, tituloDoPedidoDeFora, ondeEstaOCartao, oQueSePerde, pedirConversa, pedidosDaBarra, pedidosForaDoChat, tituloDoPedidoDeAprovacao, usarMarcaDeBarraNaPagina, usarPedidosDeAprovacao } from './usarAprovacao'
import { irParaPagina } from '../casca/paginas'
import type { Espaco } from '../../../shared/modelo'

/** "Ver ›": o cartão que pediu no Quadro, ou a conversa dele na página Chat (L6). */
export function verQuemPediu(espaco: Espaco | null | undefined, id: string): (() => void) | undefined {
  const onde = ondeEstaOCartao(espaco, id)
  if (onde === 'quadro') return () => (enquadrarNo(id), void irParaPagina('quadro'))
  if (onde === 'chat') return () => (pedirConversa(id), void irParaPagina('chat'))
  return undefined
}

/**
 * 1.9.15 (F2, tela C): o pedido de aprovação preso acima da barra da conversa `raiz` (a que tem a chave em "Pede
 * aprovação"). Quem quer, o quê, modelo, onde, para qual tarefa e a 1ª linha; Aprovar / Recusar / Recusar com nota… /
 * "Aprovar sem perguntar nesta conversa". Um de cada vez (o portão segura um por raiz), com "mais N esperando". Revisão F2
 * (M1): entram também os pedidos de quem do time dela tem a chave e está em chat (o título leva a cadeia).
 */
export function PedidosDeAprovacao({ raiz, espacoId, foraDoChat = false }: { raiz: string; espacoId: string | undefined; /** revisão do lote M2: a barra da PÁGINA Chat também mostra os pedidos de fora do chat (o aviso não flutua por cima dela) */ foraDoChat?: boolean }) {
  const todos = usarPedidosDeAprovacao(espacoId)
  usarMarcaDeBarraNaPagina(foraDoChat)
  // o time é lido na hora (sem assinar o espaço: a barra não redesenha a cada quadro de um arrasto); sem pedido, nada a ler
  const espaco = todos.length ? lerEstado().espaco : null
  const daRaiz = espaco ? pedidosDaBarra(todos, espaco, raiz) : []
  const deFora = espaco && foraDoChat ? pedidosForaDoChat(todos, espaco) : []
  if (!daRaiz.length && !deFora.length) return null
  return (
    <>
      {deFora.length > 0 && <CartaoDoPedido key={deFora[0].id} pedido={deFora[0]} mais={deFora.length - 1} compacto deFora aoVer={verQuemPediu(espaco, deFora[0].deId)} />}
      {daRaiz.length > 0 && <CartaoDoPedido key={daRaiz[0].id} pedido={daRaiz[0]} mais={daRaiz.length - 1} />}
    </>
  )
}

export function CartaoDoPedido({ pedido, mais, compacto, deFora, aoVer }: { pedido: PedidoSegurado; mais: number; /** M2a: o pedido é de um agente de FORA desta conversa (um cartão no Quadro): o título e a nota dizem isso */ deFora?: boolean; /** o aviso da janela (fora do chat): sem nota nem "sem perguntar" */ compacto?: boolean; /** U3: "Ver ›" leva ao cartão que pediu */ aoVer?: () => void }) {
  const [comNota, setComNota] = useState(false)
  const [nota, setNota] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const caixa = useRef<HTMLElement>(null)
  // E6: o pedido de fechar lê o time para dizer o que se perde ("Shell · livre há 9 min · aberto por Filho-A")
  const fecha = pedido.verbo === 'fechar' && !pedido.detalhe.descendentes
  const { time } = usarTime(fecha ? pedido.raiz : null, pedido.espacoId)
  const perde = useMemo(() => oQueSePerde(pedido, time?.membros ?? [], Date.now()), [pedido, time])
  const base = detalheDoPedido(pedido, (m) => nomeDoModelo(m))
  const linha = perde.length ? { ...base, partes: [...perde, ...base.partes.filter((x) => !perde.includes(x))] } : base
  const titulo = deFora ? tituloDoPedidoDeFora(pedido) : tituloDoPedidoDeAprovacao(pedido)

  useEffect(() => {
    if (!erro) return
    const t = setTimeout(() => setErro(''), 7000)
    return () => clearTimeout(t)
  }, [erro])

  const decidir = async (aprovar: boolean, semPerguntar = false): Promise<void> => {
    if (enviando) return
    setEnviando(true)
    setErro('')
    // "sem perguntar": a chave sai da raiz e do time ANTES da decisão (o `sincronizar` sai na hora e na ordem), para nenhum
    // pedido novo entrar entre aprovar e desligar
    // L5: depois de decidir, o foco vai ao próximo pedido da barra ou ao campo de escrever (não cai no body)
    const onde = caixa.current?.parentElement ?? null
    const desligados = aprovar && semPerguntar ? desligarAprovacaoDoTime(pedido.raiz) : []
    const r = await decidirPedido(aprovar ? { id: pedido.id, aprovar: true, ...(semPerguntar ? { semPerguntar: true } : {}) } : { id: pedido.id, aprovar: false, ...(nota.trim() ? { nota: nota.trim() } : {}) })
    setEnviando(false)
    if (r.ok) {
      setTimeout(() => {
        const alvo = onde?.querySelector<HTMLElement>('[data-teste="aprov-aprovar"]') ?? onde?.querySelector<HTMLElement>('[data-teste="chat-campo"]')
        if (alvo?.isConnected && (!document.activeElement || document.activeElement === document.body)) alvo.focus()
      }, 60)
      return
    }
    // M2: a decisão não valeu (expirou, foi cancelado, outro clique já decidiu): a chave volta em quem a tinha
    religarAprovacao(desligados)
    setErro(r.motivo)
  }

  const tarefa = linha.tarefa ? (
    <button className="chat-link aprov-tarefa" data-teste="aprov-tarefa" onClick={() => abrirKanban({ numero: linha.tarefa!.numero })} title={`Abrir #${linha.tarefa.numero} no Kanban`}>
      #{linha.tarefa.numero}
      {linha.tarefa.titulo ? ` ${linha.tarefa.titulo}` : ''}
    </button>
  ) : null

  return (
    <section ref={caixa} className={`chat-preso aprov-preso${compacto ? ' compacto' : ''}`} data-teste="aprov-pedido" data-id={pedido.id} data-verbo={pedido.verbo} role="group" aria-label={titulo}>
      <header className="chat-preso-titulo">
        <Users size={14} className="aprov-ico" aria-hidden />
        <span data-teste="aprov-titulo">{titulo}</span>
        <span className="aprov-nota-topo">{deFora ? `de fora desta conversa${mais > 0 ? ` · mais ${mais} esperando` : ''}` : mais > 0 ? `mais ${mais} esperando` : 'você pediu aprovação antes'}</span>
      </header>
      {(linha.destaque || linha.partes.length > 0 || tarefa) && (
        <div className="aprov-linha" data-teste="aprov-detalhe">
          {linha.tarefa?.antes && tarefa}
          {linha.destaque && <b>{linha.destaque}</b>}
          {linha.partes.map((p, i) => (
            <span key={i}>
              {(i > 0 || linha.destaque || linha.tarefa?.antes) && <span className="aprov-sep"> · </span>}
              {p}
            </span>
          ))}
          {tarefa && !linha.tarefa?.antes && (
            <span>
              {(linha.destaque || linha.partes.length > 0) && <span className="aprov-sep"> · </span>}
              para {tarefa}
            </span>
          )}
        </div>
      )}
      {linha.citacao && <p className="aprov-citacao" data-teste="aprov-citacao">“{linha.citacao}”</p>}
      {comNota ? (
        <div className="chat-nota">
          <label>
            O que ele deve fazer em vez disso?
            <input
              data-teste="aprov-nota"
              autoFocus
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              onKeyDown={(e) => {
                // E5: Enter manda; Esc volta aos botões (sem fechar mais nada atrás)
                if (e.key === 'Enter') void decidir(false)
                else if (e.key === 'Escape') {
                  e.stopPropagation()
                  setComNota(false)
                  setTimeout(() => caixa.current?.querySelector<HTMLElement>('[data-teste="aprov-recusar-com-nota"]')?.focus(), 0)
                }
              }}
            />
          </label>
          <div className="chat-botoes">
            <button className="chat-botao primario" data-teste="aprov-recusar-nota" disabled={enviando} onClick={() => void decidir(false)}>Recusar e mandar a nota</button>
            <button className="chat-link" onClick={() => setComNota(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="chat-botoes">
          <button className="chat-botao primario" data-teste="aprov-aprovar" disabled={enviando} onClick={() => void decidir(true)}>Aprovar</button>
          <button className="chat-botao" data-teste="aprov-recusar" disabled={enviando} onClick={() => void decidir(false)}>Recusar</button>
          {aoVer && <button className="chat-link" data-teste="aprov-ver" title="Mostra o cartão que pediu" onClick={aoVer}>Ver ›</button>}
          {!compacto && <button className="chat-link" data-teste="aprov-recusar-com-nota" disabled={enviando} onClick={() => setComNota(true)}>Recusar com nota…</button>}
          {/* E7: abaixo de 1100 px a nota sai do título e vem para cá (o CSS escolhe qual das duas aparece) */}
          {!compacto && mais === 0 && <span className="aprov-nota-baixo">você pediu aprovação antes</span>}
          {!compacto && (
            <button className="chat-link pequeno aprov-sem-perguntar" data-teste="aprov-sem-perguntar" disabled={enviando} title="Aprova este e os outros presos, e volta para “Sozinho, você vê” nesta conversa e no time dela" onClick={() => void decidir(true, true)}>
              Aprovar sem perguntar nesta conversa
            </button>
          )}
        </div>
      )}
      {erro && <p className="aprov-erro" role="alert" data-teste="aprov-erro">{erro}</p>}
    </section>
  )
}

/**
 * U1 (Designer, 1.9.15): Aprovar / Recusar / Ver pedido › na linha do painel do time, para quem olha o filho e não a raiz.
 * A mesma decisão do pedido preso; "Ver pedido ›" leva à conversa raiz, onde estão a nota e o "sem perguntar".
 */
export function BotoesDoPedidoNaLinha({ pedido, aoVer, soVer }: { pedido: PedidoSegurado; aoVer?(p: PedidoSegurado): void; /** L1: o mesmo pedido já está na barra à vista: aqui só o "Ver pedido ›" (que foca a barra) */ soVer?: boolean }) {
  const [enviando, setEnviando] = useState(false)
  const linha = useRef<HTMLDivElement>(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    if (!erro) return
    const t = setTimeout(() => setErro(''), 7000)
    return () => clearTimeout(t)
  }, [erro])
  const decidir = async (aprovar: boolean): Promise<void> => {
    if (enviando) return
    setEnviando(true)
    setErro('')
    // L5: a linha some ao decidir; o foco vai para a linha seguinte (ou a de cima), não para o body
    const li = linha.current?.closest('li')
    const vizinhos = [li?.nextElementSibling, li?.previousElementSibling].map((x) => x?.querySelector<HTMLElement>('button')).filter((x): x is HTMLElement => !!x)
    const r = await decidirPedido(aprovar ? { id: pedido.id, aprovar: true } : { id: pedido.id, aprovar: false })
    setEnviando(false)
    if (!r.ok) return setErro(r.motivo)
    setTimeout(() => vizinhos.find((x) => x.isConnected)?.focus(), 60)
  }
  const titulo = tituloDoPedidoDeAprovacao(pedido)
  return (
    <div ref={linha} className="aprov-linha-botoes" data-teste="time-pedido-botoes" data-pedido={pedido.id} data-so-ver={soVer || undefined} role="group" aria-label={titulo}>
      {!soVer && <button className="chat-botao primario pequeno" data-teste="time-aprovar" disabled={enviando} title={`Aprovar: ${titulo}`} onClick={() => void decidir(true)}>Aprovar</button>}
      {!soVer && <button className="chat-link" data-teste="time-recusar" disabled={enviando} title={`Recusar: ${titulo}`} onClick={() => void decidir(false)}>Recusar</button>}
      {aoVer && (
        <button className="chat-link" data-teste="time-ver-pedido" title={soVer ? 'O pedido está na barra desta conversa: leva até ele' : undefined} onClick={() => aoVer(pedido)}>
          Ver pedido ›
        </button>
      )}
      {erro && <p className="aprov-erro" role="alert">{erro}</p>}
    </div>
  )
}
