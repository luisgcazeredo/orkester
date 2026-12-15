import { type Andar, type Espaco, type NoTerminal, type Plano } from '../../../shared/modelo'
import { type EspecTerminal } from '../../../shared/api'
import { cordasEfetivas } from '../../../shared/quadro/bandas'
import { mapearPlanos, ondeDoPlano, planosComTerminais } from '../../../shared/planos'
import { estado, mudarEspaco } from './nucleo'
import { comAprovacao, idsComChave, semAprovacaoNoTime } from '../chat/usarAprovacao'
import { comSessaoDoPrincipal } from './sessaoDoNo.puro'

// ---------- terminais: os processos moram no processo principal ----------

/** Cartões fechados por um agente (`ork fechar`): o desfazer do usuário não os traz de volta. */
export const fechadosPorAgente = new Set<string>()
let firmaTerminais = ''
/** O pedaço de assinatura de cada cartão, guardado pela identidade do objeto (ver sincronizarTerminais). */
const assinaturas = new WeakMap<object, { pasta: string; fora: boolean; texto: string }>()

function firmaDoCartao(n: { id: string; nome: string; agente: string; comando?: string; sessao?: string; criadoPor?: string; modelo?: string; esforco?: string; motor?: string; modoChat?: string; fechada?: true; aprovacao?: 'pede' }, pasta: string, fora: boolean): string {
  const guardado = assinaturas.get(n)
  if (guardado && guardado.pasta === pasta && guardado.fora === fora) return guardado.texto
  // `fechada` e `fora` entram na firma: fechar/reabrir uma conversa tem que chegar ao principal (para o processo / retoma).
  // 1.9.15: `aprovacao` também: ligar "Pede aprovação" pela tela tem que chegar ao portão do principal na hora.
  const texto = [n.id, n.nome, n.agente, n.comando ?? '', pasta, n.sessao ?? '', n.criadoPor ?? '', n.modelo ?? '', n.esforco ?? '', n.motor ?? '', n.modoChat ?? '', n.fechada ? 'f' : '', fora ? 'o' : '', n.aprovacao === 'pede' ? 'a' : ''].join('\u0001')
  assinaturas.set(n, { pasta, fora, texto })
  return texto
}

/** Pasta onde os terminais de um plano abrem: a do andar (worktree) ou a do projeto (o térreo e o `fora` abrem na do espaço). */
function pastaDe(espaco: Espaco, plano: Plano): string {
  return (plano !== espaco && plano !== espaco.fora && (plano as Andar).git?.pasta) || espaco.pasta
}

/**
 * Manda ao processo principal os terminais do espaço (todos os andares) e as cordas, sempre que mudarem.
 * Ele cria os processos que faltam e encerra os dos cartões apagados.
 */
export function sincronizarTerminais(): void {
  const e = estado.espaco
  if (!e) return
  // Roda a cada mudança do espaço — inclusive a cada quadro de tela de um arrasto. Por isso a assinatura é
  // montada sem criar objeto nem serializar nada: o texto de cada cartão fica guardado pela identidade do
  // objeto (o estado é imutável, então um cartão mudado é um objeto novo) e num arrasto só o cartão movido
  // muda. A lista de verdade só é montada quando a assinatura muda.
  const partes: string[] = [e.id]
  // as cordas que o main recebe são as **efetivas**: as desenhadas mais as que a banda implica (todos os de
  // dentro da moldura entre si, e cada um com quem a banda está ligada). Assim o main segue com uma regra só
  // — corda é permissão — e não precisa saber o que é banda. Quando não há banda no plano, não custa nada.
  const efetivas = new Map<Plano, Array<[string, string]>>()
  // 1.9.14: térreo, andares E o `fora`: esquecer um plano aqui faz o principal encerrar os processos dele em 10 s
  for (const plano of planosComTerminais(e)) {
    const pastaDoPlano = pastaDe(e, plano)
    const fora = ondeDoPlano(e, plano)?.tipo === 'fora'
    for (const n of plano.nos) if (n.tipo === 'terminal') partes.push(firmaDoCartao(n, n.pasta || pastaDoPlano, fora))
    const lista = plano.nos.some((n) => n.tipo === 'banda')
      ? cordasEfetivas(plano)
      : plano.cordas.map((c) => [c.de, c.para] as [string, string])
    efetivas.set(plano, lista)
    // a lista efetiva entra na firma: arrastar um agente para dentro da moldura muda a permissão, e sem isto
    // a mudança não chegaria ao main (a firma de um cartão não inclui o lugar dele, de propósito)
    for (const [de, para] of lista) partes.push(`c\u0001${de}\u0001${para}`)
  }
  const firma = partes.join('\u0002')
  if (firma === firmaTerminais) return
  firmaTerminais = firma
  const especs: EspecTerminal[] = []
  const cordas: Array<[string, string]> = []
  for (const plano of planosComTerminais(e)) {
    const fora = ondeDoPlano(e, plano)?.tipo === 'fora'
    for (const n of plano.nos) {
      if (n.tipo !== 'terminal') continue
      const { id, nome, agente, comando, sessao, criadoPor, funcao, modelo, esforco, motor, modoChat, fechada, aprovacao } = n
      especs.push({ id, nome, agente, comando, pasta: n.pasta || pastaDe(e, plano), sessao, criadoPor, funcao, modelo, esforco, motor, modoChat, ...(fechada ? { fechada: true as const } : {}), ...(fora ? { fora: true as const } : {}), ...(aprovacao === 'pede' ? { aprovacao } : {}) })
    }
    for (const par of efetivas.get(plano) ?? []) cordas.push(par)
  }
  window.ork.terminal.sincronizar(e.id, especs, cordas).then(anotarSessoes, () => (firmaTerminais = ''))
}

export function mudarTerminal(id: string, mudar: (n: NoTerminal) => NoTerminal): void {
  const trocar = (p: Plano): Plano =>
    p.nos.some((n) => n.id === id) ? { ...p, nos: p.nos.map((n) => (n.id === id && n.tipo === 'terminal' ? mudar(n) : n)) } : p
  mudarEspaco((e) => mapearPlanos(e, (p) => trocar(p)), false)
}

/**
 * 1.9.15: liga/desliga "Pede aprovação" de um cartão (painel do time, menu do cartão, ⋯ da conversa). Vale na hora: o
 * `sincronizar` leva a chave ao principal e o portão a lê a cada `ork`. Desligar não aprova os pedidos já presos.
 */
export function definirAprovacao(id: string, pede: boolean): void {
  mudarEspaco((e) => comAprovacao(e, new Set([id]), pede), false)
}

/**
 * "Aprovar sem perguntar nesta conversa" (D2.3) e "Sozinho, você vê" do painel (revisão F2, M1): a chave sai da raiz e de
 * todo o time dela (descendentes por `criadoPor`). Devolve quem tinha a chave, para `religarAprovacao` (M2).
 */
export function desligarAprovacaoDoTime(raiz: string): string[] {
  const e = estado.espaco
  if (!e) return []
  const tinham = idsComChave(e, raiz)
  if (tinham.length) mudarEspaco((x) => semAprovacaoNoTime(x, raiz), false)
  return tinham
}

/** Revisão F2 (M2): a decisão "sem perguntar" falhou: volta a chave exatamente em quem a tinha. */
export function religarAprovacao(ids: readonly string[]): void {
  if (ids.length) mudarEspaco((e) => comAprovacao(e, new Set(ids), true), false)
}

/** O processo principal descobriu a conversa (Codex) de cartões: fica salva para retomar. */
export function anotarSessoes(descobertas: Record<string, string>): void {
  for (const [id, sessao] of Object.entries(descobertas)) mudarTerminal(id, (n) => comSessaoDoPrincipal(n, sessao)) // sessao vazia = esquecer (N4)
}

/**
 * 1.9.13: o processo principal mudou o motor e/ou o modo de um cartão (troca Chat⇄Terminal feita, `ork motor`, "aceitar e não
 * perguntar mais"): grava no nó do quadro. O principal manda; o próximo `sincronizar` já leva o valor novo, sem desfazer nada.
 */
window.ork.chat?.aoMudarCartao((id, mudanca) => {
  mudarTerminal(id, (n) => {
    const motor = mudanca.motor ?? n.motor
    const modoChat = mudanca.modo ?? n.modoChat
    return motor === n.motor && modoChat === n.modoChat ? n : { ...n, motor, modoChat }
  })
})
