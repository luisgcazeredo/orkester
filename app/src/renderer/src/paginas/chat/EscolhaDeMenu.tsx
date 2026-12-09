import { useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { usarMenuComTeclado } from '../../chat/menuTeclado'

// Escolha de uma opção em menu do app (o mesmo desenho do menu de modo da barra do chat: tema, teclado, Esc fecha).
// Troca o <select> nativo da Nova conversa, cuja lista aberta é a do Windows.

export interface OpcaoDeMenu {
  valor: string
  rotulo: string
  descricao?: string
  perigo?: boolean
}

export function EscolhaDeMenu({ rotulo, valor, opcoes, aoEscolher, dataTeste, sobe }: { rotulo: string; valor: string; opcoes: readonly OpcaoDeMenu[]; aoEscolher: (valor: string) => void; dataTeste: string; /** abre para cima (campo no pé do diálogo) */ sobe?: boolean }) {
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  const menu = usarMenuComTeclado(aberto, () => setAberto(false), botao)
  const atual = opcoes.find((o) => o.valor === valor)
  return (
    <span className="nova-menu-caixa">
      <button ref={botao} type="button" className="nova-menu-botao" data-teste={dataTeste} data-valor={valor} aria-haspopup="menu" aria-expanded={aberto} aria-label={`${rotulo}: ${atual?.rotulo ?? valor}`} onClick={() => setAberto((a) => !a)}>
        <span className="nova-menu-texto">{atual?.rotulo ?? valor}</span>
        <ChevronDown size={12} aria-hidden />
      </button>
      {aberto && (
        <>
          <div className="chat-menu-fundo" onClick={() => setAberto(false)} />
          <div ref={menu.ref} onKeyDown={menu.aoTeclar} className={`chat-menu-modo nova-menu${sobe ? '' : ' desce'}`} data-teste={`${dataTeste}-menu`} role="menu" aria-label={rotulo}>
            {opcoes.map((o) => (
              <div key={o.valor}>
                {o.perigo && <div className="chat-menu-sep" />}
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={o.valor === valor}
                  className={`chat-menu-item${o.perigo ? ' perigo' : ''}${o.valor === valor ? ' marcado' : ''}`}
                  data-valor={o.valor}
                  onClick={() => {
                    setAberto(false)
                    aoEscolher(o.valor)
                    botao.current?.focus()
                  }}
                >
                  <span className="chat-menu-rotulo">
                    {o.valor === valor && <Check size={11} aria-hidden />} {o.perigo ? '⚠ ' : ''}
                    {o.rotulo}
                  </span>
                  {o.descricao && <span className="chat-menu-descricao">{o.descricao}</span>}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </span>
  )
}
