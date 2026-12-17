// Windows (1.9.19, A0): tudo o que era `process.platform === 'win32'` no app, movido sem mudar o comportamento.
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join, win32 } from 'node:path'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { acharArquivoNoPath, atalhosCmdESh, existePid, matarPorPid } from './comum.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { criarBarraDeTarefas } from './barraWindows.ts'
import type { BarraDeTarefas, PastasDoUsuario, Processo, SistemaOperacional } from './tipos.ts'

const sistemaRaiz = (): string => process.env.SystemRoot || process.env.windir || 'C:\\Windows'
const TASKKILL = (): string => join(sistemaRaiz(), 'System32', 'taskkill.exe')
const POWERSHELL = (): string => join(sistemaRaiz(), 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
// pid, pai e FILETIME (100 ns desde 1601) de cada processo, um por linha
const COMANDO_LISTA =
  'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 })" }'
const ARGS_LISTA = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', COMANDO_LISTA]
const DE_1601_A_1970_MS = 11_644_473_600_000n

/** Lê a saída da lista do Windows: "pid pai filetime" por linha. */
export function lerListaWindows(texto: string): Processo[] | null {
  const lista: Processo[] = []
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = bruta.trim()
    if (!linha) continue
    const m = /^(\d+)\s+(\d+)\s*(.*)$/.exec(linha)
    if (!m) continue
    let nasceu = 0
    if (/^\d+$/.test(m[3]) && m[3] !== '0') nasceu = Number(BigInt(m[3]) / 10_000n - DE_1601_A_1970_MS)
    lista.push({ pid: Number(m[1]), pai: Number(m[2]), nasceu })
  }
  return lista.length ? lista : null
}

/**
 * O `taskkill` saiu com erro: foi falha de verdade ou só corrida? O `/T` mata de baixo para cima, e o `cmd /c` raiz
 * sai sozinho quando o filho dele morre; aí o taskkill não acha mais a raiz ("não há ocorrência da tarefa") e sai com
 * 128 (prova #127: sob carga, metade das vezes). O código não separa isso de "acesso negado" (negado + sumido também dá
 * 128), então decide o texto, linha a linha (as linhas sem número, como "Razão: …", não contam):
 * - toda linha com número cita o pid do próprio app como pai ("processo filho de PID <app>"): o taskkill ACHOU a raiz
 *   viva, então o `/T` já tinha varrido a árvore dela, e só a raiz sumiu no meio (R4, Revisor #127). "O processo X não
 *   foi encontrado" não cita pai: a raiz já tinha saído antes, o `/T` não varreu nada e órfãos podem seguir vivos;
 *   erro num descendente também não cita o app. Nos dois casos: falha (lista + reserva);
 * - e todo outro número dessas linhas é de processo que não existe mais (negado: o pid segue vivo → falha).
 * Sem nenhuma linha com número: falha.
 */
export function soFalhaDeQuemSumiu(saidaDeErro: string, existe: (pid: number) => boolean, proprio = process.pid): boolean {
  const linhas = saidaDeErro
    .split(/\r?\n/)
    .map((l) => [...l.matchAll(/\d+/g)].map((m) => Number(m[0])))
    .filter((ns) => ns.length > 0)
  return linhas.length > 0 && linhas.every((ns) => ns.includes(proprio) && ns.every((p) => p === proprio || (p > 0 && !existe(p))))
}

/** Onde o Windows guarda os dados do usuário (`%LOCALAPPDATA%` e `%APPDATA%`, ou o lugar padrão sob a pasta pessoal). */
export function pastasWindows(env: NodeJS.ProcessEnv = process.env, casa: string = homedir()): PastasDoUsuario {
  return { casa, dadosLocais: env.LOCALAPPDATA || win32.join(casa, 'AppData', 'Local'), configuracao: env.APPDATA || win32.join(casa, 'AppData', 'Roaming') }
}

/** Chrome e Edge instalados do jeito de sempre (o Chrome primeiro; sem a variável, o caminho padrão do Windows). */
export function navegadoresWindows(env: NodeJS.ProcessEnv = process.env, casa: string = homedir()): string[] {
  const pf = env.ProgramFiles ?? 'C:\\Program Files'
  const pf86 = env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
  const local = pastasWindows(env, casa).dadosLocais
  return [
    win32.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    win32.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    win32.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    win32.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    win32.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe')
  ]
}

/** O script que fecha, pelo perfil, o Chrome/Edge que ficou de pé (o caminho do perfil vai pela variável ORK_PERFIL). */
const COMANDO_FECHAR_PERFIL = [
  `Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'"`,
  `Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:ORK_PERFIL) }`,
  `ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
].join(' | ')

let barra: BarraDeTarefas | null = null

export const windows: SistemaOperacional = {
  nome: 'windows',
  plataforma: 'win32',
  caixaInsensivel: true,
  acharNoPath: (nome, env = process.env) => acharArquivoNoPath(nome, env, env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD'),
  pastasDoUsuario: pastasWindows,
  navegadores: navegadoresWindows,
  nomesIguais: (a, b) => a.toLowerCase() === b.toLowerCase(),
  comandoLimparTela: () => 'Clear-Host',
  fecharNavegadorDoPerfil: (perfil) =>
    new Promise((resolver) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', COMANDO_FECHAR_PERFIL],
        { windowsHide: true, timeout: 15000, env: { ...process.env, ORK_PERFIL: `--user-data-dir=${perfil}` } },
        () => resolver()
      )
    }),
  barraDeTarefas: () => (barra ??= criarBarraDeTarefas()),
  shellPadrao: () => ({ arquivo: 'powershell.exe', argumentos: ['-NoLogo'], rotulo: 'Terminal' }),
  ptyOpcoes: () => ({ useConpty: true }),
  listarProcessos: (prazoMs) =>
    new Promise((pronto) => {
      execFile(POWERSHELL(), ARGS_LISTA, { windowsHide: true, timeout: prazoMs, maxBuffer: 8 * 1024 * 1024 }, (erro, saida) => pronto(erro ? null : lerListaWindows(String(saida))))
    }),
  listarProcessosJa: (prazoMs) => {
    const r = spawnSync(POWERSHELL(), ARGS_LISTA, { windowsHide: true, timeout: prazoMs, killSignal: 'SIGKILL', maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' })
    return r.status === 0 ? lerListaWindows(r.stdout) : null
  },
  matarArvore: (raiz) =>
    new Promise((pronto) => {
      execFile(TASKKILL(), ['/PID', String(raiz), '/T', '/F'], { windowsHide: true, timeout: 10_000, encoding: 'latin1' }, (erro, _saida, saidaDeErro) =>
        // erro com código numérico = o taskkill rodou e saiu ≠ 0 (prazo e falha ao abrir não contam)
        pronto(!erro || (typeof erro.code === 'number' && !erro.killed && soFalhaDeQuemSumiu(String(saidaDeErro), existePid)))
      )
    }),
  matarArvores: (raizes, prazoMs) => {
    if (!raizes.length) return true
    const args = [...raizes.flatMap((r) => ['/PID', String(r)]), '/T', '/F']
    const r = spawnSync(TASKKILL(), args, { windowsHide: true, timeout: prazoMs, killSignal: 'SIGKILL', stdio: ['ignore', 'ignore', 'pipe'], encoding: 'latin1' })
    if (r.status === 0) return true
    // passou do prazo (status null) é falha; saiu com código: só corrida se todo pid citado no erro já sumiu
    return r.status !== null && !r.error && soFalhaDeQuemSumiu(r.stderr, existePid)
  },
  /**
   * `kill()` do node-pty no Windows **não é síncrono** (encerra o shell depois de um `fork` interno, que ninguém espera):
   * na saída do app o processo principal morre antes, e ficam rodando as árvores de Node do `claude`/`codex` e dos
   * servidores MCP (revisão de 10/11/2026). `taskkill /T` resolve pela raiz: mata o shell e tudo o que desceu dele.
   */
  encerrarArvores: (pids, prazoMs) => {
    if (!pids.length) return
    try {
      execFileSync('taskkill', ['/F', '/T', ...pids.flatMap((pid) => ['/PID', String(pid)])], { timeout: prazoMs, windowsHide: true, stdio: 'ignore' })
    } catch {
      // processo que já saiu faz o taskkill devolver erro: é o resultado que queríamos
    }
  },
  matarUm: (pid) => void matarPorPid(pid),
  existe: existePid,
  fecharSocket: () => {},
  enderecoDoPipe: (id) => `\\\\.\\pipe\\orkester-${id}`,
  atalhosDoOrk: (pasta, node) => atalhosCmdESh(pasta, node)
}
