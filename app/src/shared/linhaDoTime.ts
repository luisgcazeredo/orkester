// 1.9.15 (A0): a linha do tempo do time na conversa de quem coordena (desenho: .contexto/1914-chat-critica.md §2.4).
// Puro (sem Electron, sem fs). Quem lê o disco e junta: main/linhaDoTime.ts. Quem mistura com a conversa: a janela.

import type { ArquivoDoKanban } from './kanban'

/**
 * Uma linha de `~/.orkester/registro/<dia>.jsonl` (main/espera.ts `registrar`). `deId`/`paraId` são NOVOS (1.9.15) e
 * opcionais: o registro antigo só tem nomes, e o leitor o usa só como reserva (nome → id pelos vivos).
 */
export interface LinhaDoRegistro {
  quando: string
  espaco: string
  de: string
  para: string | null
  comando: string
  texto: string
  deId?: string
  paraId?: string | null
  /** 1.9.15: `kanban criar|mover` e `abrir --tarefa`: o número da tarefa. */
  tarefa?: number
  /** 1.9.15: a ação passou por "Pede aprovação": o id do `PedidoSegurado` (shared/aprovacao.ts). */
  pedido?: string
}

/** Comandos novos do registro (1.9.15). Os de antes ficam: `abrir`, `pedir`, `entregar`, `fechar`, `passar`, `sair`, `motor`, `caixa-*`… */
export const COMANDOS_DO_REGISTRO_1915 = {
  kanbanCriar: 'kanban criar',
  kanbanMover: 'kanban mover',
  aprovada: 'aprovacao-aprovada',
  recusada: 'aprovacao-recusada'
} as const

export type TipoDoItemDoTime =
  /** `pedir` entre dois do time (inclusive o Maestro → alguém). */
  | 'recado'
  /** `entregar` (ENTREGA). */
  | 'entrega'
  /** Comentário do kanban numa tarefa do time (de agente ou do usuário). */
  | 'comentario'
  /** O que alguém fez sozinho: abrir, fechar, criar/mover tarefa, passar, sair, motor. Vira linha curta, sem balão. */
  | 'acao'

export interface ItemDoTime {
  /** Estável entre leituras (quando + de + comando + hash curto do texto): a janela junta sem repetir. */
  id: string
  /** ISO. É a ordem. */
  em: string
  tipo: TipoDoItemDoTime
  /** null = o usuário (comentário pela página). */
  deId: string | null
  deNome: string
  paraId: string | null
  paraNome: string | null
  /** recado/entrega/comentário: o texto (até 4000); ação: a frase curta pronta ("Abriu Revisor", "Criou #365 Plano técnico", "Moveu #365 para Revisão"). */
  texto: string
  /** O comando do registro, para a janela agrupar ações seguidas iguais ("Criou #365 e #366"). */
  comando?: string
  tarefa?: number
  /** A ação passou por "Pede aprovação" e o usuário decidiu ("✓ você aprovou"). */
  aprovacao?: 'aprovada' | 'recusada'
  /**
   * 1.9.15 (#408): o id do pedido de aprovação. A decisão (`aprovacao-aprovada|recusada`) leva o dela; a AÇÃO que a decisão liberou leva o
   * mesmo (o leitor casa 1 a 1). A janela esconde a decisão só quando existe uma ação com o mesmo `pedido`.
   */
  pedido?: string
  /**
   * Já está na conversa da raiz como mensagem (recado/entrega/aviso que a caixa entregou A ELA): a janela não repete.
   * O leitor marca; não some, para o filtro "Falas e ações" e para quem lê a conversa de outro membro.
   */
  naConversaDaRaiz?: true
}

export interface LinhaDoTempoDoTime {
  raiz: string
  /** Em ordem de `em` (mais antigo primeiro). */
  itens: ItemDoTime[]
  /** O `em` do último item: a próxima leitura pede `desde` = isto. */
  ate: string | null
}

/** Quantos dias de registro o leitor abre, no máximo (a conversa pode ser antiga; o resto fica no histórico do chat). */
export const DIAS_DO_REGISTRO_NA_LINHA = 14

/** O que mudou no kanban entre antes e depois de uma operação: a ação que vai ao registro (`kanban criar|mover`). */
export interface MudancaDoKanban {
  comando: (typeof COMANDOS_DO_REGISTRO_1915)['kanbanCriar' | 'kanbanMover']
  numero: number
  titulo: string
  /** mover: o NOME da coluna de destino. */
  coluna?: string
}

/**
 * Frente D2-back preenche (com prova): tarefas que nasceram (número novo) e que trocaram de coluna. Ordem: por número.
 * Mesma tarefa criada e movida na mesma operação = só `criar`. Apagada/restaurada/editada/comentada: nada.
 */
export function mudancasDoKanban(antes: ArquivoDoKanban, depois: ArquivoDoKanban): MudancaDoKanban[] {
  const antesPorNumero = new Map(antes.tarefas.map((tarefa) => [tarefa.numero, tarefa]))
  const colunas = new Map(depois.colunas.map((coluna) => [coluna.id, coluna.nome]))
  return depois.tarefas
    .flatMap((tarefa): MudancaDoKanban[] => {
      const anterior = antesPorNumero.get(tarefa.numero)
      if (!anterior) return [{ comando: COMANDOS_DO_REGISTRO_1915.kanbanCriar, numero: tarefa.numero, titulo: tarefa.titulo }]
      if (anterior.coluna !== tarefa.coluna) {
        return [{ comando: COMANDOS_DO_REGISTRO_1915.kanbanMover, numero: tarefa.numero, titulo: tarefa.titulo, coluna: colunas.get(tarefa.coluna) ?? tarefa.coluna }]
      }
      return []
    })
    .sort((a, b) => a.numero - b.numero)
}
