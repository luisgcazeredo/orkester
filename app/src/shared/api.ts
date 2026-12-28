// Contrato entre a janela (renderer) e o processo principal, exposto pelo preload em window.ork.
import type {
  Agente,
  Andar,
  EntradaPasta,
  EspacoCarregado,
  EstadoJanela,
  Preferencias,
  ResultadoDaRotina,
  ResultadoGit,
  ResumoEspaco,
  Rotina,
  SituacaoAndar
} from './modelo'
import type { PedidoNoQuadro } from './quadro/agente'
import type { FichaDeCatalogo } from './catalogo'
import type { PreferenciasParciais } from './preferencias'
import type { Esforco, ListaDeModelos, PadraoDoMotor } from './modelos'
import type { TarefaDoAgente } from './kanban'
import type { EstadoDoAuto, OpcoesDoAuto, PermissaoDoAuto, ResultadoDoAuto, ResultadoDoLote } from './kanbanAuto'
import type { ApiChat, ModoDePermissao, MotorDoCartao } from './chat'
import type { ApiUso } from './usoDaConta'
import type { ApiConta } from './conta'
import type { DecisaoDeAprovacao, PedidoSegurado } from './aprovacao'
import type { LinhaDoTempoDoTime } from './linhaDoTime'

/** O que o processo principal precisa para manter o processo de um cartão de terminal. */

/** Por que um agente recém-aberto não ficou pronto para receber o primeiro pedido. */
export type MotivoNaoPronto = 'confirmar' | 'desconhecido' | 'tempo' | 'encerrado' | 'saiu'

/**
 * O que aconteceu com o primeiro pedido de um cartão.
 * - `saiu`: confirmado. `ficou`: escrito no campo de entrada e NÃO enviado. `incerto`: pode ter saído; não repetir sem ver a tela.
 * - `nao-pronto`: nada foi digitado, o agente não ficou pronto (`motivo` diz por quê).
 * - `sem-sessao`: não há processo para esse cartão (ou o pedido era inválido); nada foi digitado.
 */
export type ResultadoDoPrimeiroPedido =
  | { status: 'saiu' | 'ficou' | 'incerto' | 'sem-sessao' }
  | { status: 'nao-pronto'; motivo: MotivoNaoPronto }

/**
 * A decisão do primeiro pedido, sem Electron: acha a sessão, espera o agente ficar pronto, digita e devolve o
 * status. `registrar` é chamado com a sessão e o resultado (é onde o processo principal grava registro e log).
 */
export async function primeiroPedidoDoCartao<S>(d: {
  id: unknown
  texto: unknown
  acharSessao: (id: string) => Promise<S | undefined>
  aguardarPronto: (s: S) => Promise<'pronto' | MotivoNaoPronto>
  digitar: (s: S, texto: string) => Promise<'saiu' | 'ficou' | 'incerto'>
  registrar: (s: S, resultado: ResultadoDoPrimeiroPedido) => void
  /**
   * 1.9.9 (U-obs2): o agente abriu parado numa pergunta (`confirmar`). Com isto, o pedido fica guardado: espera alguém
   * responder e a resposta é a nova leitura de pronto (`confirmar` de novo = ninguém respondeu no prazo). Sem isto, é
   * `nao-pronto` na hora, como antes. `aoGuardar` só registra que ficou esperando.
   */
  esperarAPergunta?: (s: S) => Promise<'pronto' | MotivoNaoPronto>
  aoGuardar?: (s: S) => void
  /** 1.9.14 (#381): `sem-sessao` nunca fica calado: quem chamou recebe o status e o principal registra o motivo. */
  aoSemSessao?: (id: unknown) => void
}): Promise<ResultadoDoPrimeiroPedido> {
  if (typeof d.id !== 'string' || typeof d.texto !== 'string' || !d.texto.trim()) {
    d.aoSemSessao?.(d.id)
    return { status: 'sem-sessao' }
  }
  const s = await d.acharSessao(d.id)
  if (!s) {
    d.aoSemSessao?.(d.id)
    return { status: 'sem-sessao' }
  }
  let pronto = await d.aguardarPronto(s)
  if (pronto === 'confirmar' && d.esperarAPergunta) {
    d.aoGuardar?.(s)
    pronto = await d.esperarAPergunta(s)
  }
  const resultado: ResultadoDoPrimeiroPedido =
    pronto === 'pronto' ? { status: await d.digitar(s, d.texto) } : { status: 'nao-pronto', motivo: pronto }
  d.registrar(s, resultado)
  return resultado
}

export interface EspecTerminal {
  /** Id do cartão: é também o id do processo. */
  id: string
  nome: string
  agente: Agente
  /** Linha digitada quando o shell abre (vazia = só o shell). */
  comando: string
  /** Pasta onde abre (a do cartão, a do andar ou a do espaço). */
  pasta: string
  /** Conversa do agente para retomar (Claude: escolhida ao criar; Codex: descoberta depois). */
  sessao?: string
  /** Cartão do agente que abriu este pelo `ork abrir`. */
  criadoPor?: string
  /** Função (papel) com que o cartão nasceu, para o `ork quem` dizer quem é quem. */
  funcao?: string
  /** Modelo do agente (ex.: opus, gpt-5.6-terra). Vazio: o que estiver no comando ou o padrão do motor. */
  modelo?: string
  /** Esforço de raciocínio. Vazio: o padrão do motor. */
  esforco?: Esforco
  /** 1.9.13: como o cartão de Claude abre: `chat` (processo sem tela) ou `terminal`. Ausente = terminal (dados antigos abrem iguais). */
  motor?: MotorDoCartao
  /** 1.9.13: modo de permissão do chat (guardado por cartão; passa junto na troca). Ausente = `MODO_INICIAL_DO_CHAT`. */
  modoChat?: ModoDePermissao
  /**
   * 1.9.14: conversa fechada (`NoTerminal.fechada`): o principal encerra o processo na hora SEM apagar o cache e não
   * cria nenhum; tirar a marca = cria com `--resume`. Ausente = como sempre.
   */
  fechada?: true
  /**
   * 1.9.15: "Pede aprovação" (`NoTerminal.aprovacao`). Lido pelo portão do principal (main/aprovacao.ts) a cada `ork`:
   * vale na hora, sem reabrir o processo. Vale para este cartão e para os descendentes dele. Ausente = "Sozinho, você vê".
   */
  aprovacao?: 'pede'
  /** 1.9.14: o cartão está no plano `fora` (só no Chat). Informativo para o principal (panorama, `ork quem`, MCP). */
  fora?: true
}

/** Como o terminal parou: o código de saída do processo, ou `PASTA_SUMIDA` (a pasta do cartão sumiu e nada foi aberto). */
export type SaidaDoTerminal = number | typeof PASTA_SUMIDA
export const PASTA_SUMIDA = 'pasta-sumida' as const

/** Retrato do terminal para um cartão que acabou de se ligar a ele. */
export interface RetratoTerminal {
  /** Tela e histórico, prontos para escrever no xterm. */
  retrato: string
  colunas: number
  linhas: number
  /** Código de saída, se o processo já terminou. */
  saiu: SaidaDoTerminal | null
}

/** Por que os recados de um cartão estão esperando (ver main/caixa.ts). */
export type MotivoDaFila = 'trabalhando' | 'pergunta' | 'digitando' | 'rascunho' | 'recado-antigo' | 'encerrado'

/** A caixa de entrada de um cartão: quantos recados esperam para ser digitados nele, e por quê. */
export interface ResumoDaCaixa {
  fila: number
  motivo: MotivoDaFila | null
  /** quem mandou cada recado, na ordem */
  de: string[]
  /** 1.9.10: o app largou um recado no campo porque você escreveu na hora da colagem; o aviso fica até o campo limpar ou o clique */
  misturado?: boolean
}

interface ApiTerminal {
  /**
   * Diz ao processo principal quais terminais o espaço tem (todos os andares) e as cordas entre eles.
   * Cria os que faltam e encerra (depois de uma folga, para o Ctrl+Z) os que saíram do quadro.
   * Devolve as conversas do Codex descobertas enquanto o espaço não estava aberto.
   */
  sincronizar(espacoId: string, terminais: EspecTerminal[], cordas: Array<[string, string]>): Promise<Record<string, string>>
  /** Liga o cartão ao processo: devolve o retrato e passa a receber a saída. */
  ligar(id: string): Promise<RetratoTerminal | null>
  desligar(id: string): void
  escrever(id: string, dados: string): void
  redimensionar(id: string, colunas: number, linhas: number): void
  /** Processo que terminou: abre de novo (retomando a conversa do agente). */
  reiniciar(id: string): Promise<boolean>
  /** Saída de um terminal só. Devolve a função que cancela a inscrição. */
  aoReceber(id: string, ouvinte: (dados: string) => void): () => void
  aoSair(id: string, ouvinte: (codigo: SaidaDoTerminal) => void): () => void
  /** O processo principal descobriu a conversa do agente (Codex) de um cartão. */
  aoDescobrirSessao(ouvinte: (id: string, sessao: string) => void): void
  /** A caixa de entrada de um cartão mudou (recados esperando para entrar nele). */
  aoMudarCaixa(ouvinte: (id: string, resumo: ResumoDaCaixa) => void): void
  /** As caixas com recado esperando, dos cartões deste espaço (para a janela que acabou de abrir). */
  caixas(espacoId: string): Promise<Record<string, ResumoDaCaixa>>
  /** O usuário diz que o campo de entrada do cartão está limpo: os recados podem entrar. */
  liberarCaixa(id: string): void
  /** Retrato leve dos terminais deste espaço para o painel de contexto. */
  contextos(espacoId: string): Promise<ResumoContextoTerminal[]>
  /**
   * Primeiro pedido de um cartão que nasceu com função: o processo principal espera o agente ficar pronto
   * e digita. A janela não faria isso direito — ela não sabe quando o agente terminou de abrir.
   */
  primeiroPedido(id: string, texto: string): Promise<ResultadoDoPrimeiroPedido>
  /**
   * O cartão passou a ser de outro agente: encerra o processo e abre o novo. A espec nova chega antes, pelo
   * `sincronizar` (as mensagens para o processo principal mantêm a ordem).
   */
  /** `antes`: agente, motor e comando do cartão ANTES da mudança (só a troca de modelo/esforço manda); sem ele o principal faz a troca completa (a segura). */
  trocar(id: string, antes?: { agente: string; motor?: string; comando?: string }): void
}

/** O processo principal lê a tela espelhada; sem rodapé reconhecível, `contexto` fica nulo. */
export interface ResumoContextoTerminal {
  id: string
  nome: string
  agente: Agente
  situacao: 'encerrado' | 'trabalhando' | 'pergunta' | 'livre'
  contexto: number | null
}


/** Pedidos que um agente faz pelo `ork` e que mexem no quadro (só a janela dona do espaço pode). */
export type PedidoDoAgente =
  /**
   * Abre uma sessão nova. `agente` é opcional desde a 1.2.5: sem ele, quem decide o motor é o preset da
   * função pedida — é o que deixa `ork abrir --funcao "Revisor"` nascer em Codex forte sem o agente
   * precisar saber que preset existe.
   */
  | {
      tipo: 'abrir'
      espacoId: string
      criador: string
      agente?: Agente
      preset?: string
      nome?: string
      pasta?: string
      funcao?: string
      modelo?: string
      esforco?: Esforco
      /**
       * 1.9.14: nasce no plano `fora` (só no Chat). Sem isto, a regra de sempre: o plano do criador — e criador que
       * está fora já põe o filho fora, com corda ("o time mora onde o Maestro mora").
       */
      fora?: boolean
      /** 1.9.14: motor do cartão novo (Claude e Codex). Ausente = terminal (filho de Maestro em chat nasce em terminal, decisão 09/12). */
      motor?: MotorDoCartao
    }
  /** As funções (papéis) guardadas nas preferências desta janela. */
  | { tipo: 'funcoes'; espacoId: string }
  /**
   * Fichas de time lidas de uma pasta, para virarem funções. O principal lê os arquivos; a janela é dona
   * das preferências e faz a junção (ver `shared/catalogo.ts`).
   */
  | { tipo: 'catalogo'; espacoId: string; id: string; fichas: FichaDeCatalogo[] }
  /**
   * Quem fala é o **usuário**, por uma chave (um cliente MCP), não um cartão: não há `eu` no quadro, e
   * por isso nada nasce com dono nem com corda — é a mesma coisa que o usuário fazer pela tela.
   */
  | {
      tipo: 'usuario'
      espacoId: string
      acao: 'quadro' | 'partitura' | 'abrir' | 'modelo' | 'apagar-andar'
      nome?: string
      alvo?: string
      agente?: Agente
      preset?: string
      pasta?: string
      funcao?: string
      modelo?: string
      esforco?: Esforco
      /** 1.9.14: só no `abrir` (MCP `abrir_cartao fora: true`): nasce no plano `fora`, sem dono. Com `andarNovo`/`andarId`: recusa. */
      fora?: boolean
      /**
       * (1.9.11, Auto) Só no `abrir`. `permissao`: o que `aplicarPermissao` põe no comando (ausente = não mexe).
       * `andarNovo`: cria um andar (worktree + ramo) com esse nome e abre o cartão nele **sem levar o usuário até lá**;
       * `andarId`: abre num andar que já existe. Os dois juntos: recusa. Se o cartão falhar, o andar novo é desfeito.
       * `decisor`: acha (no mesmo plano do cartão) ou abre um agente com a função, liga por corda e devolve em `decisor`.
       */
      permissao?: PermissaoDoAuto
      andarNovo?: { nome: string }
      andarId?: string
      decisor?: { funcao: string }
    }
  | { tipo: 'fechar'; espacoId: string; id: string }
  /** Árvores de código do cartão do próprio agente: listar, criar, usar, mostrar arquivos e desfazer. */
  | {
      tipo: 'arvore'
      espacoId: string
      id: string
      acao: 'lista' | 'nova' | 'usar' | 'mostrar' | 'dar' | 'desfazer'
      nome?: string
      arquivos?: string[]
    }
  /**
   * O agente mexendo no quadro: ler, mover, arrumar, renomear, ligar, anotar e juntar. O que cada ação faz
   * (e o que ela se recusa a fazer) está em `shared/quadro/agente.ts`; aqui vai só o recado.
   */
  | { tipo: 'quadro'; espacoId: string; id: string; pedido: Omit<PedidoNoQuadro, 'eu' | 'onde'> }
  /**
   * Partituras (times salvos): listar, subir uma no andar à mostra (nasce ligada a quem pediu) e guardar o
   * que está no quadro como partitura. O que é uma partitura está em `shared/quadro/partituras.ts`.
   */
  | { tipo: 'partitura'; espacoId: string; id: string; acao: 'lista' | 'usar' | 'salvar'; nome?: string; alvos?: string[] }
  /**
   * Trocar o agente de um cartão que ele abriu (nunca o seu nem o do usuário): o cartão fica, o agente muda.
   */
  | { tipo: 'trocar'; espacoId: string; id: string; alvo: string; agente: Agente }
  /** Troca o modelo/esforço de um cartão que o agente abriu: o cartão reabre com a mesma conversa (só com ele livre; o principal confere). */
  | { tipo: 'modelo'; espacoId: string; id: string; alvo: string; modelo?: string; esforco?: string }
  /** Bandas (grupos de agentes): listar as do andar à mostra ou criar uma em volta de cartões. */
  | { tipo: 'banda'; espacoId: string; id: string; acao: 'lista' | 'criar'; nome?: string; alvos?: string[] }
  | {
      tipo: 'passar'
      espacoId: string
      ids: string[]
      sucessor: string
      /** Quem passa a ser dono; a corda com os cartões vai com ele. */
      novoCriador: string
      /** Quem era dono até agora (a corda dele com os cartões sai). */
      antigo: string
      donoDoSucessor?: string | null
      /**
       * `ork passar` (1.9.6): passa o papel inteiro. Toda corda do `antigo` (não só as dos filhos) passa ao
       * `sucessor`, sem auto-corda nem duplicata; a corda entre os dois fica. Ausente no `ork fechar` e no desfazer.
       */
      papel?: boolean
    }

/** `modelo`/`esforco`/`agente`: o que o cartão aberto recebeu (só quando há modelo ou esforço), para o aviso de modelo fora da lista. */
export type RespostaAoAgente =
  | {
      ok: true
      id?: string
      nome?: string
      texto?: string
      modelo?: string
      esforco?: Esforco
      agente?: Agente
      aviso?: string
      /** (1.9.11) O andar onde o cartão nasceu (`andarNovo`/`andarId`), a pasta dele e o ramo do andar novo. */
      andarId?: string
      pasta?: string
      ramo?: string
      /** Visores de código que `ork passar` transferiu ao sucessor. */
      arvores?: number
      /** (1.9.11) O decisor ligado ao cartão; `aberto`: a janela o abriu agora (o Auto o fecha depois). */
      decisor?: { id: string; nome: string; aberto: boolean }
    }
  | { ok: false; erro: string }

interface ApiAgentes {
  /** A janela atende os pedidos dos agentes para o espaço que ela mostra. */
  aoPedir(atender: (pedido: PedidoDoAgente) => Promise<RespostaAoAgente> | RespostaAoAgente): void
  /**
   * (1.9.9, revisão V1 item 2) Só depois do espaço carregado: o main só manda pedido a janela "pronta", e o prazo de
   * quem pediu conta daqui. Antes disso o pedido não chega (o main espera a janela e, no prazo, recusa limpo).
   */
  pronta(): void
}

/** O que o processo principal conta à janela depois de uma rotina vencer. */
export interface AvisoRotina {
  id: string
  espacoId: string
  resultado: ResultadoDaRotina
  /** Quando aconteceu (ISO). */
  em: string
  /** Quando ela vence de novo (ISO). */
  proxima: string
}

export interface ApiRotinas {
  /** A janela dona do espaço manda as rotinas; é com elas que o processo principal conta o tempo. */
  definir(espacoId: string, rotinas: Rotina[]): void
  aoAcontecer(ouvinte: (aviso: AvisoRotina) => void): void
}

/** Um agente vivo, como o processo principal o vê (qualquer espaço, em qualquer janela). */
export interface AgenteDoPanorama {
  id: string
  espacoId: string
  nome: string
  funcao?: string
  agente: Agente
  modelo?: string
  esforco?: Esforco
  /** O que o motor roda quando o cartão não diz (config dele); vazio = não deu para ler. */
  padraoDoMotor?: PadraoDoMotor
  situacao: ResumoContextoTerminal['situacao']
  /** Recados esperando na caixa de entrada dele. */
  fila: number
  /** As tarefas abertas do kanban em que ele está (a que pegou por último primeiro); vazia = nenhuma. */
  tarefas: TarefaDoAgente[]
  /** 1.9.14 (D1): quem o abriu pelo `ork abrir` (o painel monta a árvore do time). */
  criadoPor?: string
  /** 1.9.14: está no plano `fora` (só no Chat). */
  fora?: boolean
  /** 1.9.14 (item 5): conversa só no Chat guardada, sem processo; `situacao` continua 'livre' (recado a acorda). Ausente = acordada ou com processo. */
  dormente?: true
  /** 1.9.14: terminal ou chat (o clique no painel abre a conversa ou o xterm). */
  motor?: MotorDoCartao
  /** 1.9.14 (D1): a última coisa que ele fez, de `main/ultimaAcao.ts`; null = nada desde que o app abriu. */
  ultimaAcao?: UltimaAcao | null
  /** 1.9.14 (D1): desde quando (ISO) está na `situacao` de agora; null = não se sabe (app acabou de abrir). */
  desde?: string | null
}

/** 1.9.14 (D1): uma ação curta de um agente, em palavras ("Criou #365", "Editou modelo.ts", "Mandou recado ao Designer"). */
export interface UltimaAcao {
  /** Até ~80 letras, já em português; o painel mostra numa linha. */
  texto: string
  /** ISO. */
  em: string
}

/** 1.9.14 (D1): um agente no painel do time. Os opcionais do panorama aqui são sempre preenchidos. */
export interface MembroDoTime extends AgenteDoPanorama {
  motor: MotorDoCartao
  ultimaAcao: UltimaAcao | null
  desde: string | null
  /** 0 = a raiz (o Maestro da conversa), 1 = filho dele, 2 = neto… */
  nivel: number
}

/** 1.9.14 (D1): o time de uma conversa = a raiz + `descendentesDe(raiz)` vivos. Ordem: a do principal (o painel reordena). */
export interface TimeDaConversa {
  raiz: string
  membros: MembroDoTime[]
}

/** 1.9.14 (D1): o que "Parar todos" fez (chat: `interromper`; terminal: Esc, o mesmo do `ork teclas`). */
export interface ResultadoDoParar {
  parados: string[]
  /** Já livres/encerrados: nada a parar. */
  livres: string[]
}

/**
 * 1.9.14 (D1): o painel do time. Só a janela dona do espaço da raiz (como o chat). Não mexe no quadro: fechar, apagar,
 * renomear e reabrir conversas são da janela (estado do espaço + `sincronizar`), não daqui.
 */
export interface ApiTime {
  /** null = a raiz não tem sessão (fechada, ou de outro espaço). Time vazio = `membros` só com a raiz. */
  ler(raiz: string): Promise<TimeDaConversa | null>
  /** Para a raiz (se `comRaiz`, padrão true) e todos os descendentes. Nada é desfeito; ninguém é fechado. */
  parar(raiz: string, comRaiz?: boolean): Promise<ResultadoDoParar>
  /**
   * "Escrever direto a um agente do time": digita em `id` (chat: como `chat.enviar`; terminal: pela caixa, como um
   * recado do usuário) e põe na conversa da `raiz` a linha "Você → <nome>" (evento `usuario` com `para`). Recusa se
   * `id` não descende da `raiz`. `false` = não entrou (o painel diz).
   */
  escrever(raiz: string, id: string, texto: string): Promise<boolean>
  /** Algo mudou no time de algum cartão deste espaço (estado, tarefa, última ação, entrou/saiu): a janela relê. ≤ 1 aviso por 2 s por espaço. */
  aoMudar(ouvinte: (espacoId: string) => void): () => void
  /**
   * 1.9.15 (D2): a linha do tempo do time da `raiz` (registro + comentários das tarefas do time), em ordem de hora.
   * Time = a raiz + quem ela e os dela abriram (pelo registro `abrir`, inclusive os já fechados) + os descendentes vivos.
   * `desde` (ISO, exclusivo): só o que veio depois (a janela pede incremental com o `ate` da leitura anterior).
   * null = a raiz não é conhecida (nem viva nem no registro).
   */
  linha(raiz: string, desde?: string): Promise<LinhaDoTempoDoTime | null>
  /** 1.9.15 (D2): entrou algo no registro ou num comentário do kanban deste espaço: a janela relê com `desde`. ≤ 1 aviso por segundo por espaço. */
  aoLinha(ouvinte: (espacoId: string) => void): () => void
}

/**
 * 1.9.15 (E): "Pedir minha aprovação antes". Só a janela dona do espaço; `decidir` é só da janela (o `ork` e o MCP nunca
 * decidem, como a fila de permissões da 1.9.13). Ligar/desligar a chave NÃO é daqui: é `NoTerminal.aprovacao` no estado
 * do espaço + `sincronizar` (a janela é dona do espaço).
 */
export interface ApiAprovacao {
  /**
   * Os pedidos presos que aparecem na conversa `raiz` (dela e do time dela), em ordem de chegada. A1: sem `raiz` = todos
   * do espaço da janela (o aviso da janela quando a raiz não é conversa em chat: Claude em terminal, Codex, shell — D1.7).
   */
  pendentes(raiz?: string): Promise<PedidoSegurado[]>
  /** Aprovar executa (ou libera o `ork` que espera); recusar devolve a nota a quem pediu. */
  decidir(decisao: DecisaoDeAprovacao): Promise<{ ok: true } | { ok: false; motivo: string }>
  /** Um pedido entrou ou saiu neste espaço: a janela relê `pendentes`. */
  aoMudar(ouvinte: (espacoId: string) => void): () => void
}

export const CANAIS_APROVACAO = {
  pendentes: 'aprovacao:pendentes',
  decidir: 'aprovacao:decidir',
  /** principal → janela */
  mudou: 'aprovacao:mudou'
} as const

export const CANAIS_TIME = {
  ler: 'time:ler',
  parar: 'time:parar',
  escrever: 'time:escrever',
  /** principal → janela */
  mudou: 'time:mudou',
  /** 1.9.15 (D2) */
  linha: 'time:linha',
  /** 1.9.15 (D2), principal → janela */
  linhaMudou: 'time:linha-mudou'
} as const

/** Uma rotina de qualquer espaço, com o estado que o relógio do processo principal conhece. */
export interface RotinaDoPanorama extends Rotina {
  espacoId: string
  /** Nome do cartão onde ela digita; null se o cartão saiu do quadro. */
  nomeDoCartao: string | null
}

export interface Panorama {
  agentes: AgenteDoPanorama[]
  rotinas: RotinaDoPanorama[]
}

export type AcaoNaRotina = 'pausar' | 'ligar' | 'testar'

/** O processo principal pausou ou religou uma rotina do espaço desta janela: a janela grava a mudança no espaço. */
export interface AvisoDePausa {
  espacoId: string
  id: string
  pausada: boolean
  proxima: string
}

/**
 * Visão de TODOS os espaços para as páginas gerais (Agentes, Rotinas). Só leitura, exceto as ações de rotina
 * (ligar, desligar, testar), que passam pela mesma validação do relógio. Agentes de outro espaço não se comandam.
 */
export interface ApiPanorama {
  /** `agentes: false` pula a leitura das sessões (a página Rotinas não usa): devolve `agentes` vazio. */
  ler(opcoes?: { agentes?: boolean }): Promise<Panorama>
  /** "ok" para pausar/ligar; o resultado do disparo para testar; "erro" se a rotina não existe. */
  agirNaRotina(espacoId: string, id: string, acao: AcaoNaRotina): Promise<ResultadoDaRotina | 'ok' | 'erro'>
  aoPausar(ouvinte: (aviso: AvisoDePausa) => void): void
}

export const CANAIS_PANORAMA = {
  ler: 'panorama:ler',
  rotina: 'panorama:rotina',
  pausou: 'panorama:pausou'
} as const

export interface ApiDados {
  listarEspacos(): Promise<ResumoEspaco[]>
  carregarEspaco(id: string): Promise<EspacoCarregado | null>
  salvarEspaco(carregado: EspacoCarregado): Promise<ResumoEspaco>
  criarEspaco(nome: string, pasta: string): Promise<ResumoEspaco>
  carregarPreferencias(): Promise<Preferencias>
  /**
   * Grava **só os campos mexidos**. O principal junta com o disco (ver shared/preferencias.ts): mandar o
   * objeto inteiro fazia uma janela com cópia velha apagar o que a outra acabou de pôr.
   */
  salvarPreferencias(parcial: PreferenciasParciais): Promise<void>
  carregarEstado(): Promise<EstadoJanela>
  salvarEstado(estado: EstadoJanela): Promise<void>
  escolherPasta(): Promise<string | null>
  escolherArquivo(): Promise<{ caminho: string; nome: string } | null>
  /** Vários arquivos de uma vez (anexar ao prompt de um agente). */
  escolherArquivos(): Promise<Array<{ caminho: string; nome: string }>>
  abrirArquivo(caminho: string): Promise<string>
  /** Conteúdo de `caminho`, que precisa estar dentro de `raiz` (a pasta de uma árvore do quadro). */
  listarPasta(raiz: string, caminho: string): Promise<EntradaPasta[]>
  /** Apaga o espaço do app (quadro e post-its). A pasta do projeto não é tocada. */
  apagarEspaco(id: string): Promise<void>
  /** Mostra no Explorer: pasta de espaço ou de andar, arquivo anexado, ou algo dentro de uma árvore do quadro. */
  mostrarNoExplorer(caminho: string): Promise<string>
  /**
   * Renomeia um espaço que não está aberto nesta janela (se estiver em outra, ela é que renomeia). Pelo mesmo caminho
   * (1.9.9) troca a pasta: `nome` vazio + `pasta` = só a pasta. A pasta precisa existir; espaço com andares recusa.
   */
  renomearEspaco(id: string, nome: string, pasta?: string): Promise<void>
  /** Antes de `Trocar a pasta…` (1.9.9), lido do disco: cartões de terminal que seguem a pasta do espaço e andares. */
  antesDeTrocarPasta(espacoId: string): Promise<{ abertos: number; andares: number }>
  /** Onde o app guarda tudo (Configurações › Geral, 1.9.6): a pasta de dados e a do registro (o log do que os agentes mandaram). */
  pastasDoApp(): Promise<{ dados: string; registro: string }>
  /** Abre no Explorer a pasta de dados ou a do registro (cria a do registro se ainda não existe). '' = abriu; senão, o erro. */
  abrirPastaDoApp(qual: 'dados' | 'registro'): Promise<string>
}

export interface ApiAndares {
  situacaoGit(espacoId: string): Promise<{ repositorio: boolean; ramo: string | null }>
  /** Cria o andar (com git: ramo + worktree). Ele volta vazio; quem chama põe no espaço e salva. */
  criar(espacoId: string, nome: string, usarGit: boolean): Promise<Andar>
  situacao(espacoId: string, andarId: string): Promise<SituacaoAndar | null | undefined>
  /** Junta o ramo do andar em `destino` (o ramo do principal que o usuário confirmou) e remove o worktree. */
  pousar(espacoId: string, andarId: string, apagarRamo: boolean, destino: string): Promise<ResultadoGit>
  /** `soSeJuntado`: o ramo sai com `git branch -d` (só se já está dentro do principal), nunca `-D` (o desfazer de um andar que não chegou a abrir cartão). */
  apagar(espacoId: string, andarId: string, apagarRamo: boolean, forcar: boolean, soSeJuntado?: boolean): Promise<ResultadoGit>
}

/** O que estava na área de transferência, já interpretado pelo processo principal. */
export type ConteudoArea =
  /** Cartões copiados neste app (a assinatura confere). */
  | { tipo: 'fragmento'; json: string; espacoOrigem: string }
  /** Imagem (print), já gravada como arquivo do espaço. */
  | { tipo: 'imagem'; arquivo: string; largura: number; altura: number }
  | { tipo: 'texto'; texto: string }
  | { tipo: 'nada' }

export interface ApiArea {
  /** Copia cartões (JSON assinado pelo app), com um texto simples para quem colar fora do app. */
  copiar(json: string, espacoOrigem: string, texto: string): Promise<void>
  /** Lê a área de transferência. Uma imagem é gravada em `imagens/` do espaço `espacoId`. */
  colar(espacoId: string): Promise<ConteudoArea>
  /** Traz para o espaço uma imagem guardada no momento de copiar; devolve o nome novo (null se não existe). */
  trazerImagem(arquivo: string, paraEspaco: string): Promise<string | null>
}

/** Como está a página de um portal (Chrome do app). */
export interface EstadoPortal {
  url: string
  titulo: string
  carregando: boolean
  voltar: boolean
  avancar: boolean
  /** A janela de verdade do Chrome está à mostra (fora do quadro). */
  naTela: boolean
}

/** O que o Chrome do app manda para o cartão de um portal. */
export type AvisoPortal =
  /** Um quadro da página (JPEG em base64). */
  | { tipo: 'quadro'; jpeg: string }
  | { tipo: 'estado'; estado: EstadoPortal }
  /** A página abriu outra janela (login, link em aba nova): vira outro cartão, ligado à aba `alvo`. */
  | { tipo: 'janelaNova'; alvo: string; url: string }
  /** A aba fechou (a página se fechou, ou o Chrome foi fechado). */
  | { tipo: 'fechou'; pelaPagina: boolean }
  /** alert, confirm ou prompt da página: o cartão pergunta e responde. */
  | { tipo: 'dialogo'; tipoDialogo: string; mensagem: string; padrao: string }

/** Mouse, roda e teclado do cartão, repassados para a página. Coordenadas em pixels da página. */
export type EntradaPortal =
  | {
      tipo: 'mouse'
      evento: 'mousePressed' | 'mouseReleased' | 'mouseMoved'
      x: number
      y: number
      botao: 'none' | 'left' | 'middle' | 'right'
      botoes: number
      cliques: number
      modificadores: number
    }
  | { tipo: 'roda'; x: number; y: number; dx: number; dy: number; modificadores: number }
  | {
      tipo: 'tecla'
      evento: 'keyDown' | 'rawKeyDown' | 'keyUp'
      key: string
      code: string
      texto?: string
      codigoTecla: number
      modificadores: number
      comandos?: string[]
    }

export type NavegacaoPortal = { tipo: 'ir'; url: string } | { tipo: 'voltar' } | { tipo: 'avancar' } | { tipo: 'recarregar' }

/**
 * Portal com o Chrome do app: um Chrome de verdade, com perfil próprio (os logins ficam), escondido fora da
 * tela; cada cartão é uma aba, transmitida para dentro do quadro. Os agentes usam o mesmo Chrome.
 */
export interface ApiPortal {
  /** Há Chrome (ou Edge) no PC? Sem ele, o portal usa o navegador embutido. */
  disponivel(): Promise<boolean>
  /** Liga o cartão a uma aba (nova, com `url`, ou a `alvo`, uma janela que a página abriu). */
  abrir(noId: string, url: string, alvo?: string): Promise<boolean>
  /** Tamanho da página em pixels CSS e a nitidez (pixels por pixel CSS). */
  tamanho(noId: string, largura: number, altura: number, escala: number): void
  /** Cartão fora da tela: a transmissão para (economiza CPU). */
  visivel(noId: string, sim: boolean): void
  entrada(noId: string, entrada: EntradaPortal): void
  navegar(noId: string, navegacao: NavegacaoPortal): void
  responderDialogo(noId: string, aceitar: boolean, texto?: string): void
  /** Traz a janela do Chrome para a tela (login com passkey, extensões) ou devolve para o quadro. */
  alternarJanela(noId: string): void
  fechar(noId: string): void
  aoAvisar(noId: string, ouvinte: (aviso: AvisoPortal) => void): () => void
}

/** Um arquivo que acabou de ser gravado dentro de uma pasta vigiada. */
export interface MudancaArquivo {
  pasta: string
  caminho: string
  /** Quando o app viu a gravação (Date.now()). */
  em: number
  /** O arquivo sumiu (apagado ou renomeado): quem mostra ele relê, mas não nasce cartão por causa disso. */
  sumiu?: boolean
}

export interface TextoArquivo {
  caminho: string
  conteudo: string
  /** Arquivo grande: só o começo veio. */
  truncado: boolean
  /** Por que não deu para mostrar (segredo, binário, fora do quadro, não existe). */
  erro?: string
}

export interface DiffArquivo {
  caminho: string
  /** Saída do `git diff`; null quando não há repositório, não há mudança, ou o arquivo é novo. */
  patch: string | null
  /** Arquivo que o git ainda não conhece: não há com o que comparar. */
  novo: boolean
  /** A pasta não é repositório git: não é erro, só não há diff — quem mostra cai para o arquivo inteiro. */
  semGit?: boolean
  erro?: string
}

/**
 * O que o cartão de código usa: vigiar a pasta de um agente e ler arquivo de dentro dela. Só caminho que
 * está no quadro (pasta de espaço, de andar, de cartão de terminal, de árvore, ou raiz do explorador).
 */
export interface ApiCodigo {
  /** Começa a vigiar a pasta e avisa a cada gravação. A função devolvida desliga o aviso e a vigia. */
  vigiar(pasta: string, ouvinte: (mudanca: MudancaArquivo) => void): () => void
  /** Vale vigiar esta pasta? Falso na pasta do usuário, na raiz de um disco e nas de sistema. */
  vigiavel(pasta: string): Promise<boolean>
  /** Os últimos arquivos gravados nessa pasta, do mais novo para o mais velho. */
  recentes(pasta: string): Promise<MudancaArquivo[]>
  ler(caminho: string): Promise<TextoArquivo>
  diff(caminho: string): Promise<DiffArquivo>
}

/** Os .md de uma raiz do Leitor, com caminho relativo à raiz e barras "/". `cortado`: a pasta é grande e a lista parou no teto. */
export interface ArvoreMd {
  arquivos: string[]
  cortado: boolean
  erro?: string
}

export interface TextoMd {
  /** Caminho real do arquivo lido (vazio se o link não valeu). */
  caminho: string
  conteudo: string
  tamanho: number
  /** Passou do teto (400 KB): o conteúdo não vem, só o aviso. */
  grande: boolean
  erro?: string
  /**
   * Só em `lerLink`: o link vai para fora do que o usuário abriu. É a pasta do alvo, para o botão
   * "Adicionar a pasta X…" (`adicionarPasta(fora)`); nada se abre sem ele confirmar no seletor.
   */
  fora?: string
}

/** O que uma concessão do Leitor deu: um arquivo (entrou nos Recentes) ou uma pasta (entrou em "Suas pastas"). */
export type ConcessaoDoLeitor = { tipo: 'arquivo' | 'pasta'; caminho: string } | { erro: string }

/** Um arquivo dos Recentes. `existe` falso: sumiu do disco (a lista mostra riscado, com o ×). */
export interface RecenteDoLeitor {
  caminho: string
  existe: boolean
}

/** O que o Leitor esquece: uma pasta de "Suas pastas", um Recente, ou todos os Recentes ("Limpar"). */
export type EsquecerNoLeitor = { pasta: string } | { recente: string } | { todosOsRecentes: true }

/**
 * Leitor de Markdown: só lê. Lê o que o usuário escolheu: as pastas dos espaços, "Suas pastas" e os Recentes. Toda
 * concessão nasce no principal (seletor do sistema, arrastar, "Abrir com"); daqui só se pede e se tira.
 * `raiz`: a pasta da lista onde o arquivo está; `null` para arquivo solto (vale se ele está nos Recentes ou dentro de
 * uma das pastas). O principal confere tudo pelo caminho real. Só a ABERTURA põe o arquivo no topo dos Recentes
 * (`ler` com `abrindo: true`, e todo `lerLink`, que é um clique); a releitura da vigia e o Voltar não mexem neles.
 * Quando os Recentes mudam, as janelas recebem o aviso `preferencias` (a loja relê `preferencias.leitor`).
 */
export interface ApiLeitor {
  arvore(raiz: string): Promise<ArvoreMd>
  /** `abrindo`: o usuário abriu agora (lista, Recentes, Abrir no Leitor, Abrir com): entra nos Recentes. Omitido = só lê. */
  ler(raiz: string | null, caminho: string, abrindo?: boolean): Promise<TextoMd>
  /** Link relativo de dentro do .md aberto (`data-md`, não confiável): o principal resolve, confere e lê. */
  lerLink(raiz: string | null, mdAtual: string, valor: string): Promise<TextoMd>
  /** Vigia o arquivo aberto (um por janela) e avisa quando ele muda. A função devolvida para a vigia. */
  vigiar(raiz: string | null, caminho: string, ouvinte: (caminho: string) => void): () => void
  /** Abre no navegador; o principal revalida http, https e mailto. */
  externo(endereco: string): Promise<boolean>
  /** "Abrir arquivo…" (Ctrl+O): o principal abre o seletor (.md e .markdown). `null`: o usuário cancelou. */
  abrirArquivo(): Promise<ConcessaoDoLeitor | null>
  /**
   * "Adicionar pasta…": o principal abre o seletor de pasta. `sugestao` é só onde o seletor começa (o "Adicionar a
   * pasta X…" do link de fora); quem escolhe é o usuário. `null`: cancelou.
   */
  adicionarPasta(sugestao?: string): Promise<ConcessaoDoLeitor | null>
  /**
   * Arrastar e soltar: o `File` do evento de soltar. O caminho sai dele no preload (`webUtils.getPathForFile`),
   * nunca de texto. Um .md vira Recente; uma pasta entra em "Suas pastas"; o resto volta com `erro`.
   */
  soltar(arquivo: File): Promise<ConcessaoDoLeitor>
  /** Tira uma pasta, um Recente ou todos os Recentes. Só tira: acrescentar é dos outros caminhos. */
  esquecer(alvo: EsquecerNoLeitor): Promise<void>
  /**
   * "Mostrar na pasta": abre o Explorador com o item selecionado. Só caminho concedido (uma pasta do Leitor, um
   * Recente ou algo dentro de uma pasta do Leitor). Devolve '' se abriu, ou a frase de erro para o usuário.
   */
  mostrarNaPasta(caminho: string): Promise<string>
  /** Os Recentes gravados, com quem ainda existe no disco. */
  recentes(): Promise<RecenteDoLeitor[]>
  /**
   * Pedido de fora para abrir um arquivo (o "Abrir com" do Windows, 1.9.9 T4). O caminho já é concessão (está nos
   * Recentes): basta `ler(null, caminho)`. O preload guarda o pedido que chega antes de alguém ouvir e o entrega ao
   * primeiro ouvinte. A função devolvida para de ouvir.
   */
  aoPedirAbrir(ouvinte: (caminho: string) => void): () => void
}

/** Avisos que o processo principal manda para cada janela. */
export type AvisoJanelas =
  /** Espaços foram criados ou apagados: ler a lista de novo. */
  | { tipo: 'lista' }
  /** Um espaço mudou (salvo ou renomeado em outra janela). */
  | { tipo: 'resumo'; resumo: ResumoEspaco }
  /** Espaços abertos nas outras janelas. */
  | { tipo: 'abertos'; ids: string[] }
  /** Outra janela pediu para renomear o espaço que esta mostra, ou para trocar a pasta dele (1.9.9; um dos dois vem). */
  | { tipo: 'renomear'; espacoId: string; nome?: string; pasta?: string }
  /**
   * 1.9.9 (C1): o salvamento NÃO gravou estes cartões com a pasta ampla que o usuário não confirmou. Só para a janela
   * dona: ela tira o cartão (ou volta a pasta que estava) com `aplicarRecusas` e mostra a linha.
   */
  | { tipo: 'cartoes-recusados'; espacoId: string; recusas: import('./cartoesRecusados').RecusaDeCartao[] }
  /** Tema ou outra preferência mudou em outra janela. */
  | { tipo: 'preferencias' }
  /** Os temas do usuário ou os plugins de CSS mudaram (em outra janela). */
  | { tipo: 'temas' }
  /** O kanban de um espaço mudou (agente, MCP ou outra janela): a página relê. */
  | { tipo: 'kanban'; espacoId: string }
  /** (1.9.11) A fila do Auto mudou (entrou, começou, terminou, limite): a coluna Auto relê com `kanbanAuto.ler`. */
  | { tipo: 'kanban-auto'; espacoId: string }
  /** (1.9.11) Um item do Auto precisa do usuário (pergunta, dúvida do agente ou erro): aviso na janela do espaço. */
  | { tipo: 'kanban-auto-atencao'; espacoId: string; numero: number; titulo: string; motivo: 'pergunta' | 'duvida' | 'erro' | 'segundo-plano' }
  /** O registro das páginas "+" mudou (chave geral, aceite, revogação, cordas, quedas): `paginas.listar()` de novo. */
  | { tipo: 'paginas' }
  /** Uma página "+" aberta nesta janela travou, estourou memória ou caiu, e foi fechada: a moldura mostra o aviso. */
  | { tipo: 'pagina-caiu'; id: string; motivo: import('./paginas').MotivoDeQueda }

export interface ApiJanelas {
  /** Fica com o espaço nesta janela. false: ele já está aberto em outra janela, que vem para a frente. */
  reservar(espacoId: string): Promise<boolean>
  /** Devolve o espaço (a janela trocou para outro, ou desistiu de abri-lo). */
  soltar(espacoId: string): Promise<void>
  /** Abre uma janela nova. Com espaço, mostra ele (se já estiver aberto em outra, traz aquela para a frente). */
  nova(espacoId: string | null): Promise<void>
  /** Com que espaço esta janela começa e quais estão abertos nas outras. */
  inicio(): Promise<{ espacoId: string | null; abertosEmOutras: string[] }>
  aoAvisar(ouvinte: (aviso: AvisoJanelas) => void): void
}

/** O cofre das chaves de usuário. O segredo volta **uma vez**, na criação, e nunca mais.
 * A impressão digital fica no disco; a tela nunca a recebe. */
export interface ApiChaves {
  listar(): Promise<Array<{ id: string; nome: string; comeco: string; criadaEm: string; usadaEm?: string; revogadaEm?: string }>>
  criar(nome: string): Promise<{ segredo: string; nome: string } | { erro: string }>
  revogar(id: string): Promise<void>
  /** Como subir o servidor MCP nesta máquina: entra na configuração que o usuário cola no cliente. */
  comandoDoMcp(): Promise<import('./chaves').ComandoDoMcp>
  /** Abre o diálogo de salvar do sistema e grava a lista das ferramentas do MCP em Markdown. null: cancelou. */
  salvarListaDeFerramentas(): Promise<{ caminho: string } | { erro: string } | null>
}

/** Os portais do navegador embutido: onde ficam os logins, e como limpá-los. Nada de valor de cookie passa por aqui. */
export interface ApiPortais {
  listar(): Promise<import('./portais').ResumoDePortal[]>
  /** Apaga cookies e armazenamento da partição. false: partição que o app não conhece. */
  limpar(particao: string): Promise<boolean>
}

/** Temas do usuário e plugins de CSS (ver shared/temasUsuario.ts e shared/cssPlugin.ts). O principal valida tudo. */
export interface ApiTemas {
  ler(): Promise<import('./temasUsuario').ArquivoDeTemas>
  aplicar(operacao: import('./temasUsuario').OperacaoDeTemas): Promise<import('./temasUsuario').ResultadoDeTemas>
  /** Abre o diálogo do sistema para escolher um .css e devolve o texto (ainda não validado). null: cancelou. */
  escolherCss(): Promise<{ nome: string; texto: string } | { erro: string } | null>
}

/**
 * Kanban do espaço (ver shared/kanban.ts). O principal é o dono do arquivo: lê, valida, aplica e grava. `aplicar`
 * só vale no espaço da própria janela; a operação é a mesma que o `ork kanban` e o MCP usam.
 */
export interface ApiKanban {
  /** O arquivo, os agentes do espaço com situação e fila, e `soLeitura` se o arquivo é de uma versão mais nova. */
  ler(espacoId: string): Promise<import('./kanban').LeituraDoKanban>
  /**
   * Organizar em pastas (1.9.7) também passa por aqui: a operação `organizar` que shared/kanbanOrganizar.ts monta, só
   * do usuário; o resultado traz `antes` para o Desfazer.
   */
  aplicar(espacoId: string, operacao: import('./kanban').OperacaoDoKanban): Promise<import('./kanban').ResultadoDoKanban>
  /**
   * O coordenador do espaço (1.9.8b, ⋯ do Kanban › Coordenador do espaço…): o nome de uma função, ou `null` = nenhum.
   * Grava no espaço e, se o kanban não tem a coluna de delegar e cabe uma, cria `→ <Função>` depois de Demandas (nunca
   * duas). Tirar o coordenador não apaga a coluna. Só no espaço da própria janela.
   */
  coordenador(espacoId: string, funcao: string | null): Promise<{ ok: true; texto: string } | { ok: false; erro: string }>
  /**
   * (1.9.12) Clique num caminho do texto da tarefa. O renderer só manda o texto; o principal resolve na pasta do espaço
   * (ou em ~/.orkester/auto/), faz o realpath e confere que está dentro, sem `..` que escape, UNC, `file:` nem link
   * simbólico para fora. .md existente → `leitor` (já concedido; o painel chama `pedirEIr({ de })`); qualquer outro
   * caminho (arquivo ou pasta) → `mostrar` (o principal já revelou na pasta com `shell.showItemInFolder`; nunca abre
   * nem executa). Recusa (inexistente, fora da pasta, espaço sem pasta) → a frase pronta para o painel.
   */
  abrirCaminho(espacoId: string, caminho: string): Promise<ResultadoDoCaminho>
}

/** Resposta do `ApiKanban.abrirCaminho`. */
export type ResultadoDoCaminho = { ok: true; acao: 'leitor'; de: string } | { ok: true; acao: 'mostrar' } | { ok: false; erro: string }

/**
 * Coluna Auto do Kanban (1.9.11, ver shared/kanbanAuto.ts). A fila é uma só no app (limite de 1 a 4 para a máquina
 * inteira). Tudo aqui é do usuário: só vale no espaço da própria janela. O agente só vê, por `ork kanban auto`.
 */
export interface ApiKanbanAuto {
  /** O limite, quantos rodam agora na máquina e os itens deste espaço (abertos e os terminados recentes). */
  ler(espacoId: string): Promise<EstadoDoAuto>
  /** Põe a tarefa na fila (`podeEntrar` confere). Função inexistente do decisor é recusada aqui, antes de qualquer andar. */
  rodar(espacoId: string, numero: number, opcoes: OpcoesDoAuto): Promise<ResultadoDoAuto>
  /**
   * (1.9.23) Põe de 2 a `MAXIMO_DO_LOTE` tarefas de uma vez, com as mesmas opções, na ordem dada. Erro comum (CLI, git,
   * permissão, decisor) recusa tudo; recusa de uma tarefa não segura as outras (`recusadas`). Não mexe no limite.
   */
  porVarias(espacoId: string, numeros: number[], opcoes: OpcoesDoAuto): Promise<ResultadoDoLote>
  /** (1.9.23) Tira do lote as que ainda não começaram; as que rodam continuam. */
  tirarLote(espacoId: string, loteId: string): Promise<ResultadoDoAuto>
  /** Tira da fila o item que ainda não começou (o ×). Rodando não sai por aqui: feche o agente. */
  tirar(espacoId: string, numero: number): Promise<ResultadoDoAuto>
  /** Muda o limite (de 1 a 4). */
  limite(valor: number): Promise<ResultadoDoAuto>
  /** Dispensa um item terminado (o erro que o selo mostra), para a tarefa poder entrar de novo sem ruído. */
  dispensar(espacoId: string, itemId: string): Promise<ResultadoDoAuto>
  /** A raiz do repositório do espaço (`raiz`, ou `null` se a pasta não tem git) e se ela já é confiável para o Claude (a pergunta de confiança não vai travar o andar novo). */
  confiancaDoRepositorio(espacoId: string): Promise<{ confiavel: boolean; raiz: string | null }>
  /** O "OK único" do usuário (decisão 1 do Luís): grava a confiança só dessa pasta, só para o Claude. */
  confiarNoRepositorio(espacoId: string): Promise<ResultadoDoAuto>
}

// ---------------------------------------------------------------- páginas "+" (1.9.5)
// Contrato S2↔S3. Permissões são fichas de texto: `quadro`, `recado`, `rede:<host>`, `local:<porta><caminho>`
// (`lerPermissao` em shared/paginas.ts as lê). O webview: `src="ork-pagina://<id>/index.html"`, `partition="pagina-<id>"`,
// sem `allowpopups`, `webpreferences` nem `preload` (o main põe tudo em will-attach-webview).

/** O que o main achou numa pasta (ou na cópia, em `rever`). Nada é copiado antes do `aceitar(token)`. */
export interface PropostaDePagina {
  /** vale 10 minutos; o renderer nunca manda caminho nem permissões, só o token */
  token: string
  tipo: 'nova' | 'atualizacao' | 'rever'
  manifesto: import('./paginas').ManifestoDePagina
  icone: import('./paginas').IconeDePagina | null
  /** pasta de onde vem (mostrada no diálogo) */
  origem: string
  arquivos: number
  bytes: number
  /** todas as fichas que o manifesto pede */
  pedidas: string[]
  /** as que o usuário ainda não decidiu: é o que o diálogo mostra (em `nova`, = pedidas) */
  novas: string[]
  /** `atualizacao`: a versão instalada; `rever` por mudança fora do app: true */
  versaoAntes?: string
  mudouFora?: boolean
  /** (1.9.7) O que o manifesto sugere (`api`/`mcp`): só pré-marca e preenche `atende` no aceite. Nunca concede. */
  sugestoes?: SugestaoDePagina[]
  /** (1.9.7) Em `atualizacao`/`rever`: os acessos que a página já tem (o diálogo parte deles). */
  acessosAntes?: AcessosDaPagina
  /**
   * (1.9.7) Presente quando a página não pode enxergar APIs nem MCPs (pede `rede` ou `local`): o motivo, para o
   * diálogo mostrar as duas seções desligadas. Acessos que havia antes saem no aceite.
   */
  semAcessos?: string
}

/**
 * (1.9.7) Uma API (credencial) que a página enxerga, por id. `escrita`: o Luís deixou a página escrever; só vale se a
 * API também permite (escrita efetiva = página E API; sem ela, só GET e HEAD). `atende`: nomes de encaixe do manifesto
 * que esta API atende (`pedir("eco")` acha a API por aqui).
 */
export interface AcessoApi {
  apiId: string
  escrita: boolean
  atende?: string[]
}

/** (1.9.7) Um servidor MCP de fora que a página enxerga, por id, e as ferramentas marcadas (só elas são chamáveis). */
export interface AcessoMcp {
  servidorId: string
  ferramentas: string[]
  atende?: string[]
}

/** (1.9.7) Mora em `paginas.json`, no registro da página (fora do manifesto e das fichas). Só o Luís concede. */
export interface AcessosDaPagina {
  api?: AcessoApi[]
  mcp?: AcessoMcp[]
}

/** (1.9.7) O que o manifesto sugere. `encaixe` é o nome que a página usa; `hosts` pode vir vazio. */
export type SugestaoDePagina =
  | { tipo: 'api'; encaixe: string; hosts: string[]; escrita: boolean }
  | { tipo: 'mcp'; encaixe: string; ferramentas: string[] }

/** (1.9.7) Um acesso com o nome vindo do main (moldura, cartão). `perigo`: escrita, ou ferramenta que pode mudar coisas. */
export interface UsoDaPagina {
  tipo: 'api' | 'mcp'
  id: string
  nome: string
  perigo: boolean
  /** a API/servidor foi apagado: o acesso fica para o Luís desmarcar; o pedido dá erro claro */
  sumiu?: boolean
}

/**
 * (1.9.7) Uma linha do registro de pedidos da página (os últimos 100, `api` e `mcp` juntos). Sem corpo e sem
 * cabeçalho. `caminho`: em `api`, o caminho sem a consulta; em `mcp`, o nome da ferramenta.
 */
export interface PedidoDaPagina {
  /** epoch ms */
  em: number
  tipo: 'api' | 'mcp'
  /** o nome da API/servidor (o do cadastro, não o que a página mandou) */
  nome: string
  /** `GET`, `POST`… em `api`; `MCP` em `mcp` */
  metodo: string
  caminho: string
  /** status HTTP; em `mcp`, 200 ok e 0 erro. `null`: não saiu (recusado antes, prazo, rede) */
  status: number | null
  ms: number
  /** motivo curto quando não saiu ou foi recusado (sem segredo) */
  erro?: string
}

export type RespostaDaProposta = { ok: true; proposta: PropostaDePagina } | { ok: false; erro: string; cancelado?: boolean }

export type ResultadoDePaginas = { ok: true } | { ok: false; erro: string }

export interface ResumoDePagina {
  id: string
  nome: string
  versao: string
  descricao: string
  icone: import('./paginas').IconeDePagina | null
  origem: string
  pedidas: string[]
  aceitas: string[]
  recusadas: string[]
  /** não carrega até o usuário rever: a cópia mudou fora do Orkester, ou o manifesto pede permissão nova */
  pendente?: { motivo: 'mudou-fora' | 'permissao-nova'; novas: string[] }
  desligada?: { motivo: 'usuario' | 'quedas'; em: number }
  cordas: Array<{ espacoId: string; espacoNome: string; cartaoId: string; cartaoNome: string }>
  ultimaQueda?: import('./paginas').QuedaDePagina
  /** (1.9.7) As APIs e os MCPs que a página enxerga, por id. */
  acessos?: AcessosDaPagina
  /** (1.9.7) Os mesmos acessos com nome (moldura e cartão); `sumiu` quando a API/servidor foi apagado. */
  usos?: UsoDaPagina[]
  /** (R5 S2) O que o manifesto da cópia aceita sugere (`api`/`mcp`), para o cartão dar `atende` ao marcar. Só sugere. */
  sugestoes?: SugestaoDePagina[]
}

export interface ApiPaginas {
  listar(): Promise<{ ligadas: boolean; paginas: ResumoDePagina[]; soLeitura?: string }>
  /** Diálogo nativo de pasta → varredura → proposta. Cancelou: `{ ok: false, cancelado: true }`. */
  escolherPasta(): Promise<RespostaDaProposta>
  /** Um exemplo embutido no app, pelo nome (`resumo-do-espaco`): mesma varredura e proposta do `escolherPasta`. */
  adicionarExemplo(nome: string): Promise<RespostaDaProposta>
  /**
   * Copia (nova/atualização) ou reconfirma a cópia (rever), e aceita todas as `novas`. (1.9.7) `acessos`: as APIs e os
   * MCPs que a página enxerga. Ausente em `atualizacao`/`rever` = mantém os de antes; em `nova` = nenhum.
   */
  aceitar(token: string, acessos?: AcessosDaPagina): Promise<ResultadoDePaginas & { id?: string }>
  /**
   * (1.9.7) Troca os acessos da página instalada (cartão em Conexões › Páginas). Corta os pedidos em curso e recarrega
   * a página aberta. Recusado se a página pede `rede`/`local`.
   */
  definirAcessos(id: string, acessos: AcessosDaPagina): Promise<ResultadoDePaginas>
  recusar(token: string): Promise<void>
  /** Proposta para reaceitar uma página pendente (mudou fora do app / pede permissão nova). */
  rever(id: string): Promise<RespostaDaProposta>
  revogar(id: string, permissao: string): Promise<ResultadoDePaginas>
  permitirDeNovo(id: string, permissao: string): Promise<ResultadoDePaginas>
  ligarCorda(id: string, espacoId: string, cartaoId: string): Promise<ResultadoDePaginas>
  desligarCorda(id: string, espacoId: string, cartaoId: string): Promise<ResultadoDePaginas>
  chaveGeral(ligar: boolean): Promise<ResultadoDePaginas>
  /** Liga de novo (depois de desligar à mão ou por quedas). */
  religar(id: string): Promise<ResultadoDePaginas>
  /** Desliga só esta página (Conexões). */
  desligar(id: string): Promise<ResultadoDePaginas>
  remover(id: string): Promise<ResultadoDePaginas>
  /** Relê a pasta de origem: proposta de atualização (aceite direto se `novas` vier vazio). */
  atualizar(id: string): Promise<RespostaDaProposta>
  /** (1.9.7) O registro: os últimos 100 pedidos `api`/`mcp` da página, do mais novo para o mais velho. */
  pedidos(id: string): Promise<PedidoDaPagina[]>
  /** As cores do tema atual desta janela (`--x: valor`), para o evento `tema` das páginas abertas nela. */
  tema(tokens: Record<string, string>): void
}

/** Canais da janela para o main (passam pela guarda do ipcSeguro: só `window`). */
export const CANAIS_PAGINAS = {
  listar: 'paginas:listar',
  escolherPasta: 'paginas:escolher-pasta',
  adicionarExemplo: 'paginas:adicionar-exemplo',
  aceitar: 'paginas:aceitar',
  recusar: 'paginas:recusar',
  rever: 'paginas:rever',
  revogar: 'paginas:revogar',
  permitirDeNovo: 'paginas:permitir-de-novo',
  ligarCorda: 'paginas:ligar-corda',
  desligarCorda: 'paginas:desligar-corda',
  chaveGeral: 'paginas:chave-geral',
  religar: 'paginas:religar',
  desligar: 'paginas:desligar',
  remover: 'paginas:remover',
  atualizar: 'paginas:atualizar',
  definirAcessos: 'paginas:definir-acessos',
  pedidos: 'paginas:pedidos',
  tema: 'paginas:tema'
} as const

/** O que a página "+" vê em `window.orkPagina` (preload/pagina.ts). Tudo é conferido no main a cada chamada. */
export interface ApiOrkPagina {
  eu(): Promise<{ id: string; nome: string; versao: string; permissoes: string[]; espaco: { id: string; nome: string } | null }>
  quadro: { resumo(): Promise<ResumoDoQuadroParaPagina> }
  agentes(): Promise<AgenteParaPagina[]>
  recado(agenteId: string, texto: string): Promise<{ posicao: number }>
  dados: {
    ler(chave: string): Promise<unknown>
    gravar(chave: string, valor: unknown): Promise<void>
    apagar(chave: string): Promise<void>
    chaves(): Promise<string[]>
  }
  local: { ler(caminho: string): Promise<{ status: number; tipo: string; texto: string }> }
  /**
   * (1.9.7) As APIs que a página enxerga e pedidos a elas pelo app; a chave é posta no main e nunca volta. `nome`: o da
   * API (comparado sem caixa, acento e espaço) ou um de `atende`.
   */
  api: {
    disponiveis(): Promise<ApiDisponivelParaPagina[]>
    pedir(nome: string, pedido: PedidoDeApiDaPagina): Promise<RespostaDeApiDaPagina>
  }
  /** (1.9.7) Os servidores MCP de fora que a página enxerga: só as ferramentas marcadas. `nome` como em `api`. */
  mcp: {
    disponiveis(): Promise<McpDisponivelParaPagina[]>
    ferramentas(nome: string): Promise<FerramentaMcpParaPagina[]>
    chamar(nome: string, ferramenta: string, argumentos?: Record<string, unknown>): Promise<ResultadoMcpParaPagina>
  }
  ao<E extends keyof EventosDaPagina>(evento: E, fn: (dados: EventosDaPagina[E]) => void): () => void
}

/** (1.9.7) Uma API que a página enxerga, como ela a vê: sem id, sem fim da chave, sem valor. `escrita` = página E API. */
export interface ApiDisponivelParaPagina {
  nome: string
  dominios: string[]
  escrita: boolean
  atende?: string[]
}

/**
 * (1.9.7) Um servidor MCP que a página enxerga, com as ferramentas marcadas. (1.9.8) `bloqueadas`: os nomes das
 * marcadas que o servidor mudou e ficam fora de `ferramentas` até o Luís rever em Conexões › MCPs (sempre presente).
 */
export interface McpDisponivelParaPagina {
  nome: string
  atende?: string[]
  ferramentas: FerramentaMcpParaPagina[]
  bloqueadas: string[]
}

export type MetodoDeApi = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/**
 * (1.9.7) O pedido da página. `caminho` começa com `/` (sem `//`, barra invertida, `@` nem `..`). `host`: opcional
 * (até 253), tem de estar nos domínios da API; sem ele vai o 1º domínio sem curinga (API só com curinga exige `host`). `corpo`: texto vai como está; outro valor vai como JSON. Até 100 KB (conferido no preload antes do IPC).
 */
export interface PedidoDeApiDaPagina {
  metodo: MetodoDeApi
  caminho: string
  consulta?: Record<string, string | number | boolean>
  corpo?: unknown
  host?: string
}

/** (1.9.7) A resposta, sem authorization nem set-cookie, com o valor da credencial trocado por •••. Até 2 MB. */
export interface RespostaDeApiDaPagina {
  status: number
  /** content-type */
  tipo: string
  corpo: string
}

export interface FerramentaMcpParaPagina {
  nome: string
  descricao: string
  /** o `inputSchema` do servidor */
  esquema: unknown
  /** `readOnlyHint` do servidor: só um rótulo ("palavra do servidor"), nunca libera nada */
  dizQueSoLe: boolean
}

/** (1.9.7) Só texto e conteúdo estruturado, até 2 MB. `erro`: a ferramenta respondeu com erro (`isError`). */
export interface ResultadoMcpParaPagina {
  texto: string
  estruturado?: unknown
  erro: boolean
}

export interface AgenteParaPagina {
  id: string
  nome: string
  motor: Agente
  funcao?: string
  situacao: string
  fila: number
}

export interface ResumoDoQuadroParaPagina {
  espaco: { id: string; nome: string } | null
  agentes: AgenteParaPagina[]
  cordas: Array<[string, string]>
}

export interface EventosDaPagina {
  recado: { de: { id: string; nome: string }; texto: string; em: number }
  quadro: ResumoDoQuadroParaPagina
  tema: { tokens: Record<string, string> }
}

/**
 * (1.9.7) Os `metodo` novos de `pagina:chamar` (o preload confere os tetos antes do IPC; o main confere tudo). Os
 * antigos (`eu`, `recado`, `dados-ler`…) seguem como texto em preload/pagina.ts e main/paginas.ts.
 */
export const METODOS_API_MCP_DA_PAGINA = {
  apiDisponiveis: 'api-disponiveis',
  mcpDisponiveis: 'mcp-disponiveis',
  apiPedir: 'api-pedir',
  mcpFerramentas: 'mcp-ferramentas',
  mcpChamar: 'mcp-chamar'
} as const

/** Canais da página (preload/pagina.ts) — só existem no `guest.ipc` de cada página, nunca no ipcMain. */
export const CANAIS_ORK_PAGINA = {
  chamar: 'pagina:chamar',
  ouvir: 'pagina:ouvir',
  evento: 'pagina:evento'
} as const

/** 1.9.16: a lista de modelos que o menu e a Nova conversa mostram (o cache do Codex, o override do usuário, ou o padrão). */
export const CANAIS_MODELOS = { ler: 'modelos:ler' } as const
export interface ApiModelos {
  ler(): Promise<ListaDeModelos>
}

export interface ApiOrkester {
  modelos: ApiModelos
  terminal: ApiTerminal
  /** 1.9.16 (frente C): foto de cada função. */
  funcoes: ApiFuncoes
  /** 1.9.16 (frente B): uso da conta (5 h e semana) de Claude e Codex. */
  uso: ApiUso
  /** 2.0: trocar a conta do Claude sem perder a conversa (só a janela do app). */
  conta: ApiConta
  /** 1.9.13: o chat (modo sem tela) dos cartões de Claude. */
  chat: ApiChat
  dados: ApiDados
  codigo: ApiCodigo
  leitor: ApiLeitor
  andares: ApiAndares
  area: ApiArea
  janelas: ApiJanelas
  rotinas: ApiRotinas
  panorama: ApiPanorama
  /** 1.9.14 (D1): o painel do time na página Chat. */
  time: ApiTime
  /** 1.9.15 (E): "Pedir minha aprovação antes". */
  aprovacao: ApiAprovacao
  portal: ApiPortal
  agentes: ApiAgentes
  chaves: ApiChaves
  portais: ApiPortais
  temas: ApiTemas
  kanban: ApiKanban
  kanbanAuto: ApiKanbanAuto
  fluxos: ApiFluxos
  credenciais: ApiCredenciais
  paginas: ApiPaginas
  mcpFora: ApiMcpFora
  /**
   * Chamado quando a janela vai fechar; `salvar` diz se gravou. `false` = a gravação falhou; o rascunho do editor de
   * Fluxos responde com o motivo (e o nome do fluxo). Nos dois casos o app pergunta antes de fechar.
   */
  aoPedirFechar(salvar: () => Promise<RespostaAoFechar>): void
  autoteste: boolean
}

/** A resposta da janela ao `app:vai-fechar` (main/fecharJanela.ts lê e escolhe o texto da pergunta). */
export type RespostaAoFechar = boolean | { gravou: false; motivo: 'rascunho-de-fluxo'; nome?: string }

export const CANAIS_APP = {
  vaiFechar: 'app:vai-fechar',
  podeFechar: 'app:pode-fechar'
} as const

/** Os portais do navegador embutido (ver shared/portais.ts). */
export const CANAIS_PORTAIS = {
  listar: 'portais:listar',
  limpar: 'portais:limpar'
} as const

/** Temas do usuário e plugins de CSS. */
export const CANAIS_TEMAS = {
  ler: 'temas:ler',
  aplicar: 'temas:aplicar',
  escolherCss: 'temas:escolher-css'
} as const

/** Kanban do espaço. */
export const CANAIS_KANBAN = {
  ler: 'kanban:ler',
  aplicar: 'kanban:aplicar',
  coordenador: 'espacos:coordenador',
  abrirCaminho: 'kanban:abrir-caminho'
} as const

/** Coluna Auto do Kanban (1.9.11). */
export const CANAIS_KANBAN_AUTO = {
  ler: 'kanban-auto:ler',
  rodar: 'kanban-auto:rodar',
  tirar: 'kanban-auto:tirar',
  porVarias: 'kanban-auto:por-varias',
  tirarLote: 'kanban-auto:tirar-lote',
  limite: 'kanban-auto:limite',
  dispensar: 'kanban-auto:dispensar',
  confiancaDoRepositorio: 'kanban-auto:confianca-do-repositorio',
  confiarNoRepositorio: 'kanban-auto:confiar-no-repositorio'
} as const

/**
 * Fluxos do espaço (ver shared/fluxos/). O principal é o dono dos arquivos e revalida tudo. Gravar, apagar, ligar, mover,
 * pastas e rodar: só a janela dona do espaço ou um espaço sem janela. Fluxo com Código, HTTP, Ferramenta MCP ou comando só liga (ou
 * roda) com `mostrado` igual a `assinaturaDoMostrado` do que está no disco.
 */
export const CANAIS_FLUXOS = {
  listar: 'fluxos:listar',
  ler: 'fluxos:ler',
  gravar: 'fluxos:gravar',
  apagar: 'fluxos:apagar',
  ligar: 'fluxos:ligar',
  mover: 'fluxos:mover',
  criarPasta: 'fluxos:criar-pasta',
  renomearPasta: 'fluxos:renomear-pasta',
  apagarPasta: 'fluxos:apagar-pasta',
  rodar: 'fluxos:rodar',
  execucoes: 'fluxos:execucoes',
  execucao: 'fluxos:execucao',
  quemUsaColuna: 'fluxos:quem-usa-coluna',
  /** principal → janelas: (espacoId, aviso?). A página relê; `aviso` é a frase pronta para o canto da janela. */
  mudou: 'fluxos:mudou',
  /** principal → janelas: (espacoId, fluxoId, execId). Uma execução terminou. */
  execucaoMudou: 'fluxos:execucao-mudou'
} as const

/** Uma linha da lista: o fluxo sem os nós (o `ler` traz o fluxo inteiro, para o editor). */
export interface ResumoDeFluxo {
  id: string
  nome: string
  ligado: boolean
  /** id da pasta; ausente = raiz. */
  pasta?: string
  criadoEm: string
  criadoPor?: import('./fluxos/tipos').CriadaPor
  editadoPor?: import('./fluxos/tipos').EditadaPor
  nos: number
  /** Os tipos dos nós de gatilho, na ordem do fluxo (só `gatilho.*`). */
  gatilhos: import('./fluxos/tipos').TipoDeNo[]
  /** Tem Código, HTTP, Ferramenta MCP ou comando: só o usuário liga, depois de confirmar. */
  sensivel: boolean
  limite: { porHora: number }
  desligadoPor?: { motivo: import('./fluxos/tipos').MotivoDoDesligado; em: string }
  /** A última execução (a última linha do `.jsonl`), se houver. */
  ultima?: import('./fluxos/tipos').ResumoDaExecucao
}

/** Arquivo do espaço que não passou na leitura: não roda e não some sozinho. */
export interface FluxoInvalido {
  arquivo: string
  nome?: string
  motivo: string
}

export interface ListaDeFluxos {
  pastas: import('./fluxos/tipos').PastaDeFluxos[]
  /** Na ordem da lista (`ordem` do `indice.json`). */
  fluxos: ResumoDeFluxo[]
  invalidos: FluxoInvalido[]
}

export type ResultadoDeFluxo = { ok: true } | { ok: false; erro: string }
/** (1.9.7, D1) Um fluxo que usa algo (uma coluna do kanban): o nome aparece uma vez, e o id serve ao "Ver". */
export interface FluxoQueUsa {
  id: string
  nome: string
}
/** `desligado`: o gravar desligou o fluxo que estava ligado, e por quê ("desligado: um nó sensível mudou; …", D8). */
export type FluxoGravadoOk = { ok: true; id: string; desligado?: string } | { ok: false; erro: string }
export type FluxoRodado = { ok: true; execucao: string } | { ok: false; erro: string }
/** `tipo: 'erro'` = o aviso é uma falha de fluxo ou um fluxo desligado pelo motor (fica na tela até ser fechado). */
export type TipoDeAvisoDeFluxo = 'erro'
export type AoMudarFluxos = (espacoId: string, aviso?: string, tipo?: TipoDeAvisoDeFluxo) => void

export interface ApiFluxos {
  listar(espaco: string): Promise<ListaDeFluxos>
  /** O fluxo inteiro, como está no disco; `null` se não existe. */
  ler(espaco: string, id: string): Promise<import('./fluxos/tipos').FluxoGravado | null>
  /**
   * Grava nome, nós e ligações. `id: null` = fluxo novo (nasce desligado, na raiz). Fluxo ligado cujo nó sensível mudou
   * desde a aprovação volta a desligado; o teto sobe sozinho se um Relógio pedir.
   */
  gravar(espaco: string, id: string | null, fluxo: import('./fluxos/tipos').FluxoExportado): Promise<FluxoGravadoOk>
  apagar(espaco: string, id: string): Promise<ResultadoDeFluxo>
  /** `mostrado`: `assinaturaDoMostrado` do que a confirmação mostrou (fluxo sensível); o main confere contra o disco. */
  ligar(espaco: string, id: string, ligado: boolean, mostrado?: string): Promise<ResultadoDeFluxo>
  /** `pasta: null` = raiz. */
  mover(espaco: string, id: string, pasta: string | null): Promise<ResultadoDeFluxo>
  /** `pai: null` = raiz. Nome até 60 letras, único no mesmo pai (sem diferenciar maiúsculas). */
  criarPasta(espaco: string, nome: string, pai: string | null): Promise<ResultadoDeFluxo>
  renomearPasta(espaco: string, id: string, nome: string): Promise<ResultadoDeFluxo>
  /** Apaga a pasta e as de dentro; os fluxos delas sobem para a raiz. */
  apagarPasta(espaco: string, id: string): Promise<ResultadoDeFluxo>
  /** Roda o que está salvo pelo gatilho Manual (fora do teto e da trava de laço). Sensível: `mostrado` aprova. */
  rodar(espaco: string, id: string, mostrado?: string): Promise<FluxoRodado>
  /** Da mais nova para a mais antiga, no máximo 50. */
  execucoes(espaco: string, id: string, limite?: number): Promise<import('./fluxos/tipos').ResumoDaExecucao[]>
  execucao(espaco: string, id: string, execId: string): Promise<import('./fluxos/tipos').Execucao | null>
  /** (1.9.7, D1) Os fluxos do espaço que citam a coluna do kanban (gatilho ou nó), para confirmar antes de apagá-la. */
  quemUsaColuna(espaco: string, colunaId: string): Promise<FluxoQueUsa[]>
  /** Devolve como soltar o ouvinte. */
  aoMudar(ouvinte: AoMudarFluxos): () => void
  aoMudarExecucao(ouvinte: (espacoId: string, fluxoId: string, execId: string) => void): () => void
}

/**
 * Credenciais dos fluxos (1.9.7, ver shared/fluxos/credenciais.ts): GLOBAIS, cifradas pelo cofre do sistema. A tela
 * manda o valor só ao criar e ao trocar; nada aqui devolve o valor (depois de salvo, só os 4 últimos, em `fim`).
 */
export const CANAIS_CREDENCIAIS = {
  listar: 'credenciais:listar',
  criar: 'credenciais:criar',
  trocarValor: 'credenciais:trocar-valor',
  editar: 'credenciais:editar',
  apagar: 'credenciais:apagar',
  quemUsa: 'credenciais:quem-usa'
} as const

export interface ApiCredenciais {
  /** Só metadados, e se o cofre do sistema está disponível (sem ele, criar e trocar valor são recusados). */
  listar(): Promise<import('./fluxos/credenciais').ListaDeCredenciais>
  criar(pedido: import('./fluxos/credenciais').PedidoDeCredencial): Promise<import('./fluxos/credenciais').ResultadoDaCredencial>
  trocarValor(id: string, valor: string): Promise<import('./fluxos/credenciais').ResultadoDaCredencial>
  /** Nome, tipo, cabeçalho e domínios; o valor não muda aqui. */
  editar(id: string, mudancas: import('./fluxos/credenciais').MudancasDaCredencial): Promise<import('./fluxos/credenciais').ResultadoDaCredencial>
  /** Os fluxos que a citam não mudam; `usadaEm` diz quais, e o próximo pedido deles dá "credencial X não existe". */
  apagar(id: string): Promise<import('./fluxos/credenciais').ResultadoDoApagar>
  /** (1.9.7) Quem cita a credencial agora (fluxos, páginas, servidores); não muda nada. A confirmação de apagar e o editar listam antes. */
  quemUsa(id: string): Promise<import('./fluxos/credenciais').ResultadoDoApagar>
}

// ---------------------------------------------------------------- MCP de fora (1.9.7, C)
// Servidores MCP de terceiros que fluxos e páginas usam. O cadastro é só da janela do app (sem `ork`, sem MCP do
// Orkester, sem página): os canais passam pela guarda do ipcSeguro. Segredos ficam no cofre, como credenciais (por id).

/** Canais da janela para o main. `testar` sobe o servidor e lista as ferramentas (não chama nenhuma). */
export const CANAIS_MCP_FORA = {
  listar: 'mcp-fora:listar',
  criar: 'mcp-fora:criar',
  editar: 'mcp-fora:editar',
  remover: 'mcp-fora:remover',
  pausar: 'mcp-fora:pausar',
  testar: 'mcp-fora:testar',
  ferramentas: 'mcp-fora:ferramentas',
  reverFerramentas: 'mcp-fora:rever-ferramentas',
  lerImportacao: 'mcp-fora:ler-importacao',
  importar: 'mcp-fora:importar'
} as const

/**
 * (1.9.8 M1) Do main para a janela: a lista de servidores mudou (cadastro, pausa, situação, ferramentas). Fica FORA de
 * `CANAIS_MCP_FORA`, que são os canais com handler. Um aviso por rajada; sem argumento (a janela relê `listar`).
 */
export const CANAL_MCP_FORA_MUDOU = 'mcp-fora:mudou'

export type TransporteMcp = 'stdio' | 'http'

/**
 * O que a janela manda para criar ou editar. Segredo nunca vai em texto aqui: `envCredencial` e `cabecalhos` citam
 * credenciais por id (env: credencial do tipo Segredo; cabeçalho: credencial com domínio que cubra o host).
 */
export type PedidoDeServidorMcp =
  | {
      transporte: 'stdio'
      nome: string
      comando: string
      args: string[]
      /** pasta de trabalho; ausente = a pasta do usuário */
      pasta?: string
      /** variável → valor em texto (não secreto) */
      envTexto?: Record<string, string>
      /** variável → id da credencial */
      envCredencial?: Record<string, string>
    }
  | {
      transporte: 'http'
      nome: string
      /** https, host por nome (não IP nem nome local) */
      url: string
      /** cabeçalho → id da credencial */
      cabecalhos?: Record<string, string>
    }

export type SituacaoDoServidorMcp = 'parado' | 'subindo' | 'vivo' | 'pausado' | 'precisa-login' | 'erro'

/** Uma linha da lista (sem segredo: só ids de credencial). */
export type ResumoDeServidorMcp = PedidoDeServidorMcp & {
  id: string
  criadoEm: string
  situacao: SituacaoDoServidorMcp
  /** pausado pelo usuário ou por quedas (3 em 10 min) */
  pausado?: { motivo: 'usuario' | 'quedas'; em: number }
  /** ferramentas cuja impressão mudou desde a última revisão (bloqueadas até `reverFerramentas`) */
  mudadas: string[]
  /** última falha, curta e sem segredo */
  erro?: string
}

export interface FerramentaMcp {
  nome: string
  descricao: string
  /** `inputSchema` */
  esquema: unknown
  /** `annotations` como vieram (só rótulo; `readOnlyHint` nunca libera nada) */
  anotacoes?: Record<string, unknown>
  /** hash de nome, descrição, esquema e anotações */
  impressao: string
  /** a impressão mudou desde a revisão: bloqueada nos fluxos e nas páginas */
  bloqueada: boolean
}

/** Uma ferramenta revista: o nome e a impressão que a tela mostrou. */
export interface FerramentaRevistaMcp {
  nome: string
  impressao: string
}

export type ResultadoDeServidorMcp = { ok: true; id?: string } | { ok: false; erro: string }
export type ResultadoDoTesteMcp = { ok: true; ferramentas: FerramentaMcp[] } | { ok: false; erro: string }

/** De onde importar: o `~/.claude.json` (usuário e projetos) ou um `.mcp.json` escolhido no diálogo do sistema. */
export type OrigemDaImportacaoMcp = { de: 'claude' } | { de: 'arquivo' }

/** Um servidor achado na importação. `secretos` diz o que vira credencial cifrada (nomes, nunca valores). */
export interface ServidorParaImportar {
  /** chave estável dentro da leitura, para o `importar` */
  chave: string
  nome: string
  /** onde estava (`usuário`, o caminho do projeto, ou o arquivo) */
  onde: string
  transporte: TransporteMcp
  /** o comando inteiro (stdio) ou a URL (http), para mostrar */
  resumo: string
  secretos: string[]
  /** http sem cabeçalho: "precisa de login (ainda não suportado)" */
  precisaLogin?: boolean
  /** já existe um cadastrado com este nome */
  jaExiste?: boolean
}

/**
 * `token` vale para um `importar`; nada da leitura é gravado antes disso. `avisos` (1.9.10): o que não será oferecido e o que
 * ficará de fora, para a janela mostrar ANTES do clique; nunca traz valores. Cancelou o diálogo: `cancelado`.
 */
export type LeituraDaImportacaoMcp =
  | { ok: true; token: string; servidores: ServidorParaImportar[]; avisos: string[] }
  | { ok: false; erro: string; cancelado?: boolean }

export type ResultadoDaImportacaoMcp = { ok: true; criados: string[]; avisos: string[] } | { ok: false; erro: string }

export interface ApiMcpFora {
  listar(): Promise<ResumoDeServidorMcp[]>
  criar(pedido: PedidoDeServidorMcp): Promise<ResultadoDeServidorMcp>
  editar(id: string, pedido: PedidoDeServidorMcp): Promise<ResultadoDeServidorMcp>
  /** Os fluxos e páginas que o usam não mudam: o próximo uso dá "servidor não existe". */
  remover(id: string): Promise<ResultadoDeServidorMcp>
  /** `pausar: false` religa (zera as quedas). */
  pausar(id: string, pausar: boolean): Promise<ResultadoDeServidorMcp>
  testar(id: string): Promise<ResultadoDoTesteMcp>
  /** As ferramentas conhecidas (da última conexão), sem subir o servidor. */
  ferramentas(id: string): Promise<FerramentaMcp[]>
  /**
   * Aceita as ferramentas que o usuário VIU, cada uma com a impressão mostrada (`FerramentaMcp.impressao`). Só aprova
   * se a impressão atual ainda é a mostrada; se alguma mudou de novo, não aprova nenhuma e devolve "mudou de novo, releia".
   */
  reverFerramentas(id: string, vistas: FerramentaRevistaMcp[]): Promise<ResultadoDeServidorMcp>
  lerImportacao(origem: OrigemDaImportacaoMcp): Promise<LeituraDaImportacaoMcp>
  importar(token: string, chaves: string[]): Promise<ResultadoDaImportacaoMcp>
  /** (1.9.8) Ouve `mcp-fora:mudou`; devolve a função que para de ouvir. */
  aoMudar(ouvinte: () => void): () => void
}

export const CANAIS = {
  sincronizar: 'terminal:sincronizar',
  ligar: 'terminal:ligar',
  desligar: 'terminal:desligar',
  escrever: 'terminal:escrever',
  redimensionar: 'terminal:redimensionar',
  reiniciar: 'terminal:reiniciar',
  dados: 'terminal:dados',
  saida: 'terminal:saida',
  sessao: 'terminal:sessao',
  contextos: 'terminal:contextos',
  primeiroPedido: 'terminal:primeiro-pedido',
  trocar: 'terminal:trocar',
  caixa: 'terminal:caixa',
  caixas: 'terminal:caixas',
  liberarCaixa: 'terminal:liberar-caixa'
} as const

/** 1.9.13: canais do chat. `evento` e `mudou` vão do principal para a janela (1º argumento: id do cartão). */
export const CANAIS_CHAT = {
  /** 1.9.16: `chat:disponivel` (agente) → `DisponibilidadeDoChat` */
  disponivel: 'chat:disponivel',
  /** 1.9.17: `chat:importar-historico-codex` (id) → `ResultadoDoHistoricoDoCodex`; a frente A registra em `main/terminais.ts` */
  importarHistoricoCodex: 'chat:importar-historico-codex',
  ligar: 'chat:ligar',
  desligar: 'chat:desligar',
  enviar: 'chat:enviar',
  interromper: 'chat:interromper',
  mudarModo: 'chat:mudar-modo',
  trocarMotor: 'chat:trocar-motor',
  desarmarTroca: 'chat:desarmar-troca',
  /** frente B: registrado em `main/permissoesDoChat.ts` */
  responderPermissao: 'chat:responder-permissao',
  evento: 'chat:evento',
  /** o principal mudou o motor/modo de um cartão (troca feita, `ork motor`): a janela atualiza o nó do quadro */
  mudou: 'chat:mudou'
} as const

export const CANAIS_AGENTES = {
  pedido: 'agentes:pedido',
  resposta: 'agentes:resposta',
  /** A janela só recebe pedidos depois que a loja instalou o atendente. */
  pronta: 'agentes:pronta'
} as const

export const CANAIS_DADOS = {
  listarEspacos: 'dados:listar-espacos',
  carregarEspaco: 'dados:carregar-espaco',
  salvarEspaco: 'dados:salvar-espaco',
  criarEspaco: 'dados:criar-espaco',
  carregarPreferencias: 'dados:carregar-preferencias',
  salvarPreferencias: 'dados:salvar-preferencias',
  carregarEstado: 'dados:carregar-estado',
  salvarEstado: 'dados:salvar-estado',
  escolherPasta: 'dados:escolher-pasta',
  escolherArquivo: 'dados:escolher-arquivo',
  escolherArquivos: 'dados:escolher-arquivos',
  abrirArquivo: 'dados:abrir-arquivo',
  listarPasta: 'dados:listar-pasta',
  apagarEspaco: 'dados:apagar-espaco',
  mostrarNoExplorer: 'dados:mostrar-no-explorer',
  renomearEspaco: 'dados:renomear-espaco',
  antesDeTrocarPasta: 'dados:antes-de-trocar-pasta',
  pastasDoApp: 'dados:pastas-do-app',
  abrirPastaDoApp: 'dados:abrir-pasta-do-app'
} as const

export const CANAIS_JANELAS = {
  reservar: 'janelas:reservar',
  soltar: 'janelas:soltar',
  nova: 'janelas:nova',
  inicio: 'janelas:inicio'
} as const

export const CANAL_AVISO = 'janelas:aviso'

export const CANAIS_PORTAL = {
  disponivel: 'portal:disponivel',
  abrir: 'portal:abrir',
  tamanho: 'portal:tamanho',
  visivel: 'portal:visivel',
  entrada: 'portal:entrada',
  navegar: 'portal:navegar',
  responderDialogo: 'portal:responder-dialogo',
  alternarJanela: 'portal:alternar-janela',
  fechar: 'portal:fechar',
  aviso: 'portal:aviso'
} as const

/** O cofre das chaves de usuário (ver shared/chaves.ts): a aba de configurações fala por aqui. */
/** 1.9.16 (frente C): foto da função. `escolherFoto` abre o seletor do sistema (png/jpg/webp, ≤ 5 MB, lado ≤ 4096), recorta ao centro e grava 128×128. */
export type ResultadoDaFoto = { ok: true; foto: string } | { ok: false; motivo: string } | { ok: false; cancelou: true }
export interface ApiFuncoes {
  /** Grava a foto nova (apaga a anterior) e devolve o nome do arquivo; o principal também atualiza `Funcao.foto` na config. */
  escolherFoto(idDaFuncao: string): Promise<ResultadoDaFoto>
  /** Tira a foto: apaga o arquivo e limpa `Funcao.foto`. */
  tirarFoto(idDaFuncao: string): Promise<boolean>
}
export const CANAIS_FUNCOES = {
  escolherFoto: 'funcoes:escolherFoto',
  tirarFoto: 'funcoes:tirarFoto'
} as const

export const CANAIS_CHAVES = {
  listar: 'chaves:listar',
  criar: 'chaves:criar',
  revogar: 'chaves:revogar',
  comando: 'chaves:comando',
  salvarLista: 'chaves:salvar-lista'
} as const

export const CANAIS_LEITOR = {
  arvore: 'leitor:arvore',
  ler: 'leitor:ler',
  lerLink: 'leitor:ler-link',
  vigiar: 'leitor:vigiar',
  pararDeVigiar: 'leitor:parar-de-vigiar',
  aviso: 'leitor:aviso',
  externo: 'leitor:externo',
  abrirArquivo: 'leitor:abrir-arquivo',
  adicionarPasta: 'leitor:adicionar-pasta',
  soltar: 'leitor:soltar',
  esquecer: 'leitor:esquecer',
  recentes: 'leitor:recentes',
  mostrarNaPasta: 'leitor:mostrar-na-pasta',
  /** principal → janela: abrir este arquivo (já concedido) no Leitor. */
  pedirAbrir: 'leitor:pedir-abrir'
} as const

export const CANAIS_CODIGO = {
  /** Primeiro aviso de cada carga de página: solta as vigias que eram da página anterior. */
  paginaNova: 'codigo:pagina-nova',
  vigiar: 'codigo:vigiar',
  vigiavel: 'codigo:vigiavel',
  pararDeVigiar: 'codigo:parar-de-vigiar',
  recentes: 'codigo:recentes',
  ler: 'codigo:ler',
  diff: 'codigo:diff',
  aviso: 'codigo:aviso'
} as const

export const CANAIS_AREA = {
  copiar: 'area:copiar',
  colar: 'area:colar',
  trazerImagem: 'area:trazer-imagem'
} as const

export const CANAIS_ROTINAS = {
  definir: 'rotinas:definir',
  aviso: 'rotinas:aviso'
} as const

export const CANAIS_ANDARES = {
  situacaoGit: 'andares:situacao-git',
  criar: 'andares:criar',
  situacao: 'andares:situacao',
  pousar: 'andares:pousar',
  apagar: 'andares:apagar'
} as const
