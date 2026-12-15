import type { Agente } from './modelo.ts'
import type { PermissaoDoAuto } from './kanbanAuto.ts'
import type { ModoDePermissao } from './chat.ts'
// Modelo e esforço por agente: contrato e montagem da linha de comando. Puro (sem disco, sem Electron).
// Modelo e esforço viram texto digitado no PowerShell, então TODO valor passa por `modeloValido` / `esforcoValido`
// antes de entrar numa linha: o que não passa é ignorado aqui (defesa em profundidade; quem recebe o valor do
// usuário deve recusar com erro claro antes de chegar até aqui).

export type Esforco = 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra'

export const ESFORCOS: readonly Esforco[] = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra']
/** Os níveis que o Claude Code aceita em `--effort`; `ultra` é só do Codex. */
const ESFORCOS_CLAUDE: readonly Esforco[] = ['low', 'medium', 'high', 'xhigh', 'max']

export interface ModeloDisponivel {
  id: string
  nome?: string
  /** Níveis que este modelo aceita; sem isto vale o conjunto geral do motor. */
  esforcos?: Esforco[]
  padrao?: Esforco
}

type NivelDeAtalho = 'forte' | 'medio' | 'rapido'

export interface ListaDeModelos {
  claude: ModeloDisponivel[]
  codex: ModeloDisponivel[]
  atalhos: Record<'claude' | 'codex', Partial<Record<NivelDeAtalho, { modelo: string; esforco?: Esforco }>>>
}

export const MODELOS_PADRAO: ListaDeModelos = {
  claude: [
    { id: 'fable', nome: 'Fable (o mais novo)' },
    { id: 'opus', nome: 'Opus (o mais novo)' },
    { id: 'sonnet', nome: 'Sonnet (o mais novo)' },
    { id: 'haiku', nome: 'Haiku (o mais novo)' }
  ],
  codex: [{ id: 'gpt-5.6-terra' }, { id: 'gpt-5.6-luna' }],
  atalhos: {
    claude: {
      forte: { modelo: 'opus', esforco: 'xhigh' },
      medio: { modelo: 'sonnet', esforco: 'high' },
      rapido: { modelo: 'haiku', esforco: 'medium' }
    },
    codex: {
      forte: { modelo: 'gpt-5.6-terra', esforco: 'xhigh' },
      medio: { modelo: 'gpt-5.6-terra', esforco: 'medium' },
      rapido: { modelo: 'gpt-5.6-luna', esforco: 'low' }
    }
  }
}

const FORMATO_DO_MODELO = /^[A-Za-z0-9][A-Za-z0-9._:\-[\]]{0,79}$/

/** Formato fechado: letras, números e `. _ : - [ ]`, até 80 caracteres, sem espaço, aspas, `;`, `$` ou `(`. */
export function modeloValido(id: unknown): id is string {
  return typeof id === 'string' && FORMATO_DO_MODELO.test(id)
}

export function esforcoValido(e: unknown): e is Esforco {
  return typeof e === 'string' && (ESFORCOS as readonly string[]).includes(e)
}

/** Os níveis que o motor aceita para o modelo: os do modelo na lista, se constarem; senão o conjunto geral do motor. */
export function esforcosDoMotor(agente: Agente, modelo: string | undefined, lista: ListaDeModelos): Esforco[] {
  if (agente === 'shell') return []
  const geral = agente === 'claude' ? ESFORCOS_CLAUDE : ESFORCOS
  const achado = modelo ? lista[agente].find((m) => m.id === modelo) : undefined
  const proprios = achado?.esforcos?.filter(esforcoValido)
  return proprios && proprios.length ? [...proprios] : [...geral]
}

interface Escolha {
  modelo?: string
  esforco?: Esforco
}

/** Cada campo resolve sozinho: pedido > função > preset. Valor inválido é como ausente (cai para o próximo). */
export function resolverModelo(pedido?: Escolha, funcao?: Escolha, preset?: Escolha): Escolha {
  const fontes = [pedido, funcao, preset]
  const modelo = fontes.map((f) => f?.modelo).find(modeloValido)
  const esforco = fontes.map((f) => f?.esforco).find(esforcoValido)
  return { ...(modelo !== undefined ? { modelo } : {}), ...(esforco !== undefined ? { esforco } : {}) }
}

const PEDACO = /(?:"[^"]*"|'[^']*'|\S)+/g

function eOMotor(primeiro: string, agente: 'claude' | 'codex'): boolean {
  const base = primeiro.replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|ps1)$/i, '').toLowerCase()
  return base === agente
}

const semAspas = (s: string): string => s.replace(/^(["'])(.*)\1$/, '$2')

/**
 * Põe modelo e esforço na linha do agente: tira a flag antiga do mesmo assunto e põe a nova logo depois do
 * comando do motor (nunca empilha). Só mexe no que foi dado e é válido; o resto da linha fica como estava.
 * Shell, comando vazio ou que não começa com o motor: devolve igual.
 */
export function aplicarModelo(agente: Agente, comando: string, modelo?: string, esforco?: Esforco): string {
  if (agente === 'shell') return comando
  const pedacos = comando.match(PEDACO) ?? []
  const motor = pedacos[0]
  if (motor === undefined || !eOMotor(motor, agente)) return comando
  const m = modeloValido(modelo) ? modelo : undefined
  const e = esforcoValido(esforco) && (agente === 'codex' || ESFORCOS_CLAUDE.includes(esforco)) ? esforco : undefined
  if (!m && !e) return comando

  const resto = pedacos.slice(1)
  const mantidos: string[] = []
  for (let i = 0; i < resto.length; i++) {
    const p = resto[i]
    if (agente === 'claude') {
      if (m && (p === '--model' || p.startsWith('--model='))) { if (p === '--model') i++; continue }
      if (e && (p === '--effort' || p.startsWith('--effort='))) { if (p === '--effort') i++; continue }
    } else {
      if (m && (p === '-m' || p === '--model')) { i++; continue }
      if (m && (p.startsWith('--model=') || /^-m[^-\s]/.test(p))) continue
      const configJunto = /^(?:--config=|-c(?=\S))(.*)$/.exec(p)
      const chave = (valor: string): string => semAspas(valor).split('=')[0].trim()
      if (configJunto) {
        const k = chave(configJunto[1])
        if ((m && k === 'model') || (e && k === 'model_reasoning_effort')) continue
      } else if ((p === '-c' || p === '--config') && i + 1 < resto.length) {
        const k = chave(resto[i + 1])
        if ((m && k === 'model') || (e && k === 'model_reasoning_effort')) { i++; continue }
      }
    }
    mantidos.push(p)
  }

  const novos: string[] = []
  if (agente === 'claude') {
    if (m) novos.push('--model', m)
    if (e) novos.push('--effort', e)
  } else {
    if (m) novos.push('-m', m)
    if (e) novos.push('-c', `model_reasoning_effort=${e}`)
  }
  return [motor, ...novos, ...mantidos].join(' ')
}

/**
 * As flags de permissão que o Orkester conhece (medidas no E0 da 1.9.11, claude 2.1.336 e codex-cli 0.172.0).
 * Claude: `--permission-mode <modo>`. Codex: `--approve-for-me` (auto) e `--dangerously-bypass-approvals-and-sandbox`
 * (sem perguntas). "Aceitar edições" do Codex não foi medido: sem a opção para ele (devolve a linha igual).
 */
const FLAGS_DE_PERMISSAO: Record<'claude' | 'codex', Partial<Record<PermissaoDoAuto, string[]>>> = {
  claude: { auto: ['--permission-mode', 'auto'], edicoes: ['--permission-mode', 'acceptEdits'], 'sem-perguntas': ['--permission-mode', 'bypassPermissions'] },
  codex: { auto: ['--approve-for-me'], 'sem-perguntas': ['--dangerously-bypass-approvals-and-sandbox'] }
}

/** Esta permissão existe para este motor? `funcao` (não mexe) vale para os dois; shell nunca tem. */
export function permissaoSuportada(agente: Agente, permissao: PermissaoDoAuto): boolean {
  if (agente === 'shell') return false
  return permissao === 'funcao' || FLAGS_DE_PERMISSAO[agente][permissao] !== undefined
}

/** Flags de permissão de um motor que a linha pode já trazer (tiradas antes de pôr a nova). Sem `=`: valem as duas formas. */
const COM_VALOR_CLAUDE = ['--permission-mode']
const SOZINHAS_CLAUDE = ['--dangerously-skip-permissions']
const COM_VALOR_CODEX = ['-s', '--sandbox', '-a', '--ask-for-approval']
const SOZINHAS_CODEX = ['--approve-for-me', '--dangerously-bypass-approvals-and-sandbox', '--full-auto']
/** Chaves de `-c` do Codex que dão permissão (aprovação e sandbox): saem junto com as flags, para um preset não deixar nada perigoso. */
const CHAVES_DE_PERMISSAO_CODEX: ReadonlySet<string> = new Set(['approval_policy', 'sandbox_mode', 'sandbox_permissions', 'sandbox_workspace_write', 'default_permissions'])
const chaveDoConfig = (valor: string): string => semAspas(valor).split('=')[0].trim()

/**
 * Põe a permissão na linha do agente, no molde de `aplicarModelo`: tira a flag de permissão antiga (todas as formas
 * que o motor tem) e põe a nova logo depois do comando do motor, sem empilhar. `funcao`, permissão que o motor não
 * tem, shell ou linha que não começa pelo motor: devolve igual.
 */
export function aplicarPermissao(agente: Agente, comando: string, permissao: PermissaoDoAuto): string {
  if (agente === 'shell' || permissao === 'funcao') return comando
  const novas = FLAGS_DE_PERMISSAO[agente][permissao]
  if (!novas) return comando
  const pedacos = comando.match(PEDACO) ?? []
  const motor = pedacos[0]
  if (motor === undefined || !eOMotor(motor, agente)) return comando
  const comValor = agente === 'claude' ? COM_VALOR_CLAUDE : COM_VALOR_CODEX
  const sozinhas = agente === 'claude' ? SOZINHAS_CLAUDE : SOZINHAS_CODEX
  const resto = pedacos.slice(1)
  const mantidos: string[] = []
  for (let i = 0; i < resto.length; i++) {
    const p = resto[i]
    if (sozinhas.includes(p)) continue
    if (comValor.includes(p)) { i++; continue }
    if (comValor.some((f) => (f.startsWith('--') ? p.startsWith(`${f}=`) : /^-[sa][^-\s]/.test(p) && p.startsWith(f)))) continue
    if (agente === 'codex') {
      // a permissão também entra por `-c chave=valor` (ou --config): sai antes de pôr a escolhida
      const junto = /^(?:--config=|-c(?=\S))(.*)$/.exec(p)
      if (junto) {
        if (CHAVES_DE_PERMISSAO_CODEX.has(chaveDoConfig(junto[1]))) continue
      } else if ((p === '-c' || p === '--config') && i + 1 < resto.length && CHAVES_DE_PERMISSAO_CODEX.has(chaveDoConfig(resto[i + 1]))) {
        i++
        continue
      }
    }
    mantidos.push(p)
  }
  return [motor, ...novas, ...mantidos].join(' ')
}

/** O valor de uma flag `chave=valor` do `-c` do Codex, sem aspas; `undefined` se a chave é outra. */
function valorDoConfig(texto: string, chave: string): string | undefined {
  const t = semAspas(texto)
  const i = t.indexOf('=')
  if (i < 0 || t.slice(0, i).trim() !== chave) return undefined
  return semAspas(t.slice(i + 1).trim())
}

/** Lê o modelo e o esforço escritos numa linha de comando do motor (a última flag vale). Mesmos formatos que `aplicarModelo` tira. */
function lerDaLinha(agente: 'claude' | 'codex', linha: string): Escolha {
  const pedacos = linha.match(PEDACO) ?? []
  if (pedacos[0] === undefined || !eOMotor(pedacos[0], agente)) return {}
  let m: string | undefined
  let e: string | undefined
  const resto = pedacos.slice(1)
  for (let i = 0; i < resto.length; i++) {
    const p = resto[i]
    const proximo = i + 1 < resto.length ? resto[i + 1] : undefined
    if (agente === 'claude') {
      if (p === '--model' && proximo !== undefined) { m = semAspas(proximo); i++ }
      else if (p.startsWith('--model=')) m = semAspas(p.slice('--model='.length))
      else if (p === '--effort' && proximo !== undefined) { e = semAspas(proximo); i++ }
      else if (p.startsWith('--effort=')) e = semAspas(p.slice('--effort='.length))
      continue
    }
    if ((p === '-m' || p === '--model') && proximo !== undefined) { m = semAspas(proximo); i++; continue }
    if (p.startsWith('--model=')) { m = semAspas(p.slice('--model='.length)); continue }
    if (/^-m[^-\s]/.test(p)) { m = semAspas(p.slice(2)); continue }
    const configJunto = /^(?:--config=|-c(?=\S))(.*)$/.exec(p)
    let config: string | undefined
    if (configJunto) config = configJunto[1]
    else if ((p === '-c' || p === '--config') && proximo !== undefined) { config = proximo; i++ }
    if (config === undefined) continue
    m = valorDoConfig(config, 'model') ?? m
    e = valorDoConfig(config, 'model_reasoning_effort') ?? e
  }
  const esforco = esforcoValido(e) && (agente === 'codex' || ESFORCOS_CLAUDE.includes(e)) ? e : undefined
  return { ...(modeloValido(m) ? { modelo: m } : {}), ...(esforco ? { esforco } : {}) }
}

/**
 * O modelo e o esforço que o processo roda de fato: lê da linha que sai de `aplicarModelo` (campos do cartão por
 * cima do que está escrito no comando), com o mesmo parser. O que nenhum dos dois diz fica de fora (vale o padrão
 * do motor). Shell não tem modelo.
 */
export function modeloEfetivo(agente: Agente, comando: string | undefined, modelo?: string, esforco?: Esforco): { modelo?: string; esforco?: Esforco } {
  if (agente === 'shell') return {}
  // sem comando (quem chama só tem os campos), valem os campos; com comando, vale só o que o processo roda: um
  // comando que não começa pelo motor passa sem mexida, então os campos não chegam a ele
  if (!comando?.trim()) {
    const e = esforcoValido(esforco) && (agente === 'codex' || ESFORCOS_CLAUDE.includes(esforco)) ? esforco : undefined
    return { ...(modeloValido(modelo) ? { modelo } : {}), ...(e ? { esforco: e } : {}) }
  }
  return lerDaLinha(agente, aplicarModelo(agente, comando.trim(), modelo, esforco))
}

/** O que o próprio motor roda quando o cartão não diz (as chaves de modelo e esforço do config dele). */
export interface PadraoDoMotor {
  modelo?: string
  esforco?: Esforco
}

function padraoValido(agente: 'claude' | 'codex', modelo: unknown, esforco: unknown): PadraoDoMotor {
  const e = esforcoValido(esforco) && (agente === 'codex' || ESFORCOS_CLAUDE.includes(esforco)) ? esforco : undefined
  return { ...(modeloValido(modelo) ? { modelo } : {}), ...(e ? { esforco: e } : {}) }
}

/** `~/.claude/settings.json` (texto): só as chaves `model` e `effortLevel`. JSON ruim ou valor fora do formato = sem padrão. */
export function padraoDoClaude(json: string): PadraoDoMotor {
  try {
    const c: unknown = JSON.parse(json)
    if (typeof c !== 'object' || c === null || Array.isArray(c)) return {}
    const o = c as Record<string, unknown>
    return padraoValido('claude', o.model, o.effortLevel)
  } catch {
    return {}
  }
}

/** `~/.codex/config.toml` (texto): só `model` e `model_reasoning_effort`, no topo do arquivo (antes da 1ª `[tabela]`). */
export function padraoDoCodex(toml: string): PadraoDoMotor {
  const valores: Record<string, string> = {}
  for (const linha of toml.split(/\r?\n/)) {
    const t = linha.trim()
    if (t.startsWith('[')) break
    const m = /^(model|model_reasoning_effort)\s*=\s*(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/.exec(t)
    if (m) valores[m[1]] = m[2] ?? m[3]
  }
  return padraoValido('codex', valores.model, valores.model_reasoning_effort)
}

export interface ParteDoRotulo {
  texto: string
  /** Veio do padrão do motor, não de uma escolha: a tela mostra em tom suave. */
  padrao: boolean
}

export const TEXTO_PADRAO = 'padrão'

/**
 * As partes do rótulo do cartão. Com `agente`, é o que o processo roda (`modeloEfetivo`): o que não está dito vira
 * `padrão` (`opus · padrão`, `padrão · medium`, só `padrão`), nunca vazio; shell não tem rótulo. Sem `agente` é o
 * rótulo antigo, só dos campos (funções e partituras não têm comando): vazio sem nada.
 */
export function partesDoRotulo(no: { agente?: Agente; comando?: string; modelo?: string; esforco?: Esforco; padraoDoMotor?: PadraoDoMotor }): ParteDoRotulo[] {
  if (no.agente === undefined) {
    return [modeloValido(no.modelo) ? no.modelo : undefined, esforcoValido(no.esforco) ? no.esforco : undefined]
      .filter((t): t is string => Boolean(t))
      .map((texto) => ({ texto, padrao: false }))
  }
  if (no.agente === 'shell') return []
  const { modelo, esforco } = modeloEfetivo(no.agente, no.comando, no.modelo, no.esforco)
  // o que o config do motor diz entra entre parênteses; sem ele, o `padrão` seco de sempre
  const dele = padraoValido(no.agente, no.padraoDoMotor?.modelo, no.padraoDoMotor?.esforco)
  const padraoDe = (x?: string): string => (x ? `${TEXTO_PADRAO} (${x})` : TEXTO_PADRAO)
  if (!modelo && !esforco) {
    const lido = [dele.modelo, dele.esforco].filter(Boolean).join(' · ')
    return [{ texto: padraoDe(lido), padrao: true }]
  }
  return [
    { texto: modelo ?? padraoDe(dele.modelo), padrao: !modelo },
    { texto: esforco ?? padraoDe(dele.esforco), padrao: !esforco }
  ]
}

/** O rótulo do cartão como texto: `opus · xhigh`. Ver `partesDoRotulo` para o que muda com `agente`. */
export function rotuloModelo(no: { agente?: Agente; comando?: string; modelo?: string; esforco?: Esforco; padraoDoMotor?: PadraoDoMotor }): string {
  return partesDoRotulo(no).map((p) => p.texto).join(' · ')
}

// ---------- rótulo único do modelo (1.9.15, E3 do Designer) ----------
// Um nome só para o modelo em todo lugar: "Haiku 5.5 · baixo" (pílula, cabeçalho), "Haiku 5.5 (o mais novo)" (menu, Nova
// conversa) e o esforço em português. A versão (5.5) só o processo sabe: vem do modelo que ele disse ao abrir (`real`) ou de
// um que já se viu rodando (`conhecidos`); sem nenhum dos dois, fica só a família ("Haiku").

export const ESFORCO_LEGIVEL: Record<Esforco, string> = { low: 'baixo', medium: 'médio', high: 'alto', xhigh: 'extra', max: 'máx', ultra: 'ultra' }

/** `low` → `baixo`. Fora da lista, o texto como veio. */
export function esforcoLegivel(e: string | undefined): string {
  return e ? (esforcoValido(e) ? ESFORCO_LEGIVEL[e] : e) : ''
}

const MODELO_DO_CLAUDE = /^(?:claude-)?(opus|sonnet|haiku|fable)(?:-(\d{1,2})(?:-(\d{1,2}))?)?(?:-\d{8})?(\[1m\])?$/i

/** `claude-haiku-5-5` → família `haiku`, versão `5.5`; `sonnet` → só a família. Fora do Claude: null. */
export function lerModeloDoClaude(id: string | undefined): { familia: string; versao?: string; contexto1m?: true } | null {
  const m = id ? MODELO_DO_CLAUDE.exec(id.trim()) : null
  if (!m) return null
  return { familia: m[1].toLowerCase(), ...(m[2] ? { versao: m[3] ? `${m[2]}.${m[3]}` : m[2] } : {}), ...(m[4] ? { contexto1m: true as const } : {}) }
}

/**
 * O nome do modelo para gente: `claude-haiku-5-5` e `haiku` (com `claude-haiku-5-5` entre os conhecidos) → `Haiku 5.5`;
 * `haiku` sem versão conhecida → `Haiku`. Um id que não é do Claude (Codex, apelido do usuário) sai como veio.
 */
export function nomeDoModelo(id: string | undefined, conhecidos: readonly (string | undefined)[] = []): string {
  if (!id) return ''
  const lido = lerModeloDoClaude(id)
  if (!lido) return id
  const versao = lido.versao ?? conhecidos.map(lerModeloDoClaude).find((c) => c?.familia === lido.familia && c.versao)?.versao
  const familia = lido.familia[0].toUpperCase() + lido.familia.slice(1)
  return [familia, versao, lido.contexto1m ? '(1M)' : ''].filter(Boolean).join(' ')
}

/** A lista de modelos do menu e da Nova conversa para o motor. Shell não tem. */
export function modelosDoMotor(agente: Agente, lista: ListaDeModelos = MODELOS_PADRAO): ModeloDisponivel[] {
  return agente === 'shell' ? [] : lista[agente]
}

/**
 * 1.9.16: qual item do menu do Codex é o modelo em uso: o dito no cartão (campo ou `-m` da linha) ou, no padrão, o que o
 * servidor disse ao abrir (`real`). Id que a lista não tem: nada marcado (o menu mostra o item extra).
 */
export function idMarcadoDoCodex(dito: string | undefined, real: string | undefined, ids: readonly string[]): string | undefined {
  const alvo = dito || real
  return alvo ? ids.find((id) => id === alvo) : undefined
}

/** O nome no menu e na Nova conversa: `Haiku 5.5 (o mais novo)` para os apelidos do Claude; os outros, o nome da lista. */
export function nomeNoMenu(m: ModeloDisponivel, conhecidos: readonly (string | undefined)[] = []): string {
  const lido = lerModeloDoClaude(m.id)
  if (lido && !lido.versao) return `${nomeDoModelo(m.id, conhecidos)} (o mais novo)`
  return m.nome ?? (lido ? nomeDoModelo(m.id) : m.id)
}

export interface RotuloDoModelo {
  /** `Haiku 5.5`, `padrão (Opus 5.5)` ou `padrão`. */
  modelo: ParteDoRotulo
  /** `baixo`, `padrão (alto)` ou `padrão`; ausente quando nada é dito sobre modelo nem esforço (aí o rótulo é um `padrão` só). */
  esforco?: ParteDoRotulo
  /** `Haiku 5.5 · baixo`. */
  texto: string
}

/**
 * O rótulo único do cartão (pílula do chat, cabeçalho da conversa, Nova conversa). Mesma regra de `partesDoRotulo` (o que o
 * processo roda; o que não está dito é `padrão`), com o nome legível e o esforço em português. `real` é o modelo que o
 * processo disse ao abrir: dá a versão e, com o modelo no padrão, diz qual é. Shell: null.
 */
export function rotuloDoModelo(
  no: { agente?: Agente; comando?: string; modelo?: string; esforco?: Esforco; padraoDoMotor?: PadraoDoMotor },
  real?: string,
  conhecidos: readonly (string | undefined)[] = []
): RotuloDoModelo | null {
  if (no.agente === 'shell') return null
  const vistos = [real, ...conhecidos]
  const { modelo, esforco } = no.agente === undefined ? { modelo: modeloValido(no.modelo) ? no.modelo : undefined, esforco: esforcoValido(no.esforco) ? no.esforco : undefined } : modeloEfetivo(no.agente, no.comando, no.modelo, no.esforco)
  const dele = no.agente === undefined ? {} : padraoValido(no.agente, no.padraoDoMotor?.modelo, no.padraoDoMotor?.esforco)
  const padraoDe = (x?: string): string => (x ? `${TEXTO_PADRAO} (${x})` : TEXTO_PADRAO)
  const junto = (m: ParteDoRotulo, e: ParteDoRotulo): RotuloDoModelo => ({ modelo: m, esforco: e, texto: `${m.texto} · ${e.texto}` })
  const esforcoDoPadrao: ParteDoRotulo = { texto: padraoDe(esforcoLegivel(dele.esforco) || undefined), padrao: true }
  // Codex (1.9.16): o id que o servidor disse ao abrir já é o nome (não há apelido nem versão a completar)
  const doProcesso = real && lerModeloDoClaude(real) ? nomeDoModelo(real) : no.agente === 'codex' && real ? real : ''
  if (!modelo && !esforco) {
    // nada escolhido: o processo diz qual roda ("Haiku 5.5 · padrão"); sem ele, um `padrão` só, com o que o config diz
    if (doProcesso) return junto({ texto: doProcesso, padrao: true }, esforcoDoPadrao)
    const lido = [dele.modelo ? nomeDoModelo(dele.modelo, vistos) : '', esforcoLegivel(dele.esforco)].filter(Boolean).join(' · ')
    if (no.agente === undefined) return null // função ou partitura sem modelo: sem rótulo, como antes
    const so = { texto: padraoDe(lido || undefined), padrao: true }
    return { modelo: so, texto: so.texto }
  }
  const parteModelo: ParteDoRotulo = modelo
    ? { texto: nomeDoModelo(modelo, vistos), padrao: false }
    : doProcesso
      ? { texto: doProcesso, padrao: true }
      : { texto: padraoDe(dele.modelo ? nomeDoModelo(dele.modelo, vistos) : undefined), padrao: true }
  return junto(parteModelo, esforco ? { texto: esforcoLegivel(esforco), padrao: false } : esforcoDoPadrao)
}

// ---------- modos de permissão do chat (1.9.13, frente B; desenho do §6 do plano) ----------

export interface InfoDoModo {
  modo: ModoDePermissao
  /** Pílula do seletor (uma ou duas palavras). */
  rotulo: string
  /** Frase do menu. */
  descricao: string
  /** Escolher abre SEMPRE uma confirmação (só `bypassPermissions`). */
  confirmar: boolean
}

/** Os 5 modos, do mais cuidadoso ao mais solto (a ordem do menu). `dontAsk` não entra. */
export const MODOS_DO_CHAT: readonly InfoDoModo[] = [
  { modo: 'plan', rotulo: 'Planejar', descricao: 'Só lê e monta um plano. Nada muda até você aprovar.', confirmar: false },
  { modo: 'default', rotulo: 'Perguntar', descricao: 'Pede seu OK antes de editar arquivo e da maioria dos comandos.', confirmar: false },
  { modo: 'acceptEdits', rotulo: 'Aceitar edições', descricao: 'Edita os arquivos da pasta sem perguntar; comando ainda pergunta.', confirmar: false },
  { modo: 'auto', rotulo: 'Auto', descricao: 'Um verificador do Claude revê cada ação e barra a arriscada. Quase não pergunta.', confirmar: false },
  { modo: 'bypassPermissions', rotulo: 'Sem perguntas', descricao: 'Faz tudo sem pedir. Só numa pasta que você aceita desfazer.', confirmar: true }
]

export const infoDoModo = (modo: ModoDePermissao): InfoDoModo => MODOS_DO_CHAT.find((m) => m.modo === modo) ?? MODOS_DO_CHAT[3]!

/** A flag que abre o Claude neste modo (o valor sai da lista fixa acima, nunca de texto livre). */
export const flagDoModo = (modo: ModoDePermissao): string[] => ['--permission-mode', infoDoModo(modo).modo]

/** O modo que corresponde à permissão do Auto do kanban (`funcao` = não mexe: sem modo). */
export function modoDaPermissaoDoAuto(p: PermissaoDoAuto): ModoDePermissao | null {
  return p === 'auto' ? 'auto' : p === 'edicoes' ? 'acceptEdits' : p === 'sem-perguntas' ? 'bypassPermissions' : null
}

/** O caminho de volta: `plan` e `default` não existem no Auto do kanban. */
export function permissaoDoAutoDoModo(m: ModoDePermissao): PermissaoDoAuto | null {
  return m === 'auto' ? 'auto' : m === 'acceptEdits' ? 'edicoes' : m === 'bypassPermissions' ? 'sem-perguntas' : null
}

const MODOS_DA_CLI: readonly string[] = MODOS_DO_CHAT.map((m) => m.modo)

/** O modo escrito numa linha do Claude (`--permission-mode X` ou `=X`; o último vale); nada se não há ou não é um dos 5. */
export function modoDaLinha(linha: string): ModoDePermissao | undefined {
  const pedacos = linha.match(/"[^"]*"|'[^']*'|\S+/g) ?? []
  const limpa = (v: string): string => v.replace(/^["']|["']$/g, '')
  let achado: string | undefined
  for (let i = 0; i < pedacos.length; i++) {
    const p = pedacos[i]!
    if (p === '--permission-mode' && i + 1 < pedacos.length) achado = limpa(pedacos[++i]!)
    else if (p.startsWith('--permission-mode=')) achado = limpa(p.slice('--permission-mode='.length))
  }
  return achado !== undefined && MODOS_DA_CLI.includes(achado) ? (achado as ModoDePermissao) : undefined
}
