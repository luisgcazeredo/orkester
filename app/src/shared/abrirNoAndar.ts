import type { Corda, Espaco, NoTerminal, Plano } from './modelo'
import type { PermissaoDoAuto } from './kanbanAuto'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { escolherMaestro } from './kanban.ts'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { aplicarPermissao } from './modelos.ts'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { abrir } from './quadro/transformacoes.ts'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { mapearPlanos, mudarPlano, planoDoCartao as planoDoCartaoDe } from './planos.ts'

// Abrir cartão para o Auto (1.9.11, frente B): num andar que não é o à mostra, com permissão, e ligado a um decisor.
// Tudo puro sobre o espaço: a janela só aplica o resultado, e as provas rodam sem Electron. O andar à mostra nunca muda.

type Pedido = Parameters<typeof abrir>[1]
type Ambiente = Parameters<typeof abrir>[2]
type Resultado = ReturnType<typeof abrir>

/** O plano (térreo, andar ou `fora`, a conversa só no Chat) onde o cartão está. */
export function planoDoCartao(espaco: Espaco, id: string): Plano | undefined {
  return planoDoCartaoDe(espaco, id)
}

/** `null`: o térreo. Um andar que não existe: `undefined` (quem chama recusa, em vez de abrir no lugar errado). */
export function planoDoAndar(espaco: Espaco, andarId: string | null): Plano | undefined {
  return andarId === null ? espaco : espaco.andares.find((a) => a.id === andarId)
}

/**
 * `abrir` num plano que não é o à mostra: o cartão nasce lá, e o `andarAtivo` do espaço continua como estava
 * (a janela não leva o usuário até o andar). Sem criador (o usuário ou o Auto), como no MCP.
 */
export function abrirNoPlano(espaco: Espaco, andarId: string | null, pedido: Pedido, ambiente: Ambiente): Resultado {
  // 1.9.14: conversa só no Chat não tem andar: `fora` com andar é recusa, não "abre no térreo"
  if (andarId !== null && pedido.fora) return { espaco, resposta: { ok: false, erro: 'conversa só no Chat não tem andar' } }
  if (!planoDoAndar(espaco, andarId)) return { espaco, resposta: { ok: false, erro: 'o andar não existe mais neste espaço' } }
  const r = abrir({ ...espaco, andarAtivo: andarId }, pedido, ambiente)
  return { ...r, espaco: { ...r.espaco, andarAtivo: espaco.andarAtivo } }
}

/** Põe a permissão (B1) no comando de um cartão que acabou de nascer. Cartão que não é terminal ou permissão `funcao`: igual. */
export function comPermissao(espaco: Espaco, id: string, permissao: PermissaoDoAuto | undefined): Espaco {
  if (!permissao || permissao === 'funcao') return espaco
  const mexe = (p: Plano): Plano => ({
    ...p,
    nos: p.nos.map((n) => (n.id === id && n.tipo === 'terminal' ? { ...n, comando: aplicarPermissao(n.agente, n.comando, permissao) } : n))
  })
  return mapearPlanos(espaco, (p) => mexe(p))
}

/** O decisor já aberto neste plano: o cartão vivo de agente com a função (a regra de `escolherMaestro`: o que ninguém abriu primeiro). */
export function acharDecisorNoPlano(plano: Plano, funcao: string, opcoes: { vivos?: ReadonlySet<string>; excluir?: string } = {}): { id: string; nome: string } | null {
  // `vivos`: ids de cartão com processo de pé (sem ele, todo cartão conta, como antes). `excluir`: o cartão do próprio Auto, que nunca é o decisor dele.
  const candidatos = plano.nos
    .filter((n): n is NoTerminal => n.tipo === 'terminal' && n.id !== opcoes.excluir)
    .map((n) => ({ id: n.id, nome: n.nome, funcao: n.funcao, criadoPor: n.criadoPor, agente: n.agente as 'claude' | 'codex' | 'shell', vivo: opcoes.vivos ? opcoes.vivos.has(n.id) : true }))
  return escolherMaestro(candidatos as never, funcao)
}

/** Liga dois cartões do mesmo plano por uma corda (de → para); se já há corda entre os dois, em qualquer sentido, não repete. */
export function ligarPorCorda(espaco: Espaco, de: string, para: string, novoId: () => string, agora: () => string): Espaco | null {
  const plano = planoDoCartao(espaco, de)
  if (!plano || !plano.nos.some((n) => n.id === para)) return null
  if (plano.cordas.some((c) => (c.de === de && c.para === para) || (c.de === para && c.para === de))) return espaco
  const corda: Corda = { id: novoId(), de, para, criadoEm: agora() }
  const mexe = (p: Plano): Plano => ({ ...p, cordas: [...p.cordas, corda] })
  return mudarPlano(espaco, plano, mexe)
}
