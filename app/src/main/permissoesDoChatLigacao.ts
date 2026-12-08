import { homedir } from 'node:os'
import { CANAIS_CHAT } from '../shared/api'
import { temCaraDeSegredo } from '../shared/arquivos'
import type { EventoDoChat, ModoDePermissao, PedidoDePermissao } from '../shared/chat'
import { CANAIS_CONFIANCA_DO_CHAT, FilaDePermissoes, caminhoParaLer, montarCartao, type CartaoDePermissao } from '../shared/permissaoDoChat'
import { arquivoDoClaude, confiarNaPasta, pastaConfiavel, raizDoRepositorio } from './confiancaClaude'
import { lerArquivoParaDiff, registrarPermissoesDoChat, type IpcDoChat } from './permissoesDoChat'
import { remetenteDaJanela } from './ipcSeguro'

// Chat (1.9.13), frente B: a ligação real (módulos de verdade) das peças de `permissoesDoChat.ts` e da fila. É este
// arquivo que o motor (`terminais.ts`/`motorChat.ts`) usa; a prova cobre as peças com dependências de mentira.

export interface OpcoesDasPermissoesDoChat {
  /** Escreve uma linha de protocolo na entrada do processo do cartão (`false` = processo morto). */
  enviar(cartaoId: string, mensagem: Record<string, unknown>): boolean
  emitir(cartaoId: string, evento: EventoDoChat): void
  aoMudarModo?(cartaoId: string, modo: ModoDePermissao): void
  /** A nota de uma rejeição entra como fala do usuário. */
  falar?(cartaoId: string, texto: string): void
  /** A pasta do cartão (do estado do principal). */
  pastaDoCartao(cartaoId: string): string | null
  /** A janela do evento é a dona do espaço do cartão (`daJanelaDona`). */
  donaDoCartao?(evento: unknown, cartaoId: string): boolean
}

export interface PermissoesDoChat {
  fila: FilaDePermissoes
  /** O cartão do pedido (com o diff contra o arquivo de hoje) para o evento `permissao` que vai à tela. */
  cartao(cartaoId: string, pedido: PedidoDePermissao): CartaoDePermissao
  /** Registra `chat:responder-permissao`, `chat:pasta-confiavel` e `chat:confiar-pasta`. */
  registrar(ipc: IpcDoChat): void
}

export function criarPermissoesDoChat(o: OpcoesDasPermissoesDoChat): PermissoesDoChat {
  const fila = new FilaDePermissoes({ enviar: o.enviar, emitir: o.emitir, aoMudarModo: o.aoMudarModo, falar: o.falar })
  return {
    fila,
    cartao: (cartaoId, pedido) => {
      const caminho = caminhoParaLer(pedido)
      const pasta = o.pastaDoCartao(cartaoId) ?? ''
      return montarCartao(pedido, caminho ? lerArquivoParaDiff(caminho, pasta, temCaraDeSegredo) : undefined)
    },
    registrar: (ipc) =>
      registrarPermissoesDoChat(ipc, {
        responder: (id, resposta) => fila.responder('janela', id, resposta).ok,
        confianca: {
          pastaDoCartao: o.pastaDoCartao,
          arquivo: arquivoDoClaude,
          casa: () => homedir(),
          pastaConfiavel,
          confiarNaPasta,
          raizDoRepositorio
        },
        remetenteDaJanela,
        donaDoCartao: o.donaDoCartao,
        canais: { responder: CANAIS_CHAT.responderPermissao, pasta: CANAIS_CONFIANCA_DO_CHAT.pasta, confiar: CANAIS_CONFIANCA_DO_CHAT.confiar }
      })
  }
}
