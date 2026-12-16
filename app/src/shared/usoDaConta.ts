// Uso da conta (1.9.16, frente B): quanto da cota de 5 h e da semana cada conta já gastou. Puro: sem disco, sem Electron.
// Fontes MEDIDAS (.contexto/1916-plano-tecnico.md §2, U1 e C6): Claude = `rate_limit_event` do stream das conversas em chat
// (só `seven_day` hoje; a conta antiga não tem janela de 5 h); Codex = `account/rateLimits/updated` dos cartões em chat e o
// último `token_count` das sessões em `~/.codex/sessions` (`primary` 300 min = 5 h, `secondary` 10080 min = semana; inteiro 0–100).
// Este arquivo é o CONTRATO das frentes A (chama `anotarUso`), B (preenche) e da barra de páginas.

export type MotorDaConta = 'claude' | 'codex'
export type JanelaDoUso = '5h' | 'semana'

export interface JanelaDeUso {
  janela: JanelaDoUso
  /** Quanto já gastou, 0–100 (inteiro ou fração). Nunca 0 por falta de dado: sem dado a janela não existe. */
  usado: number
  /** Quando a janela zera (ms desde 1970). Ausente = a fonte não disse. */
  reseta?: number
  /** Limite semanal POR MODELO (o `/usage` do Claude mostra "Fable 1 %"): o nome do modelo como a fonte mandou. Ausente = a conta toda. */
  modelo?: string
}

export interface UsoDaConta {
  motor: MotorDaConta
  /** Só as janelas que a fonte informou (Claude: só `semana` hoje). Vazio = "não sei". */
  janelas: JanelaDeUso[]
  /** Quando este número foi lido (ms desde 1970): a tela diz "atualizado há…". */
  em: number
  /** De onde veio: o chat do Claude/Codex aberto, o app-server, ou o `token_count` da sessão do Codex (terminal, só leitura). */
  /** 1.9.17: `statusline` = a linha de status de um Claude em TERMINAL (Pro/Max), pelo arquivo `ARQUIVO_DA_STATUSLINE`. */
  fonte: 'chat' | 'app-server' | 'sessao' | 'statusline'
  /** Plano da conta quando a fonte diz (Codex: `plus`…). Nunca id de conta nem e-mail. */
  plano?: string
  /**
   * 1.9.17 (decisão do Luís, 15/12): janelas que a fonte CONFIRMOU que esta conta não tem. A tela diz "não se aplica"
   * (nunca 0 %, nunca "?" eterno). Só a statusline confirma: uma leitura COM `rate_limits` e sem `five_hour` → `['5h']`.
   * Uma leitura SEM `rate_limits` (a 1ª, antes da resposta: E0.4 da 1.9.17) não confirma nada. Janela nesta lista não
   * aparece em `janelas`. Ausente = nada confirmado.
   */
  naoSeAplica?: JanelaDoUso[]
}

/**
 * 1.9.17: a statusline de teste do Orkester (script em `app/recursos/`, frente B) grava a ENTRADA que o Claude lhe dá
 * (JSON; dela só sai o `rate_limits`) neste arquivo, dentro de `~/.orkester/uso/`, por troca atômica. O principal lê ao
 * abrir o painel de uso e a cada `ler(true)`. Sem rede, sem cano, sem processo periódico.
 */
export const ARQUIVO_DA_STATUSLINE = 'statusline-claude.json'

/**
 * 1.9.17 (frente B implementa e prova; STUB no A0): a entrada da statusline do Claude → uso. Formato medido (E0.4, claude
 * 2.1.347): `rate_limits = { seven_day?: {used_percentage 0–100, resets_at s}, five_hour?: {…} }`. Regras: sem
 * `rate_limits` → `null`; com `rate_limits` e sem `five_hour` → `naoSeAplica: ['5h']`; `seven_day` → janela `semana`.
 * Nunca lança.
 */
export function doStatusline(bruto: unknown, em: number = Date.now()): UsoDaConta | null {
  try {
    if (!ehObjeto(bruto) || !ehObjeto(bruto.rate_limits)) return null
    const limites = bruto.rate_limits
    const janelas: JanelaDeUso[] = []
    const pegar = (nome: string, janela: JanelaDoUso): void => {
      const w = limites[nome]
      if (!ehObjeto(w)) return
      const u = numero(w.used_percentage)
      const certo = u === undefined ? undefined : limitar(u)
      if (certo === undefined) return
      const j: JanelaDeUso = { janela, usado: certo }
      const reseta = emMs(w.resets_at)
      if (reseta !== undefined) j.reseta = reseta
      janelas.push(j)
    }
    pegar('five_hour', '5h')
    pegar('seven_day', 'semana')
    const uso: UsoDaConta = { motor: 'claude', janelas, em, fonte: 'statusline' }
    // só a AUSÊNCIA da chave confirma "esta conta não tem 5 h"; um `five_hour` torto não confirma nada
    if (limites.five_hour === undefined) uso.naoSeAplica = ['5h']
    return uso
  } catch {
    return null
  }
}

/** Escala do `utilization` do Claude: `fracao` = 0.04 quer dizer 4 %; `percentual` = 0.04 quer dizer 0,04 %. O Luís confirmou `fracao` (14/12). */
export type EscalaDoClaude = 'fracao' | 'percentual'
export const ESCALA_DO_CLAUDE: EscalaDoClaude = 'fracao'

/** Limiares da barra: 80 % âmbar, 95 % vermelho. */
export const USO_ALERTA = 80
export const USO_CRITICO = 95

/** O que a tela guarda e recebe: a lista (no máximo um por motor). */
export type EstadoDoUso = UsoDaConta[]

const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const numero = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
/** 0–100, com no máximo 2 casas (0,07 × 100 não pode virar 7,000000000000001). */
const limitar = (n: number): number | undefined => {
  const r = Math.round(n * 100) / 100
  return r >= 0 && r <= 100 ? r : undefined // fora de 0–100 = "não sei" (nunca vira 0 % nem 100 %)
}
/** Segundos desde 1970 (como as duas fontes mandam) → ms. Ausente ou absurdo = `undefined`. */
const emMs = (s: unknown): number | undefined => {
  const n = numero(s)
  return n !== undefined && n > 0 ? Math.round(n * 1000) : undefined
}

/** A chave de uma janela: `5h`, `semana` ou `semana:<modelo>`. Serve para juntar leituras novas às guardadas. */
export const chaveDaJanela = (j: Pick<JanelaDeUso, 'janela' | 'modelo'>): string => (j.modelo ? `${j.janela}:${j.modelo}` : j.janela)

/**
 * Normalizadores puros. Contrato: entrada qualquer (tolerante, nunca lança); devolve `null` se a fonte não trouxe janela
 * nenhuma. A janela do Codex sai por `windowDurationMins` (300 → 5h, 10080 → semana), NÃO pela posição (`primary`/`secondary`).
 * `em` (opcional) é o momento da leitura, para quando a fonte é um arquivo antigo.
 *
 * Claude: `rate_limit_event.rate_limit_info.unifiedWindows` = `{ seven_day, five_hour?, seven_day_<modelo>? }`, cada uma com
 * `utilization` e `resetsAt` (segundos). Só entram as janelas que o evento trouxe (a conta antiga não tem a de 5 h).
 */
export function doEventoDoClaude(bruto: unknown, escala: EscalaDoClaude = ESCALA_DO_CLAUDE, em: number = Date.now()): UsoDaConta | null {
  try {
    if (!ehObjeto(bruto)) return null
    const info = ehObjeto(bruto.rate_limit_info) ? bruto.rate_limit_info : bruto
    const fator = escala === 'fracao' ? 100 : 1
    const porChave = new Map<string, JanelaDeUso>()
    const pegar = (nome: string, w: unknown): void => {
      if (!ehObjeto(w)) return
      const u = numero(w.utilization)
      if (u === undefined) return
      let janela: JanelaDoUso
      let modelo: string | undefined
      if (nome === 'five_hour') janela = '5h'
      else if (nome === 'seven_day') janela = 'semana'
      else {
        const m = /^seven_day_([A-Za-z0-9._-]{1,40})$/.exec(nome)
        if (!m) return
        janela = 'semana'
        modelo = m[1]
      }
      const certo = limitar(u * fator)
      if (certo === undefined) return
      const j: JanelaDeUso = { janela, usado: certo }
      const reseta = emMs(w.resetsAt)
      if (reseta !== undefined) j.reseta = reseta
      if (modelo) j.modelo = modelo
      porChave.set(chaveDaJanela(j), j)
    }
    if (ehObjeto(info.unifiedWindows)) for (const [nome, w] of Object.entries(info.unifiedWindows)) pegar(nome, w)
    // reserva: evento sem `unifiedWindows` mas com o tipo e o número soltos
    if (porChave.size === 0 && typeof info.rateLimitType === 'string') pegar(info.rateLimitType, { utilization: info.utilization, resetsAt: info.resetsAt })
    if (porChave.size === 0) return null
    return { motor: 'claude', janelas: [...porChave.values()], em, fonte: 'chat' }
  } catch {
    return null
  }
}

const janelaPorMinutos = (m: number): JanelaDoUso | null => (m >= 240 && m <= 360 ? '5h' : m >= 9000 && m <= 11000 ? 'semana' : null)

/**
 * Codex: aceita o `params` de `account/rateLimits/updated` (`{ rateLimits: { primary, secondary, planType } }`, camelCase), a
 * resposta de `account/rateLimits/read` (idem) e o `rate_limits` do `token_count` da sessão (`{ primary, secondary, plan_type }`,
 * snake_case, com ou sem o `payload` em volta). `used_percent`/`usedPercent` já é 0–100; `resets_at`/`resetsAt` é em segundos.
 */
export function doCodex(bruto: unknown, fonte: UsoDaConta['fonte'] = 'app-server', em: number = Date.now()): UsoDaConta | null {
  try {
    if (!ehObjeto(bruto)) return null
    const aninhado = (o: Record<string, unknown>): Record<string, unknown> | undefined =>
      ehObjeto(o.rateLimits) ? o.rateLimits : ehObjeto(o.rate_limits) ? o.rate_limits : undefined
    const limites = aninhado(bruto) ?? (ehObjeto(bruto.payload) ? (aninhado(bruto.payload) ?? bruto.payload) : bruto)
    const porChave = new Map<string, JanelaDeUso>()
    for (const w of [limites.primary, limites.secondary]) {
      if (!ehObjeto(w)) continue
      const usado = numero(w.usedPercent ?? w.used_percent)
      const minutos = numero(w.windowDurationMins ?? w.window_minutes ?? w.windowMinutes)
      if (usado === undefined || minutos === undefined) continue
      const janela = janelaPorMinutos(minutos)
      if (!janela) continue
      const certo = limitar(usado)
      if (certo === undefined) continue
      const j: JanelaDeUso = { janela, usado: certo }
      const reseta = emMs(w.resetsAt ?? w.resets_at)
      if (reseta !== undefined) j.reseta = reseta
      porChave.set(chaveDaJanela(j), j)
    }
    if (porChave.size === 0) return null
    const uso: UsoDaConta = { motor: 'codex', janelas: [...porChave.values()], em, fonte }
    const plano = limites.planType ?? limites.plan_type
    if (typeof plano === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(plano)) uso.plano = plano.toLowerCase()
    return uso
  } catch {
    return null
  }
}

export interface ApiUso {
  /** O último uso conhecido de cada conta (vazio = "não sei"). `atualizar` relê o Codex das sessões agora (no máx. 1 por minuto). */
  ler(atualizar?: boolean): Promise<EstadoDoUso>
  /** Avisa a cada mudança (a janela relê pelo argumento). Devolve o cancelador. */
  aoMudar(ouvinte: (uso: EstadoDoUso) => void): () => void
}

export const CANAIS_USO = {
  ler: 'uso:ler',
  /** do principal para a janela; 1º argumento: `EstadoDoUso` */
  mudou: 'uso:mudou'
} as const
