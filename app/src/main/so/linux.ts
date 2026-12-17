// Linux (1.9.19, P1): o socket do `ork` vai para `XDG_RUNTIME_DIR` (por usuário, 0700) quando há; senão a pasta temporária.
import { tmpdir } from 'node:os'
import { posix } from 'node:path'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { criarPosix } from './posix.ts'
import type { PastasDoUsuario, SistemaOperacional } from './tipos.ts'

export function pastaDoSocketLinux(env: NodeJS.ProcessEnv = process.env): string {
  const xdg = env.XDG_RUNTIME_DIR
  return xdg && posix.isAbsolute(xdg) ? xdg : tmpdir()
}

/** XDG: `XDG_DATA_HOME` e `XDG_CONFIG_HOME` se forem caminhos absolutos; senão `~/.local/share` e `~/.config`. */
export function pastasLinux(env: NodeJS.ProcessEnv, casa: string): PastasDoUsuario {
  const abs = (v: string | undefined): string | null => (v && posix.isAbsolute(v) ? v : null)
  return { casa, dadosLocais: abs(env.XDG_DATA_HOME) ?? posix.join(casa, '.local', 'share'), configuracao: abs(env.XDG_CONFIG_HOME) ?? posix.join(casa, '.config') }
}

const NOMES_DE_NAVEGADOR = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable']

/** Os nomes de sempre em cada pasta do PATH, e depois os lugares fixos (pacote do Chrome, snap). Sem repetir. */
export function navegadoresLinux(env: NodeJS.ProcessEnv): string[] {
  const pastas = (env.PATH ?? '').split(':').map((p) => p.trim()).filter((p) => posix.isAbsolute(p))
  const candidatos = [
    ...NOMES_DE_NAVEGADOR.flatMap((nome) => pastas.map((p) => posix.join(p, nome))),
    '/opt/google/chrome/chrome',
    '/snap/bin/chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge'
  ]
  return [...new Set(candidatos)]
}

export const linux: SistemaOperacional = criarPosix({
  nome: 'linux',
  plataforma: 'linux',
  argumentosDoShell: [],
  pastaDoSocket: () => pastaDoSocketLinux(),
  limiteDoSocket: 107,
  pastasDoUsuario: pastasLinux,
  navegadores: (env) => navegadoresLinux(env)
})
