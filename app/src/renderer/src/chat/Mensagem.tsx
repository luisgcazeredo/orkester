import hljs from 'highlight.js/lib/core'
import { useMemo, useState } from 'react'
import { Mail } from 'lucide-react'
import { renderizarMarkdown } from '../../../shared/markdown'
import '../arquivos/realce' // registra as línguas no highlight.js (o núcleo vem vazio)
import { irParaPagina } from '../casca/paginas'
import { usarLoja } from '../estado/loja'
import { pedirEIr } from '../paginas/leitor/pedido'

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
  const clique = (e: React.MouseEvent): void => {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    e.preventDefault()
    const externo = a.getAttribute('data-externo')
    if (externo) return void window.ork.leitor.externo(externo)
    const arquivo = a.getAttribute('data-arquivo')
    // o principal confere o caminho (dentro da pasta do espaço) e responde; .md abre no Leitor, o resto só aparece na pasta
    if (arquivo && espacoId) void window.ork.kanban.abrirCaminho(espacoId, arquivo).then((r) => r.ok && r.acao === 'leitor' && pedirEIr({ de: r.de }, irParaPagina))
  }
  return <div className={`md-corpo chat-md ${classe ?? ''}`} onClick={clique} dangerouslySetInnerHTML={{ __html: html }} />
}

const LINHAS_DA_MENSAGEM = 8
const LINHAS_DO_RECADO = 6

/** A sua mensagem, ou o recado de outro agente (`de`). Passou do limite de linhas, dobra e mostra "ver tudo". */
export function MensagemDoUsuario({ texto, de, primeira }: { texto: string; de?: string; primeira: boolean }) {
  const [aberta, setAberta] = useState(false)
  const limite = de ? LINHAS_DO_RECADO : LINHAS_DA_MENSAGEM
  const linhas = texto.split('\n').length
  const dobrar = linhas > limite && !aberta
  return (
    <div className={`chat-usuario${de ? ' recado' : ''}`} data-teste={de ? 'chat-recado' : 'chat-usuario'}>
      {de ? (
        <span className="chat-selo-recado" title="Recado de outro agente, entregue pela caixa de entrada">
          <Mail size={10} /> de {de}
        </span>
      ) : (
        primeira && <span className="chat-rotulo">Você</span>
      )}
      <div className={`chat-usuario-texto${dobrar ? ' dobrada' : ''}`} style={dobrar ? { maxHeight: `${limite * 1.5}em` } : undefined}>
        {texto}
      </div>
      {linhas > limite && (
        <button className="chat-ver-tudo" onClick={() => setAberta((a) => !a)}>
          {aberta ? 'recolher' : `ver tudo (${linhas} linhas)`}
        </button>
      )}
    </div>
  )
}
