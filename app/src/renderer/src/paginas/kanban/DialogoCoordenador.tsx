import { useState } from 'react'
import { Dialogo } from '../../ui/Dialogo'
import { FRASE_DO_COORDENADOR } from './filtros'

// ⋯ do Kanban › "Coordenador do espaço…" (1.9.8b): `nenhum` ou uma das funções. Opcional: o espaço novo nasce sem, e o
// kanban funciona inteiro com o "Entregar a…". Quem grava é o principal (`kanban.coordenador`), que cria a coluna
// `→ <Função>` se faltar e couber; tirar o coordenador não apaga a coluna.

interface Props {
  /** A função de agora; null = nenhum. */
  atual: string | null
  /** As escolhas (as funções guardadas e a de agora). */
  funcoes: readonly string[]
  /** Grava; devolve o erro, ou null. */
  aoSalvar: (funcao: string | null) => Promise<string | null>
  aoFechar: () => void
}

const NENHUM = ''

export function DialogoCoordenador({ atual, funcoes, aoSalvar, aoFechar }: Props) {
  const [escolha, setEscolha] = useState(atual ?? NENHUM)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const salvar = async (): Promise<void> => {
    if ((escolha || null) === atual) return aoFechar()
    setSalvando(true)
    const falhou = await aoSalvar(escolha || null)
    setSalvando(false)
    if (falhou) setErro(falhou)
    else aoFechar()
  }
  const opcao = (valor: string, rotulo: string) => (
    <label key={valor || '--nenhum--'} className="kanban-coordenador-opcao">
      <input type="radio" name="coordenador" value={valor} checked={escolha === valor} onChange={() => setEscolha(valor)} />
      <span>{rotulo}</span>
    </label>
  )
  return (
    <Dialogo titulo="Coordenador do espaço" aoFechar={aoFechar}>
      <p className="dialogo-texto">{FRASE_DO_COORDENADOR}</p>
      <div className="kanban-coordenador-lista" role="radiogroup" aria-label="Coordenador do espaço" data-dialogo="coordenador">
        {opcao(NENHUM, 'nenhum')}
        {funcoes.map((f) => opcao(f, f))}
      </div>
      {!funcoes.length && <p className="dialogo-texto suave">Nenhuma função guardada ainda: crie uma na página Agentes › Funções.</p>}
      {erro && (
        <p className="dialogo-texto erro" role="alert">
          {erro}
        </p>
      )}
      <div className="dialogo-acoes">
        <button onClick={aoFechar}>Cancelar</button>
        <button className="primario" disabled={salvando} data-acao="salvar-coordenador" onClick={() => void salvar()}>
          Salvar
        </button>
      </div>
    </Dialogo>
  )
}
