// Camada de sistema operacional (1.9.19, A0/P1). Único lugar do app que olha `process.platform`.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { windows } from './windows.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { linux } from './linux.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { mac } from './darwin.ts'
import type { SistemaOperacional } from './tipos.ts'

export type { BarraDeTarefas, PastasDoUsuario, Processo, SistemaOperacional } from './tipos.ts'

/** O sistema de uma plataforma do Node (as provas escolhem a que querem). Fora Windows e Mac, vale o Linux. */
export function sistemaDe(plataforma: NodeJS.Platform): SistemaOperacional {
  if (plataforma === 'win32') return windows
  if (plataforma === 'darwin') return mac
  return linux
}

export const sistema: SistemaOperacional = sistemaDe(process.platform)
