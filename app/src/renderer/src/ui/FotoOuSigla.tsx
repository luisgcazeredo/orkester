import { useEffect, useState } from 'react'
import '../estilos/foto.css'
import { dadosDaFoto } from './fotoDaFuncao'

/**
 * 1.9.16 (frente C): o rosto de uma função. Com foto, mostra a foto redonda; sem foto (ou se o arquivo sumiu), a sigla com a cor
 * de sempre. Quem usa só passa o que já tem na mão:
 *
 *   <FotoOuSigla foto={funcao?.foto} nome={funcao?.nome ?? titulo} tamanho={30} />
 *
 * - `foto`: `Funcao.foto` (nome do arquivo). Vazio: sigla. Achar a função: `fotoDaFuncao(funcoes, idOuNome)` de `./fotoDaFuncao`.
 * - `nome`: de onde vêm a sigla e a cor quando não há foto.
 * - `tamanho`: o lado em px (padrão 28). A foto é 128×128, serve até ~64 px nítida.
 * - `sigla` e `matiz` (opcionais): a sigla e a cor que a lista já calculou (`avataresDe`), para a mesma conversa ter a mesma
 *   sigla em todo lugar. Sem eles, vêm do `nome`.
 * - `className` (opcional): classe extra, para o lugar posicionar. Ocupa `tamanho`×`tamanho`, não encolhe.
 */
export interface PropsFotoOuSigla {
  foto?: string
  nome: string
  tamanho?: number
  sigla?: string
  matiz?: number
  className?: string
  /** Texto ao passar o mouse. Sem ele, o próprio nome (e a imagem fica fora da leitura de tela: o nome já está ao lado). */
  titulo?: string
}

export function FotoOuSigla({ foto, nome, tamanho = 28, sigla, matiz, className, titulo }: PropsFotoOuSigla) {
  const [falhou, setFalhou] = useState(false)
  // trocou a foto: tenta de novo
  useEffect(() => setFalhou(false), [foto])
  const d = dadosDaFoto({ foto, nome, sigla, matiz, falhou })
  return (
    <span
      className={`foto-ou-sigla${d.url ? ' com-foto' : ' so-sigla'}${className ? ` ${className}` : ''}`}
      style={{ width: tamanho, height: tamanho, ['--matiz' as string]: d.matiz, fontSize: Math.max(9, Math.round(tamanho * 0.38)) }}
      title={titulo ?? nome}
      aria-hidden="true"
    >
      {d.url ? <img src={d.url} alt="" width={tamanho} height={tamanho} draggable={false} onError={() => setFalhou(true)} /> : d.sigla}
    </span>
  )
}
