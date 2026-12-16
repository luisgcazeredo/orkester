import { useEffect, useState } from 'react'
import { FolderOpen, ImagePlus, Plus, Trash2, X } from 'lucide-react'
import type { Funcao } from '../../../../shared/modelo'
import { MODELOS_PADRAO, esforcosDoMotor, modeloValido, type Esforco } from '../../../../shared/modelos'
import { definirFuncoes, lerEstado, usarLoja } from '../../estado/loja'
import { comFotosGravadas } from './fotosGravadas.puro'
import { FotoOuSigla } from '../../ui/FotoOuSigla'

// Funções (papéis): o que um agente é, escrito uma vez e reaproveitado. O cartão nasce com o nome da função
// e recebe o prompt dela como primeiro pedido, em vez de nascer vazio esperando você explicar tudo de novo.
// Os agentes também usam, pelo `ork abrir --funcao "Papel"` e `ork funcoes`.

export function EditorDeFuncoes() {
  const doEstado = (): Funcao[] => (lerEstado().preferencias.funcoes ?? []).map((f) => ({ ...f }))
  const [lista, setLista] = useState<Funcao[]>(doEstado)
  // o que está gravado (a loja não avisa daqui): Salvar e Desfazer só acendem quando a lista difere dele
  const [base, setBase] = useState<Funcao[]>(lista)
  // a foto é gravada pelo principal: a que vale é sempre a da preferência mais nova (outra janela pode ter trocado)
  const gravadas = usarLoja((e) => e.preferencias.funcoes)
  useEffect(() => {
    setLista((l) => comFotosGravadas(l, gravadas))
    setBase((b) => comFotosGravadas(b, gravadas))
  }, [gravadas])
  const mudar = (id: string, parcial: Partial<Funcao>): void =>
    setLista((l) => l.map((f) => (f.id === id ? { ...f, ...parcial } : f)))
  // o motor da função é o do preset dela; sem preset, vale o geral (claude) — `ultra` só passa com preset de Codex
  const presets = lerEstado().preferencias.presets
  const niveis = (f: Funcao) => {
    const agente = presets.find((p) => p.id === f.preset)?.agente
    if (agente === 'claude' || agente === 'codex') return esforcosDoMotor(agente, f.modelo, MODELOS_PADRAO)
    // sem preset o motor só se decide na hora de abrir: só vale o que os dois aceitam (sem `ultra`)
    const doCodex = esforcosDoMotor('codex', f.modelo, MODELOS_PADRAO)
    return esforcosDoMotor('claude', f.modelo, MODELOS_PADRAO).filter((n) => doCodex.includes(n))
  }
  const esforcoOk = (f: Funcao): boolean => f.esforco === undefined || niveis(f).includes(f.esforco)
  // nome repetido quebraria o `--funcao "Nome"`, que é como o agente fala dela
  const nomes = lista.map((f) => f.nome.trim().toLowerCase())
  const problema = (f: Funcao): string | null => {
    if (!f.nome.trim()) return 'sem nome'
    if (nomes.filter((n) => n === f.nome.trim().toLowerCase()).length > 1) return 'nome repetido'
    if (!f.prompt.trim()) return 'prompt vazio'
    if (semMotor(f)) return null // modelo e esforço não valem no terminal puro: o Salvar os limpa
    if (f.modelo !== undefined && !modeloValido(f.modelo)) return 'modelo inválido'
    if (!esforcoOk(f)) return 'esforço não vale para este modelo/motor'
    return null
  }
  // motivo da última foto recusada, por função (≤ 5 MB, lado ≤ 4096, PNG/JPG/WebP)
  const [recusas, setRecusas] = useState<Record<string, string>>({})
  const mudou = JSON.stringify(lista) !== JSON.stringify(base)
  // função de um preset "Só o terminal": modelo e esforço não valem
  const semMotor = (f: Funcao): boolean => presets.find((p) => p.id === f.preset)?.agente === 'shell'
  const culpada = lista.find((f) => problema(f) !== null)
  const valida = !culpada
  const aviso = culpada ? `${culpada.nome.trim() ? `“${culpada.nome.trim()}”` : `Função ${lista.indexOf(culpada) + 1}`}: ${problema(culpada)}` : null

  function salvar(): void {
    if (!valida) return
    // a foto sai da preferência de agora, não da cópia local
    const gravar = comFotosGravadas(lista, lerEstado().preferencias.funcoes).map((f) => ({ ...f, nome: f.nome.trim().slice(0, 80), prompt: f.prompt.trim(), ...(semMotor(f) ? { modelo: undefined, esforco: undefined } : {}) }))
    // função apagada da lista: a foto dela sai do disco (o principal também varre as órfãs ao abrir)
    for (const antiga of base) if (!gravar.some((f) => f.id === antiga.id)) void window.ork.funcoes.tirarFoto(antiga.id)
    definirFuncoes(gravar)
    setLista(gravar)
    setBase(gravar)
  }

  /** A foto de uma função mudou no disco (e na config, se ela já estava salva): lista e base andam juntas, para não acender o Salvar. */
  function fotoMudou(id: string, foto: string | undefined): void {
    const troca = (l: Funcao[]): Funcao[] => l.map((f) => (f.id === id ? { ...f, foto } : f))
    setLista(troca)
    if (base.some((f) => f.id === id)) {
      const nova = troca(base)
      setBase(nova)
      definirFuncoes(nova)
    }
  }

  async function escolherFoto(id: string): Promise<void> {
    const r = await window.ork.funcoes.escolherFoto(id)
    if (r.ok) {
      setRecusas((x) => ({ ...x, [id]: '' }))
      fotoMudou(id, r.foto)
    } else if ('motivo' in r) setRecusas((x) => ({ ...x, [id]: r.motivo }))
  }

  async function tirarFoto(id: string): Promise<void> {
    setRecusas((x) => ({ ...x, [id]: '' }))
    if (await window.ork.funcoes.tirarFoto(id)) fotoMudou(id, undefined)
  }

  async function escolherPasta(id: string): Promise<void> {
    const pasta = await window.ork.dados.escolherPasta()
    if (pasta) mudar(id, { pasta })
  }

  return (
    <div className="editor-pagina" data-editor="funcoes">
      <p className="dialogo-texto suave">
        {lista.length === 0
          ? 'Nenhuma função ainda. Uma função é um papel (ex.: Revisor, Redator) com um prompt que o agente recebe ao abrir. Crie com + Nova função; no Quadro: Terminal › Funções › nome. Um agente sem função funciona do mesmo jeito.'
          : 'O prompt vai como primeiro pedido assim que o agente fica pronto. A pasta é opcional: sem ela, vale a do espaço.'}
      </p>
      <p className="suave funcoes-comando">
        Agentes abrem com <code>ork abrir claude --funcao &quot;Nome&quot;</code>.
      </p>
      <div className="funcoes">
        {lista.map((f) => (
          <div key={f.id} className={`funcao-linha${problema(f) ? ' funcao-invalida' : ''}`} data-funcao={f.id} title={problema(f) ?? undefined}>
            <div className="funcao-topo">
              <div className="funcao-identidade">
                <FotoOuSigla foto={f.foto} nome={f.nome || 'Função'} tamanho={44} />
                <div className="funcao-foto-botoes">
                  <button title="Escolher uma imagem (PNG, JPG ou WebP, até 5 MB) para esta função" onClick={() => void escolherFoto(f.id)}>
                    <ImagePlus size={12} /> {f.foto ? 'Trocar foto' : 'Foto'}
                  </button>
                  {f.foto && (
                    <button title="Voltar à sigla" onClick={() => void tirarFoto(f.id)}>
                      <X size={12} /> Tirar
                    </button>
                  )}
                </div>
                <input
                  className="funcao-nome"
                  value={f.nome}
                  placeholder="Nome do papel (ex.: Revisor)"
                  onChange={(e) => mudar(f.id, { nome: e.target.value })}
                />
              </div>
              {recusas[f.id] && (
                <p className="funcao-foto-recusa" role="status">
                  Foto recusada: {recusas[f.id]}
                </p>
              )}
              <input
                className="preset-modelo"
                value={f.modelo ?? ''}
                placeholder={semMotor(f) ? '—' : 'padrão do motor'}
                title="Modelo (ex.: opus, sonnet, gpt-5.6-terra). Vazio: o do comando ou o padrão do motor."
                spellCheck={false}
                disabled={semMotor(f)}
                onChange={(e) => mudar(f.id, { modelo: e.target.value.trim() || undefined })}
              />
              <select
                className="preset-esforco"
                value={f.esforco ?? ''}
                title="Esforço de raciocínio"
                disabled={semMotor(f)}
                onChange={(e) => mudar(f.id, { esforco: (e.target.value || undefined) as Esforco | undefined })}
              >
                <option value="">{semMotor(f) ? '—' : 'padrão do motor'}</option>
                {niveis(f).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <button className="funcao-pasta" title={f.pasta ? `Pasta própria: ${f.pasta}` : 'Pasta própria desta função (vazio: a do espaço)'} onClick={() => void escolherPasta(f.id)}>
                <FolderOpen size={14} />
                <span>{f.pasta ? f.pasta.split(/[/\\]/).filter(Boolean).slice(-1)[0] : 'pasta do espaço'}</span>
              </button>
              <button className="preset-apagar" title="Apagar função" onClick={() => setLista((l) => l.filter((x) => x.id !== f.id))}>
                <Trash2 size={14} />
              </button>
            </div>
            <textarea
              className="funcao-prompt"
              value={f.prompt}
              rows={9}
              placeholder="O que ele é, o que se espera dele, o que não fazer…"
              onChange={(e) => mudar(f.id, { prompt: e.target.value })}
            />
          </div>
        ))}
      </div>
      <div className="dialogo-acoes">
        <button
          className="preset-novo"
          onClick={() => setLista((l) => [...l, { id: crypto.randomUUID(), nome: '', prompt: '' }])}
        >
          <Plus size={14} /> Nova função
        </button>
        <span className="espaco-flex" />
        {aviso && (
          <span className="funcao-aviso" role="status">
            {aviso}
          </span>
        )}
        <button disabled={!mudou} onClick={() => setLista(base)}>Desfazer alterações</button>
        <button className="primario" disabled={!valida || !mudou} onClick={salvar}>
          Salvar
        </button>
      </div>
    </div>
  )
}
