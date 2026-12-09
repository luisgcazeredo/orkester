import type { Espaco, No, Plano } from './modelo'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import de execução.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { mapearPlanos } from './planos.ts'

// C1 da 1.9.9 (regra do Luís: "não acho legal ele enxergar o C sem permissão"): cartão de pasta ou pasta de terminal
// ampla (ou de rede, C-d1) que o usuário NÃO confirmou não é gravado. O main decide as recusas e grava com
// `aplicarRecusas`; a janela dona recebe as mesmas recusas (aviso `cartoes-recusados`) e aplica a mesma função, para não
// seguir mostrando o cartão.

/**
 * Um cartão cuja pasta foi recusada, e o que fica no lugar (o que estava gravado; null = não havia). `pasta` é a que a
 * linha mostra (a real, se ampla; `\host\x`, se de rede); `enviado` é o texto que a janela mandou nesse cartão (C-p2:
 * só se desfaz o cartão que ainda tem ESSE texto); `rede` diz que a recusa foi de pasta de rede.
 */
export type RecusaDeCartao =
  | { noId: string; tipo: 'pasta'; pasta: string; enviado: string; rede?: true; volta: { caminho: string; expandidas: string[] } | null }
  | { noId: string; tipo: 'terminal'; pasta: string; enviado: string; rede?: true; volta: string | null }

function aplicarNoPlano<P extends Plano>(plano: P, porId: Map<string, RecusaDeCartao>): P {
  const fora = new Set<string>()
  const nos: No[] = []
  for (const no of plano.nos) {
    const r = porId.get(no.id)
    // C-p2: o cartão mudou de pasta depois do salvamento (agente, Ctrl+Z): a pasta nova não é a recusada, fica
    if (no.tipo === 'pasta' && r?.tipo === 'pasta' && no.caminho === r.enviado) {
      if (r.volta) nos.push({ ...no, caminho: r.volta.caminho, expandidas: r.volta.expandidas })
      else fora.add(no.id)
    } else if (no.tipo === 'terminal' && r?.tipo === 'terminal' && no.pasta === r.enviado) {
      const { pasta: _recusada, ...semPasta } = no
      nos.push(r.volta ? { ...no, pasta: r.volta } : semPasta)
    } else nos.push(no)
  }
  const cordas = fora.size ? plano.cordas.filter((c) => !fora.has(c.de) && !fora.has(c.para)) : plano.cordas
  return { ...plano, nos, cordas }
}

/**
 * O espaço sem as pastas recusadas, em todos os planos (térreo, andares e o `fora`): o cartão de pasta novo sai (com as cordas
 * dele), o mudado volta ao que estava; o terminal volta à pasta que tinha ou fica sem pasta própria. Só mexe no cartão
 * que ainda tem o caminho recusado (`enviado`).
 */
export function aplicarRecusas(espaco: Espaco, recusas: RecusaDeCartao[]): Espaco {
  if (!recusas.length) return espaco
  const porId = new Map(recusas.map((r) => [r.noId, r]))
  return mapearPlanos(espaco, (p) => aplicarNoPlano(p, porId))
}

/** A linha que a janela mostra: "Cartão não gravado: a pasta X é ampla e você não confirmou." (+N, se mais de um). */
export function linhaDasRecusas(recusas: RecusaDeCartao[]): string {
  if (!recusas.length) return ''
  const mais = recusas.length > 1 ? ` (e mais ${recusas.length - 1})` : ''
  const porque = recusas[0].rede ? 'está na rede' : 'é ampla'
  return `Cartão não gravado: a pasta ${recusas[0].pasta} ${porque} e você não confirmou.${mais}`
}

/**
 * C-p1: o `salvarEspaco` pode esperar o diálogo de pasta ampla ou de rede. Enquanto isso, a janela grava de novo (um
 * agente fechou o terminal, por exemplo), e esse salvamento mais novo não pergunta nada e grava na hora. Quando o mais
 * velho voltar do diálogo, ele não pode gravar por cima. Cada salvamento pega a sua vez ao começar; a função devolvida
 * diz se ele ainda é o mais novo daquele espaço (os espaços não se misturam).
 */
export function ordemDosSalvamentos(): (espacoId: string) => () => boolean {
  const ultimo = new Map<string, number>()
  return (espacoId) => {
    const vez = (ultimo.get(espacoId) ?? 0) + 1
    ultimo.set(espacoId, vez)
    return () => ultimo.get(espacoId) === vez
  }
}
