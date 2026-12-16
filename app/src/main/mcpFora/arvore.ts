// MCP de fora (1.9.7, Revisão C achado 1 e reconferência R1/R3): matar a ÁRVORE de um servidor stdio e CONFERIR que
// ela morreu, sem nunca matar processo alheio e sem segurar a saída do app.
//
// Antes, o cliente chamava `taskkill /T /F` e ignorava o resultado. Se o taskkill falhava (negado, bloqueado por um
// sandbox) ou se o `cmd` raiz já tinha morrido (servidor que caiu: o `/T` de um pid morto não acha os filhos), o node e
// os netos ficavam vivos e a conexão contava como fechada.
//
// Regras:
// - **Só se mata o que é conferidamente nosso** (R3). A raiz é nossa se ainda é o processo filho do Node (`raizNossa`:
//   enquanto o Node segura o handle do filho, o Windows não reaproveita o pid) ou se pid + hora de nascimento batem
//   com o anotado. Os descendentes saem só de pids conferidos, pelo pai e nascidos depois dele; com a raiz já morta
//   (fora da lista), os filhos dela nascidos depois da subida também. `taskkill /T` só numa raiz conferida.
// - **Reserva:** quem segue vivo morre por pid (`process.kill`, TerminateProcess), também conferido antes.
// - **A resposta diz se tudo morreu (conferido) e quem sobrou.** Sem lista do sistema: não conferido.
// - **Saída do app (síncrona, R1):** um `taskkill` só para todas as raízes vivas e nossas (prazo curto); a lista do
//   sistema só se precisar (taskkill falhou, raiz que não é mais filho, restos, conhecido ainda de pé), com prazo
//   próprio (2,5 s, N2). O pior caso (`PIOR_CASO_NA_SAIDA_MS`, 4,5 s) cabe no prazo duro de 5 s do `sairDoApp`.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { lerListaPs } from '../so/comum.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { sistema, type Processo, type SistemaOperacional } from '../so/index.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { lerListaWindows, soFalhaDeQuemSumiu } from '../so/windows.ts'

export type { Processo }

/** O que o sistema operacional oferece (trocável nas provas). */
export interface SistemaDeProcessos {
  /** Todos os processos; `null` = não deu para listar (ou passou do prazo). */
  listar(): Promise<Processo[] | null>
  listarJa(prazoMs: number): Processo[] | null
  /** `taskkill /PID raiz /T /F`; `true` = terminou sem erro. */
  matarArvore(raiz: number): Promise<boolean>
  /** Um `taskkill` só para várias raízes, síncrono e com prazo. */
  matarArvoresJa(raizes: readonly number[], prazoMs: number): boolean
  /** Mata um processo só, pelo pid (reserva). */
  matarUm(pid: number): void
  /** O pid existe (pode ser outro processo com o mesmo pid). */
  existe(pid: number): boolean
}

/** Uma árvore a matar. */
export interface AlvoDaArvore {
  raiz: number
  /** Quando a raiz foi aberta (ms, antes do spawn). */
  desde: number
  /**
   * A raiz ainda é o nosso processo filho (o Node segura o handle: o pid não foi reaproveitado). De preferência um
   * LEITOR (1.9.8, N1): o fechamento assíncrono espera a lista do sistema antes do taskkill, e a raiz pode sair nesse
   * meio-tempo; o leitor é relido logo antes de matar. Um valor fixo vale como foto (as provas e os restos usam).
   */
  raizNossa: boolean | (() => boolean)
  /** Os processos vistos antes (pid + quando nasceram). */
  conhecidos?: readonly Processo[]
}

export interface ResultadoDaMorte {
  /** Todos os nossos morreram, conferido. */
  conferido: boolean
  /** Os pids que seguem vivos. */
  sobraram: number[]
  /** Os mesmos, com a hora de nascimento (para tentar de novo sem confundir com pid reaproveitado). */
  restos: Processo[]
  /** O taskkill falhou (ou não pôde ser usado) e a reserva por pid entrou. */
  reserva: boolean
}

/** Folga entre o relógio do Node e o do sistema. */
const FOLGA_MS = 2000
/** Mesmo processo: o mesmo pid e a mesma hora de nascimento (com folga de arredondamento). */
const MESMA_HORA_MS = 1000
const ESPERA_MS = 3000
/** Saída do app: prazo do taskkill em lote (síncrono). */
export const PRAZO_NA_SAIDA_MS = 1200
/**
 * Saída do app: prazo da lista do sistema, que só entra no caminho anormal (taskkill negado, restos, conhecido de pé).
 * 1.9.8, N2: era o mesmo 1,2 s do taskkill, e sob carga (logo depois de matar os agentes) a lista passa de 1 s e
 * voltava `null`: só a raiz morria e o node e o neto ficavam. Com 2,5 s o pior caso ainda cabe no prazo duro de 5 s.
 */
export const PRAZO_DA_LISTA_NA_SAIDA_MS = 2500
/** As esperas curtas da saída: até 300 ms pelos conhecidos depois do taskkill e até 500 ms pela reserva. */
const ESPERAS_NA_SAIDA_MS = 300 + 500
/** O pior caso de `matarEConferirJa` com os prazos padrão (o `sairDoApp` tem prazo duro de 5 s). */
export const PIOR_CASO_NA_SAIDA_MS = PRAZO_NA_SAIDA_MS + PRAZO_DA_LISTA_NA_SAIDA_MS + ESPERAS_NA_SAIDA_MS
const PRAZO_DA_LISTA_MS = 8000

/** Lê a saída da lista (Windows: "pid pai filetime"; outros: "pid pai lstart..."). */
export function lerLista(texto: string, windows = sistema.nome === 'windows'): Processo[] | null {
  return windows ? lerListaWindows(texto) : lerListaPs(texto)
}

export { soFalhaDeQuemSumiu }

/** O sistema de processos do SO em que o app roda (a lógica de cada SO mora em `main/so/`). */
export function sistemaDoNode(so: SistemaOperacional = sistema): SistemaDeProcessos {
  return {
    listar: () => so.listarProcessos(PRAZO_DA_LISTA_MS),
    listarJa: (prazoMs) => so.listarProcessosJa(prazoMs),
    matarArvore: (raiz) => so.matarArvore(raiz),
    matarArvoresJa: (raizes, prazoMs) => so.matarArvores(raizes, prazoMs),
    matarUm: (pid) => so.matarUm(pid),
    existe: (pid) => so.existe(pid)
  }
}

const mesmo = (a: Processo, b: Processo): boolean => a.pid === b.pid && a.nasceu > 0 && b.nasceu > 0 && Math.abs(a.nasceu - b.nasceu) < MESMA_HORA_MS

/** O mesmo processo de antes (pid e quando nasceu) está na lista? */
const aindaNaLista = (lista: readonly Processo[], p: Processo): boolean => lista.some((x) => mesmo(x, p))

/** A raiz é nosso filho AGORA (lê o leitor, se houver). */
export const raizNossaAgora = (alvo: AlvoDaArvore): boolean => (typeof alvo.raizNossa === 'function' ? alvo.raizNossa() : alvo.raizNossa)

/** A raiz está conferida como nossa nesta lista (ou pelo handle do filho)? Só então vale `taskkill /T` nela. */
export function raizConferida(lista: readonly Processo[] | null, alvo: AlvoDaArvore): boolean {
  if (raizNossaAgora(alvo)) return true
  if (!lista) return false
  const r = lista.find((p) => p.pid === alvo.raiz)
  return !!r && (alvo.conhecidos ?? []).some((k) => mesmo(k, r))
}

/**
 * Os processos da árvore que são conferidamente nossos na lista: a raiz (se conferida), os conhecidos que batem
 * (pid + hora), e os descendentes deles (pelo pai, nascidos depois do pai). Com a raiz fora da lista (morta, o pid
 * livre), os filhos que apontam para ela e nasceram depois da subida também.
 */
export function nossos(lista: readonly Processo[], alvo: AlvoDaArvore): Processo[] {
  const achados = new Map<number, Processo>()
  const raiz = lista.find((p) => p.pid === alvo.raiz)
  if (raiz && raiz.nasceu > 0 && raizConferida(lista, alvo)) achados.set(raiz.pid, raiz)
  for (const k of alvo.conhecidos ?? []) {
    const x = lista.find((p) => mesmo(p, k))
    if (x) achados.set(x.pid, x)
  }
  const fila = [...achados.values()]
  if (!raiz) {
    // a raiz morreu e ninguém tem o pid dela: quem aponta para ela e nasceu depois da subida é filho dela
    for (const p of lista) {
      if (p.pai === alvo.raiz && p.nasceu >= alvo.desde - FOLGA_MS && !achados.has(p.pid)) {
        achados.set(p.pid, p)
        fila.push(p)
      }
    }
  }
  while (fila.length) {
    const pai = fila.shift() as Processo
    for (const p of lista) {
      if (p.pai !== pai.pid || p.pid === pai.pid || achados.has(p.pid) || p.nasceu <= 0 || p.nasceu < pai.nasceu - FOLGA_MS) continue
      achados.set(p.pid, p)
      fila.push(p)
    }
  }
  return [...achados.values()]
}

const pausa = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** Espera síncrona curta (a saída do app não tem laço de eventos para esperar). */
function pausaJa(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/** Mata a árvore e confere (fechar um servidor: assíncrono, não segura nada). */
export async function matarEConferir(sis: SistemaDeProcessos, alvo: AlvoDaArvore): Promise<ResultadoDaMorte> {
  // a lista ANTES do taskkill: com a raiz viva, a árvore inteira
  const eraNossa = raizNossaAgora(alvo)
  let antes = await sis.listar()
  // N1 (1.9.8): a raiz que era nosso filho saiu DURANTE a lista. A lista ainda a mostra viva, mas o pid pode já ser de
  // outro: lista de novo, agora com a raiz como não-nossa (ela só vale por pid + hora; fora da lista, os órfãos dela
  // são achados pelo pai). Caso raro: custa uma lista a mais
  if (eraNossa && !raizNossaAgora(alvo)) antes = await sis.listar()
  const alvos = antes ? nossos(antes, alvo) : []
  let reserva = true
  // o leitor é relido aqui, sem espera entre a leitura e o taskkill
  if (raizConferida(antes, alvo)) reserva = !(await sis.matarArvore(alvo.raiz))
  if (!antes) {
    // sem lista: só a raiz que ainda é nosso filho dá para matar; os filhos ficam sem conferência
    if (raizNossaAgora(alvo) && sis.existe(alvo.raiz)) sis.matarUm(alvo.raiz)
    await esperarSumir(sis, [alvo.raiz])
    const sobrou = raizNossaAgora(alvo) && sis.existe(alvo.raiz)
    return { conferido: false, sobraram: sobrou ? [alvo.raiz] : [], restos: [], reserva }
  }
  await esperarSumir(sis, alvos.map((p) => p.pid), reserva ? 300 : ESPERA_MS)
  let lista = await sis.listar()
  let vivos = lista ? alvos.filter((p) => aindaNaLista(lista as Processo[], p)) : alvos.filter((p) => sis.existe(p.pid))
  if (vivos.length) {
    reserva = true
    for (const p of vivos) sis.matarUm(p.pid)
    await esperarSumir(sis, vivos.map((p) => p.pid))
    lista = await sis.listar()
    vivos = lista ? vivos.filter((p) => aindaNaLista(lista as Processo[], p)) : vivos.filter((p) => sis.existe(p.pid))
  }
  return { conferido: !!lista && !vivos.length, sobraram: vivos.map((p) => p.pid), restos: vivos, reserva }
}

/**
 * Saída do app (síncrona, com prazo: R1). 1) um `taskkill` em lote nas raízes que ainda são nossos filhos; 2) a lista
 * do sistema só se precisar; 3) reserva por pid nos conferidos; sem 2ª lista (confere pelo pid, que acabou de ser
 * conferido). Pior caso = `prazoMs` (taskkill) + `prazoListaMs` (lista) + 0,8 s de esperas (`PIOR_CASO_NA_SAIDA_MS`).
 */
export function matarEConferirJa(sis: SistemaDeProcessos, alvos: readonly AlvoDaArvore[], prazoMs = PRAZO_NA_SAIDA_MS, prazoListaMs = Math.max(prazoMs, PRAZO_DA_LISTA_NA_SAIDA_MS)): ResultadoDaMorte {
  if (!alvos.length) return { conferido: true, sobraram: [], restos: [], reserva: false }
  const filhos = alvos.filter((a) => raizNossaAgora(a) && sis.existe(a.raiz)).map((a) => a.raiz)
  const taskkillOk = sis.matarArvoresJa(filhos, prazoMs)
  // os conhecidos que o taskkill matou podem levar alguns ms para sumir: até 300 ms antes de decidir listar
  const conhecidosDePe = (): boolean => alvos.some((a) => (a.conhecidos ?? []).some((p) => p.pid !== a.raiz && sis.existe(p.pid)))
  if (taskkillOk) {
    const ate = Date.now() + 300
    while (conhecidosDePe() && Date.now() < ate) pausaJa(20)
  }
  const precisaLista = !taskkillOk || alvos.some((a) => !raizNossaAgora(a)) || conhecidosDePe()
  if (!precisaLista) return { conferido: true, sobraram: [], restos: [], reserva: false }
  const lista = sis.listarJa(prazoListaMs)
  if (!lista) {
    // sem lista: só os que ainda são nossos filhos (pelo handle) morrem por pid
    for (const r of filhos) if (sis.existe(r)) sis.matarUm(r)
    pausaJa(200)
    const sobraram = filhos.filter((r) => sis.existe(r))
    return { conferido: false, sobraram, restos: [], reserva: true }
  }
  const vivos = new Map<number, Processo>()
  for (const a of alvos) for (const p of nossos(lista, a)) if (sis.existe(p.pid)) vivos.set(p.pid, p)
  for (const p of vivos.values()) sis.matarUm(p.pid)
  const fim = Date.now() + 500
  while ([...vivos.keys()].some((p) => sis.existe(p)) && Date.now() < fim) pausaJa(25)
  const restos = [...vivos.values()].filter((p) => sis.existe(p.pid))
  return { conferido: !restos.length, sobraram: restos.map((p) => p.pid), restos, reserva: !taskkillOk || vivos.size > 0 }
}

async function esperarSumir(sis: SistemaDeProcessos, pids: readonly number[], ms = ESPERA_MS): Promise<void> {
  const fim = Date.now() + ms
  while (pids.some((p) => sis.existe(p)) && Date.now() < fim) await pausa(50)
}
