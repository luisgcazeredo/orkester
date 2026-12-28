// Trocar de conta sem perder a conversa (2.0, F1). Contrato entre o principal (main/trocaDeConta.ts) e a tela (F2).
// Só a janela do app fala com isto: sem `ork` e sem MCP (agente não troca a conta do usuário, nem lê o e-mail dela).
// O Orkester nunca toca em credencial: quem entra é o próprio CLI (`claude auth login`), num terminal à vista.
import type { MotorDaConta } from './usoDaConta'

/** `parada`: nada em curso. `falhou`: terminou mal (ou foi cancelada); nada foi reaberto. */
export type FaseDaTroca = 'parada' | 'esperando' | 'entrando' | 'reabrindo' | 'falhou'

/** Por que um agente ainda segura a troca. */
export type MotivoDaEsperaDaConta = 'trabalhando' | 'pergunta' | 'rascunho' | 'abrindo'

export interface AgenteQueFalta {
  id: string
  nome: string
  motivo: MotivoDaEsperaDaConta
}

/** Código estável (a tela traduz); `motivo`/`erro` é o texto pronto em português. */
export type CodigoDaConta =
  | 'motor-sem-troca' // Codex: ainda não dá
  | 'sem-claude'
  | 'chave-no-ambiente' // uma chave/token vence o login: trocar não mudaria nada
  | 'ja-trocando'
  | 'mesma-conta' // entrou de novo na mesma conta: nada reaberto, uso mantido
  | 'login-falhou'
  | 'trocou-apesar-do-cancelamento' // cancelaram (ou o login falhou), mas o computador já está na outra: reabre
  | 'sem-conferencia' // o `auth status` não respondeu depois do login: não se sabe qual conta ficou
  | 'cancelada'
  | 'reabrir-falhou' // a conta trocou, mas algum cartão não reabriu

export interface EstadoDaTroca {
  motor: MotorDaConta
  fase: FaseDaTroca
  /** Quem falta terminar (`esperando` e `reabrindo`). */
  faltam: AgenteQueFalta[]
  codigo?: CodigoDaConta
  /** Só em `falhou`. */
  erro?: string
  /** Vale dizer mesmo sem erro: `mesma-conta`, `trocou-apesar-do-cancelamento`, outra organização. Fica da reabertura ao fim. */
  aviso?: string
  /** O e-mail é o mesmo e só a organização mudou: a tela mostra `contas[].organizacao`. */
  soOrganizacao?: boolean
  /** Cartões que o usuário deixou para depois: seguem como estavam e voltam a receber recados. */
  adiados?: Array<{ id: string; nome: string }>
}

export interface ContaDoMotor {
  motor: MotorDaConta
  /** Lido do `claude auth status`; fica só neste computador. Ausente = não sei. */
  email?: string
  /** O `orgName` do `auth status`, quando há. */
  organizacao?: string
  podeTrocar: boolean
  codigo?: CodigoDaConta
  /** Por que não dá para trocar (quando `podeTrocar` é falso). */
  motivo?: string
}

export interface EstadoDaConta {
  troca: EstadoDaTroca
  contas: ContaDoMotor[]
}

/** O que a confirmação mostra ANTES de trocar. Não muda nada. */
export interface PreparoDaTroca extends ContaDoMotor {
  /** Cartões daquele motor com processo aberto (os que reabrem). `motivo` null = livre agora. */
  agentes: Array<{ id: string; nome: string; motivo: MotivoDaEsperaDaConta | null }>
  /** Nomes com algo rodando em segundo plano: morre ao reabrir. */
  emSegundoPlano: string[]
}

export type ResultadoDaTrocaDeConta = { ok: true } | { ok: false; codigo: CodigoDaConta; motivo: string }

export interface ApiConta {
  /** Estado da troca e das contas (confere o `auth status`, no máximo 1 vez a cada 30 s). */
  estado(): Promise<EstadoDaConta>
  preparar(motor: MotorDaConta): Promise<PreparoDaTroca>
  /** O usuário confirmou. Volta assim que a troca começa; o andamento chega por `aoMudar`. */
  trocar(motor: MotorDaConta): Promise<ResultadoDaTrocaDeConta>
  /** Vale em `esperando` e `entrando` (em `reabrindo` a conta já trocou). */
  cancelar(motor: MotorDaConta): Promise<void>
  /** Só em `reabrindo`, para um cartão de `faltam`: não o reabre e solta os recados dele. */
  adiar(motor: MotorDaConta, id: string): Promise<void>
  aoMudar(ouvinte: (estado: EstadoDaConta) => void): () => void
  /** O terminal do login: o que já saiu (para quem abriu a tela depois) e o que for saindo. */
  tela(): Promise<string>
  aoDados(ouvinte: (dados: string) => void): () => void
  escrever(dados: string): void
  redimensionar(colunas: number, linhas: number): void
}

export const CANAIS_CONTA = {
  estado: 'conta:estado',
  preparar: 'conta:preparar',
  trocar: 'conta:trocar',
  cancelar: 'conta:cancelar',
  adiar: 'conta:adiar',
  /** do principal para a janela; argumento: `EstadoDaConta` */
  mudou: 'conta:mudou',
  tela: 'conta:tela',
  /** do principal para a janela; argumento: texto do terminal do login */
  dados: 'conta:dados',
  escrever: 'conta:escrever',
  redimensionar: 'conta:redimensionar'
} as const
