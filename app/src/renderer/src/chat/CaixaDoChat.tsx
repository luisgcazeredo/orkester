import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ListChecks, Paperclip, Send, ShieldAlert, ShieldCheck, Square, X } from 'lucide-react'
import { MODO_INICIAL_DO_CHAT, type ModoDePermissao } from '../../../shared/chat'
import { rotuloDoModelo } from '../../../shared/modelos'
import { ensinaAVersao } from './modeloDoMenu'
import { lembrarModeloVisto, usarModelosVistos } from './preferencias'
import type { NoTerminal } from '../../../shared/modelo'
import { textoDosAnexos } from '../../../shared/arquivos'
import { pastaDoPlano, lerEstado, usarLoja } from '../estado/loja'
import { abrirMenu } from '../ui/MenuContexto'
import { confirmar } from '../ui/Perguntas'

import { enviarMensagem, interromper, mudarModoDoChat, rascunhos, tirarDaFila, type VistaDaConversa } from './usarChat'
import { infoDoModo, modosDoChat } from './linhaDoTempo'
import { usarMenuComTeclado } from './menuTeclado'
import { MenuDoModelo, MOTIVO_ESPERA, MOTIVO_SEM_ESTADO } from './MenuDoModelo'
import { pedidoQueEspera, usarPedidosDeAprovacao } from './usarAprovacao'
import { PedidosDeAprovacao } from './PedidoPreso'
import { AVISO_DA_DEVOLUCAO, VALIDADE_DO_AVISO_MS, devolucao } from './devolucaoAoCampo'

/** A confirmação de ligar "Sem perguntas": a barra e a Nova conversa passam pela mesma. */
export async function confirmarSemPerguntas(): Promise<boolean> {
  const r = await confirmar({
    titulo: 'Ligar “Sem perguntas”?',
    mensagem: 'Sem perguntas: o agente faz tudo o que quiser nesta pasta, sem pedir aprovação. Use só em tarefa que você aceitaria desfazer.',
    botoes: [
      { rotulo: 'Cancelar', valor: 'cancelar' },
      { rotulo: 'Ligar Sem perguntas', valor: 'ligar', perigo: true }
    ]
  })
  return r.botao === 'ligar'
}

interface Props {
  no: NoTerminal
  vista: VistaDaConversa
  pagina: boolean
  /** O cartão acabou de ser selecionado: o cursor vai para a barra (um clique só). */
  ativo: boolean
  aoEnviar: () => void
  /** 1.9.14: agente de um time aberto na página: escreve direto a ele (o Maestro `raiz` vê) e a barra avisa. */
  paraTime?: { raiz: string; aviso: string }
}

/** A barra de escrita: texto, anexar, modo de permissão, modelo · esforço e enviar/Parar. */
export function CaixaDoChat({ no, vista, pagina, ativo, aoEnviar, paraTime }: Props) {
  const [texto, setTexto] = useState(() => rascunhos.get(no.id) ?? '')
  const campo = useRef<HTMLTextAreaElement>(null)
  const [menuDoModo, setMenuDoModo] = useState(false)
  const pilulaDoModo = useRef<HTMLButtonElement>(null)
  const menuModo = usarMenuComTeclado(menuDoModo, () => setMenuDoModo(false), pilulaDoModo)
  const situacao = vista.estado?.situacao ?? 'encerrado'
  const ocupado = situacao === 'trabalhando' || situacao === 'pergunta'
  const modo: ModoDePermissao = vista.estado?.modo ?? no.modoChat ?? MODO_INICIAL_DO_CHAT
  const info = infoDoModo(modo, no.agente)
  const maxLinhas = pagina ? 10 : 6
  const espacoId = usarLoja((e) => e.espaco?.id)
  // M1 (r2): a 1ª mensagem da Nova conversa que voltou (o chat não abriu depois do Confiar): o texto entra no campo e um aviso diz
  // por quê; só o enviar (ou 15 s) o tira, digitar não
  // D12 (revisão): `devolucao` é a fonte única: guardo só a hora da devolução; esquecer/vencer avisam todas as caixas
  const [devolvidaEm, setDevolvidaEm] = useState<number | null>(null)
  const devolvida = devolvidaEm !== null
  useEffect(() => {
    setDevolvidaEm(devolucao.quando(no.id))
    const desouvir = devolucao.ouvir(no.id, (t) => {
      setTexto(t)
      setDevolvidaEm(devolucao.quando(no.id))
      campo.current?.focus()
    })
    const desassinar = devolucao.assinar(no.id, () => setDevolvidaEm(devolucao.quando(no.id)))
    return () => {
      desouvir()
      desassinar()
    }
  }, [no.id])
  useEffect(() => {
    if (devolvidaEm === null) return
    const t = setTimeout(() => setDevolvidaEm(devolucao.quando(no.id)), Math.max(0, devolvidaEm + VALIDADE_DO_AVISO_MS - Date.now()) + 1)
    return () => clearTimeout(t)
  }, [devolvidaEm, no.id])

  useEffect(() => {
    rascunhos.set(no.id, texto)
  }, [no.id, texto])

  // cresce de 1 até o máximo de linhas; depois disso, rola
  useLayoutEffect(() => {
    const c = campo.current
    if (!c) return
    c.style.height = 'auto'
    const linha = parseFloat(getComputedStyle(c).lineHeight) || 18
    c.style.height = `${Math.min(c.scrollHeight, linha * maxLinhas + 4)}px`
  }, [texto, maxLinhas])

  useEffect(() => {
    if (ativo) campo.current?.focus()
  }, [ativo])

  const enviar = async (): Promise<void> => {
    const t = texto.trim()
    if (!t) return
    setTexto('')
    devolucao.esquecer(no.id) // D12 (S1): enviou: o aviso acabou para as outras caixas dessa conversa também
    rascunhos.delete(no.id)
    aoEnviar()
    const r = paraTime ? await window.ork.time.escrever(paraTime.raiz, no.id, t).then((ok) => (ok ? ('enviada' as const) : ('falhou' as const)), () => 'falhou' as const) : await enviarMensagem(no.id, t)
    if (r === 'falhou') setTexto(t) // não saiu: devolve o texto à barra
  }

  const escolherModo = async (m: ModoDePermissao): Promise<void> => {
    setMenuDoModo(false)
    if (m === modo) return
    if (m === 'bypassPermissions' && !(await confirmarSemPerguntas())) return
    await mudarModoDoChat(no.id, m)
  }

  const anexar = (e: React.MouseEvent<HTMLButtonElement>): void => {
    const caixa = e.currentTarget.getBoundingClientRect()
    const colocar = (caminhos: string[]): void => {
      const espaco = lerEstado().espaco
      const pasta = no.pasta || (espaco ? pastaDoPlano(espaco) : '')
      const t = textoDosAnexos(caminhos, pasta, 'claude')
      if (t) setTexto((x) => `${x}${x && !x.endsWith(' ') ? ' ' : ''}${t}`)
      campo.current?.focus()
    }
    abrirMenu(caixa.left, caixa.top, [
      { rotulo: 'Arquivo…', acao: () => void window.ork.dados.escolherArquivos().then((a) => colocar(a.map((x) => x.caminho))) },
      { rotulo: 'Pasta…', acao: () => void window.ork.dados.escolherPasta().then((p) => p && colocar([p])) }
    ])
  }

  // E3 (1.9.15): o rótulo único ("Haiku 5.5 · baixo"), o mesmo do cabeçalho; a versão vem do que o processo disse no init
  const vistos = usarModelosVistos()
  // L4 (revisão do lote): só o cartão no apelido ("haiku", ou no padrão) ensina a versão mais nova; um fixado num id antigo não
  const noApelido = ensinaAVersao(no)
  useEffect(() => {
    if (noApelido) lembrarModeloVisto(vista.estado?.modelo)
  }, [vista.estado?.modelo, noApelido])
  const rotuloModelo = rotuloDoModelo(no, vista.estado?.modelo, vistos)?.texto ?? ''
  // U2: com um pedido dele preso no portão, ele está ocupado (a rodada espera a sua resposta)
  const esperaAprovar = !!pedidoQueEspera(usarPedidosDeAprovacao(espacoId), no.id)
  // M1: nada de "@ arquivo · / comandos" enquanto a lista não existir
  const espera = (ocupado ? `Escreva para o ${no.nome}… (entra na fila até ele terminar)` : vista.estado?.dormente ? `Dormindo: escreva para acordar o ${no.nome}…` : `Escreva para o ${no.nome}…`) + (paraTime?.aviso ? ` ${paraTime.aviso}` : '')

  return (
    <>
    {/* 1.9.15: o pedido de aprovação preso desta conversa (a chave "Pede aprovação" dela), logo acima da barra */}
    <PedidosDeAprovacao raiz={no.id} espacoId={espacoId} foraDoChat={pagina} />
    <div className="chat-caixa" data-teste="chat-caixa" data-situacao={situacao}>
      {vista.fila.map((f, i) => (
        <div key={i} className="chat-fila" data-teste="chat-fila">
          <span className="chat-fila-texto">✉ Na fila · “{f.length > 80 ? `${f.slice(0, 79)}…` : f}”</span>
          <button className="botao-mini" title="Tirar da fila" onClick={() => tirarDaFila(no.id, i)}>
            <X size={11} />
          </button>
        </div>
      ))}
      {paraTime && (
        <div className="chat-para-time" data-teste="chat-para-time">
          Para <b>{no.nome}</b>
          {paraTime.aviso ? <span> · {paraTime.aviso.replace(/^\(|\)$/g, '')}</span> : null}
        </div>
      )}
      {devolvida && (
        <p className="chat-devolvida" data-teste="chat-devolvida" role="status">
          {AVISO_DA_DEVOLUCAO}
        </p>
      )}
      <div className="chat-campo">
        <textarea
          ref={campo}
          rows={1}
          data-teste="chat-campo"
          data-sem-arrasto
          value={texto}
          placeholder={espera}
          aria-label={`Mensagem para o ${no.agente === 'codex' ? 'Codex' : 'Claude'}`}
          onChange={(e) => setTexto(e.target.value)}
          // D12 (S2): um rascunho por conversa; a caixa que ganha foco relê o rascunho (a outra caixa pode ter escrito) em vez de apagá-lo com o texto velho
          onFocus={() => {
            const r = rascunhos.get(no.id) ?? ''
            if (r !== texto) setTexto(r)
          }}
          onKeyDown={(e) => {
            // Enter envia, Shift+Enter quebra a linha; Esc com ele trabalhando para a rodada
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void enviar()
            } else if (e.key === 'Escape' && ocupado) {
              e.preventDefault()
              void interromper(no.id)
            }
          }}
        />
        <div className="chat-campo-rodape">
          {/* em chat o clipe mora aqui, não no rodapé do cartão (não repete) */}
          <button className="botao-mini" data-teste="chat-anexar" title="Anexar arquivo ou pasta (escreve o caminho na mensagem)" onClick={anexar}>
            <Paperclip size={13} />
          </button>
          <div className="chat-modo-caixa">
            <button ref={pilulaDoModo} className={`chat-pilula${info.perigo ? ' perigo' : ''}`} data-teste="chat-modo" data-modo={modo} onClick={() => setMenuDoModo((m) => !m)} aria-expanded={menuDoModo} title="Modo de permissão: vale na hora, sem reabrir">
              {info.perigo ? <ShieldAlert size={11} /> : <ShieldCheck size={11} />} {info.rotulo} <ChevronDown size={10} />
            </button>
            {menuDoModo && (
              <>
                <div className="chat-menu-fundo" onClick={() => setMenuDoModo(false)} />
                <div ref={menuModo.ref} onKeyDown={menuModo.aoTeclar} className="chat-menu-modo" data-teste="chat-menu-modo" role="menu">
                  <div className="chat-menu-titulo">Modo de permissão</div>
                  {modosDoChat(no.agente).map((m) => (
                    <div key={m.modo}>
                      {m.perigo && <div className="chat-menu-sep" />}
                      <button role="menuitemradio" aria-checked={m.modo === modo} className={`chat-menu-item${m.perigo ? ' perigo' : ''}${m.modo === modo ? ' marcado' : ''}`} data-modo={m.modo} onClick={() => void escolherModo(m.modo)}>
                        <span className="chat-menu-rotulo">
                          {m.modo === modo ? '✓ ' : ''}
                          {m.perigo ? '⚠ ' : ''}
                          {m.rotulo}
                        </span>
                        <span className="chat-menu-descricao">{m.descricao}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
          {/* L1: sem o estado da conversa ainda, não se sabe se ele está livre: o menu fica apagado até chegar */}
          {rotuloModelo && <MenuDoModelo no={no} rotulo={rotuloModelo} ocupado={ocupado || esperaAprovar || !vista.estado} motivo={esperaAprovar ? MOTIVO_ESPERA : vista.estado ? undefined : MOTIVO_SEM_ESTADO} real={vista.estado?.modelo} />}
          <span className="chat-espaco" />
          {ocupado ? (
            <button className="chat-enviar parar" data-teste="chat-parar" title="Parar a resposta (Esc)" onClick={() => void interromper(no.id)}>
              <Square size={10} fill="currentColor" /> Parar
            </button>
          ) : null}
          <button className={`chat-enviar${ocupado ? ' fila' : ''}`} data-teste="chat-enviar" disabled={!texto.trim() || situacao === 'encerrado'} title={ocupado ? 'Pôr na fila: vai quando ele terminar (Enter)' : 'Enviar (Enter)'} onClick={() => void enviar()}>
            <Send size={12} />
          </button>
        </div>
      </div>
    </div>
    </>
  )
}

/** A lista de tarefas do agente (TodoWrite): uma faixa fina acima da barra, nunca repetida na conversa. */
export function FaixaDeTarefas({ tarefas }: { tarefas: Array<{ texto: string; estado: 'pendente' | 'andando' | 'feita' }> }) {
  const [aberta, setAberta] = useState(false)
  const feitas = tarefas.filter((t) => t.estado === 'feita').length
  if (!tarefas.length || feitas === tarefas.length) return null
  const andando = tarefas.find((t) => t.estado === 'andando')
  return (
    <div className="chat-tarefas" data-teste="chat-tarefas">
      <button className="chat-tarefas-linha" onClick={() => setAberta((a) => !a)} aria-expanded={aberta}>
        <ListChecks size={12} /> {feitas} de {tarefas.length}
        {andando ? ` · ${andando.texto}` : ''}
        <ChevronDown size={11} className={aberta ? 'virado' : ''} />
      </button>
      {aberta && (
        <ul className="chat-tarefas-lista">
          {tarefas.slice(0, 10).map((t, i) => (
            <li key={i} className={t.estado}>
              {t.estado === 'feita' ? '☑' : t.estado === 'andando' ? '◐' : '☐'} {t.texto}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
