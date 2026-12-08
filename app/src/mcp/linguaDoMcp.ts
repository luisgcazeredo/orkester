// A língua do MCP (1.9.10, C1): o app escreve seus erros na língua do `ork` ("diga qual com --espaco \"Nome\"",
// "ork kanban soltar 7 Nome"). Quem chama pelo MCP não tem `ork` nem bandeira: tem ferramentas e parâmetros
// (`espaco: "Nome"`, `kanban_soltar (numero, quem)`). Esta tradução vive **só na borda do MCP** (mcp/orkester.ts); o
// main e o shared/kanban.ts seguem falando `ork`, porque o terminal dos agentes precisa disso.
//
// Puro (sem cano, sem stdout), para a prova exercitar a lista inteira. Regra de ouro, que a prova confere para todo
// erro do app que cita `ork ` ou `--`: a saída não contém `ork ` nem ` --`. Erro novo com `ork ` cai no fim (rede de
// segurança) e a prova o mostra, para ganhar uma frase própria aqui.

/** Quem chama: a chave do usuário, ou o crachá de um agente (kanban/fluxos dentro de um terminal do Orkester). */
export type QuemFala = 'usuario' | 'agente'

/** Opção do `ork` → parâmetro da ferramenta, quando o nome muda. */
const PARAMETRO: Record<string, string> = { etiqueta: 'etiquetas', para: 'para', tarefa: 'tarefa', esforco: 'esforco' }

/** `ork kanban <verbo>` → ferramenta e parâmetros. `pasta`, `pegar` e `coluna` não têm ferramenta própria. */
const KANBAN: Record<string, string> = {
  ver: 'kanban',
  criar: 'kanban_criar (titulo, descricao, coluna, responsavel, etiquetas, pasta)',
  mover: 'kanban_mover (numero, coluna, posicao)',
  editar: 'kanban_editar (numero, titulo, descricao, etiquetas, pasta)',
  pasta: 'kanban_editar (numero, pasta)',
  atribuir: 'kanban_atribuir (numero, responsavel)',
  pegar: 'kanban_atribuir (numero, responsavel)',
  entregar: 'kanban_entregar (numero, para)',
  soltar: 'kanban_soltar (numero, quem)',
  comentar: 'kanban_comentar (numero, texto)',
  apagar: 'kanban_apagar (numero, confirmar: true)',
  auto: 'kanban_auto (ver), kanban_auto_rodar, kanban_auto_tirar ou kanban_auto_limite',
  coluna: 'a página Kanban (colunas são do usuário)'
}

const FLUXO: Record<string, string> = {
  listar: 'fluxo_ver',
  ver: 'fluxo_ver (nome, json)',
  criar: 'fluxo_criar (fluxo, pasta)',
  editar: 'fluxo_editar (nome, fluxo)',
  ligar: 'fluxo_ligar (nome)',
  desligar: 'fluxo_desligar (nome)',
  rodar: 'fluxo_rodar (nome)',
  execucoes: 'fluxo_execucoes (nome, n)',
  apagar: 'fluxo_apagar (nome, confirmar: true)'
}

/** `ork <verbo>` solto → a ferramenta que faz o mesmo. Verbo que o MCP não tem fica de fora (cai na frase genérica). */
const VERBO: Record<string, string> = {
  espacos: 'espacos',
  quadro: 'quadro',
  funcoes: 'funcoes',
  funcao: 'funcoes',
  modelos: 'modelos',
  ver: 'ver_cartao',
  abrir: 'abrir_cartao',
  modelo: 'trocar_modelo (cartao, modelo, esforco)',
  motor: 'trocar_motor (cartao, motor, quando)',
  catalogo: 'importar_catalogo (pasta)',
  partitura: 'partituras (e subir_partitura, para usar uma)'
}

/** Os argumentos que o `ork` mostra depois do verbo: `<n>`, `[Nome]`, `"Título"`, `7`, `Nome|ninguem`, `--flag`, `…`. */
const ARGS = String.raw`(?:\s+(?:<[^>]*>|\[[^\]]*\]|"[^"]*"|\u0001\d+\u0002|\d+|[A-Za-zÀ-ÿ]+(?:\|[\w]+)+|--[\w-]+|…|\||Nome|texto|pasta|[\w-]+\.(?:json|md)))*`

type Regra = readonly [RegExp, string | ((...p: string[]) => string)]

/** Frases próprias, na ordem. Cada uma troca o trecho inteiro por algo que faz sentido para um cliente de ferramentas. */
const REGRAS: readonly Regra[] = [
  // a rede de segurança do cabeçalho do `ork` ("Veja `ork ajuda`.") não tem equivalente
  [/\s*Veja `?ork ajuda( \w+)?`?\.?/g, ''],
  [/\s*\(veja `?ork ajuda( \w+)?`?\)/g, ''],
  [/\s*\(veja `ork espacos`\)/g, ' (veja a ferramenta espacos)'],
  [/\s*Veja ork espacos\./g, ' Veja a ferramenta espacos.'],
  [/\(ork kanban ver\)/g, '(veja a ferramenta kanban)'],
  // dois ou mais espaços abertos / nenhum aberto
  [/diga --espaco "Nome"/g, 'diga espaco: "Nome"'],
  [/diga qual com --espaco "Nome"/g, 'diga qual com espaco: "Nome"'],
  // a chave só lista e usa partituras
  [/pela chave só dá para listar ou usar: ork partitura usar "Nome"/g, 'só dá para listar (partituras) ou usar (subir_partitura (nome))'],
  // o crachá: o servidor roda num terminal do Orkester sem crachá
  [
    /Dentro do Orkester use `ork kanban`; o kanban de outro espaço é do usuário, pela página\./g,
    'Num terminal do Orkester o kanban só vale com o crachá do agente; o kanban de outro espaço é do usuário, pela página.'
  ],
  // pegar/soltar sem ferramenta própria
  [/você sai com: ork kanban soltar (\d+)/g, (_t, n) => `você sai com: kanban_soltar (numero: ${n})`],
  [/diga quem sai: ork kanban soltar (\d+) Nome/g, (_t, n) => `diga quem sai: kanban_soltar (numero: ${n}, quem)`],
  // o --arquivo do `ork` é o parâmetro de texto da ferramenta
  [/ \(ou --arquivo\)/g, ''],
  [/ \(ou --arquivo [\w.]+\)/g, ''],
  [/ \| --arquivo [\w.]+/g, ''],
  [/\[?--descricao T \| --arquivo f\.md\]?/g, 'descricao'],
  // "tire o --pasta ou crie a pasta pela página", "tire o --tarefa", "tire o --espaco": o parâmetro, não a bandeira
  [/\bvocê só mexe (no kanban|nos fluxos) do seu espaço: tire o --espaco \(([^)]*)\)/g, 'só dá para mexer $1 do espaço do terminal: tire o parâmetro espaco ($2)'],
  [/tire o --(\w+)/g, (_t, nome) => `tire o parâmetro ${PARAMETRO[nome] ?? nome}`],
  [/ou use --funcao "Papel"/g, 'ou use funcao: "Papel"'],
  [/--funcao "Papel"/g, 'funcao: "Papel"'],
  [/diga o que mudar: --titulo, --descricao \(ou --arquivo\), --etiqueta, --pasta/g, 'diga o que mudar: titulo, descricao, etiquetas ou pasta'],
  [/crie sem --coluna/g, 'crie sem o parâmetro coluna'],
  [/--posicao aceita topo, fim ou um número a partir de 1/g, 'posicao aceita topo, fim ou um número a partir de 1'],
  [/--tarefa precisa do número da tarefa \(ex\.: --tarefa 12\)/g, 'tarefa precisa do número da tarefa (ex.: tarefa: 12)'],
  [/para apagar, confirme: ork kanban apagar (\d+) --confirmar \(vai para a lixeira\)/g, (_t, n) => `para apagar, confirme: kanban_apagar (numero: ${n}, confirmar: true); vai para a lixeira`],
  [/apagar é para sempre \(vão junto as execuções\): ork fluxo apagar "([^"]*)" --confirmar/g, (_t, nome) => `apagar é para sempre (vão junto as execuções): fluxo_apagar (nome: "${nome}", confirmar: true)`],
  [/o nome vai dentro do JSON: ork fluxo criar --arquivo fluxo\.json \[--pasta "P"\]/g, 'o nome vai dentro do JSON do parâmetro fluxo (fluxo_criar)'],
  [/falta o fluxo: ([^(]*?) \(o JSON do `ork fluxo ver "Nome" --json`\)/g, 'falta o fluxo: mande o JSON no parâmetro fluxo (o de fluxo_ver com json: true)'],
  [/o JSON do `ork fluxo ver "Nome" --json`/g, 'o JSON do fluxo_ver com json: true'],
  [/O JSON inteiro \(para editar\): ork fluxo ver "Nome" --json/g, 'O JSON inteiro (para editar): fluxo_ver (nome, json: true)'],
  // frases que falam com o agente e podem chegar pela chave do usuário
  [/ork catalogo importar <pasta>/g, 'importar_catalogo (pasta)'],
  [/pelo ork e/g, 'pelo terminal e'],
  [/\(página, MCP ou o ork dele\)/g, '(página ou MCP)'],
  [/entre agentes, `ork pedir <nome> --tarefa N`/g, 'entre agentes, o pedido do agente leva a tarefa'],
  // dicas de sucesso que mandam criar (1.9.10, revisão do Escriba): sem isso o `ork` vazava no fim da resposta
  [/Crie com: ork kanban criar "Título"/g, 'Crie com: kanban_criar (titulo: "Título")'],
  [/Crie com `ork fluxo criar --arquivo fluxo\.json`/g, 'Crie com fluxo_criar (fluxo, pasta).']
]

/** Bandeiras que sobraram: `--espaco "X"` → `espaco: "X"`, `--linhas` → `linhas`. */
function bandeiras(t: string): string {
  return t
    .replace(/--([a-z][\w-]*)(?:[ =])("[^"]*"|\u0001\d+\u0002)/g, (_m, nome: string, v: string) => `${PARAMETRO[nome] ?? nome}: ${v}`)
    .replace(/--([a-z][\w-]*)/g, (_m, nome: string) => PARAMETRO[nome] ?? nome)
}

/** `ork kanban soltar 7 Nome` → `kanban_soltar (numero, quem)` (e o mesmo para fluxo e para os verbos soltos). */
function comandos(t: string): string {
  let s = t.replace(new RegExp('`?ork kanban (\\w+)' + ARGS + '`?', 'g'), (_m, v: string) => KANBAN[v] ?? 'a ferramenta kanban')
  s = s.replace(new RegExp('`?ork fluxo (\\w+)' + ARGS + '`?', 'g'), (_m, v: string) => FLUXO[v] ?? 'a ferramenta fluxo_ver')
  s = s.replace(new RegExp('`?ork (\\w+)' + ARGS + '`?', 'g'), (_m, v: string) => VERBO[v] ?? `o comando "${v}" do terminal do agente`)
  return s
}

/**
 * O erro do app, na língua do MCP. `quem` troca só as frases que falam com um agente ("você ...") quando quem
 * chama é o usuário.
 */
export function linguaDoMcp(erro: string, quem: QuemFala = 'usuario'): string {
  let t = erro
  for (const [padrao, troca] of REGRAS) t = t.replace(padrao, troca as string)
  // o que está entre aspas é dado do usuário (nome de cartão, tarefa, fluxo que o erro ecoa): fica como veio, sem a
  // troca de `--x` nem de `ork x`. Guardado em marcadores durante o resto da tradução e devolvido no fim.
  const guardados: string[] = []
  t = t.replace(/"[^"]*"/g, (m) => `\u0001${guardados.push(m) - 1}\u0002`)
  t = bandeiras(comandos(t))
  // rede de segurança: nada de `ork ` nem de bandeira, mesmo em frase que ninguém previu
  t = t.replace(/\bork (?=[a-zà-ÿ])/gi, 'o Orkester ').replace(/ --(?=\S)/g, ' ')
  t = t.replace(/\u0001(\d+)\u0002/g, (_m, i: string) => guardados[Number(i)])
  if (quem === 'usuario') t = t.replace(/\bvocê sai com:/g, 'o agente sai com:')
  return t.replace(/\s{2,}/g, ' ').replace(/\s+([.,;:)])/g, '$1').trim()
}

/**
 * As frases de AJUDA que o app escreve no fim de uma resposta de sucesso (quadro vazio, fluxo sem fluxos, "o JSON
 * inteiro"). Só estas linhas são traduzidas: o resto da resposta é dado do usuário (título, descrição, comentário,
 * JSON do fluxo) e passa como veio, mesmo que cite `ork` ou `--x`.
 */
const DICA_DE_SUCESSO = /^(?:Nenhuma tarefa ainda\.|Não há fluxos neste espaço\.|O JSON inteiro \(para editar\))/

export function sucessoNaLinguaDoMcp(resposta: string, quem: QuemFala = 'usuario'): string {
  return resposta
    .split('\n')
    .map((linha) => (DICA_DE_SUCESSO.test(linha) ? linguaDoMcp(linha, quem) : linha))
    .join('\n')
}
