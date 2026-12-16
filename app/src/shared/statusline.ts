// 1.9.17 (A0, frente B): o `--settings` de um Claude em TERMINAL com a statusline do Orkester junto. Puro: sem disco
// (o conteúdo do arquivo do cartão chega por `lerArquivo`), sem Electron. CONTRATO; a frente B implementa e prova.
// Medido (E0 1.9.15 e E0.4 1.9.17): com dois `--settings`, o último vence e o primeiro some inteiro → um arquivo só.

/** O bloco `statusLine` do settings do Claude. */
export interface StatusLineDoClaude {
  type: 'command'
  command: string
  padding?: number
}

export type SettingsMesclado =
  /** `settings`: o do cartão (todas as chaves) + `statusLine`. A frente B grava num arquivo do Orkester e passa UM `--settings`. */
  | { ok: true; settings: Record<string, unknown> }
  /**
   * Não injeta (o cartão abre como hoje, sem a 5 h): `tem-statusline` = o do cartão ou o global do usuário já tem
   * `statusLine` (a nossa esconderia a dele); `ilegivel` = o `--settings` do cartão não é JSON nem arquivo JSON legível.
   */
  | { ok: false; motivo: 'tem-statusline' | 'ilegivel' }

/**
 * `doCartao`: o valor do `--settings` que o cartão já passa (JSON ou caminho), ou ausente. `globalTemStatusLine`: o
 * `~/.claude/settings.json` do usuário tem `statusLine` (o principal lê, SÓ leitura). STUB: devolve `ilegivel` até a frente B.
 */
export function mesclarSettings(
  doCartao: string | undefined,
  nossa: StatusLineDoClaude,
  globalTemStatusLine: boolean,
  lerArquivo: (caminho: string) => string | null
): SettingsMesclado {
  const lerJson = (texto: string): Record<string, unknown> | null => {
    try {
      const o: unknown = JSON.parse(texto.replace(/^﻿/, ''))
      return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : null
    } catch {
      return null
    }
  }
  let base: Record<string, unknown> = {}
  const valor = doCartao?.trim()
  if (valor) {
    let lido: Record<string, unknown> | null
    if (valor.startsWith('{')) lido = lerJson(valor)
    else {
      let texto: string | null = null
      try {
        texto = lerArquivo(valor)
      } catch {
        texto = null
      }
      lido = texto === null ? null : lerJson(texto)
    }
    if (!lido) return { ok: false, motivo: 'ilegivel' }
    base = lido
  }
  if (base.statusLine !== undefined || globalTemStatusLine) return { ok: false, motivo: 'tem-statusline' }
  return { ok: true, settings: { ...base, statusLine: { ...nossa } } }
}
