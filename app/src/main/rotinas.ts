import { ipcMain, webContents, type WebContents } from 'electron'
import { CANAIS_PANORAMA, CANAIS_ROTINAS, type AcaoNaRotina, type AvisoDePausa, type AvisoRotina } from '../shared/api'
import type { ResultadoDaRotina, Rotina } from '../shared/modelo'
import { aplicarDisparo, aplicarTeste, proximaDe, rotinaValida, vencidas } from '../shared/rotinas'
import { gravarRotinaSalva, rotinasSalvas } from './dados'
import { dispararNoTerminal, idSeguradoNaConta } from './espera'
import { donoDe } from './janelas'

// O relógio das rotinas. Quem conta o tempo e digita é o processo principal, porque é ele que tem o processo
// do cartão e sabe se o terminal está livre (a janela não sabe). A decisão de quando cada uma vence é da
// função pura em shared/rotinas.ts.
//
// Escopo, decidido assim de propósito: **a rotina corre enquanto o espaço está aberto numa janela.** É a
// janela que manda a lista; se ela fecha, o relógio daquele espaço para. Um relógio que rodasse com o app
// fechado é tarefa do Windows, não disto — e digitar num cartão que ninguém está vendo é pior do que não
// digitar.

const AUTOTESTE = process.argv.includes('--autoteste')
/** De quanto em quanto o relógio confere. No autoteste, rápido, para a suíte não esperar um minuto. */
const PASSO = AUTOTESTE ? 1000 : 10_000

interface PorEspaco {
  janela: number
  rotinas: Rotina[]
}

const porEspaco = new Map<string, PorEspaco>()
let relogio: ReturnType<typeof setInterval> | null = null
/** Um disparo por vez: digitar leva tempo (lê a tela antes), e dois ao mesmo tempo embaralhariam o teclado. */
let disparando = false

function avisar(janela: number, aviso: AvisoRotina): void {
  const conteudo: WebContents | undefined = webContents.fromId(janela)
  if (conteudo && !conteudo.isDestroyed()) conteudo.send(CANAIS_ROTINAS.aviso, aviso)
}

/** 2.0: rotinas cuja vez a troca de conta adiou. */
const adiadas = new Set<string>()

async function conferir(): Promise<void> {
  if (disparando) return
  disparando = true
  try {
    const agora = new Date()
    for (const [espacoId, dados] of [...porEspaco]) {
      // a janela fechou ou trocou de espaço: o relógio daquele espaço para, sem digitar nada
      if (donoDe(espacoId) !== dados.janela) {
        porEspaco.delete(espacoId)
        continue
      }
      for (const rotina of vencidas(dados.rotinas, agora)) {
        // 2.0: durante a troca de conta a vez fica vencida e roda uma vez quando o cartão é solto (nunca "pulou")
        if (idSeguradoNaConta(rotina.terminal)) {
          adiadas.add(rotina.id)
          continue
        }
        const resultado = await dispararNoTerminal(rotina.terminal, rotina.texto)
        // adiada pela troca e o cartão ainda ocupado (a fila dele soltou junto): continua vencida, sem virar "pulou"
        if (adiadas.has(rotina.id) && (resultado === 'ocupado' || resultado === 'pergunta')) continue
        adiadas.delete(rotina.id)
        const em = new Date()
        // digitar leva tempo: a lista pode ter mudado no meio (pausa pela página, rotina apagada)
        const atual = dados.rotinas.find((r) => r.id === rotina.id)
        if (!atual) continue
        const calculada = aplicarDisparo(rotina, resultado, em)
        // quem mexeu durante o disparo manda: a pausa atual fica, e uma próxima vez já refeita (ao religar) também
        const depois: Rotina = { ...calculada, pausada: atual.pausada, ...(atual.proxima !== rotina.proxima ? { proxima: atual.proxima } : {}) }
        // a conta nova fica aqui na hora: sem isso, a mesma rotina venceria de novo no passo seguinte,
        // antes de a janela devolver a lista atualizada
        dados.rotinas = dados.rotinas.map((r) => (r.id === rotina.id ? depois : r))
        avisar(dados.janela, { id: rotina.id, espacoId, resultado, em: em.toISOString(), proxima: depois.proxima })
      }
    }
  } finally {
    disparando = false
  }
}

export function registrarRotinas(): void {
  ipcMain.on(CANAIS_ROTINAS.definir, (evento, espacoId: unknown, lista: unknown) => {
    // sem exigirDono (que lança): num `send` da janela, uma exceção não tem para onde voltar — aqui basta
    // não aceitar lista de quem não é dono do espaço
    if (typeof espacoId !== 'string' || !Array.isArray(lista) || donoDe(espacoId) !== evento.sender.id) return
    const rotinas = lista.filter((r): r is Rotina => rotinaValida(r as Rotina))
    if (!rotinas.length) porEspaco.delete(espacoId)
    else porEspaco.set(espacoId, { janela: evento.sender.id, rotinas })
  })

  relogio = setInterval(() => void conferir(), PASSO)
  relogio.unref?.()
}

/** Para o relógio (o app fechando). */
export function pararRotinas(): void {
  if (relogio) clearInterval(relogio)
  relogio = null
  porEspaco.clear()
}

/** As rotinas que o relógio conhece de um espaço aberto numa janela (com a conta de agora); undefined se nenhuma janela o manda. */
export function rotinasDoRelogio(espacoId: string): Rotina[] | undefined {
  const dados = porEspaco.get(espacoId)
  // a janela fechou ou trocou de espaço e o `conferir` ainda não limpou: o relógio velho não vale
  return dados && donoDe(espacoId) === dados.janela ? dados.rotinas : undefined
}

/**
 * "Digitar agora": digita e conta como execução (último resultado e contagem), sem mexer na próxima vez.
 * Espaço com janela: o relógio e a janela (que grava no espaço) recebem o aviso, como num disparo; sem janela, grava no disco.
 */
async function testarRotina(espacoId: string, rotina: Rotina): Promise<ResultadoDaRotina> {
  const resultado = await dispararNoTerminal(rotina.terminal, rotina.texto)
  const em = new Date()
  // digitar leva segundos: quem é dono do espaço, a lista e a rotina podem ter mudado (janela abriu/fechou, pausa,
  // apagada). Tudo é relido AQUI, e a rotina atual (não a lida antes) recebe o resultado
  const donoAgora = donoDe(espacoId)
  const dadosAgora = donoAgora !== undefined ? porEspaco.get(espacoId) : undefined
  if (dadosAgora && donoAgora !== undefined) {
    const atual = dadosAgora.rotinas.find((r) => r.id === rotina.id)
    if (!atual) return resultado
    const nova = aplicarTeste(atual, resultado, em)
    dadosAgora.rotinas = dadosAgora.rotinas.map((r) => (r.id === rotina.id ? nova : r))
    avisar(dadosAgora.janela, { id: rotina.id, espacoId, resultado, em: em.toISOString(), proxima: nova.proxima })
  } else if (donoAgora === undefined) {
    const atual = rotinasSalvas(espacoId).rotinas.find((r) => r.id === rotina.id)
    if (atual) gravarRotinaSalva(espacoId, aplicarTeste(atual, resultado, em))
  }
  return resultado
}

/**
 * Pausar, religar ou testar uma rotina de QUALQUER espaço (as páginas gerais). Espaço com janela: muda o relógio e
 * avisa a janela dona, que grava no espaço. Espaço sem janela: grava no disco (o relógio dele já está parado).
 */
export async function agirNaRotina(espacoId: string, id: string, acao: AcaoNaRotina): Promise<ResultadoDaRotina | 'ok' | 'erro'> {
  const dono = donoDe(espacoId)
  const dados = dono !== undefined ? porEspaco.get(espacoId) : undefined
  const lista = dados?.rotinas ?? (dono === undefined ? rotinasSalvas(espacoId).rotinas : [])
  const rotina = lista.find((r) => r.id === id)
  if (!rotina) return 'erro'
  if (acao === 'testar') return testarRotina(espacoId, rotina)
  const pausada = acao === 'pausar'
  // ao voltar, a próxima vez é contada de agora: uma rotina pausada por dias não dispara tudo de uma vez
  const nova: Rotina = { ...rotina, pausada, ...(pausada ? {} : { proxima: proximaDe(rotina.quando, new Date()).toISOString() }) }
  if (!rotinaValida(nova)) return 'erro'
  if (dados && dono !== undefined) {
    dados.rotinas = lista.map((r) => (r.id === id ? nova : r))
    const conteudo = webContents.fromId(dono)
    const aviso: AvisoDePausa = { espacoId, id, pausada, proxima: nova.proxima }
    if (conteudo && !conteudo.isDestroyed()) conteudo.send(CANAIS_PANORAMA.pausou, aviso)
    return 'ok'
  }
  return dono === undefined && gravarRotinaSalva(espacoId, nova) ? 'ok' : 'erro'
}
