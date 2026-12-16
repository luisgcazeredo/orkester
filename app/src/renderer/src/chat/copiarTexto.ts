// 1.9.17: copiar para a área de transferência sem estourar. Sem `navigator.clipboard` (janela sem permissão) a chamada lançava ao vivo
// e o botão "Copiar" não dizia nada; agora devolve `false` e a tela mostra o aviso.

export interface AreaDeTransferencia {
  writeText?: (texto: string) => Promise<void>
}

/** Copia `texto`. `true` = copiou; `false` = não deu (sem área de transferência, recusa ou erro, inclusive síncrono). Nunca lança. */
export async function copiarTexto(texto: string, area: AreaDeTransferencia | undefined = typeof navigator === 'undefined' ? undefined : navigator.clipboard): Promise<boolean> {
  try {
    if (!area || typeof area.writeText !== 'function') return false
    await area.writeText(texto)
    return true
  } catch {
    return false
  }
}

export const AVISO_DE_COPIA_FALHOU = 'Não deu para copiar. Selecione o texto e use Ctrl+C.'
