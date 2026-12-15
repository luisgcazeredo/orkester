import type { Espaco, NoTerminal, Plano, PresetAgente, Funcao } from '../../../../shared/modelo'
import type { PedidoDoAgente, RespostaAoAgente } from '../../../../shared/api'
import type { ModoDePermissao } from '../../../../shared/chat'
import type { Esforco } from '../../../../shared/modelos'
// Node executa as provas TypeScript diretamente e precisa da extensão; o bundler resolve a fonte normalmente.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { abrir, type AmbienteTransformacoesDoQuadro } from '../../../../shared/quadro/transformacoes.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { mapearPlanos, planosComTerminais, tituloDaConversa } from '../../../../shared/planos.ts'

// 1.9.14 (Frente C): as operações da página Chat sobre o ESPAÇO, puras (espaço entra, espaço sai). A janela é dona do
// espaço, então não há IPC novo: `estado/conversas.ts` só aplica estas funções com `mudarEspaco`. Tudo passa por
// `planosComTerminais`/`mapearPlanos` (térreo, andares e `fora`) — esquecer o `fora` mata o processo ou deixa a conversa
// sem poder ser fechada.

const todosOsTerminais = (e: Espaco): NoTerminal[] => planosComTerminais(e).flatMap((p: Plano) => p.nos.filter((n): n is NoTerminal => n.tipo === 'terminal'))

/** Quem o cartão `id` abriu, direta ou indiretamente (por `criadoPor`). Não inclui o próprio. Aguenta ciclo de dado velho. */
export function timeDe(e: Espaco, id: string): string[] {
  const todos = todosOsTerminais(e)
  const achados: string[] = []
  const visto = new Set<string>([id])
  let fila = [id]
  while (fila.length) {
    const proxima: string[] = []
    for (const pai of fila) {
      for (const n of todos) {
        if (n.criadoPor === pai && !visto.has(n.id)) {
          visto.add(n.id)
          achados.push(n.id)
          proxima.push(n.id)
        }
      }
    }
    fila = proxima
  }
  return achados
}

/**
 * Quem é a conversa à frente do time a que `id` pertence: sobe por `criadoPor` enquanto o criador existir. Sem criador
 * (ou criador que já não existe) o cartão é a própria raiz.
 */
export function raizDoTime(e: Espaco, id: string): string {
  const porId = new Map(todosOsTerminais(e).map((n) => [n.id, n] as const))
  const visto = new Set<string>()
  let atual = id
  while (!visto.has(atual)) {
    visto.add(atual)
    const criador = porId.get(atual)?.criadoPor
    if (!criador || !porId.has(criador)) break
    atual = criador
  }
  return atual
}

/** Muda os terminais `ids` onde estiverem. Nada mudou de verdade = o MESMO espaço (a tela não regrava à toa). */
const mudarNos = (e: Espaco, ids: ReadonlySet<string>, mudar: (n: NoTerminal) => NoTerminal): Espaco => {
  if (!ids.size) return e
  let mudou = false
  const novo = mapearPlanos(e, (p: Plano) =>
    p.nos.some((n) => ids.has(n.id))
      ? {
          ...p,
          nos: p.nos.map((n) => {
            if (n.tipo !== 'terminal' || !ids.has(n.id)) return n
            const depois = mudar(n)
            if (depois !== n) mudou = true
            return depois
          })
        }
      : p
  )
  return mudou ? novo : e
}

/** Renomeia só o título da conversa (o `nome` é o do `ork`). Vazio volta ao automático; passa de 80 letras, corta. */
export function renomear(e: Espaco, id: string, titulo: string): Espaco {
  const limpo = titulo.replace(/\s+/g, ' ').trim().slice(0, 80)
  return mudarNos(e, new Set([id]), (n) => {
    if (!limpo) {
      if (n.titulo === undefined) return n
      const { titulo: _tirado, ...resto } = n
      return resto
    }
    return n.titulo === limpo ? n : { ...n, titulo: limpo }
  })
}

/** Fecha a conversa (e o time dela, se `comTime`): o principal encerra o processo na hora e o cache fica. */
export function fechar(e: Espaco, id: string, comTime: boolean): Espaco {
  const ids = new Set([id, ...(comTime ? timeDe(e, id) : [])])
  return mudarNos(e, ids, (n) => (n.fechada ? n : { ...n, fechada: true as const }))
}

/** Reabre: tira a marca; o próximo `sincronizar` recria o processo com `--resume`. */
export function reabrir(e: Espaco, id: string): Espaco {
  return mudarNos(e, new Set([id]), (n) => {
    if (!n.fechada) return n
    const { fechada: _tirada, ...resto } = n
    return resto
  })
}

/**
 * Apaga a conversa (e o time, se `comTime`) do Orkester: some do plano onde estiver (`fora` ou quadro), com as cordas e os
 * visores de código dela. O histórico continua com o Claude. Sem time junto, os filhos ficam como estão (sem criador vivo,
 * viram conversas soltas na lista).
 */
export function apagar(e: Espaco, id: string, comTime: boolean): Espaco {
  const ids = new Set([id, ...(comTime ? timeDe(e, id) : [])])
  const sai = (p: Plano): Plano => {
    if (!p.nos.some((n) => ids.has(n.id) || (n.tipo === 'codigo' && !!n.terminal && ids.has(n.terminal)))) return p
    const nos = p.nos.filter((n) => !ids.has(n.id) && !(n.tipo === 'codigo' && !!n.terminal && ids.has(n.terminal)))
    const vivos = new Set(nos.map((n) => n.id))
    return { ...p, nos, cordas: p.cordas.filter((c) => vivos.has(c.de) && vivos.has(c.para)) }
  }
  const novo = mapearPlanos(e, (p: Plano) => sai(p))
  // sem nenhuma conversa sobrando, o `fora` some (o JSON volta a ser o de quem nunca usou)
  if (novo.fora && novo.fora.nos.length === 0 && novo.fora.cordas.length === 0) {
    const { fora: _fora, ...semFora } = novo
    return semFora as Espaco
  }
  return novo
}

/** O que a tela de Nova conversa manda. */
export interface NovaConversa {
  /** Nome de uma função do espaço. */
  funcao?: string
  /** Id ou nome de um preset (quando não há função). */
  preset?: string
  /** 1.9.16: com quem a conversa abre (o agente da função ou do preset escolhido). Ausente = Claude, como antes. */
  agente?: 'claude' | 'codex'
  modelo?: string
  esforco?: Esforco
  /** Vazio = a da função, senão a do espaço. */
  pasta?: string
  onde: 'chat' | 'quadro'
  primeiraMensagem?: string
  /** Modo de permissão inicial; ausente = o padrão do chat (Auto). */
  modo?: ModoDePermissao
  /** "+ Agente" do painel do time: o cartão do Maestro que abre este. Nasce onde ele mora (fora ou quadro, com corda); `onde` não vale. */
  criador?: string
}

export interface ResultadoDaNova {
  espaco: Espaco
  resposta: RespostaAoAgente
  /** O que mandar ao agente assim que ele estiver pronto (prompt da função + 1ª mensagem). Vazio = nada. */
  primeiroPedido: string
}

type PedidoAbrir = Extract<PedidoDoAgente, { tipo: 'abrir' }>

/**
 * Abre a conversa pelo MESMO `abrir` do `ork abrir --funcao` (contrato do A0): `fora` quando é só no Chat, `motor: 'chat'`.
 * O título já nasce da 1ª mensagem; o modo inicial vai no próprio nó (um passo só, o processo nasce no modo certo).
 */
export function pedidoParaAbrir(e: Espaco, o: NovaConversa): PedidoAbrir {
  return {
    tipo: 'abrir',
    espacoId: e.id,
    criador: o.criador ?? '',
    // sem o agente dito o `abrir` cairia no preset do Claude mesmo com uma função de Codex
    agente: o.agente ?? 'claude',
    ...(o.preset && !o.funcao ? { preset: o.preset } : {}),
    ...(o.funcao ? { funcao: o.funcao } : {}),
    ...(o.modelo ? { modelo: o.modelo } : {}),
    ...(o.esforco ? { esforco: o.esforco } : {}),
    ...(o.pasta ? { pasta: o.pasta } : {}),
    ...(o.onde === 'chat' && !o.criador ? { fora: true } : {}),
    motor: 'chat'
  }
}

export function criarNaEspaco(e: Espaco, o: NovaConversa, ambiente: AmbienteTransformacoesDoQuadro): ResultadoDaNova {
  const r = abrir(e, pedidoParaAbrir(e, o), ambiente)
  if (!r.resposta.ok) return { espaco: e, resposta: r.resposta, primeiroPedido: '' }
  const id = r.resposta.id!
  const mensagem = (o.primeiraMensagem ?? '').trim()
  const titulo = mensagem ? tituloDaConversa({ nome: r.resposta.nome ?? '' }, mensagem) : undefined
  const espaco = mudarNos(r.espaco, new Set([id]), (n) => ({
    ...n,
    ...(titulo ? { titulo } : {}),
    ...(o.modo ? { modoChat: o.modo } : {})
  }))
  const primeiroPedido = [r.resposta.texto, mensagem].filter((t): t is string => !!t && !!t.trim()).join('\n\n')
  return { espaco, resposta: r.resposta, primeiroPedido }
}

/** Os presets que abrem em chat (Claude e, desde a 1.9.16, Codex) e os que não (terminal). `claude` guarda só os do Claude. */
export function presetsDeChat(presets: readonly PresetAgente[]): { claude: PresetAgente[]; codex: PresetAgente[]; semChat: PresetAgente[] } {
  return { claude: presets.filter((p) => p.agente === 'claude'), codex: presets.filter((p) => p.agente === 'codex'), semChat: presets.filter((p) => p.agente === 'shell') }
}

/** A função serve para chat? (o preset dela é do Claude ou do Codex, ou não tem preset e vale o do Claude). */
export function funcaoTemChat(f: Funcao, presets: readonly PresetAgente[]): boolean {
  if (!f.preset) return true
  const p = presets.find((x) => x.id === f.preset)
  return !p || p.agente === 'claude' || p.agente === 'codex'
}
