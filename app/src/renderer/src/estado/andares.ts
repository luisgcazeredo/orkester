import { type Andar, type ResultadoGit } from '../../../shared/modelo'
import { definir, estado, historicos, mudarEspaco, NADA, planoDe, salvarAgora, zerarUltimaChave } from './nucleo'

// ---------- andares ----------

export function abrirVistaAndares(aberta: boolean): void {
  definir({ vistaAndares: aberta })
}

/** Mostra outro andar (null = térreo). A troca de andar não entra no desfazer. */
export function irParaAndar(andarId: string | null): void {
  const e = estado.espaco
  if (!e) return
  const existe = andarId === null || e.andares.some((a) => a.id === andarId)
  if (!existe || e.andarAtivo === andarId) return
  mudarEspaco((esp) => ({ ...esp, andarAtivo: andarId }), false)
  definir({ selecao: NADA, editando: null, ferramenta: 'selecionar' })
}

/**
 * Cria o andar (com git: ramo + worktree, feito pelo processo principal) e, por padrão, vai para ele.
 * `{ ir: false }` (1.9.11, Auto): o andar entra no espaço e fica salvo, mas o à mostra continua o mesmo, e a seleção e
 * a edição do usuário não são tocadas. Devolve o andar criado.
 */
export async function criarAndar(nome: string, usarGit: boolean, opcoes: { ir?: boolean } = {}): Promise<Andar> {
  const e = estado.espaco
  if (!e) throw new Error('nenhum espaço aberto')
  if (!(await salvarAgora())) throw new Error('Não consegui salvar o quadro; o andar não foi criado.')
  const andar = await window.ork.andares.criar(e.id, nome, usarGit)
  // a câmera do andar novo começa onde o térreo está, para a transição ficar no mesmo lugar
  const novo: Andar = { ...andar, camera: planoDe(estado.espaco!).camera }
  const ir = opcoes.ir !== false
  mudarEspaco((esp) => ({ ...esp, andares: [...esp.andares, novo], ...(ir ? { andarAtivo: novo.id } : {}) }), false)
  if (ir) definir({ selecao: NADA, editando: null })
  await salvarAgora()
  return novo
}

export function renomearAndar(andarId: string, nome: string): void {
  const limpo = nome.trim()
  if (!limpo) return
  mudarEspaco((e) => ({ ...e, andares: e.andares.map((a) => (a.id === andarId ? { ...a, nome: limpo } : a)) }), false)
}

export function definirStatusAndar(andarId: string, status: Andar['status']): void {
  mudarEspaco((e) => ({ ...e, andares: e.andares.map((a) => (a.id === andarId ? { ...a, status } : a)) }), false)
}

/** Tira o andar do espaço (depois de juntado ou apagado no git). Os post-its dele saem junto. */
function retirarAndar(andarId: string): void {
  const e = estado.espaco
  const andar = e?.andares.find((a) => a.id === andarId)
  if (!e || !andar) return
  const notas = { ...estado.notas }
  for (const n of andar.nos) if (n.tipo === 'postit') delete notas[n.arquivo]
  definir({ notas })
  mudarEspaco(
    (esp) => ({
      ...esp,
      andares: esp.andares.filter((a) => a.id !== andarId),
      andarAtivo: esp.andarAtivo === andarId ? null : esp.andarAtivo
    }),
    false
  )
  historicos.delete(andarId)
  zerarUltimaChave()
}

const NAO_SALVOU: ResultadoGit = { ok: false, mensagem: 'Não consegui salvar o quadro; nada foi feito no git.' }

export async function pousarAndar(andarId: string, apagarRamo: boolean, destino: string): Promise<ResultadoGit> {
  const e = estado.espaco
  if (!e) return { ok: false, mensagem: 'nenhum espaço aberto' }
  if (!(await salvarAgora())) return NAO_SALVOU
  const r = await window.ork.andares.pousar(e.id, andarId, apagarRamo, destino)
  if (r.ok) {
    retirarAndar(andarId)
    await salvarAgora()
  }
  return r
}

export async function apagarAndar(andarId: string, apagarRamo: boolean, forcar: boolean, soSeJuntado = false): Promise<ResultadoGit> {
  const e = estado.espaco
  if (!e) return { ok: false, mensagem: 'nenhum espaço aberto' }
  if (!(await salvarAgora())) return NAO_SALVOU
  const r = await window.ork.andares.apagar(e.id, andarId, apagarRamo, forcar, soSeJuntado)
  if (r.ok) {
    retirarAndar(andarId)
    await salvarAgora()
  }
  return r
}
