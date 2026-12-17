// Base comum de Linux e Mac (1.9.19, P1): shell do ambiente, `ps`, kill de árvore e de grupo, socket, atalho `ork` sh.
// O pty do node-pty faz `setsid` no filho, então o pid do cartão é também o id do grupo: `kill(-pid)` leva quem ficou
// no grupo; quem se desligou dele (setsid/daemon) a gente acha pela lista de processos (pai → filhos).
import { execFile, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync } from 'node:fs'
import { homedir } from 'node:os'
import { posix } from 'node:path'
const { isAbsolute, join } = posix
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { acharArquivoNoPath, existePid, lerListaPs } from './comum.ts'
import type { PastasDoUsuario, Processo, SistemaOperacional } from './tipos.ts'

const PROG = 'ps'
const ARGS = ['-A', '-o', 'pid=,ppid=,lstart=']
// o `lstart` sai no idioma do sistema; em C o Date.parse lê sempre
const AMBIENTE_PS = (): NodeJS.ProcessEnv => ({ ...process.env, LC_ALL: 'C', LANG: 'C' })

/** Todos os descendentes de `raiz` (filhos, netos…), sem a raiz; seguro contra ciclos da lista. */
export function descendentes(lista: readonly Processo[], raiz: number): number[] {
  const filhos = new Map<number, number[]>()
  for (const p of lista) {
    if (p.pid === p.pai) continue
    const l = filhos.get(p.pai)
    if (l) l.push(p.pid)
    else filhos.set(p.pai, [p.pid])
  }
  const vistos = new Set<number>([raiz])
  const fila = [raiz]
  const saida: number[] = []
  for (let i = 0; i < fila.length; i++) {
    for (const f of filhos.get(fila[i]) ?? []) {
      if (vistos.has(f)) continue
      vistos.add(f)
      saida.push(f)
      fila.push(f)
    }
  }
  return saida
}

/** pid que nunca se mata por aqui: 0 e negativos (grupo do chamador / todos), 1 (init) e o que não é inteiro. */
const ehPidMatavel = (pid: number): boolean => Number.isInteger(pid) && pid > 1

/** SIGKILL; `true` = foi ou já não existia (corrida de quem saiu sozinho). Falha de verdade (EPERM) = `false`. */
function matar(alvo: number): boolean {
  try {
    process.kill(alvo, 'SIGKILL')
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ESRCH'
  }
}

/** O processo e todos os seus ancestrais (de baixo para cima), pela lista; o próprio `pid` entra. */
export function ancestrais(lista: readonly Processo[], pid: number): number[] {
  const pai = new Map<number, number>()
  for (const p of lista) pai.set(p.pid, p.pai)
  const saida = [pid]
  const vistos = new Set([pid])
  for (let atual = pai.get(pid); atual !== undefined && atual > 0 && !vistos.has(atual); atual = pai.get(atual)) {
    vistos.add(atual)
    saida.push(atual)
  }
  return saida
}

/** Resultado do `ps -p`: `ausente` só quando o ps provou que não existe (sai com 1 e sem linha); erro/prazo = `incerto`. */
export type LeituraDeUm = { estado: 'existe'; processo: Processo } | { estado: 'ausente' } | { estado: 'incerto' }

/** Classifica a saída de `ps -p <pid>` (pura, para a prova): status null/erro/prazo ou outro código = incerto. */
export function classificarPsDeUm(pid: number, status: number | null, erro: unknown, saida: string): LeituraDeUm {
  if (erro || status === null) return { estado: 'incerto' }
  const achado = status === 0 ? lerListaPs(saida)?.find((p) => p.pid === pid) : undefined
  if (achado) return { estado: 'existe', processo: achado }
  if (status === 1 && saida.trim() === '') return { estado: 'ausente' }
  return { estado: 'incerto' }
}

/** Lê um processo só, agora (pid, pai, nascimento). */
export function lerUmProcesso(pid: number): LeituraDeUm {
  const r = spawnSync(PROG, ['-o', 'pid=,ppid=,lstart=', '-p', String(pid)], { windowsHide: true, timeout: 3000, killSignal: 'SIGKILL', encoding: 'utf8', env: AMBIENTE_PS() })
  return classificarPsDeUm(pid, r.status, r.error, r.stdout ?? '')
}

/** `true` = mesmo nascimento, ou provado ausente (já saiu); pid reaproveitado ou dúvida (erro/prazo do ps) = `false`. */
export function mesmoProcesso(leitura: LeituraDeUm, nasceu: number): boolean {
  return leitura.estado === 'ausente' || (leitura.estado === 'existe' && leitura.processo.nasceu === nasceu)
}

export interface DepsDoKill {
  /** O pid do app (as provas trocam). */
  proprio: number
  /** Confere agora o processo: `true` = é o mesmo (mesmo nascimento) ou provadamente já saiu; `false` = pid reaproveitado ou dúvida (não mata). */
  mesmo(pid: number, nasceu: number): boolean
  matar(alvo: number): boolean
}

const depsReais = (): DepsDoKill => ({
  proprio: process.pid,
  mesmo: (pid, nasceu) => mesmoProcesso(lerUmProcesso(pid), nasceu),
  matar
})

/**
 * Mata a árvore de `raiz` pela lista tirada ANTES (depois, os órfãos já foram para o init). Só mata o que a lista prova
 * ser nosso, e confere o nascimento logo antes de cada kill (pid reaproveitado = outro processo = não mata):
 * - sem lista, ou raiz com nascimento desconhecido: na dúvida não mata (`false`); raiz fora da lista: já saiu (`true`);
 * - a raiz tem de descender do app (um pty dele); o app, o pai dele e qualquer ancestral dele nunca entram, porque o
 *   `kill(-grupo)` levaria o próprio Orkester e o job de quem o abriu;
 * - ordem: o grupo da raiz (líder de sessão no pty), os descendentes de baixo para cima, a raiz.
 */
export function matarArvoreCom(raiz: number, lista: readonly Processo[] | null, deps: DepsDoKill = depsReais()): boolean {
  if (!ehPidMatavel(raiz) || !lista) return false
  const dela = lista.find((p) => p.pid === raiz)
  if (!dela) return true
  if (dela.nasceu <= 0) return false
  if (ancestrais(lista, deps.proprio).includes(raiz)) return false
  if (!ancestrais(lista, raiz).includes(deps.proprio)) return false
  const nascimento = new Map(lista.map((p) => [p.pid, p.nasceu]))
  let ok = true
  if (deps.mesmo(raiz, dela.nasceu)) {
    if (!deps.matar(-raiz)) ok = false // ESRCH (não era líder) já conta como ok dentro de matar
  } else return true // o pid é outro processo agora: o nosso já saiu
  for (const pid of descendentes(lista, raiz).reverse()) {
    const n = nascimento.get(pid) ?? 0
    if (!ehPidMatavel(pid) || n <= 0 || pid === deps.proprio) continue
    if (deps.mesmo(pid, n) && !deps.matar(pid)) ok = false
  }
  if (deps.mesmo(raiz, dela.nasceu) && !deps.matar(raiz)) ok = false
  return ok
}

/** Aspas simples para o sh: o caminho vira texto puro (`$`, crase, `"` e `\` não expandem); `'` vira `'\''`. */
export function aspasDoSh(texto: string): string {
  return `'${texto.replace(/'/g, `'\\''`)}'`
}

/** O `ork` fora do Windows: só o script sh, com o Node do sistema gravado entre aspas simples. */
export function atalhoSh(pasta: string, node: string | null): Array<{ arquivo: string; conteudo: string; executavel: boolean }> {
  return [
    {
      arquivo: join(pasta, 'ork'),
      conteudo: [
        '#!/bin/sh',
        '# Orkester: o comando dos agentes (so funciona dentro de um terminal do app)',
        'if [ -z "$ORK_PIPE" ]; then echo "ork: so funciona dentro de um terminal do Orkester" >&2; exit 2; fi',
        node ? `exec ${aspasDoSh(node)} "$ORK_CLI" "$@"` : 'ELECTRON_RUN_AS_NODE=1 exec "$ORK_NODE" "$ORK_CLI" "$@"',
        ''
      ].join('\n'),
      executavel: true
    }
  ]
}

/** Onde mora o socket: `base` se couber no limite do sistema (sockaddr_un), senão `/tmp`. */
export function enderecoDoSocket(id: string, base: string, limite: number): string {
  const nome = `orkester-${id}.sock`
  const candidato = join(base, nome)
  return candidato.length <= limite ? candidato : join('/tmp', nome)
}

/**
 * Pasta só do usuário (0700) onde o socket mora, para ninguém mais nem listar o nome nem dar `connect`:
 * `<base>/orkester-<uid>`; só serve se for diretório de verdade (não link), do próprio usuário e fechado aos outros.
 * Sem isso (ou sem caber no limite do caminho), uma pasta nova `mkdtemp` em 0700. `null` = não deu.
 */
export function pastaPrivada(base: string, id: string, limite: number, uid: number | undefined = process.getuid?.()): string | null {
  const cabe = (pasta: string): boolean => join(pasta, `orkester-${id}.sock`).length <= limite
  try {
    const fixa = join(base, `orkester-${uid ?? 'u'}`)
    if (cabe(fixa)) {
      mkdirSync(fixa, { recursive: true, mode: 0o700 })
      const st = lstatSync(fixa)
      if (st.isDirectory() && !st.isSymbolicLink() && (uid === undefined || st.uid === uid)) {
        chmodSync(fixa, 0o700)
        return fixa
      }
    }
  } catch {
    // cai no mkdtemp
  }
  for (const raizTemp of [base, '/tmp']) {
    try {
      const pasta = mkdtempSync(join(raizTemp, 'ork-'))
      chmodSync(pasta, 0o700)
      if (cabe(pasta)) return pasta
    } catch {
      // próxima
    }
  }
  return null
}

/** O socket só do dono (0600), logo depois do `listen`; engole o erro (já a pasta 0700 o protege). */
export function fecharSocket(endereco: string): void {
  try {
    chmodSync(endereco, 0o600)
  } catch {
    // sem o arquivo ainda: a pasta é a defesa principal
  }
}

export interface OpcoesPosix {
  nome: 'linux' | 'mac'
  plataforma: NodeJS.Platform
  /** Argumentos do shell (no Mac, `-l`: o Terminal.app abre login shell e o PATH do Homebrew vem daí). */
  argumentosDoShell: string[]
  /** Pasta do socket (Linux: `XDG_RUNTIME_DIR`; Mac: a temporária do usuário). */
  pastaDoSocket(): string
  /** Máximo do caminho do socket: 107 no Linux, 103 no Mac (o sistema reserva o NUL). */
  limiteDoSocket: number
  /** Onde ficam os dados do usuário (Linux: XDG; Mac: Library/Application Support). */
  pastasDoUsuario(env: NodeJS.ProcessEnv, casa: string): PastasDoUsuario
  /** Chrome/Edge/Chromium deste SO, do preferido ao último. */
  navegadores(env: NodeJS.ProcessEnv, casa: string): string[]
}

/** Os pids de navegador (do app, ou de qualquer um) que têm este perfil na linha de comando (`ps -A -o pid=,args=`); nunca o `proprio`. */
export function pidsDoPerfil(textoPs: string, perfil: string, proprio: number = process.pid): number[] {
  const marca = `--user-data-dir=${perfil}`
  const pids: number[] = []
  for (const bruta of textoPs.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(bruta)
    if (!m) continue
    const pid = Number(m[1])
    const args = m[2]
    const i = args.indexOf(marca)
    if (i < 0 || pid === proprio || !ehPidMatavel(pid)) continue
    // a marca é um argumento inteiro: depois dela vem o fim ou um espaço (perfil "/x/nav" não pega "/x/nav2")
    const antes = i === 0 || args[i - 1] === ' '
    const resto = args.slice(i + marca.length)
    if (antes && (resto === '' || resto[0] === ' ') && ehExecutavelDeNavegador(args.slice(0, i))) pids.push(pid)
  }
  return pids
}

const NOMES_DE_NAVEGADOR = /^(chrome|chromium|chromium-browser|google-chrome(-stable)?|msedge|microsoft-edge(-stable)?|brave(-browser)?|Google Chrome|Microsoft Edge|Brave Browser)$/

/** O executável (tudo antes do primeiro argumento "--x"; no Mac o nome pode ter espaço) é de navegador: um `grep --user-data-dir=...` não conta. */
function ehExecutavelDeNavegador(antesDaMarca: string): boolean {
  const exe = antesDaMarca.split(' --')[0].trim()
  return NOMES_DE_NAVEGADOR.test(exe.slice(exe.lastIndexOf('/') + 1))
}

/** O shell do usuário (`$SHELL`) se existir; senão o que todo Unix tem. */
export function escolherShell(env: NodeJS.ProcessEnv = process.env, existe: (c: string) => boolean = existsSync): string {
  const meu = env.SHELL
  if (meu && isAbsolute(meu) && existe(meu)) return meu
  return ['/bin/bash', '/bin/zsh', '/bin/sh'].find(existe) ?? '/bin/sh'
}

export function criarPosix(o: OpcoesPosix): SistemaOperacional {
  const listarJa = (prazoMs: number): Processo[] | null => {
    const r = spawnSync(PROG, ARGS, { windowsHide: true, timeout: prazoMs, killSignal: 'SIGKILL', maxBuffer: 8 * 1024 * 1024, encoding: 'utf8', env: AMBIENTE_PS() })
    return r.status === 0 ? lerListaPs(r.stdout) : null
  }
  const listar = (prazoMs: number): Promise<Processo[] | null> =>
    new Promise((pronto) => {
      execFile(PROG, ARGS, { windowsHide: true, timeout: prazoMs, maxBuffer: 8 * 1024 * 1024, env: AMBIENTE_PS() }, (erro, saida) => pronto(erro ? null : lerListaPs(String(saida))))
    })
  return {
    nome: o.nome,
    plataforma: o.plataforma,
    caixaInsensivel: o.nome === 'mac',
    acharNoPath: (nome, env = process.env) => acharArquivoNoPath(nome, env, undefined),
    pastasDoUsuario: (env = process.env, casa = homedir()) => o.pastasDoUsuario(env, casa),
    navegadores: (env = process.env, casa = homedir()) => o.navegadores(env, casa),
    // fora do Windows maiúscula e minúscula contam (o Claude grava a chave do projeto exata)
    nomesIguais: (a, b) => a === b,
    comandoLimparTela: () => 'clear',
    fecharNavegadorDoPerfil: (perfil) =>
      new Promise((resolver) => {
        execFile(PROG, ['-A', '-ww', '-o', 'pid=,args='], { timeout: 15000, maxBuffer: 16 * 1024 * 1024, env: AMBIENTE_PS() }, (erro, saida) => {
          if (!erro) for (const pid of pidsDoPerfil(String(saida), perfil)) matar(pid)
          resolver()
        })
      }),
    barraDeTarefas: () => null,
    shellPadrao: () => ({ arquivo: escolherShell(), argumentos: [...o.argumentosDoShell], rotulo: 'Terminal' }),
    ptyOpcoes: () => ({}),
    listarProcessos: listar,
    listarProcessosJa: listarJa,
    // a lista é tirada ANTES de matar: depois, os órfãos já foram para o init e ninguém mais acha o pai
    matarArvore: async (raiz) => matarArvoreCom(raiz, await listar(5000)),
    matarArvores: (raizes, prazoMs) => {
      if (!raizes.length) return true
      const lista = listarJa(prazoMs)
      return raizes.map((r) => matarArvoreCom(r, lista)).every(Boolean)
    },
    encerrarArvores: (pids, prazoMs) => {
      if (!pids.length) return
      const lista = listarJa(prazoMs)
      for (const p of pids) matarArvoreCom(p, lista)
    },
    matarUm: (pid) => {
      if (ehPidMatavel(pid) && pid !== process.pid && pid !== process.ppid) matar(pid)
    },
    existe: existePid,
    fecharSocket,
    enderecoDoPipe: (id) => {
      const pasta = pastaPrivada(o.pastaDoSocket(), id, o.limiteDoSocket)
      return pasta ? join(pasta, `orkester-${id}.sock`) : enderecoDoSocket(id, o.pastaDoSocket(), o.limiteDoSocket)
    },
    // fora do Windows só o script sh serve (o .cmd não teria quem executar)
    atalhosDoOrk: atalhoSh
  }
}

