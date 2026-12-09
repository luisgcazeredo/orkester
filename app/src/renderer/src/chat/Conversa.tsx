import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Moon, ArrowDown, ChevronRight, CircleAlert, CirclePause, Loader, MessageSquare, TriangleAlert } from 'lucide-react'
import type { Funcao, NoTerminal } from '../../../shared/modelo'
import { MODO_INICIAL_DO_CHAT, type MotorDoCartao } from '../../../shared/chat'
import { partesDoRotulo } from '../../../shared/modelos'
import { usarLoja, planoDe, enquadrarNo, pastaDoPlano } from '../estado/loja'
import { mudarTerminal } from '../estado/terminais'
import { ICONE_AGENTE, COR_AGENTE } from '../nos/icones'
import { usarTarefasDoCartao } from '../paginas/kanban/tarefasNoQuadro'
import '../estilos/chat.css'
import { AoVivo } from './AoVivo'
import { CaixaDoChat, FaixaDeTarefas } from './CaixaDoChat'
import { PedidoPreso } from './CartaoDeDiff'
import { ArquivosMudados, CabecalhoDoTrabalho, GrupoDeAcoes, usarAgora } from './CartaoDeFerramenta'
import { LinhaDeRejeicao, MensagemDoUsuario, TextoMd } from './Mensagem'
import { agrupar, arquivosMudados, atividadeAgora, linhaDaRejeicao, modeloLegivel, notaDeRejeicao, recolherRodada, rodadasDe, tituloDoPedido, ultimaFala, usarPlaca, type Entrada, type Rodada } from './linhaDoTempo'
import { usarMenuComTeclado } from './menuTeclado'
import { tituloDe } from '../paginas/chat/titulo'
import type { ConfiancaDaPasta } from '../../../shared/permissaoDoChat'
import { confiarNaPastaDoCartao, desarmarTroca, estouVendo, ligarConversa, pastaConfiavelDoCartao, religarConversa, responderPermissao, trocarMotorDoCartao, usarVista, type VistaDaConversa } from './usarChat'

// ---------- ligação ----------

/** Liga o cartão à conversa enquanto o componente existe (a mesma conversa pode ter duas telas: cartão e página). */
export function usarConversa(id: string): VistaDaConversa {
  useEffect(() => ligarConversa(id), [id])
  return usarVista(id)
}

// ---------- o estado do agente, em ícone ----------

const NOME_DO_ESTADO = { livre: 'Livre', trabalhando: 'Trabalhando', pergunta: 'Espera você', encerrado: 'Fechado' } as const
const PALAVRA_DO_ESTADO = { livre: 'livre', trabalhando: 'trabalhando', pergunta: 'espera você', encerrado: 'fechado' } as const

/** L4: livre é a bolinha `--vivo` (o ✓ lia como "concluído"); espera você é "pausa" (o ⚠ é do perigo, G5). */
export function IconeDoEstado({ vista, tamanho = 12, palavra }: { vista: VistaDaConversa; tamanho?: number; /** M5: escreve o estado em palavra quando não está livre (a 80% o ícone de 12 px some). */ palavra?: boolean }) {
  const s = vista.estado?.situacao ?? 'encerrado'
  const dormindo = !!vista.estado?.dormente
  const rotulo = dormindo ? 'Dormindo: escreva para acordar' : NOME_DO_ESTADO[s]
  const bolinha = Math.max(6, Math.round(tamanho * 0.6))
  return (
    <span className={`chat-estado ${dormindo ? 'dormindo' : s}${palavra && s !== 'livre' ? ' com-palavra' : ''}`} data-teste="chat-estado" data-situacao={s} title={rotulo} role="img" aria-label={rotulo}>
      {s === 'trabalhando' ? <Loader size={tamanho} className="chat-giro" /> : s === 'pergunta' ? <CirclePause size={tamanho} /> : dormindo ? <Moon size={tamanho} /> : s === 'livre' ? <span className="chat-bolinha" style={{ width: bolinha, height: bolinha }} /> : <CircleAlert size={tamanho} />}
      {palavra && s !== 'livre' && <span className="chat-estado-palavra">{PALAVRA_DO_ESTADO[s]}</span>}
      {vista.naoLida && <span className="chat-nao-lida" data-teste="chat-nao-lida" title="Resposta que você ainda não viu" />}
    </span>
  )
}

/** M5: o selo do cartão em chat mostra o modelo de verdade (o que o processo disse ao abrir), não "padrão". */
export function SeloDoModeloNoChat({ no }: { no: NoTerminal }) {
  const vista = usarConversa(no.id)
  const real = modeloLegivel(vista.estado?.modelo)
  return (
    <>
      {partesDoRotulo(no).map((p, i) => (
        <Fragment key={i}>
          {i > 0 && ' · '}
          {p.padrao && i === 0 && real ? real : p.padrao ? <span className="terminal-selo-padrao">{p.texto}</span> : p.texto}
        </Fragment>
      ))}
    </>
  )
}

// ---------- Chat│Terminal ----------

/** O seletor de 2 partes do cabeçalho. Só Claude; Codex fica apagado. Ocupado: "quando terminar" ou "interromper". */
export function SeletorDeMotor({ no, vista }: { no: NoTerminal; vista: VistaDaConversa | null }) {
  const motor: MotorDoCartao = no.motor ?? 'terminal'
  const [menu, setMenu] = useState<{ alvo: MotorDoCartao; motivo?: string } | null>(null)
  const [aviso, setAviso] = useState('')
  // pasta sem confiança num cartão que já está em terminal: o bloqueio aparece aqui, com as duas saídas
  const [semConfianca, setSemConfianca] = useState<ConfiancaDaPasta | null | 'lendo'>(null)
  const [erroConfiar, setErroConfiar] = useState('')
  const armada = vista?.estado?.trocaArmada
  const botaoAtivo = useRef<HTMLButtonElement>(null)
  const menuMotor = usarMenuComTeclado(!!menu, () => setMenu(null), botaoAtivo)
  const claude = no.agente === 'claude'

  // o aviso de rascunho some sozinho (o campo do terminal não avisa quando é apagado)
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(''), 7000)
    return () => clearTimeout(t)
  }, [aviso])

  const confiarETrocar = async (): Promise<void> => {
    setErroConfiar('')
    const r = await confiarNaPastaDoCartao(no.id).catch((e: unknown) => ({ ok: false as const, erro: e instanceof Error ? e.message : 'não deu para confiar' }))
    if (!r.ok) return setErroConfiar(r.erro)
    setSemConfianca(null)
    // o terminal pode estar parado na tela de confiança do Claude: `interromper` fecha essa tela e o chat abre já confiado
    void trocar('chat', 'interromper')
  }

  const trocar = async (alvo: MotorDoCartao, quando: 'agora' | 'terminar' | 'interromper'): Promise<void> => {
    setMenu(null)
    setAviso('')
    setSemConfianca(null)
    const r = await trocarMotorDoCartao(no.id, alvo, quando)
    if (!r.ok && r.bloqueio === 'sem-confianca') {
      setSemConfianca('lendo')
      setErroConfiar('')
      void pastaConfiavelDoCartao(no.id).then(setSemConfianca, () => setSemConfianca(null))
      return
    }
    // só o "ocupado" abre o menu; rascunho e outras recusas são um aviso curto (o texto do motivo não decide mais)
    if (!r.ok) return void (r.recusa === 'ocupado' ? setMenu({ alvo, motivo: r.motivo }) : setAviso(r.motivo))
    // o principal avisa a mudança (`aoMudarCartao`); aqui só garante, para o clique não depender do aviso chegar
    if (r.quando === 'feita') mudarTerminal(no.id, (n) => (n.motor === alvo ? n : { ...n, motor: alvo }))
  }
  const clicar = (alvo: MotorDoCartao): void => {
    if (!claude || alvo === motor) return
    const s = vista?.estado?.situacao
    // no chat sabemos se está ocupado; no terminal o principal diz (recusa e a gente mostra o menu)
    if (motor === 'chat' && (s === 'trabalhando' || s === 'pergunta')) return setMenu({ alvo })
    void trocar(alvo, 'agora')
  }
  return (
    <span className="chat-motor-caixa" onPointerDown={(e) => e.stopPropagation()}>
      <span className={`chat-motor${claude ? '' : ' apagado'}`} data-teste="chat-motor" data-motor={motor} role="group" aria-label="Como este agente abre" title={claude ? 'Chat ou terminal: a mesma conversa' : 'Chat: só Claude por enquanto'}>
        <button ref={motor === 'chat' ? botaoAtivo : undefined} className={motor === 'chat' ? 'ativo' : ''} disabled={!claude} aria-pressed={motor === 'chat'} data-teste="chat-motor-chat" onClick={() => clicar('chat')}>Chat</button>
        <button ref={motor === 'terminal' ? botaoAtivo : undefined} className={motor === 'terminal' ? 'ativo' : ''} disabled={!claude} aria-pressed={motor === 'terminal'} data-teste="chat-motor-terminal" onClick={() => clicar('terminal')}>Terminal</button>
      </span>
      {armada && (
        <button className="chat-armada" data-teste="chat-armada" title="Vai trocar quando ele terminar. Clique para desarmar." onClick={() => desarmarTroca(no.id)}>
          → {armada === 'chat' ? 'Chat' : 'Terminal'} ao terminar ×
        </button>
      )}
      {menu && (
        <>
          <div className="chat-menu-fundo" onClick={() => setMenu(null)} />
          <div ref={menuMotor.ref} onKeyDown={menuMotor.aoTeclar} className="chat-menu-motor" data-teste="chat-menu-motor" role="menu">
            <button role="menuitem" className="marcado" data-teste="chat-trocar-terminar" onClick={() => void trocar(menu.alvo, 'terminar')}>● Trocar quando terminar</button>
            <button role="menuitem" data-teste="chat-trocar-interromper" onClick={() => void trocar(menu.alvo, 'interromper')}>Interromper e trocar agora</button>
            <p>O que ele já gravou fica; o texto que ele já tinha escrito fica na conversa, como “Parou aqui”.{(vista?.estado?.pendentes.length ?? 0) > 0 ? ' O pedido aberto vai ser negado.' : ''}</p>
            {menu.motivo && <p className="chat-dica">{menu.motivo}</p>}
          </div>
        </>
      )}
      {aviso && (
        <div className="chat-menu-motor chat-aviso-troca" data-teste="chat-aviso-troca" role="status" onClick={() => setAviso('')}>
          <p className="chat-dica">{aviso}</p>
        </div>
      )}
      {semConfianca && (
        <div className="chat-menu-motor chat-sem-confianca" data-teste="chat-troca-sem-confianca" role="alertdialog">
          <p className="chat-bloqueio-titulo">O Claude ainda não confia nesta pasta.</p>
          <p>O chat só abre em pasta confiada (ele roda o CLAUDE.md e os hooks do projeto sem perguntar).</p>
          <button data-teste="chat-confiar" disabled={semConfianca === 'lendo'} onClick={() => void confiarETrocar()}>
            {semConfianca !== 'lendo' && semConfianca.raiz && semConfianca.raiz !== semConfianca.pasta
              ? `Confiar no repositório (${curtoDe(semConfianca.raiz)})`
              : `Confiar nesta pasta${semConfianca !== 'lendo' && semConfianca.pasta ? ` (${curtoDe(semConfianca.pasta)})` : ''}`}
          </button>
          <button data-teste="chat-continuar-terminal" onClick={() => setSemConfianca(null)}>Continuar no terminal</button>
          {erroConfiar && <p role="alert">{erroConfiar}</p>}
        </div>
      )}
    </span>
  )
}

// ---------- o chat não abriu (pasta sem confiança, Claude fora do PATH, CLI sem o modo chat) ----------

const curtoDe = (c: string): string => {
  const partes = c.split(/[\\/]/).filter(Boolean)
  return partes.length > 2 ? `…/${partes.slice(-2).join('/')}` : c
}

/** Em vez da conversa: o que houve e o que fazer. Nunca roda sem confiança (`-p` executa CLAUDE.md e hooks do projeto, E0.8). */
function CartaoDeBloqueio({ no, bloqueio }: { no: NoTerminal; bloqueio: NonNullable<NonNullable<VistaDaConversa['estado']>['bloqueio']> }) {
  const [info, setInfo] = useState<ConfiancaDaPasta | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    if (bloqueio === 'sem-confianca') void pastaConfiavelDoCartao(no.id).then(setInfo, () => undefined)
  }, [no.id, bloqueio])
  const emTerminal = async (): Promise<void> => {
    const r = await trocarMotorDoCartao(no.id, 'terminal', 'agora')
    if (r.ok && r.quando === 'feita') mudarTerminal(no.id, (n) => ({ ...n, motor: 'terminal' }))
    else if (!r.ok) setErro(r.motivo)
  }
  const confiar = async (): Promise<void> => {
    setOcupado(true)
    setErro('')
    const r = await confiarNaPastaDoCartao(no.id).catch((e: unknown) => ({ ok: false as const, erro: e instanceof Error ? e.message : 'não deu para confiar' }))
    if (!r.ok) setErro(r.erro)
    else {
      await window.ork.terminal.reiniciar(no.id).catch(() => false)
      // o chat abre depois do clique (confere a confiança, sobe o Claude): a tela lê o estado até o bloqueio sair, sem
      // depender de o evento chegar (G7: ficava no bloqueio vermelho e só fechar/abrir a bancada mostrava a conversa)
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 400))
        const estado = await religarConversa(no.id)
        if (!estado || !estado.bloqueio) break
      }
    }
    setOcupado(false)
  }
  const alvo = info?.raiz && info.raiz !== info.pasta ? `Confiar no repositório (${curtoDe(info.raiz)})` : `Confiar nesta pasta${info?.pasta ? ` (${curtoDe(info.pasta)})` : ''}`
  return (
    <div className="chat chat-bloqueio" data-teste="chat-bloqueio" data-bloqueio={bloqueio}>
      <TriangleAlert size={18} className="chat-ico-atencao" />
      {bloqueio === 'sem-confianca' && (
        <>
          <p className="chat-bloqueio-titulo">O Claude ainda não confia nesta pasta.</p>
          <p className="chat-dica">{no.pasta || info?.pasta || 'a pasta do espaço'}</p>
          <p className="chat-dica">No chat o Claude roda o CLAUDE.md e os hooks do projeto sem perguntar; por isso só abre em pasta que você já confiou.</p>
          <div className="chat-botoes">
            <button className="chat-botao primario" data-teste="chat-confiar" disabled={ocupado} onClick={() => void confiar()}>{alvo}</button>
            <button className="chat-botao" data-teste="chat-abrir-em-terminal" onClick={() => void emTerminal()}>Abrir em terminal</button>
          </div>
        </>
      )}
      {bloqueio === 'sem-claude' && (
        <>
          <p className="chat-bloqueio-titulo">O Claude não está instalado neste computador.</p>
          <p className="chat-dica">Instale o Claude Code, ou abra o cartão em terminal.</p>
          <div className="chat-botoes"><button className="chat-botao" data-teste="chat-abrir-em-terminal" onClick={() => void emTerminal()}>Abrir em terminal</button></div>
        </>
      )}
      {bloqueio === 'sem-suporte' && (
        <>
          <p className="chat-bloqueio-titulo">Este Claude não fala o modo chat.</p>
          <p className="chat-dica">Use o instalador nativo do Claude Code (versão recente), ou abra o cartão em terminal.</p>
          <div className="chat-botoes"><button className="chat-botao" data-teste="chat-abrir-em-terminal" onClick={() => void emTerminal()}>Abrir em terminal</button></div>
        </>
      )}
      {erro && <p className="chat-dica" role="alert">{erro}</p>}
    </div>
  )
}

// ---------- a placa ----------

/** G4: a placa lê de longe: nome com o ícone do agente (26 px), tarefa ou título (15 px), estado com bolinha (20 px), última fala (2 linhas). */
const SEM_FUNCOES: readonly Funcao[] = []

function Placa({ no, vista }: { no: NoTerminal; vista: VistaDaConversa }) {
  const s = vista.estado?.situacao ?? 'encerrado'
  const agora = usarAgora(s === 'trabalhando')
  const pedido = vista.estado?.pendentes[0]
  const tarefa = usarTarefasDoCartao(no.id)?.[0]
  const funcoes = usarLoja((e) => e.preferencias.funcoes) ?? SEM_FUNCOES
  const Icone = ICONE_AGENTE[no.agente]
  const fala = ultimaFala(vista.modelo)
  const subtitulo = tarefa ? `#${tarefa.numero} · ${tarefa.titulo}` : (() => { const t = tituloDe(no, vista, funcoes); return t === no.nome ? '' : t })()
  const atividade = s === 'trabalhando' ? atividadeAgora(vista.modelo, 0, agora) : ''
  const estado = s === 'pergunta' ? 'Espera você' : s === 'trabalhando' ? (atividade === 'Trabalhando' ? 'Trabalhando' : `Trabalhando · ${atividade}`) : s === 'livre' ? (vista.estado?.dormente ? 'Dormindo · escreva para acordar' : 'Livre') : 'Fechado'
  const corpo = s === 'pergunta' && pedido ? tituloDoPedido(pedido) : fala || (s === 'livre' ? 'Sem conversa ainda' : '')
  return (
    <div className={`chat-placa ${s}`} data-teste="chat-placa" data-situacao={s}>
      <div className="chat-placa-nome">
        <Icone size={26} style={{ color: COR_AGENTE[no.agente] }} strokeWidth={2.2} />
        <span>{no.nome}</span>
      </div>
      {subtitulo && <div className="chat-placa-titulo">{subtitulo}</div>}
      <div className="chat-placa-estado">
        <IconeDoEstado vista={vista} tamanho={20} /> {estado}
      </div>
      {corpo && <div className="chat-placa-fala">{s === 'pergunta' ? corpo : fala ? `“${corpo}”` : corpo}</div>}
      {s === 'pergunta' && (
        <button className="chat-placa-responder" data-teste="chat-placa-responder" data-sem-arrasto onPointerDown={(e) => e.stopPropagation()} onClick={() => enquadrarNo(no.id)}>
          Responder
        </button>
      )}
    </div>
  )
}

// ---------- a conversa ----------

/** As entradas das rodadas antes da `i` (para achar a ação que o usuário rejeitou). */
const anterioresDe = (rodadas: Rodada[], i: number): Entrada[] => rodadas.slice(0, i).flatMap((r) => r.corpo)

interface Props {
  no: NoTerminal
  /** `cartao`: dentro do Quadro (denso, com placa); `pagina`: tela cheia da página Chat. */
  variante: 'cartao' | 'pagina'
  /** Cartão selecionado sozinho: pega o foco e a roda. */
  ativo: boolean
  /** 1.9.14: agente de um time aberto na página Chat: a barra escreve a ele por `time.escrever` e avisa que o Maestro vê. */
  paraTime?: { raiz: string; aviso: string }
}

/** M5: só redesenha quando a rodada muda (as fechadas voltam como o mesmo objeto de `rodadasDe`). */
const PedacosDaRodada = memo(function PedacosDaRodada({ r, pagina, ativa, ocultarId }: { r: Rodada; pagina: boolean; ativa: boolean; ocultarId?: string }) {
  const interrompida = r.fim?.resultado === 'interrompida'
  const recolhida = !ativa && !!r.fim
  // uma ação "rodando" numa rodada que já não é a de agora é velha (veio do terminal sem resultado, ou foi interrompida):
  // sem isso o ícone ficava girando num "Rodou …" antigo
  const corpo = useMemo(
    () => (ativa ? r.corpo : r.corpo.map((e) => (e.tipo === 'acao' && (e.acao.estado === 'rodando' || e.acao.estado === 'espera') ? { ...e, acao: { ...e.acao, estado: 'feita' as const } } : e))),
    [ativa, r.corpo]
  )
  const rec = useMemo(() => (recolhida ? recolherRodada({ ...r, corpo }) : null), [recolhida, r, corpo])
  const mudados = useMemo(() => (recolhida ? arquivosMudados(corpo) : []), [recolhida, corpo])
  const pedacos = useMemo(() => (recolhida ? [] : agrupar(corpo, ocultarId)), [recolhida, corpo, ocultarId])
  return (
    <>
      {recolhida && rec ? (
        <>
          {rec.trabalho.length > 0 && <CabecalhoDoTrabalho trabalho={rec.trabalho} duracaoMs={r.fim?.duracaoMs} pagina={pagina} />}
          {rec.resposta && <TextoMd texto={rec.resposta.texto} classe="resposta" />}
          {rec.avisos.map((a, i) => (
            <div key={i} className={`chat-aviso${a.grave ? ' grave' : ''}`}>{a.texto}</div>
          ))}
          <ArquivosMudados arquivos={mudados} pagina={pagina} />
        </>
      ) : (
        pedacos.map((p, i) =>
          'itens' in p ? (
            <GrupoDeAcoes key={i} grupo={p} pagina={pagina} />
          ) : p.tipo === 'texto' ? (
            <TextoMd key={i} texto={p.texto} classe="resposta" />
          ) : (
            <div key={i} className={`chat-aviso${p.grave ? ' grave' : ''}`}>{p.texto}</div>
          )
        )
      )}
      {r.fim?.resultado === 'erro' && r.fim.erro && <ErroDaRodada texto={r.fim.erro} />}
      {interrompida && <div className="chat-parou" data-teste="chat-parou">Parou aqui (você interrompeu)</div>}
    </>
  )
})

function ErroDaRodada({ texto }: { texto: string }) {
  return (
    <div className="chat-erro" data-teste="chat-erro" role="alert">
      <TriangleAlert size={13} className="chat-ico-erro" /> {texto}
    </div>
  )
}

const AVISO_DE_CONFIANCA = /^O Claude ainda não confia nesta pasta|^Não consegui conferir a confiança desta pasta/

/**
 * Só redesenha quando muda algo que a conversa usa do cartão. Arrastar o cartão (ou uma corda) troca o objeto `no` a cada
 * quadro por causa de x/y; sem isto a conversa inteira era refeita a cada movimento do mouse (G5).
 */
export const Conversa = memo(ConversaSemMemo, (a, b) => {
  const x = a.no
  const y = b.no
  return a.variante === b.variante && a.ativo === b.ativo && a.paraTime?.raiz === b.paraTime?.raiz && a.paraTime?.aviso === b.paraTime?.aviso && x.id === y.id && x.pasta === y.pasta && x.modoChat === y.modoChat && x.altura === y.altura && x.motor === y.motor && x.agente === y.agente
    // o selo "modelo · esforço" da barra (partesDoRotulo) lê estes: sem eles ficava velho depois de `ork modelo` (M3)
    && x.comando === y.comando && x.modelo === y.modelo && x.esforco === y.esforco
})

function ConversaSemMemo({ no, variante, ativo, paraTime }: Props) {
  const pagina = variante === 'pagina'
  const vista = usarConversa(no.id)
  // a pasta de verdade (a do cartão, senão a do espaço): a mesma que o cabeçalho da página mostra
  const pastaDaConversa = usarLoja((e) => no.pasta || (e.espaco ? pastaDoPlano(e.espaco) : '') || 'a pasta do espaço')
  const rolagem = useRef<HTMLDivElement>(null)
  const [noFim, setNoFim] = useState(true)
  const [novidades, setNovidades] = useState(false)
  const [terminalAberto, setTerminalAberto] = useState(false)
  const ocupado = vista.estado?.situacao === 'trabalhando' || vista.estado?.situacao === 'pergunta'
  const agora = usarAgora(ocupado)
  const pendentes = vista.estado?.pendentes ?? []
  const modo = vista.estado?.modo ?? no.modoChat ?? MODO_INICIAL_DO_CHAT
  const rodadasAntes = useRef<Rodada[]>([])
  // o aviso vermelho "O Claude ainda não confia nesta pasta…" é de uma tentativa que já passou: depois de Confiar o chat
  // abre, e ele ficava na conversa parecendo um bloqueio que não saía (G7)
  const entradas = useMemo(() => vista.modelo.entradas.filter((e) => !(e.tipo === 'aviso' && AVISO_DE_CONFIANCA.test(e.texto))), [vista.modelo.entradas])
  const rodadas = useMemo(() => (rodadasAntes.current = rodadasDe(entradas, rodadasAntes.current)), [entradas])

  // "não lida": só conta como vista com a conversa na tela
  useEffect(() => {
    estouVendo(no.id, true)
    return () => estouVendo(no.id, false)
  }, [no.id])

  const descer = useCallback((): void => {
    const el = rolagem.current
    if (el) el.scrollTop = el.scrollHeight
    setNovidades(false)
  }, [])

  // segue o fim só se você está no fim (até 48 px dele); fora do foco no cartão, segue sempre
  const alturaAntes = useRef(0)
  useLayoutEffect(() => {
    const el = rolagem.current
    // L3: "Novidades" só quando o conteúdo cresceu; rolar para cima numa conversa parada não é novidade
    const cresceu = !el || el.scrollHeight !== alturaAntes.current
    if (el) alturaAntes.current = el.scrollHeight
    if (noFim || (!ativo && !pagina)) descer()
    else if (cresceu) setNovidades(true)
  }, [vista.modelo, pendentes.length, vista.modelo.aoVivo?.bytes, noFim, ativo, pagina, descer])

  const aoRolar = (): void => {
    const el = rolagem.current
    if (!el) return
    const perto = el.scrollHeight - el.scrollTop - el.clientHeight <= 48
    setNoFim(perto)
    if (perto) setNovidades(false)
  }

  // placa: zoom longe ou cartão baixo
  // só o "está longe?" entra na conta (um booleano): a roda do zoom muda a câmera a cada passo, e com o número do zoom aqui
  // cada passo redesenhava a conversa de TODOS os cartões em chat (G5 da validação: a bancada travou com vários chats)
  const longe = usarLoja((e) => (e.espaco ? usarPlaca(planoDe(e.espaco).camera.zoom, Infinity) : false))
  const comPlaca = !pagina && (longe || usarPlaca(1, no.altura))

  if (vista.carregando) return <div className="chat chat-vazio" data-teste="chat-carregando">Abrindo a conversa…</div>
  if (vista.semConversa)
    return (
      <div className="chat chat-vazio" data-teste="chat-sem-conversa">
        <MessageSquare size={18} />
        <p>Este cartão não tem uma conversa aberta.</p>
        <p className="chat-dica">O processo fechou ou ainda não abriu. Troque para Terminal para ver o que houve, ou feche e abra o cartão de novo.</p>
      </div>
    )
  if (vista.estado?.bloqueio) return <CartaoDeBloqueio no={no} bloqueio={vista.estado.bloqueio} />
  if (comPlaca) return <div className="chat chat-cartao"><Placa no={no} vista={vista} /></div>

  const vivo = vista.modelo.aoVivo
  const situacao = vista.estado?.situacao
  const ultimaAberta = rodadas.length > 0 && !rodadas[rodadas.length - 1].fim
  const vazia = rodadas.length === 0 && !vista.modelo.parcial
  // o número do bloco "do terminal" conta o que aparece: a sua mensagem e a resposta (a última fala) de cada rodada; o trabalho do meio fica dobrado
  const falasDoTerminal = rodadas.reduce((n, r) => (r.doTerminal ? n + (r.usuario ? 1 : 0) + (r.corpo.some((e) => e.tipo === 'texto') ? 1 : 0) : n), 0)

  return (
    <div className={`chat chat-${variante}${ativo || pagina ? ' ativo' : ''}`} data-teste="chat" data-no={no.id} data-situacao={situacao}>
      <div className="chat-meio">
        <div ref={rolagem} className={`chat-rolagem${ativo || pagina ? ' rolavel' : ''}`} data-teste="chat-rolagem" data-sem-arrasto={ativo || pagina ? '' : undefined} onScroll={aoRolar}>
          <div className="chat-coluna">
            {vazia && (
              <div className="chat-vazia" data-teste="chat-vazia">
                <p className="chat-vazia-titulo">Escreva o que você quer.</p>
                <p className="chat-dica">
                  {`Ele trabalha em ${pastaDaConversa}`} · modo {modo === 'plan' ? 'Planejar' : modo === 'default' ? 'Perguntar' : modo === 'acceptEdits' ? 'Aceitar edições' : modo === 'bypassPermissions' ? 'Sem perguntas' : 'Auto'}
                </p>
              </div>
            )}
            {rodadas.map((r, i) => {
              const ativa = i === rodadas.length - 1 && ultimaAberta
              const primeiraDoTerminal = !!r.doTerminal && !rodadas[i - 1]?.doTerminal
              // M7: o trecho do terminal fica recolhido numa linha; aberto, as rodadas dele aparecem como as outras
              if (r.doTerminal && !terminalAberto) {
                return primeiraDoTerminal ? (
                  <button key="do-terminal" className="chat-divisor-terminal" data-teste="chat-do-terminal" aria-expanded={false} onClick={() => setTerminalAberto(true)}>
                    <ChevronRight size={12} /> {falasDoTerminal} {falasDoTerminal === 1 ? 'mensagem' : 'mensagens'} no terminal
                  </button>
                ) : null
              }
              const rejeicao = r.usuario && !r.usuario.de ? notaDeRejeicao(r.usuario.texto) : null
              return (
                <div key={r.usuario ? `${r.usuario.em}` : `r${i}`} className={`chat-rodada${r.doTerminal ? ' do-terminal' : ''}${rejeicao ? ' so-rejeicao' : ''}`} data-teste="chat-rodada" data-aberta={ativa}>
                  {primeiraDoTerminal && (
                    <button className="chat-divisor-terminal aberto" data-teste="chat-do-terminal" aria-expanded onClick={() => setTerminalAberto(false)}>
                      <ChevronRight size={12} /> {falasDoTerminal} {falasDoTerminal === 1 ? 'mensagem' : 'mensagens'} no terminal
                    </button>
                  )}
                  {r.usuario &&
                    (rejeicao ? (
                      <LinhaDeRejeicao texto={linhaDaRejeicao(rejeicao, anterioresDe(rodadas, i))} />
                    ) : (
                      <MensagemDoUsuario texto={r.usuario.texto} de={r.usuario.de} para={r.usuario.para} aviso={r.usuario.aviso} hora={r.usuario.doTerminal || r.usuario.deRetrato ? undefined : r.usuario.em} />
                    ))}
                  <PedacosDaRodada r={r} pagina={pagina} ativa={ativa} ocultarId={ativa ? vista.modelo.aoVivo?.id : undefined} />
                </div>
              )
            })}
            {vista.modelo.parcial?.texto && <TextoMd texto={vista.modelo.parcial.texto} classe="resposta parcial" parcial />}
            {vivo && <AoVivo vivo={vivo} linhasDaJanela={pagina ? 14 : 8} />}
            {/* com pedido preso o aviso já está logo abaixo (o "Espera você" aparece uma vez só); o tempo corre fora da região viva (M3) */}
            {ocupado && !vivo && pendentes.length === 0 && (
              <div className="chat-atividade" data-teste="chat-atividade">
                <Loader size={12} className="chat-giro" /> <span aria-live="polite">{atividadeAgora(vista.modelo, 0, agora)}</span>
                {vista.modelo.rodandoDesde && !/·\s*\d+\s*(s|min)\b/.test(atividadeAgora(vista.modelo, 0, agora)) ? <span className="chat-dica" aria-hidden="true"> · {Math.max(0, Math.round((agora - vista.modelo.rodandoDesde) / 1000))} s</span> : null}
              </div>
            )}
          </div>
        </div>
        {novidades && (
          <button className="chat-novidades" data-teste="chat-novidades" onClick={() => (setNoFim(true), descer())}>
            <ArrowDown size={11} /> Novidades
          </button>
        )}
      </div>

      {/* M3: o pedido novo é anunciado uma vez, sem depender do foco */}
      <div className="chat-so-leitor" role="status" aria-live="polite">{pendentes[0] ? `O Claude espera você: ${tituloDoPedido(pendentes[0])}` : ''}</div>

      <div className="chat-baixo">
        <FaixaDeTarefas tarefas={vista.modelo.tarefas} />
        {pendentes.length > 0 && (
          <PedidoPreso key={pendentes[0].id} pedido={pendentes[0]} cartao={vista.cartoes[pendentes[0].id]} posicao={1} total={pendentes.length} modoAtual={modo} pagina={pagina} aoResponder={(r) => responderPermissao(no.id, r)} />
        )}
        <CaixaDoChat no={no} vista={vista} pagina={pagina} ativo={ativo} paraTime={paraTime} aoEnviar={() => (setNoFim(true), requestAnimationFrame(descer))} />
      </div>
    </div>
  )
}

