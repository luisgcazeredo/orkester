// O `ork`, rodado pelos agentes dentro de um terminal do app (pelo Electron em modo Node, ver comandos.ts).
// Lê os argumentos, manda uma linha JSON pelo pipe do app e escreve a resposta. Saída: 0 ok, 1 recusado, 2 sem app.
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { nomeDoRecado, SUFIXO_PARCIAL } from '../shared/correio'
import { argumentosCrus, opcaoExigeValor, validarChamada } from '../main/verbos'

function falhar(mensagem: string, codigo: number): void {
  process.stderr.write(`ork: ${mensagem}\n`)
  process.exitCode = codigo
}

function lerArgumentos(comando: string, argumentos: string[]): { posicionais: string[]; opcoes: Record<string, string | true> } {
  const posicionais: string[] = []
  const opcoes: Record<string, string | true> = {}
  // (1.9.8) `ork git diff --stat`: o `--stat` é do git; tudo vai como posicional
  if (argumentosCrus(comando)) return { posicionais: [...argumentos], opcoes }
  for (let i = 0; i < argumentos.length; i++) {
    const a = argumentos[i]
    if (!a.startsWith('--') || a === '--') {
      posicionais.push(a)
      continue
    }
    const igual = a.indexOf('=')
    const chave = igual > 0 ? a.slice(2, igual) : a.slice(2)
    if (igual > 0) opcoes[chave] = a.slice(igual + 1)
    else if (opcaoExigeValor(comando, chave) && i + 1 < argumentos.length && !argumentos[i + 1].startsWith('--')) opcoes[chave] = argumentos[++i]
    else opcoes[chave] = true
  }
  return { posicionais, opcoes }
}

/** Arquivo ou entrada padrão em UTF-8, sem o BOM (o `Set-Content -Encoding utf8` do Windows PowerShell grava um). */
const lerSemBom = (origem: string | number): string => readFileSync(origem, 'utf8').replace(/^﻿/, '')

function lerTexto(comando: string, posicionais: string[], opcoes: Record<string, string | true>): string {
  if (typeof opcoes.arquivo === 'string') return lerSemBom(opcoes.arquivo)
  if (comando === 'abrir') return typeof opcoes.pedido === 'string' ? opcoes.pedido : ''
  // `ork entregar "texto"` (e os apelidos): o texto é todo o resto da linha, ou a entrada padrão com `-`
  if (['entregar', 'responder', 'devolver'].includes(comando)) {
    if (posicionais[0] === '-') return lerSemBom(0)
    return posicionais.join(' ')
  }
  if (comando !== 'pedir') return ''
  // `ork pedir Nome -`: o pedido vem pela entrada padrão
  if (posicionais[1] === '-') return lerSemBom(0)
  return posicionais.slice(1).join(' ')
}

function principal(): void {
  const [comando = 'ajuda', ...resto] = process.argv.slice(2)
  const pipe = process.env.ORK_PIPE
  const cracha = process.env.ORK_CRACHA
  if (!pipe || !cracha) return falhar('só funciona dentro de um terminal do Orkester', 2)
  const { posicionais, opcoes } = lerArgumentos(comando, resto)
  let texto: string
  try {
    texto = lerTexto(comando, posicionais, opcoes)
  } catch (erro) {
    return falhar(`não consegui ler o pedido: ${erro instanceof Error ? erro.message : erro}`, 1)
  }
  try {
    // Este cliente sempre manda crachá (fora de um terminal do app morre na l.50). Quem o usa "como usuário" é a
    // bancada, que troca o crachá pela chave no cano: o `--espaco` nascia AQUI ("opção desconhecida") antes de chegar
    // ao servidor. Por isso sai só desta validação local; o servidor valida de novo: com crachá de agente ele recusa
    // o `--espaco` ("opção desconhecida"), com chave ele o tira antes de validar e o usa (verbosDoUsuario.ts).
    const { espaco: _espaco, ...paraValidar } = opcoes
    validarChamada(comando, posicionais, paraValidar)
  } catch (erro) {
    return falhar(erro instanceof Error ? erro.message : String(erro), 1)
  }

  const linha = `${JSON.stringify({ cracha, comando, posicionais, opcoes, texto })}\n`

  // ORK_SEM_PIPE existe para o autoteste poder exercitar o correio de propósito: um canal que só um agente
  // usa, e que ninguém testa, é um canal que apodrece em silêncio.
  if (process.env.ORK_SEM_PIPE) return void porCorreio(linha)

  const conexao = connect(pipe)
  let resposta = ''
  let desistiu = false
  conexao.setEncoding('utf8')
  conexao.on('connect', () => {
    clearTimeout(prazo)
    conexao.write(linha)
  })
  conexao.on('data', (parte: string) => (resposta += parte))

  /**
   * Falhou o cano: se há correio, o mesmo pedido vai por arquivo — **qualquer** que seja o erro.
   *
   * Antes isto só acontecia em EPERM e EACCES, porque foi o que eu medi num sandbox. Na primeira vez que
   * um Codex de verdade tentou, o erro veio outro e o `ork` disse "não consegui falar com o app" com o app
   * aberto na frente dele. A lição: de dentro de um sandbox não se distingue "cano proibido" de "cano
   * inexistente" — o errno é o que o sandbox quiser que seja, e cada versão pode mudar de ideia. Então o
   * errno não decide nada: se existe um segundo caminho, tenta-se o segundo caminho. O erro só é relatado
   * quando não há para onde ir.
   */
  const tentarCorreio = (motivo: string): void => {
    if (desistiu) return
    desistiu = true
    clearTimeout(prazo)
    conexao.destroy()
    if (process.env.ORK_CORREIO) return void porCorreio(linha)
    falhar(`não consegui falar com o app pelo cano e não há correio para usar (${motivo})`, 2)
  }

  // um connect que nem responde (o sandbox pode engolir em silêncio) não pode pendurar o agente para sempre
  const prazo = setTimeout(() => tentarCorreio('o cano não respondeu'), 1500)
  conexao.on('error', (erro: NodeJS.ErrnoException) => tentarCorreio(erro.code ?? erro.message))
  conexao.on('end', () => {
    if (!desistiu) entregar(resposta)
  })
}

/**
 * O segundo canal: deixa o pedido como arquivo numa pasta que o app vigia e espera a resposta aparecer do
 * lado. O porquê está em `shared/correio.ts` — o sandbox do Codex recusa pipe e deixa passar arquivo.
 *
 * A espera é em olhadas de 100 ms, sem prazo próprio: quem manda no tempo é o comando (um `ork esperar`
 * pode levar uma hora, e isso é normal). O que interrompe é a pasta do correio sumir, que é o app fechando.
 */
function porCorreio(linha: string): void {
  const pasta = process.env.ORK_CORREIO
  if (!pasta) return falhar('o sandbox deste agente recusou o pipe do app e não há correio para usar', 2)
  const id = randomBytes(12).toString('hex')
  const pedido = join(pasta, nomeDoRecado('pedido', id))
  const resposta = join(pasta, nomeDoRecado('resposta', id))
  try {
    // grava e renomeia: o app nunca lê um pedido pela metade
    writeFileSync(`${pedido}${SUFIXO_PARCIAL}`, linha, 'utf8')
    renameSync(`${pedido}${SUFIXO_PARCIAL}`, pedido)
  } catch (erro) {
    return falhar(`não consegui deixar o pedido no correio do app: ${erro instanceof Error ? erro.message : erro}`, 2)
  }
  const olhar = (): void => {
    try {
      const conteudo = readFileSync(resposta, 'utf8')
      rmSync(resposta, { force: true })
      return entregar(conteudo)
    } catch {
      // ainda não chegou
    }
    if (!existsSync(pasta)) return falhar('o app fechou antes de responder', 2)
    setTimeout(olhar, 100)
  }
  setTimeout(olhar, 40)
}

/** Imprime a resposta do app, venha ela do pipe ou do correio. */
function entregar(resposta: string): void {
  try {
    const r = JSON.parse(resposta) as { ok: boolean; saida?: string; erro?: string }
    if (r.ok) process.stdout.write(`${r.saida ?? ''}\n`)
    else falhar(r.erro ?? 'recusado', 1)
  } catch {
    falhar('resposta estranha do app', 2)
  }
}

principal()
