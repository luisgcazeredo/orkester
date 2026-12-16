// Mac (1.9.19, P1): login shell (o PATH do Homebrew vem do perfil) e socket na pasta temporária do usuário.
import { tmpdir } from 'node:os'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { criarPosix } from './posix.ts'
import type { SistemaOperacional } from './tipos.ts'

export const mac: SistemaOperacional = criarPosix({
  nome: 'mac',
  plataforma: 'darwin',
  argumentosDoShell: ['-l'],
  pastaDoSocket: () => tmpdir(),
  limiteDoSocket: 103
})
