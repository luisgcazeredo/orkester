import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { antesDeTrocarPasta, manterPastaDoEspacoAberto, trocarPastaDoEspaco } from '../estado/espacos'
import { usarLoja } from '../estado/loja'
import { recusaDaTroca } from '../../../shared/trocarPasta'
import { Dialogo } from './Dialogo'
import { avisar } from './Perguntas'

// Esc ou clique fora: some até a próxima abertura do app, sem apagar a marca (a pessoa não respondeu).
const deixadosParaDepois = new Set<string>()

/**
 * 1ª abertura (1.9.9): o espaço que nasceu numa instalação nova tem a marca `escolherPasta`. Pergunta onde fica o
 * projeto; as duas saídas apagam a marca, e a pergunta não volta. Espaço sem a marca: nada aparece.
 */
export function DialogoPasta() {
  const espaco = usarLoja((e) => e.espaco)
  const [, atualizar] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  if (!espaco?.escolherPasta || deixadosParaDepois.has(espaco.id)) return null
  const id = espaco.id

  async function escolher(): Promise<void> {
    setOcupado(true)
    try {
      // espaço com andares não troca de pasta: diz já, antes de abrir o seletor (o `Usar` continua valendo)
      const recusa = recusaDaTroca(await antesDeTrocarPasta(id))
      if (recusa) return await avisar('Trocar a pasta', recusa)
      const nova = await window.ork.dados.escolherPasta()
      if (nova) await trocarPastaDoEspaco(id, nova)
    } finally {
      setOcupado(false)
    }
  }

  async function usarAtual(): Promise<void> {
    setOcupado(true)
    try {
      await manterPastaDoEspacoAberto()
    } finally {
      setOcupado(false)
    }
  }

  return (
    <Dialogo
      titulo="Onde fica o seu projeto?"
      aoFechar={() => {
        deixadosParaDepois.add(id)
        atualizar((n) => n + 1)
      }}
    >
      <p className="dialogo-texto suave" data-dialogo-pasta>
        Os terminais deste espaço abrem nessa pasta, e os Arquivos começam por ela. Dá para trocar depois em{' '}
        <strong>Trocar a pasta…</strong>, no menu do espaço.
      </p>
      <div className="dialogo-acoes dialogo-pasta-acoes">
        <button disabled={ocupado} onClick={() => void usarAtual()} title={`${espaco.pasta} (a sua pasta pessoal)`}>
          Usar a minha pasta:{' '}
          <span className="dialogo-pasta-caminho">
            <bdi>{espaco.pasta}</bdi>
          </span>
        </button>
        <button className="primario" disabled={ocupado} autoFocus onClick={() => void escolher()}>
          <FolderOpen size={14} />
          Escolher pasta…
        </button>
      </div>
    </Dialogo>
  )
}
