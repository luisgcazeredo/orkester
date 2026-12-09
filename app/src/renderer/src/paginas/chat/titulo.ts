import type { Funcao, NoTerminal } from '../../../../shared/modelo'
import { tituloDaConversa as formatarTitulo } from '../../../../shared/planos'
import { notaDeRejeicao } from '../../chat/linhaDoTempo'
import type { VistaDaConversa } from '../../chat/usarChat'
import { primeiraMensagemSua } from './secoes'

// O título da conversa, um só para a lista, o cabeçalho e a placa do Quadro: o renomeado; senão o começo da 1ª mensagem
// SUA (sem o prompt da função e sem as falas de outros agentes); senão o nome do agente.

// Varrer as entradas de todas as conversas a cada aviso custava caro: o resultado fica guardado por lista de entradas
// (a lista é nova quando algo muda) e por quem pergunta.
const guardado = new WeakMap<object, { chave: string; titulo: string }>()

export function tituloDe(no: NoTerminal, vista: VistaDaConversa | undefined, funcoes: readonly Funcao[]): string {
  if (no.titulo?.trim()) return no.titulo.trim()
  const entradas = vista?.modelo.entradas
  const prompt = no.funcao ? funcoes.find((f) => f.nome === no.funcao)?.prompt : undefined
  const chave = `${no.nome}\u0001${no.funcao ?? ''}\u0001${prompt ?? ''}`
  const antes = entradas ? guardado.get(entradas) : undefined
  if (antes && antes.chave === chave) return antes.titulo
  const falas = (entradas ?? []).flatMap((e) => (e.tipo === 'usuario' && !e.de && !e.para && !notaDeRejeicao(e.texto) ? [e.texto] : []))
  const titulo = formatarTitulo(no, primeiraMensagemSua(falas, prompt))
  if (entradas) guardado.set(entradas, { chave, titulo })
  return titulo
}
