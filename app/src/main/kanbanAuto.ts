// Coluna Auto (1.9.11): a cola do Electron e do disco com a fila (`filaDoAuto.ts`, sem Electron e com prova). Guarda a
// fila em `~/.orkester/kanban-auto.json` (gravação atômica), atende os canais da página e entrega a fila aos outros
// módulos do app (`ork entregar`, apagar tarefa, `ork kanban auto`, MCP, bandeja).
import { ipcMain } from 'electron'
import { existsSync, readFileSync } from 'node:fs'
import { realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { CANAIS_KANBAN_AUTO, type PedidoDoAgente } from '../shared/api'
import { colunaDeTrabalho, type Quem } from '../shared/kanban'
import type { EstadoDoAuto, ItemDoAuto, OpcoesDoAuto, ResultadoDoAuto, ResultadoDoLote } from '../shared/kanbanAuto'
import { sistema } from './so/index'
import { avisarLigadosMudaram, avisarNaBandeja } from './bandeja'
import { gravarJsonAtomico, lerEspacoSalvo, PASTA_DADOS, pastaDeRedeLiberada } from './dados'
import { pastaDoEspacoTocavel } from '../shared/trocarPasta'
import { andarSemTrabalho, git, programaNoPath } from './andaresGit'
import { arquivoDoClaude, confiarNaPasta, pastaConfiavel, raizDoRepositorio } from './confiancaClaude'
import { permissaoSuportada } from '../shared/modelos'
import { aguardarPronto, caixa, digitarPedido, fecharCartoesDepoisDaResposta, registrar, seguradoNaConta, situacaoNaTela, reservarParaOPrimeiroPedido, motivoParaOPrimeiroPedido } from './espera'
import { emSegundoPlano, registroDoEnvio } from './envio'
import { avisarTodas, exigirDono } from './janelas'
import { aplicarNoKanban, moverPeloAuto, tarefasDoKanban } from './kanban'
import { abrirJanelaPronta, esperar, janelaDoEspaco, janelasProntas, pedirAJanela, semRoubarFoco } from './quadroDoAgente'
import { criarArquivoDoAuto } from './arquivoDoAuto'
import { chaveDaPastaReal, criarFilaDoAuto, esperarCaixaLivre, type DependenciasDoAuto, type FilaDoAuto } from './filaDoAuto'
import { type Sessao, esperarSessao, fechadoDeProposito, sessaoPorId, telaDe } from './terminais'
import { contaSeguraAbertura } from './trocaDeConta'

/** Quem o kanban registra quando o Auto mexe numa tarefa (tem a autoridade do usuário, que a soltou na coluna). */
export const QUEM_DO_AUTO: Quem = { nome: 'Auto' }

const ARQUIVO = (): string => join(PASTA_DADOS, 'kanban-auto.json')
/** Quanto o Auto espera o agente do cartão ficar pronto (inclui a pergunta de confiança da pasta, que é do usuário). */
const ESPERA_DO_PEDIDO = 10 * 60_000
/** Quanto o Auto espera a janela abrir o cartão (criar um andar com worktree pode demorar mais que os 30 s de sempre). */
const PRAZO_DE_ABRIR_DO_AUTO = 3 * 60_000

let fila: FilaDoAuto | null = null

// O "OK único" (§11 do plano 1.9.11): confiar na RAIZ do repositório do espaço (é por ela que o Claude pergunta, mesmo num
// andar), só para o Claude (o Codex abre na pergunta e o item fica "espera você"). Regra e gravação atômica: confiancaClaude.ts.
async function raizDoEspaco(espacoId: string): Promise<string | null> {
  const pasta = lerEspacoSalvo(espacoId)?.pasta
  // pasta de rede recusada ou ainda na pergunta não é tocada: "sem git agora"
  if (!pasta || !pastaDoEspacoTocavel(pasta, pastaDeRedeLiberada)) return null
  return raizDoRepositorio(pasta)
}
async function confiancaDoRepositorio(espacoId: string): Promise<{ confiavel: boolean; raiz: string | null }> {
  const raiz = await raizDoEspaco(espacoId)
  return { confiavel: raiz ? pastaConfiavel(arquivoDoClaude(), raiz) : false, raiz }
}
async function confiarNoRepositorio(espacoId: string): Promise<ResultadoDoAuto> {
  const raiz = await raizDoEspaco(espacoId)
  if (!raiz) return { ok: false, erro: 'a pasta deste espaço não está num repositório git; não há o que confiar' }
  const r = confiarNaPasta(arquivoDoClaude(), raiz)
  return r.ok ? { ok: true, texto: r.jaConfiavel ? 'O repositório deste espaço já era confiável para o Claude.' : 'Repositório deste espaço marcado como confiável para o Claude.' } : { ok: false, erro: r.motivo }
}

// Lê e grava o arquivo da fila. Ilegível: começa vazio e SÓ a primeira gravação guarda a cópia `.ruim` (as seguintes não a trocam).
const arquivoDaFila = criarArquivoDoAuto({
  ler: () => readFileSync(ARQUIVO(), 'utf8'),
  existe: () => existsSync(ARQUIVO()),
  gravar: (valor, guardarRuim) => gravarJsonAtomico(ARQUIVO(), valor, guardarRuim)
})
const lerArquivo = (): unknown => arquivoDaFila.ler()

/** Os nomes das funções do espaço, pela mesma resposta que o `ork funcoes` dá (a janela é dona das preferências). */
async function funcoesDoEspaco(espacoId: string): Promise<string[]> {
  if (!janelaDoEspaco(espacoId)) await semRoubarFoco(() => abrirJanelaPronta(espacoId))
  const r = await pedirAJanela({ tipo: 'funcoes', espacoId })
  if (!r.ok) throw new Error(r.erro)
  return (r.texto ?? '').split('\n').flatMap((l) => {
    const m = /^\s+"([^"]+)"/.exec(l)
    return m ? [m[1]!] : []
  })
}

/** Espera o agente ficar pronto (a pergunta de confiança fica à espera do usuário) e digita o pedido. */
async function digitarNoCartao(f: FilaDoAuto, item: ItemDoAuto, cartao: string, texto: string): Promise<'saiu' | 'ficou' | 'incerto' | 'nao-pronto' | 'sem-sessao'> {
  const s = await esperarSessao(cartao, 10_000)
  if (!s) return 'sem-sessao'
  // o pedido do Auto é o primeiro do cartão: nenhum recado passa na frente
  const soltar = reservarParaOPrimeiroPedido(s)
  try {
    return await digitarNaVez(f, item, s, cartao, texto)
  } finally {
    soltar()
  }
}

async function digitarNaVez(f: FilaDoAuto, item: ItemDoAuto, s: Sessao, cartao: string, texto: string): Promise<'saiu' | 'ficou' | 'incerto' | 'nao-pronto' | 'sem-sessao'> {
  let limite = Date.now() + ESPERA_DO_PEDIDO
  let perguntou = false
  for (;;) {
    // 2.0: o prazo não corre durante a troca de conta, e o cartão sem processo nessa hora não "fechou"
    if (seguradoNaConta(s)) limite = Date.now() + ESPERA_DO_PEDIDO
    if (!f.itemDoCartao(cartao) || (!s.processo && !seguradoNaConta(s))) return 'sem-sessao'
    if (Date.now() >= limite) return 'nao-pronto'
    const r = await aguardarPronto(s, 90_000, () => !f.itemDoCartao(cartao))
    if (r === 'pronto') break
    if (r === 'confirmar') {
      perguntou = true
      f.marcarPergunta(item.id, true)
      await esperar(2000)
      continue
    }
    if (r === 'tempo') continue
    return r === 'encerrado' ? 'sem-sessao' : 'nao-pronto'
  }
  if (perguntou) f.marcarPergunta(item.id, false)
  // ninguém escrevendo no cartão (quem respondeu a pergunta pode já estar digitando): espera a caixa liberar
  // confere o item a cada volta: se o vigia o encerrou enquanto a caixa estava ocupada, o pedido não é digitado
  const livre = await esperarCaixaLivre({
    itemVale: () => !!f.itemDoCartao(cartao),
    processoVivo: () => !!s.processo || seguradoNaConta(s),
    motivoAgora: () => motivoParaOPrimeiroPedido(s),
    agora: () => Date.now(),
    esperar,
    limite
  })
  if (livre !== 'livre') return livre
  const envio = await digitarPedido(s, texto)
  const { comando, alerta } = registroDoEnvio('primeiro-pedido', envio)
  registrar(s, null, comando, alerta ?? texto)
  return envio
}

/** O decisor do item está trabalhando ou com recado na caixa: o agente do Auto pode estar esperando a resposta (`ork pedir`). */
async function decisorOcupado(item: ItemDoAuto): Promise<boolean> {
  const dec = item.decisor ? sessaoPorId(item.decisor.cartao) : undefined
  if (!dec || dec.fim) return false
  // 2.0: esperando a troca de conta ele ainda não tem processo, e a pergunta do agente está guardada para ele
  if (seguradoNaConta(dec)) return true
  if (!dec.processo) return false
  if (caixa.naCaixa(dec.id)) return true
  return situacaoNaTela(dec, await telaDe(dec, 80)) === 'trabalhando'
}

function dependencias(): DependenciasDoAuto {
  // a fila de verdade é criada abaixo; as dependências só a usam por `fila`, na hora do uso
  const daFila = (): FilaDoAuto => fila!
  return {
    agora: () => Date.now(),
    repetir: (fn, ms) => {
      const t = setInterval(fn, ms)
      // o vigia não segura o app vivo: quem segura é a bandeja (itens abertos) e os agentes
      t.unref()
      return () => clearInterval(t)
    },
    lerArquivo,
    gravarArquivo: (a) => arquivoDaFila.gravar(a),
    tarefa: (espacoId, numero) => {
      try {
        const { colunas, tarefas } = tarefasDoKanban(espacoId)
        const tarefa = tarefas.find((t) => t.numero === numero)
        return tarefa ? { tarefa, colunas } : null
      } catch {
        return null
      }
    },
    funcoes: funcoesDoEspaco,
    permissaoSuportada: (agente, permissao) => permissaoSuportada(agente, permissao),
    conferirCli: (agente) => (programaNoPath(agente) ? null : `${agente === 'claude' ? 'Claude' : 'Codex'} não está instalado (não achei "${agente}" no PATH)`),
    pastaDoEspaco: (espacoId) => lerEspacoSalvo(espacoId)?.pasta ?? '',
    // fora da thread principal: numa pasta de rede fora do ar o sistema leva ~20 s para desistir
    chaveDaPasta: async (espacoId) => {
      const pasta = lerEspacoSalvo(espacoId)?.pasta
      if (!pasta) return espacoId
      // pasta de rede recusada ou ainda na pergunta não é tocada: compara pelo caminho dito
      const real = pastaDoEspacoTocavel(pasta, pastaDeRedeLiberada) ? await realpath(resolve(pasta)).catch(() => pasta) : pasta
      return chaveDaPastaReal(pasta, { real: () => real, caixaInsensivel: sistema.caixaInsensivel })
    },
    espacoEhGit: async (espacoId) => {
      const pasta = lerEspacoSalvo(espacoId)?.pasta
      // pasta de rede recusada ou ainda na pergunta não é tocada: "sem git agora"
      if (!pasta || !pastaDoEspacoTocavel(pasta, pastaDeRedeLiberada)) return false
      return (await git(pasta, ['rev-parse', '--is-inside-work-tree'])).saida === 'true'
    },
    // 2.0: item do Claude não começa durante a troca de conta (fica na fila; o vigia o começa quando o login terminar)
    motorParado: (agente) => contaSeguraAbertura(agente),
    abrir: async (item, pedido) => {
      // só abre a janela do espaço se não houver uma pronta: a que já está aberta não vem para a frente
      const aberta = janelaDoEspaco(item.espacoId)
      // (sem foco: nem a janela nova nem a que já está aberta vão para a frente)
      if (!aberta || !janelasProntas.has(aberta.id)) await semRoubarFoco(() => abrirJanelaPronta(item.espacoId))
      const p: PedidoDoAgente = {
        tipo: 'usuario',
        espacoId: item.espacoId,
        acao: 'abrir',
        agente: pedido.agente,
        nome: pedido.nome,
        permissao: pedido.permissao,
        ...(pedido.funcao ? { funcao: pedido.funcao } : {}),
        ...(pedido.modelo ? { modelo: pedido.modelo } : {}),
        ...(pedido.esforco ? { esforco: pedido.esforco } : {}),
        ...(pedido.andarNovo ? { andarNovo: pedido.andarNovo } : {}),
        ...(pedido.decisor ? { decisor: pedido.decisor } : {})
      }
      return pedirAJanela(p, {
        prazo: PRAZO_DE_ABRIR_DO_AUTO,
        // a janela terminou depois do prazo (andar lento): o item já virou erro, então o cartão que nasceu fica órfão; fecha
        depois: (r) => {
          if (!r.ok || !r.id) return
          const s = sessaoPorId(r.id)
          if (s) void semRoubarFoco(() => fecharCartoesDepoisDaResposta([s])).catch(() => undefined)
          const andar = r.andarId ? ` O andar "${p.andarNovo?.nome ?? r.andarId}" ficou criado, sem trabalho: apague-o pelo quadro se não o quiser.` : ''
          aplicarNoKanban(item.espacoId, { tipo: 'comentar', numero: item.numero, texto: `Auto: a janela demorou para abrir o agente; o cartão que nasceu atrasado foi fechado.${andar}` }, QUEM_DO_AUTO)
        }
      })
    },
    digitar: (item, cartao, texto) => digitarNoCartao(daFila(), item, cartao, texto),
    pegar: (item, cartao) => {
      const r = aplicarNoKanban(item.espacoId, { tipo: 'pegar', numero: item.numero, para: cartao }, QUEM_DO_AUTO)
      return r.ok ? { ok: true } : { ok: false, erro: r.erro }
    },
    moverParaRevisao: (item, comentario) => {
      const r = moverPeloAuto(item.espacoId, item.numero, 'revisao', comentario)
      return r.ok ? { ok: true, ...(r.aviso ? { aviso: r.aviso } : {}) } : { ok: false, erro: r.erro }
    },
    comentar: (espacoId, numero, texto) => {
      aplicarNoKanban(espacoId, { tipo: 'comentar', numero, texto }, QUEM_DO_AUTO)
    },
    devolverTarefa: (item, comentario) => {
      try {
        const { colunas, tarefas } = tarefasDoKanban(item.espacoId)
        const tarefa = tarefas.find((t) => t.numero === item.numero)
        if (!tarefa) return { ok: true }
        const lida = { tarefa, colunas }
        // o cartão do agente (que não existe mais) sai de quem trabalha na tarefa
        if (item.cartao) aplicarNoKanban(item.espacoId, { tipo: 'soltar', numero: item.numero, quem: item.cartao }, QUEM_DO_AUTO)
        let aviso: string | undefined
        const atual = lida.colunas.find((c) => c.id === lida.tarefa.coluna)
        const origem = item.origem ? lida.colunas.find((c) => c.id === item.origem) : undefined
        if (item.origem && lida.tarefa.coluna !== item.origem) {
          // só devolve se ela ainda está onde o Auto a pôs: se o usuário a levou para outro lugar, a decisão é dele
          if (lida.tarefa.coluna !== colunaDeTrabalho(lida.colunas).id) aviso = `a tarefa já estava em "${atual?.nome ?? '?'}" e ficou lá`
          else if (!origem) aviso = 'a coluna de onde ela saiu não existe mais; a tarefa ficou onde estava'
          else {
            const m = aplicarNoKanban(item.espacoId, { tipo: 'mover', numero: item.numero, coluna: origem.id }, QUEM_DO_AUTO)
            if (!m.ok) aviso = `não consegui devolvê-la a "${origem.nome}": ${m.erro}`
          }
        }
        const c = aplicarNoKanban(item.espacoId, { tipo: 'comentar', numero: item.numero, texto: aviso ? `${comentario} (${aviso})` : comentario }, QUEM_DO_AUTO)
        return c.ok ? { ok: true, ...(aviso ? { aviso } : {}) } : { ok: false, erro: c.erro }
      } catch (e) {
        return { ok: false, erro: e instanceof Error ? e.message : String(e) }
      }
    },
    limparAndar: async (item) => {
      const pasta = item.pasta ?? ''
      const andarId = item.andarId ?? ''
      if (!pasta || !andarId) return { estado: 'ficou', texto: '' }
      // só olha (não muda nada): sem trabalho dentro, ou o andar fica e o texto diz onde
      const livre = await andarSemTrabalho(pasta)
      if (!livre.vazio) return { estado: 'ficou', texto: `O andar ficou (${livre.motivo}): ${pasta}` }
      // quem tira o andar da lista do espaço é a janela dele; sem ela pronta (app recém-aberto) espera, sem abrir janela nenhuma
      const janela = janelaDoEspaco(item.espacoId)
      if (!janela || !janelasProntas.has(janela.id)) return { estado: 'sem-janela', texto: `O andar está vazio e será apagado quando o espaço abrir (${pasta}).` }
      const r = await pedirAJanela({ tipo: 'usuario', espacoId: item.espacoId, acao: 'apagar-andar', andarId })
      return r.ok ? { estado: 'apagado', texto: `O andar criado pelo Auto estava vazio: ${r.texto ?? 'apagado.'}` } : { estado: 'ocupado', texto: `O andar ficou em ${pasta}: ${r.erro}` }
    },
    vista: async (item) => {
      const s = item.cartao ? sessaoPorId(item.cartao) : undefined
      // 2.0: enquanto a troca de conta reabre o cartão (Chat ou Terminal), o vigia não conclui nada do item
      const reabrindo = (): boolean => !!s && !s.fim && (!!s.abrindoNaConta || !!s.esperandoConta)
      const emReabertura = { reabrindo: true, existe: true, situacao: 'trabalhando' as const, emSegundoPlano: false, fechadoDeProposito: false }
      if (reabrindo()) return emReabertura
      const existe = !!s && !!s.processo && !s.fim
      if (!s || !existe) return { existe: false, situacao: 'encerrado', emSegundoPlano: false, fechadoDeProposito: item.cartao ? fechadoDeProposito(item.cartao) : false }
      const vista = {
        existe: true,
        situacao: situacaoNaTela(s, await telaDe(s, 80)),
        emSegundoPlano: s.espec.agente === 'claude' && emSegundoPlano(await telaDe(s, 6)),
        fechadoDeProposito: fechadoDeProposito(s.id),
        esperandoDecisor: await decisorOcupado(item)
      }
      // a reabertura pode ter começado durante a leitura da tela
      return reabrindo() ? emReabertura : vista
    },
    fecharCartao: async (_espacoId, cartao) => {
      const s = sessaoPorId(cartao)
      if (s) await semRoubarFoco(() => fecharCartoesDepoisDaResposta([s]))
    },
    mudou: (espacoId) => {
      avisarTodas({ tipo: 'kanban-auto', espacoId })
      // a bandeja conta os itens abertos: o app fica enquanto houver tarefa na fila ou rodando
      avisarLigadosMudaram()
    },
    chamar: (item, motivo) => {
      avisarTodas({ tipo: 'kanban-auto-atencao', espacoId: item.espacoId, numero: item.numero, titulo: item.titulo, motivo })
      const oQue = { pergunta: 'espera você (uma pergunta)', duvida: 'tem uma dúvida para você', erro: 'parou com erro', 'segundo-plano': 'espera um comando em segundo plano' }[motivo]
      avisarNaBandeja('Orkester · Auto', `A tarefa #${item.numero} ${oQue}.`)
    }
  }
}

function filaViva(): FilaDoAuto {
  if (!fila) throw new Error('o Auto ainda não foi iniciado')
  return fila
}

/** Registra os canais da página e liga a fila e o vigia. Chamado no `whenReady`, depois do `registrarKanban`. */
export function registrarKanbanAuto(): void {
  fila = criarFilaDoAuto(dependencias())
  const f = fila
  const texto = (v: unknown): string => String(v)
  const falha = (e: unknown): ResultadoDoAuto => ({ ok: false, erro: e instanceof Error ? e.message : String(e) })
  ipcMain.handle(CANAIS_KANBAN_AUTO.ler, (_evento, espacoId: unknown): EstadoDoAuto => f.estado(texto(espacoId)))
  ipcMain.handle(CANAIS_KANBAN_AUTO.rodar, async (evento, espacoId: unknown, numero: unknown, opcoes: unknown): Promise<ResultadoDoAuto> => {
    try {
      // tudo aqui é do usuário, pela janela dona do espaço
      exigirDono(evento, texto(espacoId))
      return await f.porNaFila(texto(espacoId), Number(numero), opcoes as OpcoesDoAuto)
    } catch (e) {
      return falha(e)
    }
  })
  ipcMain.handle(CANAIS_KANBAN_AUTO.porVarias, async (evento, espacoId: unknown, numeros: unknown, opcoes: unknown): Promise<ResultadoDoLote> => {
    try {
      exigirDono(evento, texto(espacoId))
      return await f.porVarias(texto(espacoId), Array.isArray(numeros) ? numeros.map(Number) : [], opcoes as OpcoesDoAuto)
    } catch (e) {
      return { ok: false, erro: e instanceof Error ? e.message : String(e) }
    }
  })
  ipcMain.handle(CANAIS_KANBAN_AUTO.tirarLote, (evento, espacoId: unknown, loteId: unknown): ResultadoDoAuto => {
    try {
      exigirDono(evento, texto(espacoId))
      return f.tirarLote(texto(espacoId), texto(loteId))
    } catch (e) {
      return falha(e)
    }
  })
  ipcMain.handle(CANAIS_KANBAN_AUTO.tirar, (evento, espacoId: unknown, numero: unknown): ResultadoDoAuto => {
    try {
      exigirDono(evento, texto(espacoId))
      return f.tirarDaFila(texto(espacoId), Number(numero))
    } catch (e) {
      return falha(e)
    }
  })
  ipcMain.handle(CANAIS_KANBAN_AUTO.limite, (_evento, valor: unknown): ResultadoDoAuto => f.definirLimite(valor))
  ipcMain.handle(CANAIS_KANBAN_AUTO.dispensar, (evento, espacoId: unknown, itemId: unknown): ResultadoDoAuto => {
    try {
      exigirDono(evento, texto(espacoId))
      return f.dispensar(texto(espacoId), texto(itemId))
    } catch (e) {
      return falha(e)
    }
  })
  ipcMain.handle(CANAIS_KANBAN_AUTO.confiancaDoRepositorio, async (_evento, espacoId: unknown): Promise<{ confiavel: boolean; raiz: string | null }> => {
    try {
      return await confiancaDoRepositorio(texto(espacoId))
    } catch {
      return { confiavel: false, raiz: null }
    }
  })
  ipcMain.handle(CANAIS_KANBAN_AUTO.confiarNoRepositorio, async (evento, espacoId: unknown): Promise<ResultadoDoAuto> => {
    try {
      // é um OK do usuário, pela janela dona do espaço
      exigirDono(evento, texto(espacoId))
      return await confiarNoRepositorio(texto(espacoId))
    } catch (e) {
      return falha(e)
    }
  })
  f.iniciar()
}

/** Para fechar o app: tira o vigia. Os itens rodando ficam gravados e viram `erro` na próxima carga. */
export function pararKanbanAuto(): void {
  fila?.parar()
}

// ---------- o que os outros módulos usam ----------

/** O item rodando que usa este cartão (`ork entregar`, C1). `undefined` = o cartão não é do Auto. */
export function itemDoCartao(cartaoId: string): ItemDoAuto | undefined {
  return filaViva().itemDoCartao(cartaoId)
}

/** `ork entregar` de um cartão do Auto: o comentário já pronto na tarefa + Revisão + vaga liberada (C1). */
export function receberEntrega(item: ItemDoAuto, texto: string, extra?: { arquivo?: string }): Promise<ResultadoDoAuto> {
  return filaViva().receberEntrega(item, texto, extra)
}

/** `ork entregar --duvida` (C4): comentário "Dúvida para você: …" e `atencao: 'duvida'`; a tarefa não sai da coluna. */
export function duvida(item: ItemDoAuto, texto: string): ResultadoDoAuto {
  return filaViva().duvida(item, texto)
}

/** A tarefa está `comecando` ou `rodando` no Auto? `main/kanban.ts` recusa apagar (decisão 9). */
export function tarefaRodandoNoAuto(espacoId: string, numero: number): boolean {
  return filaViva().tarefaRodando(espacoId, numero)
}

/** Apagar uma tarefa que só está na fila tira o item junto. `true` = tirou. */
export function tirarTarefaApagada(espacoId: string, numero: number): boolean {
  return filaViva().tirarTarefaApagada(espacoId, numero)
}

/** A fila, o limite e o uso para o `ork kanban auto` e o MCP (leitura). */
export function estadoDoAuto(espacoId: string): EstadoDoAuto {
  return filaViva().estado(espacoId)
}

/** Pôr na fila (`ork kanban auto rodar`, MCP e a página usam este). Só o usuário: quem chama já conferiu que não é agente. */
export function rodarNoAuto(espacoId: string, numero: number, opcoes: OpcoesDoAuto): Promise<ResultadoDoAuto> {
  return filaViva().porNaFila(espacoId, numero, opcoes)
}

/** Várias de uma vez (`ork kanban auto rodar 12 15` e o MCP). Só o usuário, como o de uma. */
export function rodarVariasNoAuto(espacoId: string, numeros: number[], opcoes: OpcoesDoAuto): Promise<ResultadoDoLote> {
  return filaViva().porVarias(espacoId, numeros, opcoes)
}

export function tirarDoAuto(espacoId: string, numero: number): ResultadoDoAuto {
  return filaViva().tirarDaFila(espacoId, numero)
}

export function limiteDoAuto(valor: unknown): ResultadoDoAuto {
  return filaViva().definirLimite(valor)
}

/** Quantas tarefas do Auto terminaram (e foram para revisão) desde `desde` (ms): é o balão da bandeja com a fila esvaziada. */
export function tarefasProntasDoAuto(desde: number): number {
  return fila ? fila.prontasDesde(desde) : 0
}

/** Quantos itens abertos há (fila, começando, rodando): é o que a bandeja conta (A4). */
export function itensAbertosDoAuto(): number {
  return fila ? fila.abertos() : 0
}
