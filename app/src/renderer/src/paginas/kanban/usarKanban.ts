import { useCallback, useEffect, useRef, useState } from 'react'
import type { LeituraDoKanban, OperacaoDoKanban, ResultadoDoKanban } from '../../../../shared/kanban'
import type { EstadoDoAuto, OpcoesDoAuto, ResultadoDoAuto, ResultadoDoLote } from '../../../../shared/kanbanAuto'

// Os dados do Kanban do espaço desta janela. O processo principal é o dono do arquivo: a página lê, pede mudanças e
// relê quando chega o aviso `{ tipo: 'kanban' }` (agente, MCP ou outra janela gravou). A situação dos responsáveis
// (livre/ocupado) muda sem gravação nenhuma, então a leitura também se repete de 3 em 3 s com a janela visível.

const PASSO_MS = 3000

// `aoAvisar` prende um ouvinte de IPC por chamada e não tem como soltar: liga UMA vez e reparte daqui.
const ouvintes = new Set<(espacoId: string) => void>()
// 1.9.11: a fila do Auto avisa por outro tipo (`kanban-auto`, e `kanban-auto-atencao` quando algo pede o usuário)
const ouvintesDoAuto = new Set<(espacoId: string) => void>()
let ligado = false
function ligarAvisos(): void {
  if (ligado) return
  ligado = true
  window.ork.janelas.aoAvisar((aviso) => {
    if (aviso.tipo === 'kanban') ouvintes.forEach((o) => o(aviso.espacoId))
    else if (aviso.tipo === 'kanban-auto' || aviso.tipo === 'kanban-auto-atencao') ouvintesDoAuto.forEach((o) => o(aviso.espacoId))
  })
}
export function ouvirAvisos(ouvinte: (espacoId: string) => void): () => void {
  ligarAvisos()
  ouvintes.add(ouvinte)
  return () => void ouvintes.delete(ouvinte)
}
export function ouvirAvisosDoAuto(ouvinte: (espacoId: string) => void): () => void {
  ligarAvisos()
  ouvintesDoAuto.add(ouvinte)
  return () => void ouvintesDoAuto.delete(ouvinte)
}

export interface DadosDoKanban {
  leitura: LeituraDoKanban | null
  erro: string | null
  aplicar: (operacao: OperacaoDoKanban) => Promise<ResultadoDoKanban>
  /**
   * Lê agora (fora da vez dos 3 s) e devolve a leitura: o menu ⋯ da coluna se monta com ela, para não mostrar o estado
   * de antes de uma mudança por agente ou API. null = falhou, ou uma gravação passou na frente (use a de agora).
   */
  reler: () => Promise<LeituraDoKanban | null>
}

export function usarKanban(espacoId: string | undefined): DadosDoKanban {
  // a leitura guarda de que espaço é: logo depois de trocar de espaço, a do anterior não vale (nem por um quadro)
  const [lida, setLida] = useState<{ espacoId: string; leitura: LeituraDoKanban } | null>(null)
  const leitura = lida && lida.espacoId === espacoId ? lida.leitura : null
  const [erro, setErro] = useState<string | null>(null)
  // Cada gravação sobe a geração: uma leitura que saiu antes dela (e volta depois) traria o arquivo velho de volta.
  const geracao = useRef(0)

  const ler = useCallback((): void => {
    if (!espacoId) return
    const minha = geracao.current
    window.ork.kanban.ler(espacoId).then(
      (l) => {
        if (geracao.current !== minha) return
        setLida({ espacoId, leitura: l })
        setErro(null)
      },
      (e: unknown) => setErro(e instanceof Error ? e.message : String(e))
    )
  }, [espacoId])

  useEffect(() => {
    setErro(null)
    if (!espacoId) return
    ler()
    const sair = ouvirAvisos((id) => {
      if (id === espacoId) ler()
    })
    const t = setInterval(() => {
      if (!document.hidden) ler()
    }, PASSO_MS)
    const visivel = (): void => {
      if (!document.hidden) ler()
    }
    document.addEventListener('visibilitychange', visivel)
    return () => {
      sair()
      clearInterval(t)
      document.removeEventListener('visibilitychange', visivel)
    }
  }, [espacoId, ler])

  const aplicar = useCallback(
    async (operacao: OperacaoDoKanban): Promise<ResultadoDoKanban> => {
      if (!espacoId) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }
      geracao.current++
      let r: ResultadoDoKanban
      try {
        r = await window.ork.kanban.aplicar(espacoId, operacao)
      } catch (e) {
        r = { ok: false, erro: e instanceof Error ? e.message : String(e) }
      }
      if (r.ok) {
        const arquivo = r.arquivo
        setLida((l) => (l && l.espacoId === espacoId ? { ...l, leitura: { ...l.leitura, arquivo } } : l))
      }
      return r
    },
    [espacoId]
  )

  const reler = useCallback(async (): Promise<LeituraDoKanban | null> => {
    if (!espacoId) return null
    const minha = geracao.current
    try {
      const l = await window.ork.kanban.ler(espacoId)
      if (geracao.current !== minha) return null
      setLida({ espacoId, leitura: l })
      setErro(null)
      return l
    } catch {
      return null
    }
  }, [espacoId])

  return { leitura, erro, aplicar, reler }
}

export interface DadosDoAuto {
  /** null enquanto não leu (ou se a leitura falhou: a coluna some em vez de mostrar uma fila falsa). */
  estado: EstadoDoAuto | null
  rodar: (numero: number, opcoes: OpcoesDoAuto) => Promise<ResultadoDoAuto>
  tirar: (numero: number) => Promise<ResultadoDoAuto>
  limite: (valor: number) => Promise<ResultadoDoAuto>
  dispensar: (itemId: string) => Promise<ResultadoDoAuto>
  /** (1.9.23) Põe várias de uma vez (não mexe no limite). */
  porVarias: (numeros: number[], opcoes: OpcoesDoAuto) => Promise<ResultadoDoLote>
  tirarLote: (loteId: string) => Promise<ResultadoDoAuto>
}

/**
 * A fila do Auto do espaço desta janela (1.9.11): lê ao abrir, quando chega `kanban-auto` e de 3 em 3 s com a janela
 * visível (o limite e o uso mudam por outros espaços também). Toda mudança relê na hora, para a coluna não mostrar o de antes.
 */
export function usarAuto(espacoId: string | undefined): DadosDoAuto {
  const [lido, setLido] = useState<{ espacoId: string; estado: EstadoDoAuto } | null>(null)
  const estado = lido && lido.espacoId === espacoId ? lido.estado : null

  const ler = useCallback((): void => {
    if (!espacoId) return
    window.ork.kanbanAuto.ler(espacoId).then(
      (e) => setLido({ espacoId, estado: e }),
      () => {} // sem a fila (main sem o Auto): a coluna não aparece, o resto do kanban segue
    )
  }, [espacoId])

  useEffect(() => {
    if (!espacoId) return
    ler()
    const sair = ouvirAvisosDoAuto((id) => {
      if (id === espacoId) ler()
    })
    const t = setInterval(() => {
      if (!document.hidden) ler()
    }, PASSO_MS)
    return () => {
      sair()
      clearInterval(t)
    }
  }, [espacoId, ler])

  const pedir = useCallback(
    async <R extends { ok: boolean }>(f: () => Promise<R>): Promise<R | { ok: false; erro: string }> => {
      let r: R | { ok: false; erro: string }
      try {
        r = await f()
      } catch (e) {
        r = { ok: false, erro: e instanceof Error ? e.message : String(e) }
      }
      ler()
      return r
    },
    [ler]
  )
  const sem: { ok: false; erro: string } = { ok: false, erro: 'nenhum espaço aberto nesta janela' }
  return {
    estado,
    rodar: (numero, opcoes) => (espacoId ? pedir(() => window.ork.kanbanAuto.rodar(espacoId, numero, opcoes)) : Promise.resolve(sem)),
    tirar: (numero) => (espacoId ? pedir(() => window.ork.kanbanAuto.tirar(espacoId, numero)) : Promise.resolve(sem)),
    limite: (valor) => pedir(() => window.ork.kanbanAuto.limite(valor)),
    dispensar: (itemId) => (espacoId ? pedir(() => window.ork.kanbanAuto.dispensar(espacoId, itemId)) : Promise.resolve(sem)),
    porVarias: (numeros, opcoes) => (espacoId ? pedir(() => window.ork.kanbanAuto.porVarias(espacoId, numeros, opcoes)) : Promise.resolve(sem)),
    tirarLote: (loteId) => (espacoId ? pedir(() => window.ork.kanbanAuto.tirarLote(espacoId, loteId)) : Promise.resolve(sem))
  }
}
