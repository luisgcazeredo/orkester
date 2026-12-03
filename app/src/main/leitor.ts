// O que o Leitor de Markdown pede ao sistema: listar os .md de uma raiz, ler um, resolver um link relativo,
// vigiar o arquivo aberto e abrir um endereço no navegador. SÓ LEITURA do conteúdo: nada aqui grava arquivo do
// usuário; o que se grava são as concessões (preferencias.json, via `mexerNoLeitor`).
//
// Concessões (1.9.9): o Leitor só lê o que o usuário escolheu — as raízes do quadro, "Suas pastas" e os arquivos
// soltos dos Recentes. Toda concessão nasce AQUI: seletor do sistema, arrastar (o caminho sai do File no preload) e
// "Abrir com". O renderer não é de confiança (o texto do arquivo manda no `data-md`): toda leitura confere raiz e
// arquivo pelo caminho REAL antes de abrir o arquivo; e, antes de tocar o disco com um caminho que veio dele, passa
// por um filtro só de texto (`caminhoPreAprovado`/`raizPreAprovada`): nada de `realpath` num \\host qualquer.
import { BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron'
import { closeSync, openSync, readSync, realpathSync, statSync, watch, type FSWatcher } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, parse, relative, sep } from 'node:path'
import { CANAIS_LEITOR, type ArvoreMd, type ConcessaoDoLeitor, type RecenteDoLeitor, type TextoMd } from '../shared/api'
import {
  acrescentarPasta,
  caminhoConcedido,
  caminhoPreAprovado,
  arquivoDoLeitor,
  inicioDoSeletor,
  lembrarNoLeitor,
  linkConcedido,
  mdConcedido,
  pastaDoLeitorReal,
  raizPreAprovada,
  recenteExato,
  recentesEscolhidos,
  RECUSA_SO_MD,
  semAPasta,
  semOCaminho,
  semOsDePastaSumida,
  type ConcessoesDoLeitor
} from '../shared/leitor'
import { confirmarPastaAmpla, leitorGravado, mexerNoLeitor, raizesDoLeitor, recentesDoLeitor } from './dados'
import { alvoDoLink, ehMarkdown, enderecoExterno, LIMITE_MD } from './leitorCaminhos'

const MAX_ARQUIVOS = 3000
const MAX_PASTAS = 6000
const MAX_PROFUNDIDADE = 10
const PASTAS_IGNORADAS = new Set(['node_modules', '.git', 'dist', 'out', 'build'])

function real(caminho: string): string | null {
  try {
    return realpathSync.native(caminho)
  } catch {
    return null
  }
}

function resolverPasta(caminho: string): string | null {
  const r = real(caminho)
  try {
    return r && statSync(r).isDirectory() ? r : null
  } catch {
    return null
  }
}

/**
 * O que pode ser lido agora. As raízes vão pelo caminho real (e, para o filtro de texto, também como estão gravadas);
 * os Recentes já foram gravados pelo caminho real e são comparados como texto (não se resolve um por um: um arquivo de
 * rede fora do ar travaria o processo principal). Só os Recentes **escolhidos** são concessão: os lidos dentro de uma
 * raiz ("de pasta") valem pela raiz, e os de uma raiz que sumiu do quadro saem da lista aqui mesmo (achado 5).
 */
function concessoes(): ConcessoesDoLeitor {
  const textos = raizesDoLeitor()
  const raizes = textos.map(real).filter((r): r is string => r !== null)
  const gravado = leitorGravado()
  if (semOsDePastaSumida(gravado, raizes) !== gravado) mexerNoLeitor((l) => semOsDePastaSumida(l, raizes))
  // 1.9.10 (#239-6): raízes e Recentes saem de realpathSync.native (têm a caixa do disco): comparam exato
  return { raizes, recentes: recentesEscolhidos(leitorGravado()), textos, exato: true }
}

/** A raiz pedida é uma das raízes do Leitor? Devolve o caminho real dela. Pelo texto primeiro, depois pelo disco. */
function raizReal(raiz: unknown, c: ConcessoesDoLeitor): string | null {
  if (!raizPreAprovada(raiz, c)) return null
  const alvo = real(raiz)
  return alvo && c.raizes.includes(alvo) ? alvo : null
}

/**
 * O .md pedido pode ser lido? `raiz` string: ele precisa estar nela. `raiz` null (arquivo solto): precisa ser um dos
 * Recentes ou estar numa das raízes. Devolve o caminho real, ou o motivo da recusa.
 */
function mdLiberado(raiz: unknown, caminho: unknown, c: ConcessoesDoLeitor): { alvo: string; raiz: string | null } | { erro: string } {
  let base: string | null = null
  if (raiz !== null) {
    base = raizReal(raiz, c)
    if (!base) return { erro: 'essa pasta não está no Leitor' }
  }
  if (typeof caminho !== 'string' || !ehMarkdown(caminho)) return { erro: 'esse arquivo não é um .md' }
  const recusa = base ? 'esse arquivo não é um .md dentro da pasta' : 'esse arquivo não foi aberto no Leitor'
  // texto antes do disco: com raiz, debaixo dela (como foi pedida ou real); sem raiz, Recente exato ou numa raiz
  const previa = base ? { raizes: [base, raiz as string], recentes: [] } : c
  if (!caminhoPreAprovado(caminho, previa)) return { erro: recusa }
  const alvo = real(caminho)
  if (!alvo || !mdConcedido(alvo, base, c)) return { erro: recusa }
  return { alvo, raiz: base }
}

async function arvore(raiz: unknown): Promise<ArvoreMd> {
  const base = raizReal(raiz, concessoes())
  if (!base) return { arquivos: [], cortado: false, erro: 'pasta não está no Leitor' }
  const arquivos: string[] = []
  let pastas = 0
  let cortado = false
  // Largura primeiro: o que está perto da raiz aparece mesmo que a pasta seja enorme.
  let fila: Array<{ caminho: string; fundo: number }> = [{ caminho: base, fundo: 0 }]
  varredura: while (fila.length) {
    const proxima: typeof fila = []
    for (const { caminho, fundo } of fila) {
      if (++pastas > MAX_PASTAS) {
        cortado = true
        break varredura // teto de pastas: para de ler o resto
      }
      let itens
      try {
        itens = await readdir(caminho, { withFileTypes: true })
      } catch {
        continue
      }
      // Dirent não segue link simbólico: link para pasta ou arquivo não aparece (nem sai da raiz por ele).
      for (const item of itens) {
        if (item.isDirectory()) {
          if (item.name.startsWith('.') || PASTAS_IGNORADAS.has(item.name)) continue
          if (fundo >= MAX_PROFUNDIDADE) {
            cortado = true // pasta funda demais: o usuário fica sabendo que há mais
            continue
          }
          proxima.push({ caminho: join(caminho, item.name), fundo: fundo + 1 })
        } else if (item.isFile() && ehMarkdown(item.name)) {
          if (arquivos.length >= MAX_ARQUIVOS) {
            cortado = true
            break varredura // teto de arquivos: nenhuma outra pasta é lida
          }
          arquivos.push(relative(base, join(caminho, item.name)).split(sep).join('/'))
        }
      }
    }
    fila = proxima
  }
  arquivos.sort((a, b) => a.localeCompare(b, 'pt-BR'))
  return { arquivos, cortado }
}

function textoVazio(caminho: unknown, erro: string, extra: Partial<TextoMd> = {}): TextoMd {
  return { caminho: typeof caminho === 'string' ? caminho : '', conteudo: '', tamanho: 0, grande: false, erro, ...extra }
}

/** Lê um .md já liberado (caminho real). */
function lerArquivo(alvo: string): TextoMd {
  let descritor: number | null = null
  try {
    const info = statSync(alvo)
    if (!info.isFile()) return textoVazio(alvo, 'isso não é um arquivo')
    if (info.size > LIMITE_MD) return { caminho: alvo, conteudo: '', tamanho: info.size, grande: true }
    descritor = openSync(alvo, 'r')
    const buffer = Buffer.alloc(info.size)
    const lidos = readSync(descritor, buffer, 0, info.size, 0)
    return { caminho: alvo, conteudo: buffer.subarray(0, lidos).toString('utf8').replace(/^﻿/, ''), tamanho: info.size, grande: false }
  } catch (erro) {
    return textoVazio(alvo, erro instanceof Error ? erro.message : 'não consegui ler')
  } finally {
    if (descritor !== null) closeSync(descritor)
  }
}

/** O que foi lido e se veio de dentro de uma raiz (então, se virar Recente, é "de pasta" e não concessão). */
interface Lido {
  texto: TextoMd
  daPasta: boolean
}

function lerMd(raiz: unknown, caminho: unknown): Lido {
  const c = concessoes()
  const liberado = mdLiberado(raiz, caminho, c)
  if ('erro' in liberado) return { texto: textoVazio(caminho, liberado.erro), daPasta: false }
  return { texto: lerArquivo(liberado.alvo), daPasta: liberado.raiz !== null || !recenteExato(liberado.alvo, c) }
}

/**
 * Link relativo de dentro de um .md: o de onde ele sai precisa estar liberado; o alvo abre se está na mesma raiz ou
 * se também foi concedido. Fora disso volta `fora` (a pasta do alvo) e nada é lido.
 */
function lerLink(raiz: unknown, mdAtual: unknown, valor: unknown, mostrado?: string): Lido {
  const vazio = (erro: string, extra: Partial<TextoMd> = {}): Lido => ({ texto: textoVazio('', erro, extra), daPasta: false })
  const c = concessoes()
  let atual = mdLiberado(raiz, mdAtual, c)
  // O que a janela está mostrando conta como aberto: o Recente pode ter saído da lista (passou de 15, ×, Limpar) com o
  // arquivo ainda na tela. Só vale para solto (`raiz` null) e para o caminho exato que o main leu e devolveu a ela.
  if ('erro' in atual && raiz === null && mostrado && typeof mdAtual === 'string' && recenteExato(mdAtual, { raizes: [], recentes: [mostrado] })) {
    atual = { alvo: mostrado, raiz: null }
  }
  if ('erro' in atual) return vazio(atual.erro)
  // Sem teto de raiz aqui (a raiz é a do disco): quem decide é a concessão, logo abaixo.
  const alvoTexto = alvoDoLink(parse(atual.alvo).root, atual.alvo, valor)
  if (!alvoTexto) return vazio('esse link não aponta para um .md')
  // fora do concedido pelo texto: nem vai ao disco (a decisão abaixo devolve a pasta do alvo, para o usuário escolher)
  const alvo = caminhoPreAprovado(alvoTexto, c) ? (real(alvoTexto) ?? alvoTexto) : alvoTexto
  const decisao = linkConcedido(alvo, atual.raiz, c)
  if ('fora' in decisao) return vazio('esse link vai para fora do que você abriu', { fora: decisao.fora })
  if (!ehMarkdown(alvo)) return vazio('esse link não aponta para um .md')
  return { texto: lerArquivo(alvo), daPasta: !recenteExato(alvo, c) }
}

// ---- concessões: só nascem aqui ----

/**
 * Põe o arquivo (caminho real) no topo dos Recentes. `daPasta`: foi lido dentro de uma raiz (não é concessão; ver
 * `lembrarNoLeitor`). Devolve a recusa, se houver.
 */
function lembrar(alvo: string, daPasta: boolean): string | null {
  return mexerNoLeitor((l) => lembrarNoLeitor(l, alvo, daPasta))
}

/**
 * Concede **um arquivo**: escolhido no seletor, arrastado ou vindo do "Abrir com". Precisa existir, ser arquivo e
 * ser .md pelo nome pedido e pelo real. Vira um Recente (os vizinhos dele não).
 */
export function concederArquivo(caminho: string): ConcessaoDoLeitor {
  if (typeof caminho !== 'string' || !isAbsolute(caminho)) return { erro: 'Esse caminho o Leitor não abre.' }
  const alvo = real(caminho)
  if (!alvo) return { erro: 'Esse arquivo não existe.' }
  if (!ehMarkdown(caminho) || !ehMarkdown(alvo)) return { erro: RECUSA_SO_MD }
  try {
    if (!statSync(alvo).isFile()) return { erro: RECUSA_SO_MD }
  } catch {
    return { erro: 'Esse arquivo não existe.' }
  }
  if (!arquivoDoLeitor(alvo, homedir())) return { erro: 'Esse caminho o Leitor não abre.' }
  const recusa = lembrar(alvo, false)
  return recusa ? { erro: recusa } : { tipo: 'arquivo', caminho: alvo }
}

/**
 * Concede **uma pasta** ("Suas pastas"): escolhida no seletor ou arrastada. Pasta ampla (raiz do disco, `C:\Users`,
 * acima da casa) entra só com a confirmação nativa do main (achado 4); Cancelar devolve `null` (nada muda, sem erro).
 */
async function concederPasta(sender: Electron.WebContents, caminho: string): Promise<ConcessaoDoLeitor | null> {
  const r = pastaDoLeitorReal(caminho, homedir(), resolverPasta)
  if ('erro' in r) return r
  if (!(await confirmarPastaAmpla(sender, r.pasta, 'leitor'))) return null
  const recusa = mexerNoLeitor((l) => {
    const pastas = acrescentarPasta(l.pastas, r.pasta)
    return typeof pastas === 'string' ? pastas : { ...l, pastas }
  })
  return recusa ? { erro: recusa } : { tipo: 'pasta', caminho: r.pasta }
}

/**
 * Arrastar e soltar: o caminho veio do File, pelo preload. Pasta entra em "Suas pastas"; .md vira Recente. O contrato
 * não tem "cancelou": o Cancelar da pasta ampla volta como `{ erro: '' }`, que a tela não mostra (nada muda, sem aviso).
 */
async function soltarCaminho(sender: Electron.WebContents, caminho: unknown): Promise<ConcessaoDoLeitor> {
  if (typeof caminho !== 'string' || !caminho || caminho.length > 1024 || !isAbsolute(caminho)) return { erro: 'Esse item não veio do disco.' }
  let info
  try {
    info = statSync(caminho)
  } catch {
    return { erro: 'Esse item não existe mais.' }
  }
  if (info.isDirectory()) return (await concederPasta(sender, caminho)) ?? { erro: '' }
  if (info.isFile() && ehMarkdown(caminho)) return concederArquivo(caminho)
  return { erro: RECUSA_SO_MD }
}

function esquecer(alvo: unknown): void {
  if (typeof alvo !== 'object' || alvo === null) return
  const { pasta, recente, todosOsRecentes } = alvo as { pasta?: unknown; recente?: unknown; todosOsRecentes?: unknown }
  mexerNoLeitor((l) => {
    // tirar a pasta tira também os Recentes de dentro dela (achado 5: tirar revoga)
    if (typeof pasta === 'string') return semAPasta(l, pasta)
    if (typeof recente === 'string') return { ...l, recentes: semOCaminho(l.recentes ?? [], recente) }
    if (todosOsRecentes === true) return { ...l, recentes: [] }
    return l
  })
}

async function recentes(): Promise<RecenteDoLeitor[]> {
  concessoes() // tira da lista os "de pasta" de uma raiz que sumiu do quadro
  // assíncrono de propósito: um arquivo de rede fora do ar não trava o processo principal
  return Promise.all(
    recentesDoLeitor().map(async (caminho) => ({ caminho, existe: await stat(caminho).then((i) => i.isFile(), () => false) }))
  )
}

async function seletor(sender: Electron.WebContents, opcoes: OpenDialogOptions): Promise<string | null> {
  const janela = BrowserWindow.fromWebContents(sender)
  const r = janela ? await dialog.showOpenDialog(janela, opcoes) : await dialog.showOpenDialog(opcoes)
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]
}

// ---- vigia do arquivo aberto: uma por janela, olhando a pasta dele (editor que salva trocando o arquivo
// derruba a vigia do arquivo, a da pasta não) ----

interface Vigia {
  observador: FSWatcher
  relogio: NodeJS.Timeout | null
}
const vigias = new Map<number, Vigia>()
/** O arquivo solto (caminho real) que cada janela está mostrando, gravado só quando o main o leu e devolveu. */
const mostradoPorJanela = new Map<number, string>()

const mostradoLigado = new Set<number>()

/**
 * `deLeitura`: um `ler` comum. Nele, falhar ou passar a mostrar um arquivo de raiz tira o mostrado (a tela já não está
 * no arquivo solto). Um link recusado (`fora`, pergunta antes) não mexe: a tela segue onde estava.
 */
function guardarMostrado(sender: Electron.WebContents, texto: TextoMd, raiz: unknown, deLeitura = false): TextoMd {
  const janela = sender.id
  if (raiz === null && !texto.erro && texto.caminho) {
    mostradoPorJanela.set(janela, texto.caminho)
    if (!mostradoLigado.has(janela)) {
      mostradoLigado.add(janela)
      sender.once('destroyed', () => {
        mostradoPorJanela.delete(janela)
        mostradoLigado.delete(janela)
      })
    }
  } else if (deLeitura || !texto.erro) {
    // raiz de verdade lida com sucesso, ou um `ler` que falhou
    mostradoPorJanela.delete(janela)
  }
  return texto
}
const janelasLigadas = new Set<number>()

function soltarVigia(janela: number): void {
  const v = vigias.get(janela)
  if (!v) return
  v.observador.close()
  if (v.relogio) clearTimeout(v.relogio)
  vigias.delete(janela)
}

function vigiar(sender: Electron.WebContents, raiz: unknown, caminho: unknown): void {
  soltarVigia(sender.id)
  const liberado = mdLiberado(raiz, caminho, concessoes())
  if ('erro' in liberado) return
  const alvo = liberado.alvo
  if (!janelasLigadas.has(sender.id)) {
    janelasLigadas.add(sender.id)
    sender.once('destroyed', () => {
      soltarVigia(sender.id)
      janelasLigadas.delete(sender.id)
    })
  }
  const nome = basename(alvo).toLowerCase()
  try {
    const vigia: Vigia = {
      relogio: null,
      observador: watch(dirname(alvo), (_tipo, quem) => {
        if (!quem || String(quem).toLowerCase() !== nome) return
        if (vigia.relogio) return
        vigia.relogio = setTimeout(() => {
          vigia.relogio = null
          if (!sender.isDestroyed()) sender.send(CANAIS_LEITOR.aviso, alvo)
        }, 200)
      })
    }
    vigia.observador.on('error', () => soltarVigia(sender.id))
    vigias.set(sender.id, vigia)
  } catch {
    // pasta que sumiu: o Leitor segue mostrando o que já leu
  }
}

/**
 * Abertura que deu certo põe o arquivo no topo dos Recentes ("venham de onde vierem"). Só a abertura: a releitura da
 * vigia e o Voltar passam `abrindo` falso, senão o × de um Recente aberto se desfaria sozinho na próxima releitura.
 */
function lido({ texto, daPasta }: Lido, abrindo: boolean): TextoMd {
  if (abrindo && !texto.erro && texto.caminho) lembrar(texto.caminho, daPasta)
  return texto
}

/** "Mostrar na pasta": só caminho concedido. Devolve '' ou a frase de erro. */
function mostrarNaPasta(caminho: unknown): string {
  if (typeof caminho !== 'string' || !caminho || caminho.length > 1024 || !isAbsolute(caminho)) return 'Esse caminho o Leitor não mostra.'
  const c = concessoes()
  if (!caminhoPreAprovado(caminho, c)) return 'Esse item não foi aberto no Leitor.' // texto antes do disco
  const alvo = real(caminho)
  if (!alvo) return 'Esse item não existe mais.'
  if (!caminhoConcedido(alvo, c)) return 'Esse item não foi aberto no Leitor.'
  shell.showItemInFolder(alvo)
  return ''
}

export function registrarLeitor(): void {
  ipcMain.handle(CANAIS_LEITOR.arvore, (_e, raiz: unknown): Promise<ArvoreMd> => arvore(raiz))
  ipcMain.handle(CANAIS_LEITOR.ler, (e, raiz: unknown, caminho: unknown, abrindo: unknown): TextoMd => guardarMostrado(e.sender, lido(lerMd(raiz, caminho), abrindo === true), raiz, true))
  // seguir um link é sempre um clique do usuário: é abertura
  ipcMain.handle(CANAIS_LEITOR.lerLink, (e, raiz: unknown, mdAtual: unknown, valor: unknown): TextoMd =>
    guardarMostrado(e.sender, lido(lerLink(raiz, mdAtual, valor, mostradoPorJanela.get(e.sender.id)), true), raiz)
  )
  ipcMain.on(CANAIS_LEITOR.vigiar, (e, raiz: unknown, caminho: unknown) => vigiar(e.sender, raiz, caminho))
  ipcMain.on(CANAIS_LEITOR.pararDeVigiar, (e) => soltarVigia(e.sender.id))
  // O renderer não manda o que abre: o main revalida o esquema (o `data-externo` veio do texto do arquivo).
  ipcMain.handle(CANAIS_LEITOR.externo, async (_e, endereco: unknown): Promise<boolean> => {
    const url = enderecoExterno(endereco)
    if (!url) return false
    await shell.openExternal(url)
    return true
  })
  ipcMain.handle(CANAIS_LEITOR.abrirArquivo, async (e): Promise<ConcessaoDoLeitor | null> => {
    const escolhido = await seletor(e.sender, {
      title: 'Abrir arquivo no Leitor',
      properties: ['openFile'],
      filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }]
    })
    return escolhido ? concederArquivo(escolhido) : null
  })
  // `sugestao` é só onde o seletor começa (o "Adicionar a pasta X…" do link de fora): quem escolhe é o usuário.
  // C2: rede ou dispositivo (`\\host\x`) não vira ponto de partida: o seletor do Windows conectaria por SMB (e mandaria
  // o hash NTLM) antes de o usuário escolher. O `fora` legítimo de um .md local nunca é de rede; a sugestão é ignorada.
  // C-p3: o mesmo filtro das pastas do Leitor (caminho limpo), que também recusa `\??\UNC\host\x` e afins.
  ipcMain.handle(CANAIS_LEITOR.adicionarPasta, async (e, sugestao: unknown): Promise<ConcessaoDoLeitor | null> => {
    const inicio = inicioDoSeletor(sugestao, homedir())
    const escolhida = await seletor(e.sender, { title: 'Adicionar pasta ao Leitor', properties: ['openDirectory'], defaultPath: inicio })
    return escolhida ? concederPasta(e.sender, escolhida) : null
  })
  ipcMain.handle(CANAIS_LEITOR.soltar, (e, caminho: unknown): Promise<ConcessaoDoLeitor> => soltarCaminho(e.sender, caminho))
  ipcMain.handle(CANAIS_LEITOR.esquecer, (_e, alvo: unknown): void => esquecer(alvo))
  ipcMain.handle(CANAIS_LEITOR.recentes, (): Promise<RecenteDoLeitor[]> => recentes())
  ipcMain.handle(CANAIS_LEITOR.mostrarNaPasta, (_e, caminho: unknown): string => mostrarNaPasta(caminho))
}
