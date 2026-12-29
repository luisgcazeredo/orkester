import { session } from 'electron'
import { esperarSaidas } from './saidaDosPty'

/** Cabe dentro do prazo duro de 5 s do `sairDoApp`, e corre junto com o fechamento do navegador. */
const PRAZO_MS = 1500

/** O que o Chromium ainda não pôs no disco: preferências da janela (localStorage) e os cookies dos portais. */
function descarregar(): Promise<unknown> {
  const pedidos: Array<Promise<unknown>> = []
  // as partições das páginas "+" e do nó Código ficam de fora: são só de memória
  for (const ses of [() => session.defaultSession, () => session.fromPartition('persist:portal')]) {
    try {
      const s = ses()
      s.flushStorageData()
      pedidos.push(s.cookies.flushStore())
    } catch {
      // sair não depende disto
    }
  }
  return Promise.allSettled(pedidos)
}

/** Antes de desmontar o Node (`app.quit` ou `app.exit`), com os terminais já encerrados. Nunca rejeita nem passa do prazo. */
export async function prepararSaida(): Promise<void> {
  let relogio: NodeJS.Timeout | undefined
  const prazo = new Promise<void>((r) => (relogio = setTimeout(r, PRAZO_MS)))
  const [sobraram] = await Promise.all([esperarSaidas(PRAZO_MS), Promise.race([descarregar(), prazo])])
  clearTimeout(relogio)
  if (sobraram) console.warn(`[saída] ${sobraram} terminal(is) não avisaram a saída em ${PRAZO_MS} ms; fechando mesmo assim`)
}
