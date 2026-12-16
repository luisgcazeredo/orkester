import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, LayoutGrid, MessageSquarePlus, MoreHorizontal, Pencil, Search, Users } from 'lucide-react'
import type { Espaco, Funcao, NoTerminal } from '../../../../shared/modelo'
import type { MembroDoTime, TimeDaConversa } from '../../../../shared/api'
import { rotuloDoModelo } from '../../../../shared/modelos'
import { usarModelosVistos } from '../../chat/preferencias'
import { planosComTerminais } from '../../../../shared/planos'
import { irParaPagina } from '../../casca/paginas'
import { abrirKanban } from '../abrir'
import { Conversa, IconeDoEstado, SeletorDeMotor, usarConversa } from '../../chat/Conversa'
import { caminhoCurto, tituloDoPedido, ultimaFala } from '../../chat/linhaDoTempo'
import { usarMenuComTeclado } from '../../chat/menuTeclado'
import { PainelDoTime } from '../../chat/PainelDoTime'
import { FotoNoAvatar } from '../../chat/ItemDoTime'
import { usarTimeDoPainelPublicado, verQuemPediu } from '../../chat/PedidoPreso'
import { fotoDaFuncao } from '../../ui/fotoDaFuncao'
import { usarTime } from '../../chat/usarTime'
import { avisoDaBarraDoTime } from '../../chat/dadosDoTime'
import { trocarMotorDoCartao, usarTodasAsVistas, vistaDe, type VistaDaConversa } from '../../chat/usarChat'
import { apagarConversa, fecharConversa, idsParaLigar, nomesDoTime, pedidoDeAprovacaoDe, quemEspera, reabrirConversa, renomearConversa, usarLigacao } from '../../estado/conversas'
import { aoPedirConversa, curtoDoPedido, focarPedidoNaBarra, pedidoQueEspera, pedidosDaBarra, pedidosDoTime, raizTemChat, usarPedidosDeAprovacao } from '../../chat/usarAprovacao'
import { subtituloDaConversa } from '../../chat/dadosDoTime'
import { enquadrarNo, usarLoja } from '../../estado/loja'
import { CorpoXterm } from '../../terminal/CorpoXterm'
import { COR_AGENTE, ICONE_AGENTE } from '../../nos/icones'
import { Dialogo } from '../../ui/Dialogo'
import { definirAprovacao, desligarAprovacaoDoTime, mudarTerminal } from '../../estado/terminais'
import '../../estilos/chat-pagina.css'
import { NovaConversa } from './NovaConversa'
import { raizDoTime, timeDe } from './operacoes'
import { avataresDe, type Avatar } from './avatar'
import { tituloDe } from './titulo'
import { itensDaLista, secoesDaLista, type ItemDaLista, type Secao } from './secoes'

// Página Chat (1.9.13 frente D; 1.9.14 frente C): à esquerda as conversas do espaço em seções (Esperam você · Só no chat ·
// No Quadro por andar · Fechadas); à direita a MESMA conversa do cartão do Quadro, em tela cheia (duas telas, um processo),
// e, quando a conversa tem time, o painel do time na terceira coluna. Generalista: nenhuma função nem Maestro é suposto.

const SEM_FUNCOES: readonly Funcao[] = []
const SEM_IDS: readonly string[] = []
const SEM_FECHADOS: Array<{ id: string; nome: string; funcao?: string }> = []
let lembrado: string | null = null
const NOME_DO_ESTADO = { livre: 'livre', trabalhando: 'trabalhando', pergunta: 'espera você', encerrado: 'fechado' } as const

function acharTerminal(e: Espaco, id: string): NoTerminal | undefined {
  for (const p of planosComTerminais(e)) for (const n of p.nos) if (n.tipo === 'terminal' && n.id === id) return n
  return undefined
}


// ---------- a lista ----------

const ItemDaListaDeConversas = memo(function ItemDaListaDeConversas({ item, vista, avatar, espera, aprovacao, parada, escolhido, aoEscolher, funcoes }: { item: ItemDaLista; /** C4: o `ork` dele está parado no portão esperando você: o ícone para de girar e fica âmbar */ parada?: boolean; /** 1.9.15: "Maestro 4 quer abrir o Revisor" (pedido de aprovação preso nesta conversa ou no time dela) */ aprovacao?: string; vista: VistaDaConversa | undefined; /** sigla e cor, únicas na lista (e iguais no painel do time) */ avatar: Avatar | undefined; /** quem espera você nesta conversa (ela, alguém do time ou ninguém): vem de fora porque depende do time */ espera: string | null; escolhido: boolean; aoEscolher: (id: string) => void; funcoes: readonly Funcao[] }) {
  const { no } = item
  const emChat = no.motor === 'chat' && !no.fechada
  const s = no.fechada ? 'encerrado' : emChat ? vista?.estado?.situacao ?? 'encerrado' : 'terminal'
  const titulo = tituloDe(no, vista, funcoes)
  const pedido = vista?.estado?.pendentes[0]
  // D10 (C10): o Claude não confia na pasta: a lista diz o mesmo que o cabeçalho (ponto âmbar parado + "espera você confiar na pasta")
  const semConfianca = emChat && vista?.estado?.bloqueio === 'sem-confianca'
  const fala = vista ? ultimaFala(vista.modelo).replace(/\s+/g, ' ') : ''
  const linha2 = aprovacao ? aprovacao : semConfianca ? 'espera você confiar na pasta' : espera === null ? (emChat ? (pedido ? tituloDoPedido(pedido) : fala) : '') : espera ? `${espera} espera você` : pedido ? tituloDoPedido(pedido) : 'espera você'
  const Icone = ICONE_AGENTE[no.agente]
  return (
    <button
      className={`chat-item${escolhido ? ' escolhido' : ''}${s === 'encerrado' ? ' fechado' : ''}${espera !== null ? ' espera' : ''}`}
      data-teste="chat-item"
      data-no={no.id}
      data-situacao={s}
      data-secao={item.local.tipo}
      title={titulo}
      aria-label={titulo}
      onClick={() => aoEscolher(no.id)}
    >
      <span className="chat-item-linha">
        <span className="chat-item-avatar" aria-hidden style={{ '--matiz': avatar?.matiz ?? 220 } as React.CSSProperties}><FotoNoAvatar foto={fotoDaFuncao(funcoes, no.funcao)}>{avatar?.sigla ?? '?'}</FotoNoAvatar></span>
        {parada || semConfianca ? <span className="chat-estado pergunta aprov-parada" data-teste="chat-item-parada" data-motivo={parada ? 'aprovar' : 'confiar'} role="img" aria-label={parada ? 'Espera você aprovar' : 'Espera você confiar na pasta'} title={parada ? 'Espera você aprovar' : 'Espera você confiar na pasta'}><span className="chat-bolinha" /></span> : emChat && vista ? <IconeDoEstado vista={vista} /> : <Icone size={12} style={{ color: COR_AGENTE[no.agente] }} />}
        <span className="chat-item-nome" data-teste="chat-item-titulo">{titulo}</span>
        {item.time.length > 0 && <span className="chat-item-time" title={`${item.time.length} no time`} data-teste="chat-item-time"><Users size={10} /> {item.time.length}</span>}
        {item.temCartao && <span className="chat-item-cartao" title="Tem cartão no Quadro" data-teste="chat-item-cartao"><LayoutGrid size={10} /></span>}
        {vista?.estado?.dormente && !no.fechada ? <span className="chat-item-selo" data-teste="chat-item-dormindo" title="Sem processo: escreva para acordar">dormindo</span> : null}
        {no.fechada ? <span className="chat-item-selo">fechada</span> : !emChat && <span className="chat-item-selo">terminal</span>}
      </span>
      <span className={`chat-item-fala${espera !== null || semConfianca ? ' atencao' : ''}`}>
        {/* U7: "<agente> · <última fala ou estado>"; o que espera você continua em âmbar, sem o nome na frente */}
        {espera !== null || aprovacao || semConfianca ? linha2 : <span className="chat-item-dono">{subtituloDaConversa({ nome: no.nome, funcao: no.funcao, fala: linha2, estado: no.fechada ? 'fechada' : !emChat ? 'terminal' : vista?.estado?.dormente ? 'dormindo' : '' })}</span>}
      </span>
    </button>
  )
})

function SecaoDaLista({ paradas, avatares, secao, escolhidoId, escolher, funcoes, nomes, recolhidas, alternar }: { avatares: ReadonlyMap<string, Avatar>; secao: Secao; escolhidoId: string | undefined; escolher: (id: string) => void; funcoes: readonly Funcao[]; /** C4: quem está parado esperando você aprovar */ paradas: ReadonlySet<string>; nomes: ReadonlyMap<string, string>; recolhidas: ReadonlySet<string>; alternar: (id: string) => void }) {
  const recolhida = recolhidas.has(secao.id)
  const itens = (lista: ItemDaLista[]) =>
    lista.map((i) => <ItemDaListaDeConversas key={i.no.id} item={i} vista={vistaDe(i.no.id)} avatar={avatares.get(i.no.id)} espera={quemEspera(i, nomes)} aprovacao={textoDoPedidoDe(i)} parada={paradas.has(i.no.id)} escolhido={i.no.id === escolhidoId} aoEscolher={escolher} funcoes={funcoes} />)
  return (
    <section data-teste={`chat-secao-${secao.id}`} data-recolhida={recolhida || undefined}>
      <h4>
        <button className="chat-secao-titulo" data-teste={`chat-secao-titulo-${secao.id}`} aria-expanded={!recolhida} onClick={() => alternar(secao.id)}>
          {recolhida ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
          {secao.titulo} · {secao.itens.length}
        </button>
      </h4>
      {!recolhida && (secao.grupos ? secao.grupos.map((g) => (
        <div key={g.andar} className="chat-grupo" data-teste="chat-grupo-andar">
          <h5>{g.andar}</h5>
          {itens(g.itens)}
        </div>
      )) : itens(secao.itens))}
    </section>
  )
}

function textoDoPedidoDe(i: ItemDaLista): string | undefined {
  const p = pedidoDeAprovacaoDe(i)
  return p ? curtoDoPedido(p) : undefined
}

// ---------- a página ----------

export function PaginaChat() {
  const espaco = usarLoja((e) => e.espaco)
  const funcoes = usarLoja((e) => e.preferencias.funcoes) ?? SEM_FUNCOES
  const [focoId, setFocoId] = useState<string | null>(lembrado)
  const [filtro, setFiltro] = useState('')
  const [nova, setNova] = useState<{ id: string; nome: string } | 'solta' | null>(null)
  const [recolhidas, setRecolhidas] = useState<ReadonlySet<string>>(new Set(['fechadas']))
  const [versaoDoTime, setVersaoDoTime] = useState(0)

  const itens = useMemo<ItemDaLista[]>(() => (espaco ? itensDaLista(espaco) : []), [espaco])
  const idsLigados = useMemo(() => (espaco ? idsParaLigar(espaco, itens, false) : []), [espaco, itens])
  usarLigacao(idsLigados) // liga as abertas em chat (e o time delas): é daí que vêm o estado, o título e "quem espera"
  const versaoDasVistas = usarTodasAsVistas() // redesenha quando qualquer conversa ligada muda
  const pedidos = usarPedidosDeAprovacao(espaco?.id) // 1.9.15: redesenha a lista ("Esperam você") e o painel quando um pedido entra ou sai

  const paradas = useMemo(() => new Set(itens.filter((i) => pedidoQueEspera(pedidos, i.no.id)).map((i) => i.no.id)), [itens, pedidos])

  const nomes = useMemo(() => {
    const m = new Map<string, string>()
    if (espaco) for (const p of planosComTerminais(espaco)) for (const n of p.nos) if (n.tipo === 'terminal') m.set(n.id, n.nome)
    return m
  }, [espaco])

  // sigla e cor de cada conversa da lista e de cada agente dos times: uma conta só, sem sigla repetida (lista e painel iguais)
  const avatares = useMemo(() => {
    void versaoDasVistas
    const rotulos: Array<{ id: string; titulo: string }> = []
    const vistos = new Set<string>()
    for (const i of itens) {
      for (const id of [i.no.id, ...i.time]) {
        if (vistos.has(id) || !espaco) continue
        const no = acharTerminal(espaco, id)
        if (no) {
          vistos.add(id)
          rotulos.push({ id, titulo: tituloDe(no, vistaDe(id), funcoes) })
        }
      }
    }
    return avataresDe(rotulos)
  }, [itens, espaco, funcoes, versaoDasVistas])

  const secoes = secoesDaLista(itens, {
    filtro,
    quemEspera: (i) => quemEspera(i, nomes),
    texto: (i) => [tituloDe(i.no, vistaDe(i.no.id), funcoes), i.no.nome, i.no.funcao ?? '', vistaDe(i.no.id) ? ultimaFala(vistaDe(i.no.id)!.modelo) : ''].join(' ')
  })
  const esperam = secoes.find((s) => s.id === 'esperam')?.itens.length ?? 0

  // Quem se vê: a conversa de `focoId` (ou, se ela é de um time, a de quem o time pertence + o agente aberto no lugar dela)
  const raizId = espaco && focoId ? raizDoTime(espaco, focoId) : null
  const item = (raizId && itens.find((i) => i.no.id === raizId)) || itens.find((i) => !i.no.fechada && i.no.motor === 'chat') || itens.find((i) => !i.no.fechada) || itens[0]
  const membro = item && focoId && focoId !== item.no.id && item.time.includes(focoId) && espaco ? acharTerminal(espaco, focoId) : undefined
  const escolher = useCallback((id: string): void => {
    lembrado = id
    setFocoId(id)
  }, [])
  // L6 (revisão do lote): "Ver ›" do aviso de quem está só no Chat abre a conversa dele
  useEffect(() => aoPedirConversa(escolher), [escolher])
  // "Segue o sucessor": a conversa em tela sumiu (o Maestro fez `ork passar` e `sair`)? Vai para quem ficou com o time dele.
  const ultimoTime = useRef<{ raiz: string; time: string[] } | null>(null)
  useEffect(() => {
    const antes = ultimoTime.current
    if (antes && espaco && !acharTerminal(espaco, antes.raiz)) {
      ultimoTime.current = null
      const s = itens.find((i) => antes.time.includes(i.no.id)) ?? itens.find((i) => i.time.some((t) => antes.time.includes(t)))
      if (s) {
        lembrado = s.no.id
        setFocoId(s.no.id)
      }
      return
    }
    if (item && !item.no.fechada) ultimoTime.current = { raiz: item.no.id, time: item.time }
  }, [itens, item, espaco])
  const alternar = (id: string): void => setRecolhidas((r) => (r.has(id) ? new Set([...r].filter((x) => x !== id)) : new Set([...r, id])))
  // quem do time foi fechado: o principal não o lê mais, mas ele continua dele (o painel mostra "fechado" com Reabrir)
  const fechadosDoTime = useMemo(() => {
    if (!espaco || !item) return SEM_FECHADOS
    const ids = new Set(item.time)
    const achados: Array<{ id: string; nome: string; funcao?: string }> = []
    for (const pl of planosComTerminais(espaco)) for (const n of pl.nos) if (n.tipo === 'terminal' && n.fechada && ids.has(n.id)) achados.push({ id: n.id, nome: n.nome, ...(n.funcao ? { funcao: n.funcao } : {}) })
    return achados
  }, [espaco, item])
  const comTime = !!item && item.time.length > 0 && item.no.motor === 'chat' && !item.no.fechada
  // D5 (L5): enquanto o painel está à vista, a barra sabe quem é do time dele (o pedido deles se decide na linha do painel)
  usarTimeDoPainelPublicado(comTime && item ? [item.no.id, ...item.time] : SEM_IDS)
  // UMA leitura do time por tela: o painel e a tarefa do agente aberto saem dela
  const { time: timeLido, carregou: timeCarregou } = usarTime(comTime && item ? item.no.id : null, espaco?.id, versaoDoTime)

  return (
    <div className={`chat-pagina${comTime ? ' com-time' : ''}`} data-pagina-geral="chat">
      <aside className="chat-lateral" aria-label="Conversas">
        <button className="chat-nova" data-teste="chat-nova" onClick={() => setNova('solta')} disabled={!espaco} title="Nova conversa">
          <MessageSquarePlus size={14} /> <span className="chat-nova-texto">Nova conversa</span>
        </button>
        <label className="chat-filtro">
          <Search size={12} />
          <input value={filtro} placeholder="Filtrar conversas" onChange={(e) => setFiltro(e.target.value)} aria-label="Filtrar conversas" />
        </label>
        <div className="chat-lista rolavel" data-teste="chat-lista" data-esperam={esperam}>
          {itens.length === 0 && <p className="chat-dica chat-lista-vazia">Nenhuma conversa neste espaço.</p>}
          {itens.length > 0 && secoes.length === 0 && <p className="chat-dica chat-lista-vazia">Nenhuma conversa com “{filtro.trim()}”.</p>}
          {secoes.map((s) => (
            <SecaoDaLista key={s.id} paradas={paradas} avatares={avatares} secao={s} escolhidoId={item?.no.id} escolher={escolher} funcoes={funcoes} nomes={nomes} recolhidas={filtro.trim() && s.id === 'fechadas' ? new Set() : recolhidas} alternar={alternar} />
          ))}
        </div>
      </aside>

      <section className="chat-direita">
        {!item ? (
          <div className="chat chat-vazio" data-teste="chat-pagina-vazia">
            <p>Nenhuma conversa neste espaço.</p>
            <button className="chat-botao primario" data-teste="chat-nova-vazia" onClick={() => setNova('solta')} disabled={!espaco}>Nova conversa</button>
            <p className="chat-dica">Escolha com quem falar, o modelo, a pasta e se ela vira cartão no Quadro.</p>
          </div>
        ) : (
          <DaConversa key={(membro ?? item.no).id} item={item} alvo={membro ?? item.no} voltarParaRaiz={membro ? () => escolher(item.no.id) : undefined} funcoes={funcoes} time={timeLido} />
        )}
      </section>

      {comTime && item && espaco && (
        <PainelDoTime
          raiz={item.no.id}
          time={timeLido}
          carregou={timeCarregou}
          aberto={(membro ?? item.no).id}
          aoAbrir={(m: MembroDoTime) => escolher(m.id)}
          aoAbrirTarefa={(numero) => abrirKanban({ numero })}
          aoNovoAgente={(m: MembroDoTime) => setNova({ id: m.id, nome: m.nome })}
          aoVerNoKanban={() => void irParaPagina('kanban')}
          avatares={avatares}
          fechados={fechadosDoTime}
          aoReabrir={(id) => reabrirConversa(id)}
          aprovacao={item.no.aprovacao}
          // M1 (revisão F2): "Sozinho, você vê" desliga a raiz E o time (ninguém do meio fica com chave própria calada)
          aoMudarAprovacao={(pede) => (pede ? definirAprovacao(item.no.id, true) : void desligarAprovacaoDoTime(item.no.id))}
          pedidos={pedidosDoTime(pedidos, item.no.id, item.time)}
          // U1: a conversa que tem o pedido preso na barra (a raiz dele, ou a de cima quando ela é quem mostra)
          aoVerPedido={(p) => {
            // D5 (L5): a raiz do pedido não tem chat (terminal, shell…): não há barra onde focar; leva ao cartão de quem pediu, onde o aviso mostra o pedido inteiro
            const raizDele = espaco ? acharTerminal(espaco, p.raiz) : undefined
            if (!raizTemChat(raizDele)) {
              const ver = verQuemPediu(espaco, p.deId)
              if (ver) return ver()
            }
            escolher(item.time.includes(p.raiz) || p.raiz === item.no.id ? p.raiz : item.no.id)
            focarPedidoNaBarra(p.id) // L1: rola até a barra e foca o Aprovar (espera a barra desenhar)
          }}
          // L1: o pedido já na barra da conversa à vista fica só com "Ver pedido ›" no painel
          naBarra={(() => {
            const vendo = membro ?? item.no
            return vendo.motor === 'chat' && !vendo.fechada ? pedidosDaBarra(pedidos, espaco, vendo.id)[0]?.id : undefined
          })()}
        />
      )}

      {nova && (
        <NovaConversa
          noTime={nova === 'solta' ? undefined : nova}
          aoFechar={() => setNova(null)}
          aoCriada={(id) => {
            // "+ Agente": o time relê e a tela vai para o agente novo; conversa solta: vai para ela
            if (nova !== 'solta') setVersaoDoTime((v) => v + 1)
            escolher(id)
          }}
        />
      )}
    </div>
  )
}

// ---------- a conversa escolhida ----------

type Confirmacao = null | { tipo: 'fechar' } | { tipo: 'apagar' }

function DaConversa({ item, alvo, voltarParaRaiz, funcoes, time }: { item: ItemDaLista; alvo: NoTerminal; voltarParaRaiz?: () => void; funcoes: readonly Funcao[]; time: TimeDaConversa | null }) {
  const no = alvo
  const raiz = item.no
  const espaco = usarLoja((e) => e.espaco)
  const emChat = no.motor === 'chat'
  const aberta = !no.fechada
  const ehRaiz = no.id === raiz.id
  const [confirmando, setConfirmando] = useState<Confirmacao>(null)
  const [renomeando, setRenomeando] = useState(false)
  const [aviso, setAviso] = useState('')
  const vista = vistaDe(no.id)
  const vistos = usarModelosVistos()
  // U2: com um pedido dele preso no portão, ele está parado esperando você, não "livre" nem "trabalhando"
  const todosOsPedidos = usarPedidosDeAprovacao(espaco?.id)
  const esperaAprovar = pedidoQueEspera(todosOsPedidos, no.id)
  // N1 (1.9.16): o pedido de alguém ABAIXO dele (o filho, o neto) também é seu: o cabeçalho diz "time espera você"
  const esperaDoTime = useMemo(() => {
    if (!espaco || !todosOsPedidos.length) return []
    const abaixo = new Set(timeDe(espaco, no.id))
    return abaixo.size ? todosOsPedidos.filter((p) => p.deId && abaixo.has(p.deId)) : []
  }, [espaco, todosOsPedidos, no.id])
  const titulo = tituloDe(no, vista, funcoes)
  const tarefa = ehRaiz ? null : time?.membros.find((m) => m.id === no.id)?.tarefas[0] ?? null
  const nomesDoTimeDele = espaco ? nomesDoTime(no.id) : []
  const doTime = nomesDoTimeDele.length

  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(''), 7000)
    return () => clearTimeout(t)
  }, [aviso])

  const fechar = (comTime: boolean): void => {
    // fechada some da conversa aberta: grava o título de hoje (sem ligar a conversa, a lista não o descobriria depois)
    if (!no.titulo && titulo && titulo !== no.nome) renomearConversa(no.id, titulo)
    fecharConversa(no.id, comTime)
    setConfirmando(null)
  }
  const pedirParaFechar = (): void => (doTime > 0 ? setConfirmando({ tipo: 'fechar' }) : fechar(false))
  const abrirEmTerminal = async (): Promise<void> => {
    let r = await trocarMotorDoCartao(no.id, 'terminal', 'agora')
    if (!r.ok && r.recusa === 'ocupado') {
      r = await trocarMotorDoCartao(no.id, 'terminal', 'terminar')
      if (r.ok) setAviso('Vai para o terminal quando ele terminar.')
    }
    if (!r.ok) setAviso(r.motivo)
  }

  const quadro = item.local.tipo === 'quadro' ? item.local.andar : null
  const pasta = no.pasta || espaco?.pasta || ''
  // E3: o mesmo rótulo da pílula ("Haiku 5.5 · baixo")
  const modelo = rotuloDoModelo(no, vista?.estado?.modelo, vistos)?.texto ?? ''
  const situacao = !aberta ? 'encerrado' : emChat ? vista?.estado?.situacao ?? 'encerrado' : null
  const ondeFica = item.local.tipo === 'fora' ? 'Só no chat' : quadro

  return (
    <>
      <header className="chat-pagina-topo" data-teste="chat-pagina-topo">
        <div className="chat-topo-esq">
        <div className="chat-topo-titulo">
          {voltarParaRaiz && (
            <button className="chat-link chat-migalha" data-teste="chat-migalha" onClick={voltarParaRaiz}>
              ← {raiz.nome} <span aria-hidden>›</span> {no.nome}
            </button>
          )}
          {renomeando ? (
            <CampoDeTitulo
              inicial={no.titulo ?? titulo}
              aoSalvar={(t) => {
                renomearConversa(no.id, t)
                setRenomeando(false)
              }}
              aoCancelar={() => setRenomeando(false)}
            />
          ) : (
            <>
              <span className="chat-pagina-nome" data-teste="chat-pagina-nome" title={titulo}>{titulo}</span>
              <button className="chat-lapis" data-teste="chat-renomear" title="Renomear a conversa" aria-label="Renomear a conversa" onClick={() => setRenomeando(true)}>
                <Pencil size={12} />
              </button>
            </>
          )}
          {tarefa && (
            <button className="chat-link chat-topo-tarefa" data-teste="chat-topo-tarefa" title={`Abrir #${tarefa.numero} no Kanban`} onClick={() => abrirKanban({ numero: tarefa.numero })}>
              #{tarefa.numero} · {tarefa.titulo}
            </button>
          )}
          </div>
          <span className="chat-dica chat-topo-detalhe" data-teste="chat-pagina-detalhe" title={pasta}>
            {[no.nome, no.funcao && no.funcao !== no.nome ? no.funcao : '', modelo, pasta ? caminhoCurto(pasta) : '', ondeFica].filter(Boolean).join(' · ')}
          </span>
        </div>
        {aberta && situacao && vista && (
          // C10 (rodada 2): a conversa não abriu porque o Claude não confia na pasta (a faixa "Confiar nesta pasta" está na conversa): não é "fechado"
          vista.estado?.bloqueio === 'sem-confianca' ? (
            <span className="chat-topo-estado aprov-espera-pilula" data-teste="chat-pagina-estado" data-espera="confiar" title="O Claude ainda não confia nesta pasta: use Confiar nesta pasta, na conversa">
              <span className="aprov-espera-marca" aria-hidden>◐</span>
              <span data-teste="chat-pagina-estado-texto">espera confiar</span>
            </span>
          ) : esperaAprovar ? (
            <span className="chat-topo-estado aprov-espera-pilula" data-teste="chat-pagina-estado" data-espera="" title={curtoDoPedido(esperaAprovar)}>
              <span className="aprov-espera-marca" aria-hidden>◐</span>
              <span data-teste="chat-pagina-estado-texto">espera você</span>
            </span>
          ) : esperaDoTime.length > 0 ? (
            <span className="chat-topo-estado aprov-espera-pilula" data-teste="chat-pagina-estado" data-espera="time" title={esperaDoTime.map((p) => curtoDoPedido(p)).join('\n')}>
              <span className="aprov-espera-marca" aria-hidden>◐</span>
              <span data-teste="chat-pagina-estado-texto">time espera você</span>
            </span>
          ) : (
          <span className="chat-topo-estado" data-teste="chat-pagina-estado">
            <IconeDoEstado vista={vista} />
            <span className="chat-dica" data-teste="chat-pagina-estado-texto">{vista.estado?.dormente ? 'dormindo · escreva para acordar' : NOME_DO_ESTADO[situacao]}</span>
          </span>
          )
        )}
        {!aberta && <span className="chat-dica" data-teste="chat-pagina-estado">fechada</span>}
        {aberta && (emChat ? <SeletorDaVista no={no} /> : <SeletorDeMotor no={no} vista={null} />)}
        {quadro && (
          <button className="chat-link" data-teste="chat-ver-no-quadro" onClick={() => (enquadrarNo(no.id), irParaPagina('quadro'))}>
            <LayoutGrid size={12} /> Ver no Quadro
          </button>
        )}
        <MenuDaConversa
          no={no}
          emChat={emChat}
          aberta={aberta}
          aoRenomear={() => setRenomeando(true)}
          aoAbrirEmTerminal={() => void abrirEmTerminal()}
          aoFechar={pedirParaFechar}
          aoReabrir={() => reabrirConversa(no.id)}
          aoApagar={() => setConfirmando({ tipo: 'apagar' })}
          pede={no.aprovacao === 'pede'}
          aoAlternarAprovacao={() => definirAprovacao(no.id, no.aprovacao !== 'pede')}
        />
      </header>
      {aviso && <p className="chat-aviso-topo" role="status" data-teste="chat-aviso-topo">{aviso}</p>}

      {!aberta ? (
        <div className="chat chat-vazio chat-fechada" data-teste="chat-fechada">
          <p>Esta conversa está fechada: o agente parou e o histórico ficou guardado.</p>
          <button className="chat-botao primario" data-teste="chat-reabrir" onClick={() => reabrirConversa(no.id)}>Reabrir</button>
          <p className="chat-dica">Reabrir continua de onde parou.</p>
        </div>
      ) : emChat ? (
        <Conversa no={no} variante="pagina" ativo paraTime={ehRaiz ? undefined : { raiz: raiz.id, aviso: avisoDaBarraDoTime({ nivel: 1 }, raiz.nome ? `o ${raiz.nome}` : undefined) }} />
      ) : (
        <div className="chat-terminal-pagina" data-teste="chat-terminal-pagina">
          <div className="chat-terminal-aviso">
            <span>Este agente está em terminal.</span>
            <button className="chat-botao" data-teste="chat-abrir-em-chat" onClick={() => void trocarMotorDoCartao(no.id, 'chat', 'agora').then((r) => (r.ok ? r.quando === 'feita' && mudarTerminal(no.id, (n) => ({ ...n, motor: 'chat' })) : setAviso(r.motivo)))} /* P3: a recusa (ex.: Codex sem a 1ª resposta) aparece, não some calada */>
              Abrir em chat
            </button>
          </div>
          <div className="chat-terminal-corpo">
            <CorpoXterm id={no.id} ativo />
          </div>
        </div>
      )}

      {confirmando?.tipo === 'fechar' && (
        <Dialogo titulo="Fechar o agente" aoFechar={() => setConfirmando(null)}>
          <p className="dialogo-texto" data-teste="chat-confirma-fechar">Fechar também os {doTime} do time?</p>
          <div className="dialogo-acoes">
            <button className="chat-botao" data-teste="chat-fechar-so" onClick={() => fechar(false)}>Só {no.nome}</button>
            <button className="chat-botao primario" data-teste="chat-fechar-todos" onClick={() => fechar(true)}>Fechar todos</button>
            <button className="chat-botao" onClick={() => setConfirmando(null)}>Cancelar</button>
          </div>
        </Dialogo>
      )}
      {confirmando?.tipo === 'apagar' && (
        <Dialogo titulo="Apagar conversa" aoFechar={() => setConfirmando(null)}>
          <p className="dialogo-texto" data-teste="chat-confirma-apagar">
            Apagar “{titulo}”? Some do Orkester. O histórico continua com o Claude.{item.local.tipo === 'quadro' && ' Ctrl+Z traz de volta.'}
            {doTime > 0 && <> Vão junto: {nomesDoTimeDele.join(', ')}.</>}
          </p>
          <div className="dialogo-acoes">
            <button className="chat-botao" onClick={() => setConfirmando(null)}>Cancelar</button>
            <button className="chat-botao perigo" data-teste="chat-apagar-confirmar" onClick={() => (apagarConversa(no.id, doTime > 0, item.local.tipo === 'quadro'), setConfirmando(null))}>Apagar</button>
          </div>
        </Dialogo>
      )}
    </>
  )
}

function CampoDeTitulo({ inicial, aoSalvar, aoCancelar }: { inicial: string; aoSalvar: (t: string) => void; aoCancelar: () => void }) {
  const [texto, setTexto] = useState(inicial)
  const campo = useRef<HTMLInputElement>(null)
  // Esc/Enter já decidiram: o blur que vem junto com a saída do campo não pode decidir de novo
  const decidido = useRef(false)
  const salvar = (t: string): void => {
    if (decidido.current) return
    decidido.current = true
    aoSalvar(t)
  }
  useEffect(() => void (campo.current?.focus(), campo.current?.select()), [])
  return (
    <input
      ref={campo}
      className="chat-titulo-campo"
      data-teste="chat-titulo-campo"
      value={texto}
      maxLength={80}
      aria-label="Título da conversa"
      placeholder="Em branco volta ao título automático"
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => salvar(texto)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') salvar(texto)
        else if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          decidido.current = true
          aoCancelar()
        }
      }}
    />
  )
}

function SeletorDaVista({ no }: { no: NoTerminal }) {
  const vista = usarConversa(no.id, no.agente)
  return <SeletorDeMotor no={no} vista={vista} />
}

function MenuDaConversa({ no, emChat, aberta, aoRenomear, aoAbrirEmTerminal, aoFechar, aoReabrir, aoApagar, pede, aoAlternarAprovacao }: { no: NoTerminal; emChat: boolean; aberta: boolean; aoRenomear: () => void; aoAbrirEmTerminal: () => void; aoFechar: () => void; aoReabrir: () => void; aoApagar: () => void; /** 1.9.15: a chave "Pede aprovação" desta conversa (vale também sem time aberto, quando o painel não aparece) */ pede: boolean; aoAlternarAprovacao: () => void }) {
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  const menu = usarMenuComTeclado(aberto, () => setAberto(false), botao)
  const agir = (f: () => void) => () => {
    setAberto(false)
    f()
  }
  return (
    <span className="chat-menu-caixa" onPointerDown={(e) => e.stopPropagation()}>
      <button ref={botao} className="chat-link chat-mais" data-teste="chat-menu-mais" aria-haspopup="menu" aria-expanded={aberto} title="Mais ações" aria-label={`Mais ações de ${no.nome}`} onClick={() => setAberto((a) => !a)}>
        <MoreHorizontal size={15} />
      </button>
      {aberto && (
        <>
          <div className="chat-menu-fundo" onClick={() => setAberto(false)} />
          <div ref={menu.ref} onKeyDown={menu.aoTeclar} className="chat-menu-conversa" data-teste="chat-menu-conversa" role="menu">
            <button role="menuitem" data-teste="chat-menu-renomear" onClick={agir(aoRenomear)}>Renomear</button>
            {aberta && (
              <button role="menuitemcheckbox" aria-checked={pede} data-teste="chat-menu-aprovacao" title="Antes de abrir ou fechar agente, criar ou mover tarefa e ligar ou rodar fluxo, ela (e quem ela abrir) espera você aprovar" onClick={agir(aoAlternarAprovacao)}>
                {pede ? '✓ ' : ''}Pede aprovação · {pede ? 'ligado' : 'desligado'}
              </button>
            )}
            {emChat && aberta && <button role="menuitem" data-teste="chat-menu-terminal" onClick={agir(aoAbrirEmTerminal)}>Abrir em terminal</button>}
            {aberta ? (
              <button role="menuitem" data-teste="chat-menu-fechar" onClick={agir(aoFechar)}>Fechar o agente</button>
            ) : (
              <button role="menuitem" data-teste="chat-menu-reabrir" onClick={agir(aoReabrir)}>Reabrir</button>
            )}
            <button role="menuitem" className="perigo" data-teste="chat-menu-apagar" onClick={agir(aoApagar)}>Apagar conversa…</button>
          </div>
        </>
      )}
    </span>
  )
}
