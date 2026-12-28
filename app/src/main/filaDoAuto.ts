// Coluna Auto (1.9.11, A2): o laço da fila **sem Electron** (dependências injetadas), para a prova rodar com
// `node --test` com sessões, kanban e janela de mentira. A cola com o disco, o IPC e a janela está em `kanbanAuto.ts`.
import { resolve } from 'node:path'
import type { RespostaAoAgente } from '../shared/api'
import type { Coluna, Tarefa } from '../shared/kanban'
import type { ArquivoDoAuto, EstadoDoAuto, EventoDoItem, ItemDoAuto, OpcoesDoAuto, ResultadoDoAuto, ResultadoDoLote } from '../shared/kanbanAuto'
// Node executa as provas TypeScript diretamente e precisa da extensão nestes imports de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { decidirPendencia, type Situacao } from './caixa.ts'
import {
  BYTES_DO_COMENTARIO_DE_ENTREGA,
  LIMITE_PADRAO,
  MAXIMO_DO_LOTE,
  PASSO_DO_VIGIA,
  PERMISSOES_DO_AUTO,
  carregar,
  conferirDecisor,
  idsQueRodavam,
  conferirLimite,
  decisorDeveFechar,
  emUso,
  esperandoAPasta,
  podar,
  podeEntrar,
  proximoDaFila,
  textoDoPedidoAuto,
  transicao,
  // @ts-expect-error idem
} from '../shared/kanbanAuto.ts'

/** O que o vigia vê de um cartão que roda um item (de `situacaoNaTela`, do segundo plano e do fechamento de propósito). */
export interface VistaDoCartao {
  /** A troca de conta está reabrindo o cartão: nada do que se vê agora diz coisa alguma sobre o item. */
  reabrindo?: boolean
  /** O cartão ainda existe (com processo)? `false` = foi fechado. */
  existe: boolean
  situacao: Situacao
  emSegundoPlano: boolean
  fechadoDeProposito: boolean
  /** O decisor ligado ao item está ocupado (trabalhando ou com recado na caixa): o agente pode estar esperando a resposta dele. */
  esperandoDecisor?: boolean
}

/** Quanto o vigia deixa um agente "livre" esperando o decisor (a espera do pedido é de 10 min, mais uma folga) antes de lê-lo como parado. */
export const ESPERA_MAX_DO_DECISOR = 15 * 60_000

/**
 * A caixa do cartão do Auto ainda está ocupada por outra coisa (o usuário escrevendo, um recado): espera liberar antes de
 * digitar o pedido. Confere o item a cada volta: se o vigia o encerrou (parou, cartão fechado) o pedido NÃO é digitado.
 * Sem Electron, para ter prova; `kanbanAuto.ts` põe as dependências de verdade.
 */
export async function esperarCaixaLivre(d: {
  itemVale(): boolean
  processoVivo(): boolean
  motivoAgora(): Promise<string | null>
  agora(): number
  esperar(ms: number): Promise<void>
  limite: number
}): Promise<'livre' | 'sem-sessao' | 'nao-pronto'> {
  for (let motivo = await d.motivoAgora(); motivo; motivo = await d.motivoAgora()) {
    if (motivo === 'encerrado' || !d.processoVivo() || !d.itemVale()) return 'sem-sessao'
    if (d.agora() >= d.limite) return 'nao-pronto'
    await d.esperar(1000)
  }
  return d.itemVale() && d.processoVivo() ? 'livre' : 'sem-sessao'
}

/**
 * A chave de uma pasta para saber se duas tarefas trabalhariam no mesmo lugar: o caminho real (link e junção seguidos),
 * sem barra no fim e, onde o sistema não distingue, sem maiúsculas. `real` falhou (pasta fora do ar): vale o caminho dito.
 */
export function chaveDaPastaReal(pasta: string, d: { real(p: string): string; caixaInsensivel: boolean }): string {
  let p = resolve(pasta)
  try {
    p = resolve(d.real(p))
  } catch {
    /* a pasta não abre agora: compara pelo caminho dito */
  }
  return d.caixaInsensivel ? p.toLowerCase() : p
}

/** O que o laço precisa do mundo. Tudo injetado: a prova põe falsos, o `kanbanAuto.ts` põe os de verdade. */
export interface DependenciasDoAuto {
  agora(): number
  /** Relógio injetável (o vigia de 5 s e a retomada); devolve como cancelar. */
  repetir(fn: () => void, ms: number): () => void
  /** O conteúdo do arquivo da fila, já lido (`undefined` = ainda não existe). */
  lerArquivo(): unknown
  gravarArquivo(arquivo: ArquivoDoAuto): void
  /** A tarefa e as colunas do kanban do espaço, relidas na hora. `null` = a tarefa não existe mais (ou o espaço). */
  tarefa(espacoId: string, numero: number): { tarefa: Tarefa; colunas: Coluna[] } | null
  /** Os nomes das funções do espaço (para conferir o decisor antes de criar o andar). */
  funcoes(espacoId: string): Promise<string[]>
  /** Esta permissão existe para este motor? (O Codex não tem "aceitar edições".) */
  permissaoSuportada(agente: 'claude' | 'codex', permissao: ItemDoAuto['permissao']): boolean
  /** `null` = a CLI do agente está instalada; texto = o que dizer ("Claude não está instalado"). Antes de criar o andar. */
  conferirCli(agente: 'claude' | 'codex'): string | null
  /** A pasta do espaço (para o texto do pedido quando roda nela). */
  pastaDoEspaco(espacoId: string): string
  /**
   * (1.9.23) A pasta real do espaço, para nunca rodar duas nela (`chaveDaPastaReal`). Sem isto: `pastaDoEspaco`.
   * Pode demorar (pasta de rede fora do ar): com promessa, a fila guarda a resposta por espaço e não espera por ela;
   * quem vai rodar na pasta do espaço só começa depois que ela chega, o resto segue.
   */
  chaveDaPasta?(espacoId: string): string | Promise<string>
  /** A pasta do espaço é um repositório git (para o `andar`)? */
  espacoEhGit(espacoId: string): Promise<boolean>
  /** Este motor não pode começar item agora (troca de conta): o dele espera na fila, os outros seguem. */
  motorParado?(agente: ItemDoAuto['agente']): boolean
  /** Abre o cartão pela janela do espaço (sem foco): andar novo, permissão e decisor vão no pedido. */
  abrir(item: ItemDoAuto, pedido: PedidoDeAbrirDoAuto): Promise<RespostaAoAgente>
  /** Espera o agente ficar pronto e digita o pedido. */
  digitar(item: ItemDoAuto, cartao: string, texto: string): Promise<'saiu' | 'ficou' | 'incerto' | 'nao-pronto' | 'sem-sessao'>
  /** `pegar` com `para` = o cartão, por `{ nome: 'Auto' }` (a tarefa vai para a coluna de trabalho). */
  pegar(item: ItemDoAuto, cartao: string): { ok: true } | { ok: false; erro: string }
  /** Comenta na tarefa e a move para a coluna de revisão (achada pelo papel). `aviso`: kanban sem revisão, ficou onde estava. */
  moverParaRevisao(item: ItemDoAuto, comentario: string): { ok: true; aviso?: string } | { ok: false; erro: string }
  comentar(espacoId: string, numero: number, texto: string): void
  /**
   * Deu erro: comenta `comentario` na tarefa, tira o cartão do agente de quem trabalha nela e a devolve à coluna de
   * onde saiu (`item.origem`), se ela ainda está onde o Auto a pôs. `aviso`: não devolveu (mudou de coluna, a coluna sumiu).
   */
  devolverTarefa(item: ItemDoAuto, comentario: string): { ok: true; aviso?: string } | { ok: false; erro: string }
  /**
   * Apaga o andar que o Auto criou, SE estiver vazio (sem mudança e sem commit; `git branch -d`, nunca forçado).
   * `ficou`: tem trabalho dentro (o texto diz onde); `sem-janela`: o espaço não está aberto, tenta de novo depois;
   * `ocupado`: estava vazio mas não saiu agora (no Windows a pasta fica presa por um instante depois que o terminal fecha): tenta de novo.
   */
  limparAndar(item: ItemDoAuto): Promise<{ estado: 'apagado' | 'ficou' | 'sem-janela' | 'ocupado'; texto: string }>
  /** Espera `ms` (as novas tentativas de apagar o andar). Injetável para a prova não esperar de verdade. */
  esperar?(ms: number): Promise<void>
  vista(item: ItemDoAuto): Promise<VistaDoCartao>
  /** Fecha o cartão (e o andar, se der) que o Auto abriu: o decisor aberto pelo Auto, quando o último item termina. */
  fecharCartao(espacoId: string, cartao: string): Promise<void>
  /** A fila mudou: as janelas do espaço releem; a bandeja reconta. */
  mudou(espacoId: string): void
  /** O item precisa de você: aviso na janela e balão da bandeja. */
  chamar(item: ItemDoAuto, motivo: 'pergunta' | 'duvida' | 'erro' | 'segundo-plano'): void
}

/** O que o laço manda à janela para abrir o cartão (o `PedidoDoAgente` 'usuario' abrir, sem o `tipo` e o espaço). */
export interface PedidoDeAbrirDoAuto {
  agente: 'claude' | 'codex'
  funcao?: string
  modelo?: string
  esforco?: ItemDoAuto['esforco']
  permissao: ItemDoAuto['permissao']
  nome: string
  andarNovo?: { nome: string }
  decisor?: { funcao: string }
}

export interface FilaDoAuto {
  /** O limite, o uso e os itens do espaço (abertos primeiro, depois os terminados recentes). */
  estado(espacoId: string): EstadoDoAuto
  /** Confere (`podeEntrar`, CLI, git, decisor) e põe na fila. Nada é criado aqui; o andar só nasce na hora de começar. */
  porNaFila(espacoId: string, numero: number, opcoes: OpcoesDoAuto): Promise<ResultadoDoAuto>
  /** (1.9.23) De 2 a 8 tarefas de uma vez: erro comum recusa tudo; o de uma tarefa só a deixa de fora. Grava uma vez. */
  porVarias(espacoId: string, numeros: number[], opcoes: OpcoesDoAuto): Promise<ResultadoDoLote>
  /** (1.9.23) Tira do lote as que ainda estão na fila. */
  tirarLote(espacoId: string, loteId: string): ResultadoDoAuto
  /** Só `fila` sai; começando e rodando recusam ("feche o agente"). */
  tirarDaFila(espacoId: string, numero: number): ResultadoDoAuto
  definirLimite(valor: unknown): ResultadoDoAuto
  /** Tira um item terminado (feito/erro/cancelado) da lista. */
  dispensar(espacoId: string, itemId: string): ResultadoDoAuto
  /** O item `rodando` (ou `comecando`) que usa este cartão, se houver. Rápido: o `entregar` chama a cada entrega. */
  itemDoCartao(cartao: string): ItemDoAuto | undefined
  /** A tarefa está rodando (`comecando`/`rodando`) no Auto? Para recusar apagar (decisão 9). */
  tarefaRodando(espacoId: string, numero: number): boolean
  /** Tira da fila o item que só espera (a tarefa foi apagada). `true` = tirou. */
  tirarTarefaApagada(espacoId: string, numero: number): boolean
  /** Quantos itens terminaram (`feito`) a partir de `desde` (ms). */
  prontasDesde(desde: number): number
  /** Quantos itens abertos (fila, começando, rodando): é o que mantém o app na bandeja. */
  abertos(): number
  /** `ork entregar` do cartão do Auto: `texto` é o comentário pronto (até 2 KB, que cita o arquivo da entrega inteira); comenta, leva a Revisão e libera a vaga. */
  receberEntrega(item: ItemDoAuto, texto: string, extra?: { arquivo?: string }): Promise<ResultadoDoAuto>
  /** `ork entregar --duvida`: comentário "Dúvida para você: …", `atencao: 'duvida'`, sem mover; libera a vaga (espera você não conta no limite). */
  duvida(item: ItemDoAuto, texto: string): ResultadoDoAuto
  /** O agente do item está parado numa pergunta da CLI antes de receber o pedido (ou voltou): marca "espera você". */
  marcarPergunta(itemId: string, perguntando: boolean): void
  /** Uma rodada do laço: começa os próximos da fila enquanto couber (um por vez, com trava). */
  pump(): Promise<void>
  /** Uma rodada do vigia (decisão 5): `parou` → Revisão; `encerrou` → erro; `pergunta` → espera você; segundo plano → só avisa. */
  vigiar(): Promise<void>
  /** Carrega o arquivo (o que rodava vira erro) e liga o vigia de 5 s. */
  iniciar(): void
  parar(): void
}

type Pendencia = Parameters<typeof decidirPendencia>[0]

const bytes = (t: string): number => new TextEncoder().encode(t).length
const motivoDe = (e: unknown): string => (e instanceof Error ? e.message : String(e))

function cortarBytes(texto: string, max: number): string {
  if (bytes(texto) <= max) return texto
  let saida = ''
  let usados = 0
  for (const letra of texto) {
    const n = bytes(letra)
    if (usados + n > max) break
    saida += letra
    usados += n
  }
  return saida
}

const nomeDoCartao = (numero: number): string => `Auto · #${numero}`

export function criarFilaDoAuto(d: DependenciasDoAuto): FilaDoAuto {
  let limite = LIMITE_PADRAO
  let itens: ItemDoAuto[] = []
  let sequencia = 0
  let bombeando = false
  let bombearDeNovo = false
  let pararVigia: (() => void) | null = null
  let vigiando = false
  const pendencias = new Map<string, Pendencia>()
  /** Itens cujo pedido ficou escrito no campo e não saiu: o agente parece livre, mas não é "parou" (revisão A+C, 2). */
  const pedidoNaoEnviado = new Set<string>()
  /** Andares vazios de itens com erro que esperam a janela do espaço abrir para serem apagados (só na memória; sobra de um app que reiniciou). */
  let limpezasPendentes: ItemDoAuto[] = []
  /** Desde quando o vigia vê o agente livre com o decisor ocupado (revisão A+C, 4). */
  const esperaDoDecisor = new Map<string, number>()
  /** Itens com dúvida cujo agente já foi visto parado: só depois disso "trabalhando" quer dizer que o usuário respondeu. */
  const duvidaViuParar = new Set<string>()
  /** `parar()` foi chamado (o app está saindo): nada mais grava, comenta nem abre cartão (revisão A+C, 5). */
  let parada = false
  /** A pasta em que cada item começou (só na memória: ao reiniciar ninguém fica rodando). */
  const pastaDoInicio = new Map<string, string>()

  /** As chaves que chegaram por promessa, por espaço; valem enquanto a pasta dita do espaço for a mesma. */
  const chaves = new Map<string, { pasta: string; chave: string }>()
  /** Resoluções em voo (espaço + pasta): uma pasta fora do ar não acumula pedidos. */
  const resolvendo = new Set<string>()
  /** Decisores que o Auto está fechando: quem precisa de decisor espera, para não reaproveitar um que vai sumir. */
  const fechandoDecisores = new Set<Promise<void>>()

  /** Pergunta a chave ao mundo. Resposta na hora: devolve. Promessa: guarda quando chegar e anda a fila; devolve `undefined`. */
  function resolverPasta(espacoId: string): string | undefined {
    const pasta = d.pastaDoEspaco(espacoId)
    const emVoo = `${espacoId}\0${pasta}`
    if (resolvendo.has(emVoo)) return undefined
    const r = d.chaveDaPasta ? d.chaveDaPasta(espacoId) : pasta
    if (typeof r === 'string') return r
    resolvendo.add(emVoo)
    void r
      .catch(() => pasta)
      .then((chave) => {
        resolvendo.delete(emVoo)
        // a pasta trocou enquanto resolvia: esta resposta não serve (a próxima leitura pede a nova)
        if (parada) return
        if (d.pastaDoEspaco(espacoId) === pasta) {
          const antes = chaves.get(espacoId)
          chaves.set(espacoId, { pasta, chave })
          if (antes?.pasta === pasta && antes.chave === chave) return
          for (const espaco of new Set([espacoId, ...espacosNaEspera()])) avisarMudou(espaco)
        }
        void pump()
      })
    return undefined
  }
  /** A chave já sabida do espaço; `undefined` = ainda resolvendo. */
  function chaveDoEspaco(espacoId: string): string | undefined {
    const guardada = chaves.get(espacoId)
    if (guardada && guardada.pasta === d.pastaDoEspaco(espacoId)) return guardada.chave
    return resolverPasta(espacoId)
  }
  /** Os espaços com item na fila para rodar na pasta deles. */
  const espacosNaEspera = (): Set<string> => new Set(itens.filter((i) => i.status === 'fila' && i.onde === 'espaco').map((i) => i.espacoId))
  /** `null` = andar próprio (não disputa pasta) ou chave ainda não sabida (quem está na fila assim não é candidato). */
  const pastaDe = (i: ItemDoAuto): string | null => (i.onde === 'espaco' ? (pastaDoInicio.get(i.id) ?? chaveDoEspaco(i.espacoId) ?? null) : null)
  /** Os itens que a fila pode olhar agora: sem os de pasta do espaço cuja chave ainda não chegou. */
  const candidatos = (): ItemDoAuto[] =>
    itens.filter((i) => !(i.status === 'fila' && (d.motorParado?.(i.agente) || (i.onde === 'espaco' && chaveDoEspaco(i.espacoId) === undefined))))

  const salvar = (): void => {
    itens = podar(itens)
    try {
      d.gravarArquivo({ versao: 1, limite, itens })
    } catch {
      /* o disco falhou: a fila segue na memória; a próxima gravação tenta de novo */
    }
  }
  const avisarMudou = (espacoId: string): void => {
    try {
      d.mudou(espacoId)
    } catch {
      /* só aviso */
    }
  }
  const chamar = (item: ItemDoAuto, motivo: Parameters<DependenciasDoAuto['chamar']>[1]): void => {
    try {
      d.chamar(item, motivo)
    } catch {
      /* só aviso */
    }
  }
  const comentar = (item: ItemDoAuto, texto: string): void => {
    if (parada) return
    try {
      d.comentar(item.espacoId, item.numero, texto)
    } catch {
      /* a tarefa pode ter sumido */
    }
  }

  /** Aplica um fato, grava e avisa a janela. O item novo substitui o antigo na lista (pelo id). */
  function aplicar(id: string, evento: EventoDoItem): ItemDoAuto | null {
    if (parada) return null
    const atual = itens.find((i) => i.id === id)
    if (!atual) return null
    const r = transicao(atual, evento)
    if (!r.ok) return null
    itens = itens.map((i) => (i.id === id ? r.item : i))
    salvar()
    avisarMudou(r.item.espacoId)
    // a pasta foi tomada ou solta: outro espaço na mesma pasta precisa reler quem está esperando
    if (r.item.onde === 'espaco' && evento.tipo !== 'atencao' && evento.tipo !== 'voltou') {
      const outros = new Set(itens.filter((i) => i.status === 'fila' && i.onde === 'espaco' && i.espacoId !== r.item.espacoId).map((i) => i.espacoId))
      for (const espaco of outros) avisarMudou(espaco)
    }
    // "espera você" libera a vaga: a próxima da fila pode começar já
    if (evento.tipo === 'atencao') void pump()
    return r.item
  }

  /**
   * O item deu erro (terminal fechou, não abriu, app reiniciou): o andar que o Auto criou sai se estiver vazio, a tarefa volta
   * à coluna de onde saiu e um comentário diz o que houve e o que ficou (e onde). Nada aqui lança: o item já terminou.
   */
  async function recuperar(item: ItemDoAuto, erro: string): Promise<void> {
    if (parada) return
    let andar = ''
    let ocupado = false
    if (item.andarId && item.pasta) {
      let l: Awaited<ReturnType<DependenciasDoAuto['limparAndar']>>
      try {
        l = await d.limparAndar(item)
      } catch (e) {
        l = { estado: 'ficou', texto: `O andar não foi conferido (${motivoDe(e)}); ele ficou em ${item.pasta}.` }
      }
      if (l.estado === 'sem-janela' && !parada) limpezasPendentes.push(item)
      // pasta presa por um instante: não comenta o fracasso agora; tenta de novo e o comentário final diz o que houve
      if (l.estado === 'ocupado') {
        ocupado = true
        andar = ' O andar está vazio, mas a pasta ainda estava em uso; o Auto tenta apagar de novo e avisa aqui o resultado.'
      } else andar = ` ${l.texto}`
    }
    if (parada) return
    const comentario = `Auto: ${erro}.${andar}`
    try {
      const r = d.devolverTarefa(item, comentario)
      if (!r.ok) comentar(item, `${comentario} (a tarefa não foi devolvida: ${r.erro})`)
    } catch (e) {
      comentar(item, `${comentario} (a tarefa não foi devolvida: ${motivoDe(e)})`)
    }
    if (ocupado) void tentarApagarDeNovo(item)
  }

  /** Esperas entre as novas tentativas de apagar um andar vazio preso (EBUSY). Nunca força. */
  const ESPERAS_DO_ANDAR_PRESO = [5_000, 15_000, 45_000, 120_000]

  async function tentarApagarDeNovo(item: ItemDoAuto): Promise<void> {
    const esperar = d.esperar ?? ((ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)))
    let ultimo = `O andar ficou em ${item.pasta}: a pasta continuou em uso.`
    for (const ms of ESPERAS_DO_ANDAR_PRESO) {
      await esperar(ms)
      if (parada) return
      try {
        const l = await d.limparAndar(item)
        if (l.estado === 'ocupado') {
          ultimo = l.texto
          continue
        }
        if (l.estado === 'sem-janela') limpezasPendentes.push(item)
        comentar(item, `Auto: ${l.texto}`)
        return
      } catch (e) {
        ultimo = `O andar não foi conferido (${motivoDe(e)}); ele ficou em ${item.pasta}.`
      }
    }
    comentar(item, `Auto: ${ultimo} (tentei ${ESPERAS_DO_ANDAR_PRESO.length + 1} vezes; apague pelo painel do espaço quando a pasta soltar.)`)
  }

  /** Tenta de novo os andares vazios que esperavam a janela do espaço (uma rodada do vigia). */
  async function limparPendentes(): Promise<void> {
    if (!limpezasPendentes.length) return
    const lista = limpezasPendentes
    limpezasPendentes = []
    for (const item of lista) {
      if (parada) return
      try {
        const l = await d.limparAndar(item)
        if (l.estado === 'sem-janela') limpezasPendentes.push(item)
        else comentar(item, `Auto: ${l.texto}`)
      } catch {
        /* fica como está: o primeiro comentário já disse onde o andar está */
      }
    }
  }

  /** Terminou (qualquer fim): a vaga volta, o decisor do Auto fecha se era o último, a fila anda. */
  async function depoisDeTerminar(item: ItemDoAuto): Promise<void> {
    pendencias.delete(item.id)
    pedidoNaoEnviado.delete(item.id)
    esperaDoDecisor.delete(item.id)
    duvidaViuParar.delete(item.id)
    pastaDoInicio.delete(item.id)
    if (decisorDeveFechar(item, itens)) {
      let fechando: Promise<void> | undefined
      try {
        fechando = d.fecharCartao(item.espacoId, item.decisor!.cartao).catch(() => undefined)
        fechandoDecisores.add(fechando)
        await fechando
      } catch {
        /* o decisor já tinha fechado */
      } finally {
        if (fechando) fechandoDecisores.delete(fechando)
      }
    }
    void pump()
  }

  // ---------- pôr e tirar ----------

  /** O que dá para recusar só olhando as opções (antes de olhar tarefa, CLI ou disco). */
  function recusaDasOpcoes(o: Partial<OpcoesDoAuto>): string | null {
    if (o.agente !== 'claude' && o.agente !== 'codex') return 'o Auto roda Claude ou Codex (agente: claude ou codex)'
    if (!o.permissao || !PERMISSOES_DO_AUTO.includes(o.permissao)) return `permissão inválida; use ${PERMISSOES_DO_AUTO.join(', ')}`
    if (o.onde !== 'andar' && o.onde !== 'espaco') return 'onde rodar: andar (andar novo) ou espaco (pasta do espaço)'
    if (!d.permissaoSuportada(o.agente, o.permissao)) return `a permissão "${o.permissao}" não existe no ${o.agente === 'claude' ? 'Claude' : 'Codex'}; escolha outra`
    if (o.permissao === 'sem-perguntas' && o.onde !== 'andar') return '"sem perguntas" só vale no andar novo'
    return null
  }

  /** CLI, git e função do decisor: conferidos antes de criar qualquer coisa. */
  async function recusaDoMundo(espacoId: string, o: OpcoesDoAuto): Promise<string | null> {
    const cli = d.conferirCli(o.agente)
    if (cli) return cli
    if (o.onde === 'andar' && !(await d.espacoEhGit(espacoId))) return 'a pasta do espaço não é um repositório git: escolha "pasta do espaço"'
    const duvidas = o.duvidas ?? 'usuario'
    return conferirDecisor(duvidas, duvidas === 'usuario' ? [] : await d.funcoes(espacoId))
  }

  /** A tarefa relida agora pode entrar? */
  function conferirTarefa(espacoId: string, numero: number): { titulo: string } | { erro: string } {
    const t = d.tarefa(espacoId, numero)
    if (!t) return { erro: `a tarefa #${numero} não existe` }
    const recusa = podeEntrar(t.tarefa, t.colunas, espacoId, itens)
    return recusa ? { erro: recusa } : { titulo: t.tarefa.titulo }
  }

  const novoId = (letra: string): string => `${letra}${d.agora().toString(36)}${(sequencia++).toString(36)}`

  function itemNovo(espacoId: string, numero: number, titulo: string, o: OpcoesDoAuto): ItemDoAuto {
    return {
      id: novoId('a'),
      espacoId,
      numero,
      titulo: titulo.slice(0, 200),
      criadoEm: d.agora(),
      status: 'fila',
      agente: o.agente,
      permissao: o.permissao,
      onde: o.onde,
      duvidas: o.duvidas ?? 'usuario',
      ...(o.funcao ? { funcao: o.funcao } : {}),
      ...(o.modelo ? { modelo: o.modelo } : {}),
      ...(o.esforco ? { esforco: o.esforco } : {})
    }
  }

  async function porNaFila(espacoId: string, numero: number, opcoes: OpcoesDoAuto): Promise<ResultadoDoAuto> {
    if (typeof espacoId !== 'string' || !espacoId) return { ok: false, erro: 'espaço não encontrado' }
    if (!Number.isInteger(numero) || numero < 1) return { ok: false, erro: 'diga o número da tarefa' }
    const o = (opcoes ?? {}) as OpcoesDoAuto
    const formato = recusaDasOpcoes(o)
    if (formato) return { ok: false, erro: formato }
    const antes = conferirTarefa(espacoId, numero)
    if ('erro' in antes) return { ok: false, erro: antes.erro }
    const mundo = await recusaDoMundo(espacoId, o)
    if (mundo) return { ok: false, erro: mundo }
    // depois dos awaits o mundo pode ter mudado (clique duplo, MCP e página juntos): confere de novo antes de gravar
    const agora = conferirTarefa(espacoId, numero)
    if ('erro' in agora) return { ok: false, erro: agora.erro }
    const item = itemNovo(espacoId, numero, agora.titulo, o)
    itens = [...itens, item]
    salvar()
    avisarMudou(espacoId)
    void pump()
    return { ok: true, texto: `A #${numero} entrou na fila do Auto (${emUso(itens)} de ${limite} rodando).`, item }
  }

  async function porVarias(espacoId: string, numeros: number[], opcoes: OpcoesDoAuto): Promise<ResultadoDoLote> {
    if (typeof espacoId !== 'string' || !espacoId) return { ok: false, erro: 'espaço não encontrado' }
    if (!Array.isArray(numeros) || numeros.length < 2 || numeros.length > MAXIMO_DO_LOTE) return { ok: false, erro: `um lote leva de 2 a ${MAXIMO_DO_LOTE} tarefas` }
    if (!numeros.every((n) => Number.isInteger(n) && n >= 1)) return { ok: false, erro: 'diga o número de cada tarefa' }
    const repetido = numeros.find((n, i) => numeros.indexOf(n) !== i)
    if (repetido !== undefined) return { ok: false, erro: `a #${repetido} veio repetida: liste cada tarefa uma vez` }
    // cópia: quem chamou não muda a lista no meio dos awaits
    const lista = [...numeros]
    const o = { ...((opcoes ?? {}) as OpcoesDoAuto) }
    const comum = recusaDasOpcoes(o) ?? (await recusaDoMundo(espacoId, o))
    if (comum) return { ok: false, erro: comum }
    if (parada) return { ok: false, erro: 'o Orkester está fechando' }
    // daqui até gravar não há await: ou o lote entra inteiro (o que passou), ou nada
    const novos: ItemDoAuto[] = []
    const recusadas: { numero: number; erro: string }[] = []
    for (const numero of lista) {
      const c = conferirTarefa(espacoId, numero)
      if ('erro' in c) recusadas.push({ numero, erro: c.erro })
      else novos.push(itemNovo(espacoId, numero, c.titulo, o))
    }
    const fora = recusadas.map((r) => r.erro).join('; ')
    if (!novos.length) return { ok: false, erro: `nenhuma tarefa entrou no Auto: ${fora}` }
    const lote = { id: novoId('l'), total: novos.length }
    itens = [...itens, ...novos.map((i) => ({ ...i, lote: { ...lote } }))]
    salvar()
    avisarMudou(espacoId)
    void pump()
    const entraram = novos.map((i) => i.numero)
    const quantas = entraram.length === 1 ? '1 tarefa entrou' : `${entraram.length} tarefas entraram`
    return {
      ok: true,
      texto: `${quantas} na fila do Auto (${entraram.map((n) => `#${n}`).join(', ')}); ${emUso(itens)} de ${limite} rodando.${fora ? ` Ficaram de fora: ${fora}.` : ''}`,
      entraram,
      recusadas
    }
  }

  /**
   * Tira itens da lista (os que ainda não começaram e os terminados que o usuário dispensa); o total do lote deles encolhe
   * junto, para a contagem não os dar por terminados.
   */
  function retirar(fora: readonly ItemDoAuto[]): void {
    const ids = new Set(fora.map((i) => i.id))
    const porLote = new Map<string, number>()
    for (const i of fora) if (i.lote) porLote.set(i.lote.id, (porLote.get(i.lote.id) ?? 0) + 1)
    itens = itens
      .filter((i) => !ids.has(i.id))
      .map((i) => {
        const menos = i.lote ? porLote.get(i.lote.id) : undefined
        return menos ? { ...i, lote: { id: i.lote!.id, total: Math.max(1, i.lote!.total - menos) } } : i
      })
  }

  function tirarDaFila(espacoId: string, numero: number): ResultadoDoAuto {
    const item = itens.find((i) => i.espacoId === espacoId && i.numero === numero && (i.status === 'fila' || i.status === 'comecando' || i.status === 'rodando'))
    if (!item) return { ok: false, erro: `a #${numero} não está na fila do Auto` }
    if (item.status !== 'fila') return { ok: false, erro: `a #${numero} está rodando no Auto: feche o agente antes` }
    retirar([item])
    salvar()
    avisarMudou(espacoId)
    return { ok: true, texto: `A #${numero} saiu da fila do Auto.` }
  }

  function tirarLote(espacoId: string, loteId: string): ResultadoDoAuto {
    const doLote = itens.filter((i) => i.espacoId === espacoId && i.lote?.id === loteId)
    if (!doLote.length) return { ok: false, erro: 'esse lote não está mais no Auto' }
    const naFila = doLote.filter((i) => i.status === 'fila')
    if (!naFila.length) return { ok: false, erro: 'não há mais tarefa desse lote esperando a vez (as que rodam continuam: feche o agente para parar uma)' }
    retirar(naFila)
    salvar()
    avisarMudou(espacoId)
    void pump()
    return { ok: true, texto: `${naFila.length === 1 ? '1 tarefa saiu' : `${naFila.length} tarefas saíram`} da fila; as que já começaram continuam.` }
  }

  function definirLimite(valor: unknown): ResultadoDoAuto {
    const l = conferirLimite(valor)
    if (!l.ok) return { ok: false, erro: l.erro }
    limite = l.limite
    salvar()
    for (const espaco of new Set(itens.map((i) => i.espacoId))) avisarMudou(espaco)
    void pump()
    return { ok: true, texto: `Limite do Auto: ${limite} ao mesmo tempo.` }
  }

  function dispensar(espacoId: string, itemId: string): ResultadoDoAuto {
    const item = itens.find((i) => i.id === itemId && i.espacoId === espacoId)
    if (!item) return { ok: false, erro: 'esse item não está mais no Auto' }
    if (item.status === 'fila' || item.status === 'comecando' || item.status === 'rodando') return { ok: false, erro: 'só se dispensa o que já terminou' }
    retirar([item])
    salvar()
    avisarMudou(espacoId)
    return { ok: true, texto: 'Dispensado.' }
  }

  // ---------- o laço ----------

  /** Começa um item que já está em `comecando`. Qualquer falha vira erro (ou cancelado) no item, e a fila segue. */
  async function comecar(inicial: ItemDoAuto): Promise<void> {
    const id = inicial.id
    // `extra`: o que já se sabe do item que o laço ainda não gravou nele (o andar, a coluna de origem)
    const falhar = async (erro: string, extra: Partial<ItemDoAuto> = {}): Promise<void> => {
      const f = aplicar(id, { tipo: 'falhou', erro, em: d.agora() })
      if (!f) return
      await recuperar({ ...f, ...extra }, erro)
      await depoisDeTerminar(f)
    }
    const cancelar = (motivo: string): void => {
      const f = aplicar(id, { tipo: 'cancelar', motivo, em: d.agora() })
      if (f) void depoisDeTerminar(f)
    }
    try {
      // 1. relê a tarefa: foi apagada, foi para a final, ou alguém pegou?
      const t = d.tarefa(inicial.espacoId, inicial.numero)
      if (!t) return cancelar('a tarefa foi apagada')
      const recusa = podeEntrar(t.tarefa, t.colunas, inicial.espacoId, itens.filter((i) => i.id !== id))
      if (recusa) return cancelar(recusa)
      const origem = t.tarefa.coluna
      // 2. confere tudo antes de mexer em qualquer coisa
      if (!d.permissaoSuportada(inicial.agente, inicial.permissao)) return falhar(`a permissão "${inicial.permissao}" não existe no ${inicial.agente === 'claude' ? 'Claude' : 'Codex'}`)
      const cli = d.conferirCli(inicial.agente)
      if (cli) return falhar(cli)
      const semFuncao = conferirDecisor(inicial.duvidas, inicial.duvidas === 'usuario' ? [] : await d.funcoes(inicial.espacoId))
      if (semFuncao) return falhar(semFuncao)
      // 3. abre o cartão (andar novo, permissão e decisor vão no pedido)
      const pedido: PedidoDeAbrirDoAuto = {
        agente: inicial.agente,
        permissao: inicial.permissao,
        nome: nomeDoCartao(inicial.numero),
        ...(inicial.funcao ? { funcao: inicial.funcao } : {}),
        ...(inicial.modelo ? { modelo: inicial.modelo } : {}),
        ...(inicial.esforco ? { esforco: inicial.esforco } : {}),
        ...(inicial.onde === 'andar' ? { andarNovo: { nome: `auto-${inicial.numero}` } } : {}),
        ...(inicial.duvidas !== 'usuario' ? { decisor: { funcao: inicial.duvidas.funcao } } : {})
      }
      // a pasta solta antes de o decisor acabar de fechar: não abrir pedindo um que está indo embora
      if (pedido.decisor) await Promise.all(fechandoDecisores)
      let r: RespostaAoAgente
      try {
        r = await d.abrir(inicial, pedido)
      } catch (e) {
        return falhar(`não consegui abrir o agente: ${motivoDe(e)}`)
      }
      if (!r.ok) return falhar(r.erro)
      if (!r.id) return falhar('a janela abriu o agente sem devolver o cartão', { ...(r.andarId ? { andarId: r.andarId } : {}), ...(r.pasta ? { pasta: r.pasta } : {}) })
      const cartao = r.id
      // 4. a tarefa vai para Fazendo, com o agente em Trabalhando
      const pegou = d.pegar(inicial, cartao)
      if (!pegou.ok) {
        // fecha o cartão antes de ver o andar (uma pasta em uso não sai)
        await d.fecharCartao(inicial.espacoId, cartao).catch(() => undefined)
        return falhar(`não consegui pôr a tarefa em Fazendo: ${pegou.erro}`, { cartao, ...(r.andarId ? { andarId: r.andarId } : {}), ...(r.pasta ? { pasta: r.pasta } : {}) })
      }
      // o decisor reaproveitado que o Auto abriu para outra tarefa continua sendo do Auto: fecha com a última que o usa
      const doAuto = (id: string): boolean => itens.some((o) => o.decisor?.cartao === id && o.decisor.abertoPeloAuto)
      const decisor = r.decisor ? { cartao: r.decisor.id, nome: r.decisor.nome, abertoPeloAuto: r.decisor.aberto || doAuto(r.decisor.id) } : undefined
      const rodando = aplicar(id, { tipo: 'abriu', cartao, andarId: r.andarId, pasta: r.pasta, decisor, origem })
      if (!rodando) {
        // o item saiu do ar (cancelado por fora) enquanto abria: não deixa o cartão órfão
        void d.fecharCartao(inicial.espacoId, cartao).catch(() => undefined)
        return
      }
      pendencias.set(id, { de: 'auto', para: cartao, desde: d.agora(), trabalhou: false, paradoDesde: 0 })
      // 5. o pedido, montado agora (relendo a tarefa); quem digita espera o agente ficar pronto, sem segurar a fila
      const t2 = d.tarefa(inicial.espacoId, inicial.numero) ?? t
      const lugar = rodando.onde === 'andar' ? ({ onde: 'andar', ramo: r.ramo ?? `auto-${rodando.numero}`, pasta: r.pasta ?? '' } as const) : ({ onde: 'espaco', pasta: r.pasta ?? d.pastaDoEspaco(rodando.espacoId) } as const)
      const texto = textoDoPedidoAuto(t2.tarefa, t2.tarefa.comentarios, t2.colunas, lugar, decisor ? { nome: decisor.nome } : undefined)
      void digitar(rodando, cartao, texto)
    } catch (e) {
      await falhar(`erro ao começar: ${motivoDe(e)}`)
    }
  }

  async function digitar(item: ItemDoAuto, cartao: string, texto: string): Promise<void> {
    let fim: Awaited<ReturnType<DependenciasDoAuto['digitar']>>
    try {
      fim = await d.digitar(item, cartao, texto)
    } catch (e) {
      fim = 'sem-sessao'
      comentar(item, `Auto: não consegui digitar o pedido (${motivoDe(e)}).`)
    }
    const atual = itens.find((i) => i.id === item.id)
    if (!atual || atual.status !== 'rodando') return
    if (fim === 'saiu' || fim === 'incerto') return
    if (fim === 'ficou') {
      // o pedido está escrito no campo, mas não saiu: é do usuário apertar Enter
      pedidoNaoEnviado.add(item.id)
      const r = aplicar(item.id, { tipo: 'atencao', atencao: 'pergunta' })
      comentar(item, 'Auto: o pedido ficou escrito no campo do agente e não foi enviado; aperte Enter no cartão.')
      if (r) chamar(r, 'pergunta')
      return
    }
    const erro = fim === 'nao-pronto' ? 'o agente não ficou pronto: o pedido NÃO foi digitado (veja o cartão)' : 'o cartão do agente fechou antes de receber o pedido'
    const f = aplicar(item.id, { tipo: 'encerrou', erro, em: d.agora() })
    if (f) {
      chamar(f, 'erro')
      await recuperar(f, erro)
      await depoisDeTerminar(f)
    }
  }

  async function pump(): Promise<void> {
    if (parada) return
    if (bombeando) {
      bombearDeNovo = true
      return
    }
    bombeando = true
    try {
      do {
        bombearDeNovo = false
        // um por vez: o andar novo e o cartão nascem em sequência (nunca dois ao mesmo tempo)
        for (let proximo = proximoDaFila(candidatos(), limite, pastaDe); proximo && !parada; proximo = proximoDaFila(candidatos(), limite, pastaDe)) {
          // guarda a pasta de agora: trocar a pasta do espaço não solta a que este agente está usando
          // (candidato de pasta do espaço tem a chave sabida: `candidatos` tirou os outros)
          if (proximo.onde === 'espaco') pastaDoInicio.set(proximo.id, pastaDe(proximo)!)
          const comecando = aplicar(proximo.id, { tipo: 'comecar', em: d.agora() })
          if (!comecando) break
          await comecar(comecando)
        }
      } while (bombearDeNovo)
    } finally {
      bombeando = false
    }
  }

  // ---------- o fim ----------

  /** Comenta e leva para Revisão. Devolve o aviso (kanban sem revisão, ou falha): a tarefa fica onde estava, e o item termina. */
  function levarParaRevisao(item: ItemDoAuto, comentario: string): string | undefined {
    try {
      const m = d.moverParaRevisao(item, comentario)
      if (m.ok) return m.aviso
      comentar(item, comentario)
      return `a tarefa não foi para Revisão: ${m.erro}`
    } catch (e) {
      comentar(item, comentario)
      return `a tarefa não foi para Revisão: ${motivoDe(e)}`
    }
  }

  async function receberEntrega(item: ItemDoAuto, texto: string, extra?: { arquivo?: string }): Promise<ResultadoDoAuto> {
    const atual = itens.find((i) => i.id === item.id)
    if (!atual || atual.status !== 'rodando') return { ok: false, erro: 'esse item não está mais rodando no Auto' }
    // o comentário já vem pronto de quem recebeu o `ork entregar` (até 2 KB, citando o arquivo com a entrega inteira)
    const corpo = cortarBytes(String(texto ?? '').trim() || '(entrega vazia)', 2 * BYTES_DO_COMENTARIO_DE_ENTREGA)
    const aviso = levarParaRevisao(atual, `Entrega do Auto:
${corpo}`)
    const f = aplicar(atual.id, { tipo: 'entregou', em: d.agora(), ...(extra?.arquivo ? { entrega: extra.arquivo } : {}), ...(aviso ? { aviso } : {}) })
    if (!f) return { ok: false, erro: 'esse item não está mais rodando no Auto' }
    await depoisDeTerminar(f)
    return { ok: true, texto: `Entrega recebida: comentada na #${f.numero}${aviso ? ` (${aviso})` : ' e levada para Revisão'}.`, item: f }
  }

  function duvida(item: ItemDoAuto, texto: string): ResultadoDoAuto {
    const atual = itens.find((i) => i.id === item.id)
    if (!atual || atual.status !== 'rodando') return { ok: false, erro: 'esse item não está rodando no Auto' }
    const pergunta = String(texto ?? '').trim()
    if (!pergunta) return { ok: false, erro: 'escreva a dúvida: ork entregar --duvida "a pergunta"' }
    comentar(atual, `Dúvida para você: ${cortarBytes(pergunta, BYTES_DO_COMENTARIO_DE_ENTREGA)}`)
    const r = aplicar(atual.id, { tipo: 'atencao', atencao: 'duvida' })
    if (!r) return { ok: false, erro: 'esse item não está rodando no Auto' }
    chamar(r, 'duvida')
    return { ok: true, texto: `Dúvida registrada na #${r.numero}; a vaga ficou livre para a próxima da fila; quando você responder, ela volta a contar.`, item: r }
  }

  /** Uma rodada do vigia sobre um item rodando (decisão 5). */
  async function vigiarUm(item: ItemDoAuto): Promise<void> {
    const cartao = item.cartao
    if (!cartao) return
    const v = await d.vista(item)
    if (parada || v.reabrindo) return
    const agora = d.agora()
    const base = pendencias.get(item.id) ?? { de: 'auto', para: cartao, desde: agora, trabalhou: false, paradoDesde: 0 }
    const situacao: Situacao = v.existe ? v.situacao : 'encerrado'
    const r = decidirPendencia(base, situacao, agora, v.emSegundoPlano, v.fechadoDeProposito)
    pendencias.set(item.id, r.pendencia)
    const atual = itens.find((i) => i.id === item.id)
    if (!atual || atual.status !== 'rodando') return
    if (r.descartar || r.avisar === 'encerrou') {
      const erro = r.descartar ? 'o cartão foi fechado antes do fim' : 'o terminal fechou antes do fim'
      const f = aplicar(atual.id, { tipo: 'encerrou', erro, em: agora })
      if (f) {
        chamar(f, 'erro')
        await recuperar(f, erro)
        await depoisDeTerminar(f)
      }
      return
    }
    if (situacao === 'trabalhando') {
      // trabalhando: o pedido (se estava no campo) saiu, e a espera do decisor acabou
      pedidoNaoEnviado.delete(atual.id)
      esperaDoDecisor.delete(atual.id)
    }
    if (atual.atencao === 'duvida') {
      // dúvida: o agente para de propósito e espera VOCÊ. Logo depois do `--duvida` ele ainda pode estar "trabalhando"
      // (fechando o turno): só vale a resposta depois de visto parado. Parado nunca é "parou sem entregar".
      if (situacao !== 'trabalhando') duvidaViuParar.add(atual.id)
      else if (duvidaViuParar.has(atual.id)) {
        duvidaViuParar.delete(atual.id)
        aplicar(atual.id, { tipo: 'voltou' })
      }
      return
    }
    if (situacao === 'trabalhando' && atual.atencao) {
      // o usuário respondeu (ou o comando de segundo plano acabou): o agente voltou a trabalhar
      aplicar(atual.id, { tipo: 'voltou' })
      return
    }
    // o pedido ainda está no campo (esperando o Enter do usuário): o agente está livre porque não recebeu nada
    if (r.avisar === 'parou' && pedidoNaoEnviado.has(atual.id)) {
      pendencias.set(atual.id, { ...r.pendencia, paradoDesde: 0 })
      return
    }
    // esperando o decisor (`ork pedir` que passou do tempo, ou o decisor ainda pensando): não é "parou", até a folga acabar
    if (r.avisar === 'parou' && v.esperandoDecisor) {
      const desde = esperaDoDecisor.get(atual.id) ?? agora
      esperaDoDecisor.set(atual.id, desde)
      if (agora - desde < ESPERA_MAX_DO_DECISOR) {
        pendencias.set(atual.id, { ...r.pendencia, paradoDesde: 0 })
        return
      }
    } else if (!v.esperandoDecisor) esperaDoDecisor.delete(atual.id)
    if (r.avisar === 'parou') {
      const aviso = levarParaRevisao(atual, 'Auto: o agente parou sem mandar `ork entregar`. A tarefa foi para Revisão como ficou; confira a tela do cartão.')
      const f = aplicar(atual.id, { tipo: 'parou', em: agora, ...(aviso ? { aviso } : {}) })
      if (f) await depoisDeTerminar(f)
      return
    }
    if (r.avisar === 'pergunta' && atual.atencao !== 'pergunta') {
      const f = aplicar(atual.id, { tipo: 'atencao', atencao: 'pergunta' })
      if (f) chamar(f, 'pergunta')
      return
    }
    if (r.avisar === 'segundo-plano' && !atual.atencao) {
      const f = aplicar(atual.id, { tipo: 'atencao', atencao: 'segundo-plano' })
      if (f) chamar(f, 'segundo-plano')
    }
  }

  async function vigiar(): Promise<void> {
    if (parada || vigiando) return
    vigiando = true
    try {
      // link ou junção podem ter mudado de alvo: relê sem esperar (o guardado vale até a resposta chegar)
      for (const espaco of espacosNaEspera()) resolverPasta(espaco)
      await limparPendentes()
      for (const item of itens.filter((i) => i.status === 'rodando')) {
        try {
          await vigiarUm(item)
        } catch {
          /* um cartão estranho não derruba o vigia dos outros */
        }
      }
    } finally {
      vigiando = false
    }
  }

  return {
    estado(espacoId) {
      const doEspaco = itens.filter((i) => i.espacoId === espacoId)
      const abertosDoEspaco = doEspaco.filter((i) => i.status === 'fila' || i.status === 'comecando' || i.status === 'rodando')
      const terminados = doEspaco.filter((i) => !abertosDoEspaco.includes(i))
      const esperando = esperandoAPasta(itens, pastaDe).filter((i) => i.espacoId === espacoId)
      return { limite, emUso: emUso(itens), itens: [...abertosDoEspaco, ...terminados], ...(esperando.length ? { esperandoPasta: esperando.map((i) => i.id) } : {}) }
    },
    porNaFila,
    porVarias,
    tirarLote,
    tirarDaFila,
    definirLimite,
    dispensar,
    itemDoCartao: (cartao) => parada ? undefined : itens.find((i) => i.cartao === cartao && (i.status === 'rodando' || i.status === 'comecando')),
    tarefaRodando: (espacoId, numero) => itens.some((i) => i.espacoId === espacoId && i.numero === numero && (i.status === 'comecando' || i.status === 'rodando')),
    tirarTarefaApagada(espacoId, numero) {
      const item = itens.find((i) => i.espacoId === espacoId && i.numero === numero && i.status === 'fila')
      if (!item) return false
      retirar([item])
      salvar()
      avisarMudou(espacoId)
      return true
    },
    prontasDesde: (desde) => itens.filter((i) => i.status === 'feito' && (i.termino ?? 0) >= desde).length,
    abertos: () => itens.filter((i) => i.status === 'fila' || i.status === 'comecando' || i.status === 'rodando').length,
    receberEntrega,
    duvida,
    marcarPergunta(itemId, perguntando) {
      const atual = itens.find((i) => i.id === itemId)
      if (!atual || atual.status !== 'rodando') return
      if (perguntando && !atual.atencao) {
        const f = aplicar(itemId, { tipo: 'atencao', atencao: 'pergunta' })
        if (f) chamar(f, 'pergunta')
      } else if (!perguntando && atual.atencao === 'pergunta') aplicar(itemId, { tipo: 'voltou' })
    },
    pump,
    vigiar,
    iniciar() {
      parada = false
      const bruto = d.lerArquivo()
      const lido = carregar(bruto, d.agora())
      limite = lido.limite
      itens = lido.itens
      // o que rodava quando o app fechou virou erro: a tarefa volta à coluna de origem e o andar vazio sai (se o espaço abrir)
      const rodavam = new Set(idsQueRodavam(bruto))
      limpezasPendentes = []
      // o que rodava virou erro na carga: grava já, para não depender de nenhuma outra mudança
      salvar()
      for (const espaco of new Set(itens.map((i) => i.espacoId))) avisarMudou(espaco)
      for (const i of itens) if (rodavam.has(i.id) && i.status === 'erro') void recuperar(i, i.erro ?? 'o Orkester fechou com a tarefa rodando')
      pararVigia?.()
      pararVigia = d.repetir(() => {
        void vigiar()
        void pump()
      }, PASSO_DO_VIGIA)
      void pump()
    },
    parar() {
      parada = true
      pararVigia?.()
      pararVigia = null
    }
  }
}
