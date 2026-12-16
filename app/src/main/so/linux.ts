// Linux (1.9.19, P1): o socket do `ork` vai para `XDG_RUNTIME_DIR` (por usuário, 0700) quando há; senão a pasta temporária.
import { tmpdir } from 'node:os'
import { posix } from 'node:path'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { criarPosix } from './posix.ts'
import type { SistemaOperacional } from './tipos.ts'

export function pastaDoSocketLinux(env: NodeJS.ProcessEnv = process.env): string {
  const xdg = env.XDG_RUNTIME_DIR
  return xdg && posix.isAbsolute(xdg) ? xdg : tmpdir()
}

export const linux: SistemaOperacional = criarPosix({
  nome: 'linux',
  plataforma: 'linux',
  argumentosDoShell: [],
  pastaDoSocket: () => pastaDoSocketLinux(),
  limiteDoSocket: 107
})
