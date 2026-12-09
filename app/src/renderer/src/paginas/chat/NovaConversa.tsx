import { useMemo, useRef, useState } from 'react'
import { Folder, Sparkle, SquareTerminal } from 'lucide-react'
import { PRESETS_PADRAO, type Funcao, type PresetAgente } from '../../../../shared/modelo'
import { MODO_INICIAL_DO_CHAT, type ModoDePermissao } from '../../../../shared/chat'
import { esforcosDoMotor, MODELOS_PADRAO, resolverModelo, type Esforco } from '../../../../shared/modelos'
import { confirmarSemPerguntas } from '../../chat/CaixaDoChat'
import { caminhoCurto, MODOS_DO_CHAT, modeloLegivel } from '../../chat/linhaDoTempo'
import { rascunhos } from '../../chat/usarChat'
import { criarConversa } from '../../estado/conversas'
import { usarLoja } from '../../estado/loja'
import { COR_AGENTE } from '../../nos/icones'
import { Dialogo } from '../../ui/Dialogo'
import '../../estilos/chat-pagina.css'
import { EscolhaDeMenu } from './EscolhaDeMenu'
import { funcaoTemChat } from './operacoes'

// 1.9.14 (Frente C, tela B): "Nova conversa". Com quem (funções do espaço + presets; Codex e shell apagados, com o motivo),
// modelo · esforço (a regra de hoje: pedido > função > preset), pasta, onde fica (Só no Chat é o padrão), 1ª mensagem
// (opcional; vira o título) e o modo inicial. Cria pelo `abrir` do `ork abrir --funcao` (estado/conversas.ts).

const MOTIVO_SEM_CHAT = 'Sem chat por enquanto: abre em terminal, no Quadro'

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

/** "Opus · alto" a partir do que a regra resolveu (ou "padrão do Claude" quando nada foi escolhido em lugar nenhum). */
function rotuloDaEscolha(modelo?: string, esforco?: Esforco): string {
  const m = modelo ? modeloLegivel(modelo) || modelo : ''
  return [m, esforco].filter(Boolean).join(' · ') || 'padrão do Claude'
}

export function NovaConversa({ aoFechar, aoCriada, noTime }: { aoFechar: () => void; aoCriada: (id: string) => void; /** "+ Agente": nasce no time deste Maestro, onde ele mora. */ noTime?: { id: string; nome: string } }) {
  const espaco = usarLoja((e) => e.espaco)
  const presetsDoUsuario = usarLoja((e) => e.preferencias.presets)
  const funcoes = usarLoja((e) => e.preferencias.funcoes) ?? []
  const presets = presetsDoUsuario.length ? presetsDoUsuario : PRESETS_PADRAO

  const opcoes = useMemo<Opcao[]>(() => {
    const dasFuncoes = funcoes.map<Opcao>((f) => {
      const preset = f.preset ? presets.find((p) => p.id === f.preset) : undefined
      const claude = funcaoTemChat(f, presets)
      const escolha = resolverModelo(undefined, f, preset)
      return {
        chave: `f:${f.id}`,
        nome: f.nome,
        descricao: claude ? primeiraFrase(f.prompt) || 'Função do espaço.' : MOTIVO_SEM_CHAT,
        rotulo: rotuloDaEscolha(escolha.modelo, escolha.esforco),
        funcao: f,
        agente: preset?.agente ?? 'claude',
        ...(claude ? {} : { motivo: MOTIVO_SEM_CHAT })
      }
    })
    const dosPresets = presets.map<Opcao>((p) => ({
      chave: `p:${p.id}`,
      nome: p.nome,
      descricao: p.agente === 'claude' ? 'O Claude de sempre, sem função.' : MOTIVO_SEM_CHAT,
      rotulo: p.agente === 'shell' ? 'terminal' : rotuloDaEscolha(p.modelo, p.esforco),
      preset: p,
      agente: p.agente,
      ...(p.agente === 'claude' ? {} : { motivo: MOTIVO_SEM_CHAT })
    }))
    return [...dasFuncoes, ...dosPresets]
    // funcoes/presets mudam raramente; a identidade do array basta
  }, [funcoes, presets])

  const primeiraLivre = opcoes.find((o) => !o.motivo)
  const [chave, setChave] = useState(primeiraLivre?.chave ?? '')
  const escolhida = opcoes.find((o) => o.chave === chave && !o.motivo) ?? primeiraLivre
  const [modelo, setModelo] = useState('')
  const [esforco, setEsforco] = useState<'' | Esforco>('')
  const [pasta, setPasta] = useState('')
  const [onde, setOnde] = useState<'chat' | 'quadro'>('chat')
  const [mensagem, setMensagem] = useState('')
  const [modo, setModo] = useState<ModoDePermissao>(MODO_INICIAL_DO_CHAT)
  const [erro, setErro] = useState('')
  const [criando, setCriando] = useState(false)
  const [criadaSemMensagem, setCriadaSemMensagem] = useState<string | null>(null)
  const campoMensagem = useRef<HTMLTextAreaElement>(null)

  const presetDaEscolha = escolhida?.preset ?? (escolhida?.funcao?.preset ? presets.find((p) => p.id === escolhida.funcao!.preset) : undefined) ?? presets.find((p) => p.agente === 'claude')
  const regra = resolverModelo(undefined, escolhida?.funcao, presetDaEscolha)
  const vemDe = escolhida?.funcao && (escolhida.funcao.modelo || escolhida.funcao.esforco) ? `da função ${escolhida.funcao.nome}` : presetDaEscolha && (presetDaEscolha.modelo || presetDaEscolha.esforco) ? `do preset ${presetDaEscolha.nome}` : 'do Claude'
  const esforcos = esforcosDoMotor('claude', modelo || regra.modelo, MODELOS_PADRAO)
  const pastaPadrao = escolhida?.funcao?.pasta || espaco?.pasta || ''

  const criar = (): void => {
    if (!escolhida || criando || !espaco) return
    setCriando(true)
    setErro('')
    const r = criarConversa({
      ...(escolhida.funcao ? { funcao: escolhida.funcao.nome } : { preset: escolhida.preset?.id }),
      ...(modelo ? { modelo } : {}),
      ...(esforco ? { esforco } : {}),
      ...(pasta.trim() ? { pasta: pasta.trim() } : {}),
      onde,
      ...(noTime ? { criador: noTime.id } : {}),
      primeiraMensagem: mensagem,
      ...(modo !== MODO_INICIAL_DO_CHAT ? { modo } : {})
    })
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
      if (chegou) return terminar()
      if (r.id) rascunhos.set(r.id, textoPedido(mensagem))
      setCriando(false)
      setCriadaSemMensagem(r.id ?? null)
      setErro('A conversa foi criada, mas a 1ª mensagem não chegou ao agente. O texto ficou na caixa dela: é só enviar.')
    })
  }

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
              const Icone = o.agente === 'claude' ? Sparkle : SquareTerminal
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
                  </span>
                  <span className="nova-opcao-desc">{o.descricao}</span>
                  <span className="nova-opcao-modelo">{o.rotulo}</span>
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
                opcoes={[{ valor: '', rotulo: rotuloDaEscolha(regra.modelo, undefined) }, ...MODELOS_PADRAO.claude.map((m) => ({ valor: m.id, rotulo: m.nome ?? m.id }))]}
                aoEscolher={(v) => {
                  setModelo(v)
                  setEsforco('') // o esforço de um modelo pode não existir no outro
                }}
              />
              <EscolhaDeMenu
                rotulo="Esforço"
                dataTeste="nova-esforco"
                valor={esforco}
                opcoes={[{ valor: '', rotulo: regra.esforco ? `esforço ${regra.esforco}` : 'esforço padrão' }, ...esforcos.map((n) => ({ valor: n, rotulo: n }))]}
                aoEscolher={(v) => setEsforco(v as '' | Esforco)}
              />
            </div>
          </div>
          <div className="nova-campo">
            <label className="nova-rotulo" htmlFor="nova-pasta">Pasta <span className="nova-nota">vazia = {escolhida?.funcao?.pasta ? 'a da função' : 'a do espaço'}</span></label>
            <div className="nova-par">
              <span className="nova-pasta">
                <Folder size={13} />
                <input id="nova-pasta" data-teste="nova-pasta" value={pasta} title={pasta || pastaPadrao} placeholder={caminhoCurto(pastaPadrao)} onChange={(e) => setPasta(e.target.value)} />
                <button type="button" className="nova-pasta-escolher" data-teste="nova-escolher-pasta" onClick={escolherPasta}>Escolher…</button>
              </span>
            </div>
          </div>
        </div>

        {noTime ? (
          <p className="nova-nota" data-teste="nova-no-time">Entra no time de <b>{noTime.nome}</b>, no mesmo lugar dele (ele recebe a tarefa pela corda).</p>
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
              opcoes={MODOS_DO_CHAT.map((m) => ({ valor: m.modo, rotulo: m.rotulo, descricao: m.descricao, perigo: m.perigo }))}
              aoEscolher={(v) => {
                // a mesma confirmação da barra: "Sem perguntas" não liga sem querer
                if (v === 'bypassPermissions') void confirmarSemPerguntas().then((ok) => ok && setModo(v))
                else setModo(v as ModoDePermissao)
              }}
            />
          </div>
          <span className="nova-espaco" />
          <button type="button" className="chat-botao" data-teste="nova-cancelar" onClick={aoFechar}>Cancelar</button>
          <button type="button" className="chat-botao primario" data-teste="nova-criar" disabled={!escolhida || criando || !espaco || !!criadaSemMensagem} onClick={criar}>{criando ? 'Começando…' : 'Começar conversa'}</button>
        </div>
      </div>
    </Dialogo>
  )
}
