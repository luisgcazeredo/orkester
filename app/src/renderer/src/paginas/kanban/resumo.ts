// Textos curtos do cartão do kanban (1.9.11, P1/P5/P12). Puro (sem DOM, sem React): a `resumo.prova` roda no Node.

// @ts-expect-error o Node roda TypeScript direto e exige a extensão
import { ROTULO, descricaoSoCaminho, ehCaminho, semMarkdown, semRotulo } from '../../../../shared/textoDaTarefa.ts'

// (1.9.12) `ehCaminho` e `descricaoSoCaminho` moraram aqui; agora são de shared/textoDaTarefa.ts (o principal as usa).
export { descricaoSoCaminho, ehCaminho }

/**
 * A frase que o cartão mostra (P1): 1º parágrafo, sem Markdown, sem o rótulo do começo, cortada no fim da 1ª frase ou
 * no próximo rótulo; se o que sobra é só caminho ou link, vazio. Sem limite de tamanho aqui (o CSS corta em 2 linhas),
 * mas nunca passa de `max` letras.
 */
export function resumoDaDescricao(descricao: string, max = 160): string {
  const paragrafo = descricao.replace(/\r/g, '').trim().split(/\n\s*\n/)[0] ?? ''
  const linhas = paragrafo.split('\n').map(semMarkdown).filter(Boolean)
  if (!linhas.length) return ''
  const partes: string[] = [semRotulo(linhas[0])]
  for (const l of linhas.slice(1)) {
    if (ROTULO.test(l)) break // o próximo rótulo (Por quê:, Pronto quando:) fecha o resumo
    partes.push(l)
  }
  const texto = partes.join(' ').replace(/\s+/g, ' ').trim()
  if (!texto || ehCaminho(texto)) return ''
  const fim = /[.!?](?=\s|$)/.exec(texto)
  const frase = fim ? texto.slice(0, fim.index + 1) : texto
  return frase.length > max ? `${frase.slice(0, max - 1).trimEnd()}…` : frase
}

/** "há 5 min", "há 2 h", "há 3 d" (P5); menos de 1 minuto, "agora". */
export function haQuanto(desde: number, agora: number): string {
  const min = Math.floor(Math.max(0, agora - desde) / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `há ${h} h`
  return `há ${Math.floor(h / 24)} d`
}

/** As etiquetas do cartão (P4): sem a que é igual à pasta (sem caixa nem acento), até `max` e o resto em `mais`. */
export function etiquetasDoCartao(etiquetas: readonly string[], pasta: string | undefined, max = 2): { mostrar: string[]; mais: number } {
  const chave = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR').trim()
  const p = pasta ? chave(pasta) : null
  const todas = etiquetas.filter((e) => chave(e) !== p)
  return { mostrar: todas.slice(0, max), mais: Math.max(0, todas.length - max) }
}

// ---------- 1.9.12 (C): "Agora", tempo na coluna e densidade ----------

/** M1: o "Agora" do cartão = a 1ª frase do ÚLTIMO comentário (mesma regra do resumo: sem Markdown, sem rótulo, nunca só caminho). */
export function agoraDosComentarios(comentarios: ReadonlyArray<{ texto: string }>, max = 160): string {
  const ultimo = comentarios[comentarios.length - 1]
  return ultimo ? resumoDaDescricao(ultimo.texto, max) : ''
}

export interface TempoNaColuna {
  /** "em Revisão há 2 d" (ou "há pelo menos 2 d" na tarefa de antes do campo `colunaDesde`). */
  texto: string
  /** Sem `colunaDesde`: a data vem da última mudança, então só se sabe que ficou "pelo menos" isso. */
  pelomenos: boolean
  /** Passou do limite da coluna (`alertaHoras`); sem limite, nunca. */
  passou: boolean
  /** Há quanto tempo, em ms. */
  ms: number
  /** O tempo curto, sem "há": "3 d", "5 min" (o compacto mostra só isto, junto da borda âmbar). */
  curto: string
}

/** M2: há quanto tempo a tarefa está na coluna. A coluna final não mostra tempo (null). */
export function tempoNaColuna(
  t: { colunaDesde?: number; atualizadaEm: number },
  coluna: { nome: string; final?: boolean; alertaHoras?: number },
  agora: number
): TempoNaColuna | null {
  if (coluna.final) return null
  const pelomenos = t.colunaDesde === undefined
  const desde = t.colunaDesde ?? t.atualizadaEm
  const ms = Math.max(0, agora - desde)
  const base = haQuanto(desde, agora)
  const quanto = pelomenos && base.startsWith('há ') ? `há pelo menos ${base.slice(3)}` : base
  return { texto: `em ${coluna.nome} ${quanto}`, pelomenos, passou: !!coluna.alertaHoras && ms >= coluna.alertaHoras * 3600000, ms, curto: base.startsWith('há ') ? base.slice(3) : base }
}

/** Cola o número à unidade no fim ("3 d", "5 min") para a linha do cartão não quebrar no meio. Só para desenhar. */
export const semQuebraNoFim = (texto: string): string => texto.replace(/ ([0-9]+) (min|h|d)$/, ' $1 $2')

/** As escolhas do limite no ⋯ da coluna (`null` = sem limite). */
export const LIMITES_DA_COLUNA: ReadonlyArray<{ horas: number | null; rotulo: string }> = [
  { horas: null, rotulo: 'Sem limite' },
  { horas: 4, rotulo: '4 horas' },
  { horas: 24, rotulo: '1 dia' },
  { horas: 48, rotulo: '2 dias' },
  { horas: 168, rotulo: '1 semana' }
]

/** "1 dia", "2 dias", "3 h"…: o limite gravado, para o menu e a dica (valor fora da lista também se lê). */
export function rotuloDoLimite(horas: number | undefined): string {
  if (!horas) return 'Sem limite'
  const achado = LIMITES_DA_COLUNA.find((l) => l.horas === horas)
  if (achado) return achado.rotulo
  if (horas % 168 === 0) return `${horas / 168} semana${horas === 168 ? '' : 's'}`
  if (horas % 24 === 0) return `${horas / 24} dia${horas === 24 ? '' : 's'}`
  return `${horas} h`
}

/**
 * O título como o CARTÃO o mostra (1.9.12): sem o prefixo que repete uma etiqueta da tarefa ("1.9.8b · decisão…" com a etiqueta
 * 1.9.8b vira "decisão…"). Só na exibição: o título guardado não muda e o painel mostra inteiro. Nunca devolve vazio.
 */
export function tituloDoCartao(titulo: string, etiquetas: readonly string[]): string {
  const m = /^(.{1,24}?)\s*(?:[·•|]|\s[-–—]\s|:\s)\s*(\S.*)$/su.exec(titulo)
  if (!m) return titulo
  const igual = (a: string, b: string): boolean => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR')
  return etiquetas.some((e) => igual(e, m[1])) ? m[2] : titulo
}

/** O limite em poucas letras para o cabeçalho da coluna: "4 h", "2 d", "1 sem" (sem limite = vazio). */
export function limiteCurto(horas: number | undefined): string {
  if (!horas) return ''
  if (horas % 168 === 0) return `${horas / 168} sem`
  if (horas % 24 === 0) return `${horas / 24} d`
  return `${horas} h`
}

/** M5: densidade dos cartões (por espaço, nesta máquina). Qualquer valor desconhecido = detalhados (o padrão). */
export type Densidade = 'detalhados' | 'compactos'
export const densidadeLida = (bruto: string | null | undefined): Densidade => (bruto === 'compactos' ? 'compactos' : 'detalhados')
