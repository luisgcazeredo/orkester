// Histórico do chat (1.9.13, frente E): o cache de EXIBIÇÃO da conversa de cada cartão, em
// `~/.orkester/chats/<cartão>.jsonl` (uma linha JSON por evento já normalizado), e a leitura do .jsonl do Claude para
// preencher o que as rodadas feitas no terminal não deixaram no cache. A conversa de verdade é do Claude; isto só
// serve para o cartão desenhar a conversa na hora ao reabrir o app. Sem Electron: a raiz entra por parâmetro.
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { EventoDoChat } from '../shared/chat'
// Node executa as provas TypeScript direto e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo.
import { lerConversaDoClaude, mesclarHistorico, type ItemDoHistorico } from '../shared/historicoDoClaude.ts'

/** Teto do arquivo de cada cartão: passou disso, o início é cortado. */
export const LIMITE_DO_CACHE = 2 * 1024 * 1024
/** Da conversa do Claude só se lê a cauda: arquivos chegam a 30 MB (E0.10). */
export const CAUDA_DO_CLAUDE = 8 * 1024 * 1024
/** Texto de um resultado de ferramenta guardado no cache. */
const MAX_RESULTADO = 2_000
/** Cada texto da entrada de uma ferramenta (um Write grande cabe; o resto o cache de 2 MB não aguenta). */
const MAX_CAMPO_DA_ENTRADA = 20_000

const CARTAO_VALIDO = /^[A-Za-z0-9_-]{1,80}$/
const SESSAO_VALIDA = /^[0-9a-f-]{36}$/i

/**
 * `~/.orkester/chats`, a mesma raiz do resto dos dados (`dados.ts`: `ORK_DADOS`, ou `orkester-autoteste` em temp
 * no autoteste). Repetido aqui para as provas não puxarem o Electron; mudou lá, muda aqui.
 */
export function pastaDosChats(): string {
  const raiz = process.argv.includes('--autoteste') ? join(tmpdir(), 'orkester-autoteste') : process.env.ORK_DADOS || join(homedir(), '.orkester')
  return join(raiz, 'chats')
}

/** O que vai para o cache: falas, ferramentas, resultados, decisões e avisos. Pedaços ao vivo e estado não. */
export function gravavel(e: EventoDoChat): boolean {
  switch (e.tipo) {
    case 'usuario':
    case 'texto':
    case 'pensamento':
    case 'ferramenta':
    case 'resultado':
    case 'permissao-resolvida':
    case 'modo':
    case 'fim':
    case 'aviso':
      return true
    default:
      return false
  }
}

/** Corta o que pode ser enorme (resultado de comando, conteúdo de Write) para o cache caber. */
function enxugar(e: EventoDoChat): EventoDoChat {
  if (e.tipo === 'resultado' && e.texto.length > MAX_RESULTADO) return { ...e, texto: `${e.texto.slice(0, MAX_RESULTADO)}…` }
  if (e.tipo === 'ferramenta') {
    const entrada: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(e.entrada)) entrada[k] = typeof v === 'string' && v.length > MAX_CAMPO_DA_ENTRADA ? `${v.slice(0, MAX_CAMPO_DA_ENTRADA)}…` : v
    return { ...e, entrada }
  }
  return e
}

/** Lê no máximo `max` bytes do fim do arquivo; se cortou, a primeira linha (quebrada) é descartada. */
function lerCauda(arquivo: string, max: number): string {
  const tamanho = statSync(arquivo).size
  if (tamanho <= max) return readFileSync(arquivo, 'utf8')
  const fd = openSync(arquivo, 'r')
  try {
    const buf = Buffer.alloc(max)
    readSync(fd, buf, 0, max, tamanho - max)
    const texto = buf.toString('utf8')
    const quebra = texto.indexOf('\n')
    return quebra < 0 ? '' : texto.slice(quebra + 1)
  } finally {
    closeSync(fd)
  }
}

function itemDaLinha(linha: string): ItemDoHistorico | null {
  try {
    const o: unknown = JSON.parse(linha)
    if (typeof o !== 'object' || o === null) return null
    const { t, e } = o as { t?: unknown; e?: unknown }
    if (typeof t !== 'number' || typeof e !== 'object' || e === null || typeof (e as { tipo?: unknown }).tipo !== 'string') return null
    return { t, evento: e as EventoDoChat }
  } catch {
    return null
  }
}

export interface HistoricoDoChat {
  /** Acrescenta ao cache do cartão (só o que `gravavel`), e poda o início se passou de 2 MB. */
  anexar(cartao: string, eventos: EventoDoChat[], agora?: number): void
  /** O que está guardado do cartão, em ordem; linha estragada é pulada. */
  ler(cartao: string): ItemDoHistorico[]
  /** Tira a ÚLTIMA linha do cache numa gravação só (arquivo .tmp + rename, como a poda). */
  tirarUltimo(cartao: string): void
  /** Apaga o cache do cartão (cartão apagado). */
  apagar(cartao: string): void
  /** Apaga o cache de todo cartão que não está em `existentes` (cartão apagado com o app fechado). */
  limparOrfaos(existentes: Iterable<string>): number
}

/** O cache em `raiz` (a pasta `chats`). `limite` só muda nas provas. */
export function criarHistorico(raiz: string = pastaDosChats(), limite: number = LIMITE_DO_CACHE): HistoricoDoChat {
  /** Depois de podar sobra isto (folga para não reescrever o arquivo a cada acréscimo). */
  const sobra = Math.floor(limite * 0.75)
  const arquivoDe = (cartao: string): string | null => (CARTAO_VALIDO.test(cartao) ? join(raiz, `${cartao}.jsonl`) : null)
  /** Tamanho em disco conhecido por cartão, para não consultar o disco a cada acréscimo. */
  const tamanhos = new Map<string, number>()

  function podar(arquivo: string): number {
    const texto = readFileSync(arquivo, 'utf8')
    const bytes = Buffer.from(texto, 'utf8')
    // corta o início até sobrar `sobra` bytes, recomeçando numa linha inteira
    let inicio = Math.max(0, bytes.length - sobra)
    while (inicio < bytes.length && bytes[inicio - 1] !== 0x0a && inicio > 0) inicio++
    const resto = bytes.subarray(inicio)
    const tmp = `${arquivo}.tmp`
    writeFileSync(tmp, resto)
    renameSync(tmp, arquivo)
    return resto.length
  }

  return {
    anexar(cartao, eventos, agora = Date.now()) {
      const arquivo = arquivoDe(cartao)
      if (!arquivo) return
      const linhas = eventos.filter(gravavel).map((e) => `${JSON.stringify({ t: agora, e: enxugar(e) })}\n`)
      if (linhas.length === 0) return
      try {
        mkdirSync(raiz, { recursive: true })
        const novos = linhas.join('')
        appendFileSync(arquivo, novos)
        const conhecido = tamanhos.get(cartao)
        let tamanho = conhecido === undefined ? statSync(arquivo).size : conhecido + Buffer.byteLength(novos)
        if (tamanho > limite) tamanho = podar(arquivo)
        tamanhos.set(cartao, tamanho)
      } catch {
        // cache é só de exibição: falhar ao gravar nunca derruba o chat
        tamanhos.delete(cartao)
      }
    },
    ler(cartao) {
      const arquivo = arquivoDe(cartao)
      if (!arquivo || !existsSync(arquivo)) return []
      try {
        const itens: ItemDoHistorico[] = []
        for (const linha of lerCauda(arquivo, limite).split('\n')) {
          if (!linha) continue
          const item = itemDaLinha(linha)
          if (item) itens.push(item)
        }
        return itens
      } catch {
        return []
      }
    },
    tirarUltimo(cartao) {
      const arquivo = arquivoDe(cartao)
      if (!arquivo || !existsSync(arquivo)) return
      tamanhos.delete(cartao)
      try {
        const linhas = readFileSync(arquivo, 'utf8').split('\n').filter(Boolean)
        linhas.pop()
        const tmp = `${arquivo}.tmp`
        writeFileSync(tmp, linhas.length ? `${linhas.join('\n')}\n` : '')
        renameSync(tmp, arquivo)
      } catch {
        // cache é só de exibição
      }
    },
    apagar(cartao) {
      const arquivo = arquivoDe(cartao)
      tamanhos.delete(cartao)
      if (!arquivo) return
      try {
        rmSync(arquivo, { force: true })
        rmSync(`${arquivo}.tmp`, { force: true })
      } catch {
        // some sozinho na próxima limpeza de órfãos
      }
    },
    limparOrfaos(existentes) {
      const vivos = new Set(existentes)
      let apagados = 0
      try {
        for (const nome of readdirSync(raiz)) {
          const m = /^(.+)\.jsonl$/.exec(nome)
          if (m && !vivos.has(m[1])) {
            this.apagar(m[1])
            apagados++
          }
        }
      } catch {
        // pasta ainda não existe: nada a limpar
      }
      return apagados
    }
  }
}

/** Acha `<id>.jsonl` em `<pastaClaude>/projects/*` (o Claude guarda por pasta do projeto; a CLI também procura em todas). */
export function acharConversaDoClaude(sessao: string, pastaClaude: string): string | null {
  if (!SESSAO_VALIDA.test(sessao)) return null
  const projetos = join(pastaClaude, 'projects')
  try {
    for (const p of readdirSync(projetos)) {
      const arquivo = join(projetos, p, `${sessao}.jsonl`)
      if (existsSync(arquivo)) return arquivo
    }
  } catch {
    // sem pasta do Claude: sem histórico
  }
  return null
}

/** As falas e ferramentas da conversa do Claude (só a cauda do arquivo), com a marca `doTerminal`. */
export function lerHistoricoDoClaude(sessao: string, pastaClaude: string, cauda: number = CAUDA_DO_CLAUDE): ItemDoHistorico[] {
  const arquivo = acharConversaDoClaude(sessao, pastaClaude)
  if (!arquivo) return []
  try {
    return lerConversaDoClaude(lerCauda(arquivo, cauda)).itens
  } catch {
    return []
  }
}

/** O que a tela desenha ao reabrir: o cache do cartão mais o que veio do terminal (marcado `doTerminal`). */
export function historicoCompleto(historico: HistoricoDoChat, cartao: string, sessao: string | undefined, pastaClaude: string): ItemDoHistorico[] {
  const cache = historico.ler(cartao)
  if (!sessao) return cache
  return mesclarHistorico(cache, lerHistoricoDoClaude(sessao, pastaClaude))
}

// ---------- leitura assíncrona e com cache (M3 da revisão A+E) ----------
// `chat:ligar` roda no processo principal, que também move todos os terminais: ler até 8 MB do .jsonl do Claude e
// interpretá-lo linha a linha de forma síncrona, a cada vista que monta, congelava tudo. Aqui: leitura assíncrona, o
// caminho achado fica guardado por sessão e o resultado só é refeito quando o arquivo muda (tamanho ou data).

/** No máximo isto de itens vão para a tela de uma vez (os mais recentes). */
export const MAX_ITENS_DO_RETRATO = 800

const cacheDoClaude = new Map<string, { arquivo: string; chave: string; itens: ItemDoHistorico[] }>()

async function acharAsync(sessao: string, pastaClaude: string, lembrado?: string): Promise<string | null> {
  const { access, readdir } = await import('node:fs/promises')
  if (lembrado) {
    try {
      await access(lembrado)
      return lembrado
    } catch {
      // mudou de lugar: procura de novo
    }
  }
  const projetos = join(pastaClaude, 'projects')
  try {
    for (const p of await readdir(projetos)) {
      const arquivo = join(projetos, p, `${sessao}.jsonl`)
      try {
        await access(arquivo)
        return arquivo
      } catch {
        // não está nesta pasta
      }
    }
  } catch {
    // sem pasta do Claude: sem histórico
  }
  return null
}

export async function lerHistoricoDoClaudeAsync(sessao: string, pastaClaude: string, cauda: number = CAUDA_DO_CLAUDE): Promise<ItemDoHistorico[]> {
  if (!SESSAO_VALIDA.test(sessao)) return []
  const { open, stat } = await import('node:fs/promises')
  const antes = cacheDoClaude.get(sessao)
  const arquivo = await acharAsync(sessao, pastaClaude, antes?.arquivo)
  if (!arquivo) return []
  try {
    const st = await stat(arquivo)
    const chave = `${st.size}:${st.mtimeMs}`
    if (antes && antes.arquivo === arquivo && antes.chave === chave) return antes.itens
    const fd = await open(arquivo, 'r')
    let texto: string
    try {
      const max = Math.min(st.size, cauda)
      const buf = Buffer.alloc(max)
      await fd.read(buf, 0, max, st.size - max)
      texto = buf.toString('utf8')
      if (st.size > cauda) {
        const quebra = texto.indexOf('\n')
        texto = quebra < 0 ? '' : texto.slice(quebra + 1)
      }
    } finally {
      await fd.close()
    }
    const itens = lerConversaDoClaude(texto).itens
    cacheDoClaude.set(sessao, { arquivo, chave, itens })
    return itens
  } catch {
    return []
  }
}

/** `historicoCompleto` sem travar o principal, só com os últimos `MAX_ITENS_DO_RETRATO`. */
export async function historicoCompletoAsync(historico: HistoricoDoChat, cartao: string, sessao: string | undefined, pastaClaude: string): Promise<ItemDoHistorico[]> {
  const cache = historico.ler(cartao)
  const todos = sessao ? mesclarHistorico(cache, await lerHistoricoDoClaudeAsync(sessao, pastaClaude)) : cache
  return todos.length > MAX_ITENS_DO_RETRATO ? todos.slice(-MAX_ITENS_DO_RETRATO) : todos
}

/** Esquece o que ficou guardado da conversa (cartão apagado). */
export function esquecerLeituraDoClaude(sessao: string): void {
  cacheDoClaude.delete(sessao)
}
