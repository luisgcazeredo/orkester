// O arquivo morto do kanban: `kanban-arquivo.jsonl`, ao lado do `kanban.json`. Só se ACRESCENTA linha (nunca se
// reescreve): `{"v":1,"tarefa":{…}}` manda uma concluída para lá, `{"v":1,"volta":N}` a tira. A última linha de cada
// número vale. Linha quebrada (o app fechou no meio) é pulada e continua no arquivo. Só disco, sem Electron.
import { closeSync, fstatSync, fsyncSync, openSync, readFileSync, readSync, statSync, writeSync } from 'node:fs'
// @ts-expect-error TS ainda exige allowImportingTsExtensions; a prova roda no Node, que precisa da extensão.
import { LIMITES_DO_KANBAN, separarArquivo, type ArquivoDoKanban, type Tarefa } from '../shared/kanban.ts'

export const NOME_DO_ARQUIVO_MORTO = 'kanban-arquivo.jsonl'

export interface ArquivoMorto {
  tarefas: ReadonlyMap<number, Tarefa>
  /** O maior número que já passou por aqui: o kanban nunca o repete. */
  maior: number
  /** Não deu para ler, ou é de uma versão mais nova: não se arquiva nada nele. */
  travado?: true
}

interface Guardado {
  marca: string
  tarefas: Map<number, Tarefa>
  maior: number
  travado?: true
}

/** O que já foi lido de cada arquivo: a leitura do kanban é de 3 em 3 s, e o morto só cresce. */
const lidos = new Map<string, Guardado>()

function marcaDe(caminho: string): string {
  const s = statSync(caminho)
  return `${s.size}:${s.mtimeMs}`
}

type Ler = (json: unknown) => Tarefa | null

function aplicarLinha(g: Guardado, texto: string, ler: Ler): void {
  if (!texto.trim()) return
  let x: { v?: unknown; tarefa?: unknown; volta?: unknown }
  try {
    x = JSON.parse(texto)
  } catch {
    return
  }
  if (!x || typeof x !== 'object') return
  if (typeof x.v === 'number' && x.v > 1) g.travado = true
  if (typeof x.volta === 'number') {
    g.tarefas.delete(x.volta)
    if (Number.isSafeInteger(x.volta)) g.maior = Math.max(g.maior, x.volta)
    return
  }
  const t = ler(x.tarefa)
  if (!t) return
  g.tarefas.set(t.numero, t)
  g.maior = Math.max(g.maior, t.numero)
}

/** Nunca lança: sem arquivo, vazio; ilegível, vazio e `travado` (o quadro abre igual). */
export function lerArquivoMorto(caminho: string, ler: Ler): ArquivoMorto {
  try {
    const marca = marcaDe(caminho)
    const antes = lidos.get(caminho)
    if (antes?.marca === marca) return antes
    const g: Guardado = { marca, tarefas: new Map(), maior: 0 }
    for (const linha of readFileSync(caminho, 'utf8').split('\n')) aplicarLinha(g, linha, ler)
    lidos.set(caminho, g)
    return g
  } catch (e) {
    lidos.delete(caminho)
    return { tarefas: new Map(), maior: 0, ...((e as NodeJS.ErrnoException).code === 'ENOENT' ? {} : { travado: true as const }) }
  }
}

/** Acrescenta e só volta depois de o sistema confirmar no disco (é o que autoriza tirar a tarefa do quadro). Lança. */
function acrescentar(caminho: string, linhas: string[]): void {
  const fd = openSync(caminho, 'a+')
  try {
    const tamanho = fstatSync(fd).size
    const ultimo = Buffer.alloc(1)
    // o resto de uma escrita interrompida não pode engolir a 1ª linha nova
    const emenda = tamanho > 0 && readSync(fd, ultimo, 0, 1, tamanho - 1) === 1 && ultimo[0] !== 10 ? '\n' : ''
    const dados = Buffer.from(`${emenda}${linhas.join('\n')}\n`, 'utf8')
    for (let feito = 0; feito < dados.length; ) feito += writeSync(fd, dados, feito, dados.length - feito)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
    // relê na próxima (inclusive se a escrita falhou no meio)
    lidos.delete(caminho)
  }
}

export function arquivar(caminho: string, tarefas: readonly Tarefa[]): void {
  acrescentar(caminho, tarefas.map((tarefa) => JSON.stringify({ v: 1, tarefa })))
}

export function tirarDoArquivo(caminho: string, numero: number): void {
  acrescentar(caminho, [JSON.stringify({ v: 1, volta: numero })])
}

/** As arquivadas que valem: o que está no quadro ou na lixeira vence (o app pode ter fechado entre as duas gravações). */
export function arquivadasDe(morto: ArquivoMorto, quadro: Pick<ArquivoDoKanban, 'tarefas' | 'lixeira'>): Map<number, Tarefa> {
  const saida = new Map(morto.tarefas)
  for (const t of [...quadro.tarefas, ...quadro.lixeira]) saida.delete(t.numero)
  return saida
}

/**
 * Grava o kanban tirando as concluídas antigas, nesta ordem: **primeiro o morto, depois o quadro** (fechar no meio
 * deixa a tarefa nos dois, e o quadro vence). `presas` `null` = não arquiva. Sem conseguir gravar o morto, o quadro vai
 * inteiro, a não ser que passe do teto (a leitura cortaria): aí nada é gravado. Lança.
 */
export function gravarComArquivo(
  caminho: string,
  novo: ArquivoDoKanban,
  presas: ReadonlySet<number> | null,
  gravarQuadro: (quadro: ArquivoDoKanban) => void,
  aviso: (texto: string) => void = () => {},
  anterior?: { quadro: Pick<ArquivoDoKanban, 'tarefas' | 'lixeira'>; morto: ArquivoMorto }
): { quadro: ArquivoDoKanban; arquivadas: number } {
  // apagada de vez (lixeira esvaziada ou cheia) e ainda no morto, por uma baixa que não foi gravada: a baixa vai agora,
  // ANTES do quadro, senão ela reapareceria em Arquivadas. Sem conseguir, nada é apagado.
  if (anterior && !anterior.morto.travado) {
    const ficam = new Set([...novo.tarefas, ...novo.lixeira].map((t) => t.numero))
    for (const t of [...anterior.quadro.tarefas, ...anterior.quadro.lixeira]) if (!ficam.has(t.numero) && anterior.morto.tarefas.has(t.numero)) tirarDoArquivo(caminho, t.numero)
  }
  let { quadro, saem } = presas ? separarArquivo(novo, presas) : { quadro: novo, saem: [] as Tarefa[] }
  if (saem.length) {
    try {
      arquivar(caminho, saem)
    } catch (e) {
      const motivo = `não consegui gravar o arquivo morto do kanban: ${e instanceof Error ? e.message : String(e)}`
      if (novo.tarefas.length > LIMITES_DO_KANBAN.tarefas) throw new Error(motivo)
      aviso(motivo)
      quadro = novo
      saem = []
    }
  }
  gravarQuadro(quadro)
  return { quadro, arquivadas: saem.length }
}
