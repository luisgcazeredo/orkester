import { BrowserWindow, ipcMain } from 'electron'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Andar, ResultadoGit, SituacaoAndar } from '../shared/modelo'
import { CANAIS_ANDARES } from '../shared/api'
import { PASTA_DADOS, lerEspacoSalvo, pastaDeRedeLiberada } from './dados'
import { pastaDoEspacoTocavel } from '../shared/trocarPasta'
import { exigirDono } from './janelas'
import { arquivosDaPasta, classificarPasta, lerWorktrees, pastaEmUso, provisoriaDe } from './andaresPasta'

// Andares com git: cada um é um worktree num ramo próprio, guardado em ~/.orkester/andares/<espaço>/,
// fora das pastas de projeto. O git roda direto (execFile, sem shell), sempre com a pasta lida do disco.

interface Saida {
  codigo: number
  saida: string
  erro: string
}

function git(pasta: string, args: string[]): Promise<Saida> {
  return new Promise((resolver) => {
    // GIT_OPTIONAL_LOCKS=0: `git status` não pega o index.lock só para atualizar o índice (a leitura a cada 5 s não
    // pode fazer o `git add`/`commit` de um agente falhar); mesmo cuidado do gitSeguro.ts
    execFile('git', args, { cwd: pasta, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }, (falha, saida, erro) => {
      const codigo = falha ? (typeof falha.code === 'number' ? falha.code : 1) : 0
      resolver({ codigo, saida: saida.trim(), erro: erro.trim() })
    })
  })
}

async function ehRepositorio(pasta: string): Promise<boolean> {
  // 1.9.10: pasta de rede recusada ou ainda na pergunta não é tocada (nem existsSync): "sem git agora"
  if (!pastaDoEspacoTocavel(pasta, pastaDeRedeLiberada)) return false
  return existsSync(pasta) && (await git(pasta, ['rev-parse', '--is-inside-work-tree'])).saida === 'true'
}

async function ramoAtual(pasta: string): Promise<string> {
  return (await git(pasta, ['rev-parse', '--abbrev-ref', 'HEAD'])).saida
}

/** Linhas de `git status --porcelain`, cada uma um arquivo mudado. */
async function mudados(pasta: string, comNaoRastreados: boolean): Promise<string[]> {
  const r = await git(pasta, ['status', '--porcelain', comNaoRastreados ? '--untracked-files=normal' : '--untracked-files=no'])
  return r.saida ? r.saida.split('\n').map((l) => l.slice(3)) : []
}

/** Nome de ramo a partir do nome do andar: "Arrumar login!" → "andar/arrumar-login". */
function ramoDoNome(nome: string): string {
  const base = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return `andar/${base || 'novo'}`
}

function localizar(espacoId: string, andarId: string): { pastaEspaco: string; andar: Andar } {
  const espaco = lerEspacoSalvo(espacoId)
  const andar = espaco?.andares?.find((a) => a.id === andarId)
  if (!espaco || !andar) throw new Error('andar não encontrado (salve o quadro antes)')
  return { pastaEspaco: espaco.pasta, andar }
}

export function registrarAndares(): void {
  ipcMain.handle(CANAIS_ANDARES.situacaoGit, async (_e, espacoId: string) => {
    const espaco = lerEspacoSalvo(espacoId)
    if (!espaco || !(await ehRepositorio(espaco.pasta))) return { repositorio: false, ramo: null }
    return { repositorio: true, ramo: await ramoAtual(espaco.pasta) }
  })

  ipcMain.handle(CANAIS_ANDARES.criar, async (evento, espacoId: string, nome: string, usarGit: boolean): Promise<Andar> => {
    exigirDono(evento, espacoId)
    const espaco = lerEspacoSalvo(espacoId)
    if (!espaco) throw new Error('espaço não encontrado')
    const limpo = String(nome ?? '').trim().slice(0, 60) || 'Novo andar'
    const andar: Andar = {
      id: randomUUID(),
      nome: limpo,
      criadoEm: new Date().toISOString(),
      git: null,
      camera: { x: 0, y: 0, zoom: 1 },
      nos: [],
      cordas: [],
      desenhos: []
    }
    if (!usarGit) return andar
    if (!(await ehRepositorio(espaco.pasta))) {
      throw new Error(
        pastaDoEspacoTocavel(espaco.pasta, pastaDeRedeLiberada)
          ? 'a pasta do espaço não é um repositório git'
          : 'a pasta do espaço está na rede e você ainda não a liberou: sem git por enquanto'
      )
    }

    // ramo novo e livre: andar/nome, andar/nome-2, andar/nome-3…
    let ramo = ramoDoNome(limpo)
    for (let n = 2; (await git(espaco.pasta, ['rev-parse', '--verify', '--quiet', `refs/heads/${ramo}`])).codigo === 0; n++) {
      ramo = `${ramoDoNome(limpo)}-${n}`
    }
    const pastaAndar = join(PASTA_DADOS, 'andares', espacoId, ramo.replace('andar/', '') + '-' + andar.id.slice(0, 6))
    mkdirSync(join(PASTA_DADOS, 'andares', espacoId), { recursive: true })
    const ramoBase = await ramoAtual(espaco.pasta)
    const r = await git(espaco.pasta, ['worktree', 'add', '-b', ramo, pastaAndar])
    if (r.codigo !== 0) throw new Error(`git worktree falhou: ${r.erro || r.saida}`)
    andar.git = { ramo, pasta: pastaAndar, ramoBase }
    return andar
  })

  ipcMain.handle(CANAIS_ANDARES.situacao, async (e, espacoId: string, andarId: string): Promise<SituacaoAndar | null | undefined> => {
    // janela minimizada: ninguém vê a pílula, não gasta git (undefined = "não li"; a tela mantém o número e lê na hora ao restaurar)
    if (BrowserWindow.fromWebContents(e.sender)?.isMinimized()) return undefined
    // é só leitura (a pílula pergunta a cada 5 s): andar recém-criado e ainda não salvo responde "nada"
    const espaco = lerEspacoSalvo(espacoId)
    const andar = espaco?.andares.find((a) => a.id === andarId)
    if (!espaco || !andar?.git) return null
    const pastaEspaco = espaco.pasta
    if (!pastaDoEspacoTocavel(pastaEspaco, pastaDeRedeLiberada)) return null
    const principal = await ramoAtual(pastaEspaco)
    const destacado = (await git(pastaEspaco, ['symbolic-ref', '-q', 'HEAD'])).codigo !== 0
    const aFrente = await git(pastaEspaco, ['rev-list', '--count', `HEAD..refs/heads/${andar.git.ramo}`])
    // só um worktree que confere: na pasta que sobrou de uma junção o `git status` leria outra coisa (ou nada)
    // na 'sobra', conta o que há na pasta: é o que o "Apagar andar…" avisa que vai perder (e manda com forcar)
    const conferida = await conferirWorktree(espacoId, pastaEspaco, andar.git.ramo, andar.git.pasta)
    const alterados =
      conferida === 'confere' ? (await mudados(andar.git.pasta, true)).length : conferida === 'sobra' ? arquivosDaPasta(andar.git.pasta).length : 0
    return {
      commitsAFrente: Number(aFrente.saida) || 0,
      alterados,
      alteradosNoPrincipal: (await mudados(pastaEspaco, false)).length,
      ramoPrincipal: principal,
      ramoBase: andar.git.ramoBase,
      destacado
    }
  })

  /**
   * Junta o ramo do andar em `destino` (o ramo que o usuário confirmou) e remove o worktree.
   * Recusa, ANTES do merge, se o principal mudou de ramo depois da confirmação, se está sem ramo (HEAD solto), se o
   * worktree não bate com o que o git conhece ou se a pasta do andar está presa por um processo (terminal aberto nela).
   * Se a junção já tinha sido feita e só a pasta ficou (rodada anterior), termina o serviço.
   */
  ipcMain.handle(
    CANAIS_ANDARES.pousar,
    async (evento, espacoId: string, andarId: string, apagarRamo: boolean, destino: string): Promise<ResultadoGit> => {
      exigirDono(evento, espacoId)
      const { pastaEspaco, andar } = localizar(espacoId, andarId)
      if (!andar.git) return { ok: true, mensagem: 'andar sem git: nada para juntar' }
      const { ramo, pasta } = andar.git
      const situacao = await conferirWorktree(espacoId, pastaEspaco, ramo, pasta)
      if (situacao === 'diferente') {
        return { ok: false, mensagem: 'A pasta e o ramo deste andar não batem com o que o git conhece. Nada foi feito.' }
      }
      if (situacao === 'confere' && !existsSync(pasta)) return { ok: false, mensagem: mensagemSumiu(pasta, 'Nada foi juntado') }
      if ((await git(pastaEspaco, ['symbolic-ref', '-q', 'HEAD'])).codigo !== 0) {
        return { ok: false, mensagem: 'O projeto principal está sem ramo aberto (HEAD solto). Abra um ramo antes de juntar.' }
      }
      const principal = await ramoAtual(pastaEspaco)
      if (principal !== destino) {
        return { ok: false, mensagem: `O projeto principal mudou para "${principal}" (você confirmou "${destino}"). Nada foi feito; tente de novo.` }
      }
      if (situacao !== 'confere') {
        // o git já esqueceu o worktree (junção anterior que não tirou a pasta): só termina, e só diz "juntado", se o
        // ramo existe e já está no principal; a pasta que sobrou com arquivos não sai por aqui (o Apagar pergunta)
        const ramoExiste = (await git(pastaEspaco, ['rev-parse', '--verify', '--quiet', `refs/heads/${ramo}`])).codigo === 0
        if (!ramoExiste) {
          return {
            ok: false,
            mensagem: `O ramo "${ramo}" não existe mais no projeto e a pasta deste andar já não é um worktree do git: não há o que juntar. Nada foi feito. Para tirar o andar, use "Apagar andar…".`
          }
        }
        const jaJuntado = (await git(pastaEspaco, ['merge-base', '--is-ancestor', `refs/heads/${ramo}`, 'HEAD'])).codigo === 0
        if (!jaJuntado) {
          return {
            ok: false,
            mensagem: `A pasta deste andar já não é um worktree do git e o ramo "${ramo}" tem commits fora de "${principal}". Para juntar, rode "git merge ${ramo}" no projeto; depois apague o andar.`
          }
        }
        const sobrou = situacao === 'sobra' ? arquivosDaPasta(pasta) : []
        if (sobrou.length) {
          return {
            ok: false,
            mensagem: `O ramo "${ramo}" já está em "${principal}", mas a pasta que sobrou do andar ainda tem arquivos. Nada foi apagado. Confira e use "Apagar andar…", que pergunta antes.`,
            arquivos: sobrou
          }
        }
        return terminarSemWorktree(pastaEspaco, ramo, pasta, apagarRamo, `Andar juntado em "${principal}"`)
      }
      const emUso = await pastaEmUso(pasta)
      if (emUso) return { ok: false, mensagem: mensagemEmUso(pasta, emUso, 'Nada foi juntado') }
      const noAndar = await mudados(pasta, true)
      if (noAndar.length) {
        return { ok: false, mensagem: 'O andar tem mudanças fora de commit. Faça o commit (ou descarte) antes de juntar.', arquivos: noAndar }
      }
      const noPrincipal = await mudados(pastaEspaco, false)
      if (noPrincipal.length) {
        return { ok: false, mensagem: 'O projeto principal tem mudanças fora de commit. Faça o commit antes de juntar.', arquivos: noPrincipal }
      }
      const junta = await git(pastaEspaco, ['merge', '--no-ff', '--no-edit', '-m', `Junta o andar "${andar.nome}" (${ramo})`, `refs/heads/${ramo}`])
      if (junta.codigo !== 0) {
        const conflitos = (await git(pastaEspaco, ['diff', '--name-only', '--diff-filter=U'])).saida.split('\n').filter(Boolean)
        await git(pastaEspaco, ['merge', '--abort'])
        const aindaJuntando = (await git(pastaEspaco, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).codigo === 0
        if (aindaJuntando) {
          return {
            ok: false,
            mensagem: `A junção falhou e o projeto ficou no meio dela. Abra um terminal em "${pastaEspaco}" e rode "git merge --abort" (ou resolva os conflitos).`,
            arquivos: conflitos
          }
        }
        if (/identity unknown|user\.email|user\.name/i.test(junta.erro)) {
          return {
            ok: false,
            mensagem: 'O git não sabe quem assina o commit da junção neste projeto (falta user.name e user.email). Configure no repositório e tente de novo. Nada foi mudado.'
          }
        }
        return {
          ok: false,
          mensagem: `Não deu para juntar em "${principal}": ${conflitos.length ? 'conflito nos arquivos abaixo' : junta.erro || junta.saida}. Nada foi mudado.`,
          arquivos: conflitos
        }
      }
      const remove = await git(pastaEspaco, ['worktree', 'remove', pasta])
      if (remove.codigo !== 0) {
        // a junção já está feita; o andar fica no quadro para não perder o rastro da pasta que sobrou. Repetir o
        // "Juntar" ou "Apagar andar…" termina: a pasta que sobra é reconhecida (`classificarPasta`, 'sobra')
        return {
          ok: false,
          mensagem: `O andar foi juntado em "${principal}", mas a pasta dele não saiu (${remove.erro}). Feche o que estiver usando "${pasta}" (um terminal aberto nela, por exemplo) e use "Juntar ao principal…" de novo para terminar.`
        }
      }
      // -d (não -D): o git só apaga se o ramo já estiver todo dentro do principal
      const apagou = apagarRamo ? await git(pastaEspaco, ['branch', '-d', ramo]) : null
      return {
        ok: true,
        mensagem: `Andar juntado em "${principal}".${apagou && apagou.codigo !== 0 ? ` O ramo ficou: ${apagou.erro}` : ''}`
      }
    }
  )

  /** Apaga o andar: remove o worktree e, se pedido, o ramo. `forcar` descarta mudanças fora de commit. */
  ipcMain.handle(
    CANAIS_ANDARES.apagar,
    async (evento, espacoId: string, andarId: string, apagarRamo: boolean, forcar: boolean): Promise<ResultadoGit> => {
      exigirDono(evento, espacoId)
      const { pastaEspaco, andar } = localizar(espacoId, andarId)
      if (!andar.git) return { ok: true, mensagem: 'andar apagado' }
      const { ramo, pasta } = andar.git
      const situacao = await conferirWorktree(espacoId, pastaEspaco, ramo, pasta)
      if (situacao === 'diferente') {
        return { ok: false, mensagem: 'A pasta e o ramo deste andar não batem com o que o git conhece. Nada foi apagado.' }
      }
      if (situacao === 'confere' && !existsSync(pasta)) return { ok: false, mensagem: mensagemSumiu(pasta, 'Nada foi apagado') }
      if (situacao !== 'confere') {
        // a sobra com arquivos só sai confirmada (a mesma pergunta de "mudanças fora de commit", que manda forcar)
        const sobrou = situacao === 'sobra' ? arquivosDaPasta(pasta) : []
        if (sobrou.length && !forcar) {
          return { ok: false, mensagem: 'A pasta que sobrou do andar ainda tem arquivos, que seriam perdidos.', arquivos: sobrou }
        }
        const feito = apagarRamo ? 'Andar e ramo apagados' : `Andar apagado; o ramo "${ramo}" continua no projeto`
        return terminarSemWorktree(pastaEspaco, ramo, pasta, apagarRamo, feito, true)
      }
      const pendentes = await mudados(pasta, true)
      if (pendentes.length && !forcar) {
        return { ok: false, mensagem: 'O andar tem mudanças fora de commit, que seriam perdidas.', arquivos: pendentes }
      }
      const emUso = await pastaEmUso(pasta)
      if (emUso) return { ok: false, mensagem: mensagemEmUso(pasta, emUso, 'Nada foi apagado') }
      const r = await git(pastaEspaco, ['worktree', 'remove', ...(forcar ? ['--force'] : []), pasta])
      if (r.codigo !== 0) return { ok: false, mensagem: `A pasta do andar não saiu (${r.erro}). Feche o que estiver usando "${pasta}" e apague de novo.` }
      if (apagarRamo) {
        const b = await git(pastaEspaco, ['branch', '-D', ramo])
        if (b.codigo !== 0) return { ok: true, mensagem: `Andar apagado; o ramo ficou: ${b.erro}` }
      }
      return { ok: true, mensagem: apagarRamo ? 'Andar e ramo apagados.' : `Andar apagado; o ramo "${ramo}" continua no projeto.` }
    }
  )
}

function mensagemEmUso(pasta: string, codigo: string, nada: string): string {
  return `A pasta do andar está em uso (${codigo}): um terminal ou programa está aberto nela ("${pasta}") e, assim, ela não sai. Feche os terminais deste andar (e o que mais usar a pasta) e tente de novo. ${nada}.`
}

/** O git ainda lista o worktree, mas a pasta sumiu (uma volta de `pastaEmUso` que falhou, ou alguém a moveu). */
function mensagemSumiu(pasta: string, nada: string): string {
  const provisoria = provisoriaDe(pasta)
  const onde = existsSync(provisoria) ? ` Ela pode estar em "${provisoria}": renomeie de volta para "${pasta}".` : ''
  return `A pasta do andar ("${pasta}") sumiu, mas o git ainda a conta como worktree. Mexa à mão antes de continuar.${onde} ${nada}.`
}

/**
 * O git já esqueceu o worktree ('sem-pasta' ou 'sobra'): apaga a pasta que sobrou, limpa o registro do git e, se
 * pedido, o ramo. `forcarRamo` usa -D (apagar andar, confirmado pelo usuário); sem ele, -d (só sai se já está juntado).
 * Se a pasta ainda está presa, o andar fica e a mensagem diz o que fazer; repetir termina.
 */
async function terminarSemWorktree(
  pastaEspaco: string,
  ramo: string,
  pasta: string,
  apagarRamo: boolean,
  feito: string,
  forcarRamo = false
): Promise<ResultadoGit> {
  try {
    rmSync(pasta, { recursive: true, force: true, maxRetries: 3 })
  } catch (erro) {
    return { ok: false, mensagem: mensagemEmUso(pasta, (erro as NodeJS.ErrnoException).code ?? String(erro), 'O andar continua no quadro') }
  }
  await git(pastaEspaco, ['worktree', 'prune'])
  if (apagarRamo) {
    const b = await git(pastaEspaco, ['branch', forcarRamo ? '-D' : '-d', ramo])
    if (b.codigo !== 0) return { ok: true, mensagem: `${feito}; o ramo ficou: ${b.erro}` }
  }
  return { ok: true, mensagem: `${feito}.` }
}

/** Confere a pasta do andar com o git (`worktree list`); as regras ficam em `classificarPasta` (andaresPasta.ts). */
async function conferirWorktree(
  espacoId: string,
  pastaEspaco: string,
  ramo: string,
  pasta: string
): Promise<'confere' | 'sem-pasta' | 'sobra' | 'diferente'> {
  const worktrees = lerWorktrees((await git(pastaEspaco, ['worktree', 'list', '--porcelain'])).saida)
  const comum = await git(pastaEspaco, ['rev-parse', '--git-common-dir'])
  const gitComum = comum.codigo === 0 && comum.saida ? resolve(pastaEspaco, comum.saida) : null
  return classificarPasta({ worktrees, pasta, ramo, raizDosAndares: join(PASTA_DADOS, 'andares', espacoId), gitComum })
}
