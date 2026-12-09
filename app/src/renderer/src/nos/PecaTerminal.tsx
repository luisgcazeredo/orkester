import { Fragment, memo, useEffect, useRef, useState } from 'react'
import { FileCode, Folder, Mail, PanelBottom, Paperclip, Send, TriangleAlert } from 'lucide-react'
import { chaveDoAviso, digitarPedidoAgora, dispensarAvisoDoPrimeiroPedido, usarLoja } from '../estado/loja'
import { podeDigitarAgora } from '../../../shared/pedidoPendente'
import { carregarCaixas, MOTIVO_CURTO, usarCaixa } from '../estado/caixas'
import type { NoTerminal } from '../../../shared/modelo'
import { MolduraNo, type Marca } from '../quadro/MolduraNo'
import { CorpoXterm } from '../terminal/CorpoXterm'
import { abrirMenu } from '../ui/MenuContexto'
import { anexarArquivosAoPrompt, anexarPastaAoPrompt } from '../ui/anexar'
import { itensDoCodigoDoTerminal } from '../ui/menus'
import { partesDoRotulo } from '../../../shared/modelos'
import { COR_AGENTE, ICONE_AGENTE } from './icones'
import { abrirKanban } from '../paginas/abrir'
import { ligarTarefasNoQuadro, usarTarefasDoCartao } from '../paginas/kanban/tarefasNoQuadro'
import { Conversa, IconeDoEstado, SeletorDeMotor, SeloDoModeloNoChat, usarConversa } from '../chat/Conversa'

const TEXTO_DO_AVISO = {
  ficou: 'O primeiro pedido foi escrito no campo do agente e NÃO foi enviado.',
  incerto: 'Não deu para confirmar o primeiro pedido: pode ter saído. Veja a tela antes de repetir.',
  'nao-pronto': 'O agente não ficou pronto (talvez esteja perguntando algo): o primeiro pedido NÃO foi digitado. Resolva a pergunta e clique em "digitar agora".',
  'sem-sessao': 'O primeiro pedido NÃO foi digitado: não há processo para este cartão.',
  erro: 'Falha na comunicação ao enviar o primeiro pedido: não dá para saber se saiu. Veja a tela antes de repetir.'
} as const

/** Fora da tela por este tempo, o cartão para de desenhar (o processo segue rodando). */
const DESCARREGAR_DEPOIS = window.ork.autoteste ? 1500 : 20_000

function pastaCurta(pasta: string): string {
  const partes = pasta.split(/[\\/]/).filter(Boolean)
  return partes.length > 2 ? `…\\${partes.slice(-2).join('\\')}` : pasta
}

/** Visível no quadro (com uma margem); ficou fora por um tempo, deixa de estar "montado". */
function usarMontado(alvo: React.RefObject<HTMLDivElement | null>): boolean {
  const [montado, setMontado] = useState(true)
  useEffect(() => {
    const el = alvo.current
    const quadro = el?.closest('.quadro')
    if (!el || !quadro) return
    let tempo: ReturnType<typeof setTimeout> | null = null
    const observador = new IntersectionObserver(
      ([entrada]) => {
        if (tempo) clearTimeout(tempo)
        tempo = null
        if (entrada.isIntersecting) setMontado(true)
        else tempo = setTimeout(() => setMontado(false), DESCARREGAR_DEPOIS)
      },
      { root: quadro, rootMargin: '300px' }
    )
    observador.observe(el)
    return () => {
      observador.disconnect()
      if (tempo) clearTimeout(tempo)
    }
  }, [alvo])
  return montado
}

/** Cabeçalho de um cartão em chat: o estado do agente e o Chat│Terminal. Liga a conversa mesmo com o corpo fora da tela. */
function SelosDoChat({ no }: { no: NoTerminal }) {
  const vista = usarConversa(no.id)
  return (
    <>
      <IconeDoEstado vista={vista} palavra />
      <SeletorDeMotor no={no} vista={vista} />
    </>
  )
}

interface Props {
  no: NoTerminal
  selecionado: Marca
  pastaDoEspaco: string
  indice: number
}

/** O cartão do terminal no quadro: cabeçalho, o terminal de verdade e o rodapé com a pasta. */
export const PecaTerminal = memo(function PecaTerminal({ no, selecionado, pastaDoEspaco, indice }: Props) {
  const Icone = ICONE_AGENTE[no.agente]
  const pasta = no.pasta || pastaDoEspaco
  const corpo = useRef<HTMLDivElement>(null)
  const montado = usarMontado(corpo)
  const ativo = selecionado === 'sozinho'
  const emChat = no.agente === 'claude' && no.motor === 'chat'
  const espacoId = usarLoja((e) => e.espaco?.id)
  const aviso = usarLoja((e) => e.avisosDoPrimeiroPedido[chaveDoAviso(e.espaco?.id, no.id)])
  const caixa = usarCaixa(no.id)
  useEffect(() => carregarCaixas(espacoId), [espacoId])
  const tarefas = usarTarefasDoCartao(no.id)
  useEffect(() => ligarTarefasNoQuadro(espacoId), [espacoId])
  return (
    <MolduraNo no={no} selecionado={selecionado}>
      <header className="terminal-cabecalho" data-arrasta>
        <Icone size={13} style={{ color: COR_AGENTE[no.agente] }} strokeWidth={2.2} />
        <span className="terminal-nome">{no.nome}</span>
        <span className="terminal-indice">{indice}</span>
        {partesDoRotulo(no).length > 0 && (
          <span className="terminal-selo" data-teste="rotulo-modelo" title="Modelo e esforço que este agente roda (padrão = o do motor)">
            {emChat ? (
              <SeloDoModeloNoChat no={no} />
            ) : (
              partesDoRotulo(no).map((p, i) => (
                <Fragment key={i}>
                  {i > 0 && ' · '}
                  {p.padrao ? <span className="terminal-selo-padrao">{p.texto}</span> : p.texto}
                </Fragment>
              ))
            )}
          </span>
        )}
        {no.criadoPor && <span className="terminal-selo" title="Aberto por um agente pelo ork">agente</span>}
        {tarefas && tarefas.length > 0 && (
          <button
            className="terminal-selo terminal-selo-tarefa"
            data-teste="tarefa-do-cartao"
            title={`Trabalhando em ${tarefas.map((t) => `#${t.numero} ${t.titulo}`).join(' · ')}. Clique para abrir no Kanban.`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => abrirKanban({ numero: tarefas[0].numero })}
          >
            #{tarefas[0].numero}
            {tarefas.length > 1 ? ` +${tarefas.length - 1}` : ''}
          </button>
        )}
        {aviso && (
          <button
            className="terminal-selo terminal-selo-aviso"
            data-teste="aviso-primeiro-pedido"
            title={`${TEXTO_DO_AVISO[aviso]} Clique para dispensar.`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => espacoId && dispensarAvisoDoPrimeiroPedido(espacoId, no.id)}
          >
            <TriangleAlert size={10} /> pedido?
          </button>
        )}
        {podeDigitarAgora(aviso) && (
          <button
            className="terminal-selo terminal-selo-aviso"
            data-teste="digitar-pedido-agora"
            title="O agente já está livre? Digita o pedido da função agora (espera ele ficar pronto, até 90 s)."
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => espacoId && digitarPedidoAgora(espacoId, no.id)}
          >
            <Send size={10} /> digitar agora
          </button>
        )}
        {caixa?.misturado && (
          <button
            className="terminal-selo terminal-selo-aviso"
            data-teste="caixa-misturada"
            title={`Um recado do app se misturou com o que você digitou: revise e aperte Enter, ou apague. O aviso some sozinho quando o campo ficar limpo; clique para dispensar.`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => window.ork.terminal.liberarCaixa(no.id)}
          >
            <TriangleAlert size={10} /> misturou
          </button>
        )}
        {no.agente !== 'shell' && (no.agente === 'claude' && no.motor === 'chat' ? <SelosDoChat no={no} /> : <SeletorDeMotor no={no} vista={null} />)}
        {caixa && caixa.fila > 0 && (
          <button
            className={`terminal-selo terminal-selo-caixa ${caixa.motivo === 'rascunho' ? 'terminal-selo-aviso' : ''}`}
            data-teste="caixa-do-cartao"
            title={
              `${caixa.fila === 1 ? '1 recado esperando' : `${caixa.fila} recados esperando`} para entrar neste terminal ` +
              `(de ${[...new Set(caixa.de)].join(', ')}).` +
              (caixa.motivo ? ` Agora: ${MOTIVO_CURTO[caixa.motivo]}.` : '') +
              ' O Orkester digita um de cada vez, quando o agente está livre e você não está escrevendo aqui.' +
              (caixa.motivo === 'rascunho' ? ' Se você já limpou o campo, clique para liberar.' : '') +
              (caixa.motivo === 'recado-antigo' ? ' Se o campo ainda está misturado com o recado largado, o clique não solta a fila: o próximo só entra quando o campo ficar limpo.' : '')
            }
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => window.ork.terminal.liberarCaixa(no.id)}
          >
            <Mail size={10} /> {caixa.fila}
          </button>
        )}
      </header>
      <div className={`terminal-corpo${emChat ? ' em-chat' : ''} ${ativo && !emChat ? 'rolavel' : ''}`} ref={corpo} data-sem-arrasto={ativo ? '' : undefined}>
        {montado ? emChat ? <Conversa no={no} variante="cartao" ativo={ativo} /> : <CorpoXterm id={no.id} ativo={ativo} /> : <div className="terminal-descarregado">fora da tela · o processo continua</div>}
        {/* sem estar selecionado, o terminal não pega o mouse: arrasta o cartão de qualquer ponto e a roda move o quadro */}
        {!ativo && <div className="terminal-escudo" data-escudo />}
      </div>
      <footer className="terminal-rodape" data-arrasta>
        <Folder size={11} />
        <span title={pasta}>{pastaCurta(pasta)}</span>
        {/* em chat o clipe mora na barra de escrita: aqui ele repetiria */}
        {!emChat && (
          <button
            className="botao-mini"
            title="Anexar arquivo ou pasta ao prompt (escreve o caminho na linha do agente)"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              const caixa = e.currentTarget.getBoundingClientRect()
              abrirMenu(caixa.left, caixa.top, [
                { rotulo: 'Arquivo…', acao: () => void anexarArquivosAoPrompt(no.id) },
                { rotulo: 'Pasta…', acao: () => void anexarPastaAoPrompt(no.id) }
              ])
            }}
          >
            <Paperclip size={12} />
          </button>
        )}
        <button
          className="botao-mini"
          title="Os visores deste agente: abrir, recolher todos, fechar todos"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            const caixa = e.currentTarget.getBoundingClientRect()
            abrirMenu(caixa.left, caixa.top, itensDoCodigoDoTerminal(no))
          }}
        >
          <FileCode size={12} />
        </button>
        <PanelBottom size={12} className="terminal-alternar" />
      </footer>
      <span className="porta porta-esquerda" data-porta={no.id} title="Arraste até outro terminal para ligar" />
      <span className="porta porta-direita" data-porta={no.id} title="Arraste até outro terminal para ligar" />
    </MolduraNo>
  )
})
