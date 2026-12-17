// 1.9.17 (frente B): põe a statusline do Orkester no comando de um Claude em TERMINAL (para a janela de 5 h aparecer no selo).
// `comStatusline(comando, deps)` devolve o comando com UM `--settings` (o do cartão + o nosso `statusLine`, gravado num arquivo
// do Orkester) ou o MESMO comando quando não deve injetar (não é Claude, o cartão ou o global já têm `statusLine`, `--settings`
// ilegível, sem script ou sem disco). O `terminais.ts` (frente A) chama isto só para Claude em terminal, nunca em chat.
// Nunca lê nem escreve `~/.claude.json`; o `~/.claude/settings.json` é só lido.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path'
// Node executa as provas TypeScript direto e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo.
import { mesclarSettings, type StatusLineDoClaude } from '../shared/statusline.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo.
import { ARQUIVO_DA_STATUSLINE } from '../shared/usoDaConta.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo.
import { sistema } from './so/index.ts'

export interface DepsDaStatusline {
  /** `<dados do Orkester>/uso`: onde moram o arquivo de uso e os settings gerados. */
  pastaDeUso: string
  /** Caminho do `statusline-uso.mjs` (`app/recursos/` em dev, `resources/recursos/` empacotado). `undefined`/inexistente = não injeta. */
  script: string | undefined
  /** O `~/.claude/settings.json` tem `statusLine`? */
  globalTemStatusLine(): boolean
  /** O projeto (`.claude/settings.json` ou `.claude/settings.local.json` na pasta do cartão) tem `statusLine`? Ausente = não. */
  projetoTemStatusLine?(): boolean
  lerArquivo(caminho: string): string | null
  /** Grava por troca atômica; `false` = sem disco. */
  gravar(caminho: string, texto: string): boolean
  existe(caminho: string): boolean
  /** Há `node` no PATH agora? O comando da statusline é `node ...`: sem ele o Claude mostraria erro, então não se injeta. */
  temNode(): boolean
  /** Pasta do cartão: um `--settings` relativo vale a partir dela. Sem ela, caminho relativo = não injeta. */
  cwd?: string
}

interface Token {
  texto: string
  ini: number
  fim: number
}
const TOKEN = /(?:"[^"]*"|'[^']*'|\S)+/g
const semAspas = (s: string): string => s.replace(/^(["'])(.*)\1$/, '$2')
const ehClaude = (t: string | undefined): boolean => !!t && /^claude(\.exe|\.cmd)?$/i.test(t.replace(/^.*[\\/]/, ''))
const aspas = (s: string): string => `"${s}"`
/** Caracteres que PowerShell, bash ou cmd interpretam dentro de aspas duplas: caminho com eles não recebe a statusline. */
const CARACTER_PERIGOSO = /["'`$%!\r\n]/

/** O `statusLine` do Orkester: `node "<script>" "<arquivo de uso>"`. */
export function statusLineDoOrkester(script: string, arquivoDeUso: string): StatusLineDoClaude {
  return { type: 'command', command: `node ${aspas(script)} ${aspas(arquivoDeUso)}` }
}

export function comStatusline(comando: string, d: DepsDaStatusline): string {
  try {
    if (!d.script || !d.existe(d.script) || !d.temNode() || CARACTER_PERIGOSO.test(d.script) || CARACTER_PERIGOSO.test(d.pastaDeUso)) return comando
    const tokens: Token[] = [...comando.matchAll(TOKEN)].map((m) => ({ texto: m[0], ini: m.index ?? 0, fim: (m.index ?? 0) + m[0].length }))
    if (!ehClaude(semAspas(tokens[0]?.texto ?? ''))) return comando
    // acha o `--settings` do cartão (forma `--settings valor` ou `--settings=valor`); mais de um = ambíguo, não mexe
    const achados: Array<{ ini: number; fim: number; valor: string | undefined }> = []
    for (let i = 1; i < tokens.length; i++) {
      const t = tokens[i].texto
      if (t === '--settings') {
        const v = tokens[i + 1]
        if (!v || v.texto.startsWith('-')) return comando
        achados.push({ ini: tokens[i].ini, fim: v.fim, valor: semAspas(v.texto) })
        i++
      } else if (t.startsWith('--settings=')) achados.push({ ini: tokens[i].ini, fim: tokens[i].fim, valor: semAspas(t.slice('--settings='.length)) })
    }
    if (achados.length > 1) return comando
    const arquivoDeUso = join(d.pastaDeUso, ARQUIVO_DA_STATUSLINE)
    // `--settings` relativo é lido na pasta do cartão, não na do Orkester; sem a pasta, não dá para saber qual arquivo é
    let valor = achados[0]?.valor
    if (valor && !valor.trim().startsWith('{') && !isAbsolute(valor)) {
      if (!d.cwd) return comando
      valor = resolve(d.cwd, valor)
    }
    const mesclado = mesclarSettings(valor,statusLineDoOrkester(d.script, arquivoDeUso), d.globalTemStatusLine() || !!d.projetoTemStatusLine?.(), d.lerArquivo)
    if (!mesclado.ok) return comando
    const texto = JSON.stringify(mesclado.settings, null, 2)
    const nome = `settings-terminal-${createHash('sha1').update(texto).digest('hex').slice(0, 12)}.json`
    const arquivo = join(d.pastaDeUso, nome)
    if (CARACTER_PERIGOSO.test(arquivo) || !d.gravar(arquivo, texto)) return comando
    // tira só o `--settings` antigo: o resto da linha (inclusive espaços dentro de aspas) fica como está
    const sem = achados[0] ? `${comando.slice(0, achados[0].ini).trimEnd()} ${comando.slice(achados[0].fim).trimStart()}`.trim() : comando.trimEnd()
    return `${sem} --settings ${aspas(arquivo)}`
  } catch {
    return comando
  }
}

/**
 * A linha que o TERMINAL digita no shell: só a do agente Claude recebe a statusline (Codex e shell passam iguais). O chat não
 * usa esta função: ele abre o Claude por `argumentosDoChat`, sem shell e sem statusline.
 */
export const linhaDeTerminalComStatusline = (agente: string, linha: string, d: DepsDaStatusline): string => (agente === 'claude' ? comStatusline(linha, d) : linha)

/** Onde o Claude guarda o settings do usuário (`CLAUDE_CONFIG_DIR` ou `~/.claude`). Só leitura. */
export const settingsGlobalDoClaude = (): string => join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'settings.json')

/** O executável está em alguma pasta do PATH? (`PATHEXT` no Windows; nada de caminho fixo.) */
export function achaNoPath(nome: string, path: string = process.env.PATH ?? process.env.Path ?? '', pathext: string = sistema.nome === 'windows' ? (process.env.PATHEXT ?? '.EXE;.CMD') : ''): boolean {
  const exts = ['', ...pathext.split(';').filter(Boolean)]
  for (const pasta of path.split(delimiter).filter(Boolean)) for (const e of exts) if (existsSync(join(pasta.replace(/^"|"$/g, ''), nome + e))) return true
  return false
}

export function depsReaisDaStatusline(raiz: string = process.env.ORK_DADOS || join(homedir(), '.orkester'), cwd?: string): DepsDaStatusline {
  const lerArquivo = (c: string): string | null => {
    try {
      return readFileSync(c, 'utf8')
    } catch {
      return null
    }
  }
  const empacotado = typeof process.resourcesPath === 'string' ? join(process.resourcesPath, 'recursos', 'statusline-uso.mjs') : ''
  // em desenvolvimento o principal roda de `app/out/main`: o script mora em `app/recursos`
  const emDev = join(__dirname, '..', '..', 'recursos', 'statusline-uso.mjs')
  const script = [empacotado, emDev].find((c) => c && existsSync(c))
  const temStatusLine = (caminho: string): boolean => {
    const t = lerArquivo(caminho)
    if (t === null) return false
    try {
      const o: unknown = JSON.parse(t.replace(/^\uFEFF/, ''))
      return !!o && typeof o === 'object' && (o as Record<string, unknown>).statusLine !== undefined
    } catch {
      return true // ilegível: na dúvida não esconde a dele
    }
  }
  return {
    pastaDeUso: join(raiz, 'uso'),
    cwd,
    script,
    globalTemStatusLine: () => temStatusLine(settingsGlobalDoClaude()),
    projetoTemStatusLine: () => !!cwd && ['settings.json', 'settings.local.json'].some((n) => temStatusLine(join(cwd, '.claude', n))),
    lerArquivo,
    gravar: (c, texto) => {
      try {
        mkdirSync(dirname(c), { recursive: true })
        const temp = `${c}.${process.pid}.tmp`
        try {
          writeFileSync(temp, texto, 'utf8')
          renameSync(temp, c)
        } catch (e) {
          try {
            unlinkSync(temp)
          } catch {
            // nada a apagar
          }
          throw e
        }
        return true
      } catch {
        return false
      }
    },
    existe: existsSync,
    temNode: () => achaNoPath('node')
  }
}
