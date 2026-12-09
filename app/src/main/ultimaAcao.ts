import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { UltimaAcao } from '../shared/api'
import type { EventoDoChat } from '../shared/chat'

// 1.9.14 (A0 → D1): a última ação de cada agente, para o painel do time. Memória, e (#383) um arquivo pequeno em
// ~/.orkester (`usarArquivoDeAcoes`) para sobreviver a fechar o app. Quem anota: `registrar()` (main/espera.ts, verbos do `ork`: a única linha de D1 nesse arquivo) e
// `publicarDoChat` (main/terminais.ts, frente A: última ferramenta/fala de quem está em chat). Quem lê: main/panorama.ts.
// Texto curto em português, corte em LETRAS letras. Sem Electron aqui: dá para provar com `node --test`.

/** Tamanho máximo do texto da última ação (o painel mostra numa linha). */
export const LETRAS_DA_ACAO = 80

const acoes = new Map<string, UltimaAcao>()
const ouvintes = new Set<(id: string) => void>()

/** Uma linha só, sem espaço sobrando, cortada em `max` letras com reticências. */
export function resumirAcao(texto: string, max = LETRAS_DA_ACAO): string {
  const limpo = texto.replace(/\s+/g, ' ').trim()
  return limpo.length <= max ? limpo : `${limpo.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

/** Anota a última ação do cartão `id`. Texto vazio não anota. Nunca lança (é extra, como o registro). */
export function anotarAcao(id: string, texto: string, agora: Date = new Date()): void {
  try {
    if (typeof id !== 'string' || !id || typeof texto !== 'string') return
    const resumo = resumirAcao(texto)
    if (!resumo) return
    acoes.set(id, { texto: resumo, em: agora.toISOString() })
    agendarGravacao()
    for (const o of [...ouvintes]) {
      try {
        o(id)
      } catch {
        // um ouvinte ruim não derruba quem anota
      }
    }
  } catch {
    // extra: não atrapalha o comando
  }
}

/** A última ação anotada do cartão; null = nada desde que o app abriu. */
export function ultimaAcaoDe(id: string): UltimaAcao | null {
  return acoes.get(id) ?? null
}

/** Esquece o cartão (sessão encerrada de vez / cartão apagado). */
export function esquecerAcao(id: string): void {
  if (acoes.delete(id)) agendarGravacao()
}

// ---------- guardado em disco (#383) ----------

const MAX_GUARDADAS = 400
let arquivo: string | null = null
let gravando: ReturnType<typeof setTimeout> | null = null

function gravarAgora(): void {
  gravando = null
  if (!arquivo) return
  try {
    const todas = [...acoes.entries()].sort((a, b) => (a[1].em < b[1].em ? 1 : -1)).slice(0, MAX_GUARDADAS)
    const tmp = `${arquivo}.tmp`
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(todas)), 'utf8')
    renameSync(tmp, arquivo)
  } catch {
    // extra: sem disco, a última ação fica só na memória
  }
}

function agendarGravacao(): void {
  if (!arquivo || gravando) return
  gravando = setTimeout(gravarAgora, 1500)
  gravando.unref?.()
}

/** Liga o arquivo: lê o que havia (sem pisar no que já foi anotado agora) e passa a gravar a cada mudança, no máximo 1 vez a cada 1,5 s. */
export function usarArquivoDeAcoes(caminho: string): void {
  arquivo = caminho
  try {
    if (!existsSync(caminho)) return
    const lido = JSON.parse(readFileSync(caminho, 'utf8')) as Record<string, unknown>
    for (const [id, v] of Object.entries(lido ?? {})) {
      const a = v as Partial<UltimaAcao> | null
      if (!a || typeof a.texto !== 'string' || typeof a.em !== 'string' || acoes.has(id)) continue
      acoes.set(id, { texto: resumirAcao(a.texto), em: a.em })
    }
  } catch {
    // arquivo ruim: recomeça vazio (a próxima gravação o troca)
  }
}

/** Grava já o que está pendente (fechar o app). */
export function gravarAcoesJa(): void {
  if (gravando) clearTimeout(gravando)
  gravarAgora()
}

/** Ouvinte de mudança (D1 liga ao aviso `time:mudou` da janela dona). Devolve a função que desliga. */
export function aoAnotarAcao(ouvinte: (id: string) => void): () => void {
  ouvintes.add(ouvinte)
  return () => {
    ouvintes.delete(ouvinte)
  }
}

// ---------- o que vira texto ----------

const nomeDoArquivo = (caminho: unknown): string => (typeof caminho === 'string' && caminho ? (caminho.split(/[\\/]/).filter(Boolean).pop() ?? caminho) : 'arquivo')
const texto = (v: unknown): string => (typeof v === 'string' ? v : '')

/**
 * O que um verbo do `ork` (o `comando` que `registrar()` grava) diz na última ação de quem o rodou. `null` = não é
 * ação do agente (entrega da caixa, primeiro pedido, passagem desfeita…): não anota.
 */
export function acaoDoComando(comando: string, paraNome: string | null, detalhe = ''): string | null {
  const alvo = paraNome ? ` "${paraNome}"` : ''
  switch (comando) {
    case 'pedir':
      return `Pediu a${alvo || ' alguém'}`
    case 'abrir':
      return `Abriu${alvo || ' um agente'}`
    case 'entregar': {
      const tarefa = detalhe.match(/#\d+/)?.[0]
      return tarefa ? `Entregou ${tarefa}` : `Entregou a${alvo || ' quem pediu'}`
    }
    case 'teclas':
      return `Apertou ${detalhe || 'teclas'} em${alvo || ' um agente'}`
    case 'limpar':
      return `Zerou o contexto de${alvo || ' um agente'}`
    case 'motor':
      return `Trocou o motor de${alvo || ' um agente'}`
    case 'fechar':
      return `Fechou${alvo || ' um agente'}`
    case 'passar':
      return `Passou o papel a${alvo || ' outro agente'}`
    case 'sair':
      return 'Saiu'
    default:
      return null
  }
}

/**
 * O que um evento do chat diz na última ação de quem está em chat (a ferramenta que rodou, a fala, o fim da rodada).
 * `null` = pedaço sem interesse (texto parcial, estado, ao vivo, resultado): não anota nem troca a anterior.
 */
export function acaoDoEvento(ev: EventoDoChat): string | null {
  switch (ev.tipo) {
    case 'ferramenta': {
      const e = ev.entrada ?? {}
      const nome = ev.nome
      if (nome === 'Bash') return `Rodando ${resumirAcao(texto(e.command) || 'um comando', 60)}`
      if (nome === 'Write') return `Gravou ${nomeDoArquivo(e.file_path)}`
      if (nome === 'Edit' || nome === 'MultiEdit' || nome === 'NotebookEdit') return `Editou ${nomeDoArquivo(e.file_path ?? e.notebook_path)}`
      if (nome === 'Read') return `Leu ${nomeDoArquivo(e.file_path)}`
      if (nome === 'Grep' || nome === 'Glob') return `Procurou ${resumirAcao(texto(e.pattern) || 'no projeto', 50)}`
      if (nome === 'WebFetch' || nome === 'WebSearch') return 'Pesquisou na web'
      if (nome === 'Task' || nome === 'Agent') return 'Chamou um ajudante'
      if (nome === 'TodoWrite') return 'Atualizou a lista de passos'
      return `Usou ${nome.replace(/^mcp__/, '').replace(/__/g, ' · ')}`
    }
    case 'permissao':
      return `Pediu permissão: ${ev.pedido.ferramenta}`
    case 'texto':
      return ev.pai ? null : ev.texto.trim() ? `Respondeu: ${resumirAcao(ev.texto, 60)}` : null
    case 'usuario':
      if (ev.para) return null // 1.9.14 (M5): "Você → agente" não é recebimento deste agente
      return ev.de ? `Recebeu recado de ${ev.de}` : 'Recebeu uma mensagem'
    case 'fim':
      return ev.resultado === 'ok' ? 'Terminou a rodada' : ev.resultado === 'interrompida' ? 'Foi interrompido' : 'A rodada acabou com erro'
    default:
      return null
  }
}

/**
 * 1.9.14 (item 3c): a última ação de quem roda em TERMINAL (não há evento de chat para ler; a tela não se lê). Vem da mudança
 * de situação que o principal já conhece. Verbo do `ork` e entrega, quando houve, são mais informativos e ganham: ao
 * voltar para 'livre' só diz "Terminou" se nada foi anotado desde que ele começou a trabalhar.
 * `antes` = a situação anterior e desde quando (undefined = primeira vez que se vê); `ultima` = o que já estava anotado.
 */
const DA_SITUACAO = new Set(['Começou a trabalhar', 'Espera sua resposta'])

export function acaoDaMudanca(antes: { situacao: string; desde: string } | undefined, depois: string, ultima: UltimaAcao | null): string | null {
  if (antes?.situacao === depois) return null
  switch (depois) {
    case 'trabalhando':
      return 'Começou a trabalhar'
    case 'pergunta':
      return 'Espera sua resposta'
    case 'encerrado':
      return antes ? 'Saiu' : null
    case 'livre':
      // só quem estava trabalhando "terminou"; e só se nenhuma ação mais específica veio no meio. A própria "Começou a
      // trabalhar" / "Espera sua resposta" (anotada depois do `desde`, por esta mesma função) não conta como específica:
      // antes ela travava o "Terminou" e o painel dizia "livre · Começou a trabalhar" (#383)
      if (antes?.situacao === 'trabalhando') return !ultima || ultima.em < antes.desde || DA_SITUACAO.has(ultima.texto) ? 'Terminou' : null
      if (antes?.situacao === 'pergunta') return ultima && DA_SITUACAO.has(ultima.texto) ? 'Seguiu depois da pergunta' : null
      return null
    default:
      return null
  }
}
