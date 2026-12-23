import { type Andar, type ArvoreDeCodigo, type No, type NoTerminal, type Plano, PRESETS_PADRAO } from '../../../shared/modelo'
import { type PedidoDoAgente, type RespostaAoAgente } from '../../../shared/api'
import { modeloEfetivo, rotuloModelo, TEXTO_PADRAO } from '../../../shared/modelos'
import { juntarCatalogo, textoDoRelatorio } from '../../../shared/catalogo'
import { abrir, fechar, mudarModelo, passar } from '../../../shared/quadro/transformacoes'
import { acharAlvos, mexerNoQuadro, nomesDosOutrosPlanos } from '../../../shared/quadro/agente'
import { resumoDaPartitura } from '../../../shared/quadro/partituras'
import { alcanca, alcancaveisPor, bandasDoPlano, cordasDaBanda, membrosDaBanda } from '../../../shared/quadro/bandas'
import { ehFora, mapearPlanos, mudarPlano as mudarPlanoDoEspaco } from '../../../shared/planos'
import { abrirNoPlano, acharDecisorNoPlano, comPermissao, ligarPorCorda, planoDoAndar } from '../../../shared/abrirNoAndar'
import { PAPEL_DO_DECISOR } from '../../../shared/kanbanAuto'
import { centroDaTela } from '../quadro/geometria'
import { arrumarArvores, contarArquivos, criarArvore, desfazerArvore, entregarArquivos, mostrarArquivoNaArvore, usarArvore } from './arvores'
import { criarBandaNoQuadro, trocarAgenteDoCartao } from './bandas'
import { ARVORE_PRINCIPAL, arvoresDoTerminal } from './codigo'
import { definirFuncoes, entregarPrimeiroPedido, salvarPartitura, subirPartitura } from './espacos'
import { apagarAndar, criarAndar } from './andares'
import { acharNo, agora, novoId } from './nos'
import { andarAtual, cortarHistoricoDe, definir, estado, mudarEspaco, mudarPlano, planoAtual, registrarHistorico } from './nucleo'
import { fechadosPorAgente } from './terminais'
import { religarDepoisDaTroca } from '../chat/usarChat'

/** A primeira linha do prompt de uma função, para caber numa lista. */
const primeiraLinha = (texto: string): string => texto.split(/\r?\n/)[0].slice(0, 80)

/** O agente mexendo nas próprias árvores de código pelo `ork arvore`. */
function atenderArvore(pedido: Extract<PedidoDoAgente, { tipo: 'arvore' }>): RespostaAoAgente {
  const terminal = acharNo(pedido.id)
  if (terminal?.tipo !== 'terminal') return { ok: false, erro: 'o seu cartão não está no andar à mostra desta janela' }
  const nome = (pedido.nome ?? '').trim()
  const porNome = (): ArvoreDeCodigo | undefined =>
    arvoresDoTerminal(terminal).find((a) => (a.nome || 'principal').toLowerCase() === nome.toLowerCase())
  const emUso = (): string =>
    arvoresDoTerminal(terminal).find((a) => a.id === (terminal.arvoreAtiva ?? ARVORE_PRINCIPAL))?.nome || 'principal'
  if (pedido.acao === 'lista') {
    const linhas = arvoresDoTerminal(terminal).map((a) => {
      const minha = a.id === (terminal.arvoreAtiva ?? ARVORE_PRINCIPAL)
      const total = contarArquivos(terminal.id, a.id)
      return `${minha ? '*' : ' '} "${a.nome || 'principal'}" · ${total} arquivo(s)${minha ? ' · em uso' : ''}`
    })
    return { ok: true, texto: ['Suas árvores de código:', ...linhas].join('\n') }
  }
  if (pedido.acao === 'nova') {
    const nova = criarArvore(terminal.id, nome)
    return nova
      ? { ok: true, texto: `Árvore "${nova.nome}" pronta; os próximos arquivos nascem nela.` }
      : { ok: false, erro: 'diga o nome da árvore' }
  }
  if (pedido.acao === 'usar') {
    const achada = porNome()
    if (!achada) return { ok: false, erro: `você não tem a árvore "${nome}"; crie com: ork arvore nova "${nome}"` }
    usarArvore(terminal.id, achada.id)
    return { ok: true, texto: `Os próximos arquivos vão para a árvore "${achada.nome || 'principal'}".` }
  }
  /**
   * Entregar um arquivo a outro agente: o cartão continua no quadro, com o histórico dele, e passa para a
   * coluna de quem vai mexer agora. É o conserto certo para o palpite de dono — e é como o maestro repassa
   * o trabalho de um agente que ele fechou, em vez de deixar cartão pendurado em quem já foi.
   */
  if (pedido.acao === 'dar') {
    const plano = planoAtual()
    if (!plano) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }
    const destino = plano.nos.find(
      (n): n is NoTerminal => n.tipo === 'terminal' && n.nome.toLowerCase() === nome.toLowerCase()
    )
    if (!destino) return { ok: false, erro: `não achei o agente "${nome}" no andar à mostra. Veja \`ork quadro\`.` }
    if (destino.id === terminal.id) return { ok: false, erro: 'esse arquivo já é seu' }
    // entregar põe o cartão na coluna do outro e mexe no quadro dele: vale a mesma regra da corda
    if (!alcancaveisPor(plano, terminal.id).has(destino.id)) {
      return { ok: false, erro: `"${destino.nome}" não está ao seu alcance: entregue a quem você abriu ou a quem está ligado a você` }
    }
    const entregues = entregarArquivos(terminal.id, destino.id, pedido.arquivos ?? [])
    if (!entregues) return { ok: false, erro: 'nenhum desses arquivos está na sua lista; só se entrega arquivo seu' }
    return { ok: true, texto: `Entreguei ${entregues} arquivo(s) para "${destino.nome}".` }
  }
  if (pedido.acao === 'desfazer') {
    const achada = porNome()
    if (!achada || achada.id === ARVORE_PRINCIPAL) return { ok: false, erro: 'a principal não se desfaz; diga o nome de outra' }
    desfazerArvore(terminal.id, achada.id)
    return { ok: true, texto: `Desfiz a árvore "${achada.nome}"; os arquivos dela voltaram para a principal.` }
  }
  const alvo = nome ? porNome() : undefined
  if (nome && !alvo) return { ok: false, erro: `você não tem a árvore "${nome}"` }
  const onde = alvo?.nome || emUso()
  const feitos = (pedido.arquivos ?? []).filter((caminho) => mostrarArquivoNaArvore(terminal.id, caminho, alvo?.id))
  if (!feitos.length) return { ok: false, erro: 'nenhum arquivo foi mostrado; eles precisam estar numa pasta do quadro' }
  return { ok: true, texto: `Mostrei ${feitos.length} arquivo(s) na árvore "${onde}".` }
}

/**
 * Troca de agente pelo `ork`. Só nos cartões que o próprio agente abriu: trocar encerra um processo, e
 * encerrar trabalho de outro (ou o seu, no meio do comando) não é dele. O preset é o do usuário para aquele
 * agente, como no `ork abrir`.
 */
function atenderTroca(pedido: Extract<PedidoDoAgente, { tipo: 'trocar' }>): RespostaAoAgente {
  const plano = planoAtual()
  if (!plano) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }
  const achados = acharAlvos(plano, [pedido.alvo])
  if (typeof achados === 'string') return { ok: false, erro: achados }
  const alvo = achados[0]
  if (alvo.tipo !== 'terminal') return { ok: false, erro: 'só cartão de agente troca de agente' }
  if (alvo.id === pedido.id) return { ok: false, erro: 'você não troca o seu próprio cartão: isso encerraria você no meio deste comando' }
  if (alvo.criadoPor !== pedido.id) return { ok: false, erro: `"${alvo.nome}" não foi aberto por você; só trocar o que é seu` }
  const preset =
    estado.preferencias.presets.find((p) => p.agente === pedido.agente) ?? PRESETS_PADRAO.find((p) => p.agente === pedido.agente)!
  const feito = trocarAgenteDoCartao(alvo.id, preset, true)
  return 'erro' in feito ? { ok: false, erro: feito.erro } : { ok: true, texto: feito.texto }
}

/**
 * Troca de modelo/esforço de um cartão vivo: grava no nó (a `sessao` fica) e manda o main reabrir o processo, que
 * retoma a conversa. `dono` vazio é o usuário (MCP), que mexe em qualquer cartão; de agente, só no que ele abriu.
 * Que o agente está livre quem confere é o processo principal, antes de o pedido chegar aqui.
 */
function atenderModelo(pedido: { alvo: string; modelo?: string; esforco?: string; dono?: string }): RespostaAoAgente {
  return trocarModeloDoCartao(pedido, planoAtual())
}

/**
 * 1.9.15 (D-11): a troca do `ork modelo`, exportada para o menu da pílula do chat. `plano`: onde o cartão está (o `ork`
 * passa o plano à mostra; a pílula, o plano do cartão, que pode ser o `fora`). Mesma regra e mesmo texto do `ork modelo`.
 */
export function trocarModeloDoCartao(pedido: { alvo: string; modelo?: string; esforco?: string; dono?: string }, plano: Plano | null | undefined): RespostaAoAgente {
  if (!plano) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }
  const antigo = plano.nos.find((n) => n.id === pedido.alvo)
  const antes = antigo?.tipo === 'terminal' ? { agente: antigo.agente, motor: antigo.motor, comando: antigo.comando } : undefined
  const feito = mudarModelo(plano, { id: pedido.alvo, modelo: pedido.modelo, esforco: pedido.esforco, dono: pedido.dono, porAgente: pedido.dono !== undefined })
  if ('erro' in feito) return { ok: false, erro: feito.erro }
  if (plano === planoAtual()) mudarPlano(() => feito.plano, false)
  else mudarEspaco((e) => mudarPlanoDoEspaco(e, plano, () => feito.plano), false)
  // o `sincronizar` sai no mesmo instante, então o main já tem a espec nova quando o pedido de reabrir chega
  window.ork.terminal.trocar(feito.id, antes)
  // Codex em chat só ajusta modelo/esforço: não há processo novo, o turno segue e o religar apagaria a fala parcial (o retrato não a guarda)
  const noTrocado = feito.plano.nos.find((n) => n.id === feito.id)
  if (!(noTrocado?.tipo === 'terminal' && noTrocado.agente === 'codex' && noTrocado.motor === 'chat')) religarDepoisDaTroca(feito.id)
  return { ok: true, texto: textoDaTroca(feito.plano.nos.find((n) => n.id === feito.id), feito.nome, pedido, feito.texto) }
}

/**
 * O que o `ork modelo` responde: o modelo e o esforço que o processo passa a rodar (os efetivos, lidos do comando),
 * e quando só um dos dois mudou, o que ficou no outro, para o agente não achar que o esforço foi zerado.
 */
function textoDaTroca(no: No | undefined, nome: string, pedido: { modelo?: string; esforco?: string }, padrao: string): string {
  if (!no || no.tipo !== 'terminal') return padrao
  const rotulo = rotuloModelo(no)
  if (!rotulo) return padrao
  const { modelo, esforco } = modeloEfetivo(no.agente, no.comando, no.modelo, no.esforco)
  const ficou: string[] = []
  if (pedido.modelo === undefined) ficou.push(`o modelo ficou em ${modelo ?? TEXTO_PADRAO}`)
  if (pedido.esforco === undefined) ficou.push(`o esforço ficou em ${esforco ?? `${TEXTO_PADRAO} do motor`}`)
  const detalhe = ficou.length ? ` (${ficou.join('; ')})` : ''
  // Codex em chat não reabre: o modelo e o esforço novos valem a partir da próxima mensagem
  if (no.agente === 'codex' && no.motor === 'chat') return `"${nome}" com ${rotulo}${detalhe}; vale a partir da próxima mensagem, a conversa continua.`
  return `"${nome}" reaberto com ${rotulo}${detalhe}; a conversa continua.`
}

/** Bandas pelo `ork`: listar as do andar à mostra (com quem está dentro) e criar uma em volta de cartões. */
function atenderBanda(pedido: Extract<PedidoDoAgente, { tipo: 'banda' }>): RespostaAoAgente {
  const plano = planoAtual()
  if (!plano) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }
  if (pedido.acao === 'lista') {
    const bandas = bandasDoPlano(plano)
    const linhas = bandas.map((b) => {
      const dentro = membrosDaBanda(plano, b.id)
      const ligada = cordasDaBanda(plano, b.id).length
      return [
        `  "${b.nome}" — ${dentro.length ? dentro.map((n) => `"${n.nome}"`).join(', ') : 'vazia'}`,
        `    moldura de (${Math.round(b.x)}, ${Math.round(b.y)}) a (${Math.round(b.x + b.largura)}, ${Math.round(b.y + b.altura)})${
          ligada ? ` · ${ligada} corda(s) na banda` : ''
        }`
      ].join('\n')
    })
    return {
      ok: true,
      texto: linhas.length
        ? [
            'Bandas deste andar (quem está dentro da moldura fala com todos os de dentro):',
            ...linhas,
            'Para pôr um agente num time, mova o cartão para dentro da moldura (`ork mover "Nome" --x N --y N`).'
          ].join('\n')
        : 'Nenhuma banda neste andar. Crie uma com `ork banda criar "Nome" <cartão>...`.'
    }
  }
  const achados = pedido.alvos?.length ? acharAlvos(plano, pedido.alvos) : []
  if (typeof achados === 'string') return { ok: false, erro: achados }
  const eu = acharNo(pedido.id)
  const onde = eu ? { x: eu.x + eu.largura / 2, y: eu.y + eu.altura + 200 } : { x: 0, y: 0 }
  const feito = criarBandaNoQuadro(pedido.nome ?? '', achados.map((no) => no.id), onde)
  return 'erro' in feito ? { ok: false, erro: feito.erro } : { ok: true, texto: feito.texto }
}

/**
 * Partituras pelo `ork`: listar, subir um time e guardar o que está no quadro como partitura.
 *
 * Subir entra no desfazer (é o `subirPartitura` que registra); guardar não mexe no quadro, mexe nas
 * preferências. O time sobe à direita do cartão de quem pediu, ligado a ele, como o `ork abrir`.
 */
/**
 * O usuário falando pelo cano, com uma chave (um cliente MCP). Não há cartão de origem: nada nasce com
 * dono nem com corda, exatamente como quando ele faz pela tela. A corda é permissão **entre agentes**;
 * entre o dono e o quadro dele não existe fronteira nenhuma a respeitar.
 */
function atenderUsuario(pedido: Extract<PedidoDoAgente, { tipo: 'usuario' }>): RespostaAoAgente | Promise<RespostaAoAgente> {
  const espaco = estado.espaco
  const plano = planoAtual()
  if (!espaco || !plano) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }
  const andar = andarAtual()
  const onde = `Espaço "${espaco.nome}" · ${andar ? `andar "${andar.nome}"` : 'térreo'}`

  if (pedido.acao === 'quadro') {
    // `eu` vazio: ninguém é marcado como "você" na leitura, porque quem pergunta não tem cartão
    const feito = mexerNoQuadro(plano, { acao: 'ler', eu: '', onde }, { novoId, agora, alcanca })
    return 'erro' in feito ? { ok: false, erro: feito.erro } : { ok: true, texto: feito.texto }
  }

  if (pedido.acao === 'modelo') return atenderModelo({ alvo: pedido.alvo ?? '', modelo: pedido.modelo, esforco: pedido.esforco })

  // 1.9.11: o Auto apaga o andar vazio de uma tarefa que deu erro (o main já conferiu que está vazio; o git recusa o resto: sem forçar, ramo com -d)
  if (pedido.acao === 'apagar-andar') {
    if (!pedido.andarId) return { ok: false, erro: 'diga o andar' }
    if (!espaco.andares.some((a) => a.id === pedido.andarId)) return { ok: true, texto: 'o andar já não estava mais no espaço.' }
    return apagarAndar(pedido.andarId, true, false, true).then(
      (r) => (r.ok ? { ok: true as const, texto: r.mensagem } : { ok: false as const, erro: r.mensagem }),
      (e: unknown) => ({ ok: false as const, erro: e instanceof Error ? e.message : String(e) })
    )
  }

  if (pedido.acao === 'partitura') {
    const nome = (pedido.nome ?? '').trim()
    if (!nome) return { ok: false, erro: 'diga o nome da partitura' }
    const guardada = (estado.preferencias.partituras ?? []).find((p) => p.nome.toLowerCase() === nome.toLowerCase())
    if (!guardada) {
      const quais = (estado.preferencias.partituras ?? []).map((p) => `"${p.nome}"`).join(', ')
      return { ok: false, erro: `não existe a partitura "${nome}"${quais ? `; as que existem: ${quais}` : ''}` }
    }
    // sem dono: o time é do usuário, como o que ele sobe pelo botão. O lugar é o canto de cima à esquerda,
    // e o arranjo desce sozinho até achar espaço livre (ver `cantoLivre` em partituras.ts).
    const feito = subirPartitura(guardada, 120, 120)
    return 'erro' in feito ? { ok: false, erro: feito.erro } : { ok: true, texto: feito.texto }
  }

  // abrir para o Auto (1.9.11): andar sem ir até ele, permissão e decisor — é assíncrono (cria o andar no git)
  if (pedido.permissao || pedido.andarNovo || pedido.andarId || pedido.decisor) return abrirParaOAuto(pedido)

  // abrir: o mesmo caminho do agente, com criador vazio — o cartão nasce solto
  const ambiente = {
    presets: estado.preferencias.presets,
    funcoes: estado.preferencias.funcoes ?? [],
    presetsPadrao: PRESETS_PADRAO,
    novoId,
    agora,
    // nasce no meio da tela do usuário, e não no fim do quadro
    centro: centroDaTela(plano.camera)
  }
  const resultado = abrir(espaco, {
    tipo: 'abrir',
    espacoId: pedido.espacoId,
    criador: '',
    agente: pedido.agente,
    preset: pedido.preset,
    nome: pedido.nome,
    pasta: pedido.pasta,
    funcao: pedido.funcao,
    modelo: pedido.modelo,
    esforco: pedido.esforco,
    // 1.9.14: MCP `abrir_cartao fora:true` nasce no plano `fora` (conversa só no Chat)
    ...(pedido.fora ? { fora: true } : {})
  }, ambiente)
  if (!resultado.resposta.ok) return resultado.resposta
  mudarEspaco(() => resultado.espaco, false)
  return resultado.resposta
}

/**
 * 1.9.11 (Auto), frente B. `abrir` do usuário com `andarNovo`/`andarId` (o cartão nasce lá sem o usuário ir até lá),
 * `permissao` (flags no comando) e `decisor` (acha ou abre, no MESMO plano do cartão, e liga por corda).
 *
 * Ordem (decisão 10 do plano): cria o andar → abre o cartão → só então o decisor. Se o cartão falhar, o andar novo é
 * desfeito (worktree e ramo saem; sem forçar, o ramo não tem commit). O decisor vem depois do cartão de propósito: se
 * ele já estivesse rodando no andar, a pasta ficaria presa e o desfazer não conseguiria apagá-la. Tudo que muda o quadro
 * (cartão, permissão, decisor, corda) entra num único `mudarEspaco`, calculado do espaço lido agora.
 */
async function abrirParaOAuto(pedido: Extract<PedidoDoAgente, { tipo: 'usuario' }>): Promise<RespostaAoAgente> {
  if (pedido.andarNovo && pedido.andarId) return { ok: false, erro: 'andarNovo e andarId juntos: escolha um só' }
  if (pedido.fora) return { ok: false, erro: 'conversa só no Chat (fora) não tem andar, permissão nem decisor do Auto; abra sem esses campos' }
  const inicial = estado.espaco
  if (!inicial) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }

  // sem andarId/andarNovo o Auto trabalha no térreo (pasta do espaço), nunca no andar que está à mostra
  let alvo: string | null = null
  let criado: Andar | null = null
  if (pedido.andarId) {
    if (!inicial.andares.some((a) => a.id === pedido.andarId)) return { ok: false, erro: 'o andar pedido não existe neste espaço; nada foi aberto' }
    alvo = pedido.andarId
  } else if (pedido.andarNovo) {
    try {
      criado = await criarAndar(String(pedido.andarNovo.nome ?? ''), true, { ir: false })
    } catch (erro) {
      return { ok: false, erro: `não consegui criar o andar: ${erro instanceof Error ? erro.message : String(erro)}; nada foi aberto` }
    }
    alvo = criado.id
  }

  const desfazer = async (motivo: string): Promise<RespostaAoAgente> => {
    if (!criado) return { ok: false, erro: motivo }
    const r = await apagarAndar(criado.id, true, false, true).catch((erro: unknown): { ok: false; mensagem: string } => ({ ok: false, mensagem: erro instanceof Error ? erro.message : String(erro) }))
    return { ok: false, erro: r.ok ? `${motivo}; o andar novo foi desfeito` : `${motivo}; não consegui desfazer o andar "${criado.nome}": ${r.mensagem}` }
  }

  // cartões com processo de pé: o decisor não pode ser um que já saiu (sem a lista, nenhum conta e abre outro)
  let vivos = new Set<string>()
  if (pedido.decisor) {
    const situacoes = await window.ork.terminal.contextos(pedido.espacoId).catch(() => [])
    vivos = new Set(situacoes.filter((c) => c.situacao !== 'encerrado').map((c) => c.id))
  }
  const espaco = estado.espaco
  if (!espaco || espaco.id !== pedido.espacoId) return desfazer('o espaço deixou de estar à mostra nesta janela')
  const planoAlvo = planoDoAndar(espaco, alvo)
  if (!planoAlvo) return desfazer('o andar sumiu antes de o cartão abrir')
  const ambiente = {
    presets: estado.preferencias.presets,
    funcoes: estado.preferencias.funcoes ?? [],
    presetsPadrao: PRESETS_PADRAO,
    novoId,
    agora,
    centro: centroDaTela(planoAlvo.camera)
  }
  const pedirAbrir = (extra: { funcao?: string; nome?: string }): Extract<PedidoDoAgente, { tipo: 'abrir' }> => ({
    tipo: 'abrir',
    espacoId: pedido.espacoId,
    criador: '',
    agente: pedido.agente,
    preset: pedido.preset,
    pasta: pedido.pasta,
    ...extra
  })
  const cartao = abrirNoPlano(espaco, alvo, { ...pedirAbrir({ funcao: pedido.funcao, nome: pedido.nome }), modelo: pedido.modelo, esforco: pedido.esforco }, ambiente)
  if (!cartao.resposta.ok) return desfazer(cartao.resposta.erro)
  const idCartao = cartao.resposta.id!
  let proximo = comPermissao(cartao.espaco, idCartao, pedido.permissao)

  let decisor: { id: string; nome: string; aberto: boolean } | undefined
  let aviso = cartao.resposta.aviso
  let papelDoDecisor: string | undefined
  if (pedido.decisor) {
    const achado = acharDecisorNoPlano(planoDoAndar(proximo, alvo)!, pedido.decisor.funcao, { vivos, excluir: idCartao })
    if (achado) {
      decisor = { ...achado, aberto: false }
    } else {
      // o decisor nasce no plano do cartão (não há corda entre andares); agente do preset padrão, sem criador
      const novoDecisor = abrirNoPlano(proximo, alvo, pedirAbrir({ funcao: pedido.decisor.funcao }), ambiente)
      if (novoDecisor.resposta.ok) {
        proximo = novoDecisor.espaco
        decisor = { id: novoDecisor.resposta.id!, nome: novoDecisor.resposta.nome!, aberto: true }
        papelDoDecisor = [novoDecisor.resposta.texto, PAPEL_DO_DECISOR].filter(Boolean).join('\n\n')
      } else {
        aviso = [aviso, `o decisor "${pedido.decisor.funcao}" não abriu (${novoDecisor.resposta.erro}); as dúvidas ficam para o usuário`].filter(Boolean).join('; ')
      }
    }
    if (decisor) {
      const ligado = ligarPorCorda(proximo, idCartao, decisor.id, novoId, agora)
      if (ligado) proximo = ligado
      else {
        aviso = [aviso, 'não consegui ligar o decisor ao cartão; as dúvidas ficam para o usuário'].filter(Boolean).join('; ')
        decisor = undefined
      }
    }
  }

  mudarEspaco(() => proximo, false)
  if (decisor?.aberto && papelDoDecisor) entregarPrimeiroPedido(decisor.id, papelDoDecisor)
  const andar = alvo ? proximo.andares.find((a) => a.id === alvo) : undefined
  return {
    ...cartao.resposta,
    ...(aviso ? { aviso } : {}),
    ...(alvo ? { andarId: alvo } : {}),
    pasta: andar?.git?.pasta ?? proximo.pasta,
    ...(criado?.git ? { ramo: criado.git.ramo } : {}),
    ...(decisor ? { decisor } : {})
  }
}

function atenderPartitura(pedido: Extract<PedidoDoAgente, { tipo: 'partitura' }>): RespostaAoAgente {
  const plano = planoAtual()
  if (!plano) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }
  const guardadas = estado.preferencias.partituras ?? []
  if (pedido.acao === 'lista') {
    const linhas = guardadas.map((p) => `  "${p.nome}" — ${resumoDaPartitura(p)}`)
    return {
      ok: true,
      texto: linhas.length
        ? ['Partituras guardadas:', ...linhas, 'Suba uma com `ork partitura usar "Nome"`.'].join('\n')
        : 'Nenhuma partitura guardada ainda. Guarde o time que está no quadro com `ork partitura salvar "Nome"`.'
    }
  }
  const eu = acharNo(pedido.id)
  if (eu?.tipo !== 'terminal') return { ok: false, erro: 'o seu cartão não está no andar à mostra desta janela' }
  const nome = (pedido.nome ?? '').trim()
  if (!nome) return { ok: false, erro: 'diga o nome da partitura' }

  if (pedido.acao === 'salvar') {
    let ids: string[] | null = null
    if (pedido.alvos?.length) {
      const achados = acharAlvos(plano, pedido.alvos)
      if (typeof achados === 'string') return { ok: false, erro: achados }
      ids = achados.map((no) => no.id)
    }
    const erro = salvarPartitura(nome, ids)
    if (erro) return { ok: false, erro }
    const salva = (estado.preferencias.partituras ?? []).find((p) => p.nome.toLowerCase() === nome.slice(0, 80).toLowerCase())
    return { ok: true, texto: `Guardei a partitura "${salva?.nome ?? nome}"${salva ? ` — ${resumoDaPartitura(salva)}` : ''}.` }
  }

  const procurado = nome.toLowerCase()
  const exatas = guardadas.filter((p) => p.nome.toLowerCase() === procurado)
  const quase = exatas.length ? exatas : guardadas.filter((p) => p.nome.toLowerCase().startsWith(procurado))
  if (!quase.length) {
    const quais = guardadas.map((p) => `"${p.nome}"`).join(', ')
    return { ok: false, erro: `não existe a partitura "${nome}"${quais ? `; as que existem: ${quais}` : ' (nenhuma guardada ainda)'}` }
  }
  if (quase.length > 1) return { ok: false, erro: `"${nome}" serve para ${quase.map((p) => `"${p.nome}"`).join(' e ')}; diga o nome inteiro` }
  const feito = subirPartitura(quase[0], eu.x + eu.largura + 80, eu.y, eu.id)
  return 'erro' in feito ? { ok: false, erro: feito.erro } : { ok: true, texto: feito.texto }
}

/**
 * O agente mexendo no quadro pelo `ork` (ler, mover, arrumar, nome, ligar, desligar, anotar, juntar).
 *
 * Diferente dos outros pedidos de agente, **isto entra no desfazer**: o que um agente arrumar errado o
 * usuário desfaz com Ctrl+Z, como se tivesse arrastado ele mesmo. A decisão toda é da função pura; aqui só
 * se aplica o plano que ela devolveu e se rearruma a árvore de código de quem mudou de lugar.
 */
function atenderQuadroDoAgente(pedido: Extract<PedidoDoAgente, { tipo: 'quadro' }>): RespostaAoAgente {
  const espaco = estado.espaco
  const plano = planoAtual()
  if (!espaco || !plano) return { ok: false, erro: 'nenhum espaço aberto nesta janela' }
  // 1.9.14: quem está numa conversa só no Chat não tem cartão no quadro: pode LER o quadro à mostra, não mexer nele
  if (ehFora(espaco, pedido.id)) {
    if (pedido.pedido.acao !== 'ler') return { ok: false, erro: 'você está numa conversa fora do quadro (só no Chat): não tem cartão no quadro para mover, arrumar ou ligar. Só dá para ler o quadro com `ork quadro`.' }
    const lido = mexerNoQuadro(plano, { ...pedido.pedido, eu: pedido.id, onde: `Espaço "${espaco.nome}" · quadro à mostra (você está fora dele, só leitura)` }, { novoId, agora, alcanca })
    return 'erro' in lido ? { ok: false, erro: `${lido.erro} (você está numa conversa fora do quadro: só enxerga os cartões do quadro à mostra, não os de outras conversas)` } : { ok: true, texto: lido.texto }
  }
  const eu = acharNo(pedido.id)
  if (eu?.tipo !== 'terminal') return { ok: false, erro: 'o seu cartão não está no andar à mostra desta janela' }
  const andar = andarAtual()
  const onde = `Espaço "${espaco.nome}" · ${andar ? `andar "${andar.nome}"` : 'térreo'}`
  const feito = mexerNoQuadro(plano, { ...pedido.pedido, eu: pedido.id, onde }, { novoId, agora, alcanca, nomesDeOutrosPlanos: nomesDosOutrosPlanos(espaco, plano), textoDaNota: (arquivo) => estado.notas[arquivo] })
  if ('erro' in feito) return { ok: false, erro: feito.erro }
  if (feito.plano !== plano) {
    registrarHistorico()
    // o plano saiu da função pura a partir do que está à mostra agora (este atendimento é síncrono)
    mudarPlano(() => feito.terminais.reduce((acc, id) => arrumarArvores(acc, id), feito.plano), false)
  }
  return { ok: true, texto: feito.texto }
}

/** Um agente pediu pelo `ork`: abrir, fechar ou passar a responsabilidade de cartões. */
export function atenderAgente(pedido: PedidoDoAgente): RespostaAoAgente | Promise<RespostaAoAgente> {
  // Este atendimento precisa continuar síncrono: o resultado puro abaixo parte do espaço lido agora.
  const e = estado.espaco
  // o espaço do pedido pode não ser o do terminal (`ork abrir --espaco`); chegar aqui é a janela ter trocado de espaço no meio
  if (!e || e.id !== pedido.espacoId) return { ok: false, erro: 'o espaço do pedido não está mais à mostra na janela dele (ela trocou de espaço agora); veja `ork espacos` e tente de novo' }
  // as árvores de código não mexem na topologia dos terminais: a loja desta janela resolve sozinha
  if (pedido.tipo === 'arvore') return atenderArvore(pedido)
  if (pedido.tipo === 'quadro') return atenderQuadroDoAgente(pedido)
  if (pedido.tipo === 'partitura') return atenderPartitura(pedido)
  if (pedido.tipo === 'trocar') return atenderTroca(pedido)
  if (pedido.tipo === 'modelo') return atenderModelo({ alvo: pedido.alvo, modelo: pedido.modelo, esforco: pedido.esforco, dono: pedido.id })
  if (pedido.tipo === 'banda') return atenderBanda(pedido)
  if (pedido.tipo === 'usuario') return atenderUsuario(pedido)
  if (pedido.tipo === 'catalogo') {
    const { funcoes, relatorio } = juntarCatalogo(estado.preferencias.funcoes ?? [], pedido.fichas, estado.preferencias.presets, novoId)
    definirFuncoes(funcoes)
    return { ok: true, texto: textoDoRelatorio(relatorio) }
  }
  if (pedido.tipo === 'funcoes') {
    const lista = estado.preferencias.funcoes ?? []
    const linhas = lista.map((f) => {
      const modelo = rotuloModelo(f)
      return `  "${f.nome}"${modelo ? ` · ${modelo}` : ''}${f.pasta ? ` · pasta ${f.pasta}` : ''} — ${primeiraLinha(f.prompt)}`
    })
    return {
      ok: true,
      texto: lista.length
        ? ['Funções guardadas:', ...linhas].join('\n')
        : 'Nenhuma função guardada ainda. O usuário cria em "Editar funções…", no menu de terminal da barra.'
    }
  }
  const ambiente = {
    presets: estado.preferencias.presets,
    funcoes: estado.preferencias.funcoes ?? [],
    presetsPadrao: PRESETS_PADRAO,
    novoId,
    agora
  }
  const resultado = pedido.tipo === 'abrir' ? abrir(e, pedido, ambiente) : pedido.tipo === 'fechar' ? fechar(e, pedido) : passar(e, pedido, ambiente)
  if (!resultado.resposta.ok) return resultado.resposta
  // Pedidos de agentes são estado operacional: não entram no histórico de desfazer.
  if (pedido.tipo === 'fechar') fechadosPorAgente.add(pedido.id)
  // 1.9.15 (#388): o `passar` dá ao sucessor os visores de código do antigo; a coluna dele é refeita (empilhados abaixo do
  // sucessor), senão os visores ficam onde o antigo estava
  const novo = pedido.tipo === 'passar' ? mapearPlanos(resultado.espaco, (pl) => (pl.nos.some((n) => n.id === pedido.sucessor) ? arrumarArvores(pl, pedido.sucessor) : pl)) : resultado.espaco
  mudarEspaco(() => novo, false)
  if (pedido.tipo === 'passar') cortarHistoricoDe([e, novo], new Set([pedido.antigo, pedido.sucessor, ...pedido.ids]))
  if (pedido.tipo === 'fechar') {
    definir({ selecao: { ...estado.selecao, nos: estado.selecao.nos.filter((id) => id !== pedido.id) } })
  }
  return resultado.resposta
}
