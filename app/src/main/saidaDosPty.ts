/**
 * Quem ainda deve o aviso de saída (2.0 R4). O node-pty entrega esse aviso por uma ThreadSafeFunction: se ele chega
 * com o Node já desmontando, o `conpty.node` lança sem ninguém apanhar e o processo aborta (0xc0000409). Por isso todo
 * pty criado entra aqui, e quem vai sair espera a lista esvaziar (com prazo).
 */
export interface PtyComSaida {
  onExit(ouvinte: () => void): unknown
  kill?(sinal?: string): void
  write?(dados: string): void
  resize?(colunas: number, linhas: number): void
  /** node-pty no Windows (ConPTY): `exitCode` é preenchido pelo próprio aviso nativo. Privado; sem ele vale o `onExit`. */
  _agent?: {
    readonly exitCode: number | undefined
    resize?(colunas: number, linhas: number): void
    /** node-pty 1.2.0-beta.19, privados: ver `darFolgaNaConexao` e `calarDepoisDoFim` */
    _failPtyConnection?(erro: Error): void
    _getConsoleProcessList?(): Promise<number[]>
  }
}

const vivos = new Map<PtyComSaida, { avisou: boolean }>()
/** o mesmo estado, que sobrevive à poda de `vivos` (para `jaSaiu`) */
const estados = new WeakMap<object, { avisou: boolean }>()

/**
 * O aviso nativo já chegou? É ele que derruba o app, e não o `onExit`, que no Windows só vem com o cano fechado (~1 s
 * depois) e nem vem num terminal morto antes da primeira saída na tela.
 */
function jaAvisou(p: PtyComSaida, estado: { avisou: boolean }): boolean {
  return p._agent ? p._agent.exitCode !== undefined : estado.avisou
}

function podar(): void {
  for (const [p, estado] of vivos) if (jaAvisou(p, estado)) vivos.delete(p)
}

const JA_SAIU = 'Cannot resize a pty that has already exited'

/**
 * O node-pty lança no `resize` de um terminal que já saiu, e a janela pede o tamanho sem saber disso (o `onExit` chega
 * ~1 s depois). Antes da 1ª saída na tela o `resize` é adiado e lança dentro do tratador de dados, onde nenhum `try`
 * de quem chamou alcança: por isso a guarda é no agente, por onde os dois caminhos passam. Só este erro é engolido.
 */
function tolerarTamanhoDeQuemSaiu(p: PtyComSaida): void {
  const agente = p._agent
  const original = agente?.resize
  if (!agente || !original) return
  agente.resize = (colunas, linhas) => {
    try {
      original.call(agente, colunas, linhas)
    } catch (erro) {
      if (!(erro instanceof Error) || erro.message !== JA_SAIU) throw erro
    }
  }
}

const PRAZO_DA_CONEXAO = 'Timed out waiting for ConPTY output worker'
const FOLGA_DA_CONEXAO_MS = 25_000

/**
 * O node-pty 1.2 conecta o ConPTY depois do `spawn`, com 5 s de prazo; com o laço parado mais que isso o temporizador
 * vence antes de o "pronto" do worker ser lido e o terminal morre sem nascer (microsoft/node-pty#955). Só essa falha
 * espera mais 25 s: se o "pronto" estava na fila, a conexão acontece e a falha adiada não faz nada. As outras (programa,
 * pasta, worker que caiu) passam na hora. Sem o método privado, fica o comportamento do node-pty.
 */
function darFolgaNaConexao(p: PtyComSaida): void {
  const agente = p._agent
  const falhar = agente?._failPtyConnection
  if (!agente || !falhar) return
  agente._failPtyConnection = (erro) => {
    if (erro?.message !== PRAZO_DA_CONEXAO) return falhar.call(agente, erro)
    setTimeout(() => falhar.call(agente, erro), FOLGA_DA_CONEXAO_MS).unref?.()
  }
}

/**
 * Depois do fim não se toca mais no pty: um 2º `kill` pode derrubar o processo (microsoft/node-pty#983; o login da troca
 * de conta chama duas vezes), `write` depois do fim solta erro sem dono (#976) e o `resize` lança. Um lugar só, para
 * todo pty do app.
 */
function calarDepoisDoFim(p: PtyComSaida, acabou: () => boolean): void {
  let encerrado = false
  const { kill, write, resize } = p
  // o `kill` de quem já saiu ainda passa (uma vez): é ele que solta o worker de leitura e a memória no Windows
  if (kill)
    p.kill = (sinal) => {
      if (encerrado) return
      encerrado = true
      // quem já saiu: o `kill` do node-pty mataria pelo PID antigo, que o Windows pode ter dado a outro processo
      // (o prazo de 5 s da lista de processos do console). Só neste pty, a lista vem vazia.
      const agente = p._agent
      if (acabou() && agente?._getConsoleProcessList) agente._getConsoleProcessList = () => Promise.resolve([])
      kill.call(p, sinal)
    }
  if (write)
    p.write = (dados) => {
      if (!encerrado && !acabou()) write.call(p, dados)
    }
  if (resize)
    p.resize = (colunas, linhas) => {
      if (!encerrado && !acabou()) resize.call(p, colunas, linhas)
    }
}

/** Chamar logo depois de todo `pty.spawn`. Devolve o próprio pty. */
export function acompanharSaida<T extends PtyComSaida>(p: T): T {
  podar()
  tolerarTamanhoDeQuemSaiu(p)
  darFolgaNaConexao(p)
  const estado = { avisou: false }
  calarDepoisDoFim(p, () => jaAvisou(p, estado))
  vivos.set(p, estado)
  estados.set(p, estado)
  p.onExit(() => {
    estado.avisou = true
    if (jaAvisou(p, estado)) vivos.delete(p)
    // quem saiu sozinho também leva `kill`: sem ele o worker de leitura e ~17 MB ficam até o app fechar (#965/#1025).
    // O console dele continua (limite conhecido). Só com a lista de processos sob controle (acima).
    if (p._agent?._getConsoleProcessList) {
      try {
        p.kill?.()
      } catch {
        // já solto
      }
    }
  })
  return p
}

/**
 * O processo deste pty já saiu, mesmo que o `onExit` ainda não tenha chegado (~1 s no Windows)? Nesse intervalo o
 * `write` é calado: quem vai digitar tem de tratar o cartão como encerrado, senão o recado some.
 */
export function jaSaiu(p: object): boolean {
  const estado = estados.get(p)
  return !!estado && jaAvisou(p as PtyComSaida, estado)
}

export function saidasPendentes(): number {
  podar()
  return vivos.size
}

/** Espera os avisos que faltam, por até `prazoMs`. Devolve quantos não chegaram (0 = pode desmontar o Node). */
export async function esperarSaidas(prazoMs: number): Promise<number> {
  const limite = Date.now() + prazoMs
  while (saidasPendentes() > 0 && Date.now() < limite) await new Promise((r) => setTimeout(r, 10))
  // o processo principal travado come o prazo, e os avisos já na fila só entram numa volta do laço: dá essa volta
  if (saidasPendentes() > 0) await new Promise((r) => setTimeout(r, 50))
  return saidasPendentes()
}
