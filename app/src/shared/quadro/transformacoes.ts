import type { PedidoDoAgente, RespostaAoAgente } from '../api'
// Node executa as provas TypeScript diretamente e precisa da extensão neste único import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { ESFORCOS, esforcoValido, modeloValido, resolverModelo, type Esforco } from '../modelos.ts'
import type { ArvoreDeCodigo, Corda, Espaco, Funcao, No, NoCodigo, NoTerminal, Plano, PresetAgente } from '../modelo'
// Node executa as provas TypeScript diretamente e precisa da extensão neste único import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { caixaDoNo, lugarPerto, proximoZ, TAMANHO_DO_TERMINAL, tocam, type Caixa } from './geometria.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { ARVORE_PRINCIPAL, ehVisor, juntarNoVisor, tirarDoVisor, VISOR_RECOLHIDO } from './visor.ts'
// 1.9.14: térreo, andares e o plano `fora` (conversas só no Chat) passam todos pelo helper único.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { comFora, mapearPlanos, mudarPlano, planosComTerminais } from '../planos.ts'

type PedidoAbrir = Extract<PedidoDoAgente, { tipo: 'abrir' }>
type PedidoFechar = Extract<PedidoDoAgente, { tipo: 'fechar' }>
type PedidoPassar = Extract<PedidoDoAgente, { tipo: 'passar' }>

export interface AmbienteTransformacoesDoQuadro {
  presets: PresetAgente[]
  /** As funções guardadas; `abrir --funcao` procura aqui pelo nome. */
  funcoes: Funcao[]
  presetsPadrao: PresetAgente[]
  novoId: () => string
  agora: () => string
  /** Meio da tela do usuário no quadro: onde nasce o cartão que ninguém do quadro abriu. */
  centro?: { x: number; y: number }
}

interface ResultadoTransformacaoDoQuadro {
  espaco: Espaco
  resposta: RespostaAoAgente
}

const planosDe = (espaco: Espaco): Plano[] => planosComTerminais(espaco)

/** Cria o cartão pedido, sem tocar no estado da janela nem em relógio ou aleatoriedade próprios. */
/**
 * Com que preset o cartão abre: o do `--preset`, senão o preferido da função, senão o primeiro do tipo.
 *
 * Até a 1.2.5 era sempre o primeiro do tipo. O preset da função — onde moram o motor e o nível — só
 * valia quando o usuário clicava na função na barra; pelo `ork abrir` ele era ignorado, e o agente
 * escolhia motor mas nunca nível. Num time em que o Maestro reparte tarefas por nível, isso é metade
 * do desenho faltando.
 */
function escolherPreset(
  ambiente: AmbienteTransformacoesDoQuadro,
  pedido: PedidoAbrir,
  funcao: Funcao | undefined
): { preset: PresetAgente } | { erro: string } {
  const todos = ambiente.presets.length ? ambiente.presets : ambiente.presetsPadrao
  const daFuncao = funcao?.preset ? todos.find((p) => p.id === funcao.preset) : undefined

  if (pedido.preset) {
    const alvo = pedido.preset.trim().toLowerCase()
    const achado = todos.find((p) => p.id.toLowerCase() === alvo || p.nome.toLowerCase() === alvo)
    if (!achado) return { erro: `não existe o preset "${pedido.preset}"; os que existem: ${todos.map((p) => `"${p.nome}"`).join(', ')}` }
    if (pedido.agente && achado.agente !== pedido.agente) {
      return { erro: `o preset "${achado.nome}" é de ${achado.agente}, e você pediu ${pedido.agente}` }
    }
    return { preset: achado }
  }

  // sem agente dito: quem manda é a função. É o caso de `ork abrir --funcao "Revisor"`.
  if (!pedido.agente) {
    if (daFuncao) return { preset: daFuncao }
    return { erro: 'diga o agente (claude, codex ou shell) ou use uma função que tenha preset' }
  }

  if (daFuncao && daFuncao.agente === pedido.agente) return { preset: daFuncao }
  const doTipo = todos.find((p) => p.agente === pedido.agente) ?? ambiente.presetsPadrao.find((p) => p.agente === pedido.agente)
  return doTipo ? { preset: doTipo } : { erro: `não há preset de ${pedido.agente}` }
}

/**
 * Modelo e esforço do cartão: o pedido manda, depois a função, depois o preset (cada campo sozinho). O pedido é
 * conferido de verdade (formato e enum, com erro claro); o que vem da função ou do preset já foi conferido na
 * gravação, e aqui só se ignora o que não vale. Esforço que o motor não tem (`ultra` no Claude) e modelo em shell
 * são recusados.
 */
function escolherModelo(
  pedido: PedidoAbrir,
  funcao: Funcao | undefined,
  preset: PresetAgente,
  todos: PresetAgente[] = []
): { modelo?: string; esforco?: Esforco; aviso?: string } | { erro: string } {
  if (pedido.modelo !== undefined && !modeloValido(pedido.modelo)) {
    return { erro: 'modelo inválido: só letras, números e . _ : - [ ] (até 80 caracteres), sem espaço nem aspas' }
  }
  if (pedido.esforco !== undefined && !esforcoValido(pedido.esforco)) {
    return { erro: `esforço inválido "${String(pedido.esforco).slice(0, 40)}": use ${ESFORCOS.join(', ')}` }
  }
  // modelo e esforço da função valem para o motor do preset dela: aberta em outro motor, ficam de fora
  const doPresetDaFuncao = funcao?.preset ? todos.find((p) => p.id === funcao.preset) : undefined
  const deOutroMotor = !!doPresetDaFuncao && doPresetDaFuncao.agente !== preset.agente
  const r = resolverModelo(pedido, deOutroMotor ? undefined : funcao, preset)
  if (preset.agente === 'shell') {
    return pedido.modelo !== undefined || pedido.esforco !== undefined ? { erro: 'shell não tem modelo nem esforço' } : {}
  }
  if (r.esforco === 'ultra' && preset.agente === 'claude') {
    return { erro: 'o Claude não tem o esforço ultra (vai de low a max); ultra é só do Codex' }
  }
  const perdido = deOutroMotor ? [funcao!.modelo, funcao!.esforco].filter(Boolean).join(' · ') : ''
  if (perdido) return { ...r, aviso: `a função "${funcao!.nome}" é de ${doPresetDaFuncao!.agente}; ignorei o modelo/esforço dela (${perdido}) porque este cartão é ${preset.agente}` }
  return r
}

/**
 * Troca o modelo e/ou o esforço de um cartão de agente que já existe. Só mexe no nó: **a `sessao` fica**, e é isso
 * que faz a janela reabrir o processo retomando a mesma conversa. Quem chama garante que o agente está livre
 * (isso só o processo principal enxerga). `dono`: quando dito, só vale em cartão aberto por ele.
 */
export function mudarModelo(
  plano: Plano,
  pedido: { id: string; modelo?: string; esforco?: string; dono?: string; porAgente?: boolean }
): { erro: string } | { plano: Plano; id: string; nome: string; modelo?: string; esforco?: Esforco; texto: string } {
  const no = plano.nos.find((n) => n.id === pedido.id)
  if (!no) return { erro: 'esse cartão não está no andar à mostra' }
  if (no.tipo !== 'terminal') return { erro: 'só cartão de agente tem modelo' }
  if (no.agente === 'shell') return { erro: `"${no.nome}" é um shell: não tem modelo nem esforço` }
  if (pedido.dono !== undefined && no.criadoPor !== pedido.dono) return { erro: `"${no.nome}" não foi aberto por você; só troco o modelo do que é seu` }
  if (pedido.porAgente && no.travado) return { erro: `não troquei nada: "${no.nome}" está travado` }
  if (pedido.modelo === undefined && pedido.esforco === undefined) return { erro: 'diga o modelo, o esforço ou os dois' }
  // Codex em CHAT: o modelo e o esforço valem no próximo turno (`turn/start`), sem reabrir: não precisa da conversa descoberta
  if (no.agente === 'codex' && !no.sessao && no.motor !== 'chat') {
    return { erro: `não troquei nada: a conversa de "${no.nome}" (Codex) ainda não foi descoberta, e reabrir agora começaria outra do zero; espere ele responder uma vez e tente de novo` }
  }
  if (pedido.modelo !== undefined && !modeloValido(pedido.modelo)) {
    return { erro: 'modelo inválido: só letras, números e . _ : - [ ] (até 80 caracteres), sem espaço nem aspas' }
  }
  if (pedido.esforco !== undefined && !esforcoValido(pedido.esforco)) {
    return { erro: `esforço inválido "${String(pedido.esforco).slice(0, 40)}": use ${ESFORCOS.join(', ')}` }
  }
  if (pedido.esforco === 'ultra' && no.agente === 'claude') return { erro: 'o Claude não tem o esforço ultra (vai de low a max); ultra é só do Codex' }
  const modelo = pedido.modelo ?? no.modelo
  const esforco = (pedido.esforco as Esforco | undefined) ?? no.esforco
  if (modelo === no.modelo && esforco === no.esforco) return { erro: `"${no.nome}" já está assim (${[modelo, esforco].filter(Boolean).join(' · ')})` }
  const novo: NoTerminal = { ...no, ...(modelo !== undefined ? { modelo } : {}), ...(esforco !== undefined ? { esforco } : {}) }
  return {
    plano: { ...plano, nos: plano.nos.map((n) => (n.id === no.id ? novo : n)) },
    id: no.id,
    nome: no.nome,
    modelo,
    esforco,
    texto: no.agente === 'codex' && no.motor === 'chat'
      ? `"${no.nome}" com ${[modelo, esforco].filter(Boolean).join(' · ')} a partir da próxima mensagem; a conversa continua.`
      : `"${no.nome}" reaberto com ${[modelo, esforco].filter(Boolean).join(' · ')}; a conversa continua.`
  }
}

export function abrir(
  espaco: Espaco,
  pedido: PedidoAbrir,
  ambiente: AmbienteTransformacoesDoQuadro
): ResultadoTransformacaoDoQuadro {
  // 1.9.14: `fora` cria o plano escondido se ainda não existe. `trabalho` é o espaço de trabalho: `plano` é uma referência
  // dentro dele, e `mudarPlano` compara por identidade.
  const trabalho = pedido.fora ? comFora(espaco) : espaco
  const planos = planosDe(trabalho)
  const planoDoCriador = planos.find((plano) => plano.nos.some((no) => no.id === pedido.criador))
  const criador = planoDoCriador?.nos.find((no) => no.id === pedido.criador)
  // "O time mora onde o Maestro mora": quem está fora abre o filho fora, com corda; `fora` pedido também põe fora.
  const criadorFora = !!planoDoCriador && !!trabalho.fora && planoDoCriador === trabalho.fora
  // Um criador de outro espaço não tem cartão aqui: o novo começa no andar ativo, sem corda.
  const plano =
    (pedido.fora || criadorFora) && trabalho.fora
      ? trabalho.fora
      : planoDoCriador ?? trabalho.andares.find((andar) => andar.id === trabalho.andarAtivo) ?? trabalho
  // a corda só existe entre cartões do mesmo plano: quem está no quadro e abre fora fica ligado só por `criadoPor`
  const mesmoPlano = !!criador && planoDoCriador === plano

  // função pedida pelo nome: ela dá o nome do cartão, a pasta, o primeiro pedido e o preset preferido
  const funcao = pedido.funcao
    ? ambiente.funcoes.find((f) => f.nome.toLowerCase() === pedido.funcao!.trim().toLowerCase())
    : undefined
  if (pedido.funcao && !funcao) {
    const quais = ambiente.funcoes.map((f) => `"${f.nome}"`).join(', ')
    return { espaco, resposta: { ok: false, erro: `não existe a função "${pedido.funcao}"${quais ? `; as que existem: ${quais}` : ' (nenhuma criada ainda)'}` } }
  }
  const escolhido = escolherPreset(ambiente, pedido, funcao)
  if ('erro' in escolhido) return { espaco, resposta: { ok: false, erro: escolhido.erro } }
  const preset = escolhido.preset
  const escolhaDeModelo = escolherModelo(pedido, funcao, preset, ambiente.presets.length ? ambiente.presets : ambiente.presetsPadrao)
  if ('erro' in escolhaDeModelo) return { espaco, resposta: { ok: false, erro: escolhaDeModelo.erro } }
  const { modelo, esforco, aviso } = escolhaDeModelo
  // motor: ausente = terminal (o filho de um Maestro em chat nasce em terminal, decisão de 09/12). Claude e Codex têm chat (1.9.16); o shell não.
  if (pedido.motor === 'chat' && preset.agente === 'shell') {
    return { espaco, resposta: { ok: false, erro: 'só o Claude e o Codex têm chat; este cartão nasceria em terminal' } }
  }
  const nomes = new Set(planos.flatMap((atual) => atual.nos.flatMap((no) => (no.tipo === 'terminal' ? [no.nome.toLowerCase()] : []))))
  const base = pedido.nome || funcao?.nome || preset.nome
  let nome = base
  for (let indice = 2; nomes.has(nome.toLowerCase()); indice++) nome = `${base} ${indice}`

  const tamanho = { ...TAMANHO_DO_TERMINAL }
  let caixa: Caixa
  if (criador && mesmoPlano) {
    // o vão livre mais perto de quem abriu, em volta dele (ver `lugarPerto`)
    caixa = { ...lugarPerto(caixaDoNo(criador), tamanho, plano.nos.filter((no) => no.id !== criador.id).map(caixaDoNo)), ...tamanho }
  } else {
    // sem quem abriu no quadro (o usuário, pelo MCP): no meio da tela dele, se a janela disse onde é; ocupado,
    // o vão livre mais perto dali. Antes descia a partir de (120, 120) até achar vaga — no quadro do time de
    // 12/11/2026 o cartão nasceu em y = 6880, fora da vista.
    const centro = ambiente.centro
    caixa = centro ? { x: Math.round(centro.x - tamanho.largura / 2), y: Math.round(centro.y - tamanho.altura / 2), ...tamanho } : { x: 120, y: 120, ...tamanho }
    const ocupados = plano.nos.map(caixaDoNo)
    if (ocupados.some((o) => tocam(caixa, o, 30))) caixa = { ...lugarPerto(caixa, tamanho, ocupados), ...tamanho }
  }

  const no: NoTerminal = {
    id: ambiente.novoId(),
    z: proximoZ(plano),
    criadoEm: ambiente.agora(),
    ...caixa,
    tipo: 'terminal',
    nome,
    agente: preset.agente,
    comando: preset.comando,
    // 1.9.16 (U12): sem `--pasta` nem pasta da função, o filho nasce na pasta de quem o abriu
    pasta: pedido.pasta || funcao?.pasta || (criador?.tipo === 'terminal' ? criador.pasta : undefined) || undefined,
    funcao: funcao?.nome,
    ...(modelo !== undefined ? { modelo } : {}),
    ...(esforco !== undefined ? { esforco } : {}),
    sessao: preset.agente === 'claude' ? ambiente.novoId() : undefined,
    // criador vazio é o usuário (um cliente MCP, pela chave): o cartão nasce sem dono, como os que ele
    // cria pela tela — e sem dono ninguém o herda nem o fecha por engano
    criadoPor: pedido.criador || undefined,
    ...(pedido.motor === 'chat' ? { motor: 'chat' as const } : {})
  }
  const corda: Corda | null = criador && mesmoPlano ? { id: ambiente.novoId(), de: criador.id, para: no.id, criadoEm: ambiente.agora() } : null
  const proximo = mudarPlano(trabalho, plano, (atual) => ({ ...atual, nos: [...atual.nos, no], cordas: corda ? [...atual.cordas, corda] : atual.cordas }))
  // sem função, a resposta não ganha campo nenhum a mais (há provas comparando o objeto inteiro)
  const comPrompt = funcao?.prompt ? { texto: funcao.prompt } : {}
  const comModelo = modelo !== undefined || esforco !== undefined ? { agente: preset.agente, ...(modelo !== undefined ? { modelo } : {}), ...(esforco !== undefined ? { esforco } : {}) } : {}
  return { espaco: proximo, resposta: { ok: true, id: no.id, nome, ...comPrompt, ...comModelo, ...(aviso ? { aviso } : {}) } }
}

/**
 * Os visores do agente que fechou passam a quem o abriu: as listas de todas as árvores se juntam no visor principal
 * do herdeiro (que nasce do primeiro visor, se ele não tinha), sem repetir arquivo. Sem herdeiro, ficam como estão.
 */
export function herdarVisores(nos: No[], morto: string, herdeiro: string | undefined): No[] {
  if (!herdeiro) return nos
  const dele = nos.filter((n): n is NoCodigo => ehVisor(n) && n.terminal === morto)
  if (!dele.length) return nos
  const principal = (n: No): boolean => ehVisor(n) && n.terminal === herdeiro && (!n.arvore || n.arvore === 'principal')
  let alvo = nos.find((n): n is NoCodigo => n.tipo === 'codigo' && principal(n))
  const sai = new Set<string>()
  const novo = new Map<string, NoCodigo>()
  // a principal de quem fechou vai primeiro: é ela que dá a posição, se o herdeiro não tinha visor
  const ordem = [...dele].sort((a, b) => Number(!!a.arvore && a.arvore !== 'principal') - Number(!!b.arvore && b.arvore !== 'principal'))
  for (const v of ordem) {
    if (!alvo) {
      alvo = { ...v, terminal: herdeiro, arvore: undefined }
    } else {
      alvo = juntarNoVisor(alvo, v.arquivos ?? [])
      sai.add(v.id)
    }
    novo.set(alvo.id, alvo)
  }
  for (const v of dele) if (!novo.has(v.id) && !sai.has(v.id)) sai.add(v.id)
  // nada repetido entre as árvores do herdeiro: sai das outras listas dele só o que ficou na lista de destino
  // depois do corte (o que o corte levou continua onde estava), e vale o `em`/`sumiu` mais novo dos dois lados
  let chegaram: string[] = []
  if (alvo) {
    const doMorto = new Set(dele.flatMap((v) => (v.arquivos ?? []).map((a) => a.caminho)))
    const ficaram = new Set((alvo.arquivos ?? []).map((a) => a.caminho))
    chegaram = [...doMorto].filter((c) => ficaram.has(c))
    const maisNovas = nos.flatMap((n) =>
      ehVisor(n) && n.terminal === herdeiro && n.id !== alvo!.id ? (n.arquivos ?? []).filter((a) => doMorto.has(a.caminho)) : []
    )
    if (maisNovas.length) {
      alvo = juntarNoVisor(alvo, maisNovas.filter((a) => ficaram.has(a.caminho)))
      novo.set(alvo.id, alvo)
    }
  }
  return nos.flatMap((n) => {
    if (sai.has(n.id)) return []
    const trocado = novo.get(n.id)
    if (trocado) return [trocado]
    return [ehVisor(n) && n.terminal === herdeiro ? tirarDoVisor(n, chegaram) : n]
  })
}

/** Remove o cartão e todas as cordas dele. */
export function fechar(espaco: Espaco, pedido: PedidoFechar): ResultadoTransformacaoDoQuadro {
  const plano = planosDe(espaco).find((atual) => atual.nos.some((no) => no.id === pedido.id))
  if (!plano) return { espaco, resposta: { ok: false, erro: 'esse cartão não está mais no quadro' } }
  // Quem abriu o cartão herda os cartões de código dele — é a mesma regra das sessões, que já passam ao
  // sucessor no `ork fechar`. Antes eles ficavam apontando para um agente que não existe mais: não sumiam
  // (o trabalho continua no quadro, para ser lido), mas ninguém mais os arrumava nem conseguia entregá-los,
  // e o `ork quadro` os anunciava como "na árvore de alguém". Agora param na mão de quem fechou, e o `ork
  // arvore dar` repassa ao próximo que for mexer naquilo.
  const fechado = plano.nos.find((no) => no.id === pedido.id)
  const herdeiro = fechado?.tipo === 'terminal' ? fechado.criadoPor : undefined
  const temHerdeiro = !!herdeiro && plano.nos.some((no) => no.id === herdeiro && no.tipo === 'terminal')
  const proximo = mudarPlano(espaco, plano, (atual) => ({
    ...atual,
    nos: herdarVisores(
      atual.nos
        .filter((no) => no.id !== pedido.id)
        .map((no) =>
          temHerdeiro && no.tipo === 'codigo' && no.terminal === pedido.id && !ehVisor(no)
            ? ({ ...no, terminal: herdeiro, arvore: undefined } as No)
            : no
        ),
      pedido.id,
      temHerdeiro ? herdeiro : undefined
    ),
    cordas: atual.cordas.filter((corda) => corda.de !== pedido.id && corda.para !== pedido.id)
  }))
  return { espaco: proximo, resposta: { ok: true } }
}

interface NaPassagem {
  nome: string
  espacoId: string
}

/**
 * `ork passar` só dentro de um espaço (1.9.6, revisão): o sucessor e todos os filhos do antigo têm de estar no espaço
 * dele. Assim o quadro muda numa transformação só (tudo ou nada) e nenhuma corda fica para trás num espaço que o
 * sucessor não alcança. Devolve o motivo da recusa (dito antes de mudar qualquer coisa), ou null.
 */
export function recusaDaPassagem(
  antigo: Pick<NaPassagem, 'espacoId'>,
  sucessor: NaPassagem,
  filhos: NaPassagem[],
  nomeDoEspaco: (id: string) => string
): string | null {
  if (sucessor.espacoId !== antigo.espacoId) {
    return (
      `"${sucessor.nome}" está em outro espaço ("${nomeDoEspaco(sucessor.espacoId)}"); o papel só passa dentro do mesmo espaço. ` +
      'Nada mudou. Abra o sucessor neste espaço e passe a ele.'
    )
  }
  const fora = filhos.filter((f) => f.espacoId !== antigo.espacoId)
  if (fora.length) {
    const lista = fora.map((f) => `"${f.nome}" (espaço "${nomeDoEspaco(f.espacoId)}")`).join(', ')
    return (
      `você tem ${fora.length === 1 ? 'uma sessão aberta' : `${fora.length} sessões abertas`} em outro espaço: ${lista}. ` +
      'O papel só passa dentro do mesmo espaço: feche-as antes com `ork fechar <nome>` e passe de novo. Nada mudou.'
    )
  }
  return null
}

/**
 * `ork passar` passa o papel (1.9.6): cada corda do antigo troca a ponta dele pelo sucessor, mantendo id e data.
 * A corda entre os dois fica (o antigo ainda fala com o sucessor até sair); a que daria em corda repetida ou em
 * auto-corda sai. As cordas que não tocam o antigo não mudam.
 */
function cordasDoPapel(cordas: Corda[], antigo: string, sucessor: string): Corda[] {
  const outraPonta = (corda: Corda, de: string): string | null => (corda.de === de ? corda.para : corda.para === de ? corda.de : null)
  const doSucessor = new Set(cordas.map((corda) => outraPonta(corda, sucessor)).filter((id): id is string => id !== null))
  return cordas.flatMap((corda) => {
    const outro = outraPonta(corda, antigo)
    if (outro === null || outro === sucessor) return [corda]
    if (outro === antigo || doSucessor.has(outro)) return []
    doSucessor.add(outro)
    return [corda.de === antigo ? { ...corda, de: sucessor } : { ...corda, para: sucessor }]
  })
}

/** O cartão de código herdado chega recolhido; o tamanho aberto fica guardado. A posição não muda aqui. */
function recolher(no: NoCodigo): NoCodigo {
  if (no.recolhido) return no
  return {
    ...no,
    recolhido: true,
    larguraAberta: no.larguraAberta ?? no.largura,
    alturaAberta: no.alturaAberta ?? no.altura,
    largura: VISOR_RECOLHIDO.largura,
    altura: VISOR_RECOLHIDO.altura
  }
}

/**
 * Os visores da coluna que estavam noutro andar vão para o plano do sucessor (só lá a coluna é arrumada e a ligação
 * é desenhada). Para o plano `fora` não vão: ele nunca é desenhado, e o cartão sumiria da vista do usuário.
 */
function juntarAoSucessor(espaco: Espaco, vao: Set<string>, sucessor: string, novoId: () => string): Espaco {
  const destino = planosDe(espaco).find((plano) => plano.nos.some((no) => no.id === sucessor))
  if (!destino || destino === espaco.fora) return espaco
  const vindos = planosDe(espaco)
    .filter((plano) => plano !== destino)
    .flatMap((plano) => plano.nos.filter((no) => no.tipo === 'codigo' && no.terminal === sucessor && vao.has(no.id)))
  if (!vindos.length) return espaco
  const ocupados = new Set(destino.nos.map((no) => no.id))
  const chegam = vindos.map((no) => {
    let id = no.id
    for (let tentativa = 0; ocupados.has(id) && tentativa < 100; tentativa++) id = novoId()
    ocupados.add(id)
    return id === no.id ? no : { ...no, id }
  })
  const saem = new Set<No>(vindos)
  return mapearPlanos(espaco, (plano) => ({
    ...plano,
    nos: plano === destino ? [...plano.nos, ...chegam] : plano.nos.filter((no) => !saem.has(no))
  }))
}

/**
 * De quem a árvore deste cartão de código foi herdada (`''`: não foi). Procura o agente em todos os planos: o visor pode
 * ter ficado noutro andar (o que o usuário soltou não anda) e o sucessor pode estar só no Chat.
 */
export function herancaDoCodigo(espaco: Espaco, no: NoCodigo): string {
  if (!no.terminal || !ehVisor(no)) return ''
  const dono = planosDe(espaco).flatMap((plano) => plano.nos).find((n): n is NoTerminal => n.tipo === 'terminal' && n.id === no.terminal)
  return dono?.arvores?.find((arvore) => arvore.id === (no.arvore ?? ARVORE_PRINCIPAL))?.herdadaDe ?? ''
}

/** Transfere cartões entre agentes; cordas só existem no plano onde as duas pontas coexistem. */
export function passar(
  espaco: Espaco,
  pedido: PedidoPassar,
  ambiente: Pick<AmbienteTransformacoesDoQuadro, 'novoId' | 'agora'>
): ResultadoTransformacaoDoQuadro {
  const ids = new Set(pedido.ids)
  const todosOsNos = planosDe(espaco).flatMap((plano) => plano.nos)
  const antigo = todosOsNos.find((no): no is NoTerminal => no.tipo === 'terminal' && no.id === pedido.antigo)
  const sucessor = todosOsNos.find((no): no is NoTerminal => no.tipo === 'terminal' && no.id === pedido.sucessor)
  const nomeDoAntigo = antigo?.nome ?? pedido.antigo
  const aprovacaoDoAntigo = antigo?.aprovacao
  const idsDeArvore = new Set((sucessor?.arvores ?? []).map((arvore) => arvore.id))
  const nomesDeArvore = new Set((sucessor?.arvores ?? []).map((arvore) => arvore.nome.toLowerCase()))
  const arvoresNovas: ArvoreDeCodigo[] = []
  const idNovoDaArvore = new Map<string, string>()
  const nomeLivre = (base: string): string => {
    let nome = base
    for (let indice = 2; nomesDeArvore.has(nome.toLowerCase()); indice++) nome = `${base} ${indice}`
    nomesDeArvore.add(nome.toLowerCase())
    return nome
  }
  const idNovo = (): string => {
    for (let tentativa = 0; tentativa < 100; tentativa++) {
      const id = ambiente.novoId()
      if (idsDeArvore.has(id)) continue
      idsDeArvore.add(id)
      return id
    }
    throw new Error('não foi possível criar um id de árvore livre')
  }
  if (pedido.papel) {
    const temPrincipal = todosOsNos.some((no) => no.tipo === 'codigo' && no.terminal === pedido.antigo && (no.arvore ?? ARVORE_PRINCIPAL) === ARVORE_PRINCIPAL)
    if (temPrincipal) {
      const id = idNovo()
      const nomeDaPrincipal = antigo?.arvores?.find((arvore) => arvore.id === ARVORE_PRINCIPAL)?.nome || nomeDoAntigo
      idNovoDaArvore.set(ARVORE_PRINCIPAL, id)
      // sem `desloc`: a medida é do quadro do antigo e jogaria a árvore longe do sucessor
      arvoresNovas.push({ id, nome: nomeLivre(nomeDaPrincipal), herdadaDe: nomeDoAntigo })
    }
    for (const arvore of antigo?.arvores ?? []) {
      if (arvore.id === ARVORE_PRINCIPAL) continue
      const id = idsDeArvore.has(arvore.id) ? idNovo() : (idsDeArvore.add(arvore.id), arvore.id)
      const nome = nomesDeArvore.has(arvore.nome.toLowerCase()) ? nomeLivre(`${arvore.nome} (${nomeDoAntigo})`) : nomeLivre(arvore.nome)
      idNovoDaArvore.set(arvore.id, id)
      const { desloc: _desloc, ...semDesloc } = arvore
      arvoresNovas.push({ ...semDesloc, id, nome, herdadaDe: arvore.herdadaDe ?? nomeDoAntigo })
    }
  }
  const temDonoDoSucessor = Object.prototype.hasOwnProperty.call(pedido, 'donoDoSucessor')
  const procurados = new Set([...ids, ...(pedido.papel || temDonoDoSucessor ? [pedido.sucessor] : [])])
  const encontrados = planosDe(espaco).flatMap((plano) => plano.nos).filter((no) => no.tipo === 'terminal' && procurados.has(no.id)).length
  if (encontrados !== procurados.size) return { espaco, resposta: { ok: false, erro: 'um cartão a passar não está mais no quadro' } }
  if (pedido.papel && !planosDe(espaco).some((plano) => plano.nos.some((no) => no.tipo === 'terminal' && no.id === pedido.antigo))) {
    return { espaco, resposta: { ok: false, erro: 'o cartão que passa o papel não está mais no quadro' } }
  }

  const transformar = (plano: Plano): Plano => {
    const aqui = new Set(plano.nos.filter((no) => no.tipo === 'terminal').map((no) => no.id))
    const mudar = [...ids].filter((id) => aqui.has(id))
    const liga = (corda: Corda, a: string, b: string): boolean =>
      (corda.de === a && corda.para === b) || (corda.de === b && corda.para === a)
    const cordas = plano.cordas.filter((corda) => !mudar.some((id) => liga(corda, pedido.antigo, id)))
    if (aqui.has(pedido.novoCriador)) {
      for (const id of mudar) {
        if (id !== pedido.novoCriador && !cordas.some((corda) => liga(corda, pedido.novoCriador, id))) {
          cordas.push({ id: ambiente.novoId(), de: pedido.novoCriador, para: id, criadoEm: ambiente.agora() })
        }
      }
    }
    return {
      ...plano,
      cordas: pedido.papel && aqui.has(pedido.antigo) && aqui.has(pedido.sucessor) ? cordasDoPapel(cordas, pedido.antigo, pedido.sucessor) : cordas,
      nos: plano.nos.map((no) => {
        if (pedido.papel && no.tipo === 'codigo' && no.terminal === pedido.antigo) {
          const arvore = idNovoDaArvore.get(no.arvore ?? ARVORE_PRINCIPAL) ?? no.arvore
          return { ...recolher(no), terminal: pedido.sucessor, ...(arvore === ARVORE_PRINCIPAL ? { arvore: undefined } : { arvore }) }
        }
        if (no.tipo !== 'terminal') return no
        if (pedido.papel && no.id === pedido.antigo) return { ...no, arvores: [], arvoreAtiva: undefined, codigoDesloc: undefined }
        if (no.id === pedido.sucessor) return {
          ...no,
          ...(temDonoDoSucessor ? { criadoPor: pedido.donoDoSucessor ?? undefined } : {}),
          ...(pedido.papel && aprovacaoDoAntigo === 'pede' ? { aprovacao: 'pede' } : {}),
          ...(arvoresNovas.length ? { arvores: [...(no.arvores ?? []), ...arvoresNovas] } : {})
        }
        return ids.has(no.id) ? { ...no, criadoPor: pedido.novoCriador } : no
      })
    }
  }

  // os que o app arruma (`automatico`) acompanham o sucessor; o que o usuário soltou fica onde ele deixou
  const daColuna = new Set(todosOsNos.flatMap((no) => (no.tipo === 'codigo' && no.automatico && no.terminal === pedido.antigo ? [no.id] : [])))
  const passado = mapearPlanos(espaco, (plano) => transformar(plano))

  return {
    espaco: pedido.papel ? juntarAoSucessor(passado, daColuna, pedido.sucessor, ambiente.novoId) : passado,
    resposta: { ok: true, ...(arvoresNovas.length ? { arvores: arvoresNovas.length } : {}) }
  }
}
