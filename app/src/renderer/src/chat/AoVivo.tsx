import { useMemo } from 'react'
import { ChevronUp, Loader } from 'lucide-react'
import { realcarLinhas } from '../arquivos/realce'
import { nomeDoArquivo, type AoVivo as DadosAoVivo } from './linhaDoTempo'
import { definirCodigoAoVivo, usarCodigoAoVivo } from './preferencias'

/**
 * O código sendo escrito ao vivo, numa janela de ALTURA FIXA (8 linhas no cartão, 14 na página): ela não cresce, então a
 * conversa não pula; mostra o fim do texto, com número de linha, realce e o cursor. Só enquanto ele escreve; depois vira a
 * linha "Editou x +N −M" (ou o pedido de permissão).
 */
export function AoVivo({ vivo, linhasDaJanela }: { vivo: DadosAoVivo; linhasDaJanela: number }) {
  // Configurações › Chat › "Mostrar o código sendo escrito" (padrão ligado); o botão da linha mexe na mesma escolha
  const ligado = usarCodigoAoVivo()
  const alternar = (): void => definirCodigoAoVivo(!ligado)
  const texto = vivo.conteudo ?? vivo.comando ?? ''
  const todas = useMemo(() => (texto ? texto.replace(/\r\n/g, '\n').split('\n') : []), [texto])
  const inicio = Math.max(0, todas.length - linhasDaJanela)
  const visiveis = todas.slice(inicio)
  // o realce é só das linhas visíveis (o texto todo, cada vez que chega um pedaço, ficaria caro)
  const html = useMemo(() => realcarLinhas(visiveis.join('\n'), vivo.arquivo ?? 'comando.sh'), [visiveis, vivo.arquivo])
  const nome = vivo.arquivo ? nomeDoArquivo(vivo.arquivo) : vivo.nome
  const trocando = vivo.antigo ? contar(vivo.antigo) : 0
  return (
    <div className="chat-aovivo" data-teste="chat-ao-vivo">
      <div className="chat-aovivo-topo">
        <Loader size={11} className="chat-giro" />
        <span className="chat-aovivo-titulo">
          {vivo.nome === 'Edit' || vivo.nome === 'MultiEdit' ? `Editando ${nome}${trocando ? ` · trocando ${trocando} linhas` : ''}` : `Escrevendo ${nome}`}{ligado ? ` · ${todas.length} linhas` : '…'}
        </span>
        <button className="chat-link pequeno" data-teste="chat-ao-vivo-recolher" onClick={alternar} title="Mostrar ou esconder o código sendo escrito">
          {ligado ? (
            <>
              <ChevronUp size={11} /> recolher
            </>
          ) : (
            'mostrar'
          )}
        </button>
      </div>
      {ligado && (
        <pre className="codigo-linhas chat-aovivo-janela" data-sem-arrasto style={{ height: `${linhasDaJanela * 1.45}em` }} aria-label="Código sendo escrito">
          {visiveis.map((_, i) => (
            <div key={inicio + i} className="codigo-linha">
              <span className="codigo-numero">{inicio + i + 1}</span>
              <code>
                <span dangerouslySetInnerHTML={{ __html: html[i] ?? '' }} />
                {i === visiveis.length - 1 && <span className="chat-cursor">▌</span>}
              </code>
            </div>
          ))}
          {visiveis.length === 0 && (
            <div className="codigo-linha">
              <span className="codigo-numero">1</span>
              <code>
                <span className="chat-cursor">▌</span>
              </code>
            </div>
          )}
        </pre>
      )}
    </div>
  )
}

const contar = (t: string): number => (t ? t.replace(/\r\n/g, '\n').split('\n').length : 0)
