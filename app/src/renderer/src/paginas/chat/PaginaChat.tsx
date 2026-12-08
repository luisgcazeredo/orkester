import { useMemo, useState } from 'react'
import { LayoutGrid, MessageSquarePlus, Search } from 'lucide-react'
import type { NoTerminal } from '../../../../shared/modelo'
import { PRESETS_PADRAO } from '../../../../shared/modelo'
import { irParaPagina } from '../../casca/paginas'
import { Conversa, IconeDoEstado, SeletorDeMotor, usarConversa } from '../../chat/Conversa'
import { tituloDoPedido, ultimaFala } from '../../chat/linhaDoTempo'
import { trocarMotorDoCartao, usarTodasAsVistas, vistaDe } from '../../chat/usarChat'
import { adicionarNo, enquadrarNo, usarLoja } from '../../estado/loja'
import { mudarTerminal } from '../../estado/terminais'
import { CorpoXterm } from '../../terminal/CorpoXterm'
import { COR_AGENTE, ICONE_AGENTE } from '../../nos/icones'

// Página Chat (1.9.13, frente D): à esquerda os cartões de Claude do espaço (por andar, com o estado e a última fala);
// à direita a MESMA conversa do cartão do Quadro, em tela cheia (duas telas, um processo — como já é com o xterm).
// Generalista: nenhuma função nem Maestro é suposto; vale para qualquer cartão de Claude.

interface Item {
  no: NoTerminal
  andar: string
}

const MAX_LISTA = 200
let lembrado: string | null = null

function ItemDaLista({ item, escolhido, aoEscolher }: { item: Item; escolhido: boolean; aoEscolher: () => void }) {
  const { no } = item
  const emChat = no.motor === 'chat'
  // só liga a conversa dos cartões em chat: o terminal não tem retrato para mostrar aqui
  return emChat ? <ItemEmChat item={item} escolhido={escolhido} aoEscolher={aoEscolher} /> : <ItemEmTerminal item={item} escolhido={escolhido} aoEscolher={aoEscolher} />
}

function ItemEmChat({ item, escolhido, aoEscolher }: { item: Item; escolhido: boolean; aoEscolher: () => void }) {
  const vista = usarConversa(item.no.id)
  const s = vista.estado?.situacao ?? 'encerrado'
  const pedido = vista.estado?.pendentes[0]
  const fala = ultimaFala(vista.modelo).replace(/\s+/g, ' ')
  const linha2 = pedido ? tituloDoPedido(pedido) : fala
  return (
    <button className={`chat-item${escolhido ? ' escolhido' : ''}${s === 'encerrado' ? ' fechado' : ''}`} data-teste="chat-item" data-no={item.no.id} data-situacao={s} onClick={aoEscolher}>
      <span className="chat-item-linha">
        <IconeDoEstado vista={vista} />
        <span className="chat-item-nome">{item.no.nome}</span>
        {s === 'encerrado' && <span className="chat-item-selo">fechado</span>}
      </span>
      <span className="chat-item-fala">{linha2 || (s === 'livre' ? 'Sem conversa ainda' : '')}</span>
    </button>
  )
}

function ItemEmTerminal({ item, escolhido, aoEscolher }: { item: Item; escolhido: boolean; aoEscolher: () => void }) {
  const Icone = ICONE_AGENTE[item.no.agente]
  return (
    <button className={`chat-item${escolhido ? ' escolhido' : ''}`} data-teste="chat-item" data-no={item.no.id} data-situacao="terminal" onClick={aoEscolher}>
      <span className="chat-item-linha">
        <Icone size={12} style={{ color: COR_AGENTE[item.no.agente] }} />
        <span className="chat-item-nome">{item.no.nome}</span>
        <span className="chat-item-selo">terminal</span>
      </span>
    </button>
  )
}

export function PaginaChat() {
  const espaco = usarLoja((e) => e.espaco)
  const presets = usarLoja((e) => e.preferencias.presets)
  const [escolhidoId, setEscolhidoId] = useState<string | null>(lembrado)
  const [filtro, setFiltro] = useState('')

  const itens = useMemo<Item[]>(() => {
    if (!espaco) return []
    const planos = [{ nome: 'Andar 1', nos: espaco.nos }, ...espaco.andares.map((a, i) => ({ nome: a.nome || `Andar ${i + 2}`, nos: a.nos }))]
    return planos.flatMap((p) => p.nos.flatMap((n) => (n.tipo === 'terminal' && n.agente === 'claude' ? [{ no: n, andar: p.nome }] : []))).slice(0, MAX_LISTA)
  }, [espaco])

  const visiveis = useMemo(() => {
    const f = filtro.trim().toLowerCase()
    return f ? itens.filter((i) => i.no.nome.toLowerCase().includes(f)) : itens
  }, [itens, filtro])
  usarTodasAsVistas() // redesenha quando qualquer conversa ligada muda
  const esperando = new Set(itens.filter((i) => vistaDe(i.no.id)?.estado?.situacao === 'pergunta').map((i) => i.no.id))
  const porAndar = useMemo(() => {
    const mapa = new Map<string, Item[]>()
    // quem espera você aparece uma vez só, no topo ("Esperam você")
    for (const i of visiveis) if (!esperando.has(i.no.id)) mapa.set(i.andar, [...(mapa.get(i.andar) ?? []), i])
    return [...mapa.entries()]
  }, [visiveis, esperando])

  const escolhido = itens.find((i) => i.no.id === escolhidoId) ?? itens.find((i) => i.no.motor === 'chat') ?? itens[0]
  const escolher = (id: string): void => {
    lembrado = id
    setEscolhidoId(id)
  }

  const novaConversa = (): void => {
    const preset = presets.find((p) => p.agente === 'claude') ?? PRESETS_PADRAO.find((p) => p.agente === 'claude')
    if (!preset) return
    // o cartão nasce JÁ em chat (um cartão de terminal aberto e trocado depois gastaria um processo à toa)
    const id = adicionarNo({ tipo: 'terminal', preset, motor: 'chat' }, 0, 0, { noCentro: true })
    if (id) escolher(id)
  }

  return (
    <div className="chat-pagina" data-pagina-geral="chat">
      <aside className="chat-lateral" aria-label="Conversas">
        <button className="chat-nova" data-teste="chat-nova" onClick={novaConversa} disabled={!espaco}>
          <MessageSquarePlus size={14} /> Nova conversa
        </button>
        <label className="chat-filtro">
          <Search size={12} />
          <input value={filtro} placeholder="Filtrar" onChange={(e) => setFiltro(e.target.value)} aria-label="Filtrar conversas" />
        </label>
        <div className="chat-lista rolavel" data-teste="chat-lista">
          {itens.length === 0 && <p className="chat-dica chat-lista-vazia">Nenhuma conversa neste espaço.</p>}
          {esperando.size > 0 && (
            <section data-teste="chat-esperam">
              <h4>Esperam você · {esperando.size}</h4>
              {visiveis.filter((i) => esperando.has(i.no.id)).map((i) => (
                <ItemDaLista key={`e${i.no.id}`} item={i} escolhido={i.no.id === escolhido?.no.id} aoEscolher={() => escolher(i.no.id)} />
              ))}
            </section>
          )}
          {porAndar.map(([andar, lista]) => (
            <section key={andar}>
              <h4>{andar}</h4>
              {lista.map((i) => (
                <ItemDaLista key={i.no.id} item={i} escolhido={i.no.id === escolhido?.no.id} aoEscolher={() => escolher(i.no.id)} />
              ))}
            </section>
          ))}
        </div>
      </aside>

      <section className="chat-direita">
        {!escolhido ? (
          <div className="chat chat-vazio" data-teste="chat-pagina-vazia">
            <p>Nenhuma conversa neste espaço.</p>
            <button className="chat-botao primario" onClick={novaConversa} disabled={!espaco}>Nova conversa</button>
            <p className="chat-dica">Abre um Claude em chat no Quadro, na pasta do espaço.</p>
          </div>
        ) : (
          <DaConversa key={escolhido.no.id} item={escolhido} />
        )}
      </section>
    </div>
  )
}

function DaConversa({ item }: { item: Item }) {
  const { no } = item
  const emChat = no.motor === 'chat'
  return (
    <>
      <header className="chat-pagina-topo" data-teste="chat-pagina-topo">
        <span className="chat-pagina-nome">{no.nome}</span>
        <span className="chat-dica">{item.andar} · {no.pasta || 'pasta do espaço'}</span>
        <span className="chat-espaco" />
        {emChat ? <CabecalhoDoChatNaPagina no={no} /> : <SeletorDeMotor no={no} vista={null} />}
        <button className="chat-link" data-teste="chat-ver-no-quadro" onClick={() => (enquadrarNo(no.id), irParaPagina('quadro'))}>
          <LayoutGrid size={12} /> Ver no Quadro
        </button>
      </header>
      {emChat ? (
        <Conversa no={no} variante="pagina" ativo />
      ) : (
        <div className="chat-terminal-pagina" data-teste="chat-terminal-pagina">
          <div className="chat-terminal-aviso">
            <span>Este agente está em terminal.</span>
            <button className="chat-botao" data-teste="chat-abrir-em-chat" onClick={() => void trocarMotorDoCartao(no.id, 'chat', 'agora').then((r) => r.ok && r.quando === 'feita' && mudarTerminal(no.id, (n) => ({ ...n, motor: 'chat' })))}>
              Abrir em chat
            </button>
          </div>
          <div className="chat-terminal-corpo">
            <CorpoXterm id={no.id} ativo />
          </div>
        </div>
      )}
    </>
  )
}

function CabecalhoDoChatNaPagina({ no }: { no: NoTerminal }) {
  const vista = usarConversa(no.id)
  return (
    <>
      <IconeDoEstado vista={vista} />
      <span className="chat-dica">{vista.estado?.situacao === 'trabalhando' ? 'trabalhando' : vista.estado?.situacao === 'pergunta' ? 'espera você' : vista.estado?.situacao === 'livre' ? 'livre' : 'fechado'}</span>
      <SeletorDeMotor no={no} vista={vista} />
    </>
  )
}
