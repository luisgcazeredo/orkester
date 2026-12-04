import { useEffect, useMemo, useRef, useState } from 'react'
import { Dialogo } from '../../ui/Dialogo'
import { MODELOS_PADRAO, esforcosDoMotor, type Esforco } from '../../../../shared/modelos'
import { PERMISSOES_DO_AUTO, type OpcoesDoAuto, type PermissaoDoAuto, type ResultadoDoAuto } from '../../../../shared/kanbanAuto'
import { type ConfiancaDoRepositorio, ROTULO_DA_PERMISSAO, codexVaiPerguntar, funcaoSugeridaParaDecidir, opcoesDoFormulario, pedeConfiarNoRepositorio, permissaoValida, permissoesDoMotor, temEsforco } from './auto'

// "Rodar sozinha" (1.9.11): o formulário que abre ao soltar uma tarefa na coluna Auto. A tarefa entra na fila e roda quando
// chegar a vez. Padrões: Claude, sem função, modelo e esforço do motor, permissão "auto" (decisão do Luís, 04/12), andar
// novo se a pasta do espaço é git (senão, a pasta do espaço) e dúvidas para você. "Sem perguntas" só no andar novo, com
// aviso vermelho. Nenhuma função é obrigatória: o Auto funciona com qualquer kanban.

/**
 * "Confiar no repositório deste espaço" (OK único: o Claude pergunta pela RAIZ do repositório, mesmo num andar): o canal é
 * `kanbanAuto.confiancaDoRepositorio` (raiz + já é confiável?) e `kanbanAuto.confiarNoRepositorio` (grava).
 */

interface Props {
  numero: number
  titulo: string
  espacoId: string
  /** As funções guardadas (nomes). */
  funcoes: readonly string[]
  /** Manda para a fila; o resultado traz o erro da recusa (função que não existe, tarefa que não pode entrar…). */
  aoRodar: (opcoes: OpcoesDoAuto) => Promise<ResultadoDoAuto>
  aoFechar: () => void
}

type Motor = 'claude' | 'codex'

export function DialogoRodarSozinha({ numero, titulo, espacoId, funcoes, aoRodar, aoFechar }: Props) {
  const [agente, setAgente] = useState<Motor>('claude')
  const [funcao, setFuncao] = useState('')
  const [modelo, setModelo] = useState('')
  const [esforco, setEsforco] = useState('')
  const [permissao, setPermissao] = useState<PermissaoDoAuto>('auto')
  // `null` até saber se a pasta é git: sem git não há andar novo
  const [ehGit, setEhGit] = useState<boolean | null>(null)
  const [onde, setOnde] = useState<OpcoesDoAuto['onde']>('espaco')
  const [usarDecisor, setUsarDecisor] = useState(false)
  const [decisor, setDecisor] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  // null = não sei (sem o canal, ou ainda lendo): a caixa não aparece
  const [confianca, setConfianca] = useState<ConfiancaDoRepositorio | null>(null)
  const [confiar, setConfiar] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)

  // Tab preso no modal: no último campo volta ao primeiro, Shift+Tab no primeiro vai ao último; foco fora dele entra de volta
  useEffect(() => {
    const dialogo = raiz.current?.closest<HTMLElement>('.dialogo')
    if (!dialogo) return
    const focaveis = (): HTMLElement[] =>
      [...dialogo.querySelectorAll<HTMLElement>('button, input, select, textarea, [href], [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !(el as HTMLInputElement).disabled && el.getClientRects().length > 0
      )
    if (!dialogo.contains(document.activeElement)) focaveis()[0]?.focus()
    const tecla = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab') return
      const f = focaveis()
      if (!f.length) return e.preventDefault()
      const atual = document.activeElement as HTMLElement | null
      const dentro = !!atual && dialogo.contains(atual)
      const i = dentro ? f.indexOf(atual) : -1
      if (e.shiftKey && i <= 0) (e.preventDefault(), f[f.length - 1].focus())
      else if (!e.shiftKey && (i === f.length - 1 || !dentro)) (e.preventDefault(), f[0].focus())
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [])

  useEffect(() => {
    let vivo = true
    window.ork.andares.situacaoGit(espacoId).then(
      (s) => {
        if (!vivo) return
        setEhGit(s.repositorio)
        if (s.repositorio) setOnde('andar')
      },
      () => vivo && setEhGit(false)
    )
    return () => {
      vivo = false
    }
  }, [espacoId])

  useEffect(() => {
    let vivo = true
    window.ork.kanbanAuto.confiancaDoRepositorio(espacoId).then((v) => vivo && setConfianca(v), () => {})
    return () => {
      vivo = false
    }
  }, [espacoId])

  const sugerida = useMemo(() => funcaoSugeridaParaDecidir(funcoes), [funcoes])
  const modelos = MODELOS_PADRAO[agente]
  const comEsforco = temEsforco(agente)
  const esforcos: Esforco[] = esforcosDoMotor(agente, modelo || undefined, MODELOS_PADRAO)

  const trocarOnde = (novo: OpcoesDoAuto['onde']): void => {
    setOnde(novo)
    setPermissao((p) => permissaoValida(p, agente, novo))
  }
  const trocarMotor = (novo: Motor): void => {
    setAgente(novo)
    setModelo('')
    setEsforco('')
    setPermissao((p) => permissaoValida(p, novo, onde))
  }

  const rodar = async (): Promise<void> => {
    if (enviando) return
    if (usarDecisor && !decisor) return setErro('Escolha a função do decisor, ou volte para "você".')
    setEnviando(true)
    setErro(null)
    let r: ResultadoDoAuto
    try {
      // o OK único: grava a confiança da raiz do repositório antes de pôr na fila; se falhar, nada entra
      if (confiar && pedeConfiarNoRepositorio(agente, onde, confianca)) {
        const c = await window.ork.kanbanAuto.confiarNoRepositorio(espacoId)
        if (!c.ok) {
          setEnviando(false)
          return setErro(c.erro)
        }
        setConfianca((c) => (c ? { ...c, confiavel: true } : c))
      }
      r = await aoRodar(opcoesDoFormulario({ agente, funcao, modelo, esforco, permissao, onde, decisor: usarDecisor ? decisor : '' }))
    } catch (e) {
      r = { ok: false, erro: e instanceof Error ? e.message : String(e) }
    }
    setEnviando(false)
    if (r.ok) aoFechar()
    else setErro(r.erro)
  }

  return (
    <Dialogo titulo="Rodar sozinha" aoFechar={aoFechar}>
      <div className="kanban-auto-form" data-dialogo="rodar-sozinha" ref={raiz}>
        <p className="dialogo-texto">
          <strong>
            #{numero} {titulo}
          </strong>
          <br />
          Entra na fila e roda na vez, mesmo com a janela fechada. Ao entregar vai para Revisão, nunca sozinha para Feito.
        </p>

        {pedeConfiarNoRepositorio(agente, onde, confianca) && (
          <label className="kanban-auto-campo kanban-auto-marcar" data-campo="confiar-no-repositorio">
            <span>
              <input type="checkbox" checked={confiar} onChange={(e) => setConfiar(e.target.checked)} /> Confiar no repositório deste espaço ({confianca?.raiz})
            </span>
            <span className="suave">Igual a responder Sim no Claude; grava uma linha no ~/.claude.json. Sem isso o Claude pergunta se confia no repositório, e a tarefa fica esperando você.</span>
          </label>
        )}
        {agente === 'claude' && onde === 'andar' && confianca?.raiz && confianca.confiavel && (
          <p className="dialogo-texto suave" data-campo="confianca-ok">O repositório deste espaço já é confiável para o Claude.</p>
        )}
        <div className="kanban-auto-campo" role="radiogroup" aria-label="Agente">
          <span>Agente</span>
          {(['claude', 'codex'] as const).map((m) => (
            <label key={m} className="kanban-coordenador-opcao">
              <input type="radio" name="auto-agente" value={m} data-campo="agente" checked={agente === m} onChange={() => trocarMotor(m)} />
              <span>{m === 'claude' ? 'Claude' : 'Codex'}</span>
            </label>
          ))}
        </div>

        <label className="kanban-auto-campo">
          <span>Função (opcional)</span>
          <select value={funcao} data-campo="funcao" onChange={(e) => setFuncao(e.target.value)}>
            <option value="">nenhuma</option>
            {funcoes.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </label>

        <div className="kanban-auto-dupla">
          <label className="kanban-auto-campo">
            <span>Modelo</span>
            <select value={modelos.some((m) => m.id === modelo) ? modelo : ''} data-campo="modelo" onChange={(e) => (setModelo(e.target.value), setEsforco(''))}>
              <option value="">padrão do motor</option>
              {modelos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome ?? m.id}
                </option>
              ))}
            </select>
          </label>
          {comEsforco && (
          <label className="kanban-auto-campo">
            <span>Esforço</span>
            <select value={esforco} data-campo="esforco" onChange={(e) => setEsforco(e.target.value)}>
              <option value="">padrão</option>
              {esforcos.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
          )}
        </div>

        <div className="kanban-auto-campo" role="radiogroup" aria-label="Dúvidas vão para">
          <span>Dúvidas vão para</span>
          <label className="kanban-coordenador-opcao">
            <input type="radio" name="auto-duvidas" value="usuario" data-campo="duvidas" checked={!usarDecisor} onChange={() => setUsarDecisor(false)} />
            <span>você</span>
          </label>
          <label className="kanban-coordenador-opcao">
            <input type="radio" name="auto-duvidas" value="funcao" data-campo="duvidas" checked={usarDecisor} disabled={!funcoes.length} onChange={() => setUsarDecisor(true)} />
            <span>um agente com a função</span>
            <select value={decisor} data-campo="decisor" disabled={!usarDecisor} aria-label="Função do decisor" onChange={(e) => setDecisor(e.target.value)}>
              <option value="">escolha…</option>
              {funcoes.map((f) => (
                <option key={f} value={f}>
                  {f}
                  {f === sugerida ? ' (sugerida)' : ''}
                </option>
              ))}
            </select>
          </label>
          <p className="dialogo-texto suave">O decisor responde só o técnico que dá para desfazer; pedido de permissão da CLI sempre espera você.</p>
        </div>

        <div className="kanban-auto-campo" role="radiogroup" aria-label="Onde roda">
          <span>Onde</span>
          <label className="kanban-coordenador-opcao">
            <input type="radio" name="auto-onde" value="andar" data-campo="onde" checked={onde === 'andar'} disabled={!ehGit} onChange={() => trocarOnde('andar')} />
            <span>andar novo (cópia de trabalho com ramo próprio)</span>
          </label>
          <label className="kanban-coordenador-opcao">
            <input type="radio" name="auto-onde" value="espaco" data-campo="onde" checked={onde === 'espaco'} onChange={() => trocarOnde('espaco')} />
            <span>pasta do espaço</span>
          </label>
          {ehGit === false && <p className="dialogo-texto suave">A pasta deste espaço não é um repositório git, então o andar novo não está disponível.</p>}
        </div>

        <label className="kanban-auto-campo">
          <span>Permissão</span>
          <select value={permissao} data-campo="permissao" onChange={(e) => setPermissao(e.target.value as PermissaoDoAuto)}>
            {PERMISSOES_DO_AUTO.filter((p) => permissoesDoMotor(agente).includes(p)).map((p) => (
              <option key={p} value={p} disabled={p === 'sem-perguntas' && onde !== 'andar'}>
                {ROTULO_DA_PERMISSAO[p]}
                {p === 'sem-perguntas' && onde !== 'andar' ? ' — só no andar novo' : ''}
              </option>
            ))}
          </select>
        </label>
        {permissao === 'sem-perguntas' && (
          <p className="kanban-auto-perigo" role="alert" data-aviso="sem-perguntas">
            Sem perguntas: o agente faz tudo o que quiser nessa cópia de trabalho, sem pedir aprovação. Use só em tarefa que você aceitaria desfazer.
          </p>
        )}

        {codexVaiPerguntar(agente, onde) && (
          <p className="dialogo-texto suave" data-aviso="codex-pergunta">
            O Codex num andar novo pergunta se confia na pasta: a tarefa fica "espera você" até você responder no cartão.
          </p>
        )}

        {erro && (
          <p className="dialogo-texto erro" role="alert" data-erro-auto>
            {erro}
          </p>
        )}
      </div>
      <div className="dialogo-acoes">
        <button onClick={aoFechar}>Cancelar</button>
        <button className="primario" disabled={enviando || ehGit === null} data-acao="auto-rodar" onClick={() => void rodar()}>
          {enviando ? 'Pondo na fila…' : 'Pôr na fila'}
        </button>
      </div>
    </Dialogo>
  )
}
