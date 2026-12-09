// Trocar a pasta do espaço (1.9.9): o que decide perguntar, recusar ou trocar, e a troca em si. Puro: a janela usa
// com o espaço que tem aberto, o principal usa com o que está no disco (espaço fechado), e as provas usam direto.
import type { Espaco, No } from './modelo.ts'
import type { RecusaDeCartao } from './cartoesRecusados.ts'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { pastaDeRede } from './leitor.ts'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { planosComTerminais } from './planos.ts'

/** O que conta antes de trocar: cartões de terminal que seguem a pasta do espaço e andares além do Térreo. */
export interface AntesDeTrocarPasta {
  abertos: number
  andares: number
}

export const TEXTO_RECUSA_ANDARES =
  'Este espaço tem andares (ramos da pasta antiga). Pouse ou apague os andares antes de trocar a pasta.'

export type DecisaoDaTroca =
  | { tipo: 'recusar'; texto: string }
  /** a pasta escolhida é a mesma: nada a fazer */
  | { tipo: 'nada' }
  | { tipo: 'perguntar'; texto: string }
  | { tipo: 'trocar' }

/** Mesma pasta, sem ligar para maiúsculas nem para a barra do fim (Windows). */
export function mesmaPastaDoEspaco(a: string, b: string): boolean {
  const chave = (p: string): string => p.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase()
  return chave(a) === chave(b)
}

/**
 * Os cartões de terminal do Térreo que abrem na pasta do espaço (sem pasta própria) e os andares. Andares ficam de
 * fora da contagem de terminais: com andar, a troca é recusada.
 */
export function contarAntesDeTrocar(espaco: Pick<Espaco, 'nos' | 'andares' | 'fora'>): AntesDeTrocarPasta {
  // 1.9.14: a conversa só no Chat (`fora`) também abre na pasta do espaço: entra na contagem, senão a troca não a vê
  const abertosFora = espaco.fora && Array.isArray(espaco.fora.nos) ? espaco.fora.nos.filter((n) => n.tipo === 'terminal' && !n.pasta).length : 0
  return {
    abertos: espaco.nos.filter((n) => n.tipo === 'terminal' && !n.pasta).length + abertosFora,
    andares: Array.isArray(espaco.andares) ? espaco.andares.length : 0
  }
}

/** Recusa antes de escolher a pasta (só depende dos andares). null = pode escolher. */
export function recusaDaTroca(antes: AntesDeTrocarPasta): string | null {
  return antes.andares > 0 ? TEXTO_RECUSA_ANDARES : null
}

/** Depois de escolher: recusa (andares), nada (mesma pasta), pergunta (há terminais) ou troca direto (nenhum). */
export function decidirTrocaDePasta(antes: AntesDeTrocarPasta, antiga: string, nova: string): DecisaoDaTroca {
  const recusa = recusaDaTroca(antes)
  if (recusa) return { tipo: 'recusar', texto: recusa }
  if (mesmaPastaDoEspaco(antiga, nova)) return { tipo: 'nada' }
  if (antes.abertos === 0) return { tipo: 'trocar' }
  const quantos = antes.abertos === 1 ? 'O terminal aberto continua' : `Os ${antes.abertos} terminais abertos continuam`
  return { tipo: 'perguntar', texto: `${quantos} em ${antiga}. Os novos abrem em ${nova}.` }
}

/**
 * A troca: a pasta nova vale para o que nascer daqui em diante, e os cartões de terminal do Térreo que seguiam a pasta
 * do espaço ganham a antiga como pasta própria (continuam onde estavam, também depois de reabrir o app). A marca da
 * 1ª abertura (`escolherPasta`) sai junto: escolher a pasta é a resposta à pergunta.
 */
export function trocarPastaNoEspaco<E extends Espaco>(espaco: E, nova: string): E {
  const antiga = espaco.pasta
  const { escolherPasta: _marca, ...resto } = espaco
  const mesma = mesmaPastaDoEspaco(antiga, nova)
  const fixar = (lista: typeof espaco.nos): typeof espaco.nos =>
    mesma ? lista : lista.map((n) => (n.tipo === 'terminal' && !n.pasta ? { ...n, pasta: antiga } : n))
  const nos = fixar(espaco.nos)
  // 1.9.14: as conversas só no Chat (`fora`) também seguem a pasta do espaço: sem fixar, subiriam na pasta nova com
  // `--resume` e não achariam a conversa do Claude (guardada por pasta). Sem `fora`, a chave não nasce.
  const fora = espaco.fora && Array.isArray(espaco.fora.nos) ? { fora: { ...espaco.fora, nos: fixar(espaco.fora.nos) } } : {}
  return { ...resto, pasta: nova, nos, ...fora } as E
}

/** "Usar a pasta de agora": só apaga a marca da 1ª abertura. */
export function manterPastaDoEspaco<E extends Espaco>(espaco: E): E {
  const { escolherPasta: _marca, ...resto } = espaco
  return resto as E
}

// ---------- 1.9.10 · pastas de rede já gravadas no espaço ----------

/** Quem do espaço aponta para uma pasta de rede (só pelo texto: nada de disco nem de rede aqui). */
export interface RedeDoEspaco {
  /** o caminho para mostrar (`\\host\x`) */
  mostrar: string
  /** a mesma pasta, sem diferença de caixa nem de barra final */
  chave: string
  tipo: 'pasta' | 'terminal' | 'espaco'
  /** o cartão (vazio para a pasta do próprio espaço) */
  noId: string
  /** o texto gravado no cartão (o que `aplicarRecusas` compara) */
  enviado: string
}

export const chaveDaRede = (mostrar: string): string => mostrar.replace(/[\\]+$/, '').toLowerCase()

/** As pastas de rede que o espaço já tem gravadas: a do espaço, a dos cartões de pasta e a dos terminais (térreo e andares). */
export function redesDoEspaco(espaco: Pick<Espaco, 'pasta' | 'nos' | 'andares' | 'fora'>): RedeDoEspaco[] {
  const achadas: RedeDoEspaco[] = []
  const dele = pastaDeRede(espaco.pasta)
  if (dele) achadas.push({ mostrar: dele, chave: chaveDaRede(dele), tipo: 'espaco', noId: '', enviado: espaco.pasta })
  const planos = planosComTerminais<{ nos: No[] }>(espaco)
  for (const plano of planos) {
    for (const no of plano.nos) {
      if (no.tipo !== 'pasta' && no.tipo !== 'terminal') continue
      const caminho = no.tipo === 'pasta' ? no.caminho : no.pasta
      const mostrar = pastaDeRede(caminho)
      if (mostrar) achadas.push({ mostrar, chave: chaveDaRede(mostrar), tipo: no.tipo, noId: no.id, enviado: caminho as string })
    }
  }
  return achadas
}

const DETALHE_DA_REDE: Record<RedeDoEspaco['tipo'], string> = {
  pasta: 'Se cancelar, esse cartão de pasta não aparece no quadro.',
  terminal: 'Se cancelar, o terminal abre na sua pasta pessoal (a casa), não nessa.',
  espaco: 'Se cancelar, o Orkester não lê nada da pasta do espaço, e os terminais dele abrem na sua pasta pessoal (a casa).'
}

/**
 * 1.9.10 (D1): o espaço gravado antes da 1.9.9 pode ter cartões e pastas de rede que nunca passaram pela pergunta (inclui a conversa só no Chat). Ao
 * carregar, pergunta UMA vez por pasta (várias com o mesmo caminho dividem a resposta), em ordem, e devolve o que foi
 * recusado no formato do salvamento (`aplicarRecusas`: o cartão de pasta some, o terminal fica sem pasta própria). Pura
 * e sem disco: `confirmar` é quem pergunta (o main), e `recusadas` lembra o que já foi recusado nesta sessão (o espaço
 * aberto de novo não pergunta de novo). `aoResponder` avisa a cada pasta respondida (quem espera a resposta libera o acesso).
 */
export async function perguntarRedesDoEspaco(
  espaco: Pick<Espaco, 'id' | 'pasta' | 'nos' | 'andares' | 'fora'>,
  o: { confirmar: (caminho: string, detalhe: string) => Promise<boolean>; recusadas: Set<string>; aoResponder?: (chave: string) => void }
): Promise<{ recusas: RecusaDeCartao[]; pastaRecusada: string | null }> {
  const redes = redesDoEspaco(espaco)
  const recusadas = new Set<string>()
  const ordem = ['pasta', 'terminal', 'espaco']
  for (const chave of new Set(redes.map((r) => r.chave))) {
    const primeira = redes.filter((r) => r.chave === chave).sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo))[0]
    const lembrada = `${espaco.id}|${chave}`
    try {
      if (o.recusadas.has(lembrada)) recusadas.add(chave)
      else if (!(await o.confirmar(primeira.mostrar, DETALHE_DA_REDE[primeira.tipo]))) {
        o.recusadas.add(lembrada)
        recusadas.add(chave)
      }
    } finally {
      o.aoResponder?.(chave)
    }
  }
  const recusas: RecusaDeCartao[] = []
  let pastaRecusada: string | null = null
  for (const r of redes) {
    if (!recusadas.has(r.chave)) continue
    if (r.tipo === 'pasta') recusas.push({ noId: r.noId, tipo: 'pasta', pasta: r.mostrar, enviado: r.enviado, rede: true, volta: null })
    else if (r.tipo === 'terminal') recusas.push({ noId: r.noId, tipo: 'terminal', pasta: r.mostrar, enviado: r.enviado, rede: true, volta: null })
    else pastaRecusada = r.mostrar
  }
  return { recusas, pastaRecusada }
}

/**
 * 1.9.10 (ECB #5): quem grava a pasta nova quando `Trocar a pasta…` chega pelo principal. Sem dono: o principal grava.
 * Dono que já carregou o espaço: a janela aplica e grava (o aviso basta). Dono que ainda NÃO carregou: o aviso se perderia
 * (a janela ainda não tem o espaço), então o principal grava também, e a janela lê o valor novo ao carregar.
 */
export function quemGravaATroca(temDono: boolean, donoJaCarregou: boolean): { principalGrava: boolean; avisaODono: boolean } {
  if (!temDono) return { principalGrava: true, avisaODono: false }
  return { principalGrava: !donoJaCarregou, avisaODono: true }
}

/**
 * 1.9.10: a pasta em que um terminal abre. Pasta de rede ainda sem o "Usar esta pasta" desta sessão NÃO é tocada (nem
 * `existsSync`: só olhar o caminho já conecta por SMB): o terminal abre na `casa`. Fora isso, vale se for uma pasta.
 */
export function pastaDoTerminal(pasta: unknown, o: { redeLiberada: (p: string) => boolean; ehPasta: (p: string) => boolean; casa: string }): string {
  if (typeof pasta !== 'string' || !pasta) return o.casa
  if (pastaDeRede(pasta) && !o.redeLiberada(pasta)) return o.casa
  return o.ehPasta(pasta) ? pasta : o.casa
}

/**
 * A pasta gravada no cartão de um AGENTE não pode ser trocada em silêncio pela casa: devolve a pasta que sumiu (ou é de
 * rede não liberada) quando o agente NÃO deve abrir, ou null quando pode (shell puro, sem pasta gravada, pasta boa).
 */
export function pastaQueImpedeOAgente(
  agente: string,
  pasta: unknown,
  o: { redeLiberada: (p: string) => boolean; ehPasta: (p: string) => boolean }
): string | null {
  if (agente === 'shell' || typeof pasta !== 'string' || !pasta) return null
  if (pastaDeRede(pasta) && !o.redeLiberada(pasta)) return pasta
  return o.ehPasta(pasta) ? null : pasta
}

/** Texto do terminal e do cartão quando o agente não abre por falta da pasta. */
export function avisoDePastaSumida(pasta: string, lingua: 'pt' | 'en'): string {
  return lingua === 'en'
    ? `This card's folder no longer exists: ${pasta}. The agent was not opened, so it would not run in another folder.`
    : `A pasta deste cartão não existe mais: ${pasta}. O agente não foi aberto, para não rodar em outra pasta.`
}

/**
 * 1.9.10: a pasta do ESPAÇO só pode ser tocada (existsSync, git, listar) se não for de rede, ou se a rede já foi liberada
 * nesta sessão. Pasta de rede recusada ou com a pergunta ainda aberta conta como "sem git agora": nem olhar o caminho.
 */
export function pastaDoEspacoTocavel(pasta: unknown, redeLiberada: (p: string) => boolean): boolean {
  if (typeof pasta !== 'string') return false
  return !pastaDeRede(pasta) || redeLiberada(pasta)
}

/**
 * 1.9.10: que janela (webContents.id) já carregou cada espaço. A janela que recarrega, navega, cai ou fecha deixa de ter
 * o espaço carregado: o aviso de trocar a pasta não chegaria a ninguém, então o principal volta a gravar a troca.
 */
export function soltarCarregadoPor(carregadoPor: Map<string, number>, janela: number): void {
  for (const [espaco, quem] of [...carregadoPor]) if (quem === janela) carregadoPor.delete(espaco)
}

/** 1.9.10: o que o terminal que espera a pergunta da pasta de rede escreve na própria tela (em vez de ficar mudo). */
export const TEXTO_ESPERA_DA_REDE = 'esperando você confirmar a pasta de rede…'

/**
 * 1.9.10: quantos terminais ocupam vaga do teto. Quem espera a pergunta da rede ainda não tem processo, mas já tem a
 * vaga: sem contar, o "Usar" soltava todos de uma vez e passava de MAX_TERMINAIS.
 */
export function vagasOcupadas(sessoes: Iterable<{ processo?: unknown; esperandoRede?: boolean }>): number {
  let n = 0
  for (const s of sessoes) if (s.processo || s.esperandoRede) n++
  return n
}
