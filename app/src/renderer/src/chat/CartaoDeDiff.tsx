import { useEffect, useMemo, useRef, useState } from 'react'
import { CircleHelp, Maximize2, Menu, Minimize2, Shield } from 'lucide-react'
import type { ModoDePermissao, PedidoDePermissao, RespostaDePermissao } from '../../../shared/chat'
import type { CartaoDePermissao } from '../../../shared/permissaoDoChat'
import { NOTA_PADRAO_DO_DENY } from '../../../shared/chat'
import { realcarLinhas } from '../arquivos/realce'
import { TextoMd } from './Mensagem'
import { botoesDoPedido, ehPedidoDoCodex } from './decisoesDoPedido'
import {
  arquivoDaAcao,
  caminhoCurto,
  linhasDoCartao,
  rotuloDeMaisMenos,
  entradaComRespostas,
  linhasDoDiff,
  passosDoPlano,
  perguntasDe,
  tipoDoPedido,
  tituloDoPedido,
  type LinhaDoDiff
} from './linhaDoTempo'

/** Linhas de diff com as cores do cartão de código (`.codigo-linha.mais/.menos`) e o realce pela extensão do arquivo. */
export function DiffLinhas({ linhas, caminho, altura, teste }: { linhas: LinhaDoDiff[]; caminho: string; altura?: number; teste?: string }) {
  const html = useMemo(() => realcarLinhas(linhas.map((l) => l.texto).join('\n'), caminho), [linhas, caminho])
  return (
    <pre className="codigo-linhas chat-diff rolavel" data-sem-arrasto data-teste={teste ?? 'chat-diff'} style={altura ? { maxHeight: `${altura * 1.45}em` } : undefined}>
      {linhas.map((l, i) => (
        <div key={i} className={`codigo-linha ${l.sinal === '+' ? 'mais' : l.sinal === '-' ? 'menos' : l.sinal === '@' ? 'trecho' : ''}`}>
          <span className="codigo-numero">{l.sinal === ' ' || l.sinal === '@' ? '' : l.sinal}</span>
          <code dangerouslySetInnerHTML={{ __html: html[i] ?? '' }} />
        </div>
      ))}
    </pre>
  )
}

/** Resposta ao pedido: o app SEMPRE manda uma nota no `deny` (nota vazia dá erro 400 da API, E0.4). */
export type AoResponder = (r: RespostaDePermissao) => Promise<boolean> | void

/** G1: depois que um pedido novo aparece, os botões que ACEITAM ficam desligados por este tempo (Enter ou duplo clique do pedido anterior não aceita o que você não viu). */
export const TRAVA_DE_CHEGADA_MS = 400

function usarTravaDeChegada(): boolean {
  const [travado, setTravado] = useState(true)
  useEffect(() => {
    const t = setTimeout(() => setTravado(false), TRAVA_DE_CHEGADA_MS)
    return () => clearTimeout(t)
  }, [])
  return travado
}

const VER_TUDO_ACIMA = 12

/**
 * O pedido de permissão, preso acima da barra de escrita (nunca rola para longe). Aceitar / Rejeitar / Rejeitar com
 * nota. Nenhum atalho aceita sozinho e o cartão não rouba o foco da barra. Só o usuário responde, pela janela.
 * G1: quem desenha este componente põe `key={pedido.id}`: cada pedido nasce com estado, foco e nota zerados, e os botões
 * de aceitar só acordam `TRAVA_DE_CHEGADA_MS` depois. Respondido, nada mais responde por ele (clique repetido).
 */
export function PedidoPreso({ pedido, cartao, posicao, total, modoAtual, aoResponder, pagina }: { pedido: PedidoDePermissao; /** O diff que o principal montou contra o arquivo de hoje (frente B); sem ele, a tela calcula só pelo pedido. */ cartao?: CartaoDePermissao; posicao: number; total: number; modoAtual: ModoDePermissao; aoResponder: AoResponder; pagina: boolean }) {
  const tipo = tipoDoPedido(pedido)
  const [comNota, setComNota] = useState(false)
  const [nota, setNota] = useState('')
  const [tudo, setTudo] = useState(false)
  const [planoInteiro, setPlanoInteiro] = useState(false)
  const travado = usarTravaDeChegada()
  const [enviado, setEnviado] = useState(false)
  const respondeu = useRef(false)
  const trava = travado || enviado
  const resposta: AoResponder = (r) => {
    if (respondeu.current) return
    respondeu.current = true
    setEnviado(true)
    void Promise.resolve(aoResponder(r)).then((ok) => {
      // o principal recusou (pedido já resolvido, erro): devolve os botões
      if (ok === false) {
        respondeu.current = false
        setEnviado(false)
      }
    })
  }
  const linhas = useMemo(() => (cartao && cartao.linhas.length ? linhasDoCartao(cartao.linhas) : linhasDoDiff(pedido.ferramenta, pedido.entrada)), [pedido, cartao])
  const caminho = cartao?.arquivo ?? arquivoDaAcao({ nome: pedido.ferramenta, entrada: pedido.entrada })
  const titulo = cartao && tipo === 'edicao' ? `quer ${pedido.ferramenta === 'Write' ? (cartao.novo ? 'criar' : 'escrever') : 'editar'} ${caminho ? caminhoCurto(caminho) : 'um arquivo'}  ${rotuloDeMaisMenos({ mais: cartao.mais, menos: cartao.menos })}` : tituloDoPedido(pedido)
  const aberto = cartao ? !cartao.recolhido : linhas.length <= VER_TUDO_ACIMA * (pagina ? 2 : 1)
  const plano = tipo === 'plano' ? String(pedido.entrada.plan ?? '') : ''
  const passos = passosDoPlano(plano)
  const tituloDoPlano = passos > 0 ? `Plano pronto · ${passos} ${passos === 1 ? 'passo' : 'passos'}` : 'Plano pronto'
  // L1: a descrição que repete o comando não diz nada
  const comandoTexto = String(pedido.entrada.command ?? '').trim()
  const descricaoTexto = String(pedido.descricao ?? pedido.entrada.description ?? '').trim()
  const descricaoDoComando = descricaoTexto && descricaoTexto !== comandoTexto ? descricaoTexto : ''
  // 1.9.16: os botões vêm das decisões que o motor aceita (Codex); sem a lista (Claude) são os de sempre
  const botoes = botoesDoPedido(pedido.decisoes)
  const responder = (aceitar: boolean, extra: Partial<RespostaDePermissao> = {}): void =>
    void resposta({ id: pedido.id, aceitar, ...(aceitar ? {} : { nota: nota.trim() || NOTA_PADRAO_DO_DENY, ...(comNota && nota.trim() ? { comFala: true } : {}) }), ...extra })

  return (
    <section className={`chat-preso tipo-${tipo}`} data-teste="chat-pedido" data-tipo={tipo} aria-label="Pedido de permissão" role="group">
      <header className="chat-preso-titulo">
        {/* G5: um ícone por tipo. Permissão = escudo (segura o trabalho, âmbar); pergunta = ? e plano = ☰ (cor de destaque). O ⚠ é do perigo. */}
        {tipo === 'pergunta' ? <CircleHelp size={14} className="chat-ico-tipo" /> : tipo === 'plano' ? <Menu size={14} className="chat-ico-tipo" /> : <Shield size={14} className="chat-ico-atencao" />}
        <span>{tipo === 'pergunta' ? titulo : tipo === 'plano' ? tituloDoPlano : `Espera você · ${titulo}`}</span>
        {tipo === 'plano' && (
          <button className="chat-link chat-preso-abrir" data-teste="chat-plano-inteiro" aria-pressed={planoInteiro} onClick={() => setPlanoInteiro((v) => !v)}>
            {planoInteiro ? <Minimize2 size={11} /> : <Maximize2 size={11} />} {planoInteiro ? 'Recolher o plano' : 'Ver o plano inteiro'}
          </button>
        )}
        {total > 1 && <span className="chat-preso-fila">{posicao} de {total}</span>}
      </header>

      {tipo === 'edicao' && linhas.length > 0 && (
        <>
          <DiffLinhas linhas={tudo || aberto ? linhas : linhas.slice(0, VER_TUDO_ACIMA * (pagina ? 2 : 1))} caminho={caminho} altura={pagina ? 24 : 12} teste="chat-pedido-diff" />
          {cartao?.cortado && <span className="chat-dica">arquivo grande: só o começo do diff está à mostra</span>}
          {(!aberto || tudo) && linhas.length > VER_TUDO_ACIMA * (pagina ? 2 : 1) && (
            <button className="chat-link" onClick={() => setTudo((t) => !t)}>
              {tudo ? 'recolher' : `ver as ${linhas.filter((l) => l.sinal !== '@').length} linhas`}
            </button>
          )}
        </>
      )}
      {tipo === 'comando' && (
        <div className="chat-comando">
          <code>{String(pedido.entrada.command ?? '')}</code>
          {descricaoDoComando && <span className="chat-dica">“{descricaoDoComando}”</span>}
        </div>
      )}
      {tipo === 'outro' && <pre className="chat-resumo-entrada">{resumoDaEntrada(pedido.entrada)}</pre>}
      {tipo === 'pergunta' && <Pergunta pedido={pedido} aoResponder={resposta} trava={trava} />}
      {tipo === 'plano' && <Plano pedido={pedido} aoResponder={resposta} pagina={pagina} trava={trava} inteiro={planoInteiro} />}

      {tipo !== 'pergunta' && tipo !== 'plano' && (
        <>
          {comNota ? (
            <div className="chat-nota">
              <label>
                O que ele deve fazer em vez disso?
                <input data-teste="chat-nota" autoFocus value={nota} onChange={(e) => setNota(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && responder(false)} />
              </label>
              <div className="chat-botoes">
                <button className="chat-botao" data-teste="chat-rejeitar-nota" disabled={enviado} onClick={() => responder(false)}>Rejeitar e mandar a nota</button>
                <button className="chat-link" onClick={() => setComNota(false)}>Cancelar</button>
              </div>
            </div>
          ) : (
            <div className="chat-botoes">
              {botoes.aceitar && <button className="chat-botao primario" data-teste="chat-aceitar" disabled={trava} onClick={() => responder(true)}>Aceitar</button>}
              <button className="chat-botao" data-teste="chat-rejeitar" disabled={enviado} onClick={() => responder(false)}>Rejeitar</button>
              <button className="chat-link" data-teste="chat-rejeitar-com-nota" onClick={() => setComNota(true)}>Rejeitar com nota…</button>
              {/* L2: sempre texto, à direita, e diz que muda o modo */}
              {botoes.aceitarSempre && (ehPedidoDoCodex(pedido.decisoes) ? tipo === 'edicao' || tipo === 'comando' : tipo === 'edicao') && (cartao?.sugereAceitarEdicoes ?? true) && modoAtual !== 'acceptEdits' && modoAtual !== 'bypassPermissions' && (
                <button className="chat-botao chat-aceitar-sempre" data-teste="chat-aceitar-sempre" disabled={trava} title="Muda o modo desta conversa para “Aceitar edições”" onClick={() => responder(true, { modo: 'acceptEdits' })}>
                  Aceitar e não perguntar mais (muda para Aceitar edições)
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

function resumoDaEntrada(entrada: Record<string, unknown>): string {
  const texto = JSON.stringify(entrada, null, 1) ?? ''
  const linhas = texto.split('\n')
  return linhas.length > 3 ? `${linhas.slice(0, 3).join('\n')}\n…` : texto
}

/** `AskUserQuestion`: opções como botões de escolha (ou caixas, se aceita várias), mais "Outra". Responde com `answers`. */
function Pergunta({ pedido, aoResponder, trava }: { pedido: PedidoDePermissao; aoResponder: AoResponder; trava: boolean }) {
  const perguntas = useMemo(() => perguntasDe(pedido.entrada), [pedido])
  const [escolhas, setEscolhas] = useState<Record<string, string[]>>({})
  const [outras, setOutras] = useState<Record<string, string>>({})
  const marcar = (p: string, rotulo: string, varias: boolean): void =>
    setEscolhas((e) => {
      const atual = e[p] ?? []
      const novo = varias ? (atual.includes(rotulo) ? atual.filter((x) => x !== rotulo) : [...atual, rotulo]) : [rotulo]
      return { ...e, [p]: novo }
    })
  const respostas = (): Record<string, string> =>
    Object.fromEntries(perguntas.map((q) => [q.pergunta, [...(escolhas[q.pergunta] ?? []), ...(outras[q.pergunta]?.trim() ? [outras[q.pergunta].trim()] : [])].join(', ')]))
  const completa = perguntas.every((q) => (escolhas[q.pergunta]?.length ?? 0) > 0 || !!outras[q.pergunta]?.trim())
  return (
    <div className="chat-pergunta" data-teste="chat-pergunta">
      {perguntas.map((q, qi) => (
        <fieldset key={q.pergunta}>
          <legend>{q.pergunta}</legend>
          {q.opcoes.map((o) => (
            <label key={o.rotulo} className="chat-opcao" title={o.descricao}>
              <input type={q.varias ? 'checkbox' : 'radio'} name={`${pedido.id}-${qi}`} checked={(escolhas[q.pergunta] ?? []).includes(o.rotulo)} onChange={() => marcar(q.pergunta, o.rotulo, q.varias)} />
              <span>{o.rotulo}</span>
              {o.descricao && <span className="chat-dica"> — {o.descricao}</span>}
            </label>
          ))}
          <label className="chat-opcao chat-opcao-outra">
            <span>Outra:</span>
            <input className="chat-outra" value={outras[q.pergunta] ?? ''} onChange={(e) => setOutras((o) => ({ ...o, [q.pergunta]: e.target.value }))} />
          </label>
        </fieldset>
      ))}
      {perguntas.length === 0 && <p className="chat-dica">O Claude fez uma pergunta que o Orkester não soube desenhar. Rejeite e responda pela barra.</p>}
      <div className="chat-botoes">
        <button className={`chat-botao${completa ? ' primario' : ''}`} data-teste="chat-responder" disabled={!completa || trava} onClick={() => aoResponder({ id: pedido.id, aceitar: true, entradaNova: entradaComRespostas(pedido.entrada, respostas()) })}>
          Responder
        </button>
        {!completa && perguntas.length > 0 && <span className="chat-dica">Escolha uma opção</span>}
        <button className="chat-link" onClick={() => aoResponder({ id: pedido.id, aceitar: false, nota: 'O usuário preferiu não responder agora.' })}>
          Não responder
        </button>
      </div>
    </div>
  )
}

/** `ExitPlanMode`: o plano em Markdown e os três caminhos da CLI (aprovar no Auto, aprovar perguntando, continuar planejando). */
function Plano({ pedido, aoResponder, pagina, trava, inteiro }: { pedido: PedidoDePermissao; aoResponder: AoResponder; pagina: boolean; trava: boolean; /** "Ver o plano inteiro": a caixa cresce até o que a conversa deixa (o cartão rola por fora). */ inteiro: boolean }) {
  const plano = String(pedido.entrada.plan ?? '')
  const [continuar, setContinuar] = useState(false)
  const [nota, setNota] = useState('')
  return (
    <div className="chat-plano" data-teste="chat-plano">
      <div className="chat-plano-texto rolavel" data-sem-arrasto style={{ maxHeight: inteiro ? 'none' : pagina ? '50vh' : '16em' }}>
        <TextoMd texto={plano || '(o plano veio vazio)'} />
      </div>
      {continuar ? (
        <div className="chat-nota">
          <label>
            O que mudar no plano?
            <input autoFocus value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>
          <div className="chat-botoes">
            <button className="chat-botao" onClick={() => aoResponder({ id: pedido.id, aceitar: false, nota: nota.trim() || 'Continue planejando.', ...(nota.trim() ? { comFala: true } : {}) })}>Continuar planejando</button>
            <button className="chat-link" onClick={() => setContinuar(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="chat-botoes">
          <button className="chat-botao primario" data-teste="chat-plano-auto" disabled={trava} onClick={() => aoResponder({ id: pedido.id, aceitar: true, modo: 'auto' })}>Aprovar · seguir no Auto</button>
          <button className="chat-botao" data-teste="chat-plano-perguntar" disabled={trava} onClick={() => aoResponder({ id: pedido.id, aceitar: true, modo: 'default' })}>Aprovar · perguntar antes de editar</button>
          <button className="chat-link" onClick={() => setContinuar(true)}>Continuar planejando…</button>
        </div>
      )}
    </div>
  )
}

