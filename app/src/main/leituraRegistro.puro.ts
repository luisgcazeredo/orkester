import type { LinhaDoRegistro } from '../shared/linhaDoTime'

export interface CacheDeRegistro { ate: number; linhas: LinhaDoRegistro[] }

/** Junta apenas linhas JSONL completas; o resto fica pendente para a próxima leitura. */
export function acrescentarRegistro(cache: CacheDeRegistro | undefined, inicio: number, texto: string): CacheDeRegistro | undefined {
  const fim = texto.lastIndexOf('\n')
  if (fim < 0) return inicio === 0 ? { ate: 0, linhas: [] } : cache
  const novas = texto.slice(0, fim).split('\n').flatMap((linha) => { try { return linha ? [JSON.parse(linha) as LinhaDoRegistro] : [] } catch { return [] } })
  return { ate: inicio + Buffer.byteLength(texto.slice(0, fim + 1)), linhas: inicio > 0 ? [...(cache?.linhas ?? []), ...novas] : novas }
}

export function lerTodosSeguros<T>(caminhos: readonly string[], ler: (caminho: string) => readonly T[]): T[] {
  return caminhos.flatMap((caminho) => { try { return ler(caminho) } catch { return [] } })
}
