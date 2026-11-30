import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, watch, writeFileSync, type FSWatcher } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { ehRecado, idDoRecado, MAX_RECADO, nomeDaPasta, nomeDoRecado, pastasMortas, SUFIXO_PARCIAL } from '../shared/correio.ts'

/**
 * O lado do app do correio — o segundo canal do `ork`, por arquivo. O porquê está em `shared/correio.ts`:
 * o sandbox do Codex recusa pipe (`connect EPERM`) e deixa passar arquivo.
 *
 * O app vigia **uma pasta só**, pequena e própria, com `fs.watch`. Nunca uma varredura: já houve neste
 * projeto um vigia que percorria a pasta do usuário inteira, e foi o pior achado da revisão de 05/11/2026.
 * Além do `fs.watch`, uma olhada lenta de 2 em 2 segundos — no Windows o evento às vezes não vem, e um
 * pedido perdido deixaria o agente esperando para sempre. Ler a lista de uma pasta com dois arquivos de
 * dois em dois segundos não é custo.
 */

/** De quanto em quanto tempo a rede de segurança olha a pasta, para o caso de o evento do SO não vir. */
const OLHADA = 2000
/** Recado esquecido na pasta (agente morto antes de ler a resposta) é varrido depois disto. */
const VALIDADE = 10 * 60 * 1000

let pasta: string | null = null
let vigia: FSWatcher | null = null
let relogio: NodeJS.Timeout | null = null
const emAtendimento = new Set<string>()
/** Ids que já ganharam resposta: um evento atrasado do `fs.watch` não pode responder o mesmo pedido de novo. */
const respondidos = new Set<string>()
const MAX_RESPONDIDOS = 2000
let atendente: Atendente | null = null

/** Quem sabe responder um pedido. Vem de fora para o correio não conhecer os verbos nem fechar ciclo. */
type Atendente = (linha: string) => Promise<{ resposta: unknown; depois?: () => Promise<void> }>

/**
 * A pasta do correio deste app. O nome leva o pid: assim um app que abre consegue saber quais pastas são
 * de apps que já morreram e varrê-las (ver `pastasMortas`). Antes o nome era sorteado, e as pastas de
 * execuções encerradas à força ficavam em `%TEMP%` para sempre.
 */
export function pastaDoCorreio(): string {
  if (!pasta) pasta = join(tmpdir(), nomeDaPasta(process.pid))
  return pasta
}

/** Vivo? Sinal 0 não mata ninguém: só pergunta se o processo existe e é alcançável. */
function processoVivo(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (erro) {
    // EPERM: existe, é de outro usuário. Só ESRCH quer dizer "não existe".
    return (erro as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Apaga as pastas de correio que ficaram de apps mortos. Erro aqui não impede o app de abrir. */
function varrerPastasMortas(): void {
  try {
    const temp = tmpdir()
    for (const nome of pastasMortas(readdirSync(temp), processoVivo, process.pid)) {
      rmSync(join(temp, nome), { recursive: true, force: true })
    }
  } catch {
    // sem permissão de listar a temporária, ou ela sumiu: não é problema nosso agora
  }
}

function responder(id: string, resposta: unknown): void {
  const destino = join(pastaDoCorreio(), nomeDoRecado('resposta', id))
  const parcial = `${destino}${SUFIXO_PARCIAL}`
  // grava e renomeia: renomear é atômico, então o agente nunca lê uma resposta pela metade
  writeFileSync(parcial, `${JSON.stringify(resposta)}\n`, 'utf8')
  renameSync(parcial, destino)
  respondidos.add(id)
  if (respondidos.size > MAX_RESPONDIDOS) respondidos.delete(respondidos.values().next().value as string)
}

export async function atenderRecado(nome: string): Promise<void> {
  const id = idDoRecado(nome, 'pedido')
  if (!id || emAtendimento.has(id) || respondidos.has(id)) return
  const caminho = join(pastaDoCorreio(), nome)
  // pedido já lido e apagado (evento atrasado do `fs.watch`): não há o que responder. Uma 2ª resposta, de erro,
  // cairia por cima da boa, com a ação já feita (repetir um `ork kanban criar` criaria tarefa duplicada)
  if (!existsSync(caminho)) return
  emAtendimento.add(id)
  try {
    const tamanho = statSync(caminho).size
    // o pedido é apagado antes de ser atendido: atendido duas vezes seria pior do que não atendido
    const linha = tamanho > MAX_RECADO ? '' : readFileSync(caminho, 'utf8')
    rmSync(caminho, { force: true })
    if (!linha) {
      responder(id, { ok: false, erro: 'pedido grande demais ou vazio' })
      return
    }
    const { resposta, depois } = await atendente!(linha.split('\n')[0])
    responder(id, resposta)
    // `ork sair` fecha o cartão de quem pediu: a resposta tem de estar no disco antes de o processo morrer
    if (depois) setTimeout(() => void depois(), 150)
  } catch (erro) {
    try {
      if (respondidos.has(id)) return
      responder(id, { ok: false, erro: erro instanceof Error ? erro.message : String(erro) })
    } catch {
      // a pasta sumiu (app fechando): não há a quem responder
    }
  } finally {
    emAtendimento.delete(id)
  }
}

function varrerPasta(): void {
  let nomes: string[]
  try {
    nomes = readdirSync(pastaDoCorreio())
  } catch {
    return
  }
  const agora = Date.now()
  for (const nome of nomes) {
    if (ehRecado(nome, 'pedido')) {
      void atenderRecado(nome)
      continue
    }
    // resposta que ninguém veio buscar, ou recado parcial de um agente que morreu no meio da escrita
    if (!ehRecado(nome, 'resposta') && !nome.endsWith(SUFIXO_PARCIAL)) continue
    try {
      const caminho = join(pastaDoCorreio(), nome)
      if (agora - statSync(caminho).mtimeMs > VALIDADE) rmSync(caminho, { force: true })
    } catch {
      // já foi
    }
  }
}

/** Abre o correio: cria a pasta e começa a vigiar. Devolve a pasta, que vai no ambiente dos terminais. */
export function abrirCorreio(quemAtende: Atendente): string {
  atendente = quemAtende
  varrerPastasMortas()
  const caminho = pastaDoCorreio()
  mkdirSync(caminho, { recursive: true })
  try {
    vigia = watch(caminho, (_evento, nome) => {
      if (typeof nome === 'string' && ehRecado(nome, 'pedido')) void atenderRecado(nome)
    })
    vigia.on('error', () => {
      // o vigia morreu (pasta apagada por fora): a olhada lenta continua dando conta
      vigia?.close()
      vigia = null
    })
  } catch {
    // sem `fs.watch` neste sistema: a olhada lenta é o canal, só com até 2 s de atraso
  }
  relogio = setInterval(varrerPasta, OLHADA)
  relogio.unref()
  varrerPasta()
  return caminho
}

/** Fecha o correio e apaga a pasta: nada do que foi conversado fica no disco depois que o app sai. */
export function fecharCorreio(): void {
  vigia?.close()
  vigia = null
  if (relogio) clearInterval(relogio)
  relogio = null
  if (pasta) rmSync(pasta, { recursive: true, force: true })
}
