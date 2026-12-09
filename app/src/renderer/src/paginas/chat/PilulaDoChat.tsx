import { MessageSquare } from 'lucide-react'
import { irParaPagina } from '../../casca/paginas'
import { usarResumoDoChat } from '../../estado/conversas'
import '../../estilos/chat-pagina.css'

/**
 * 1.9.14 (Frente C, tela E): no canto de baixo do Quadro, "N conversas só no Chat · ● M espera você · Abrir ›". Conversa
 * só no Chat não tem cartão para ver no Quadro; a pílula é o aviso de que ela existe e de que algo espera você. Some
 * quando não há nenhuma.
 */
export function PilulaDoChat() {
  const r = usarResumoDoChat()
  if (r.soNoChat === 0) return null
  return (
    <button type="button" className="pilula pilula-chat" data-teste="pilula-do-chat" data-so-no-chat={r.soNoChat} data-esperam={r.esperamNoChat} onClick={() => void irParaPagina('chat')} title="Abrir a página Chat">
      <MessageSquare size={14} aria-hidden />
      <b>{r.soNoChat === 1 ? '1 conversa só no Chat' : `${r.soNoChat} conversas só no Chat`}</b>
      {r.esperamNoChat > 0 && (
        <span className="pilula-chat-espera" data-teste="pilula-do-chat-espera">
          <i aria-hidden /> {r.esperamNoChat === 1 ? '1 espera você' : `${r.esperamNoChat} esperam você`}
        </span>
      )}
      <span className="pilula-chat-abrir">Abrir ›</span>
    </button>
  )
}
