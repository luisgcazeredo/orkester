// Parte pura do painel do time (1.9.14 · D1-front): ordem das linhas, resumo de relance e tempo no estado.
// Sem React nem Electron, para a prova rodar direto no Node.
import type { MembroDoTime } from '../../../shared/api'

export type GrupoDoTime = 'maestro' | 'espera' | 'trabalhando' | 'livre' | 'naoAbriu'

/** Em que grupo o membro cai. A raiz (nível 0) é sempre o Maestro; `encerrado` = ainda não abriu. */
export function grupoDe(m: Pick<MembroDoTime, 'nivel' | 'situacao'>): GrupoDoTime {
  if (m.nivel === 0) return 'maestro'
  if (m.situacao === 'pergunta') return 'espera'
  if (m.situacao === 'trabalhando') return 'trabalhando'
  if (m.situacao === 'livre') return 'livre'
  return 'naoAbriu'
}

const ORDEM: Record<GrupoDoTime, number> = { maestro: 0, espera: 1, trabalhando: 2, livre: 3, naoAbriu: 4 }

/** Maestro, espera você, trabalhando, livre, ainda não abriu. Dentro do grupo, a ordem que veio. Não altera a entrada. */
export function ordenarTime<T extends Pick<MembroDoTime, 'nivel' | 'situacao'>>(membros: readonly T[]): T[] {
  return membros
    .map((m, i) => ({ m, i }))
    .sort((a, b) => ORDEM[grupoDe(a.m)] - ORDEM[grupoDe(b.m)] || a.i - b.i)
    .map((x) => x.m)
}

export interface ResumoDoTime {
  total: number
  trabalhando: number
  espera: number
  livres: number
  naoAbriu: number
}

/** Conta todo mundo, Maestro incluso (o "Time N" do título também). */
export function resumirTime(membros: readonly Pick<MembroDoTime, 'nivel' | 'situacao'>[]): ResumoDoTime {
  const r: ResumoDoTime = { total: membros.length, trabalhando: 0, espera: 0, livres: 0, naoAbriu: 0 }
  for (const m of membros) {
    const s = m.situacao
    if (s === 'trabalhando') r.trabalhando++
    else if (s === 'pergunta') r.espera++
    else if (s === 'livre') r.livres++
    else r.naoAbriu++
  }
  return r
}

/** "1 trabalhando · 1 espera você · 1 livre"; só entram os que não são zero. Vazio se ninguém. */
export function textoDoResumo(r: ResumoDoTime): string {
  const p: string[] = []
  if (r.trabalhando) p.push(`${r.trabalhando} trabalhando`)
  if (r.espera) p.push(`${r.espera} ${r.espera === 1 ? 'espera' : 'esperam'} você`)
  if (r.livres) p.push(`${r.livres} ${r.livres === 1 ? 'livre' : 'livres'}`)
  if (r.naoAbriu) p.push(`${r.naoAbriu} ainda não ${r.naoAbriu === 1 ? 'abriu' : 'abriram'}`)
  return p.join(' · ')
}

export const PALAVRA_DO_GRUPO: Record<GrupoDoTime, string> = {
  maestro: '',
  espera: 'espera você',
  trabalhando: 'trabalhando',
  livre: 'livre',
  naoAbriu: 'ainda não abriu'
}

/** Estado em palavra de um membro (o Maestro também tem estado: vem da situação dele). */
export function palavraDoEstado(m: Pick<MembroDoTime, 'situacao'> & { dormente?: true }): string {
  if (m.dormente) return 'dormindo'
  return m.situacao === 'pergunta' ? 'espera você' : m.situacao === 'trabalhando' ? 'trabalhando' : m.situacao === 'livre' ? 'livre' : 'ainda não abriu'
}

/** Tempo no estado, curto ("42 s", "3 min", "1 h 5 min"); vazio se não se sabe. */
export function tempoNoEstado(desde: string | null | undefined, agora: number): string {
  if (!desde) return ''
  const t = Date.parse(desde)
  if (Number.isNaN(t)) return ''
  const s = Math.max(0, Math.round((agora - t) / 1000))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

/** Aviso da barra quando se escreve direto a um agente (não ao Maestro). */
export function avisoDaBarraDoTime(alvo: Pick<MembroDoTime, 'nivel'> | null | undefined): string {
  return alvo && alvo.nivel > 0 ? '(o Maestro vê o que você mandar)' : ''
}

/** Leitura em voz alta da linha: "Designer, função X, espera você há 3 min, tarefa 365 Título, última ação…". */
export function rotuloDaLinha(m: MembroDoTime, agora: number): string {
  const t = tempoNoEstado(m.desde, agora)
  const tarefa = m.tarefas[0]
  return [
    m.nome,
    m.funcao ? `função ${m.funcao}` : '',
    `${palavraDoEstado(m)}${t ? ` há ${t}` : ''}`,
    tarefa ? `tarefa ${tarefa.numero}, ${tarefa.titulo}` : '',
    m.ultimaAcao ? `última ação: ${m.ultimaAcao.texto}` : ''
  ]
    .filter(Boolean)
    .join(', ')
}
