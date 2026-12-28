// Textos do uso da conta (1.9.16, frente B). PURO: a barra e o painel só desenham o que sai daqui.
// Node executa as provas TypeScript direto e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo.
import { USO_ALERTA, USO_CRITICO, type JanelaDeUso, type MotorDaConta, type UsoDaConta } from '../../../shared/usoDaConta.ts'
import type { CodigoDaConta, MotivoDaEsperaDaConta } from '../../../shared/conta'

export type TomDoUso = 'ok' | 'alerta' | 'critico'

export const NOME_DA_CONTA: Record<MotorDaConta, string> = { claude: 'Claude', codex: 'Codex' }

/** 80 % âmbar, 95 % vermelho. */
export const tomDoUso = (usado: number): TomDoUso => (usado >= USO_CRITICO ? 'critico' : usado >= USO_ALERTA ? 'alerta' : 'ok')

/** "4 %", "0,5 %", "100 %": inteiro quando é inteiro, senão uma casa com vírgula. Nunca "0 %" para o que não é zero. */
export function porcento(usado: number): string {
  if (!Number.isFinite(usado)) return '?'
  const n = Math.min(100, Math.max(0, usado))
  if (Number.isInteger(n)) return `${n} %`
  const arredondado = Math.round(n * 10) / 10
  if (arredondado === 0) return '<1 %'
  return `${String(arredondado).replace('.', ',')} %`
}

/** "5 h", "Semana" ou "Semana · Fable" (o modelo com a inicial maiúscula). */
export function rotuloDaJanela(j: Pick<JanelaDeUso, 'janela' | 'modelo'>): string {
  if (j.janela === '5h') return '5 h'
  return j.modelo ? `Semana · ${j.modelo.charAt(0).toUpperCase()}${j.modelo.slice(1)}` : 'Semana'
}

/** A janela mais cheia da conta (a que manda no selo), ou `undefined` sem dado. */
export function janelaMaisCheia(u: UsoDaConta | undefined): JanelaDeUso | undefined {
  if (!u || u.janelas.length === 0) return undefined
  return u.janelas.reduce((a, b) => (b.usado > a.usado ? b : a))
}

/** "agora há pouco", "há 5 min", "há 2 h", "há 3 d". */
export function haQuanto(em: number, agora: number): string {
  const s = Math.max(0, Math.round((agora - em) / 1000))
  if (s < 60) return 'agora há pouco'
  const min = Math.floor(s / 60)
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `há ${h} h`
  return `há ${Math.floor(h / 24)} d`
}

/** "reseta em 2 h 10 min", "reseta em 3 d 4 h", "reseta em menos de 1 min"; sem hora conhecida, "". */
export function resetaEm(reseta: number | undefined, agora: number): string {
  if (reseta === undefined) return ''
  const min = Math.ceil((reseta - agora) / 60_000)
  if (min <= 0) return 'reseta agora'
  if (min < 60) return `reseta em ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `reseta em ${h} h${min % 60 ? ` ${min % 60} min` : ''}`
  const d = Math.floor(h / 24)
  return `reseta em ${d} d${h % 24 ? ` ${h % 24} h` : ''}`
}

/** De onde veio o número, em palavras do Luís. */
export function textoDaFonte(u: UsoDaConta): string {
  if (u.fonte === 'sessao') return 'lido das conversas do Codex neste computador'
  if (u.fonte === 'statusline') return 'enviado pelo Claude no terminal (linha de status)'
  return u.motor === 'claude' ? 'enviado pelo Claude na última conversa em chat' : 'enviado pelo Codex na conversa em chat'
}

/**
 * A linha da janela de 5 h da conta do Claude: só `não se aplica`, e só quando a statusline CONFIRMOU que a conta não tem
 * esse limite. Sem confirmação e sem número, não há linha (conta por API não tem janela). Outras contas e janelas com número: `undefined`.
 */
export function textoDaCincoH(u: UsoDaConta): string | undefined {
  if (u.motor !== 'claude' || u.janelas.some((j) => j.janela === '5h')) return undefined
  return u.naoSeAplica?.includes('5h') ? 'não se aplica' : undefined
}

/** O que dizer de uma conta sem nenhum número. */
export function textoSemDado(motor: MotorDaConta): string {
  return motor === 'claude' ? 'Ainda não sei. O número chega depois da primeira conversa do Claude em chat.' : 'Ainda não sei. O número chega depois de uma conversa do Codex (em chat ou no terminal).'
}

/**
 * O texto do selo e da dica: "Claude 4 %", "Claude 4 % · Codex 10 %". Só entra o motor que já deu número ou que está em
 * `instalados` (aí "não sei"); nenhum → "" (sem resumo).
 */
export function resumoDoSelo(estado: UsoDaConta[], instalados: ReadonlyArray<MotorDaConta> = []): string {
  return (['claude', 'codex'] as const)
    .flatMap((m) => {
      const j = janelaMaisCheia(estado.find((u) => u.motor === m))
      if (!j && !instalados.includes(m)) return []
      return [`${NOME_DA_CONTA[m]} ${j ? porcento(j.usado) : 'não sei'}`]
    })
    .join(' · ')
}

// ---------- trocar de conta (2.0) ----------

export const MOTIVO_DA_ESPERA: Record<MotivoDaEsperaDaConta, string> = {
  trabalhando: 'ainda respondendo',
  pergunta: 'parado numa pergunta: responda ou interrompa',
  rascunho: 'com texto digitado e não enviado',
  abrindo: 'ainda abrindo'
}

export function tituloDaEspera(n: number): string {
  if (n === 0) return 'Preparando a troca…'
  return n === 1 ? 'Esperando 1 agente terminar' : `Esperando ${n} agentes terminarem`
}

/** "Ver" leva ao cartão de quem só o usuário (ou o tempo) destrava; um cartão abrindo não tem o que ver. */
export const podeVer = (motivo: MotivoDaEsperaDaConta): boolean => motivo !== 'abrindo'

export const contaComOrganizacao = (email: string, organizacao?: string): string => (organizacao ? `${email} · ${organizacao}` : email)

/** Como a troca terminou. `trocou`: o computador está na conta nova (mesmo que haja aviso); senão, `codigo`/`erro` dizem por quê. */
export interface FimDaTroca {
  trocou?: boolean
  codigo?: CodigoDaConta
  erro?: string
  aviso?: string
  email?: string
  organizacao?: string
  /** Nomes de quem o usuário deixou para depois. */
  adiados?: string[]
}

export const textoDosAdiados = (nomes: string[] | undefined): string => (nomes?.length ? `Ficou para depois: ${nomes.join(', ')}. Segue como estava e volta a receber recados.` : '')

export function fraseDoFim(f: FimDaTroca): { titulo: string; texto: string } {
  const adiados = textoDosAdiados(f.adiados)
  if (f.trocou) {
    const agora = f.email ? `Agora em ${contaComOrganizacao(f.email, f.organizacao)}.` : 'Agora na conta nova.'
    return {
      titulo: f.codigo === 'trocou-apesar-do-cancelamento' ? 'A conta trocou mesmo assim' : 'Conta trocada',
      texto: [f.aviso, agora, 'O velocímetro recomeça do zero.', adiados].filter(Boolean).join(' ')
    }
  }
  const titulo =
    f.codigo === 'mesma-conta' ? 'Mesma conta'
    : f.codigo === 'cancelada' ? 'Troca cancelada'
    : f.codigo === 'reabrir-falhou' ? 'A conta trocou, com um porém'
    : f.codigo === 'sem-conferencia' ? 'Não deu para conferir a conta'
    : 'A conta não foi trocada'
  return { titulo, texto: [f.erro || 'Os agentes seguem como estavam.', adiados].filter(Boolean).join(' ') }
}
