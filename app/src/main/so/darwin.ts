// Mac (1.9.19, P1): login shell (o PATH do Homebrew vem do perfil) e socket na pasta temporária do usuário.
import { tmpdir } from 'node:os'
import { posix } from 'node:path'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { criarPosix } from './posix.ts'
import type { PastasDoUsuario, SistemaOperacional } from './tipos.ts'

export function pastasMac(_env: NodeJS.ProcessEnv, casa: string): PastasDoUsuario {
  const dados = posix.join(casa, 'Library', 'Application Support')
  return { casa, dadosLocais: dados, configuracao: dados }
}

/** Os apps de sempre: em `/Applications` e na pasta `Applications` do usuário. Chrome primeiro. */
export function navegadoresMac(casa: string): string[] {
  const apps = [
    ['Google Chrome', 'Google Chrome'],
    ['Chromium', 'Chromium'],
    ['Microsoft Edge', 'Microsoft Edge']
  ]
  return ['/Applications', posix.join(casa, 'Applications')].flatMap((raiz) => apps.map(([app, exe]) => posix.join(raiz, app + '.app', 'Contents', 'MacOS', exe)))
}

export const mac: SistemaOperacional = criarPosix({
  nome: 'mac',
  plataforma: 'darwin',
  argumentosDoShell: ['-l'],
  pastaDoSocket: () => tmpdir(),
  limiteDoSocket: 103,
  pastasDoUsuario: pastasMac,
  navegadores: (_env, casa) => navegadoresMac(casa)
})
