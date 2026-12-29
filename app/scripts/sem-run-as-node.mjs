// Roda um comando de shell com ELECTRON_RUN_AS_NODE removido do ambiente.
// Substitui o `set "ELECTRON_RUN_AS_NODE="` (só existe no cmd) dos scripts do package.json,
// para os mesmos `npm run` valerem no Windows, Linux e Mac. Uso: node scripts/sem-run-as-node.mjs "<comando>"
import { spawn } from 'node:child_process'

const comando = process.argv.slice(2).join(' ')
if (!comando) {
  console.error('uso: node scripts/sem-run-as-node.mjs "<comando>"')
  process.exit(2)
}
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const filho = spawn(comando, { shell: true, stdio: 'inherit', env })
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, () => filho.kill(sinal))
filho.on('exit', (codigo, sinal) => {
  // em hexa porque é assim que a queda nativa se reconhece (0xc0000005, 0xc0000409); no Git Bash os dois viram outra coisa
  if (codigo || sinal) console.error(`sem-run-as-node: saiu com ${sinal ?? `${codigo} (0x${(codigo >>> 0).toString(16)})`}`)
  process.exit(codigo ?? (sinal ? 1 : 0))
})
