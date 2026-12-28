import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { NOME_DO_SHELL, type Agente } from '../shared/modelo'
import type { Esforco } from '../shared/modelos'
import { MAX_FICHAS, lerFicha, type FichaDeCatalogo } from '../shared/catalogo'
import type { PedidoNoQuadro } from '../shared/quadro/agente'
import { recusaDaPassagem } from '../shared/quadro/transformacoes'
import { comSecaoFora, recusaDeQuemEstaFora, secaoForaDoQuadro, type CartaoFora } from '../shared/quadro/fora'
import { PASTA_DADOS, confirmarPastaDeRede, criarEspacoDoAgente, resumosDosEspacos } from './dados'
import { arquivoAcompanhado } from './codigo'
import { rodarGitDoAgente } from './verbosGit'
import { AJUDA } from './manual'
import { acaoDoKanban, conferirTarefa, PERMISSOES_DO_KANBAN, porNaTarefa, rodarKanban } from './kanban'
import type { Tarefa } from '../shared/kanban'
import * as kanbanAuto from './kanbanAuto'
import { BYTES_DO_COMENTARIO_DE_ENTREGA, ERRO_AGENTE_NO_AUTO, PERMISSOES_DO_AUTO, AGENTES_DO_AUTO, nomeDoArquivoDeEntrega } from '../shared/kanbanAuto'
import { ESFORCOS } from '../shared/modelos'
import { sistema } from './so/index'
import { entregarNoAuto, filaSegura, recusaDeTecla, rodarKanbanAuto, type DepsDoAuto } from './kanbanAutoVerbos'
import { responderAPagina } from './paginas'
import { servicoDeFluxos } from './fluxos'
import { rodarFluxo } from './fluxos/verbos'
import { conferirModelo, lerModelos, modeloDasOpcoes, textoDoModelo, textoDosModelos } from './modelos'
import { verboPorNome, type NomeDeVerbo } from './verbos'
import { cordasDoEspaco, encerrarAgora, fechadoDeProposito, marcarFechamento, escreverNoProcesso, esperarSessao, sessaoPorId, sessoesCriadasPor, sessoesDoEspaco, telaDe, type Sessao } from './terminais'
import { esperar, janelaDoEspaco, abrirJanelaPronta, pedirAJanela } from './quadroDoAgente'
import { abertoDepoisDoPrazo, fecharPelaJanela, pedidoQuandoPronto, prontoDepoisDaPergunta, quemAbriuAgora, PRAZO_DA_PERGUNTA_DA_ABERTURA, type DepoisDoAbrir } from './respostaDaJanela'
import { TEXTO_DO_PEDIDO_NO_CAMPO, linhaDaCaixa, textoDaLargada } from './caixa'
import { telaDeAbertura } from './envio'
import { chatDe, emModoChat, lerMotorPedido, lerQuandoTrocar, planoDeTeclasNoChat, recusaDeMotor, textoDaTroca, trocadorDeMotor } from './chatDoCartao'
import { situacao, contextoRestante, textoDoContexto, aguardarFim, aguardarPronto, recusarSeEmPergunta, digitarPedido, avisoDeEnvio, registrar, caixa, porNaCaixa, textoNaFila, quemRecebeDe, ligadosA, acharEntre, tempoDe, resultado, contaSessoes, descendentesDe, transferirSessoes, passarPapel, seguradoNaConta, quandoAContaLiberar, reservarParaOPrimeiroPedido, soltarPrimeiroPedido, motivoParaOPrimeiroPedido } from './espera'

/**
 * A pasta que o agente pediu em `--pasta`, resolvida **a partir da pasta dele**.
 *
 * Antes era usada como veio, e um `--pasta mural` era procurado na pasta do app — não na do agente. Ele
 * recusou quatro vezes com "a pasta não existe: mural", com a pasta existindo ao lado de quem pediu
 * (visto em 10/11/2026). O agente trabalha dentro de uma pasta; caminho relativo dele é relativo a ela.
 */
function pastaPedida(eu: Sessao, pedida: unknown): string | undefined {
  if (typeof pedida !== 'string' || !pedida.trim()) return undefined
  const caminho = resolve(eu.espec.pasta, pedida.trim())
  if (!existsSync(caminho) || !statSync(caminho).isDirectory()) {
    throw new Error(`a pasta não existe: ${pedida} (procurei em ${caminho})`)
  }
  return caminho
}

/**
 * O `--tarefa N` do `ork abrir`/`ork pedir` (1.9.5, S5), conferido ANTES de abrir ou pedir: a tarefa é do kanban do
 * espaço de quem delega, e quem recebe precisa estar nesse espaço e não ser shell. Erro = nada abre, nada é pedido.
 */
function tarefaPedida(eu: Sessao, espacoDoAlvo: string, agente: Agente | null | undefined, valor: unknown): Tarefa | null {
  if (valor === undefined) return null
  if (espacoDoAlvo !== eu.espacoId) {
    throw new Error('--tarefa é do kanban do seu espaço, e esse agente fica em outro espaço; nada foi aberto nem pedido (tire o --tarefa)')
  }
  if (agente === 'shell') throw new Error('shell não entra em tarefa (só Claude ou Codex); nada foi aberto nem pedido (tire o --tarefa)')
  return conferirTarefa(eu.espacoId, valor)
}

const TECLAS: Record<string, string> = {
  enter: '\r',
  esc: '\x1b',
  tab: '\t',
  'shift-tab': '\x1b[Z',
  cima: '\x1b[A',
  up: '\x1b[A',
  baixo: '\x1b[B',
  down: '\x1b[B',
  direita: '\x1b[C',
  right: '\x1b[C',
  esquerda: '\x1b[D',
  left: '\x1b[D',
  'ctrl-c': '\x03',
  'ctrl-d': '\x04',
  backspace: '\x7f',
  espaco: ' ',
  space: ' '
}

/** O erro de `ork teclas X foo`: lista as teclas válidas (ORK-13). */
export const erroDeTecla = (t: string): string => `tecla desconhecida: ${t}. Válidas: ${Object.keys(TECLAS).join(', ')}, ou uma letra/símbolo solto`

/**
 * Confere e troca o modelo/esforço de um cartão vivo (agente ou usuário): formato e enum (erro claro), agente livre
 * (trocar reabre o processo, e reabrir no meio de um trabalho o perderia), e só então pede à janela. Devolve o texto.
 */
export async function trocarModeloDe(
  alvo: Sessao,
  modeloPedido: string | undefined,
  opcoes: Record<string, string | number | true>,
  enviar: (modelo: string | undefined, esforco: Esforco | undefined) => Promise<{ ok: true; texto?: string } | { ok: false; erro: string }>
): Promise<string> {
  if (alvo.espec.agente === 'shell') throw new Error(`"${alvo.espec.nome}" é um shell: não tem modelo nem esforço`)
  const { modelo, esforco } = modeloDasOpcoes({ ...(modeloPedido ? { modelo: modeloPedido } : {}), ...(opcoes.esforco !== undefined ? { esforco: opcoes.esforco } : {}) }, alvo.espec.agente)
  if (modelo === undefined && esforco === undefined) throw new Error('diga o modelo, o esforço ou os dois: ork modelo <cartão> <modelo> [--esforco nível]')
  const livre = await situacao(alvo)
  if (livre !== 'livre') throw new Error(`"${alvo.espec.nome}" não está livre (${livre}); trocar reabre o processo e perderia o que ele está fazendo. Espere ele terminar.`)
  await abrirJanelaPronta(alvo.espacoId)
  const r = await enviar(modelo, esforco)
  if (!r.ok) throw new Error(r.erro)
  const aviso = conferirModelo(alvo.espec.agente, modelo, esforco, lerModelos()).aviso
  return `${r.texto ?? 'Pronto.'}${aviso ? ` Aviso: ${aviso}.` : ''}`
}

export function agenteDe(texto: string | undefined): Agente | null {
  const t = (texto ?? '').toLowerCase()
  if (t === 'claude') return 'claude'
  if (t === 'codex') return 'codex'
  if (t === 'shell' || t === 'powershell') return 'shell'
  return null
}

/** O MSYS do Git Bash troca `/context` por `.../Programs/Git/context` antes de chamar o ork. */
export function desfazerConversaoDoGitBash(texto: string): string {
  const achou = texto.match(/^(?:[A-Za-z]:)?(?:[\\/][^\\/\r\n]+)*[\\/]Programs[\\/]Git[\\/]([^\\/\s]+)$/i)
  return achou ? `/${achou[1]}` : texto
}

export function espacoPorNome(nome: string | undefined) {
  if (!nome?.trim()) throw new Error('diga o nome do espaço (veja `ork espacos`)')
  const procurado = nome.trim().toLocaleLowerCase('pt-BR')
  const achados = resumosDosEspacos().filter((e) => e.nome.trim().toLocaleLowerCase('pt-BR') === procurado)
  if (achados.length === 1) return achados[0]
  if (achados.length > 1) throw new Error(`há mais de um espaço chamado "${nome}"; renomeie um deles pelo quadro`)
  throw new Error(`não existe espaço chamado "${nome}". Veja ork espacos.`)
}

export interface Pedido {
  cracha?: unknown
  /** Chave de usuário: um cliente MCP falando pelo cano (ver shared/chaves.ts). */
  chave?: unknown
  /**
   * 1.9.15 (A0 → E-back): o crachá do terminal em que o cliente MCP roda (`ORK_CRACHA`), mandado JUNTO com a `chave`
   * pelo `rodar` de mcp/orkester.ts. Não dá poder de agente (quem age continua sendo o usuário da chave): só serve para o
   * portão de "Pede aprovação" (main/aprovacao.ts) segurar `abrir_cartao`/`subir_partitura` pedidos de dentro de um time.
   */
  origem?: unknown
  comando?: unknown
  posicionais?: unknown
  opcoes?: unknown
  texto?: unknown
}

/** A fila do Auto (1.9.11, Frente C) e o que a Frente C precisa dela; a lógica está em `kanbanAutoVerbos.ts`, com prova. */
export function depsDoAuto(): DepsDoAuto {
  return {
    fila: filaSegura(kanbanAuto, (aviso) => console.warn(`[kanban-auto] ${aviso}`)),
    erroAgente: ERRO_AGENTE_NO_AUTO,
    bytesDoComentario: BYTES_DO_COMENTARIO_DE_ENTREGA,
    permissoes: PERMISSOES_DO_AUTO,
    esforcos: ESFORCOS,
    agentes: AGENTES_DO_AUTO,
    // a entrega inteira, para o comentário (até 2 KB) poder citá-la: ~/.orkester/auto/<item>-entrega.md
    gravarEntrega: (item, texto) => {
      const pasta = join(PASTA_DADOS, 'auto')
      mkdirSync(pasta, { recursive: true })
      const arquivo = join(pasta, nomeDoArquivoDeEntrega(item.id))
      writeFileSync(arquivo, texto, 'utf8')
      return arquivo
    }
  }
}

/** A1: `caixa: N recados (…)` do cartão, ou nada se a caixa está vazia. `antes` só vai quando há linha. */
/** ` · chat` na linha de um cartão em modo chat (1.9.13); terminal não ganha marca (a saída de sempre não muda). */
export const marcaDoMotor = (s: Sessao): string => (emModoChat(s.espec) ? ' · chat' : '')

/** 1.9.14: o cartão está numa conversa fora do quadro (plano `fora`, só no Chat). */
const marcaDeFora = (s: Sessao): string => (s.espec.fora ? ' · fora do quadro' : '')

/** A seção "Fora do quadro" do `ork quadro` e do MCP `quadro`: as conversas do espaço que estão no plano `fora`. */
export function foraDoQuadroDe(espacoId: string, euId?: string): string {
  const fora: CartaoFora[] = sessoesDoEspaco(espacoId)
    .filter((s) => s.espec.fora)
    .map((s) => ({ id: s.id, nome: s.espec.nome, agente: s.espec.agente, motor: emModoChat(s.espec) ? 'chat' : undefined, funcao: s.espec.funcao }))
  return secaoForaDoQuadro(fora, euId)
}

const linhaNaCaixa = (s: Sessao, antes: string): string => {
  const l = linhaDaCaixa(caixa.naCaixa(s.id), Date.now())
  return l ? `${antes}${l}` : ''
}

export interface ResultadoDoComando {
  saida: string
  /** Só é executado depois que a resposta saiu pelo pipe do próprio terminal. */
  sair?: Sessao[]
}

interface ContextoDoVerbo {
  eu: Sessao
  pos: string[]
  opcoes: Record<string, string | number | true>
  texto: string
  cancelado: () => boolean
}

type HandlerDoVerbo = (ctx: ContextoDoVerbo) => Promise<ResultadoDoComando>

/** Opção numérica já validada pelo registro (faixa inclusive); ausente fica indefinida. */
const comoNumero = (valor: string | number | true | undefined): number | undefined => (typeof valor === 'number' ? valor : undefined)

/** Leva ao quadro o que o agente pediu. A janela dona do espaço é que aplica, e registra no desfazer. */
async function mexerNoQuadro(eu: Sessao, pedido: Omit<PedidoNoQuadro, 'eu' | 'onde'>): Promise<ResultadoDoComando> {
  await abrirJanelaPronta(eu.espacoId)
  const r = await pedirAJanela({ tipo: 'quadro', espacoId: eu.espacoId, id: eu.id, pedido })
  if (!r.ok) throw new Error(r.erro)
  return { saida: r.texto ?? 'Pronto.' }
}

/**
 * O 1º pedido que ficou guardado, digitado fora da fila do cartão (nela ele ficaria atrás dos recados que chegaram
 * antes), com o mesmo cuidado da caixa: só com o cartão livre e o usuário sem escrever.
 */
async function digitarGuardado(eu: Sessao, novo: Sessao, pedido: string): Promise<void> {
  const vivo = (): boolean => sessaoPorId(novo.id) === novo
  try {
    let motivo = await motivoParaOPrimeiroPedido(novo)
    for (; vivo() && motivo && motivo !== 'encerrado'; motivo = await motivoParaOPrimeiroPedido(novo)) await esperar(500)
    let quem = donoAgora(eu, novo)
    let envio: Awaited<ReturnType<typeof digitarPedido>> | null = null
    if (vivo() && !motivo) {
      // a entrega passa a ser esperada antes de digitar (o envio pode demorar): um `ork passar` no meio a leva junto
      caixa.abrirPendencia(quem.id, novo.id)
      envio = await digitarPedido(novo, pedido)
    }
    const pendencia = caixa.pendenciaDe(novo.id)
    quem = (pendencia && sessaoPorId(pendencia.de)) || donoAgora(eu, novo)
    soltarPrimeiroPedido(novo.id)
    // saiu: a pendência recomeça daqui (o que se viu com o cartão reservado não conta). Sem ela, a entrega já veio.
    if (envio === 'saiu' || envio === 'incerto') {
      if (pendencia) caixa.abrirPendencia(quem.id, novo.id)
      return void caixa.rodada()
    }
    caixa.fecharPendencia(novo.id)
    if (envio === 'ficou' && novo.espec.agente !== 'shell') {
      caixa.retomarDoCampo({ tipo: 'pedido', de: quem.id, deNome: quem.espec.nome, para: novo.id, texto: pedido })
    } else if (!fechadoDeProposito(novo.id)) {
      caixa.enfileirar({ tipo: 'aviso', de: null, deNome: 'Orkester', para: quem.id, texto: `O primeiro pedido para "${novo.espec.nome}" NÃO foi digitado. Veja com \`ork ver "${novo.espec.nome}"\` e mande com \`ork pedir\`.` })
    }
    void caixa.rodada()
  } catch (e) {
    console.error('[orkester] primeiro pedido guardado:', e)
    caixa.fecharPendencia(novo.id)
  } finally {
    soltarPrimeiroPedido(novo.id)
  }
}

/** `ork abrir` com a janela lenta (1.9.8, Q3): liga `abertoDepoisDoPrazo` (respostaDaJanela.ts, provado) ao app. */
function depoisDoAbrir(eu: Sessao, tarefa: number | undefined, texto: string): DepoisDoAbrir<Sessao> {
  return {
    sessao: (id) => esperarSessao(id, 5000),
    nome: (s) => s.espec.nome,
    // montado como no caminho normal: papel da função, linha da tarefa (se ele puder entrar nela), --pedido
    // (põe o cartão na tarefa mesmo sem pedido, como o caminho normal)
    pedido: (novo, papel) => {
      let linhaDaTarefa = ''
      if (tarefa !== undefined) {
        try {
          linhaDaTarefa = porNaTarefa(eu.espacoId, tarefa, novo.id, { id: eu.id, nome: eu.espec.nome }).linha
        } catch {
          // abre assim mesmo, como no caminho normal
        }
      }
      return papel || texto ? [papel, linhaDaTarefa, texto].filter(Boolean).join('\n\n') : ''
    },
    registrar: (novo, pedido) => registrar(eu, novo, 'abrir', pedido),
    // atravessa perguntas da abertura (1.9.9, U-obs2): respondida a pergunta, o pedido ainda vai. A2: presa ao processo
    // do começo (a geração); trocar o agente do cartão acaba a espera, e o pedido do agente antigo não vai ao novo
    pronto: async (novo) => {
      // 2.0: cartão que espera a troca de conta: a geração só vale depois de ele abrir, o agente vale desde já
      const agente = novo.espec.agente
      reservarParaOPrimeiroPedido(novo)
      await quandoAContaLiberar(novo)
      if (novo.espec.agente !== agente) return 'trocado'
      const geracao = novo.geracao
      return prontoDepoisDaPergunta(() => aguardarPronto(novo, 90_000, () => false), {
        prazoMs: PRAZO_DA_PERGUNTA_DA_ABERTURA,
        agora: Date.now,
        esperar,
        mesmoProcesso: () => novo.geracao === geracao
      })
    },
    // A1: quem abriu é resolvido agora, não no começo da espera (um `ork passar` nela muda o dono do cartão)
    enfileirarPedido: (novo, pedido) => {
      void digitarGuardado(eu, novo, pedido)
    },
    avisar: (aviso, novo) => {
      if (novo) soltarPrimeiroPedido(novo.id)
      caixa.enfileirar({ tipo: 'aviso', de: null, deNome: 'Orkester', para: donoAgora(eu, novo).id, texto: aviso })
    },
    fechadoDeProposito: (novo) => {
      const fechado = fechadoDeProposito(novo.id)
      if (fechado) soltarPrimeiroPedido(novo.id)
      return fechado
    },
    rodada: () => void caixa.rodada()
  }
}

/** Quem responde agora pelo cartão `novo`, que `eu` abriu (1.9.9, A1; a regra é `quemAbriuAgora`). Sem `novo`: `eu`. */
function donoAgora(eu: Sessao, novo: Sessao | undefined): Sessao {
  if (!novo) return eu
  const id = quemAbriuAgora({ abriu: eu.id, cartao: novo.id, dono: novo.espec.criadoPor, existe: (x) => !!sessaoPorId(x) })
  return sessaoPorId(id) ?? eu
}

/**
 * Um handler por verbo, com o nome vindo do registro: o `Record<NomeDeVerbo, …>` não compila se um verbo novo
 * entrar em `verbos.ts` e ninguém escrever o corpo dele. Argumentos e opções já chegam validados.
 */
export const HANDLERS: Record<NomeDeVerbo, HandlerDoVerbo> = {
  // `ork ajuda fluxo`: só o bloco daquele comando (F12; antes saía com erro por "argumento a mais")
  ajuda: async ({ pos }) => {
    if (!pos[0]) return { saida: AJUDA }
    const verbo = verboPorNome(pos[0])
    if (!verbo) throw new Error(`comando desconhecido: ${pos[0]}. Veja \`ork ajuda\`.`)
    return { saida: verbo.ajuda || AJUDA }
  },

  espacos: async ({ eu }) => {
    const linhas = resumosDosEspacos().map((espaco) => {
      const meu = espaco.id === eu.espacoId ? ' · seu espaço' : ''
      return `${meu ? '*' : ' '} "${espaco.nome}" · ${janelaDoEspaco(espaco.id) ? 'janela aberta' : 'sem janela'} · ${espaco.terminais} terminais${meu}`
    })
    return { saida: linhas.join('\n') || 'Não há espaços.' }
  },

  janela: async ({ eu, pos, opcoes }) => {
    if (opcoes.novo) {
      const nome = typeof opcoes.novo === 'string' ? opcoes.novo.trim() : ''
      if (!nome) throw new Error('diga o nome: ork janela --novo "Nome" [--pasta P]')
      // C-d1: pasta de rede pergunta no app ANTES do existsSync (só olhar o caminho já conecta ao outro computador)
      const pedida = typeof opcoes.pasta === 'string' ? opcoes.pasta.trim() : ''
      if (pedida && !(await confirmarPastaDeRede(null, pedida, 'Quem pediu foi um agente (ork janela --novo). Se cancelar, o espaço não é criado.'))) {
        throw new Error('a pasta está na rede e o usuário não confirmou no app: nada foi criado')
      }
      const pasta = pastaPedida(eu, opcoes.pasta) ?? eu.espec.pasta
      if (!(existsSync(pasta) && statSync(pasta).isDirectory())) throw new Error(`a pasta não existe: ${pasta}`)
      const espaco = await criarEspacoDoAgente(nome, pasta)
      await abrirJanelaPronta(espaco.id)
      return { saida: `Criei o espaço "${espaco.nome}" e abri uma janela nele.` }
    }
    if (opcoes.pasta) throw new Error('`--pasta` só vale com `ork janela --novo "Nome"`')
    const espaco = espacoPorNome(pos[0])
    const { jaEstavaAberta } = await abrirJanelaPronta(espaco.id)
    return {
      saida: jaEstavaAberta
        ? `O espaço "${espaco.nome}" já estava aberto; trouxe a janela para a frente.`
        : `Abri uma janela no espaço "${espaco.nome}".`
    }
  },

  quem: async ({ eu }) => {
    const ligados = ligadosA(eu)
    const linhas = await Promise.all(
      ligados.map(
        async (s) =>
          `  "${s.espec.nome}" · ${s.espec.agente}${marcaDoMotor(s)}${marcaDeFora(s)}${s.espec.funcao ? ` · função ${s.espec.funcao}` : ''} · ${await situacao(s)} · ${textoDoContexto(await contextoRestante(s))}${
            s.espec.criadoPor === eu.id ? ' · aberto por você' : ''
          }${linhaNaCaixa(s, '\n    ')}`
      )
    )
    const filhos = sessoesCriadasPor(eu.id).length
    return {
      saida: [
        `Você é "${eu.espec.nome}" (${eu.espec.agente}${marcaDoMotor(eu)}${marcaDeFora(eu)})${eu.espec.funcao ? ` · função ${eu.espec.funcao}` : ''} · pasta ${eu.espec.pasta} · ${textoDoContexto(await contextoRestante(eu))}`,
        ...(linhaNaCaixa(eu, '') ? [`Sua ${linhaNaCaixa(eu, '')}`] : []),
        'Ligados a você:',
        ...(linhas.length ? linhas : ['  ninguém (o usuário liga cartões com uma corda; quem você abre continua acessível mesmo em outro espaço)']),
        `Você abriu ${contaSessoes(filhos)}.`
      ].join('\n')
    }
  },

  orcamento: async ({ eu, cancelado }) => ({ saida: textoDoContexto(await contextoRestante(eu, true, cancelado)) }),

  abrir: async ({ eu, pos, opcoes, texto, cancelado }) => {
    // o agente deixou de ser obrigatório na 1.2.5: com `--funcao`, quem diz o motor (e o nível) é o
    // preset da função. Dito à toa, continua valendo e mandando.
    const agente = agenteDe(pos[0])
    const funcaoPedida = typeof opcoes.funcao === 'string' ? opcoes.funcao.trim() : ''
    if (pos[0] && !agente) throw new Error(`não existe o agente "${pos[0]}"; use claude, codex ou shell`)
    if (!agente && !funcaoPedida && !opcoes.preset) {
      throw new Error('diga qual agente: ork abrir claude|codex|shell, ou use --funcao "Papel"')
    }
    const pasta = pastaPedida(eu, opcoes.pasta)
    const { modelo, esforco } = modeloDasOpcoes(opcoes, agente ?? undefined)
    const nome = typeof opcoes.nome === 'string' ? opcoes.nome.trim().slice(0, 80) || undefined : undefined
    const preset = typeof opcoes.preset === 'string' ? opcoes.preset.trim() || undefined : undefined
    const funcao = typeof opcoes.funcao === 'string' ? opcoes.funcao.trim() || undefined : undefined
    // o primeiro pedido pode vir do --pedido, da função, ou dos dois
    let pedidoInicial = texto
    const espaco = typeof opcoes.espaco === 'string' ? espacoPorNome(opcoes.espaco) : { id: eu.espacoId, nome: '' }
    const tarefa = tarefaPedida(eu, espaco.id, agente, opcoes.tarefa)
    let novo: Sessao | undefined
    let avisoDaJanela: string | undefined
    let papel = ''
    {
      await abrirJanelaPronta(espaco.id)
      const r = await pedirAJanela(
        { tipo: 'abrir', espacoId: espaco.id, criador: eu.id, agente: agente ?? undefined, preset, nome, pasta, funcao, modelo, esforco, ...(opcoes.fora === true ? { fora: true } : {}) },
        {
          depois: (atrasada) =>
            void abertoDepoisDoPrazo(atrasada, depoisDoAbrir(eu, tarefa?.numero, texto)).catch((e) => console.error('[orkester] ork abrir depois do prazo:', e))
        }
      )
      // janela lenta (1.9.8, Q3): ela ainda vai abrir o cartão, e o pedido entra na fila dele (`abertoDepoisDoPrazo`)
      if (!r.ok && 'semResposta' in r) {
        const comPedido = !!(texto || funcao || preset)
        return {
          saida:
            'A janela do app está lenta e não respondeu no prazo, mas o pedido de abrir foi feito: o cartão vai abrir' +
            (comPedido
              ? ', e o primeiro pedido entra na fila dele quando ele ficar pronto (quem abriu passa a esperar a entrega).'
              : '; mande o primeiro pedido com `ork pedir` quando ele aparecer.') +
            ' Não repita o `ork abrir`; se não abrir, o Orkester avisa você. Confira com `ork quadro`.'
        }
      }
      if (!r.ok) throw new Error(r.erro)
      avisoDaJanela = r.aviso
      papel = r.texto ?? ''
      novo = r.id ? await esperarSessao(r.id, 5000) : undefined
    }
    if (!novo) throw new Error('o cartão foi criado, mas o processo não abriu')
    // daqui até o 1º pedido sair, nenhum recado é digitado no cartão novo (nem o aviso da tarefa logo abaixo)
    if (papel || pedidoInicial) reservarParaOPrimeiroPedido(novo)
    // --tarefa: o cartão já existe; se ele não puder entrar (ex.: a função abriu um shell), abre assim mesmo e avisa
    let linhaDaTarefa = ''
    let naTarefa = ''
    if (tarefa) {
      try {
        const r = porNaTarefa(eu.espacoId, tarefa.numero, novo.id, { id: eu.id, nome: eu.espec.nome })
        linhaDaTarefa = r.linha
        naTarefa = ` ${r.texto}`
      } catch (e) {
        naTarefa = ` Não entrou na #${tarefa.numero}: ${e instanceof Error ? e.message : String(e)}.`
      }
    }
    // o prompt da função é o primeiro pedido; com --pedido junto, a função vem antes e o pedido depois; com
    // --tarefa, a linha da tarefa entre os dois. Só a linha da tarefa, sem papel nem pedido, não vira pedido.
    if (papel || pedidoInicial) pedidoInicial = [papel, linhaDaTarefa, pedidoInicial].filter(Boolean).join('\n\n')
    registrar(eu, novo, 'abrir', pedidoInicial)
    const avisoDoModelo =
      [conferirModelo(novo.espec.agente, novo.espec.modelo, novo.espec.esforco, lerModelos()).aviso, avisoDaJanela].filter(Boolean).join('; ') || undefined
    const aberto =
      (novo.espacoId === eu.espacoId
        ? `Abri "${novo.espec.nome}" (${agente}), ligado a você.`
        : `Abri "${novo.espec.nome}" (${agente}) no espaço "${espaco.nome}"; você pode falar com ele porque o abriu.`) +
      textoDoModelo(novo.espec.modelo, novo.espec.esforco, avisoDoModelo) +
      (novo.espec.fora ? ' Ele está numa conversa fora do quadro (só no Chat), sem lugar nem corda no quadro.' : '') +
      naTarefa
    if (!pedidoInicial) return { saida: `${aberto} Mande o primeiro pedido com: ork pedir "${novo.espec.nome}" "…"` }
    const comecouEsperar = Date.now()
    // 2.0: com a conta trocando, quem abriu NÃO espera aqui (a troca pode estar esperando justamente ele terminar)
    const guardarParaDepois = (): { saida: string } => {
      reservarParaOPrimeiroPedido(novo, pedidoInicial, eu)
      const depois = depoisDoAbrir(eu, tarefa?.numero, texto)
      void pedidoQuandoPronto(novo, pedidoInicial, depois, 'abriu durante a troca de conta')
      return {
        saida: `${aberto}\nA conta do Claude está sendo trocada: o primeiro pedido ficou guardado e é digitado uma vez quando o cartão abrir. NÃO mande de novo e não espere aqui: termine a sua vez.`
      }
    }
    if (seguradoNaConta(novo)) return guardarParaDepois()
    const pronto = await aguardarPronto(novo, 90_000, () => cancelado() || seguradoNaConta(novo))
    if (seguradoNaConta(novo)) return guardarParaDepois()
    if (pronto === 'confirmar') {
      // 1.9.9 (U-obs2): numa pergunta, o primeiro pedido NÃO é descartado. Ele fica guardado e entra na fila do cartão
      // quando a pergunta for respondida (a mesma espera da janela lenta, que atravessa perguntas); se não der, quem
      // abriu recebe aviso. Antes ele só era citado nesta saída e sumia: o Maestro respondeu e o cartão ficou vazio.
      // (A4: `pedidoQuandoPronto` não lança; o `.catch` é só a rede de baixo, para nunca haver rejeição sem dono)
      void pedidoQuandoPronto(novo, pedidoInicial, depoisDoAbrir(eu, tarefa?.numero, texto), 'abriu parado numa pergunta').catch((e) =>
        console.error('[orkester] primeiro pedido guardado:', e)
      )
      const tela = await telaDe(novo, 30)
      // tela de abertura reconhecida pelo nome (1.9.8): diz qual é e como sair dela, com o nome do cartão
      const abertura = telaDeAbertura(tela)
      const resolver = abertura
        ? `Ele abriu em ${abertura.nome}. Para seguir, ${abertura.comoResolver.replaceAll('<nome>', novo.espec.nome)}.`
        : 'Ele parou numa pergunta (confiar na pasta? servidores MCP? atualização?): responda com `ork teclas` se for seguro, ou pergunte ao usuário.'
      const guardado =
        `O pedido ainda NÃO foi digitado (nada foi colado), mas ficou guardado: entra sozinho assim que a pergunta for respondida ` +
        `(até ${PRAZO_DA_PERGUNTA_DA_ABERTURA / 60_000} min). NÃO mande de novo com \`ork pedir\`. Se não der para entregar, o Orkester avisa você.`
      return { saida: `${aberto}\n${resolver}\n${guardado}\nTela agora:\n${tela}` }
    }
    if (pronto !== 'pronto') {
      const motivo = {
        desconhecido:
          'Ele parou numa tela que eu não sei ler (um aviso, um menu, uma versão nova do agente). O pedido NÃO foi enviado, de propósito: digitar em cima do que não reconheço já perdeu pedido antes. Veja com `ork ver`, resolva com `ork teclas` se for seguro, e mande com `ork pedir`.',
        tempo: `Ele não ficou pronto em ${Math.round((Date.now() - comecouEsperar) / 1000)} s; o pedido NÃO foi enviado. Veja com \`ork ver\` e use \`ork pedir\` depois.`,
        encerrado: 'O processo terminou antes de ficar pronto; o pedido NÃO foi enviado.',
        saiu: `O ${novo.espec.agente === 'codex' ? 'Codex' : 'Claude'} saiu e o cartão voltou ao ${NOME_DO_SHELL}; o pedido NÃO foi enviado, e nenhum Enter foi apertado no shell. Veja com \`ork ver\` e abra o agente de novo.`
      }[pronto]
      soltarPrimeiroPedido(novo.id)
      const tela = await telaDe(novo, 30)
      return { saida: `${aberto}\n${motivo}\nTela agora:\n${tela}` }
    }
    // cartão recém-aberto: ninguém escreveu nele ainda, então o primeiro pedido vai direto, sem caixa
    const envio = await digitarPedido(novo, pedidoInicial).finally(() => soltarPrimeiroPedido(novo.id))
    // `ficou` (1.9.8): o texto está no campo, às vezes atrás de um aviso que um Esc fecha. Mandar de novo duplicava:
    // ele entra na fila do cartão novo como retomada, que aperta só o Enter quando for seguro. Num shell não há campo.
    if (envio === 'ficou' && novo.espec.agente !== 'shell') {
      caixa.retomarDoCampo({ tipo: 'pedido', de: eu.id, deNome: eu.espec.nome, para: novo.id, texto: pedidoInicial })
      void caixa.rodada()
      return { saida: `${aberto}\n${TEXTO_DO_PEDIDO_NO_CAMPO(novo.espec.nome)}` }
    }
    if (envio !== 'saiu') return { saida: `${aberto}\n${await avisoDeEnvio(novo, envio, 30)}` }
    // daqui em diante, se ele parar sem `ork entregar`, o app avisa você
    caixa.abrirPendencia(eu.id, novo.id)
    if (!opcoes.esperar || opcoes['sem-esperar']) {
      return {
        saida: `${aberto} Pedido enviado. Quando terminar, ele manda a entrega com \`ork entregar\`; se parar sem mandar, o Orkester avisa você aqui. Não precisa vigiar.`
      }
    }
    return { saida: `${aberto}\n${await resultado(novo, tempoDe(opcoes), cancelado, eu)}` }
  },

  pedir: async ({ eu, pos, opcoes, texto, cancelado }) => {
    const alvo = acharEntre(ligadosA(eu), pos[0])
    if (!texto.trim()) throw new Error('falta o pedido: ork pedir <nome> "texto" (ou --arquivo pedido.md)')
    const tarefa = tarefaPedida(eu, alvo.espacoId, alvo.espec.agente, opcoes.tarefa)
    if (!alvo.processo && !alvo.dormente && !seguradoNaConta(alvo)) throw new Error(`"${alvo.espec.nome}" está encerrado`)
    await recusarSeEmPergunta(alvo)
    // num agente, o pedido entra na fila dele; num shell rodando um comando, cairia no meio desse comando
    // (com texto do usuário na linha, o shell também parece ocupado: aí não é comando rodando, e o pedido
    // espera na caixa até ele limpar a linha)
    const noShell = alvo.espec.agente === 'shell' ? await situacao(alvo) : null
    // só o texto ainda não enviado conta: tecla recente com Enter no fim é um comando que o usuário rodou,
    // e esse shell está mesmo ocupado
    const doUsuario = noShell === 'trabalhando' && alvo.usuario.rascunho > 0
    if (noShell === 'trabalhando' && !doUsuario) {
      throw new Error(`"${alvo.espec.nome}" está rodando um comando; espere terminar (\`ork esperar "${alvo.espec.nome}"\`) e mande de novo`)
    }
    // --tarefa: já conferida lá em cima; aqui ele entra na lista e o pedido abre com a linha da tarefa
    const pedido = tarefa ? `${porNaTarefa(eu.espacoId, tarefa.numero, alvo.id, { id: eu.id, nome: eu.espec.nome }).linha}\n\n${texto}` : texto
    registrar(eu, alvo, 'pedir', pedido)
    // o pedido entra na caixa de entrada dele: só é digitado com ele livre e sem o usuário escrevendo nele
    const comeco = Date.now()
    const segundos = tempoDe(opcoes)
    const espera = opcoes['sem-esperar'] ? 10_000 : segundos * 1000
    const { fim, posicao, motivo, id } = await porNaCaixa(eu, alvo, 'pedido', pedido, espera, cancelado)
    if (fim === null) return { saida: textoNaFila(alvo, posicao, motivo, 'pedido') }
    if (fim === 'sem-destino') throw new Error(`"${alvo.espec.nome}" foi encerrado antes de o pedido entrar; nada foi digitado`)
    if (fim === 'ficou' && largada(eu, id)) throw new Error(textoDaLargada(alvo.espec.nome))
    if (fim === 'ficou' || fim === 'incerto') throw new Error(await avisoDeEnvio(alvo, fim === 'ficou' ? 'ficou' : 'incerto', 25))
    if (fim === 'cancelado') throw new Error('cancelado')
    if (opcoes['sem-esperar']) {
      return {
        saida: `Pedido enviado para "${alvo.espec.nome}". Quando terminar, ele manda a entrega com \`ork entregar\`; se parar sem mandar, o Orkester avisa você aqui.`
      }
    }
    const resto = Math.max(1, segundos - Math.round((Date.now() - comeco) / 1000))
    return { saida: await resultado(alvo, resto, cancelado, eu) }
  },

  entregar: async ({ eu, opcoes, texto, cancelado }) => {
    // Auto (1.9.11, C1/C4): o cartão que roda uma tarefa da coluna Auto entrega ao kanban, não a um agente. Vem antes do
    // caminho de hoje e só pega o cartão do Auto (sem `--para`); `--duvida` só existe nele.
    const doAuto = await entregarNoAuto(depsDoAuto(), eu.id, {
      texto,
      duvida: typeof opcoes.duvida === 'string' ? opcoes.duvida : undefined,
      para: typeof opcoes.para === 'string' ? opcoes.para : undefined
    })
    if (doAuto) return doAuto
    if (!texto.trim()) throw new Error('falta a entrega: ork entregar "texto" (ou --arquivo entrega.md)')
    const possiveis = quemRecebeDe(eu)
    let destino: Sessao | undefined
    if (typeof opcoes.para === 'string') {
      destino = acharEntre(possiveis, opcoes.para)
    } else {
      // sem --para: quem deu a tarefa (pela caixa) e, sem isso, quem abriu este cartão
      const quemPediu = caixa.pendenciaDe(eu.id)?.de ?? eu.espec.criadoPor
      destino = possiveis.find((s) => s.id === quemPediu)
    }
    if (!destino) {
      const nomes = possiveis.map((s) => `"${s.espec.nome}"`).join(', ') || 'ninguém'
      throw new Error(`não sei a quem entregar: ninguém te deu tarefa pelo ork e você não foi aberto por um agente. Use --para "Nome" (ao seu alcance: ${nomes})`)
    }
    if (!destino.processo && !destino.dormente && !seguradoNaConta(destino)) throw new Error(`"${destino.espec.nome}" está encerrado; a entrega não tem para onde ir. Deixe-a num arquivo e diga o caminho na tela.`)
    // entregou: o app não precisa mais avisar ninguém que você parou
    if (caixa.pendenciaDe(eu.id)?.de === destino.id) caixa.fecharPendencia(eu.id)
    registrar(eu, destino, 'entregar', texto)
    const { fim, posicao, motivo, id } = await porNaCaixa(eu, destino, 'entrega', texto, 8000, cancelado)
    if (fim === null) {
      return { saida: `${textoNaFila(destino, posicao, motivo, 'entrega')} Você pode encerrar o seu trabalho: não há recibo a esperar.` }
    }
    if (fim === 'entregue') return { saida: `Entrega feita a "${destino.espec.nome}". Não há recibo a esperar: o Orkester confirmou que ela entrou.` }
    if (fim === 'incerto') {
      return { saida: `A entrega foi digitada em "${destino.espec.nome}", mas não deu para confirmar que saiu do campo de entrada. NÃO mande de novo; se precisar, confira com \`ork ver "${destino.espec.nome}"\`.` }
    }
    if (fim === 'ficou' && largada(eu, id)) throw new Error(textoDaLargada(destino.espec.nome))
    if (fim === 'ficou') throw new Error(await avisoDeEnvio(destino, 'ficou', 25))
    throw new Error(`"${destino.espec.nome}" foi encerrado antes de a entrega entrar`)
  },

  esperar: async ({ eu, pos, opcoes, cancelado }) => {
    const alvo = acharEntre(ligadosA(eu), pos[0])
    return { saida: await resultado(alvo, tempoDe(opcoes), cancelado, eu) }
  },

  ver: async ({ eu, pos, opcoes }) => {
    const alvo = acharEntre(ligadosA(eu), pos[0])
    const linhas = Math.min(2000, Math.max(1, Number(opcoes.linhas) || 50))
    return { saida: `"${alvo.espec.nome}" · ${await situacao(alvo)}${marcaDoMotor(alvo)}${linhaNaCaixa(alvo, '\n')}\n${await telaDe(alvo, linhas)}` }
  },

  teclas: async ({ eu, pos }) => {
    const alvo = acharEntre(ligadosA(eu), pos[0])
    // Auto (1.9.11, C5): aprovação da CLI de um agente do Auto é do usuário; nenhum agente aperta tecla nele (nem o decisor)
    const recusa = recusaDeTecla(depsDoAuto().fila, alvo.id, 'agente')
    if (recusa) throw new Error(recusa)
    const teclas = pos.slice(1)
    if (!teclas.length) throw new Error('quais teclas? ex.: ork teclas <nome> enter (veja `ork ajuda`)')
    // chat (1.9.13): não há tela. `esc` interrompe a rodada, `enter` não tem campo, o resto é recusado. Permissão é só do usuário.
    if (emModoChat(alvo.espec)) {
      const { interromper } = planoDeTeclasNoChat(alvo.espec.nome, teclas, chatDe(alvo.id)?.estado().situacao)
      registrar(eu, alvo, 'teclas', teclas.join(' '))
      caixa.reabrirPendencia(eu.id, alvo.id)
      const ponte = chatDe(alvo.id)
      if (interromper) {
        if (!ponte?.vivo()) throw new Error(`"${alvo.espec.nome}" está encerrado: não há rodada para interromper`)
        await ponte.interromper()
        await esperar(300)
      }
      return { saida: `"${alvo.espec.nome}" · ${await situacao(alvo)} · chat${interromper ? ' · interrompido' : ''}\n${await telaDe(alvo, 30)}` }
    }
    const sequencias = teclas.map((t) => {
      const s = TECLAS[t.toLowerCase()] ?? (t.length === 1 ? t : null)
      if (s === null) throw new Error(erroDeTecla(t))
      return s
    })
    registrar(eu, alvo, 'teclas', teclas.join(' '))
    // respondeu à parada do agente: o próximo aviso dele volta a valer (no máximo um por parada)
    caixa.reabrirPendencia(eu.id, alvo.id)
    // Enter à mão com um recado à espera do Enter no campo dele (retomada): a fila confere em 2 s se saiu (1.9.8)
    if (sequencias.includes('\r')) await caixa.enterAMao(alvo.id)
    for (const s of sequencias) {
      escreverNoProcesso(alvo, s)
      await esperar(120)
    }
    await esperar(800)
    return { saida: `"${alvo.espec.nome}" · ${await situacao(alvo)}\n${await telaDe(alvo, 30)}` }
  },

  limpar: async ({ eu, pos, cancelado }) => {
    const alvo = acharEntre(ligadosA(eu), pos[0])
    if (!alvo.processo) throw new Error(`"${alvo.espec.nome}" está encerrado`)
    if ((await situacao(alvo)) === 'trabalhando') throw new Error(`"${alvo.espec.nome}" está trabalhando; espere terminar antes de limpar`)
    await recusarSeEmPergunta(alvo)
    // chat (1.9.13): `/clear` pela entrada JSON não foi medido (E0.9 só mediu /compact e /context); não arrisco virar texto para o modelo
    if (emModoChat(alvo.espec)) {
      throw new Error(`"${alvo.espec.nome}" está em modo chat e ainda não dá para zerar o contexto dele por aqui. Troque o cartão para terminal (ork motor <cartão> terminal), limpe e volte; ou abra outro cartão.`)
    }
    registrar(eu, alvo, 'limpar')
    const comandoLimpar =
      alvo.espec.agente === 'claude' ? '/clear' : alvo.espec.agente === 'codex' ? '/new' : sistema.comandoLimparTela()
    escreverNoProcesso(alvo, comandoLimpar)
    await esperar(400)
    escreverNoProcesso(alvo, '\r')
    await aguardarFim(alvo, 15_000, cancelado)
    return { saida: `Contexto de "${alvo.espec.nome}" zerado.` }
  },

  /**
   * Os sete verbos com que o agente mexe no quadro. Todos vão pelo mesmo recado, porque quem decide o que
   * acontece é a janela dona do espaço (e lá isso entra no desfazer do usuário).
   */
  quadro: async ({ eu }) => {
    // 1.9.14: quem está fora não tem lugar no quadro (o pedido de "seu cartão" falharia): lê como o usuário, sem o "você"
    const lido = eu.espec.fora
      ? await (async () => {
          await abrirJanelaPronta(eu.espacoId)
          const r = await pedirAJanela({ tipo: 'usuario', espacoId: eu.espacoId, acao: 'quadro' })
          if (!r.ok) throw new Error(r.erro)
          return { saida: r.texto ?? '' }
        })()
      : await mexerNoQuadro(eu, { acao: 'ler' })
    return { ...lido, saida: comSecaoFora(lido.saida, foraDoQuadroDe(eu.espacoId, eu.id)) }
  },

  // (1.9.8, O2) só leitura, na pasta do cartão; a lista fechada e as recusas são de verbosGit.ts
  git: async ({ eu, pos }) => ({ saida: await rodarGitDoAgente(eu.espec.pasta, pos) }),

  mover: async ({ eu, pos, opcoes }) =>
    mexerNoQuadro(eu, {
      acao: 'mover',
      alvos: pos,
      x: comoNumero(opcoes.x),
      y: comoNumero(opcoes.y),
      dx: comoNumero(opcoes.dx),
      dy: comoNumero(opcoes.dy)
    }),

  arrumar: async ({ eu, pos, opcoes }) =>
    mexerNoQuadro(eu, { acao: 'arrumar', alvos: pos, colunas: comoNumero(opcoes.colunas), vao: comoNumero(opcoes.vao) }),

  ler: async ({ eu, pos }) => mexerNoQuadro(eu, { acao: 'ler-cartao', alvos: [pos.join(' ')] }),

  apagar: async ({ eu, pos }) => mexerNoQuadro(eu, { acao: 'apagar', alvos: pos }),

  nome: async ({ eu, pos }) => mexerNoQuadro(eu, { acao: 'nome', alvos: pos.slice(0, 1), texto: pos.slice(1).join(' ') }),

  ligar: async ({ eu, pos }) => mexerNoQuadro(eu, { acao: 'ligar', alvos: pos }),

  desligar: async ({ eu, pos }) => mexerNoQuadro(eu, { acao: 'desligar', alvos: pos }),

  anotar: async ({ eu, pos, opcoes }) =>
    mexerNoQuadro(eu, { acao: 'anotar', texto: pos.join(' '), x: comoNumero(opcoes.x), y: comoNumero(opcoes.y) }),

  juntar: async ({ eu, pos, opcoes }) => mexerNoQuadro(eu, { acao: 'juntar', alvos: pos, soltar: opcoes.soltar === true }),

  /**
   * Troca o agente de um cartão **que ele abriu**: o cartão fica (lugar, nome, cordas, árvore de código) e o
   * agente muda. Só o que ele abriu, pela mesma razão do `ork fechar`: trocar encerra o processo, e ninguém
   * encerra o trabalho de outro — nem o seu próprio, que mataria o comando no meio.
   */
  trocar: async ({ eu, pos }) => {
    const agente = (pos[1] ?? '').toLowerCase()
    if (agente !== 'claude' && agente !== 'codex' && agente !== 'shell') {
      throw new Error('diga o agente: ork trocar <cartão> <claude|codex|shell>')
    }
    await abrirJanelaPronta(eu.espacoId)
    const r = await pedirAJanela({ tipo: 'trocar', espacoId: eu.espacoId, id: eu.id, alvo: pos[0], agente })
    if (!r.ok) throw new Error(r.erro)
    return { saida: r.texto ?? 'Pronto.' }
  },

  /** Troca o modelo/esforço de um cartão **que ele abriu**, com o agente livre: o cartão reabre e a conversa continua. */
  modelo: async ({ eu, pos, opcoes }) => {
    const alvo = acharEntre(sessoesCriadasPor(eu.id), pos[0])
    if (alvo.id === eu.id) throw new Error('você não troca o seu próprio cartão: isso encerraria você no meio deste comando')
    return { saida: await trocarModeloDe(alvo, pos[1], opcoes, async (modelo, esforco) => pedirAJanela({ tipo: 'modelo', espacoId: alvo.espacoId, id: eu.id, alvo: alvo.id, modelo, esforco })) }
  },

  /**
   * Troca um cartão do Claude ou do Codex entre chat e terminal (1.9.13). Como o `ork modelo`: só o cartão que o agente abriu, nunca o
   * próprio. Quem troca de verdade é o motor (frente A, `trocarMotor`): fecha um, abre o outro com `--resume`, mesma conversa.
   */
  motor: async ({ eu, pos, opcoes }) => {
    const alvo = acharEntre(sessoesCriadasPor(eu.id), pos[0])
    if (!pos[1]) return { saida: `"${alvo.espec.nome}" está em ${emModoChat(alvo.espec) ? 'chat' : 'terminal'}` }
    const pedido = lerMotorPedido(pos[1])
    const recusa = recusaDeMotor(
      { id: alvo.id, nome: alvo.espec.nome, agente: alvo.espec.agente, motor: alvo.espec.motor, criadoPor: alvo.espec.criadoPor },
      { tipo: 'agente', id: eu.id },
      pedido
    )
    if (recusa) throw new Error(recusa)
    const quando = lerQuandoTrocar(opcoes.quando, false)
    const trocar = trocadorDeMotor()
    if (!trocar) throw new Error('o chat ainda não está pronto neste app (sem motor registrado); tente de novo em instantes')
    registrar(eu, alvo, 'motor', `${pedido} (${quando})`)
    return { saida: textoDaTroca(alvo.espec.nome, pedido, await trocar(alvo.id, pedido, quando)) }
  },

  /** Bandas: grupo de agentes como moldura no quadro. Quem sabe o que está dentro dela é a janela. */
  banda: async ({ eu, pos }) => {
    const pedida = (pos[0] ?? 'lista').toLowerCase()
    const acao = pedida === 'lista' ? 'lista' : pedida === 'criar' ? 'criar' : null
    if (!acao) throw new Error(`não conheço \`ork banda ${pos[0]}\`. Use: criar, ou nada para listar.`)
    const nome = (pos[1] ?? '').trim()
    if (acao === 'criar' && !nome) throw new Error('diga o nome: ork banda criar "Nome" <cartão>...')
    await abrirJanelaPronta(eu.espacoId)
    const r = await pedirAJanela({ tipo: 'banda', espacoId: eu.espacoId, id: eu.id, acao, nome, alvos: pos.slice(2).filter(Boolean) })
    if (!r.ok) throw new Error(r.erro)
    return { saida: r.texto ?? 'Pronto.' }
  },

  /**
   * Partituras: times salvos. `usar` sobe o time ao lado de quem pediu, já ligado a ele; `salvar` guarda o
   * que está no quadro. Quem guarda as partituras é a janela, dona das preferências.
   */
  partitura: async ({ eu, pos }) => {
    const acoes = ['lista', 'usar', 'salvar'] as const
    const pedida = (pos[0] ?? 'lista').toLowerCase()
    const acao = acoes.find((a) => a === pedida)
    if (!acao) throw new Error(`não conheço \`ork partitura ${pos[0]}\`. Use: usar, salvar, ou nada para listar.`)
    const nome = (pos[1] ?? '').trim()
    if (acao !== 'lista' && !nome) throw new Error(`diga o nome: ork partitura ${acao} "Nome"`)
    await abrirJanelaPronta(eu.espacoId)
    const r = await pedirAJanela({
      tipo: 'partitura',
      espacoId: eu.espacoId,
      id: eu.id,
      acao,
      nome,
      alvos: pos.slice(2).filter(Boolean)
    })
    if (!r.ok) throw new Error(r.erro)
    return { saida: r.texto ?? 'Pronto.' }
  },

  /**
   * O kanban do espaço. O dono do arquivo é o processo principal (não a janela): funciona com o espaço fechado, e
   * dois agentes gravando juntos não se atropelam. O agente só alcança o kanban do próprio espaço
   * (`PERMISSOES_DO_KANBAN`, em main/kanban.ts).
   */
  kanban: async ({ eu, pos, opcoes, texto }) => {
    // `ork kanban auto …` (1.9.11, C3): o agente só lê; conta como `ver` para o `--espaco`, e o resto é recusado por `rodarKanbanAuto`
    const acao = pos[0]?.toLowerCase() === 'auto' ? 'ver' : acaoDoKanban(pos)
    let espacoId = eu.espacoId
    if (typeof opcoes.espaco === 'string') {
      if (PERMISSOES_DO_KANBAN.agenteEmOutroEspaco !== 'ler' || acao !== 'ver') {
        throw new Error('você só mexe no kanban do seu espaço: tire o --espaco (o kanban de outro espaço é do usuário, pela página)')
      }
      espacoId = espacoPorNome(opcoes.espaco).id
    }
    if (pos[0]?.toLowerCase() === 'auto') return { saida: await rodarKanbanAuto(depsDoAuto(), espacoId, eu.id, pos.slice(1), opcoes) }
    return { saida: await rodarKanban(espacoId, { id: eu.id, nome: eu.espec.nome }, pos, opcoes, texto) }
  },

  /**
   * Os fluxos do espaço. O agente cria e edita, mas só cita quem o `ork` dele alcança (nó a nó, main/fluxos/alcance.ts),
   * e o fluxo com Código, HTTP, Ferramenta MCP ou comando fica desligado: só o usuário liga. As regras ficam em main/fluxos/servico.ts.
   */
  fluxo: async ({ eu, pos, opcoes, texto }) => {
    if (typeof opcoes.espaco === 'string') throw new Error('você só mexe nos fluxos do seu espaço: tire o --espaco (os de outro espaço são do usuário, pela página)')
    return { saida: await rodarFluxo(servicoDeFluxos, eu.espacoId, { tipo: 'agente', id: eu.id, nome: eu.espec.nome }, pos, opcoes, texto, eu) }
  },

  /** As funções (papéis) que o usuário guardou. Quem sabe quais existem é a janela, dona das preferências. */
  /**
   * Fichas de time (.md) viram funções. O time costuma ser escrito fora do app — à mão, por outra sessão
   * de agente, ou copiado de outro projeto — e até a 1.2.5 instalar isso só dava mexendo no arquivo de
   * preferências com o app fechado.
   *
   * Aqui só a leitura dos arquivos: a decisão do que cada ficha vira está em `shared/catalogo.ts`, e as
   * preferências são da janela, que faz a junção.
   */
  catalogo: async ({ eu, pos }) => {
    if (String(pos[0] ?? '').toLowerCase() !== 'importar') throw new Error('diga o que fazer: ork catalogo importar <pasta>')
    const pasta = pastaPedida(eu, pos[1])
    if (!pasta) throw new Error('diga a pasta das fichas: ork catalogo importar <pasta>')
    const { fichas, pulados } = lerFichasDaPasta(pasta)
    const r = await pedirAJanela({ tipo: 'catalogo', espacoId: eu.espacoId, id: eu.id, fichas })
    if (!r.ok) throw new Error(r.erro)
    const sobras = pulados.length ? ['', 'Arquivos pulados (sem cabeçalho de ficha):', ...pulados.map((p) => `  ${p}`)] : []
    return { saida: [r.texto ?? '', ...sobras].join(String.fromCharCode(10)).trim() }
  },

  /**
   * Resposta a uma página "+" (1.9.5). Só a página ligada a este cartão neste espaço; aberta, chega na hora;
   * fechada, fica guardada em memória até ela abrir (main/paginas.ts).
   */
  pagina: async ({ eu, pos, texto }) => {
    if (String(pos[0] ?? '').toLowerCase() !== 'responder') throw new Error('diga o que fazer: ork pagina responder "<página>" "texto" (ou --arquivo resposta.md)')
    return { saida: responderAPagina(eu, pos[1], texto || pos.slice(2).join(' ')) }
  },

  modelos: async () => ({ saida: textoDosModelos(lerModelos()) }),

  funcoes: async ({ eu }) => {
    await abrirJanelaPronta(eu.espacoId)
    const r = await pedirAJanela({ tipo: 'funcoes', espacoId: eu.espacoId })
    if (!r.ok) throw new Error(r.erro)
    return { saida: r.texto ?? 'Nenhuma função guardada.' }
  },

  /**
   * As árvores de código do próprio cartão. Servem para o agente separar os arquivos por frente de trabalho
   * e depois falar delas pelo nome ("leia os arquivos da árvore Backend").
   */
  arvore: async ({ eu, pos, opcoes }) => {
    const acoes = ['lista', 'nova', 'usar', 'mostrar', 'dar', 'desfazer'] as const
    const pedida = (pos[0] ?? 'lista').toLowerCase()
    const acao = acoes.find((a) => a === pedida)
    if (!acao) throw new Error(`não conheço \`ork arvore ${pos[0]}\`. Use: ${acoes.join(', ')}.`)
    const resto = pos.slice(1).filter(Boolean)
    const daOpcao = typeof opcoes.arvore === 'string' ? opcoes.arvore.trim() : ''
    // `dar` leva o nome de um agente, não de uma árvore: `ork arvore dar "Agente" <arquivo>...`
    if (acao === 'dar') {
      const paraQuem = (resto[0] ?? '').trim()
      const quais = resto.slice(1)
      if (!paraQuem || !quais.length) throw new Error('diga para quem e o quê: ork arvore dar "Agente" <arquivo>...')
      await abrirJanelaPronta(eu.espacoId)
      const entrega = await pedirAJanela({
        tipo: 'arvore',
        espacoId: eu.espacoId,
        id: eu.id,
        acao,
        nome: paraQuem,
        arquivos: quais.map((a) => resolve(eu.espec.pasta, a))
      })
      if (!entrega.ok) throw new Error(entrega.erro)
      return { saida: entrega.texto ?? 'Pronto.' }
    }
    const nome = acao === 'mostrar' ? daOpcao : resto.join(' ').trim() || daOpcao
    if ((acao === 'nova' || acao === 'usar' || acao === 'desfazer') && !nome) {
      throw new Error(`diga o nome: ork arvore ${acao} "Nome"`)
    }
    // os arquivos vão em caminho absoluto: a janela só mostra o que está numa pasta do quadro
    const arquivos = acao === 'mostrar' ? resto.map((a) => resolve(eu.espec.pasta, a)) : []
    if (acao === 'mostrar') {
      if (!arquivos.length) throw new Error('diga os arquivos: ork arvore mostrar <arquivo>... [--arvore "Nome"]')
      const sumido = arquivos.find((a) => !existsSync(a))
      if (sumido) throw new Error(`esse arquivo não existe: ${sumido}`)
      const ignorado = arquivos.find((a) => !arquivoAcompanhado(eu.espec.pasta, a))
      if (ignorado) {
        throw new Error(`o Orkester não mostra esse arquivo (segredo, binário, recado ou barrado por .orkignore): ${ignorado}`)
      }
    }
    await abrirJanelaPronta(eu.espacoId)
    const r = await pedirAJanela({ tipo: 'arvore', espacoId: eu.espacoId, id: eu.id, acao, nome, arquivos })
    if (!r.ok) throw new Error(r.erro)
    return { saida: r.texto ?? 'Pronto.' }
  },

  fechar: async ({ eu, pos }) => {
    const meus = sessoesCriadasPor(eu.id)
    const alvo = acharEntre(meus, pos[0])
    const herdadas = sessoesCriadasPor(alvo.id)
    // Fechar não mata trabalho em andamento: os filhos passam para quem fechou, como numa passagem de bastão.
    await transferirSessoes(alvo, eu, herdadas)
    // marca antes de pedir (a caixa não pode ver a saída antes da marca); recusado ou falhou, a marca sai
    const desmarcar = marcarFechamento(alvo.id)
    let r: Awaited<ReturnType<typeof pedirAJanela>>
    try {
      await abrirJanelaPronta(alvo.espacoId)
      // o mesmo fechar do `ork sair` (provado em respostaDaJanela.prova.mts): ok encerra, recusa desmarca; com a janela
      // lenta (1.9.8, Q3) a marca fica e a resposta atrasada termina o trabalho
      r = await fecharPelaJanela((depois) => pedirAJanela({ tipo: 'fechar', espacoId: alvo.espacoId, id: alvo.id }, { depois }), {
        encerrar: () => {
          registrar(eu, alvo, 'fechar')
          encerrarAgora(alvo.id)
        },
        desmarcar
      })
    } catch (erro) {
      desmarcar()
      throw erro
    }
    // janela lenta: sem erro falso, e a marca fica (sem ela, a saída do cartão depois daria o aviso "o agente saiu")
    if (!r.ok && 'semResposta' in r) {
      return { saida: `A janela do app está lenta e não respondeu no prazo, mas o pedido de fechar "${alvo.espec.nome}" foi feito: ele fecha quando ela responder. Não repita. Confira com \`ork quadro\`.` }
    }
    if (!r.ok) throw new Error(r.erro)
    return {
      saida: herdadas.length
        ? `Fechei "${alvo.espec.nome}". ${herdadas.length === 1 ? 'A sessão' : `As ${herdadas.length} sessões`} que ela tinha aberto agora ${
            herdadas.length === 1 ? 'é sua' : 'são suas'
          }.`
        : `Fechei "${alvo.espec.nome}".`
    }
  },

  passar: async ({ eu, pos }) => {
    const sucessor = acharEntre(ligadosA(eu), pos[0])
    if (sucessor.id === eu.id) throw new Error('você não pode passar sessões para si mesmo')
    if (!sucessor.processo) throw new Error(`"${sucessor.espec.nome}" está encerrado; escolha uma sessão viva`)
    const transferidas = sessoesCriadasPor(eu.id).filter((s) => s.id !== sucessor.id)
    // 1.9.6: passa o papel inteiro, mesmo sem filhos: cordas (de todos, não só dos filhos), fila e quem espera entrega.
    // Só dentro de um espaço: recusa antes de mudar qualquer coisa (sucessor ou filho em outro espaço).
    const nomeDoEspaco = (id: string): string => resumosDosEspacos().find((e) => e.id === id)?.nome ?? id
    const pessoa = (s: Sessao) => ({ nome: s.espec.nome, espacoId: s.espacoId })
    const recusa = recusaDaPassagem(eu, pessoa(sucessor), transferidas.map(pessoa), nomeDoEspaco)
    if (recusa) throw new Error(recusa)
    // cordas com quem não é filho (as dos filhos já contam como sessão)
    const filhos = new Set(transferidas.map((s) => s.id))
    const cordas = new Set(
      cordasDoEspaco(eu.espacoId)
        .flatMap(([a, b]) => (a === eu.id ? [b] : b === eu.id ? [a] : []))
        .filter((id) => id !== eu.id && id !== sucessor.id && !filhos.has(id))
    ).size
    const caixaPassada = await passarPapel(eu, sucessor, transferidas)
    const arvores = caixaPassada.arvores ? ` e ${caixaPassada.arvores} ${caixaPassada.arvores === 1 ? 'árvore de código' : 'árvores de código'}` : ''
    const extras = [
      cordas ? `${cordas} ${cordas === 1 ? 'corda' : 'cordas'} com quem não era seu filho` : '',
      caixaPassada?.recados ? `${caixaPassada.recados} ${caixaPassada.recados === 1 ? 'recado parado' : 'recados parados'} na sua caixa` : '',
      caixaPassada?.pendencias ? `${caixaPassada.pendencias} ${caixaPassada.pendencias === 1 ? 'entrega esperada' : 'entregas esperadas'}` : ''
    ].filter(Boolean)
    const principal = transferidas.length ? `Passei ${contaSessoes(transferidas.length)} para "${sucessor.espec.nome}"` : `Passei o papel a "${sucessor.espec.nome}"`
    registrar(eu, sucessor, 'passar', [transferidas.length ? contaSessoes(transferidas.length) : '', ...extras].filter(Boolean).join(', ') || 'só o papel')
    return {
      saida: `${principal}${arvores}${extras.length ? `, com ${extras.join(', ')}` : ''}. Quem te devia uma entrega agora entrega a "${sucessor.espec.nome}".`
    }
  },

  sair: async ({ eu, opcoes }) => {
    const minhas = sessoesCriadasPor(eu.id)
    if (minhas.length && !opcoes['com-as-minhas']) {
      throw new Error(
        `você ainda tem ${contaSessoes(minhas.length)} aberta${minhas.length === 1 ? '' : 's'}; use \`ork passar <nome>\` primeiro, ou \`ork sair --com-as-minhas\` para fechar todas junto`
      )
    }
    const motivo = typeof opcoes.motivo === 'string' ? opcoes.motivo : ''
    const comAsMinhas = opcoes['com-as-minhas'] ? descendentesDe(eu.id) : []
    registrar(eu, null, 'sair', motivo)
    return {
      saida: comAsMinhas.length
        ? `Vou fechar seu cartão e ${contaSessoes(comAsMinhas.length)} sua${comAsMinhas.length === 1 ? '' : 's'}.`
        : 'Vou fechar seu cartão.',
      sair: [...comAsMinhas, eu]
    }
  }
}

/** Verbos que mexem no lugar do cartão ou no desenho do quadro: quem está numa conversa fora do quadro não tem onde aplicá-los. */
const SO_PARA_QUEM_ESTA_NO_QUADRO = ['mover', 'arrumar', 'apagar', 'nome', 'ligar', 'desligar', 'anotar', 'juntar', 'banda', 'partitura', 'arvore'] as const
for (const verbo of SO_PARA_QUEM_ESTA_NO_QUADRO) {
  const original = HANDLERS[verbo]
  HANDLERS[verbo] = async (ctx) => {
    if (ctx.eu.espec.fora) throw new Error(recusaDeQuemEstaFora(verbo))
    return original(ctx)
  }
}

/**
 * As fichas de uma pasta. Usada pelo `ork catalogo importar` do agente e pelo do usuário (a chave): ler
 * arquivo é do processo principal, e ter duas cópias disto seria ter duas regras diferentes de qual
 * arquivo conta como ficha.
 */
export function lerFichasDaPasta(pasta: string): { fichas: FichaDeCatalogo[]; pulados: string[] } {
  if (!existsSync(pasta) || !statSync(pasta).isDirectory()) throw new Error(`a pasta não existe: ${pasta}`)
  const arquivos = readdirSync(pasta).filter((a) => a.toLowerCase().endsWith('.md')).sort()
  if (!arquivos.length) throw new Error(`não há nenhum .md em ${pasta}`)
  if (arquivos.length > MAX_FICHAS) throw new Error(`${arquivos.length} arquivos .md em ${pasta}; o teto é ${MAX_FICHAS}`)
  const fichas: FichaDeCatalogo[] = []
  const pulados: string[] = []
  for (const arquivo of arquivos) {
    let bruto: string
    try {
      bruto = readFileSync(join(pasta, arquivo), 'utf8')
    } catch (erro) {
      pulados.push(`${arquivo}: não deu para ler (${erro instanceof Error ? erro.message : erro})`)
      continue
    }
    const lida = lerFicha(arquivo, bruto)
    if ('erro' in lida) pulados.push(lida.erro)
    else fichas.push(lida.ficha)
  }
  if (!fichas.length) {
    throw new Error([`nenhuma ficha válida em ${pasta}`, ...pulados.map((p) => `  ${p}`)].join(String.fromCharCode(10)))
  }
  return { fichas, pulados }
}

/**
 * O `ficou` veio de uma largada (1.9.10)? O app larga o campo quando o usuário escreve nele e põe o aviso na caixa de
 * quem mandou; quem está esperando no comando lê o mesmo texto **aqui** e o aviso sai da caixa, para receber um só (e
 * sem a ordem de `ork teclas` no campo do usuário, que é a do `avisoDeEnvio`). O aviso se liga ao recado pelo id.
 * Retomada que desistiu (`--tempo` > 3 min): quem espera lê o `avisoDeEnvio` aqui, então o aviso "NÃO foi enviado" da caixa
 * também sai (um só); devolve false e o handler segue com o `avisoDeEnvio`.
 */
function largada(eu: Sessao, idDoRecado: string): boolean {
  if (caixa.tirarAvisoDeLargada(eu.id, idDoRecado)) return true
  caixa.tirarAvisoDaRetomada(eu.id, idDoRecado)
  return false
}
