// 1.9.15 (A0): "Pedir minha aprovação antes". Decisão do Luís (09/12/2026): a chave segura o que gasta ou muda —
// abrir agente, fechar agente, criar e mover tarefa no kanban. Recados e entregas passam sem pedir.
//
// Onde segura (E0, .contexto/1915-E0.md): NO PROCESSO PRINCIPAL, em `executar()` de main/cano.ts, pelo crachá de
// quem chama. Todo `ork` e todo MCP do Orkester rodando no terminal de um agente passam ali, não importa como o
// comando foi escrito (`powershell -c`, `cmd /c`, variável…). A regra `ask` do Claude por `--settings` fura com
// esses três (medido) e só vale para Claude; por isso NÃO é usada.
//
// Este arquivo é puro (sem Electron, sem fs): o que pede, os tipos e o texto. A espera e a decisão: main/aprovacao.ts.

import type { Agente } from './modelo'
import type { Esforco } from './modelos'
import type { MotorDoCartao } from './chat'

/** A chave por conversa: `sozinho` = o de hoje ("Sozinho, você vê"); `pede` = "Pede aprovação". */
export type ModoDeAprovacao = 'sozinho' | 'pede'

/**
 * Os verbos que a chave segura (decisão do Luís). `kanban criar`/`kanban mover` = `ork kanban criar|mover` e o MCP `kanban_criar|kanban_mover` com crachá.
 * A1 (D1.3, 09/12): `fluxo ligar`/`fluxo rodar` pedem UMA vez por fluxo feito ou editado por agente (o portão lembra a
 * versão aprovada); as execuções depois não seguram (automação não espera pessoa). Fluxo do usuário não pede.
 */
export const VERBOS_QUE_PEDEM = ['abrir', 'fechar', 'kanban criar', 'kanban mover', 'fluxo ligar', 'fluxo rodar'] as const
export type VerboQuePede = (typeof VERBOS_QUE_PEDEM)[number]

/**
 * Quanto o `ork` fica esperando a decisão antes de devolver "está com o usuário". Abaixo dos 120 s da ferramenta
 * PowerShell/Bash do Claude no `-p` (E0 da 1.9.14: estourou, o comando é morto). Depois disso o pedido continua
 * preso; quando o usuário decidir, o principal executa (ou recusa) e avisa o agente pela caixa.
 */
export const ESPERA_NO_ORK_MS = 100_000

/** A1 (D1.2): o MCP do Orkester desiste em 30 s (`PRAZO`, mcp/orkester.ts); a chamada vinda do MCP espera só isto e vira `depois`. */
export const ESPERA_NO_MCP_MS = 25_000

/** A1 (D1.5): pedido preso há mais que isto expira; quem pediu recebe `TEXTOS_DA_APROVACAO.expirou` na caixa. */
export const PRAZO_DO_PEDIDO_MS = 30 * 60_000

/** Por onde a chamada chegou ao portão: o `ork` (crachá) ou o MCP do Orkester (chave + `origem`). Decide a espera. */
export type ViaDoPedido = 'ork' | 'mcp'

/** Quanto o portão segura a chamada antes de devolver `depois`. */
export function esperaDaVia(via: ViaDoPedido): number {
  return via === 'mcp' ? ESPERA_NO_MCP_MS : ESPERA_NO_ORK_MS
}

/**
 * O verbo validado pelo registro (`validarChamada`, main/verbos.ts) + os posicionais → o que pede aprovação, ou null.
 * Só o nome do verbo e o 1º posicional do `kanban`: o resto (`--nome`, `--tarefa`) é detalhe para o texto.
 */
export function verboQuePede(verbo: string, posicionais: readonly string[]): VerboQuePede | null {
  const v = verbo.trim().toLowerCase()
  if (v === 'abrir' || v === 'fechar') return v
  // A1 (D1.1): trocar o agente de um cartão fecha um processo e abre outro: conta como abrir
  if (v === 'trocar') return 'abrir'
  if (v === 'fluxo' || v === 'fluxos') {
    const acao = String(posicionais[0] ?? '').trim().toLowerCase()
    if (acao === 'ligar') return 'fluxo ligar'
    if (acao === 'rodar') return 'fluxo rodar'
    return null
  }
  // subir um time salvo abre agentes: conta como abrir (MCP `subir_partitura` e `ork partitura usar`)
  if (v === 'partitura' && String(posicionais[0] ?? '').trim().toLowerCase() === 'usar') return 'abrir'
  if (v === 'kanban') {
    const acao = String(posicionais[0] ?? '').trim().toLowerCase()
    // revisão E (10/12): a fila Auto abre um agente para a tarefa: conta como abrir (só o usuário roda o Auto; pela chave
    // do MCP dentro de um time, o portão segura — o detalhe leva `auto: true`)
    if (acao === 'auto' && String(posicionais[1] ?? '').trim().toLowerCase() === 'rodar') return 'abrir'
    if (acao === 'criar') return 'kanban criar'
    if (acao === 'mover') return 'kanban mover'
  }
  return null
}

/** O que o pedido preso mostra (montado no principal, a partir das opções já validadas do verbo — não do texto do comando). */
export interface DetalheDoPedido {
  /** abrir: o agente pedido. */
  agente?: Agente
  /** abrir: `--nome`; fechar: o alvo. */
  nome?: string
  funcao?: string
  modelo?: string
  esforco?: Esforco
  /** abrir: `--fora` (Só no chat). */
  fora?: boolean
  motor?: MotorDoCartao
  /** abrir `--tarefa`, kanban mover <n>; kanban criar: ainda sem número. */
  tarefa?: { numero?: number; titulo?: string }
  /** kanban criar: o título; kanban mover: a coluna de destino. */
  titulo?: string
  coluna?: string
  /** abrir por `partitura usar`: o nome do time salvo (sobe vários agentes de uma vez). */
  partitura?: string
  /** trocar: `true`; o agente novo vai em `agente` e o cartão em `nome`. */
  trocar?: boolean
  /** fluxo ligar|rodar: o fluxo e a versão (o `em` do `editadoPor`, ou `criadoEm`) — aprovada uma vez, não pede de novo. */
  fluxo?: { id: string; nome: string; versao: string }
  /** revisão E (10/12): abrir pela fila Auto (`kanban auto rodar <n>`): o agente roda a tarefa `tarefa` sozinho. */
  auto?: true
  /** (1.9.23) Fila Auto com várias tarefas (`kanban auto rodar 12 15`): todas, na ordem. Aí `tarefa` vem ausente. */
  tarefas?: { numero: number; titulo?: string }[]
  /** revisão E (10/12): fechar por `ork sair --com-as-minhas`: `nome` = quem sai, e isto = quantos abertos por ele fecham junto. */
  descendentes?: number
  /** A 1ª linha do pedido inicial (abrir) ou da descrição (kanban criar), até ~160 letras. */
  primeiraLinha?: string
}

/** Um pedido preso esperando o usuário. Some quando decidido, quando quem pediu é interrompido/fechado, ou quando o app sai. */
export interface PedidoSegurado {
  id: string
  espacoId: string
  /** Quem quer fazer (o Maestro, ou alguém do time dele). */
  deId: string
  deNome: string
  /** A conversa em que o pedido aparece: a raiz (ela ou o ancestral mais alto) que tem a chave em `pede`. */
  raiz: string
  /** A1 (D2.2): o nome da raiz, para o texto "Arquiteto (time do Maestro) quer…". Igual a `deNome` quando é a própria raiz. */
  raizNome: string
  /** A1 (D1.2): por onde chegou (decide a espera). */
  via: ViaDoPedido
  /** A1 (D1.5): ISO; `em` + `PRAZO_DO_PEDIDO_MS`. Passou → expira e quem pediu recebe aviso. */
  expiraEm: string
  verbo: VerboQuePede
  detalhe: DetalheDoPedido
  /** ISO. */
  em: string
  /** `ork`: o `ork` ainda espera a resposta; `caixa`: o `ork` já devolveu "está com o usuário" (passou `ESPERA_NO_ORK_MS` ou caiu), e o resultado vai pela caixa. */
  aguarda: 'ork' | 'caixa'
}

/** O que o usuário decidiu. "Aprovar sem perguntar nesta conversa" = `aprovar: true` + a janela desliga a chave da raiz (estado do espaço). */
export type DecisaoDeAprovacao =
  /** `semPerguntar` (A1, D2.3): aprova este e todos os presos da mesma raiz; a janela desliga a chave da raiz e do time dela (descendentes por `criadoPor`). */
  | { id: string; aprovar: true; semPerguntar?: boolean }
  | { id: string; aprovar: false; nota?: string }

/** O que o `executar()` de main/cano.ts faz depois do portão. */
export type FimDoPortao =
  /** Sem chave, verbo que não pede, ou aprovado a tempo: executa como sempre. */
  | { tipo: 'seguir' }
  /** Recusado a tempo: o `ork` devolve erro com este texto (a nota do usuário, se houver). */
  | { tipo: 'recusar'; texto: string }
  /** Passou `ESPERA_NO_ORK_MS`: o `ork` devolve esta saída (ok) e o principal termina o trabalho depois. */
  | { tipo: 'depois'; saida: string }

/** Textos fixos (a frente E pode afinar a redação; o sentido fica). */
export const TEXTOS_DA_APROVACAO = {
  depois: 'O usuário pediu para aprovar isto antes. O pedido está com ele; quando decidir, a resposta chega na sua caixa. Não repita o comando.',
  recusou: 'O usuário recusou.',
  interrompeu: 'Pedido cancelado: o usuário interrompeu.',
  fechou: 'Pedido cancelado: o agente foi fechado.',
  /** A1 (D1.5): a conversa que aprova (a raiz) fechou ou foi interrompida. */
  raizFechou: 'Pedido cancelado: a conversa que aprova foi fechada ou interrompida.',
  /** A1 (D1.5): 30 min sem decisão. */
  expirou: 'O pedido expirou sem resposta do usuário. Peça de novo se ainda fizer sentido.',
  /** A1 (D1.5): aprovado, mas o que ele mexe sumiu antes de executar (prefixo; o portão completa com o motivo). */
  naoValeMais: 'Aprovado, mas não dá mais para fazer:'
} as const

/** A1 (D2.2): quem pede, com a cadeia: "Arquiteto (time do Maestro)", ou só "Maestro" quando é a própria raiz. */
export function quemPede(p: Pick<PedidoSegurado, 'deId' | 'deNome' | 'raiz' | 'raizNome'>): string {
  return p.deId === p.raiz ? p.deNome : `${p.deNome} (time do ${p.raizNome})`
}
