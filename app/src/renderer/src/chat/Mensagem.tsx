import hljs from 'highlight.js/lib/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Mail } from 'lucide-react'
import { renderizarMarkdown } from '../../../shared/markdown'
import '../arquivos/realce' // registra as línguas no highlight.js (o núcleo vem vazio)
import { irParaPagina } from '../casca/paginas'
import { usarLoja } from '../estado/loja'
import { pedirEIr } from '../paginas/leitor/pedido'
import { horaCurta, recadoDoOrkester } from './linhaDoTempo'
import { FotoNoAvatar, usarFotoDoCartao } from './ItemDoTime'

const realcar = (codigo: string, lingua: string): string => hljs.highlight(codigo, { language: lingua, ignoreIllegals: true }).value

// M4: cada chamada com `realcar` monta um leitor de Markdown novo (shared/markdown.ts). A fala pronta não muda mais: guarda o HTML.
const HTML_GUARDADO = new Map<string, string>()
const MAX_GUARDADO = 400

function htmlDe(texto: string, guardar: boolean): string {
  const antes = guardar ? HTML_GUARDADO.get(texto) : undefined
  if (antes !== undefined) return antes
  const html = renderizarMarkdown(texto, { realcar, links: 'kanban' })
  if (guardar) {
    if (HTML_GUARDADO.size >= MAX_GUARDADO) HTML_GUARDADO.delete(HTML_GUARDADO.keys().next().value as string)
    HTML_GUARDADO.set(texto, html)
  }
  return html
}

/** Texto do agente em Markdown. O HTML sai de `renderizarMarkdown` (HTML cru vira texto); o clique em link é tratado aqui. */
export function TextoMd({ texto, classe, parcial }: { texto: string; classe?: string; /** Fala ainda chegando: muda a cada instante, não guarda. */ parcial?: boolean }) {
  const html = useMemo(() => htmlDe(texto, !parcial), [texto, parcial])
  const espacoId = usarLoja((e) => e.espaco?.id)
  // P2 (1.9.16): o clique num caminho sempre responde algo na tela (antes só o .md fazia algo visível; o resto abria o Explorer fora do app e a recusa sumia)
  const [recado, setRecado] = useState<string | null>(null)
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dizer = (texto: string): void => {
    setRecado(texto)
    if (relogio.current) clearTimeout(relogio.current)
    relogio.current = setTimeout(() => setRecado(null), 7000)
  }
  useEffect(() => () => void (relogio.current && clearTimeout(relogio.current)), [])
  const clique = (e: React.MouseEvent): void => {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    e.preventDefault()
    const externo = a.getAttribute('data-externo')
    if (externo) return void window.ork.leitor.externo(externo)
    const arquivo = a.getAttribute('data-arquivo')
    // o principal confere o caminho (dentro da pasta do espaço) e responde; .md abre no Leitor, o resto só aparece na pasta
    if (arquivo && !espacoId) return dizer('Abra um espaço para abrir caminhos.')
    if (arquivo && espacoId) {
      void window.ork.kanban.abrirCaminho(espacoId, arquivo).then((r) => {
        if (!r.ok) return dizer(r.erro)
        if (r.acao === 'leitor') return pedirEIr({ de: r.de }, irParaPagina)
        dizer(`Mostrei ${arquivo} na pasta, numa janela do Explorador de Arquivos.`)
      }).catch(() => dizer('Não deu para abrir esse caminho agora.'))
    }
  }
  return (
    <>
      <div className={`md-corpo chat-md ${classe ?? ''}`} onClick={clique} dangerouslySetInnerHTML={{ __html: html }} />
      {recado && <p className="chat-caminho-recado" role="status" data-teste="chat-caminho-recado">{recado}</p>}
    </>
  )
}

const LINHAS_DA_MENSAGEM = 8
const LINHAS_DO_RECADO = 6

/** G2: a sua mensagem, num balão compacto à direita com a hora embaixo; o recado de outro agente (`de`) fica na largura toda. Passou do limite de linhas, dobra e mostra "ver tudo". */
/** Recado do Orkester (entrega, aviso): cartão compacto — título, uma linha de prévia e "ver tudo"; nunca o texto cru cortado. */
function CartaoDeRecado({ titulo, corpo, de }: { titulo: string; corpo: string; de?: string }) {
  const [aberto, setAberto] = useState(false)
  const linhas = corpo.split('\n')
  const previa = (linhas.find((l) => l.trim()) ?? '').trim()
  // 1.9.17: a entrega de um agente com foto de função mostra a foto no lugar da cartinha; sem foto, o desenho de sempre
  const foto = usarFotoDoCartao(null, de)
  return (
    <div className="chat-recado-cartao" data-teste="chat-recado-cartao" data-aberto={aberto || undefined}>
      <button className="chat-recado-topo" aria-expanded={aberto} onClick={() => setAberto((a) => !a)} title={de ? `Recado de ${de}` : undefined}>
        {foto ? (
          <span className="linha-time-av chat-recado-foto" data-teste="chat-recado-foto" aria-hidden="true">
            <FotoNoAvatar foto={foto}><Mail size={11} aria-hidden /></FotoNoAvatar>
          </span>
        ) : (
          <Mail size={11} aria-hidden />
        )}
        <b>{titulo}</b>
        {!aberto && <span className="chat-recado-previa">{previa.length > 90 ? `${previa.slice(0, 89).trimEnd()}…` : previa}</span>}
        <span className="chat-recado-mais">{aberto ? 'recolher' : `ver tudo (${linhas.length} ${linhas.length === 1 ? 'linha' : 'linhas'})`}</span>
      </button>
      {aberto && <div className="chat-recado-corpo">{corpo}</div>}
    </div>
  )
}

/** Os avisos que foram junto com a sua mensagem ao Maestro: uma linha à parte, discreta (não é sua fala). */
function LinhaDeAviso({ aviso }: { aviso: string }) {
  return (
    <div className="chat-aviso-linha" data-teste="chat-aviso-junto" title="O Orkester avisou o agente disto junto com a sua mensagem">
      {aviso.split('\n').map((l, i) => (
        <span key={i}>ⓘ {l}</span>
      ))}
    </div>
  )
}

export function MensagemDoUsuario({ texto, de, para, aviso, hora }: { texto: string; de?: string; /** avisos tirados do texto */ aviso?: string; /** 1.9.14: você escreveu direto a este agente do time. */ para?: string; /** Hora da mensagem (ms); sem ela (histórico), não se mostra. */ hora?: number }) {
  const [aberta, setAberta] = useState(false)
  const recado = de ? recadoDoOrkester(texto) : null
  if (recado) return <CartaoDeRecado titulo={recado.titulo} corpo={recado.corpo} de={de} />
  if (!texto.trim() && aviso) return <LinhaDeAviso aviso={aviso} />
  const limite = de ? LINHAS_DO_RECADO : LINHAS_DA_MENSAGEM
  const linhas = texto.split('\n').length
  const dobrar = linhas > limite && !aberta
  return (
    <>
    {aviso && <LinhaDeAviso aviso={aviso} />}
    <div className={`chat-usuario${de ? ' recado' : ''}`} data-teste={de ? 'chat-recado' : 'chat-usuario'}>
      {para && (
        <span className="chat-selo-recado" data-teste="chat-voce-para" title="Você escreveu direto a este agente; o coordenador do time vê">Você → {para}</span>
      )}
      {de && (
        <span className="chat-selo-recado" title="Recado de outro agente, entregue pela caixa de entrada">
          <Mail size={10} /> de {de}
        </span>
      )}
      <div className={`chat-usuario-texto${dobrar ? ' dobrada' : ''}`} style={dobrar ? { maxHeight: `${limite * 1.5}em` } : undefined}>
        {texto}
      </div>
      {linhas > limite && (
        <button className="chat-ver-tudo" onClick={() => setAberta((a) => !a)}>
          {aberta ? 'recolher' : `ver tudo (${linhas} linhas)`}
        </button>
      )}
      {!de && hora !== undefined && <span className="chat-hora">{horaCurta(hora)}</span>}
    </div>
    </>
  )
}

/** M4: a rejeição com nota aparece como uma linha da tela, não como se você tivesse escrito (a mensagem continua indo ao Claude). */
export function LinhaDeRejeicao({ texto }: { texto: string }) {
  return (
    <div className="chat-rejeicao" data-teste="chat-rejeicao">
      {texto}
    </div>
  )
}
