import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Loader, X } from 'lucide-react'
import { DiffLinhas } from './CartaoDeDiff'
import { TextoMd } from './Mensagem'
import {
  arquivoDaAcao,
  descreverAcao,
  linhasDoDiff,
  nomeDoArquivo,
  rotuloDeMaisMenos,
  rotuloDoGrupo,
  rotuloDoTrabalho,
  tipoDe,
  type Acao,
  type ArquivoMudado,
  type Grupo,
  type PedacoDaRodada
} from './linhaDoTempo'

/** Relógio de 1 s para o tempo correndo da linha de atividade. */
export function usarAgora(corre: boolean): number {
  const [agora, setAgora] = useState(Date.now())
  useEffect(() => {
    if (!corre) return
    const t = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [corre])
  return agora
}

function Ico({ a }: { a: Acao }) {
  if (a.estado === 'rodando') return <Loader size={11} className="chat-giro" />
  if (a.estado === 'erro' || a.estado === 'rejeitada') return <X size={11} className="chat-ico-erro" />
  return <Check size={11} className="chat-ico-ok" />
}

/** Uma ação. A saída do comando e o diff da edição abrem com um clique, com altura limitada. */
export function LinhaDeAcao({ acao, pagina }: { acao: Acao; pagina: boolean }) {
  const [aberta, setAberta] = useState(false)
  const d = descreverAcao(acao)
  const edicao = tipoDe(acao.nome) === 'editou'
  const linhas = useMemo(() => (aberta && edicao ? linhasDoDiff(acao.nome, acao.entrada) : []), [aberta, edicao, acao])
  const temMais = (edicao && Object.keys(acao.entrada).length > 0) || (tipoDe(acao.nome) === 'rodou' && !!acao.saida)
  const saida = (acao.saida ?? '').split('\n').slice(0, 400).join('\n')
  const aceita = acao.estado === 'aceita' ? 'aceito por você' : ''
  return (
    <li className={`chat-acao ${acao.estado}`} data-teste="chat-acao" data-ferramenta={acao.nome} data-estado={acao.estado}>
      <button className="chat-acao-linha" disabled={!temMais} onClick={() => setAberta((a) => !a)} aria-expanded={temMais ? aberta : undefined}>
        <Ico a={acao} />
        <span className="chat-acao-frase">{d.frase}</span>
        {acao.estado === 'rejeitada' && acao.nota && <span className="chat-acao-nota">“{acao.nota}”</span>}
        <span className="chat-acao-fino">{[d.fino, aceita].filter(Boolean).join(' · ')}</span>
        {temMais && (aberta ? <ChevronDown size={11} /> : <ChevronRight size={11} />)}
      </button>
      {aberta && edicao && <DiffLinhas linhas={linhas} caminho={arquivoDaAcao(acao)} altura={pagina ? 40 : 20} />}
      {aberta && !edicao && acao.saida && (
        <pre className="chat-saida rolavel" data-sem-arrasto>
          {saida}
        </pre>
      )}
    </li>
  )
}

/** Ações iguais e seguidas viram uma linha: "Leu 3 arquivos — login.ts · conta.ts · senha.ts". */
function juntarIguais(acoes: Acao[]): Array<Acao | { juntas: Acao[] }> {
  const saida: Array<Acao | { juntas: Acao[] }> = []
  for (const a of acoes) {
    const ultimo = saida[saida.length - 1]
    const anterior = ultimo ? ('juntas' in ultimo ? ultimo.juntas[0] : ultimo) : undefined
    if (anterior && a.nome === 'Read' && anterior.nome === 'Read') {
      if ('juntas' in ultimo!) ultimo.juntas.push(a)
      else saida[saida.length - 1] = { juntas: [ultimo as Acao, a] }
    } else saida.push(a)
  }
  return saida
}

/** O grupo de ações entre duas falas: SEMPRE recolhido ao chegar; aberto, uma linha por ação. */
export function GrupoDeAcoes({ grupo, pagina, aberto }: { grupo: Grupo; pagina: boolean; aberto?: boolean }) {
  const [abriu, setAbriu] = useState(!!aberto)
  const acoes = grupo.itens.flatMap((i) => (i.tipo === 'acao' ? [i.acao] : []))
  const pensou = grupo.itens.filter((i) => i.tipo === 'pensamento')
  const rodando = acoes.some((a) => a.estado === 'rodando')
  const itens = useMemo(() => juntarIguais(acoes), [acoes])
  return (
    <div className="chat-grupo" data-teste="chat-grupo" data-aberto={abriu}>
      <button className="chat-grupo-cabeca" onClick={() => setAbriu((a) => !a)} aria-expanded={abriu}>
        {abriu ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span>{rotuloDoGrupo(grupo.itens)}</span>
        {rodando && <Loader size={10} className="chat-giro" />}
      </button>
      {abriu && (
        <ul className="chat-grupo-lista">
          {pensou.some((p) => p.texto.trim()) && pensou.map((p, i) => p.tipo === 'pensamento' && p.texto.trim() && <li key={`p${i}`} className="chat-pensamento">{p.texto}</li>)}
          {itens.map((it) =>
            'juntas' in it ? (
              <li key={it.juntas[0].id} className="chat-acao feita" data-teste="chat-acao" data-ferramenta="Read">
                <div className="chat-acao-linha estatica">
                  <Check size={11} className="chat-ico-ok" />
                  <span className="chat-acao-frase">Leu {it.juntas.length} arquivos — {it.juntas.map((a) => nomeDoArquivo(arquivoDaAcao(a))).join(' · ')}</span>
                </div>
              </li>
            ) : (
              <LinhaDeAcao key={it.id} acao={it} pagina={pagina} />
            )
          )}
        </ul>
      )}
    </div>
  )
}

/** "Trabalhou 2 min 10 s · leu 6 · rodou 3 · editou 2": a rodada que terminou, recolhida em uma linha. */
export function CabecalhoDoTrabalho({ trabalho, duracaoMs, pagina }: { trabalho: PedacoDaRodada[]; duracaoMs?: number; pagina: boolean }) {
  const [aberto, setAberto] = useState(false)
  return (
    <div className="chat-trabalho" data-teste="chat-trabalho" data-aberto={aberto}>
      <button className="chat-grupo-cabeca" onClick={() => setAberto((a) => !a)} aria-expanded={aberto}>
        {aberto ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span>{rotuloDoTrabalho(trabalho, duracaoMs)}</span>
      </button>
      {aberto && (
        <div className="chat-trabalho-corpo">
          {trabalho.map((p, i) =>
            'itens' in p ? <GrupoDeAcoes key={i} grupo={p} pagina={pagina} aberto /> : p.tipo === 'texto' ? <TextoMd key={i} texto={p.texto} classe="intermediario" /> : null
          )}
        </div>
      )}
    </div>
  )
}

/** A pasta do arquivo, curta ("app/src/"): o nome fica em destaque e a pasta em cinza. */
const pastaCurtaDe = (caminho: string): string => {
  const partes = caminho.split(/[\\/]/).filter(Boolean)
  return partes.length > 1 ? `${partes.slice(-3, -1).join('/')}/` : ''
}

/** M3: caixa leve "N arquivos mudados +X −Y"; em cada linha o nome em mono normal, a pasta em cinza e os números à direita. O diff abre no lugar. */
export function ArquivosMudados({ arquivos, pagina }: { arquivos: ArquivoMudado[]; pagina: boolean }) {
  const [lista, setLista] = useState(arquivos.length <= 3)
  const [aberto, setAberto] = useState<string | null>(null)
  if (!arquivos.length) return null
  const total = arquivos.reduce((s, a) => ({ mais: s.mais + a.mais, menos: s.menos + a.menos }), { mais: 0, menos: 0 })
  return (
    <div className="chat-mudados" data-teste="chat-mudados">
      <button className="chat-mudados-topo" onClick={() => setLista((l) => !l)} aria-expanded={lista}>
        <span>{arquivos.length === 1 ? '1 arquivo mudado' : `${arquivos.length} arquivos mudados`}</span>
        <MaisMenos mais={total.mais} menos={total.menos} />
      </button>
      {lista &&
        arquivos.map((a) => {
          const linhas = aberto === a.caminho ? a.acoes.flatMap((x) => linhasDoDiff(x.nome, x.entrada)) : []
          return (
            <div key={a.caminho}>
              <button className="chat-mudado" data-teste="chat-mudado" title={a.caminho} onClick={() => setAberto(aberto === a.caminho ? null : a.caminho)}>
                <span className="chat-mudado-nome">{nomeDoArquivo(a.caminho)}</span>
                <span className="chat-mudado-pasta">{pastaCurtaDe(a.caminho)}</span>
                <MaisMenos mais={a.mais} menos={a.menos} />
                {aberto === a.caminho ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
              </button>
              {aberto === a.caminho && <DiffLinhas linhas={linhas} caminho={a.caminho} altura={pagina ? 40 : 20} />}
            </div>
          )
        })}
    </div>
  )
}

function MaisMenos({ mais, menos }: { mais: number; menos: number }) {
  return (
    <span className="chat-mm" aria-label={rotuloDeMaisMenos({ mais, menos })}>
      <span className="mais">+{mais}</span>
      {menos > 0 && <span className="menos"> −{menos}</span>}
    </span>
  )
}
