// 1.9.16 (frente C): a parte pura do `FotoOuSigla` (a prova roda no Node).
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { matizDe, siglaDe } from '../paginas/chat/avatar.ts'

/** O endereço que a janela usa para mostrar a foto (servido pelo principal; só nome de foto passa). */
export const urlDaFoto = (foto: string): string => `ork-imagem://funcoes/${encodeURIComponent(foto)}`

/** O arquivo de foto de uma função, achada pelo id ou pelo nome (sem diferenciar maiúscula). Sem função ou sem foto: undefined. */
export function fotoDaFuncao(funcoes: ReadonlyArray<{ id: string; nome: string; foto?: string }> | undefined, idOuNome: string | undefined): string | undefined {
  if (!idOuNome || !funcoes) return undefined
  const nome = idOuNome.trim().toLowerCase()
  return (funcoes.find((f) => f.id === idOuNome) ?? funcoes.find((f) => f.nome.trim().toLowerCase() === nome))?.foto
}

export interface DadosDaFoto {
  /** Endereço da foto, ou null quando é a sigla que aparece. */
  url: string | null
  sigla: string
  matiz: number
}

/** O que mostrar: a foto (se há e não falhou) ou a sigla com a cor. `sigla` e `matiz` de fora (da lista do chat) valem sobre os de hoje. */
export function dadosDaFoto(entrada: { foto?: string; nome: string; sigla?: string; matiz?: number; falhou?: boolean }): DadosDaFoto {
  const temFoto = !!entrada.foto && !entrada.falhou
  return {
    url: temFoto ? urlDaFoto(entrada.foto!) : null,
    sigla: entrada.sigla ?? siglaDe(entrada.nome),
    matiz: entrada.matiz ?? matizDe(entrada.nome)
  }
}
