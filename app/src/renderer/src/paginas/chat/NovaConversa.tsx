import { useEffect, useMemo, useRef, useState } from 'react'
import { Folder } from 'lucide-react'
import { PRESETS_PADRAO, type Espaco, type Funcao, type PresetAgente } from '../../../../shared/modelo'
import { MODO_INICIAL_DO_CHAT, type ModoDePermissao } from '../../../../shared/chat'
import { esforcoLegivel, esforcosDoMotor, modelosDoMotor, nomeDoModelo, nomeNoMenu, resolverModelo, type Esforco } from '../../../../shared/modelos'
import { confirmarSemPerguntas } from '../../chat/CaixaDoChat'
import { caminhoCurto, modosDoChat } from '../../chat/linhaDoTempo'
import { ACOES_QUE_PEDEM, pedeAprovacaoPorPadrao, usarModelosVistos } from '../../chat/preferencias'
import { rascunhos } from '../../chat/usarChat'
import { usarListaDeModelos } from '../../chat/listaDeModelos'
import { criarConversa } from '../../estado/conversas'
import { usarLoja } from '../../estado/loja'
import { COR_AGENTE, ICONE_AGENTE } from '../../nos/icones'
import { Dialogo } from '../../ui/Dialogo'
import { abrirConfiguracoes } from '../configuracoes/abrir'
import '../../estilos/chat-pagina.css'
import '../../estilos/nova-conversa-chave.css'
import { EscolhaDeMenu } from './EscolhaDeMenu'
import { avisoDeIndisponivel, caixaDaChave, chaveDoTime, depoisDaCriacao, LINK_DA_CHAVE, NOME_DO_AGENTE, NOTA_DA_CHAVE, podeComecar, rotuloDaEscolha, rotuloDoCard, temChat, textoGuardadoQueVolta, type DisponibilidadeDaNova, type NoParaAChave } from './novaConversa.puro'
import { funcaoTemChat } from './operacoes'

// 1.9.14 (Frente C, tela B): "Nova conversa". Com quem (funções do espaço + presets; shell apagado, com o motivo; o Codex tem chat desde a 1.9.16),
// modelo · esforço (a regra de hoje: pedido > função > preset), pasta, onde fica (Só no Chat é o padrão), 1ª mensagem
// (opcional; vira o título) e o modo inicial. Cria pelo `abrir` do `ork abrir --funcao` (estado/conversas.ts).

const MOTIVO_SEM_CHAT = 'Terminal comum: abre no Quadro, sem chat'

interface Opcao {
  chave: string
  nome: string
  descricao: string
  rotulo: string
  funcao?: Funcao
  preset?: PresetAgente
  agente: 'claude' | 'codex' | 'shell'
  /** Motivo de estar apagada (sem chat). */
  motivo?: string
}

const textoPedido = (m: string): string => m.trim()

const primeiraFrase = (t: string): string => {
  const limpo = t.replace(/\s+/g, ' ').trim()
  const fim = limpo.search(/[.!?](\s|$)/)
  const frase = fim > 0 ? limpo.slice(0, fim + 1) : limpo
  return frase.length > 110 ? `${frase.slice(0, 109).trimEnd()}…` : frase
}

/** E3: "Opus 5.5 · alto", o mesmo texto da pílula e do cabeçalho (nome com versão, esforço em português). Vazio = nada dito. */
const textoDaEscolha = (vistos: readonly string[], modelo?: string, esforco?: Esforco): string => rotuloDaEscolha(modelo ? nomeDoModelo(modelo, vistos) : '', esforcoLegivel(esforco))

/** Os terminais do espaço, no que a chave precisa saber (quem abriu quem e quem tem "Pede aprovação"). */
const nosParaAChave = (e: Espaco): NoParaAChave[] =>
  [e, ...e.andares, ...(e.fora ? [e.fora] : [])].flatMap((p) => p.nos.flatMap((n) => (n.tipo === 'terminal' ? [{ id: n.id, nome: n.nome, criadoPor: n.criadoPor, aprovacao: n.aprovacao }] : [])))

/** Leve 7: o que estava digitado quando o link "Configurações › Chat" fechou o modal. Volta uma vez, por 15 min. */
let textoGuardado: { texto: string; em: number } | null = null
const guardarTexto = (texto: string): void => {
  textoGuardado = texto.trim() ? { texto, em: Date.now() } : null
}
const retomarTextoGuardado = (): string => {
  const volta = textoGuardadoQueVolta(textoGuardado, Date.now())
  textoGuardado = null
  return volta
}

/** Leve 7: a página de Configurações carrega sob demanda; quando o bloco Chat aparece, rola até a chave "Conversa nova pede…". */
function rolarAteAChave(): void {
  let tentativas = 0
  const achar = (): void => {
    const chave = document.querySelector<HTMLElement>('[data-config-pede-aprovacao]')
    if (chave) return chave.scrollIntoView({ block: 'center' })
    if (++tentativas < 30) setTimeout(achar, 100)
  }
  achar()
}

/** U8: depois que o modal fecha, a faixa "Confiar nesta pasta" da conversa fica em foco (ela monta um instante depois). */
function focarEmConfiar(): void {
  let tentativas = 0
  const achar = (): void => {
    const botao = document.querySelector<HTMLElement>('[data-teste="chat-confiar"]')
    if (botao) return botao.focus()
    if (++tentativas < 30) setTimeout(achar, 100)
  }
  achar()
}

export function NovaConversa({ aoFechar, aoCriada, noTime }: { aoFechar: () => void; aoCriada: (id: string) => void; /** "+ Agente": nasce no time deste Maestro, onde ele mora. */ noTime?: { id: string; nome: string } }) {
  const espaco = usarLoja((e) => e.espaco)
  const presetsDoUsuario = usarLoja((e) => e.preferencias.presets)
  const funcoes = usarLoja((e) => e.preferencias.funcoes) ?? []
  const presets = presetsDoUsuario.length ? presetsDoUsuario : PRESETS_PADRAO
  const vistos = usarModelosVistos()

  const opcoes = useMemo<Opcao[]>(() => {
    const dasFuncoes = funcoes.map<Opcao>((f) => {
      const preset = f.preset ? presets.find((p) => p.id === f.preset) : undefined
      // 1.9.16: Claude e Codex têm chat; só o terminal comum fica apagado
      const comChat = funcaoTemChat(f, presets)
      const escolha = resolverModelo(undefined, f, preset)
      const agente = preset?.agente ?? 'claude'
      return {
        chave: `f:${f.id}`,
        nome: f.nome,
        descricao: comChat ? primeiraFrase(f.prompt) || 'Função do espaço.' : MOTIVO_SEM_CHAT,
        // E4: card apagado não tem 3ª linha (o motivo já está na 2ª)
        rotulo: rotuloDoCard({ apagado: !comChat, agente, texto: textoDaEscolha(vistos, escolha.modelo, escolha.esforco) }),
        funcao: f,
        agente,
        ...(comChat ? {} : { motivo: MOTIVO_SEM_CHAT })
      }
    })
    const dosPresets = presets.map<Opcao>((p) => ({
      chave: `p:${p.id}`,
      nome: p.nome,
      descricao: temChat(p.agente) ? `O ${NOME_DO_AGENTE[p.agente]} de sempre, sem função.` : MOTIVO_SEM_CHAT,
      rotulo: rotuloDoCard({ apagado: !temChat(p.agente), agente: p.agente, texto: textoDaEscolha(vistos, p.modelo, p.esforco) }),
      preset: p,
      agente: p.agente,
      ...(temChat(p.agente) ? {} : { motivo: MOTIVO_SEM_CHAT })
    }))
    return [...dasFuncoes, ...dosPresets]
    // funcoes/presets mudam raramente; a identidade do array basta
  }, [funcoes, presets, vistos])

  const primeiraLivre = opcoes.find((o) => !o.motivo)
  const [chave, setChave] = useState(primeiraLivre?.chave ?? '')
  const escolhida = opcoes.find((o) => o.chave === chave && !o.motivo) ?? primeiraLivre
  const [modelo, setModelo] = useState('')
  const [esforco, setEsforco] = useState<'' | Esforco>('')
  const [pasta, setPasta] = useState('')
  const [onde, setOnde] = useState<'chat' | 'quadro'>('chat')
  // leve 7: o texto digitado antes de abrir Configurações volta uma vez (se recente)
  const [mensagem, setMensagem] = useState(() => retomarTextoGuardado())
  const [modo, setModo] = useState<ModoDePermissao>(MODO_INICIAL_DO_CHAT)
  // #403: a chave nasce marcada conforme o padrão de Configurações › Chat e vale só para esta conversa
  const [pede, setPede] = useState(() => pedeAprovacaoPorPadrao())
  const [erro, setErro] = useState('')
  const [criando, setCriando] = useState(false)
  const [criadaSemMensagem, setCriadaSemMensagem] = useState<string | null>(null)
  const campoMensagem = useRef<HTMLTextAreaElement>(null)
  const campoPasta = useRef<HTMLInputElement>(null)

  // 1.9.16: o menu de modelo e esforço é do motor da escolha (Claude ou Codex)
  const agenteDaEscolha: 'claude' | 'codex' = escolhida?.agente === 'codex' ? 'codex' : 'claude'
  const nomeDoMotor = NOME_DO_AGENTE[agenteDaEscolha]
  const presetDaEscolha = escolhida?.preset ?? (escolhida?.funcao?.preset ? presets.find((p) => p.id === escolhida.funcao!.preset) : undefined) ?? presets.find((p) => p.agente === agenteDaEscolha)
  const regra = resolverModelo(undefined, escolhida?.funcao, presetDaEscolha)
  const vemDe = escolhida?.funcao && (escolhida.funcao.modelo || escolhida.funcao.esforco) ? `da função ${escolhida.funcao.nome}` : presetDaEscolha && (presetDaEscolha.modelo || presetDaEscolha.esforco) ? `do preset ${presetDaEscolha.nome}` : `do ${nomeDoMotor}`
  const listaDeModelos = usarListaDeModelos()
  const esforcos = esforcosDoMotor(agenteDaEscolha, modelo || regra.modelo, listaDeModelos)
  const opcoesDeModelo = modelosDoMotor(agenteDaEscolha, listaDeModelos)

  // 1.9.16: o agente escolhido existe neste computador? Diz LOGO (ao escolher), não depois de digitar tudo; o texto fica no modal
  const [disp, setDisp] = useState<Partial<Record<'claude' | 'codex', DisponibilidadeDaNova>>>({})
  const agenteLido = escolhida && temChat(escolhida.agente) ? (escolhida.agente as 'claude' | 'codex') : undefined
  const guardarDisp = (a: 'claude' | 'codex', r: { ok: boolean; motivo?: string }): void => setDisp((d) => ({ ...d, [a]: r.ok ? { ok: true } : { ok: false, motivo: r.motivo ?? '' } }))
  useEffect(() => {
    if (!agenteLido) return
    let vivo = true
    // falha do canal não trava a tela: o principal confere de novo ao criar
    void window.ork.chat.disponivel(agenteLido).then((r) => vivo && guardarDisp(agenteLido, r), () => undefined)
    return () => {
      vivo = false
    }
  }, [agenteLido])
  const avisoDoAgente = escolhida ? avisoDeIndisponivel(escolhida.agente, agenteLido ? disp[agenteLido] : undefined) : ''
  const pastaPadrao = escolhida?.funcao?.pasta || espaco?.pasta || ''
  // com "+ Agente" o time herda a chave: o nome na frase é o de quem a tem; sem ninguém com ela, o do próprio Maestro
  const chaveDoMaestro = noTime ? chaveDoTime(noTime.id, espaco ? nosParaAChave(espaco) : []) : undefined
  const caixa = caixaDaChave({ agente: escolhida?.agente ?? 'claude', marcada: pede, ...(noTime && chaveDoMaestro ? { noTime: { de: chaveDoMaestro.de || noTime.nome, pede: chaveDoMaestro.pede } } : {}) })

  const criar = (): void => {
    if (!escolhida || criando || !espaco || avisoDoAgente) return
    setCriando(true)
    setErro('')
    // confere de novo na hora (o agente pode ter sumido depois do aviso de ao escolher). Fora do ar: nada é criado, o texto fica
    if (agenteLido) {
      void window.ork.chat.disponivel(agenteLido).then(
        (d) => (d.ok ? abrirDeVerdade() : (guardarDisp(agenteLido, d), setCriando(false))),
        () => abrirDeVerdade()
      )
      return
    }
    abrirDeVerdade()
  }

  const abrirDeVerdade = (): void => {
    if (!escolhida || !espaco) return setCriando(false)
    const r = criarConversa(
      {
        ...(escolhida.funcao ? { funcao: escolhida.funcao.nome } : { preset: escolhida.preset?.id }),
        ...(agenteLido ? { agente: agenteLido } : {}),
        ...(modelo ? { modelo } : {}),
        ...(esforco ? { esforco } : {}),
        ...(pasta.trim() ? { pasta: pasta.trim() } : {}),
        onde,
        ...(noTime ? { criador: noTime.id } : {}),
        primeiraMensagem: mensagem,
        ...(modo !== MODO_INICIAL_DO_CHAT ? { modo } : {})
      },
      // #403: a caixa manda só nesta conversa; com "+ Agente" não há caixa (o time segue a chave de quem o abriu)
      noTime ? {} : { pede: caixa.tipo === 'marcavel' && caixa.marcada }
    )
    if (!r.ok) {
      setCriando(false)
      return setErro(r.erro)
    }
    const terminar = (): void => {
      setCriando(false)
      aoFechar()
      if (r.id) aoCriada(r.id)
    }
    if (!r.entrega) return terminar()
    // a conversa já existe; espera o Claude receber a 1ª mensagem. Não chegou: o texto fica na caixa dela e o erro fica aqui
    void r.entrega.then((chegou) => {
      const depois = depoisDaCriacao(chegou)
      if (depois.acao === 'abrir') return terminar()
      // U8: pasta sem confiança. O modal não fica preso em "Começando…": fecha, a conversa mostra a faixa "Confiar nesta pasta"
      // (em foco) e a 1ª mensagem, guardada por `criarConversa`, vai sozinha depois do Confiar
      if (depois.acao === 'abrir-e-esperar-confianca') {
        terminar()
        return focarEmConfiar()
      }
      if (r.id) rascunhos.set(r.id, textoPedido(mensagem))
      setCriando(false)
      setCriadaSemMensagem(r.id ?? null)
      setErro('A conversa foi criada, mas a 1ª mensagem não chegou ao agente. O texto ficou na caixa dela: é só enviar.')
    })
  }

  // N5: um valor posto de fora (o "Escolher…") num campo sem foco aparece pelo COMEÇO do caminho, e o que distingue uma pasta é o
  // fim. Rola o campo até o fim quando o texto muda sem o usuário estar digitando nele (digitando, o cursor já cuida).
  useEffect(() => {
    const campo = campoPasta.current
    if (campo && document.activeElement !== campo) campo.scrollLeft = campo.scrollWidth
  }, [pasta])

  const escolherPasta = (): void => void window.ork.dados.escolherPasta().then((p) => p && setPasta(p))

  return (
    <Dialogo titulo="Nova conversa" aoFechar={aoFechar}>
      <div
        className="nova-conversa"
        data-teste="nova-conversa"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            criar()
          }
        }}
      >
        <div className="nova-campo">
          <label className="nova-rotulo">Com quem <span className="nova-nota">funções do espaço e presets</span></label>
          <div className="nova-opcoes" role="radiogroup" aria-label="Com quem" data-teste="nova-quem">
            {opcoes.map((o) => {
              const Icone = ICONE_AGENTE[o.agente]
              const marcada = escolhida?.chave === o.chave
              return (
                <button
                  key={o.chave}
                  type="button"
                  role="radio"
                  aria-checked={marcada}
                  disabled={!!o.motivo}
                  title={o.motivo}
                  data-teste="nova-opcao"
                  data-opcao={o.nome}
                  className={`nova-opcao${marcada ? ' marcada' : ''}${o.motivo ? ' apagada' : ''}`}
                  onClick={() => {
                    setChave(o.chave)
                    setModelo('')
                    setEsforco('')
                  }}
                >
                  <Icone size={14} style={{ color: COR_AGENTE[o.agente] }} />
                  <span className="nova-opcao-nome">
                    {o.nome}
                    {o.preset && <span className="nova-selo">preset</span>}
                    {/* 1.9.15: a função que coordena o espaço (⋯ do Kanban › Coordenador do espaço) */}
                    {o.funcao && espaco?.coordenador && o.funcao.nome === espaco.coordenador && <span className="nova-selo coordena" data-teste="nova-coordena" title="Coordenador do espaço: recebe as demandas da coluna de delegar">coordena</span>}
                  </span>
                  <span className="nova-opcao-desc">{o.descricao}</span>
                  {o.rotulo && <span className="nova-opcao-modelo">{o.rotulo}</span>}
                </button>
              )
            })}
          </div>
        </div>

        <div className="nova-linha">
          <div className="nova-campo">
            <label className="nova-rotulo">Modelo · esforço <span className="nova-nota">vem {vemDe}</span></label>
            <div className="nova-par">
              <EscolhaDeMenu
                rotulo="Modelo"
                dataTeste="nova-modelo"
                valor={modelo}
                opcoes={[{ valor: '', rotulo: textoDaEscolha(vistos, regra.modelo) || `padrão do ${nomeDoMotor}` }, ...opcoesDeModelo.map((m) => ({ valor: m.id, rotulo: nomeNoMenu(m, vistos) }))]}
                aoEscolher={(v) => {
                  setModelo(v)
                  setEsforco('') // o esforço de um modelo pode não existir no outro
                }}
              />
              <EscolhaDeMenu
                rotulo="Esforço"
                dataTeste="nova-esforco"
                valor={esforco}
                opcoes={[{ valor: '', rotulo: regra.esforco ? `esforço ${esforcoLegivel(regra.esforco)}` : 'esforço padrão' }, ...esforcos.map((n) => ({ valor: n, rotulo: esforcoLegivel(n) }))]}
                aoEscolher={(v) => setEsforco(v as '' | Esforco)}
              />
            </div>
          </div>
          <div className="nova-campo">
            <label className="nova-rotulo" htmlFor="nova-pasta">Pasta <span className="nova-nota">vazia = {escolhida?.funcao?.pasta ? 'a da função' : 'a do espaço'}</span></label>
            <div className="nova-par">
              <span className="nova-pasta">
                <Folder size={13} />
                <input id="nova-pasta" ref={campoPasta} data-teste="nova-pasta" value={pasta} title={pasta || pastaPadrao} placeholder={caminhoCurto(pastaPadrao)} onChange={(e) => setPasta(e.target.value)} />
                <button type="button" className="nova-pasta-escolher" data-teste="nova-escolher-pasta" onClick={escolherPasta}>Escolher…</button>
              </span>
            </div>
          </div>
        </div>

        {noTime ? (
          <p className="nova-nota nova-no-time" data-teste="nova-no-time">Entra no time de <b>{noTime.nome}</b>, no mesmo lugar dele (ele recebe a tarefa pela corda).</p>
        ) : (
        <div className="nova-campo">
          <label className="nova-rotulo">Onde fica</label>
          <div className="nova-radios" role="radiogroup" aria-label="Onde fica">
            <button type="button" role="radio" aria-checked={onde === 'chat'} data-teste="nova-onde-chat" className={`nova-radio${onde === 'chat' ? ' marcada' : ''}`} onClick={() => setOnde('chat')}>
              <b><span className="nova-bolinha" aria-hidden />Só no Chat</b>
              <span>Não vira cartão no Quadro. Os agentes que ele abrir ficam com ele, no painel do time.</span>
            </button>
            <button type="button" role="radio" aria-checked={onde === 'quadro'} data-teste="nova-onde-quadro" className={`nova-radio${onde === 'quadro' ? ' marcada' : ''}`} onClick={() => setOnde('quadro')}>
              <b><span className="nova-bolinha" aria-hidden />No Quadro</b>
              <span>Vira cartão no andar à mostra e aparece também aqui no Chat.</span>
            </button>
          </div>
        </div>
        )}

        {/* #403: "Como age", entre "Onde fica" e a 1ª mensagem (o rodapé já tem o modo e os botões). */}
        <div className="nova-campo nova-chave" data-teste="nova-chave">
          <span className="nova-rotulo">Como age</span>
          {caixa.tipo === 'segue' ? (
            <p className="nova-chave-segue" data-teste="nova-chave-segue">{caixa.texto}</p>
          ) : (
            <>
              <label className={`nova-chave-caixa${caixa.tipo === 'apagada' ? ' apagada' : ''}`} title={caixa.tipo === 'apagada' ? caixa.motivo : undefined}>
                <input
                  type="checkbox"
                  data-teste="nova-pede-aprovacao"
                  checked={caixa.marcada}
                  disabled={caixa.tipo === 'apagada'}
                  onChange={(e) => setPede(e.target.checked)}
                />
                <span>Pede minha aprovação antes de {ACOES_QUE_PEDEM}</span>
              </label>
              <p className="nova-chave-nota">
                {NOTA_DA_CHAVE}{' '}
                <button
                  type="button"
                  className="nova-chave-link"
                  data-teste="nova-chave-config"
                  onClick={() => {
                    guardarTexto(mensagem)
                    aoFechar()
                    abrirConfiguracoes('geral')
                    rolarAteAChave()
                  }}
                >
                  {LINK_DA_CHAVE}
                </button>
              </p>
            </>
          )}
        </div>

        <div className="nova-campo">
          <label className="nova-rotulo" htmlFor="nova-mensagem">Primeira mensagem <span className="nova-nota">opcional · vira o título · Ctrl+Enter cria</span></label>
          <textarea
            id="nova-mensagem"
            ref={campoMensagem}
            data-teste="nova-mensagem"
            rows={3}
            value={mensagem}
            autoFocus
            placeholder="Ex.: Quero a crítica do chat e um desenho novo."
            onChange={(e) => setMensagem(e.target.value)}
          />
        </div>

        {avisoDoAgente && <p className="nova-erro" role="alert" data-teste="nova-agente-fora">{avisoDoAgente} O texto que você escreveu fica aqui: escolha outro agente ou instale este.</p>}
        {erro && <p className="nova-erro" role="alert" data-teste="nova-erro">{erro}</p>}
        {criadaSemMensagem && (
          <button type="button" className="chat-botao" data-teste="nova-abrir-criada" onClick={() => (aoFechar(), aoCriada(criadaSemMensagem))}>Abrir a conversa</button>
        )}

        <div className="nova-pe">
          <div className="nova-modo">
            <span id="nova-modo-rotulo">Modo inicial</span>
            <EscolhaDeMenu
              rotulo="Modo inicial"
              dataTeste="nova-modo"
              sobe
              valor={modo}
              opcoes={modosDoChat(agenteDaEscolha).map((m) => ({ valor: m.modo, rotulo: m.rotulo, descricao: m.descricao, perigo: m.perigo }))}
              aoEscolher={(v) => {
                // a mesma confirmação da barra: "Sem perguntas" não liga sem querer
                if (v === 'bypassPermissions') void confirmarSemPerguntas().then((ok) => ok && setModo(v))
                else setModo(v as ModoDePermissao)
              }}
            />
          </div>
          <span className="nova-espaco" />
          <button type="button" className="chat-botao" data-teste="nova-cancelar" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="chat-botao primario" data-teste="nova-criar" disabled={!podeComecar({ temOpcao: !!escolhida && !!espaco, criando, jaCriada: !!criadaSemMensagem, aviso: avisoDoAgente })} onClick={criar}>{criando ? 'Começando…' : 'Começar conversa'}</button>
        </div>
      </div>
    </Dialogo>
  )
}
