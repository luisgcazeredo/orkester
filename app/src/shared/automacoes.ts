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
// @ts-expect-error idem
import { acharColuna, normalizar } from './kanban.ts'

export const VERSAO_DAS_AUTOMACOES = 1
export const MAX_AUTOMACOES = 40
export const MAX_NOME = 80
export const MAX_TEXTO = 2000
export const MAX_COMANDO = 500
export const MAX_TITULO = 120
export const MAX_DESCRICAO = 4000
export const MAX_CONTEM = 80
/** O texto do aviso ao usuário (uma linha, no canto da janela). */
export const MAX_AVISO = 300
/** O resumo do evento que vai junto do recado ou da tarefa. */
export const MAX_RESUMO = 1500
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
/** Passou disto, o histórico é reescrito só com as `LIMITE_DO_HISTORICO` mais novas. */
export const CORTE_DO_HISTORICO = 400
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

// ---------------------------------------------------------------- histórico

/**
 * F4: o recado `recado` chegou (ou não) ao terminal: a linha mais nova que o acompanha troca resultado e detalhe, e
 * deixa de acompanhá-lo (não muda de novo). `null` = não achou (o histórico foi cortado no meio).
 */
export function trocarNoHistorico(texto: string, recado: string, mudanca: { resultado: ResultadoDoDisparo; detalhe: string }): string | null {
  const linhas = texto.split('\n')
  for (let i = linhas.length - 1; i >= 0; i--) {
    if (!linhas[i].includes(recado)) continue
    try {
      const x = JSON.parse(linhas[i]) as Partial<LinhaDoHistorico>
      if (x.recado !== recado) continue
      const { recado: _, ...resto } = x
      linhas[i] = JSON.stringify({ ...resto, resultado: mudanca.resultado, detalhe: linha(mudanca.detalhe, 200) })
      return linhas.join('\n')
    } catch {
      // linha ruim: segue procurando
    }
  }
  return null
}

/** Como um recado da caixa acabou (o `FimDoRecado` de main/caixa.ts). */
export type FimDoRecadoNaCaixa = 'entregue' | 'incerto' | 'ficou' | 'sem-destino' | 'cancelado'

/** O fim do recado na caixa vira o resultado da linha do histórico que estava `na-fila`. */
export function resultadoDoFimDoRecado(fim: FimDoRecadoNaCaixa, nome: string): { resultado: ResultadoDoDisparo; detalhe: string } {
  const quem = `"${nomeNoCabecalho(nome)}"`
  switch (fim) {
    case 'entregue':
      return { resultado: 'entregue', detalhe: `digitado no terminal de ${quem}` }
    case 'incerto':
      return { resultado: 'entregue', detalhe: `digitado no terminal de ${quem} (sem confirmação de que entrou)` }
    case 'ficou':
      return { resultado: 'erro', detalhe: `digitado, mas ficou parado na linha de ${quem} sem enviar` }
    case 'sem-destino':
      return { resultado: 'sem-destino', detalhe: `${quem} saiu antes de o recado ser digitado` }
    default:
      return { resultado: 'sem-destino', detalhe: 'o recado saiu da fila antes de ser digitado' }
  }
}

/**
 * F9: o teto do espaço é a soma das regras (30 disparos por hora). Uma regra de relógio gasta certo ⌈60/N⌉ por hora;
 * se ela sozinha, ou com as outras de relógio ligadas, chega ao teto, as demais regras pulam. O aviso do editor, ou
 * `null`. `outras`: as regras do espaço (esta, se estiver, é ignorada).
 */
export function avisoDoTetoDoEspaco(
  regra: Pick<Automacao, 'id' | 'quando' | 'limite'>,
  outras: readonly Pick<Automacao, 'id' | 'quando' | 'ligada'>[]
): string | null {
  const doRelogio = (q: Gatilho): number => (q.tipo === 'horario' ? porHoraDoHorario(q.quando) : 0)
  const esta = doRelogio(regra.quando)
  const dasOutras = outras.filter((o) => o.id !== regra.id && o.ligada).reduce((n, o) => n + doRelogio(o.quando), 0)
  if (esta >= POR_HORA_NO_ESPACO) {
    return `esta regra sozinha gasta os ${POR_HORA_NO_ESPACO} disparos por hora do espaço, e as outras regras dele vão pular. Use um intervalo maior (a cada 4 min ou mais deixa metade livre)`
  }
  if (esta && esta + dasOutras >= POR_HORA_NO_ESPACO) {
    return `com as outras regras de horário ligadas, o relógio gasta ${esta + dasOutras} dos ${POR_HORA_NO_ESPACO} disparos por hora do espaço, e as demais regras vão pular. Aumente o intervalo`
  }
  if (!esta && regra.limite.porHora >= POR_HORA_NO_ESPACO) {
    return `um teto de ${regra.limite.porHora} por hora é todo o teto do espaço (${POR_HORA_NO_ESPACO}): se esta regra disparar tanto, as outras pulam`
  }
  return null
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

const mudouOComando = (antes: Acao, depois: Acao): boolean =>
  antes.tipo !== 'comando' || depois.tipo !== 'comando' ? antes.tipo !== depois.tipo : antes.comando !== depois.comando || antes.terminal !== depois.terminal

/**
 * Item 1 da revisão da 1.9.6 (grave): o que um agente ou cliente MCP **não** grava numa regra de rodar comando. O
 * usuário, pela página, pode tudo (e a página confirma toda ligação mostrando o comando inteiro).
 *  - criar ou editar: regra de comando (antes ou depois da mudança) só a que ele mesmo criou; de uma **ligada**, não
 *    troca o comando nem o shell (nem vira comando); e o que ele grava numa regra de comando fica desligado (quem
 *    chama aplica: `ligada = false`);
 *  - ligar: nunca; desligar e apagar: só a que ele criou.
 * `null` = pode.
 */
export function recusaDoComando(
  autor: AutorDaMudanca,
  acao: 'gravar' | 'ligar' | 'desligar' | 'apagar',
  existente: Pick<Automacao, 'faca' | 'ligada' | 'criadaPor'> | undefined,
  nova?: Pick<Automacao, 'faca'>
): string | null {
  if (autor.tipo === 'usuario') return null
  const comando = existente?.faca.tipo === 'comando' || nova?.faca.tipo === 'comando'
  if (!comando) return null
  if (acao === 'ligar') return 'regra de rodar comando só o usuário liga, na página Automações (é digitada num terminal); nada mudou'
  if (existente && !ehDoAutor(existente.criadaPor, autor)) {
    return `regra de rodar comando: um agente só ${acao === 'gravar' ? 'edita' : acao === 'desligar' ? 'desliga' : 'apaga'} a que ele mesmo criou; nada mudou`
  }
  if (acao === 'gravar' && existente?.ligada && nova && mudouOComando(existente.faca, nova.faca)) {
    return 'esta regra está ligada: um agente não troca o comando nem o shell dela (desligue antes; depois só o usuário religa, vendo o comando); nada mudou'
  }
  return null
}

/**
 * Item 4 da revisão (decisão do Maestro): a regra de recado que um agente cria ou edita só fala com quem o `ork` dele
 * alcança — os cartões ligados a ele por corda (e os que ele abriu), ou ele mesmo. `maestro` vira o id do Maestro de
 * agora (e precisa estar ao alcance); sem `entregaPara`, a entrega volta para o próprio agente, como no `ork pedir`.
 * Outras ações passam como vieram. Devolve a ação com ids, ou o motivo da recusa.
 */
export function prenderAoAlcance(
  faca: Acao,
  ctx: { agente: string; alcance: ReadonlySet<string>; maestro?: string; nome: (id: string) => string }
): Acao | string {
  if (faca.tipo !== 'recado') return faca
  const resolver = (d: string, oQue: string): string | { erro: string } => {
    const id = d === 'maestro' ? ctx.maestro : d
    if (!id) return { erro: `${oQue}: não há coordenador aberto neste espaço` }
    if (id !== ctx.agente && !ctx.alcance.has(id)) {
      return { erro: `${oQue}: "${ctx.nome(id)}" não está ligado a você por corda. Automação criada por agente só manda recado a quem o seu \`ork\` alcança (veja \`ork quem\`); nada mudou` }
    }
    return id
  }
  const para = resolver(faca.para, 'para quem vai o recado')
  if (typeof para !== 'string') return para.erro
  const entregaPara = resolver(faca.entregaPara ?? ctx.agente, 'para quem vai a entrega')
  if (typeof entregaPara !== 'string') return entregaPara.erro
  return { ...faca, para, entregaPara }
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

/**
 * Item 3 da reconferência da 1.9.6: a regra que um agente cria ou edita só **vigia** quem o `ork` dele alcança. O
 * gatilho de entrega (`de`/`para`) e o de parada (`agente`) que nomeiam um cartão fora de `alcance ∪ {agente}` são
 * recusados. "Qualquer" passa: no disparo, só valem os eventos entre cartões ao alcance (`conferirAlcanceNoDisparo`).
 * Horário e kanban (do próprio espaço) passam. `null` = pode.
 */
export function gatilhoNoAlcance(quando: Gatilho, ctx: { agente: string; alcance: ReadonlySet<string>; nome: (id: string) => string }): string | null {
  for (const id of cartoesDoGatilho(quando)) {
    if (id !== ctx.agente && !ctx.alcance.has(id)) {
      return `quando: "${ctx.nome(id)}" não está ligado a você por corda. Automação criada por agente só vigia quem o seu \`ork\` alcança (veja \`ork quem\`); nada mudou`
    }
  }
  return null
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

// ---------------------------------------------------------------- confirmação do comando

/**
 * Item 1 da reconferência: o que a página mostrou ao confirmar uma regra (o comando e o shell; quem não é comando tem
 * uma assinatura fixa). Ligar e "Rodar agora" mandam isto, e o principal recusa se o que está no disco é outro.
 */
export function assinaturaDoComando(a: Acao): string {
  return a.tipo === 'comando' ? JSON.stringify(['comando', a.terminal, a.comando]) : JSON.stringify([a.tipo])
}

export const A_REGRA_MUDOU = 'a regra mudou enquanto você confirmava; confira de novo'

/** A regra do disco é a que a página mostrou? `null` = é; senão o motivo (nada muda). */
export function conferirOQueFoiMostrado(noDisco: Pick<Automacao, 'faca'>, mostrado: unknown): string | null {
  return mostrado === assinaturaDoComando(noDisco.faca) ? null : A_REGRA_MUDOU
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

// ---------------------------------------------------------------- o pedido do agente (ork/MCP)

/** Um cartão do espaço, para resolver nomes. */
export interface CartaoDoEspaco {
  id: string
  nome: string
  agente: 'claude' | 'codex' | 'shell'
}

/** O cartão pelo id, pelo nome exato (sem caixa) ou pelo começo único do nome. */
function acharCartao(cartoes: readonly CartaoDoEspaco[], pedido: unknown, oQue: string): CartaoDoEspaco | string {
  const p = typeof pedido === 'string' ? pedido.trim() : ''
  if (!p) return `diga ${oQue}`
  const n = normalizar(p)
  const exatos = cartoes.filter((c) => c.id === p || normalizar(c.nome) === n)
  const achados = exatos.length ? exatos : cartoes.filter((c) => normalizar(c.nome).startsWith(n))
  if (achados.length === 1) return achados[0]
  if (achados.length > 1) return `mais de um cartão com "${p}": ${achados.map((c) => `"${c.nome}"`).join(', ')}`
  return `não há cartão "${p}" neste espaço; há: ${cartoes.map((c) => `"${c.nome}"`).join(', ') || 'nenhum'}`
}

const USUARIO_NO_PEDIDO = new Set(['usuario', 'o usuario', 'voce', 'eu', 'me', 'mim', 'user'])
/**
 * "usuário", "o usuário", "você"…: o destino de um aviso, não um cartão — a não ser que haja um cartão com esse nome
 * exato (um agente chamado "Eu" continua recebendo recado).
 */
const ehOUsuario = (valor: unknown, cartoes: readonly CartaoDoEspaco[]): boolean =>
  typeof valor === 'string' && USUARIO_NO_PEDIDO.has(normalizar(valor)) && !cartoes.some((c) => normalizar(c.nome) === normalizar(valor))

/**
 * O JSON que o agente escreve (`ork automacao criar --arquivo regra.json`, ou o MCP), com **nomes** de cartão e de
 * coluna, vira a entrada de `montarRegra`, com ids. Erro = texto claro do que falta. Recado nunca vai a um shell;
 * comando só num shell.
 *
 * ```json
 * { "nome": "Pronto → Testador",
 *   "quando": { "tipo": "entrega", "de": "Construtor", "contem": "pronto" },
 *   "faca": { "tipo": "recado", "para": "Testador", "texto": "Teste o que o Construtor entregou." } }
 * ```
 */
export function regraDoPedido(json: unknown, ctx: { cartoes: readonly CartaoDoEspaco[]; colunas: readonly { id: string; nome: string }[] }): Record<string, unknown> | string {
  const x = json as Record<string, unknown> | null
  if (!x || typeof x !== 'object' || Array.isArray(x)) return 'mande a regra em JSON: { "nome", "quando": {…}, "faca": {…} } (veja `ork ajuda`)'
  const saida: Record<string, unknown> = {}
  if (x.nome !== undefined) saida.nome = x.nome
  if (x.porHora !== undefined || x.limite !== undefined) saida.limite = { porHora: x.porHora ?? (x.limite as { porHora?: unknown })?.porHora }
  const agente = (valor: unknown, oQue: string, aceitaShell: boolean): string | { erro: string } => {
    const c = acharCartao(ctx.cartoes, valor, oQue)
    if (typeof c === 'string') return { erro: c }
    if (!aceitaShell && c.agente === 'shell') return { erro: `"${c.nome}" é um shell: recado só vai a Claude ou Codex` }
    return c.id
  }
  const destino = (valor: unknown, oQue: string): string | { erro: string } =>
    typeof valor === 'string' && normalizar(valor) === 'maestro' ? 'maestro' : agente(valor, oQue, false)
  const coluna = (valor: unknown): string | { erro: string } => {
    const c = typeof valor === 'string' ? acharColuna(ctx.colunas, valor) : undefined
    return c ? c.id : { erro: `não há coluna "${String(valor ?? '')}" no kanban; há: ${ctx.colunas.map((k) => `"${k.nome}"`).join(', ')}` }
  }
  const erroDe = (...vs: unknown[]): string | null => {
    for (const v of vs) if (v && typeof v === 'object' && 'erro' in (v as object)) return (v as { erro: string }).erro
    return null
  }

  const q = x.quando as Record<string, unknown> | undefined
  if (q !== undefined) {
    if (!q || typeof q !== 'object') return '"quando" tem de ser um objeto'
    if (q.tipo === 'entrega') {
      const de = q.de === undefined ? undefined : agente(q.de, 'quem entrega', true)
      const para = q.para === undefined ? undefined : agente(q.para, 'quem recebe', true)
      const e = erroDe(de, para)
      if (e) return e
      saida.quando = { tipo: 'entrega', ...(de ? { de } : {}), ...(para ? { para } : {}), ...(q.contem !== undefined ? { contem: q.contem } : {}) }
    } else if (q.tipo === 'parou') {
      const ag = q.agente === undefined ? undefined : agente(q.agente, 'o agente', true)
      const e = erroDe(ag)
      if (e) return e
      saida.quando = { tipo: 'parou', ...(ag ? { agente: ag } : {}), como: q.como ?? ['parou'] }
    } else if (q.tipo === 'kanban') {
      const para = coluna(q.paraColuna ?? q.coluna)
      const de = q.deColuna === undefined ? undefined : coluna(q.deColuna)
      const e = erroDe(para, de)
      if (e) return e
      saida.quando = { tipo: 'kanban', paraColuna: para, ...(de ? { deColuna: de } : {}), ...(q.por !== undefined ? { por: q.por } : {}) }
    } else {
      saida.quando = q // horário (e o tipo desconhecido, que a validação recusa com o motivo)
    }
  }

  const a = x.faca as Record<string, unknown> | undefined
  if (a !== undefined) {
    if (!a || typeof a !== 'object') return '"faca" tem de ser um objeto'
    if (a.tipo === 'avisar' || (a.tipo === 'recado' && ehOUsuario(a.para, ctx.cartoes))) {
      // F2: "me avise" = o aviso no canto da janela (o usuário não é um cartão); recado "para o usuário" vira isso
      saida.faca = { tipo: 'avisar', texto: a.texto }
    } else if (a.tipo === 'recado') {
      const para = destino(a.para, 'para quem vai o recado')
      const entregaPara = a.entregaPara === undefined ? undefined : destino(a.entregaPara, 'para quem vai a entrega')
      const e = erroDe(para, entregaPara)
      if (e) return e
      saida.faca = { tipo: 'recado', para, texto: a.texto, juntarEvento: a.juntarEvento === true, ...(entregaPara ? { entregaPara } : {}) }
    } else if (a.tipo === 'comando') {
      const c = acharCartao(ctx.cartoes, a.terminal, 'em qual shell o comando é digitado')
      if (typeof c === 'string') return c
      if (c.agente !== 'shell') return `"${c.nome}" não é um shell: comando só é digitado num cartão shell`
      saida.faca = { tipo: 'comando', terminal: c.id, comando: a.comando }
    } else if (a.tipo === 'tarefa') {
      const col = a.coluna === undefined ? undefined : coluna(a.coluna)
      const e = erroDe(col)
      if (e) return e
      saida.faca = { tipo: 'tarefa', titulo: a.titulo, ...(a.descricao !== undefined ? { descricao: a.descricao } : {}), ...(col ? { coluna: col } : {}), ...(a.juntarEvento === true ? { juntarEvento: true } : {}) }
    } else {
      saida.faca = a
    }
  }
  return saida
}
