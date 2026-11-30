// Kanban (página, 1.9.7): campos do painel (a Pasta no Enter; as etiquetas aceitam várias de uma vez, separadas por vírgula, `a, b, c`),
// o aviso "Feito: N tarefas em K pastas · Desfazer" do menu ⋯ da coluna e o rodapé do painel ("Criada por você…").
// Puro (sem DOM, sem React): a `etiquetas.prova` roda no Node.
import type { Quem } from '../../../../shared/kanban'
// @ts-expect-error o Node roda TypeScript direto e exige a extensão
import { LIMITES_DO_KANBAN, normalizar } from '../../../../shared/kanban.ts'
// @ts-expect-error o Node roda TypeScript direto e exige a extensão
import { NOME_DO_USUARIO } from '../../../../shared/automacoes.ts'

export interface EtiquetasSeparadas {
  /** As que entram (na ordem digitada, sem as repetidas nem as que a tarefa já tem), cada uma com até 24 letras. */
  novas: string[]
  /** O que avisar ao lado do campo (cortada, de fora pelo limite), ou null. */
  aviso: string | null
}

/**
 * Separa `a, b, c` pela vírgula. Respeita os limites do kanban: até 8 etiquetas na tarefa (contando as que ela já
 * tem) e até 24 letras cada (a mais longa é cortada). Repetidas (sem caixa nem acento) entram uma vez só.
 */
export function separarEtiquetas(texto: string, atuais: readonly string[]): EtiquetasSeparadas {
  const max = LIMITES_DO_KANBAN.etiquetas as number
  const tamanho = LIMITES_DO_KANBAN.etiqueta as number
  const vistas = new Set(atuais.map(normalizar))
  const novas: string[] = []
  const cortadas: string[] = []
  const deFora: string[] = []
  for (const parte of texto.split(',')) {
    let e = parte.replace(/\s+/g, ' ').trim()
    if (!e) continue
    if ([...e].length > tamanho) {
      e = [...e].slice(0, tamanho).join('').trim()
      cortadas.push(e)
    }
    if (vistas.has(normalizar(e))) continue
    vistas.add(normalizar(e))
    if (atuais.length + novas.length >= max) deFora.push(e)
    else novas.push(e)
  }
  const avisos: string[] = []
  if (cortadas.length) avisos.push(`cortada${cortadas.length > 1 ? 's' : ''} em ${tamanho} letras: ${cortadas.join(', ')}`)
  if (deFora.length) avisos.push(`a tarefa tem no máximo ${max} etiquetas; ficou de fora: ${deFora.join(', ')}`)
  return { novas, aviso: avisos.length ? avisos.join('; ') : null }
}

/**
 * O campo Pasta do painel: o que gravar. `undefined` = nada (igual à pasta de agora, ou o mesmo valor já foi mandado e
 * ainda não voltou: o Enter grava e o blur logo depois não manda de novo); `null` = tirar da pasta (campo vazio).
 */
export function pastaParaGravar(digitado: string, atual: string | undefined, enviada: string | null): string | null | undefined {
  const nova = digitado.trim()
  if (nova === (atual ?? '') || nova === enviada) return undefined
  return nova || null
}

/** Pastas citadas pelo nome no aviso; passou disso, "…". */
const PASTAS_NO_AVISO = 3

/**
 * O aviso depois de organizar. 1ª abertura: "Feito organizado por versão". Senão diz a coluna e para onde foi (U21):
 * `Feito: 1 tarefa na pasta "cliente-a"` e, com várias pastas, `Feito: 3 tarefas em 2 pastas (1.9.7, 1.9.6)` (até 3
 * nomes, depois "…"). Sem o destino (`pastas` vazio), só "Feito: N tarefas organizadas". Sem `coluna`, sem o prefixo.
 */
export function textoDoOrganizado(quantas: number, inicial: { coluna: string } | null = null, pastas: readonly string[] = [], coluna?: string): string {
  if (inicial) return `${inicial.coluna} organizado por versão`
  const onde = coluna ? `${coluna}: ` : ''
  const tarefas = quantas === 1 ? '1 tarefa' : `${quantas} tarefas`
  if (pastas.length === 1) return `${onde}${tarefas} na pasta "${pastas[0]}"`
  if (pastas.length > 1) {
    const nomes = pastas.slice(0, PASTAS_NO_AVISO).join(', ') + (pastas.length > PASTAS_NO_AVISO ? ', …' : '')
    return `${onde}${tarefas} em ${pastas.length} pastas (${nomes})`
  }
  return `${onde}${quantas === 1 ? '1 tarefa organizada' : `${quantas} tarefas organizadas`}`
}

/** O nome na tela (U20): o usuário é "você"; agente e fluxo, pelo nome. */
export function nomeNaTela(q: Pick<Quem, 'id' | 'nome'>): string {
  return !q.id && q.nome === NOME_DO_USUARIO ? 'você' : q.nome
}

/**
 * O rodapé do painel (U20): `Criada por você em 30/11 11:11`; a parte "atualizada" só entra se a pessoa ou a hora
 * (como a tela mostra) for outra; e "concluída", se houver. `quando` formata a hora.
 */
export function textoDoRodape(
  t: { criadaPor: Pick<Quem, 'id' | 'nome'>; criadaEm: number; atualizadaPor: Pick<Quem, 'id' | 'nome'>; atualizadaEm: number; concluidaEm?: number },
  quando: (ms: number) => string
): string {
  const criada = `Criada por ${nomeNaTela(t.criadaPor)} em ${quando(t.criadaEm)}`
  const mesmo = nomeNaTela(t.atualizadaPor) === nomeNaTela(t.criadaPor) && (t.atualizadaPor.id ?? '') === (t.criadaPor.id ?? '') && quando(t.atualizadaEm) === quando(t.criadaEm)
  const atualizada = mesmo ? '' : ` · atualizada por ${nomeNaTela(t.atualizadaPor)} em ${quando(t.atualizadaEm)}`
  return `${criada}${atualizada}${t.concluidaEm ? ` · concluída em ${quando(t.concluidaEm)}` : ''}`
}
