// Automações (1.9.6): "quando X, faça Y" por espaço, no arquivo `~/.orkester/espacos/<id>/automacoes.json`.
// Puro de propósito: o processo principal lê, grava e dispara (main/automacoes.ts); aqui fica o que vale — o formato,
// a validação do arquivo (não confiável), se uma regra combina com um evento, as travas contra laço e excesso, a frase
// que a página e o `ork automacao ver` mostram e o resumo do evento que vai junto do recado. As provas rodam no Node.
//
// Agentes e colunas são guardados pelo id (o do cartão, estável entre reaberturas; o da coluna do kanban).
import type { QuandoDaRotina } from './modelo.ts'
// Node executa as provas TypeScript diretamente e precisa da extensão nestes imports de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { descricaoDe, MAX_MINUTOS, MIN_MINUTOS, proximaDe } from './rotinas.ts'
// @ts-expect-error idem
import { limparTextoDoRecado } from './paginas.ts'

export const MAX_NOME = 80
export const MAX_TEXTO = 2000
export const MAX_COMANDO = 500
export const MAX_TITULO = 120
export const MAX_DESCRICAO = 4000
export const MAX_CONTEM = 80
/** O texto do aviso ao usuário (uma linha, no canto da janela). */
export const MAX_AVISO = 300
export const MIN_POR_HORA = 1
export const MAX_POR_HORA = 30
export const POR_HORA_PADRAO = 6
/** Somando todas as regras de um espaço, por hora (decisão 3a do Luís). */
export const POR_HORA_NO_ESPACO = 30
/** Entre dois disparos da mesma regra: o evento que chega antes disso espera a vez (até `MAX_NA_ESPERA` por regra). */
export const INTERVALO_MINIMO = 60_000
/** Eventos que esperam o intervalo de uma regra; passou disso, o evento é descartado (e contado no histórico). */
export const MAX_NA_ESPERA = 3
/**
 * "A cada N min": a regra precisa de teto por hora ≥ ⌈60/N⌉, senão o próprio relógio a desligaria por excesso. Com o
 * teto máximo (30 por hora), o menor intervalo é 2 min.
 */
export const MIN_MINUTOS_DA_AUTOMACAO = Math.ceil(60 / MAX_POR_HORA)
/** O nome de quem grava pela página (sem `id`): o usuário. */
export const NOME_DO_USUARIO = 'Usuário'
/** Profundidade máxima de uma cadeia de regras (regra que dispara regra…). */
export const MAX_ELOS = 3
/** Por quanto tempo um recado de automação marca a cadeia do agente que o recebeu. */
export const VALIDADE_DA_CADEIA = 30 * 60_000
export const LIMITE_DO_HISTORICO = 200
/** Livre por este tempo depois de trabalhar = "parou" (o mesmo `PARADO_PARA_AVISO` da caixa). */
export const PARADO_PARA_EVENTO = 20_000
/** Numa pergunta, mais cedo (o `PERGUNTA_PARA_AVISO` da caixa). */
export const PERGUNTA_PARA_EVENTO = 8000

// ---------------------------------------------------------------- formato

/** Quem criou: sem `id` = o usuário (página, nome `Usuário`) ou um cliente MCP (`MCP · <chave>`); com `id` = o cartão do agente. */
export interface CriadaPor {
  id?: string
  nome: string
}

/** Quem mexeu por último no conteúdo da regra (gatilho, ação, nome, teto), e quando. Ligar e desligar não contam. */
export interface EditadaPor extends CriadaPor {
  em: string
}

/** Quem mexe: o usuário pela página, um cliente MCP pela chave, ou um agente pelo `ork`/MCP com crachá. */
export type AutorDaMudanca = { tipo: 'usuario' } | { tipo: 'mcp'; nome: string } | { tipo: 'agente'; id: string; nome: string }

export type ComoParou = 'parou' | 'pergunta' | 'encerrou'
export const COMO_PAROU: readonly ComoParou[] = ['parou', 'pergunta', 'encerrou']

export type Gatilho =
  /** `proxima` é só mostrador: o motor conta a próxima vez em memória, a partir de quando viu a regra. */
  | { tipo: 'horario'; quando: QuandoDaRotina; proxima: string }
  /** ids de cartão; ausente = qualquer. `contem`: sem diferenciar maiúsculas. */
  | { tipo: 'entrega'; de?: string; para?: string; contem?: string }
  | { tipo: 'parou'; agente?: string; como: ComoParou[] }
  /** ids de coluna. Movimento feito por automação nunca conta. */
  | { tipo: 'kanban'; paraColuna: string; deColuna?: string; por?: 'usuario' | 'agente' | 'qualquer' }

export type Acao =
  /** `para`/`entregaPara`: id do cartão ou `maestro` (o Maestro vivo do espaço na hora). `entregaPara` padrão: Maestro. */
  | { tipo: 'recado'; para: string; texto: string; juntarEvento: boolean; entregaPara?: string }
  /** Texto fixo, sem variável nenhuma, digitado num cartão shell do espaço quando ele está livre. */
  | { tipo: 'comando'; terminal: string; comando: string }
  /** `coluna` padrão = a de papel `entrada`. */
  | { tipo: 'tarefa'; titulo: string; descricao?: string; coluna?: string; juntarEvento?: boolean }
  /** Aviso ao usuário (1.9.6, F2): uma linha no canto da janela do espaço e no histórico. Texto fixo, nada do evento. */
  | { tipo: 'avisar'; texto: string }

export interface Automacao {
  id: string
  nome: string
  ligada: boolean
  criadaEm: string
  criadaPor?: CriadaPor
  editadaPor?: EditadaPor
  quando: Gatilho
  faca: Acao
  limite: { porHora: number }
  desligadaPor?: { motivo: 'excesso' | 'cartao-sumiu'; em: string }
}

/** `entregue`: o recado que estava `na-fila` foi digitado no terminal de quem recebe (a linha do histórico é trocada). */
export type ResultadoDoDisparo = 'feito' | 'na-fila' | 'entregue' | 'ocupado' | 'sem-destino' | 'barrado-laco' | 'barrado-taxa' | 'erro' | 'teste'
/** O "Rodar agora" da página: `regra-mudou` = o comando no disco não é o que a página mostrou (nada rodou). */
export type ResultadoDoRodarAgora = ResultadoDoDisparo | 'regra-mudou'

export interface LinhaDoHistorico {
  em: string
  regra: string
  nome: string
  /** Resumo do evento, ≤ 120. */
  gatilho: string
  acao: string
  resultado: ResultadoDoDisparo
  /** ≤ 200. */
  detalhe: string
  /** O recado da caixa que esta linha acompanha (`na-fila` → `entregue` quando ele é digitado). */
  recado?: string
}

export interface RegraInvalida {
  indice: number
  motivo: string
  nome?: string
  /** O id dela, quando dá para apagá-la pela página sem levar outra junto (id válido e só dela). */
  id?: string
}

export interface ListaDeAutomacoes {
  regras: Automacao[]
  /** Regras do arquivo que não passaram na validação: não rodam, não são apagadas sozinhas. */
  invalidas: RegraInvalida[]
  /** O arquivo é de uma versão mais nova: a página só mostra. */
  soLeitura?: string
  /** Regra de horário ligada → a próxima vez (ISO), contada pelo motor (só com o espaço aberto numa janela). */
  proximas?: Record<string, string>
}

export type ResultadoDaGravacao = { ok: true; id?: string } | { ok: false; erro: string }

// ---------------------------------------------------------------- validação


/** Uma linha só, sem controles nem marcadores de colagem; cortada em `max`. */
function linha(valor: unknown, max: number): string {
  return typeof valor === 'string'
    ? valor
        .replace(/\x1b\[20[01]~/g, '')
        .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
        .trim()
        .slice(0, max)
    : ''
}

/** O teto por hora que o horário exige: ⌈60/N⌉ no "a cada N min" (o relógio dispara isso numa hora); 1 no diário e no semanal. */
export function porHoraDoHorario(q: QuandoDaRotina): number {
  return q.tipo === 'cada' ? Math.ceil(60 / q.minutos) : 1
}

// ---------------------------------------------------------------- eventos

export type EventoDeAutomacao =
  | { tipo: 'horario'; regra: string }
  | { tipo: 'entrega'; de: string | null; deNome: string; para: string; paraNome: string; texto: string }
  | { tipo: 'parou'; agente: string; agenteNome: string; como: ComoParou }
  /** `agente`: o cartão que moveu, quando foi um agente (herda a cadeia do último recado de automação dele). */
  | { tipo: 'kanban'; numero: number; titulo: string; deColuna: string; paraColuna: string; por: 'usuario' | 'agente' | 'automacao'; quem: string; agente?: string }
  /** "Rodar agora": só a ação, sem gatilho. */
  | { tipo: 'teste' }

/** O evento e a cadeia de regras que levou a ele (ids). */
export type EventoComCadeia = EventoDeAutomacao & { cadeia: string[] }

const minusculo = (t: string): string => t.normalize('NFKC').toLocaleLowerCase('pt-BR')

/** A regra (ligada ou não) se aplica a este evento? Só o gatilho e os filtros; laço e taxa são `podeDisparar`. */
export function combina(regra: Pick<Automacao, 'id' | 'quando'>, e: EventoDeAutomacao): boolean {
  const q = regra.quando
  switch (e.tipo) {
    case 'horario':
      return q.tipo === 'horario' && e.regra === regra.id
    case 'entrega':
      return q.tipo === 'entrega' && (!q.de || q.de === e.de) && (!q.para || q.para === e.para) && (!q.contem || minusculo(e.texto).includes(minusculo(q.contem)))
    case 'parou':
      return q.tipo === 'parou' && (!q.agente || q.agente === e.agente) && q.como.includes(e.como)
    case 'kanban': {
      if (q.tipo !== 'kanban' || e.por === 'automacao') return false
      const por = q.por ?? 'qualquer'
      return e.paraColuna === q.paraColuna && (!q.deColuna || q.deColuna === e.deColuna) && (por === 'qualquer' || por === e.por)
    }
    default:
      return false
  }
}

export type Barrado = { resultado: 'barrado-laco' | 'barrado-taxa'; detalhe: string; desligar: boolean }
/** Ainda não é a vez desta regra: o evento espera `ms` (o motor guarda até `MAX_NA_ESPERA` por regra). */
export type Esperar = { resultado: 'esperar'; ms: number }

/**
 * As redes contra laço e excesso, na ordem:
 *  1. a cadeia já passou por esta regra ou tem `MAX_ELOS` elos → laço (barrado, nunca espera);
 *  2. menos de 1 min desde o último disparo desta regra → **espera** a vez (não é descartado);
 *  3. o teto por hora da regra → desliga a regra, com aviso (é ela que está disparando demais);
 *  4. o teto do espaço → só pula, sem desligar (a regra que tentou agora pode ser inocente: o excesso é da soma).
 * `disparos` são os instantes dos disparos que contaram, na janela de 60 min.
 */
export function podeDisparar(
  regra: Pick<Automacao, 'id' | 'limite'>,
  cadeia: readonly string[],
  disparos: { daRegra: readonly number[]; doEspaco: readonly number[] },
  agora: number
): Barrado | Esperar | null {
  if (cadeia.includes(regra.id)) return { resultado: 'barrado-laco', detalhe: 'laço: a cadeia de automações já passou por esta regra', desligar: false }
  if (cadeia.length >= MAX_ELOS) return { resultado: 'barrado-laco', detalhe: `laço: cadeia com ${cadeia.length} automações seguidas (máximo ${MAX_ELOS})`, desligar: false }
  const naHora = (lista: readonly number[]): number[] => lista.filter((t) => agora - t < 3_600_000)
  const daRegra = naHora(disparos.daRegra)
  const ultimo = Math.max(-Infinity, ...daRegra)
  if (agora - ultimo < INTERVALO_MINIMO) return { resultado: 'esperar', ms: INTERVALO_MINIMO - (agora - ultimo) }
  if (daRegra.length >= regra.limite.porHora) {
    return { resultado: 'barrado-taxa', detalhe: `passou de ${regra.limite.porHora} disparos na última hora: a regra foi desligada`, desligar: true }
  }
  if (naHora(disparos.doEspaco).length >= POR_HORA_NO_ESPACO) {
    return { resultado: 'barrado-taxa', detalhe: `o espaço passou de ${POR_HORA_NO_ESPACO} disparos na última hora: pulou (a regra continua ligada)`, desligar: false }
  }
  return null
}

/** Nomes para as frases: id do cartão → nome, id da coluna → nome. O que falta aparece como "(cartão que sumiu)". */
export interface NomesDaFrase {
  agentes?: Readonly<Record<string, string>>
  colunas?: Readonly<Record<string, string>>
}

/** Uma linha (≤ 120) para o histórico. Nada de texto de entrega inteiro. Colunas pelo nome (F11), quando há `nomes`. */
export function gatilhoNoHistorico(e: EventoDeAutomacao, nomes: NomesDaFrase = {}): string {
  const coluna = (id: string): string => nomes.colunas?.[id] ?? id
  const t =
    e.tipo === 'horario'
      ? 'horário'
      : e.tipo === 'entrega'
        ? `entrega de "${e.deNome}" para "${e.paraNome}"`
        : e.tipo === 'parou'
          ? `"${e.agenteNome}" ${e.como}`
          : e.tipo === 'kanban'
            ? `#${e.numero} ${coluna(e.deColuna)} → ${coluna(e.paraColuna)} (${e.por === 'usuario' ? 'usuário' : e.quem})`
            : 'teste (Rodar agora)'
  return linha(t, 120)
}

// ---------------------------------------------------------------- observador de parada

export type SituacaoDoAgente = 'encerrado' | 'trabalhando' | 'pergunta' | 'livre'

/** O que o observador lembra de um cartão. */
export interface VistaDeParada {
  /** Foi visto trabalhando desde o último evento. */
  trabalhou: boolean
  paradoDesde: number
  /** Foi visto com processo (para "encerrou" só valer para quem estava vivo). */
  vivo: boolean
}

/**
 * Um passo do observador de um cartão. **Um evento por parada**: depois dele, só rearma vendo o agente trabalhar de
 * novo (a lógica de `decidirPendencia` da caixa). Livre por 20 s = `parou`; numa pergunta por 8 s = `pergunta`;
 * processo saiu (estava vivo) = `encerrou`. `situacao` null = o cartão não existe mais.
 */
export function observarParada(v: VistaDeParada | undefined, situacao: SituacaoDoAgente | null, agora: number): { vista: VistaDeParada; evento?: ComoParou } {
  const antes: VistaDeParada = v ?? { trabalhou: false, paradoDesde: 0, vivo: false }
  if (situacao === null || situacao === 'encerrado') {
    const vista = { trabalhou: false, paradoDesde: 0, vivo: false }
    return antes.vivo ? { vista, evento: 'encerrou' } : { vista }
  }
  if (situacao === 'trabalhando') return { vista: { trabalhou: true, paradoDesde: 0, vivo: true } }
  if (!antes.trabalhou) return { vista: { ...antes, paradoDesde: 0, vivo: true } }
  const paradoDesde = antes.paradoDesde || agora
  const limite = situacao === 'pergunta' ? PERGUNTA_PARA_EVENTO : PARADO_PARA_EVENTO
  if (agora - paradoDesde >= limite) return { vista: { trabalhou: false, paradoDesde: 0, vivo: true }, evento: situacao === 'pergunta' ? 'pergunta' : 'parou' }
  return { vista: { trabalhou: true, paradoDesde, vivo: true } }
}

// ---------------------------------------------------------------- quem pode mexer

/**
 * A página só grava no espaço da própria janela, ou num espaço que nenhuma janela tem aberto (o motor dele está
 * parado; é o que a página Rotinas também faz). Espaço aberto em OUTRA janela: recusado.
 */
export function podeMexerNoEspaco(dono: number | undefined, remetente: number): boolean {
  return dono === undefined || dono === remetente
}

/** Como o autor fica gravado na regra (`criadaPor`/`editadaPor`). */
export function criadaPorDe(a: AutorDaMudanca): CriadaPor {
  return a.tipo === 'agente' ? { id: a.id, nome: linha(a.nome, MAX_NOME) || '?' } : a.tipo === 'mcp' ? { nome: linha(a.nome, MAX_NOME) || 'MCP' } : { nome: NOME_DO_USUARIO }
}

/** Foi este autor que criou a regra? O usuário pode tudo; agente pelo cartão; cliente MCP pela chave. */
export function ehDoAutor(c: CriadaPor | undefined, a: AutorDaMudanca): boolean {
  if (a.tipo === 'usuario') return true
  if (!c) return false
  return a.tipo === 'agente' ? c.id === a.id : !c.id && c.nome === criadaPorDe(a).nome
}

/** Os cartões que o gatilho nomeia (quem entrega, quem recebe, quem para). */
function cartoesDoGatilho(q: Gatilho): string[] {
  if (q.tipo === 'entrega') return [q.de, q.para].filter((x): x is string => !!x)
  if (q.tipo === 'parou') return q.agente ? [q.agente] : []
  return []
}

/** Os cartões cujo conteúdo o evento leva (o texto de uma entrega é de quem entregou e de quem recebeu). */
function cartoesDoEvento(e: EventoDeAutomacao): string[] {
  if (e.tipo === 'entrega') return [e.de, e.para].filter((x): x is string => !!x)
  if (e.tipo === 'parou') return [e.agente]
  return []
}

/** O agente que responde pelo conteúdo da regra: quem a editou por último, senão quem a criou. Usuário ou MCP: nenhum. */
export function agenteDaRegra(r: Pick<Automacao, 'criadaPor' | 'editadaPor'>): string | undefined {
  return r.editadaPor ? r.editadaPor.id : r.criadaPor?.id
}

/**
 * `null` = dispara; `ignorar` = a regra não vê este evento (sem linha); `pular` = não dispara, com a linha no histórico;
 * `desligar` junto = a regra se desliga ("cartão sumiu": o agente dela saiu do quadro).
 */
export type VereditoDoAlcance = null | 'ignorar' | { pular: string; desligar?: true }

/**
 * Itens 2 e 3 da reconferência (decisão do Maestro): o alcance da regra de agente é conferido também **na hora do
 * disparo**, porque a corda pode ter saído e o cartão pode ter fechado depois de gravada. Vale para a regra cujo último
 * autor de conteúdo é um agente (`agenteDaRegra`); o usuário a "adota" editando-a pela página.
 * Só vale para o que leva algo do evento ou fala em nome do agente: **recado**, e **tarefa com `juntarEvento`**. Comando
 * (texto fixo, que o usuário viu ao ligar) e tarefa sem `juntarEvento` passam sempre (decisão do Maestro, revisão C).
 *  - recado cujo agente saiu do quadro (o cartão foi fechado) → desliga, como o "cartão sumiu";
 *  - agente sem sessão (o cartão existe, sem processo aberto) → pula; a regra continua ligada;
 *  - o gatilho nomeia um cartão fora de `alcance ∪ {agente}` → pula;
 *  - o evento é de um cartão fora do alcance (gatilho "qualquer") → a regra não o vê: nada vaza no recado nem na tarefa;
 *  - o destino do recado ou quem recebe a entrega saiu do alcance → pula.
 * `alcanceDe` devolve os ids ligados ao agente agora (cordas e os que ele abriu), ou `null` se ele não tem sessão;
 * `saiuDoQuadro` diz se o cartão dele não existe mais; `destino` resolve `maestro` para o Maestro de agora.
 */
export function conferirAlcanceNoDisparo(
  regra: Pick<Automacao, 'criadaPor' | 'editadaPor' | 'quando' | 'faca'>,
  e: EventoDeAutomacao,
  ctx: {
    alcanceDe: (agente: string) => ReadonlySet<string> | null
    saiuDoQuadro?: (agente: string) => boolean
    destino: (d: string) => string | undefined
    nome: (id: string) => string
  }
): VereditoDoAlcance {
  const agente = agenteDaRegra(regra)
  if (!agente) return null
  const a = regra.faca
  // comando e tarefa sem o evento não levam nada de ninguém: não há alcance a proteger
  if (a.tipo !== 'recado' && !(a.tipo === 'tarefa' && a.juntarEvento)) return null
  const quem = nomeNoCabecalho(ctx.nome(agente))
  const alcance = ctx.alcanceDe(agente)
  if (!alcance) {
    if (a.tipo === 'recado' && ctx.saiuDoQuadro?.(agente)) return { pular: `desligada: "${quem}", o agente da regra, saiu do quadro`, desligar: true }
    return { pular: `pulado: fora do alcance — "${quem}", o agente da regra, está sem sessão (a regra continua ligada)` }
  }
  const ve = (id: string): boolean => id === agente || alcance.has(id)
  const fora = (id: string, papel: string): { pular: string } => ({
    pular: `pulado: fora do alcance de "${quem}" — ${papel} "${nomeNoCabecalho(ctx.nome(id))}" não está ligado a ele por corda (a regra continua ligada)`
  })
  if (e.tipo !== 'teste') {
    for (const id of cartoesDoGatilho(regra.quando)) if (!ve(id)) return fora(id, 'o gatilho vigia')
    if (cartoesDoEvento(e).some((id) => !ve(id))) return 'ignorar'
  }
  if (a.tipo === 'recado') {
    const para = ctx.destino(a.para)
    if (para && !ve(para)) return fora(para, 'o recado vai para')
    const entrega = ctx.destino(a.entregaPara ?? 'maestro')
    if (entrega && !ve(entrega)) return fora(entrega, 'a entrega volta para')
  }
  return null
}

/**
 * Texto de regra que vai num recado: sem o que imita uma marca do Orkester (o mesmo de `limparTextoDoRecado`, sem o
 * `| ` na frente — o texto é de quem criou a regra, como um `ork pedir`): NFKC (o `［ork` de letra larga vira `[ork`
 * antes de ser desarmado), sem invisíveis, U+2028/U+2029 viram quebra de linha, `[ork` vira `(ork`.
 */
export function semMarcasDoOrkester(texto: string): string {
  return texto
    .normalize('NFKC')
    .replace(/[\p{Cf}\p{Cs}]/gu, '')
    .replace(/\x1b\[20[01]~/g, '')
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
    .replace(/\p{Zs}/gu, ' ')
    .replace(/\[(ork)/gi, '($1')
}

/** Um nome que vai entre aspas no cabeçalho de um recado: uma linha, sem marca do Orkester, sem aspas duplas. */
export function nomeNoCabecalho(nome: string): string {
  return semMarcasDoOrkester(nome).replace(/\s+/g, ' ').replace(/["\u201c\u201d]/g, "'").trim().slice(0, MAX_NOME) || '?'
}
