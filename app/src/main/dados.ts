import { BrowserWindow, dialog, ipcMain, shell, webContents, type WebContents } from 'electron'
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
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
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
import {
  coerente,
  leitorSoTira,
  leitorValido,
  pastaAmpla,
  pastaDeRede,
  redeForaDasRaizes,
  semPrefixoDeDispositivo,
  pastaFixavelReal,
  perguntaDaPastaAmpla,
  perguntaDaPastaDeRede,
  raizesDoLeitor as raizesDoLeitorPuras,
  type LeitorGravado,
  type PastaAmpla,
  type UsoDaPastaAmpla
} from '../shared/leitor'
import { juntarPreferencias, type PreferenciasParciais } from '../shared/preferencias'
import { TEMA_PADRAO, destaqueValido, temaValido } from '../shared/temas'
import { SESSAO_VAZIA, sessaoValida, type Sessao } from '../shared/janelas'
import { migrarEspaco } from '../shared/quadro/visor'
import { MAX_NOME_DA_PARTITURA, MAX_PARTITURAS, MAX_PECAS, MAX_TEXTO_DA_PECA } from '../shared/quadro/partituras'
import { MAX_ROTINAS, rotinaValida } from '../shared/rotinas'
import { chaveDaRede, contarAntesDeTrocar, perguntarRedesDoEspaco, quemGravaATroca, recusaDaTroca, soltarCarregadoPor, trocarPastaNoEspaco } from '../shared/trocarPasta'
import { avisar, avisarTodas, donoDe, esquecerEspaco, exigirDono } from './janelas'
import { comoMostrar } from './mostrarPasta.puro'
import { sistema } from './so'
import { planosComTerminais } from '../shared/planos'
import { aplicarRecusas, ordemDosSalvamentos, type RecusaDeCartao } from '../shared/cartoesRecusados'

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

/** Todos os planos do espaço: o térreo, cada andar e o `fora` (conversas só no Chat, 1.9.14). */
function planos(espaco: Espaco): Plano[] {
  return planosComTerminais(espaco)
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

function novoEspaco(nome: string, pasta: string, escolherPasta = false): Espaco {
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
    coordenador: null,
    // 1.9.9: só o espaço da 1ª abertura nasce com a marca (a janela pergunta onde fica o projeto)
    ...(escolherPasta ? { escolherPasta: true as const } : {})
  }
}

function criarEspaco(nome: string, pasta: string, escolherPasta = false): Espaco {
  const espaco = novoEspaco(nome.trim() || 'Sem nome', pasta, escolherPasta)
  mkdirSync(join(pastaDoEspaco(espaco.id), 'notas'), { recursive: true })
  gravarJson(join(pastaDoEspaco(espaco.id), 'espaco.json'), espaco)
  gravarManifesto([...lerManifesto(), espaco.id])
  return espaco
}

/**
 * Primeira vez: um espaço vazio, "Meu espaço". Sem post-it (1.9.8b): o quadro vazio ensina o primeiro passo, e um
 * post-it o deixaria de ser vazio. Espaços que já têm o post-it "Bem-vindo" ficam como estão.
 * 1.9.9: ele nasce na pasta do usuário com a marca `escolherPasta`, e a janela pergunta onde fica o projeto. O
 * autoteste não ganha a marca (a pergunta taparia os cenários); a prévia já chega com espaços, então nem passa aqui.
 */
function garantirInicio(): void {
  if (AUTOTESTE) rmSync(RAIZ, { recursive: true, force: true })
  migrarPastaAntiga()
  mkdirSync(PASTA_ESPACOS, { recursive: true })
  if (lerManifesto().length > 0) return
  criarEspaco('Meu espaço', homedir(), !AUTOTESTE)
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

/**
 * Cria pelo comando do agente e avisa as janelas para não deixarem a lista velha. Pasta ampla (C1): a mesma
 * confirmação nativa do quadro; Cancelar lança, e nada é criado. Pasta de rede (C-d1): pergunta antes do `existsSync`.
 */
export async function criarEspacoDoAgente(nome: string, pasta: string): Promise<ResumoEspaco> {
  const detalhe = 'Quem pediu foi um agente (ork janela --novo). Se cancelar, o espaço não é criado.'
  if (typeof pasta === 'string' && !(await confirmarPastaDeRede(null, pasta, detalhe))) {
    throw new Error('a pasta está na rede e o usuário não confirmou no app: nada foi criado')
  }
  const valido = typeof pasta === 'string' && existsSync(pasta) && statSync(pasta).isDirectory()
  if (valido && !(await confirmarPastaAmpla(null, pasta, 'espaco', detalhe))) {
    throw new Error('a pasta é ampla (o disco inteiro ou acima da pasta do usuário) e o usuário não confirmou no app: nada foi criado')
  }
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

// ---- pasta ampla (1.9.9, achado 4: decisão do Luís de 01/12) ----
// Raiz do disco, `C:\Users` ou acima da casa: PERMITIDA com confirmação feita aqui, num diálogo nativo (Cancelar é o
// padrão). A janela não responde por ele. A confirmação vale por pasta E uso (C3: `leitor` só lê .md; `espaco` é o
// quadro, que lê e ABRE arquivo), até o app fechar, para o seletor, a criação, a troca e a gravação não perguntarem
// quatro vezes a mesma coisa. Duas chamadas iguais ao mesmo tempo dividem um diálogo só.

const amplasConfirmadas = new Set<string>()
const perguntando = new Map<string, Promise<boolean>>()

/**
 * Só no autoteste: o diálogo não abre; vale `resposta` (padrão: Cancelar); o que foi perguntado fica em `perguntas` (e
 * o uso, em `usos`); as pastas de rede perguntadas (C-d1), em `redes`.
 */
export const pastaAmplaNoAutoteste = { resposta: false, perguntas: [] as string[], usos: [] as UsoDaPastaAmpla[], redes: [] as string[] }

/** O diálogo nativo de [Usar esta pasta] [Cancelar] (Cancelar é o padrão), preso à janela que pediu, se houver. */
async function confirmarNoMain(remetente: WebContents | null, titulo: string, mensagem: string, detalhe?: string): Promise<boolean> {
  const opcoes = {
    type: 'warning' as const,
    title: titulo,
    message: mensagem,
    ...(detalhe ? { detail: detalhe } : {}),
    buttons: ['Usar esta pasta', 'Cancelar'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  }
  const janela = remetente && !remetente.isDestroyed() ? BrowserWindow.fromWebContents(remetente) : null
  return (janela ? await dialog.showMessageBox(janela, opcoes) : await dialog.showMessageBox(opcoes)).response === 0
}

/** Pergunta uma vez por `chave`: duas chamadas iguais ao mesmo tempo dividem o diálogo; o sim vale até o app fechar. */
async function perguntarUmaVez(chave: string, perguntar: () => Promise<boolean>): Promise<boolean> {
  if (amplasConfirmadas.has(chave)) return true
  const emCurso = perguntando.get(chave)
  if (emCurso) return emCurso
  const pergunta = perguntar()
  perguntando.set(chave, pergunta)
  try {
    const ok = await pergunta
    if (ok) amplasConfirmadas.add(chave)
    return ok
  } finally {
    perguntando.delete(chave)
  }
}

/**
 * C-d1 da 1.9.9 (regra do Luís: nada é enxergado sem permissão; generalista = não proibir): pasta de REDE (`\\host\x`,
 * `\\?\UNC\…`, `\??\UNC\…`) num cartão de pasta, num terminal ou no `ork janela --novo --pasta` pede a confirmação
 * nativa, ANTES de qualquer acesso (`realpath`, `existsSync`): só tocar o caminho já conecta por SMB e manda o hash
 * NTLM. true se não é de rede, se já foi confirmada nesta sessão (uso do quadro) ou se o usuário confirmou agora.
 */
export async function confirmarPastaDeRede(remetente: WebContents | null, caminho: string, detalhe?: string): Promise<boolean> {
  const mostrar = pastaDeRede(caminho)
  if (!mostrar) return true
  return perguntarUmaVez(chaveDeRede(mostrar), async () => {
    if (AUTOTESTE) {
      pastaAmplaNoAutoteste.redes.push(mostrar)
      return pastaAmplaNoAutoteste.resposta
    }
    return confirmarNoMain(remetente, 'Pasta de rede', perguntaDaPastaDeRede(mostrar), detalhe)
  })
}

const chaveDeRede = (mostrar: string): string => `espaco|rede|${mostrar.replace(/\\+$/, '').toLowerCase()}`

/**
 * 1.9.10 (D1): a pasta de rede já tem a permissão desta sessão? Local: sempre. De rede, só depois do "Usar esta pasta"
 * (seletor, salvamento ou a pergunta de quando o espaço carrega). É o que mantém uma pasta de rede gravada antes da
 * 1.9.9 fora das raízes (nada de listar, ler ou abrir, e portanto nada de tocar o caminho) até a resposta.
 */
function redeLiberada(caminho: string): boolean {
  const mostrar = pastaDeRede(caminho)
  return !mostrar || amplasConfirmadas.has(chaveDeRede(mostrar))
}

/** Pastas de rede de um espaço carregado cuja pergunta ainda está aberta (chave → resolve quando responde). */
const redesAguardando = new Map<string, Promise<void>>()
/** Pastas de rede recusadas na pergunta da carga (`espaço|pasta`): abrir o espaço de novo não pergunta de novo. */
const redesRecusadasNaCarga = new Set<string>()
/** Que janela (webContents.id) já carregou cada espaço: o aviso de trocar a pasta só vale para quem já o tem (ECB #5). */
const carregadoPor = new Map<string, number>()

/** Janela que recarrega, navega, cai ou fecha deixa de ter o espaço carregado (mesmos sinais do 'pronta' em comandos.ts). */
const comOuvinteDeCarga = new WeakSet<WebContents>()
function esquecerCarregadosAoRecarregar(conteudo: WebContents): void {
  if (comOuvinteDeCarga.has(conteudo)) return
  comOuvinteDeCarga.add(conteudo)
  const id = conteudo.id // lido agora: depois de destruído o WebContents não responde
  const soltar = (): void => soltarCarregadoPor(carregadoPor, id)
  conteudo.on('did-navigate', soltar)
  conteudo.on('did-fail-load', (_e, _codigo, _texto, _url, principal) => {
    if (principal) soltar()
  })
  conteudo.on('render-process-gone', soltar)
  conteudo.once('destroyed', soltar)
}

/** Quem vai ler uma pasta de rede espera a pergunta dela terminar (a janela abre na hora; só a árvore espera). */
export function pastaDeRedeLiberada(caminho: string): boolean {
  return redeLiberada(caminho)
}

/** A pasta é de rede, ainda sem permissão, e a pergunta dela está aberta (vale esperar)? */
export function pastaDeRedeEsperando(caminho: unknown): boolean {
  const mostrar = pastaDeRede(caminho)
  return !!mostrar && !redeLiberada(mostrar) && redesAguardando.has(chaveDaRede(mostrar))
}

export async function aguardarPerguntaDeRede(caminho: unknown): Promise<void> {
  const mostrar = pastaDeRede(caminho)
  const espera = mostrar ? redesAguardando.get(chaveDaRede(mostrar)) : undefined
  if (espera) await espera
}

/**
 * 1.9.10 (D1): as pastas de rede que o espaço já tinha gravado (de antes da 1.9.9) passam pela mesma pergunta das novas
 * quando a janela o carrega, ANTES de qualquer acesso. Assíncrona: o espaço abre na hora e a pergunta aparece depois. A
 * recusa tem o efeito do salvamento: o cartão de pasta some, o terminal abre na pasta do espaço, e a janela mostra a linha.
 */
function perguntarRedesAoCarregar(remetente: WebContents, espaco: Espaco): void {
  const chaves = new Set<string>()
  for (const planoDoEspaco of planos(espaco)) {
    for (const no of planoDoEspaco.nos) {
      const c = no.tipo === 'pasta' ? no.caminho : no.tipo === 'terminal' ? no.pasta : undefined
      const m = pastaDeRede(c)
      if (m && !redeLiberada(m)) chaves.add(chaveDaRede(m))
    }
  }
  const dela = pastaDeRede(espaco.pasta)
  if (dela && !redeLiberada(dela)) chaves.add(chaveDaRede(dela))
  if (!chaves.size) return
  const libera = new Map<string, () => void>()
  for (const chave of chaves) {
    if (redesAguardando.has(chave)) continue
    redesAguardando.set(chave, new Promise<void>((resolver) => libera.set(chave, resolver)))
  }
  void perguntarRedesDoEspaco(espaco, {
    confirmar: (caminho, detalhe) => confirmarPastaDeRede(remetente, caminho, detalhe),
    recusadas: redesRecusadasNaCarga,
    aoResponder: (chave) => {
      libera.get(chave)?.()
      if (libera.has(chave)) redesAguardando.delete(chave)
    }
  })
    .then(({ recusas, pastaRecusada }) => {
      // a pasta do espaço recusada vale como recusada também no salvamento (senão o 1º salvar pergunta de novo)
      if (pastaRecusada) pastasDeEspacoRecusadas.add(`${espaco.id}|${chaveDeRede(pastaRecusada)}`)
      if (recusas.length) avisar(remetente, { tipo: 'cartoes-recusados', espacoId: espaco.id, recusas })
    })
    .catch((erro) => console.warn('[dados] pergunta de pasta de rede ao carregar:', erro))
    .finally(() => {
      for (const [chave, resolver] of libera) {
        resolver()
        redesAguardando.delete(chave)
      }
    })
}

/** Pastas de espaço na rede recusadas nesta sessão (`espaço|pasta`): o salvamento automático não pergunta em laço. */
const pastasDeEspacoRecusadas = new Set<string>()

/**
 * C-d1 (item a): a pasta do ESPAÇO na rede, vinda da janela pelo salvamento. Já confirmada (seletor, renomear ou outro
 * cartão): passa. Recusada antes neste espaço: recusa sem perguntar de novo. Senão, pergunta. Local: passa.
 */
async function pastaDeRedeDoEspaco(remetente: WebContents, espacoId: string, pasta: string): Promise<boolean> {
  const mostrar = pastaDeRede(pasta)
  if (!mostrar || amplasConfirmadas.has(chaveDeRede(mostrar))) return true
  const recusa = `${espacoId}|${chaveDeRede(mostrar)}`
  if (pastasDeEspacoRecusadas.has(recusa)) return false
  if (await confirmarPastaDeRede(remetente, pasta, 'Se cancelar, a pasta do espaço não muda.')) return true
  pastasDeEspacoRecusadas.add(recusa)
  return false
}

function amplaPendente(pasta: string, uso: UsoDaPastaAmpla): { real: string; tipo: PastaAmpla; chave: string } | null {
  // `\\?\C:\` dá EISDIR no realpath (e escapava como "não existe"): resolve sem o prefixo de dispositivo. Rede nunca
  // chega aqui sem a pergunta de rede antes (quem chama confere `pastaDeRede` primeiro)
  const real = typeof pasta === 'string' ? resolverPasta(semPrefixoDeDispositivo(pasta)) : null
  if (!real) return null
  const tipo = pastaAmpla(real, resolverPasta(homedir()) ?? homedir())
  const chave = `${uso}|${real.toLowerCase()}`
  return tipo && !amplasConfirmadas.has(chave) ? { real, tipo, chave } : null
}

/**
 * Pode usar a pasta para esse uso? true se não é ampla (ou não existe: quem chama recusa por outro motivo), se já foi
 * confirmada para esse uso nesta sessão, ou se o usuário confirmou agora no diálogo nativo. false = Cancelar: quem chama
 * não muda nada. `detalhe` (opcional) vai embaixo da pergunta (o que acontece se cancelar, por exemplo).
 */
export async function confirmarPastaAmpla(
  remetente: WebContents | null,
  pasta: string,
  uso: UsoDaPastaAmpla,
  detalhe?: string
): Promise<boolean> {
  const pendente = amplaPendente(pasta, uso)
  if (!pendente) return true
  return perguntarUmaVez(pendente.chave, async () => {
    if (AUTOTESTE) {
      pastaAmplaNoAutoteste.perguntas.push(pendente.real)
      pastaAmplaNoAutoteste.usos.push(uso)
      return pastaAmplaNoAutoteste.resposta
    }
    return confirmarNoMain(remetente, 'Pasta ampla', perguntaDaPastaAmpla(pendente.real, pendente.tipo, uso), detalhe)
  })
}

/** Cartões cuja pasta ampla (ou de rede) o usuário recusou nesta sessão (`espaço|cartão|pasta`): o salvamento automático não pergunta em laço. */
const cartoesRecusados = new Set<string>()

/** C-p1: a ordem dos salvamentos de cada espaço (só o mais novo grava, ver `salvarEspaco`). */
const comecarSalvamento = ordemDosSalvamentos()

/**
 * C1 (regra do Luís: "não acho legal ele enxergar o C sem permissão"): o `caminho` de um nó `pasta` e a `pasta` de um
 * terminal também viram raiz de ler e de abrir (`raizesParaAbrir`). Os novos ou mudados que são amplos, e que este
 * espaço ainda não tinha em disco, pedem a mesma confirmação do quadro. Cancelou: esse item não é gravado (fica o do
 * disco; se é novo, o cartão de pasta não entra e o terminal fica sem pasta própria) e a recusa vale para aquele cartão
 * até o app fechar. O porquê vai no `detalhe` do próprio diálogo; as recusas voltam para `salvarEspaco` avisar a janela
 * dona (`cartoes-recusados`), que tira o cartão com a mesma `aplicarRecusas` e mostra a linha.
 */
async function confirmarPastasDosCartoes(
  remetente: WebContents,
  espaco: Espaco,
  noDisco: Espaco | null
): Promise<{ espaco: Espaco; recusas: RecusaDeCartao[] }> {
  const antes = new Map<string, No>()
  if (noDisco) for (const plano of planos(noDisco)) for (const no of plano.nos) antes.set(no.id, no)
  // as raízes que este espaço já tinha em disco (pelo caminho real), só calculadas se aparecer uma pasta ampla nova
  let jaTinha: Set<string> | null = null
  const raizesQueJaTinha = (): Set<string> => {
    if (jaTinha) return jaTinha
    jaTinha = new Set<string>()
    const marcar = (c: string | undefined): void => {
      if (c && !pastaDeRede(c)) jaTinha!.add((resolverPasta(semPrefixoDeDispositivo(c)) ?? c).toLowerCase())
    }
    marcar(noDisco?.pasta)
    for (const no of antes.values()) marcar(no.tipo === 'pasta' ? no.caminho : no.tipo === 'terminal' ? no.pasta : undefined)
    return jaTinha
  }
  /** A pasta que o usuário recusou para este cartão (a real, se ampla; `\\host\x`, se de rede), ou null se pode gravar. */
  const recusada = async (no: No, caminho: string, anterior: string | undefined): Promise<{ pasta: string; rede?: true } | null> => {
    if (caminho === anterior) return null
    const detalhe =
      no.tipo === 'pasta'
        ? 'Se cancelar, esse cartão de pasta não é gravado no quadro (some quando o espaço for aberto de novo).'
        : 'Se cancelar, o terminal não grava essa pasta (da próxima vez, abre na pasta do espaço).'
    // C-d1: rede pergunta ANTES de tocar o caminho (nada de realpath aqui: conectaria e mandaria o hash NTLM)
    const rede = pastaDeRede(caminho)
    if (rede) {
      const recusa = `${espaco.id}|${no.id}|rede|${rede.toLowerCase()}`
      if (cartoesRecusados.has(recusa)) return { pasta: rede, rede: true }
      if (await confirmarPastaDeRede(remetente, caminho, detalhe)) return null
      cartoesRecusados.add(recusa)
      return { pasta: rede, rede: true }
    }
    // prefixo de dispositivo local (`\\?\C:\…`): o amplaPendente tira o prefixo e classifica como o caminho de sempre
    const pendente = amplaPendente(caminho, 'espaco')
    if (!pendente || raizesQueJaTinha().has(pendente.real.toLowerCase())) return null
    const recusa = `${espaco.id}|${no.id}|${pendente.real.toLowerCase()}`
    if (cartoesRecusados.has(recusa)) return { pasta: pendente.real }
    if (await confirmarPastaAmpla(remetente, caminho, 'espaco', detalhe)) return null
    cartoesRecusados.add(recusa)
    return { pasta: pendente.real }
  }
  const recusas: RecusaDeCartao[] = []
  for (const plano of planos(espaco)) {
    for (const no of plano.nos) {
      const velho = antes.get(no.id)
      if (no.tipo === 'pasta') {
        const anterior = velho?.tipo === 'pasta' ? velho : undefined
        const r = await recusada(no, no.caminho, anterior?.caminho)
        if (r) {
          const volta = anterior ? { caminho: anterior.caminho, expandidas: anterior.expandidas } : null
          recusas.push({ noId: no.id, tipo: 'pasta', ...r, enviado: no.caminho, volta })
        }
      } else if (no.tipo === 'terminal' && no.pasta) {
        const anterior = velho?.tipo === 'terminal' ? velho.pasta : undefined
        const r = await recusada(no, no.pasta, anterior)
        if (r) recusas.push({ noId: no.id, tipo: 'terminal', ...r, enviado: no.pasta, volta: anterior ?? null })
      }
    }
  }
  return { espaco: aplicarRecusas(espaco, recusas), recusas }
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
  const arvores = todosOsNos().flatMap((n) => (n.tipo === 'pasta' && redeLiberada(n.caminho) ? [n.caminho] : []))
  if (redeForaDasRaizes(caminho, arvores)) return false
  const alvo = real(caminho)
  if (!alvo) return false
  return arvores.some((caminhoDaArvore) => {
    const raiz = real(caminhoDaArvore)
    return raiz !== null && estaDentro(raiz, alvo)
  })
}

/**
 * Pastas de onde a janela pode listar e ler (árvore, explorador, visor de código): as dos espaços e dos andares, as
 * dos cartões (terminal e árvore) e as que o usuário abriu no explorador. Nada de caminho qualquer.
 *
 * As pastas do Leitor **não** entram (1.9.9): valem só para o Leitor ({@link raizesDoLeitor}). Antes entravam, e
 * cada pasta adicionada no Leitor abria também o visor de código (`codigo:ler`, qualquer arquivo) e o `listarPasta`.
 */
export function raizesDoQuadro(): string[] {
  return raizesParaAbrir()
}

/**
 * As preferências do Leitor gravadas, se válidas; senão, vazias (arquivo editado à mão não abre nada). Com `daPasta`
 * (os Recentes lidos dentro de uma raiz, que não são concessão: ver shared/leitor.ts).
 */
export function leitorGravado(): LeitorGravado {
  const leitor = lerPreferencias().leitor
  return leitorValido(leitor, homedir()) && leitor ? leitor : { pastas: [] }
}

/**
 * Raízes do **Leitor**: as do quadro + "Suas pastas" (as do Leitor), relidas e revalidadas pelo caminho real a cada
 * chamada, para um arquivo editado à mão, uma junção ou um atalho não abrirem o disco. Usadas só em `main/leitor.ts`.
 */
export function raizesDoLeitor(): string[] {
  return raizesDoLeitorPuras(raizesDoQuadro(), leitorGravado().pastas, homedir(), resolverPasta)
}

/** Os Recentes do Leitor gravados (texto; quem lê confere o caminho real). */
export function recentesDoLeitor(): string[] {
  return [...(leitorGravado().recentes ?? [])]
}

/**
 * Única porta de **escrita** das concessões do Leitor (seletor, arrastar, "Abrir com", ler um arquivo, esquecer).
 * `mudar` recebe o que está gravado e devolve o novo, ou a mensagem de recusa. Grava só se mudou e avisa todas as
 * janelas (a loja delas relê `preferencias.leitor`). Devolve a recusa, ou `null` se deu certo.
 */
export function mexerNoLeitor(mudar: (atual: LeitorGravado) => LeitorGravado | string): string | null {
  const atuais = lerPreferencias()
  const antes = leitorGravado()
  const copia: LeitorGravado = { pastas: [...antes.pastas], recentes: [...(antes.recentes ?? [])] }
  if (antes.daPasta) copia.daPasta = [...antes.daPasta]
  const mudado = mudar(copia)
  if (typeof mudado === 'string') return mudado
  const novo = coerente(mudado)
  const igual = (l: LeitorGravado): string => JSON.stringify([l.pastas, l.recentes ?? [], l.daPasta ?? []])
  if (igual(novo) === igual(antes)) return null
  const juntas = { ...atuais, leitor: novo }
  if (!preferenciasValidas(juntas)) return 'não consegui gravar: as preferências do Leitor ficaram inválidas'
  gravarJson(join(RAIZ, 'preferencias.json'), juntas)
  avisarTodas({ tipo: 'preferencias' })
  return null
}

/** Raízes de onde a janela pode **abrir** um arquivo (`shell.openPath`): as do quadro. As do Leitor nunca. */
export function raizesParaAbrir(): string[] {
  const raizes = new Set<string>()
  for (const espaco of todosOsEspacos()) {
    // D1: pasta de rede só vira raiz depois do "Usar esta pasta" desta sessão (antes disso, nem tocar)
    if (redeLiberada(espaco.pasta)) raizes.add(espaco.pasta)
    for (const andar of espaco.andares) if (andar.git && redeLiberada(andar.git.pasta)) raizes.add(andar.git.pasta)
    for (const plano of planos(espaco)) {
      for (const no of plano.nos) {
        if (no.tipo === 'pasta' && redeLiberada(no.caminho)) raizes.add(no.caminho)
        if (no.tipo === 'terminal' && no.pasta && redeLiberada(no.pasta)) raizes.add(no.pasta)
      }
    }
  }
  for (const raiz of lerEstadoDaJanela().explorador?.raizes ?? []) raizes.add(raiz)
  return [...raizes]
}

/** O caminho está dentro de alguma raiz do quadro (sem as pastas do Leitor)? Pelo caminho real. */
export function dentroDeUmaRaiz(caminho: string): boolean {
  return dentroDe(caminho, raizesDoQuadro())
}

/** O caminho está dentro de uma raiz de onde se pode abrir arquivo? */
function dentroDeUmaRaizParaAbrir(caminho: string): boolean {
  return dentroDe(caminho, raizesParaAbrir())
}

function dentroDe(caminho: string, raizes: string[]): boolean {
  if (redeForaDasRaizes(caminho, raizes)) return false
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

/** 1.9.14: o plano escondido `fora` (conversas só no Chat) é um plano válido que só guarda terminais. Ausente é válido. */
function foraValido(f: Plano | undefined): boolean {
  return f === undefined || (!!f && typeof f === 'object' && planoValido(f) && f.nos.every((n) => n.tipo === 'terminal'))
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
    foraValido(espaco.fora) &&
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

  ipcMain.handle(CANAIS_DADOS.carregarEspaco, (evento, id: string): EspacoCarregado | null => {
    const lido = lerEspaco(id)
    if (!lido) return null
    const espaco = migrarCodigosDoEspaco(id, lido)
    limparImagens(espaco)
    carregadoPor.set(id, evento.sender.id)
    esquecerCarregadosAoRecarregar(evento.sender)
    // D1: pasta de rede gravada antes da 1.9.9 pergunta agora (sem travar a abertura)
    perguntarRedesAoCarregar(evento.sender, espaco)
    const pastaNotas = join(pastaDoEspaco(id), 'notas')
    const notas: Record<string, string> = {}
    for (const no of planos(espaco).flatMap((p) => p.nos)) {
      if (no.tipo !== 'postit' || !NOTA_VALIDA.test(no.arquivo)) continue
      const caminho = join(pastaNotas, no.arquivo)
      notas[no.arquivo] = existsSync(caminho) ? readFileSync(caminho, 'utf8') : ''
    }
    return { espaco, notas }
  })

  ipcMain.handle(CANAIS_DADOS.salvarEspaco, async (evento, carregado: EspacoCarregado): Promise<ResumoEspaco> => {
    const validado = validarParaSalvar(carregado)
    const { notas } = validado
    exigirDono(evento, validado.espaco.id)
    const gravadoAntes = lerEspaco(validado.espaco.id)
    // C-p1: este salvamento pode esperar um diálogo abaixo; se um mais novo do mesmo espaço chegar nesse meio tempo, o
    // mais novo é que vale, e este não grava por cima dele. A vez é pega ANTES de qualquer espera.
    const aindaOMaisNovo = comecarSalvamento(validado.espaco.id)
    const pastaMudou = validado.espaco.pasta !== gravadoAntes?.pasta
    // pasta do espaço na rede (C-d1, item a): pergunta ANTES do realpath (o seletor e o renomearEspaco já perguntaram,
    // e aí não pergunta de novo). Cancelou: nada é gravado; a recusa é lembrada para o salvamento automático não
    // perguntar em laço.
    if (pastaMudou && !(await pastaDeRedeDoEspaco(evento.sender, validado.espaco.id, validado.espaco.pasta))) {
      throw new Error('essa pasta está na rede e o uso não foi confirmado: nada foi gravado; escolha de novo pelo seletor')
    }
    // pasta ampla (achado 4): a janela troca a pasta do espaço aberto nela e grava por aqui; a confirmação já foi feita
    // no seletor (escolherPasta) ou no renomearEspaco. Pasta ampla nova sem confirmação não entra.
    if (pastaMudou && amplaPendente(validado.espaco.pasta, 'espaco')) {
      throw new Error('essa pasta é ampla (o disco inteiro ou acima da sua pasta de usuário) e não foi confirmada: escolha de novo pelo seletor')
    }
    // C1: cartão de pasta e pasta de terminal amplos (ou de rede, C-d1), novos neste espaço, perguntam (cancelou: o item
    // não é gravado)
    const { espaco, recusas } = await confirmarPastasDosCartoes(evento.sender, validado.espaco, gravadoAntes)
    if (!aindaOMaisNovo()) return resumo(lerEspaco(espaco.id) ?? espaco)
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
    // C1: a janela dona não pode seguir mostrando o que não foi gravado
    if (recusas.length) avisar(evento.sender, { tipo: 'cartoes-recusados', espacoId: espaco.id, recusas })
    return r
  })

  // espaço aberto em outra janela: ela é que renomeia (e grava); fechado: renomeia direto no disco.
  // 1.9.9: `Trocar a pasta…` vem por aqui (nome vazio + pasta), para o salvamento automático da janela dona não desfazer.
  ipcMain.handle(CANAIS_DADOS.renomearEspaco, async (evento, id: string, nome: string, pasta?: unknown) => {
    const limpo = String(nome ?? '').trim().slice(0, 120)
    // C-d1 (item a): pasta de rede pergunta ANTES do realpath abaixo; Cancelar = nada muda, sem erro (como a ampla)
    if (typeof pasta === 'string' && !(await confirmarPastaDeRede(evento.sender, pasta, 'Se cancelar, a pasta do espaço não muda.'))) return
    if (pasta !== undefined && pasta !== null && (typeof pasta !== 'string' || resolverPasta(pasta) === null)) {
      throw new Error('a pasta escolhida não existe ou não é uma pasta')
    }
    const novaPasta = typeof pasta === 'string' ? pasta : undefined
    if ((!limpo && !novaPasta) || !lerManifesto().includes(id)) return
    // pasta ampla (achado 4): o main pergunta; Cancelar = nada muda, sem erro
    if (novaPasta && !(await confirmarPastaAmpla(evento.sender, novaPasta, 'espaco'))) return
    const janela = donoDe(id)
    const conteudo = janela !== undefined ? webContents.fromId(janela) : undefined
    // ECB #5 (1.9.10): dono que ainda não carregou o espaço perderia o aviso; o principal grava também e ele lê o valor novo
    const quem = quemGravaATroca(!!conteudo, !!conteudo && carregadoPor.get(id) === conteudo.id)
    if (conteudo && quem.avisaODono) {
      avisar(conteudo, { tipo: 'renomear', espacoId: id, ...(limpo ? { nome: limpo } : {}), ...(novaPasta ? { pasta: novaPasta } : {}) })
      if (!quem.principalGrava) return
    }
    let espaco = lerEspaco(id)
    if (!espaco) return
    if (novaPasta) {
      const recusa = recusaDaTroca(contarAntesDeTrocar(espaco))
      if (recusa) throw new Error(recusa)
      espaco = trocarPastaNoEspaco(espaco, novaPasta)
    }
    if (limpo) espaco.nome = limpo
    gravarJson(join(pastaDoEspaco(id), 'espaco.json'), espaco)
    avisarTodas({ tipo: 'resumo', resumo: resumo(espaco) })
  })

  // 1.9.9: o que `Trocar a pasta…` conta antes de perguntar (espaço fechado ou aberto em outra janela; pelo disco)
  ipcMain.handle(CANAIS_DADOS.antesDeTrocarPasta, (_e, id: unknown) => {
    const espaco = typeof id === 'string' && ID_VALIDO.test(id) && lerManifesto().includes(id) ? lerEspaco(id) : null
    if (!espaco) throw new Error('espaço não encontrado')
    return contarAntesDeTrocar(espaco)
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
    const como = comoMostrar(caminho, {
      pastasDeEspacoEAndar: todosOsEspacos().flatMap((e) => [e.pasta, ...e.andares.flatMap((a) => (a.git ? [a.git.pasta] : []))]),
      ehDiretorio: statSync(caminho).isDirectory(),
      noMac: sistema.nome === 'mac'
    })
    // com o separador no fim o sistema trata como pasta, nunca como o programa de mesmo nome ao lado
    if (como === 'abrir') return shell.openPath(join(caminho, sep))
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

  ipcMain.handle(CANAIS_DADOS.criarEspaco, async (evento, nome: string, pasta: string): Promise<ResumoEspaco> => {
    // C-d1 (item a): pasta de rede pergunta ANTES do existsSync; Cancelar lança, como a ampla, e nada é criado
    if (typeof pasta === 'string' && !(await confirmarPastaDeRede(evento.sender, pasta, 'Se cancelar, o espaço não é criado.'))) {
      throw new Error('a pasta está na rede e não foi confirmada: nada foi criado')
    }
    const valida = typeof pasta === 'string' && existsSync(pasta) && statSync(pasta).isDirectory()
    // pasta ampla (achado 4): pelo seletor já foi confirmada e não pergunta de novo; quem chama direto é perguntado.
    // O contrato devolve o espaço criado: o Cancelar daqui lança (o da tela é o do seletor, que só devolve null).
    if (valida && !(await confirmarPastaAmpla(evento.sender, pasta, 'espaco'))) throw new Error('a pasta não foi usada: nada foi criado')
    const novo = resumo(criarEspaco(String(nome ?? ''), valida ? pasta : homedir()))
    avisarTodas({ tipo: 'lista' }, evento.sender)
    return novo
  })

  ipcMain.handle(CANAIS_DADOS.carregarPreferencias, (): Preferencias => lerPreferencias())

  // A janela manda só o que mexeu, e a junção é aqui, com o disco na mão: duas janelas abertas não
  // se apagam mais uma à outra (ver shared/preferencias.ts).
  ipcMain.handle(CANAIS_DADOS.salvarPreferencias, (evento, parcial: PreferenciasParciais) => {
    let pedido: PreferenciasParciais = parcial ?? {}
    // Leitor: por aqui a janela só TIRA pasta ou Recente. Acrescentar é do main (seletor, arrastar, "Abrir com"):
    // a janela não é de confiança e não pode conceder a si mesma uma pasta qualquer.
    if (pedido.leitor !== undefined) {
      const soTira = leitorSoTira(leitorGravado(), pedido.leitor)
      if (!soTira) throw new Error('o Leitor só ganha pasta ou arquivo pelo seletor, arrastando ou pelo "Abrir com": nada foi gravado')
      pedido = { ...pedido, leitor: soTira }
    }
    const juntas = juntarPreferencias(lerPreferencias(), pedido)
    if (!preferenciasValidas(juntas)) throw new Error('preferências inválidas: nada foi gravado')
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

  // Pasta ampla (achado 4): o seletor pergunta logo depois da escolha; Cancelar devolve null, igual a fechar o seletor
  // (nada muda, sem erro). É por aqui que passam criar espaço, Trocar a pasta e a 1ª abertura.
  ipcMain.handle(CANAIS_DADOS.escolherPasta, async (evento): Promise<string | null> => {
    const janela = BrowserWindow.fromWebContents(evento.sender)
    const r = await dialog.showOpenDialog(janela!, { properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    // C-d1: pasta de rede escolhida aqui pergunta já (e o salvamento depois não pergunta de novo)
    if (!(await confirmarPastaDeRede(evento.sender, r.filePaths[0], 'Se cancelar, a pasta não é usada.'))) return null
    return (await confirmarPastaAmpla(evento.sender, r.filePaths[0], 'espaco')) ? r.filePaths[0] : null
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

  ipcMain.handle(CANAIS_DADOS.listarPasta, async (_e, raiz: string, caminho: string): Promise<EntradaPasta[]> => {
    // D1: pasta de rede de espaço recém-carregado espera a resposta da pergunta (sim: lista; não: sai como fora do quadro)
    await aguardarPerguntaDeRede(raiz)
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
