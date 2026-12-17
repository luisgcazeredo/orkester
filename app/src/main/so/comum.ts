// O que Windows e os outros sistemas compartilham (1.9.19, A0): movido de `mcpFora/arvore.ts` e `instalarOrk.ts`, sem mudar.
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { acharNoPath } from '../../shared/acharPrograma.ts'
import type { Processo } from './tipos.ts'

/** O pid existe (pode ser outro processo com o mesmo pid). */
export function existePid(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

export function matarPorPid(pid: number): boolean {
  try {
    process.kill(pid, 'SIGKILL')
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ESRCH'
  }
}

/** Lê a saída do `ps -A -o pid=,ppid=,lstart=`: "pid pai lstart...". */
export function lerListaPs(texto: string): Processo[] | null {
  const lista: Processo[] = []
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = bruta.trim()
    if (!linha) continue
    const m = /^(\d+)\s+(\d+)\s*(.*)$/.exec(linha)
    if (!m) continue
    let nasceu = 0
    if (m[3]) {
      const t = Date.parse(m[3])
      nasceu = Number.isFinite(t) ? t : 0
    }
    lista.push({ pid: Number(m[1]), pai: Number(m[2]), nasceu })
  }
  return lista.length ? lista : null
}

/** O `ork` no PATH dos terminais: um .cmd (PowerShell e cmd) e um script sh (o Git Bash do Claude Code). */
export function atalhosCmdESh(pasta: string, node: string | null): Array<{ arquivo: string; conteudo: string; executavel: boolean }> {
  return [
    {
      arquivo: join(pasta, 'ork.cmd'),
      conteudo: [
        '@echo off',
        'rem Orkester: o comando dos agentes (so funciona dentro de um terminal do app)',
        'if not defined ORK_PIPE (echo ork: so funciona dentro de um terminal do Orkester 1>&2 & exit /b 2)',
        'setlocal',
        'set ELECTRON_RUN_AS_NODE=1',
        node ? `"${node}" "%ORK_CLI%" %*` : '"%ORK_NODE%" "%ORK_CLI%" %*',
        'exit /b %ERRORLEVEL%',
        ''
      ].join('\r\n'),
      executavel: false
    },
    {
      arquivo: join(pasta, 'ork'),
      conteudo: [
        '#!/bin/sh',
        '# Orkester: o comando dos agentes (so funciona dentro de um terminal do app)',
        'if [ -z "$ORK_PIPE" ]; then echo "ork: so funciona dentro de um terminal do Orkester" >&2; exit 2; fi',
        node ? `exec "${node}" "$ORK_CLI" "$@"` : 'ELECTRON_RUN_AS_NODE=1 exec "$ORK_NODE" "$ORK_CLI" "$@"',
        ''
      ].join('\n'),
      executavel: true
    }
  ]
}

/** O programa está em alguma pasta do PATH (arquivo de verdade, não pasta)? `pathext` só no Windows. Não roda nada. */
export function acharArquivoNoPath(nome: string, env: NodeJS.ProcessEnv, pathext: string | undefined): string | null {
  const ehArquivo = (c: string): boolean => {
    try {
      return existsSync(c) && statSync(c).isFile()
    } catch {
      return false
    }
  }
  return acharNoPath(nome, env.PATH ?? env.Path ?? '', pathext, ehArquivo)
}
