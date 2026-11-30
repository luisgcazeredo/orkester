import { BrowserWindow, dialog, ipcMain, shell, webContents } from 'electron'
import { randomUUID } from 'node:crypto'
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import {
  PRESETS_PADRAO,
  type Andar,
  type Plano,
  type EntradaPasta,
  type No,
  type Espaco,
  type EspacoCarregado,
  type EstadoJanela,
  type Partitura,
  type Preferencias,
  type Rotina,
  type ResumoEspaco
} from '../shared/modelo'
import { CANAIS_DADOS } from '../shared/api'
import { funcaoDoCoordenador } from '../shared/kanban'
import { leitorValido, pastaFixavelReal, raizesDeLeitura } from '../shared/leitor'
import { juntarPreferencias, type PreferenciasParciais } from '../shared/preferencias'
import { TEMA_PADRAO, destaqueValido, temaValido } from '../shared/temas'
import { SESSAO_VAZIA, sessaoValida, type Sessao } from '../shared/janelas'
import { migrarEspaco } from '../shared/quadro/visor'
import { MAX_NOME_DA_PARTITURA, MAX_PARTITURAS, MAX_PECAS, MAX_TEXTO_DA_PECA } from '../shared/quadro/partituras'
import { MAX_ROTINAS, rotinaValida } from '../shared/rotinas'
import { avisar, avisarTodas, donoDe, esquecerEspaco, exigirDono } from './janelas'

// Tudo do app mora numa pasta só, em JSON e markdown legíveis. O autoteste usa uma pasta temporária limpa.
const AUTOTESTE = process.argv.includes('--autoteste')
const RAIZ = AUTOTESTE ? join(tmpdir(), 'orkester-autoteste') : process.env.ORK_DADOS || join(homedir(), '.orkester')
export const PASTA_DADOS = RAIZ
const PASTA_ESPACOS = join(RAIZ, 'espacos')

/**
 * O app se chamava Maestri Próprio e guardava tudo em `~/.maestri-proprio` (06/11/2026). Na primeira
 * abertura com o nome novo, a pasta inteira muda de nome — é um `rename`, então nada é copiado e nada se
 * perde (quadros, post-its, imagens e o perfil do Chrome do portal). Se as duas existirem, a nova vale e a
 * velha fica onde está: melhor sobrar pasta do que misturar dois estados.
 */
function migrarPastaAntiga(): void {
  if (AUTOTESTE || process.env.ORK_DADOS) return
  const antiga = join(homedir(), '.maestri-proprio')
  if (existsSync(RAIZ) || !existsSync(antiga)) return
  try {
    renameSync(antiga, RAIZ)
    console.log(`dados movidos de ${antiga} para ${RAIZ}`)
  } catch (erro) {
    // não deu (pasta em uso, permissão): o app segue com uma pasta nova e vazia, sem perder a antiga
    console.error('não consegui mover a pasta de dados antiga', erro)
  }
}

const ID_VALIDO = /^[0-9a-f-]{36}$/
const NOTA_VALIDA = /^[\w-]{1,80}\.md$/
export const IMAGEM_VALIDA = /^[0-9a-f-]{36}\.png$/

function lerJson<T>(caminho: string, padrao: T): T {
  try {
    return JSON.parse(readFileSync(caminho, 'utf8')) as T
  } catch {
    return padrao
  }
}

/** Grava num arquivo temporário e troca de nome: um desligamento no meio não corrompe o arquivo. */
function gravar(caminho: string, conteudo: string): void {
  const temporario = `${caminho}.${process.pid}.tmp`
  writeFileSync(temporario, conteudo, 'utf8')
  renameSync(temporario, caminho)
}

function gravarJson(caminho: string, valor: unknown): void {
  gravar(caminho, JSON.stringify(valor, null, 2))
}

/**
 * Gravação atômica dos arquivos que o principal é dono (kanban, automações): temporário + `rename`, e o temporário
 * não fica para trás se algo falhar. `guardarRuim`: o arquivo atual estava ilegível; antes de trocá-lo, uma cópia
 * `.ruim` (para o usuário recuperar à mão).
 */
export function gravarJsonAtomico(destino: string, valor: unknown, guardarRuim: boolean): void {
  const temporario = `${destino}.${process.pid}.tmp`
  if (guardarRuim) {
    try {
      copyFileSync(destino, `${destino}.ruim`)
    } catch {
      // não existia: nada a guardar
    }
  }
  try {
    writeFileSync(temporario, JSON.stringify(valor, null, 2), 'utf8')
    renameSync(temporario, destino)
  } catch (e) {
    rmSync(temporario, { force: true })
    throw e
  }
}

function pastaDoEspaco(id: string): string {
  if (!ID_VALIDO.test(id)) throw new Error('id de espaço inválido')
  return join(PASTA_ESPACOS, id)
}

/** Prints colados no quadro (`ork-imagem://`), um .png por imagem. */
export function pastaImagens(espacoId: string): string {
  return join(pastaDoEspaco(espacoId), 'imagens')
}

/** Apaga as imagens que nenhum cartão (do térreo ou de andar) usa mais. Roda ao abrir o espaço. */
function limparImagens(espaco: Espaco): void {
  const pasta = pastaImagens(espaco.id)
  if (!existsSync(pasta)) return
  const usadas = new Set(planos(espaco).flatMap((p) => p.nos.flatMap((n) => (n.tipo === 'imagem' ? [n.arquivo] : []))))
  for (const arquivo of readdirSync(pasta)) {
    if (IMAGEM_VALIDA.test(arquivo) && !usadas.has(arquivo)) rmSync(join(pasta, arquivo), { force: true })
  }
}

/** Todos os planos do espaço: o térreo e cada andar. */
function planos(espaco: Espaco): Plano[] {
  return [espaco, ...espaco.andares]
}

function resumo(espaco: Espaco): ResumoEspaco {
  const { id, nome, cor, icone, pasta } = espaco
  return {
    id,
    nome,
    cor,
    icone,
    pasta,
    terminais: planos(espaco).reduce((t, p) => t + p.nos.filter((n) => n.tipo === 'terminal').length, 0),
    andares: espaco.andares.map((a) => ({ id: a.id, nome: a.nome, ramo: a.git?.ramo ?? null, estado: a.status?.estado }))
  }
}

/** Espaço salvo por versões antigas ganha os campos novos (andares) com valor vazio. */
function completar(espaco: Espaco): Espaco {
  return { ...espaco, andares: Array.isArray(espaco.andares) ? espaco.andares : [], andarAtivo: espaco.andarAtivo ?? null }
}

/**
 * Quadro salvo antes do visor de código (cartão por arquivo) → quadro com visores, no térreo e em cada andar.
 * A migração é pura (`migrarEspaco`); aqui só se cuida do disco: antes da 1ª gravação migrada guarda-se uma
 * cópia `espaco.json.bak` (só uma: se já existe, é a mais antiga e fica) e só então o arquivo é regravado.
 * Sem a cópia, o espaço fica como estava em disco e a migração roda de novo na próxima abertura.
 */
function migrarCodigosDoEspaco(id: string, espaco: Espaco): Espaco {
  const migrado = migrarEspaco(espaco)
  if (migrado === espaco) return espaco
  const caminho = join(pastaDoEspaco(id), 'espaco.json')
  try {
    try {
      copyFileSync(caminho, `${caminho}.bak`, constants.COPYFILE_EXCL)
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code !== 'EEXIST') throw erro
    }
    gravarJson(caminho, migrado)
    return migrado
  } catch {
    return espaco
  }
}

function lerEspaco(id: string): Espaco | null {
  const caminho = join(pastaDoEspaco(id), 'espaco.json')
  const espaco = existsSync(caminho) ? lerJson<Espaco | null>(caminho, null) : null
  return espaco ? completar(espaco) : null
}

/** Ids dos espaços, na ordem da lista. */
export function idsDosEspacos(): string[] {
  return lerManifesto()
}

const rotinasEmCache = new Map<string, { mtime: number; rotinas: Rotina[]; nomes: Record<string, string> }>()

/**
 * As rotinas de um espaço que nenhuma janela tem aberto (só o disco as conhece), com o nome dos cartões. Guardado
 * pelo horário do arquivo: o painel pergunta de poucos em poucos segundos e não relê o que não mudou.
 */
export function rotinasSalvas(id: string): { rotinas: Rotina[]; nomes: Record<string, string> } {
  if (!ID_VALIDO.test(String(id))) return { rotinas: [], nomes: {} }
  const caminho = join(pastaDoEspaco(id), 'espaco.json')
  let mtime = 0
  try {
    mtime = statSync(caminho).mtimeMs
  } catch {
    return { rotinas: [], nomes: {} }
  }
  const guardado = rotinasEmCache.get(id)
  if (guardado && guardado.mtime === mtime) return guardado
  const espaco = lerEspaco(id)
  const nomes: Record<string, string> = {}
  for (const p of espaco ? planos(espaco) : []) for (const n of p.nos) if (n.tipo === 'terminal') nomes[n.id] = n.nome
  const feito = { mtime, rotinas: (espaco?.rotinas ?? []).filter(rotinaValida), nomes }
  rotinasEmCache.set(id, feito)
  return feito
}

/**
 * Troca UMA rotina de um espaço SEM janela dona (com dono, quem grava é a janela). Mexe só no campo `rotinas` do arquivo
 * como está em disco: não "completa" o espaço e não some com rotina inválida que ele já tinha.
 */
export function gravarRotinaSalva(id: string, rotina: Rotina): boolean {
  if (!ID_VALIDO.test(String(id)) || !rotinaValida(rotina)) return false
  const caminho = join(pastaDoEspaco(id), 'espaco.json')
  const bruto = existsSync(caminho) ? lerJson<Record<string, unknown> | null>(caminho, null) : null
  if (!bruto || !Array.isArray(bruto.rotinas)) return false
  const lista = bruto.rotinas as Array<{ id?: unknown } | null>
  if (!lista.some((r) => r?.id === rotina.id)) return false
  gravarJson(caminho, { ...bruto, rotinas: lista.map((r) => (r?.id === rotina.id ? rotina : r)) })
  rotinasEmCache.delete(id)
  return true
}

const coordenadorEmCache = new Map<string, { mtime: number; campo: unknown }>()

/** O campo `coordenador` como está no disco (`undefined` = o espaço não tem o campo), guardado pelo horário do arquivo. */
function campoDoCoordenador(id: string): { existe: boolean; campo: unknown } {
  if (!ID_VALIDO.test(String(id))) return { existe: false, campo: undefined }
  const caminho = join(pastaDoEspaco(id), 'espaco.json')
  let mtime = 0
  try {
    mtime = statSync(caminho).mtimeMs
  } catch {
    return { existe: false, campo: undefined }
  }
  const guardado = coordenadorEmCache.get(id)
  if (guardado && guardado.mtime === mtime) return { existe: true, campo: guardado.campo }
  const bruto = lerJson<Record<string, unknown> | null>(caminho, null)
  const campo = bruto && typeof bruto === 'object' ? bruto.coordenador : undefined
  coordenadorEmCache.set(id, { mtime, campo })
  return { existe: true, campo }
}

/**
 * A função do coordenador do espaço (1.9.8b), lida do disco: sem o campo = "Maestro" (espaço de antes); `null` =
 * nenhum. Espaço que não existe: nenhum. O kanban, a caixa (recado para cartão fechado) e os Fluxos leem daqui.
 */
export function coordenadorDoEspaco(id: string): string | null {
  const { existe, campo } = campoDoCoordenador(id)
  return existe ? funcaoDoCoordenador({ coordenador: campo }) : null
}

/** Grava o coordenador do espaço (só este campo, no arquivo como está). false = o espaço não existe. */
export function gravarCoordenador(id: string, funcao: string | null): boolean {
  if (!ID_VALIDO.test(String(id)) || !lerManifesto().includes(id)) return false
  const caminho = join(pastaDoEspaco(id), 'espaco.json')
  const bruto = existsSync(caminho) ? lerJson<Record<string, unknown> | null>(caminho, null) : null
  if (!bruto || typeof bruto !== 'object') return false
  gravarJson(caminho, { ...bruto, coordenador: funcao })
  coordenadorEmCache.delete(id)
  return true
}

/** O espaço como está em disco (os andares usam isto para achar ramo e pasta sem confiar na janela). */
export function lerEspacoSalvo(id: string): Espaco | null {
  return ID_VALIDO.test(String(id)) ? lerEspaco(id) : null
}

function lerManifesto(): string[] {
  return lerJson<{ espacos: string[] }>(join(RAIZ, 'manifesto.json'), { espacos: [] }).espacos
}

function gravarManifesto(ids: string[]): void {
  gravarJson(join(RAIZ, 'manifesto.json'), { versao: 1, espacos: ids })
}

function novoEspaco(nome: string, pasta: string): Espaco {
  const agora = new Date().toISOString()
  return {
    versao: 1,
    id: randomUUID(),
    nome,
    pasta,
    cor: '#007AFF',
    icone: 'folder',
    criadoEm: agora,
    abertoEm: agora,
    camera: { x: 0, y: 0, zoom: 1 },
    nos: [],
    cordas: [],
    desenhos: [],
    andares: [],
    andarAtivo: null,
    // 1.9.8b: espaço novo nasce sem coordenador (o kanban dele, sem a coluna de delegar); quem quiser escolhe no ⋯
    coordenador: null
  }
}

function criarEspaco(nome: string, pasta: string): Espaco {
  const espaco = novoEspaco(nome.trim() || 'Sem nome', pasta)
  mkdirSync(join(pastaDoEspaco(espaco.id), 'notas'), { recursive: true })
  gravarJson(join(pastaDoEspaco(espaco.id), 'espaco.json'), espaco)
  gravarManifesto([...lerManifesto(), espaco.id])
  return espaco
}

/**
 * Primeira vez: um espaço vazio, "Meu espaço". Sem post-it (1.9.8b): o quadro vazio ensina o primeiro passo, e um
 * post-it o deixaria de ser vazio. Espaços que já têm o post-it "Bem-vindo" ficam como estão.
 */
function garantirInicio(): void {
  if (AUTOTESTE) rmSync(RAIZ, { recursive: true, force: true })
  migrarPastaAntiga()
  mkdirSync(PASTA_ESPACOS, { recursive: true })
  if (lerManifesto().length > 0) return
  criarEspaco('Meu espaço', homedir())
}

function todosOsEspacos(): Espaco[] {
  return lerManifesto().flatMap((id) => {
    const e = ID_VALIDO.test(id) ? lerEspaco(id) : null
    return e ? [e] : []
  })
}

/** Resumo para quem precisa enxergar os espaços sem ter uma janela dona deles. */
export function resumosDosEspacos(): ResumoEspaco[] {
  return todosOsEspacos().map(resumo)
}

/** Cria pelo comando do agente e avisa as janelas para não deixarem a lista velha. */
export function criarEspacoDoAgente(nome: string, pasta: string): ResumoEspaco {
  const valido = typeof pasta === 'string' && existsSync(pasta) && statSync(pasta).isDirectory()
  const novo = resumo(criarEspaco(nome, valido ? pasta : homedir()))
  avisarTodas({ tipo: 'lista' })
  return novo
}

const ESTADO_PADRAO: EstadoJanela = { versao: 1, espacoAtivo: null, lateralAberta: true, explorador: { aberto: false, raizes: [] } }

/** Caminho real de uma pasta (atalho/junção resolvidos); null se não existe ou não é pasta. */
function resolverPasta(caminho: string): string | null {
  try {
    const r = realpathSync.native(caminho)
    return statSync(r).isDirectory() ? r : null
  } catch {
    return null
  }
}

const raizesRecusadas = new Set<string>()

/**
 * Fica só com as pastas que passam na regra das pastas fixadas, pelo texto e pelo caminho real (nada de disco,
 * casa, ancestral da casa, rede ou pasta inexistente). A recusada é descartada com aviso no log (uma vez por
 * caminho), sem quebrar o resto.
 */
function raizesFixaveis(origem: string, raizes: unknown): string[] {
  if (!Array.isArray(raizes)) return []
  const casa = homedir()
  const boas: string[] = []
  for (const raiz of raizes) {
    if (pastaFixavelReal(raiz, casa, resolverPasta) !== null) boas.push(raiz as string)
    else if (!raizesRecusadas.has(`${origem}|${String(raiz)}`)) {
      raizesRecusadas.add(`${origem}|${String(raiz)}`)
      console.warn(`[dados] ${origem}: pasta descartada (inválida, inexistente ou larga demais): ${JSON.stringify(raiz)}`)
    }
  }
  return boas
}

function lerEstadoDaJanela(): EstadoJanela {
  const lido = lerJson<EstadoJanela>(join(RAIZ, 'estado.json'), ESTADO_PADRAO)
  const explorador = { ...ESTADO_PADRAO.explorador!, ...lido.explorador }
  return { ...ESTADO_PADRAO, ...lido, explorador: { ...explorador, raizes: raizesFixaveis('explorador', explorador.raizes) } }
}

/** Nós de todos os espaços e de todos os andares. */
function todosOsNos(): No[] {
  return todosOsEspacos().flatMap((e) => planos(e).flatMap((p) => p.nos))
}

function estaDentro(raiz: string, caminho: string): boolean {
  const r = relative(raiz, caminho)
  return r === '' || (!r.startsWith('..') && !isAbsolute(r))
}

/** Caminho real, com atalhos e links simbólicos resolvidos; null se não existir. */
function real(caminho: string): string | null {
  try {
    return realpathSync.native(caminho)
  } catch {
    return null
  }
}

/** Compara caminhos reais: um link dentro da pasta que aponta para fora dela não passa. */
function dentroDeUmaArvore(caminho: string): boolean {
  const alvo = real(caminho)
  if (!alvo) return false
  return todosOsNos().some((n) => {
    const raiz = n.tipo === 'pasta' ? real(n.caminho) : null
    return raiz !== null && estaDentro(raiz, alvo)
  })
}

/**
 * Pastas de onde a janela pode listar e ler: as dos espaços e dos andares, as dos cartões (terminal e
 * árvore) e as que o usuário abriu no explorador. É a mesma regra de sempre — nada de caminho qualquer —,
 * só mais larga do que a da árvore, porque agora o explorador e o cartão de código também leem.
 */
export function raizesDoQuadro(): string[] {
  // Pastas fixadas do Leitor: SÓ leitura (listar, ler, vigiar), nunca abrir. Relidas e revalidadas pelo
  // caminho real a cada chamada, para um arquivo editado à mão, uma junção ou um atalho não abrirem o disco.
  const fixadas = lerPreferencias().leitor
  const validas = leitorValido(fixadas, homedir()) && fixadas ? raizesFixaveis('leitor', fixadas.pastas) : []
  return raizesDeLeitura(raizesParaAbrir(), validas, homedir(), resolverPasta)
}

/** Raízes de onde a janela pode **abrir** um arquivo (`shell.openPath`): as do quadro, sem as pastas fixadas do Leitor. */
export function raizesParaAbrir(): string[] {
  const raizes = new Set<string>()
  for (const espaco of todosOsEspacos()) {
    raizes.add(espaco.pasta)
    for (const andar of espaco.andares) if (andar.git) raizes.add(andar.git.pasta)
    for (const plano of planos(espaco)) {
      for (const no of plano.nos) {
        if (no.tipo === 'pasta') raizes.add(no.caminho)
        if (no.tipo === 'terminal' && no.pasta) raizes.add(no.pasta)
      }
    }
  }
  for (const raiz of lerEstadoDaJanela().explorador?.raizes ?? []) raizes.add(raiz)
  return [...raizes]
}

/** O caminho está dentro de alguma raiz do quadro (leitura, com as pastas fixadas)? Pelo caminho real. */
export function dentroDeUmaRaiz(caminho: string): boolean {
  return dentroDe(caminho, raizesDoQuadro())
}

/** O caminho está dentro de uma raiz de onde se pode abrir arquivo (sem as pastas fixadas)? */
function dentroDeUmaRaizParaAbrir(caminho: string): boolean {
  return dentroDe(caminho, raizesParaAbrir())
}

function dentroDe(caminho: string, raizes: string[]): boolean {
  // Arquivo apagado não tem caminho real. Em vez de recusar, resolve a pasta dele: a proteção contra link
  // para fora continua valendo, e quem chamou pode dizer "arquivo não encontrado" — que é a verdade — em vez
  // de "não está em pasta do quadro", que manda procurar o problema no lugar errado.
  const pai = real(dirname(caminho))
  const alvo = real(caminho) ?? (pai ? join(pai, basename(caminho)) : null)
  if (!alvo) return false
  return raizes.some((raiz) => {
    const r = real(raiz)
    return r !== null && estaDentro(r, alvo)
  })
}

const TIPOS_DE_NO = new Set(['terminal', 'postit', 'texto', 'arquivo', 'pasta', 'portal', 'imagem', 'codigo', 'banda'])
const LIMITE_JSON = 20 * 1024 * 1024

function planoValido(p: Plano): boolean {
  return (
    Array.isArray(p?.nos) &&
    Array.isArray(p.cordas) &&
    Array.isArray(p.desenhos) &&
    [p.camera?.x, p.camera?.y, p.camera?.zoom].every(Number.isFinite) &&
    p.nos.every(
      (n) =>
        TIPOS_DE_NO.has(n?.tipo) &&
        typeof n.id === 'string' &&
        [n.x, n.y, n.largura, n.altura, n.z].every(Number.isFinite) &&
        (n.tipo !== 'postit' || NOTA_VALIDA.test(n.arquivo)) &&
        (n.tipo !== 'imagem' || IMAGEM_VALIDA.test(n.arquivo)) &&
        (n.tipo !== 'pasta' || typeof n.caminho === 'string') &&
        (n.tipo !== 'portal' || /^https?:\/\//.test(n.url)) &&
        (n.tipo !== 'codigo' || n.modo === 'diff' || n.modo === 'conteudo') &&
        (n.tipo !== 'banda' || typeof n.nome === 'string')
    )
  )
}

/** Andar com git só aponta para um worktree nosso (em ~/.orkester/andares/<espaço>) e para um ramo andar/. */
function andarValido(a: Andar, espacoId: string): boolean {
  if (typeof a?.id !== 'string' || typeof a.nome !== 'string' || !planoValido(a)) return false
  if (a.git === null) return true
  return (
    typeof a.git?.ramo === 'string' &&
    a.git.ramo.startsWith('andar/') &&
    typeof a.git.pasta === 'string' &&
    estaDentro(join(RAIZ, 'andares', espacoId), resolve(a.git.pasta))
  )
}

/** O que vem da janela só é gravado se tiver a forma de um espaço que já existe. */
function validarParaSalvar(carregado: EspacoCarregado): EspacoCarregado {
  const espaco = carregado?.espaco
  const notas = carregado?.notas
  const ok =
    espaco?.versao === 1 &&
    typeof espaco.id === 'string' &&
    lerManifesto().includes(espaco.id) &&
    planoValido(espaco) &&
    Array.isArray(espaco.andares) &&
    espaco.andares.every((a) => andarValido(a, espaco.id)) &&
    // cada andar com o seu ramo e a sua pasta: dois andares nunca apontam para o mesmo worktree
    new Set(espaco.andares.flatMap((a) => (a.git ? [a.git.ramo] : []))).size === espaco.andares.filter((a) => a.git).length &&
    new Set(espaco.andares.flatMap((a) => (a.git ? [resolve(a.git.pasta).toLowerCase()] : []))).size ===
      espaco.andares.filter((a) => a.git).length &&
    (espaco.andarAtivo === null || espaco.andares.some((a) => a.id === espaco.andarAtivo)) &&
    // rotinas: o que não serve para o relógio não vai para o disco
    (espaco.rotinas === undefined ||
      (Array.isArray(espaco.rotinas) && espaco.rotinas.length <= MAX_ROTINAS && espaco.rotinas.every(rotinaValida))) &&
    typeof notas === 'object' &&
    notas !== null &&
    JSON.stringify(carregado).length < LIMITE_JSON
  if (!ok) throw new Error('espaço inválido: nada foi gravado')
  return carregado
}

const AGENTES = new Set(['claude', 'codex', 'shell'])
const TIPOS_DE_PECA = new Set(['terminal', 'texto', 'postit', 'banda'])

/**
 * Partituras: times salvos. Só entra o que a partitura é — cartão de agente, texto e post-it, com lugar
 * relativo e cordas por índice. Pasta não existe aqui de propósito (ver `shared/quadro/partituras.ts`).
 */
function partiturasValidas(partituras: unknown): boolean {
  if (partituras === undefined) return true
  if (!Array.isArray(partituras) || partituras.length > MAX_PARTITURAS) return false
  return partituras.every(
    (p: Partitura) =>
      typeof p?.id === 'string' &&
      typeof p.nome === 'string' &&
      p.nome.trim().length > 0 &&
      p.nome.length <= MAX_NOME_DA_PARTITURA &&
      [p.largura, p.altura].every(Number.isFinite) &&
      Array.isArray(p.pecas) &&
      p.pecas.length > 0 &&
      p.pecas.length <= MAX_PECAS &&
      p.pecas.every(
        (peca) =>
          TIPOS_DE_PECA.has(peca?.tipo) &&
          [peca.x, peca.y, peca.largura, peca.altura].every(Number.isFinite) &&
          (peca.tipo !== 'terminal' || (AGENTES.has(peca.agente) && typeof peca.nome === 'string' && typeof peca.comando === 'string' && !/[\r\n]/.test(peca.comando))) &&
          (peca.tipo !== 'banda' || (typeof peca.nome === 'string' && peca.nome.length <= 60)) &&
          (peca.tipo === 'terminal' ||
            peca.tipo === 'banda' ||
            (typeof peca.texto === 'string' && peca.texto.length <= MAX_TEXTO_DA_PECA))
      ) &&
      Array.isArray(p.cordas) &&
      p.cordas.every((corda) => Array.isArray(corda) && corda.length === 2 && corda.every((i) => Number.isInteger(i) && i >= 0 && i < p.pecas.length))
  )
}

/** Presets: o comando é digitado no PowerShell quando o terminal abre, então é uma linha só e curta. */
/** As preferências de fábrica: valem na primeira vez e quando o arquivo não dá para ler. */
const PREFERENCIAS_PADRAO: Preferencias = { versao: 1, tema: TEMA_PADRAO, presets: PRESETS_PADRAO, corPostItPadrao: 'amarelo' }

/** O que está gravado agora — a base com que a gravação de cada janela é juntada. */
function lerPreferencias(): Preferencias {
  return lerJson<Preferencias>(join(RAIZ, 'preferencias.json'), PREFERENCIAS_PADRAO)
}

function preferenciasValidas(p: Preferencias): boolean {
  return (
    p?.versao === 1 &&
    temaValido(p.tema) &&
    (p.destaque === undefined || destaqueValido(p.destaque)) &&
    typeof p.corPostItPadrao === 'string' &&
    partiturasValidas(p.partituras) &&
    leitorValido(p.leitor, homedir()) &&
    Array.isArray(p.presets) &&
    p.presets.length > 0 &&
    p.presets.length <= 50 &&
    p.presets.every(
      (x) =>
        typeof x?.id === 'string' &&
        typeof x.nome === 'string' &&
        x.nome.trim().length > 0 &&
        x.nome.length <= 80 &&
        AGENTES.has(x.agente) &&
        typeof x.comando === 'string' &&
        x.comando.length <= 500 &&
        !/[\r\n]/.test(x.comando)
    )
  )
}

let aoApagarEspaco: (id: string) => void = () => {}

/** Quem precisa saber que um espaço foi apagado (os terminais dele morrem junto). */
export function quandoApagarEspaco(fazer: (id: string) => void): void {
  aoApagarEspaco = fazer
}

export function registrarDados(): void {
  garantirInicio()

  ipcMain.handle(CANAIS_DADOS.listarEspacos, (): ResumoEspaco[] => resumosDosEspacos())

  ipcMain.handle(CANAIS_DADOS.carregarEspaco, (_e, id: string): EspacoCarregado | null => {
    const lido = lerEspaco(id)
    if (!lido) return null
    const espaco = migrarCodigosDoEspaco(id, lido)
    limparImagens(espaco)
    const pastaNotas = join(pastaDoEspaco(id), 'notas')
    const notas: Record<string, string> = {}
    for (const no of planos(espaco).flatMap((p) => p.nos)) {
      if (no.tipo !== 'postit' || !NOTA_VALIDA.test(no.arquivo)) continue
      const caminho = join(pastaNotas, no.arquivo)
      notas[no.arquivo] = existsSync(caminho) ? readFileSync(caminho, 'utf8') : ''
    }
    return { espaco, notas }
  })

  ipcMain.handle(CANAIS_DADOS.salvarEspaco, (evento, carregado: EspacoCarregado): ResumoEspaco => {
    const { espaco, notas } = validarParaSalvar(carregado)
    exigirDono(evento, espaco.id)
    const pasta = pastaDoEspaco(espaco.id)
    const pastaNotas = join(pasta, 'notas')
    mkdirSync(pastaNotas, { recursive: true })
    for (const [arquivo, texto] of Object.entries(notas)) {
      if (NOTA_VALIDA.test(arquivo) && typeof texto === 'string') {
        const caminho = join(pastaNotas, arquivo)
        if (!existsSync(caminho) || readFileSync(caminho, 'utf8') !== texto) gravar(caminho, texto)
      }
    }
    // o coordenador é do principal (`gravarCoordenador`): vale o do disco, nunca a cópia (talvez velha) da janela
    const { coordenador: _daJanela, ...semCoordenador } = espaco
    const noDisco = campoDoCoordenador(espaco.id)
    const gravado: Espaco = noDisco.campo === undefined ? semCoordenador : { ...semCoordenador, coordenador: noDisco.campo as string | null }
    // o quadro é gravado antes da limpeza: se algo cair no meio, sobra uma nota órfã, nunca um post-it sem texto
    gravarJson(join(pasta, 'espaco.json'), gravado)
    const emUso = new Set(planos(espaco).flatMap((p) => p.nos.flatMap((n) => (n.tipo === 'postit' ? [n.arquivo] : []))))
    for (const arquivo of readdirSync(pastaNotas)) {
      if (NOTA_VALIDA.test(arquivo) && !emUso.has(arquivo)) rmSync(join(pastaNotas, arquivo))
    }
    const r = resumo(espaco)
    avisarTodas({ tipo: 'resumo', resumo: r }, evento.sender)
    return r
  })

  // espaço aberto em outra janela: ela é que renomeia (e grava); fechado: renomeia direto no disco
  ipcMain.handle(CANAIS_DADOS.renomearEspaco, (_e, id: string, nome: string) => {
    const limpo = String(nome ?? '').trim().slice(0, 120)
    if (!limpo || !lerManifesto().includes(id)) return
    const janela = donoDe(id)
    const conteudo = janela !== undefined ? webContents.fromId(janela) : undefined
    if (conteudo) return avisar(conteudo, { tipo: 'renomear', espacoId: id, nome: limpo })
    const espaco = lerEspaco(id)
    if (!espaco) return
    espaco.nome = limpo
    gravarJson(join(pastaDoEspaco(id), 'espaco.json'), espaco)
    avisarTodas({ tipo: 'resumo', resumo: resumo(espaco) })
  })

  // apaga só o espaço do app (quadro, post-its); a pasta do projeto e os ramos do git ficam
  ipcMain.handle(CANAIS_DADOS.apagarEspaco, (evento, id: string) => {
    if (!lerManifesto().includes(id)) throw new Error('espaço não encontrado')
    const janela = donoDe(id)
    if (janela !== undefined && janela !== evento.sender.id) throw new Error('este espaço está aberto em outra janela; feche-a antes')
    gravarManifesto(lerManifesto().filter((outro) => outro !== id))
    rmSync(pastaDoEspaco(id), { recursive: true, force: true })
    esquecerEspaco(id)
    aoApagarEspaco(id)
    avisarTodas({ tipo: 'lista' }, evento.sender)
  })

  ipcMain.handle(CANAIS_DADOS.mostrarNoExplorer, (_e, caminho: string) => {
    if (typeof caminho !== 'string') return 'caminho inválido'
    const conhecido = todosOsEspacos().some(
      (e) =>
        e.pasta === caminho ||
        e.andares.some((a) => a.git?.pasta === caminho) ||
        planos(e).some((p) => p.nos.some((n) => (n.tipo === 'arquivo' || n.tipo === 'pasta') && n.caminho === caminho))
    )
    if (!conhecido && !dentroDeUmaArvore(caminho)) return 'isso não está no quadro'
    if (!existsSync(caminho)) return 'não encontrado'
    shell.showItemInFolder(caminho)
    return ''
  })

  // Configurações › Geral (1.9.6): mostra e abre só estas duas pastas do app, nunca um caminho vindo da janela
  ipcMain.handle(CANAIS_DADOS.pastasDoApp, () => ({ dados: resolve(RAIZ), registro: resolve(RAIZ, 'registro') }))
  ipcMain.handle(CANAIS_DADOS.abrirPastaDoApp, async (_e, qual: unknown): Promise<string> => {
    if (qual !== 'dados' && qual !== 'registro') return 'pasta desconhecida'
    const alvo = qual === 'dados' ? resolve(RAIZ) : resolve(RAIZ, 'registro')
    try {
      mkdirSync(alvo, { recursive: true })
    } catch (erro) {
      return (erro as Error).message
    }
    return shell.openPath(alvo)
  })

  ipcMain.handle(CANAIS_DADOS.criarEspaco, (evento, nome: string, pasta: string): ResumoEspaco => {
    const valida = typeof pasta === 'string' && existsSync(pasta) && statSync(pasta).isDirectory()
    const novo = resumo(criarEspaco(String(nome ?? ''), valida ? pasta : homedir()))
    avisarTodas({ tipo: 'lista' }, evento.sender)
    return novo
  })

  ipcMain.handle(CANAIS_DADOS.carregarPreferencias, (): Preferencias => lerPreferencias())

  // A janela manda só o que mexeu, e a junção é aqui, com o disco na mão: duas janelas abertas não
  // se apagam mais uma à outra (ver shared/preferencias.ts).
  ipcMain.handle(CANAIS_DADOS.salvarPreferencias, (evento, parcial: PreferenciasParciais) => {
    const juntas = juntarPreferencias(lerPreferencias(), parcial ?? {})
    if (!preferenciasValidas(juntas)) throw new Error('preferências inválidas: nada foi gravado')
    // pastas fixadas: só valida o caminho real quando esta gravação traz o `leitor` (uma pasta apagada depois
    // não pode travar a gravação do tema)
    if (parcial?.leitor && parcial.leitor.pastas.some((p) => pastaFixavelReal(p, homedir(), resolverPasta) === null)) {
      throw new Error('pasta fixada inválida (inexistente, de rede, o disco, a pasta do usuário ou acima dela): nada foi gravado')
    }
    gravarJson(join(RAIZ, 'preferencias.json'), juntas)
    avisarTodas({ tipo: 'preferencias' }, evento.sender)
  })

  ipcMain.handle(CANAIS_DADOS.carregarEstado, (): EstadoJanela => lerEstadoDaJanela())

  // `explorador.raizes` vira raiz de leitura: passa pela mesma regra das pastas fixadas (a inválida cai com aviso)
  ipcMain.handle(CANAIS_DADOS.salvarEstado, (_e, estado: EstadoJanela) => {
    const limpo = estado?.explorador
      ? { ...estado, explorador: { ...estado.explorador, raizes: raizesFixaveis('explorador', estado.explorador.raizes) } }
      : estado
    gravarJson(join(RAIZ, 'estado.json'), limpo)
  })

  ipcMain.handle(CANAIS_DADOS.escolherPasta, async (evento): Promise<string | null> => {
    const janela = BrowserWindow.fromWebContents(evento.sender)
    const r = await dialog.showOpenDialog(janela!, { properties: ['openDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })

  ipcMain.handle(CANAIS_DADOS.escolherArquivo, async (evento): Promise<{ caminho: string; nome: string } | null> => {
    const janela = BrowserWindow.fromWebContents(evento.sender)
    const r = await dialog.showOpenDialog(janela!, { properties: ['openFile'] })
    return r.canceled ? null : { caminho: r.filePaths[0], nome: basename(r.filePaths[0]) }
  })

  ipcMain.handle(CANAIS_DADOS.escolherArquivos, async (evento): Promise<Array<{ caminho: string; nome: string }>> => {
    const janela = BrowserWindow.fromWebContents(evento.sender)
    const r = await dialog.showOpenDialog(janela!, { properties: ['openFile', 'multiSelections'] })
    return r.canceled ? [] : r.filePaths.map((caminho) => ({ caminho, nome: basename(caminho) }))
  })

  // só abre arquivo que está num quadro (anexado pelo diálogo ou dentro de uma árvore), nunca um caminho qualquer
  ipcMain.handle(CANAIS_DADOS.abrirArquivo, (_e, caminho: string) => {
    if (typeof caminho !== 'string') return 'caminho inválido'
    const anexado = todosOsNos().some((n) => n.tipo === 'arquivo' && n.caminho === caminho)
    if (!anexado && !dentroDeUmaRaizParaAbrir(caminho)) return 'arquivo não está no quadro'
    if (!existsSync(caminho)) return 'arquivo não encontrado'
    return shell.openPath(caminho)
  })

  ipcMain.handle(CANAIS_DADOS.listarPasta, (_e, raiz: string, caminho: string): EntradaPasta[] => {
    const raizes = raizesDoQuadro().map((r) => resolve(r))
    if (typeof raiz !== 'string' || typeof caminho !== 'string' || !raizes.includes(resolve(raiz))) {
      throw new Error('pasta não está no quadro')
    }
    const raizReal = real(raiz)
    const alvoReal = real(caminho)
    if (!raizReal || !alvoReal || !estaDentro(raizReal, alvoReal)) throw new Error('caminho fora da pasta da árvore')
    // links simbólicos e atalhos de pasta não aparecem (isDirectory/isFile são falsos para eles)
    return readdirSync(caminho, { withFileTypes: true })
      .filter((d) => d.isDirectory() || d.isFile())
      .map((d) => ({ nome: d.name, caminho: join(caminho, d.name), ehPasta: d.isDirectory() }))
      .sort((a, b) => Number(b.ehPasta) - Number(a.ehPasta) || a.nome.localeCompare(b.nome, 'pt-BR'))
      .slice(0, 1000)
  })
}

/**
 * A sessão de janelas (quais estavam abertas e onde) mora num arquivo próprio: ela é do app inteiro,
 * enquanto `estado.json` é da janela que gravou por último.
 */
export function lerSessaoDeJanelas(): Sessao {
  const lido = lerJson<unknown>(join(RAIZ, 'janelas.json'), SESSAO_VAZIA)
  return sessaoValida(lido) ? lido : SESSAO_VAZIA
}

export function gravarSessaoDeJanelas(sessao: Sessao): void {
  gravarJson(join(RAIZ, 'janelas.json'), sessao)
}
