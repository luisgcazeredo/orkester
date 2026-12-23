// Coluna Auto (1.9.11, Frente C): o que o `ork`, o MCP e o kanban fazem com a fila do Auto, sem Electron e sem importar
// valores de outros módulos (a prova roda com `node --test` e só consegue importar `.ts` com tipos apagados). A fila de
// verdade (`main/kanbanAuto.ts`) e as constantes do `shared/kanbanAuto.ts` entram por `DepsDoAuto`; a cola está em
// `verbosDoAgente.ts`, `verbosDoUsuario.ts` e `kanban.ts`.
import type { ItemDoAuto, OpcoesDoAuto, EstadoDoAuto, ResultadoDoAuto, ResultadoDoLote } from '../shared/kanbanAuto'
import type { Coluna, OperacaoDoKanban, PapelDaColuna } from '../shared/kanban'

/** A fila, como `main/kanbanAuto.ts` a exporta (só o que a Frente C usa). */
export interface FilaDoAuto {
  itemDoCartao(cartaoId: string): ItemDoAuto | undefined
  receberEntrega(item: ItemDoAuto, texto: string, extra?: { arquivo?: string }): Promise<ResultadoDoAuto>
  duvida(item: ItemDoAuto, texto: string): ResultadoDoAuto
  tarefaRodandoNoAuto(espacoId: string, numero: number): boolean
  tirarTarefaApagada(espacoId: string, numero: number): boolean
  estadoDoAuto(espacoId: string): EstadoDoAuto
  rodarNoAuto(espacoId: string, numero: number, opcoes: OpcoesDoAuto): Promise<ResultadoDoAuto>
  rodarVariasNoAuto(espacoId: string, numeros: number[], opcoes: OpcoesDoAuto): Promise<ResultadoDoLote>
  tirarDoAuto(espacoId: string, numero: number): ResultadoDoAuto
  limiteDoAuto(valor: unknown): ResultadoDoAuto
}

/** O que vem de `shared/kanbanAuto.ts` / `shared/modelos.ts` (valores) e do disco. */
export interface DepsDoAuto {
  fila: FilaDoAuto
  /** `ERRO_AGENTE_NO_AUTO`. */
  erroAgente: string
  /** `BYTES_DO_COMENTARIO_DE_ENTREGA`. */
  bytesDoComentario: number
  permissoes: readonly string[]
  esforcos: readonly string[]
  agentes: readonly string[]
  /** Grava a entrega inteira em `~/.orkester/auto/<item>-entrega.md` e devolve o caminho. */
  gravarEntrega(item: ItemDoAuto, texto: string): string
}

/** Erro que o `ork`/MCP mostra como está; a fila de verdade não pode derrubar o caminho de hoje. */
export const MENSAGEM_APAGAR_RODANDO = 'rodando no Auto: feche o agente antes'

/**
 * Enquanto a fila de verdade não está pronta (ou se ela falhar por um defeito), o que é de **todo mundo** (entregar,
 * apagar tarefa) segue o caminho de hoje em vez de quebrar. Só estas duas leituras: o que escreve (rodar, tirar…) mostra o erro.
 */
export function filaSegura(fila: FilaDoAuto, aviso: (texto: string) => void = () => {}): FilaDoAuto {
  return {
    ...fila,
    itemDoCartao: (id) => {
      try {
        return fila.itemDoCartao(id)
      } catch (e) {
        aviso(`itemDoCartao falhou: ${e instanceof Error ? e.message : String(e)}`)
        return undefined
      }
    },
    tarefaRodandoNoAuto: (espacoId, n) => {
      try {
        return fila.tarefaRodandoNoAuto(espacoId, n)
      } catch (e) {
        aviso(`tarefaRodandoNoAuto falhou: ${e instanceof Error ? e.message : String(e)}`)
        return false
      }
    },
    tirarTarefaApagada: (espacoId, n) => {
      try {
        return fila.tirarTarefaApagada(espacoId, n)
      } catch (e) {
        aviso(`tirarTarefaApagada falhou: ${e instanceof Error ? e.message : String(e)}`)
        return false
      }
    }
  }
}

const bytes = (s: string): number => Buffer.byteLength(s, 'utf8')

/** Corta em `max` bytes sem partir um caractere no meio. */
export function cortarEmBytes(texto: string, max: number): string {
  if (bytes(texto) <= max) return texto
  let fim = Math.max(0, max)
  const b = Buffer.from(texto, 'utf8')
  // volta até o começo de um caractere (byte de continuação UTF-8 = 10xxxxxx)
  while (fim > 0 && (b[fim] & 0xc0) === 0x80) fim--
  return b.subarray(0, fim).toString('utf8')
}

// ---------------------------------------------------------------- C1 e C4: `ork entregar` do cartão do Auto

/**
 * O comentário da entrega: até `max` bytes. Passou disso, a entrega inteira vai para um arquivo e o comentário termina
 * citando o caminho. `arquivo` só é pedido quando precisa.
 */
export function comentarioDaEntrega(texto: string, max: number, gravar: () => string): { comentario: string; arquivo?: string } {
  const limpo = texto.trim()
  if (bytes(limpo) <= max) return { comentario: limpo }
  const arquivo = gravar()
  const rodape = `\n\n[… a entrega inteira está em ${arquivo}]`
  const folga = Math.max(0, max - bytes(rodape))
  return { comentario: cortarEmBytes(limpo, folga).trimEnd() + rodape, arquivo }
}

/**
 * `ork entregar` de quem roda no Auto. `null` = não é com o Auto: o chamador segue o caminho de hoje (entrega a quem deu a
 * tarefa). Com `--para` o caminho de hoje também vale, mesmo no Auto. `--duvida` só existe no Auto.
 */
export async function entregarNoAuto(
  deps: DepsDoAuto,
  cartaoId: string,
  pedido: { texto: string; duvida?: string; para?: string }
): Promise<{ saida: string } | null> {
  const item = deps.fila.itemDoCartao(cartaoId)
  if (pedido.duvida !== undefined) {
    if (pedido.para !== undefined) throw new Error('--duvida é para o usuário do Auto: tire o --para')
    if (!item) throw new Error('--duvida só vale numa tarefa que roda sozinha no Auto; fora dela, use `ork entregar` normal ou pergunte a quem te pediu')
    const pergunta = pedido.duvida.trim()
    if (!pergunta) throw new Error('falta a pergunta: ork entregar --duvida "a pergunta"')
    const r = deps.fila.duvida(item, pergunta)
    if (!r.ok) throw new Error(r.erro)
    return {
      saida: `Dúvida registrada na #${item.numero} e avisada ao usuário. A tarefa fica onde está e a sua vaga fica livre para a próxima da fila (volta a contar quando ele responder): pare e espere a resposta dele (ela chega aqui, no terminal).`
    }
  }
  if (!item || pedido.para !== undefined) return null
  const texto = pedido.texto.trim()
  if (!texto) throw new Error('falta a entrega: ork entregar "texto" (ou --arquivo entrega.md)')
  const { comentario, arquivo } = comentarioDaEntrega(texto, deps.bytesDoComentario, () => deps.gravarEntrega(item, texto))
  const r = await deps.fila.receberEntrega(item, comentario, { arquivo })
  if (!r.ok) throw new Error(r.erro)
  return { saida: `${r.texto} Pode encerrar o seu trabalho: o Orkester comentou na tarefa e não há recibo a esperar.` }
}

// ---------------------------------------------------------------- C5: tecla de aprovação nunca é de agente

/** `null` = pode; texto = a recusa. Só o agente (`quem === 'agente'`) é barrado: página, MCP e o `ork` do usuário seguem podendo. */
export function recusaDeTecla(fila: Pick<FilaDoAuto, 'itemDoCartao'>, alvoId: string, quem: 'agente' | 'usuario'): string | null {
  if (quem !== 'agente') return null
  return fila.itemDoCartao(alvoId) ? 'aprovação do agente do Auto é do usuário: não mande teclas a ele (a permissão que ele pede aparece como "espera você" na tarefa)' : null
}

// ---------------------------------------------------------------- C2: apagar tarefa no kanban

/** Apagar uma tarefa que está `comecando` ou `rodando` no Auto: recusa. `null` = segue. Só a operação `apagar` é olhada. */
export function recusaAoApagar(fila: Pick<FilaDoAuto, 'tarefaRodandoNoAuto'>, espacoId: string, operacao: unknown): string | null {
  const n = numeroDaOperacao(operacao, 'apagar')
  if (n === null) return null
  return fila.tarefaRodandoNoAuto(espacoId, n) ? MENSAGEM_APAGAR_RODANDO : null
}

/** Depois de apagar com sucesso: o que só estava na fila sai da fila junto. `true` = tirou. */
export function depoisDeApagar(fila: Pick<FilaDoAuto, 'tirarTarefaApagada'>, espacoId: string, operacao: unknown): boolean {
  const n = numeroDaOperacao(operacao, 'apagar')
  return n === null ? false : fila.tirarTarefaApagada(espacoId, n)
}

function numeroDaOperacao(operacao: unknown, tipo: string): number | null {
  if (typeof operacao !== 'object' || operacao === null) return null
  const o = operacao as { tipo?: unknown; numero?: unknown }
  if (o.tipo !== tipo) return null
  const n = typeof o.numero === 'number' ? o.numero : typeof o.numero === 'string' ? Number(o.numero.trim().replace(/^#/, '')) : NaN
  return Number.isSafeInteger(n) && n >= 1 ? n : null
}

/**
 * `moverPeloAuto` (C2): comenta na tarefa e a leva para a coluna do papel (Revisão), achada pelo papel e nunca pelo nome.
 * `aplicar` é o `aplicarNoKanban` já preso ao espaço e a "Auto". Sem coluna do papel, só comenta e diz que a tarefa ficou
 * onde estava (`movida: false`, `aviso`). Se o comentário falha, nada mais é feito.
 */
export type ResultadoDoMoverPeloAuto = { ok: true; movida: boolean; texto: string; aviso?: string } | { ok: false; erro: string }
export function moverPeloAutoCom(
  aplicar: (operacao: OperacaoDoKanban) => { ok: true; texto: string } | { ok: false; erro: string },
  colunas: readonly Coluna[],
  numero: number,
  papel: PapelDaColuna,
  comentario: string
): ResultadoDoMoverPeloAuto {
  const coluna = colunas.find((c) => c.papel === papel)
  const comentou = aplicar({ tipo: 'comentar', numero, texto: comentario })
  if (!comentou.ok) return { ok: false, erro: comentou.erro }
  if (!coluna) {
    const aviso = `o kanban não tem coluna de ${papel === 'revisao' ? 'revisão' : papel}: a tarefa ficou onde estava`
    return { ok: true, movida: false, texto: `Comentei na #${numero}; ${aviso}.`, aviso }
  }
  const moveu = aplicar({ tipo: 'mover', numero, coluna: coluna.id })
  if (!moveu.ok) {
    const aviso = `não consegui levar a #${numero} para ${coluna.nome}: ${moveu.erro}`
    return { ok: true, movida: false, texto: `Comentei na #${numero}; ${aviso}.`, aviso }
  }
  return { ok: true, movida: true, texto: `Comentei na #${numero} e levei para ${coluna.nome}.` }
}

// ---------------------------------------------------------------- C3: `ork kanban auto …`

/** `pos` já sem a palavra `auto`. `porId`: o id do cartão do agente; sem ele é o usuário (MCP com chave ou `ork` do usuário). */
export async function rodarKanbanAuto(
  deps: DepsDoAuto,
  espacoId: string,
  porId: string | undefined,
  pos: readonly string[],
  opcoes: Record<string, string | number | true>
): Promise<string> {
  const sub = (pos[0] ?? 'ver').toLowerCase()
  if (sub === 'ver') return textoDoEstado(deps.fila.estadoDoAuto(espacoId))
  if (sub !== 'rodar' && sub !== 'tirar' && sub !== 'limite') throw new Error(`não conheço \`ork kanban auto ${pos[0]}\`. Use: ver, rodar <n> [n…], tirar <n>, limite <1 a 4>`)
  if (porId) throw new Error(deps.erroAgente)
  if (sub === 'limite') {
    if (pos[1] === undefined) throw new Error('diga o limite: ork kanban auto limite <1 a 4>')
    const valor = Number(pos[1])
    const r = deps.fila.limiteDoAuto(Number.isNaN(valor) ? pos[1] : valor)
    if (!r.ok) throw new Error(r.erro)
    return r.texto
  }
  const numero = numeroDaTarefaDe(pos[1])
  if (numero === null) throw new Error(`diga o número da tarefa: ork kanban auto ${sub} <n>`)
  if (sub === 'tirar') {
    const r = deps.fila.tirarDoAuto(espacoId, numero)
    if (!r.ok) throw new Error(r.erro)
    return r.texto
  }
  // vários números depois do `rodar` = um lote; um número só segue o caminho de sempre
  const numeros = pos.slice(1).map((p) => {
    const n = numeroDaTarefaDe(p)
    if (n === null) throw new Error(`"${p}" não é um número de tarefa: ork kanban auto rodar <n> [n…]`)
    return n
  })
  const r = numeros.length > 1 ? await deps.fila.rodarVariasNoAuto(espacoId, numeros, opcoesDoAuto(deps, opcoes)) : await deps.fila.rodarNoAuto(espacoId, numero, opcoesDoAuto(deps, opcoes))
  if (!r.ok) throw new Error(r.erro)
  return r.texto
}

function numeroDaTarefaDe(valor: string | undefined): number | null {
  const n = Number((valor ?? '').trim().replace(/^#/, ''))
  return Number.isSafeInteger(n) && n >= 1 ? n : null
}

const texto = (v: string | number | true | undefined): string | undefined => (typeof v === 'string' ? v.trim() || undefined : typeof v === 'number' ? String(v) : undefined)

/** As opções do `ork kanban auto rodar`, com os padrões do formulário (permissão "auto"); valor que não existe é recusado, não ajustado. */
export function opcoesDoAuto(deps: Pick<DepsDoAuto, 'permissoes' | 'esforcos' | 'agentes'>, o: Record<string, string | number | true>): OpcoesDoAuto {
  const agente = (texto(o.agente) ?? 'claude').toLowerCase()
  if (!deps.agentes.includes(agente)) throw new Error(`--agente ${agente}: só ${deps.agentes.join(' ou ')} rodam no Auto`)
  const permissao = (texto(o.permissao) ?? 'auto').toLowerCase()
  if (!deps.permissoes.includes(permissao)) throw new Error(`--permissao ${permissao}: use ${deps.permissoes.join(', ')}`)
  const onde = (texto(o.onde) ?? 'andar').toLowerCase()
  if (onde !== 'andar' && onde !== 'espaco') throw new Error('--onde: use andar (pasta nova, com ramo) ou espaco (a pasta do espaço)')
  const esforco = texto(o.esforco)?.toLowerCase()
  if (esforco !== undefined && !deps.esforcos.includes(esforco)) throw new Error(`--esforco ${esforco}: use ${deps.esforcos.join(', ')}`)
  const duvidasPedidas = texto(o.duvidas)
  const duvidas = duvidasPedidas === undefined || /^(usu[aá]rio|voc[eê]|eu)$/i.test(duvidasPedidas) ? 'usuario' : { funcao: duvidasPedidas }
  const funcao = texto(o.funcao)
  const modelo = texto(o.modelo)
  return {
    agente: agente as OpcoesDoAuto['agente'],
    permissao: permissao as OpcoesDoAuto['permissao'],
    onde,
    duvidas,
    ...(funcao ? { funcao } : {}),
    ...(modelo ? { modelo } : {}),
    ...(esforco ? { esforco: esforco as OpcoesDoAuto['esforco'] } : {})
  }
}

const STATUS_EM_TEXTO: Record<ItemDoAuto['status'], string> = {
  fila: 'na fila',
  comecando: 'começando',
  rodando: 'rodando',
  feito: 'feito',
  erro: 'erro',
  cancelado: 'cancelado'
}

/** A fila do espaço em linhas curtas (o agente e o MCP só leem isto). */
export function textoDoEstado(estado: EstadoDoAuto): string {
  const topo = `Auto · limite ${estado.limite} ao mesmo tempo · ${estado.emUso} em uso na máquina`
  if (!estado.itens.length) return `${topo}\nNenhuma tarefa deste espaço no Auto.`
  const linhas = estado.itens.map((i) => {
    const partes = [`${STATUS_EM_TEXTO[i.status]} (${i.agente}, ${i.onde === 'andar' ? 'andar novo' : 'pasta do espaço'})`]
    if (i.status === 'rodando' && i.atencao) partes.push(i.atencao === 'duvida' ? 'espera você (dúvida)' : i.atencao === 'pergunta' ? 'espera você (pergunta da CLI)' : 'comando em segundo plano há muito')
    if (i.decisor) partes.push(`decisor: ${i.decisor.nome}`)
    if (i.fim) partes.push(i.fim === 'entregou' ? 'entregou' : 'parou sem entregar')
    if (i.erro) partes.push(i.erro)
    if (i.aviso) partes.push(i.aviso)
    return `  #${i.numero} "${i.titulo}" · ${partes.join(' · ')}`
  })
  return `${topo}\n${linhas.join('\n')}`
}
