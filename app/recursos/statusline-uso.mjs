// Statusline do Orkester para o Claude em TERMINAL (1.9.17, frente B). O Claude manda um JSON no stdin a cada mudança;
// daqui sai SÓ `rate_limits` e `model.id` (nada da conversa, nada de caminho ou id de sessão), gravado por troca atômica
// no arquivo do 1º argumento. Sem rede. Nunca falha: o Claude mostra o que sair daqui na linha de status.
// Uso: node statusline-uso.mjs <arquivo.json>
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const LINHA = 'Orkester · uso'
const alvo = process.argv[2]

const ler = async () => {
  let texto = ''
  process.stdin.setEncoding('utf8')
  for await (const pedaco of process.stdin) texto += pedaco
  return texto
}

try {
  const entrada = JSON.parse((await ler()).replace(/^\uFEFF/, ''))
  const limites = entrada && typeof entrada === 'object' ? entrada.rate_limits : undefined
  // sem `rate_limits` (a 1ª leitura da sessão, antes da resposta) não há o que gravar: o arquivo anterior continua valendo
  if (alvo && limites && typeof limites === 'object' && !Array.isArray(limites)) {
    const modelo = entrada.model && typeof entrada.model.id === 'string' ? entrada.model.id.slice(0, 80) : undefined
    const saida = { rate_limits: limites, em: Date.now() }
    if (modelo) saida.model = { id: modelo }
    mkdirSync(dirname(alvo), { recursive: true })
    const temp = `${alvo}.${process.pid}.tmp`
    try {
      writeFileSync(temp, JSON.stringify(saida), 'utf8')
      renameSync(temp, alvo)
    } catch (e) {
      try { unlinkSync(temp) } catch { /* nada a apagar */ }
      throw e
    }
  }
} catch {
  // entrada estranha ou sem disco: só mostra a linha
}
process.stdout.write(LINHA)
