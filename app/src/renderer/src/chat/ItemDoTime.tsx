import { memo, useEffect, useMemo, useId, useState, type ReactNode } from 'react'
import { CircleX, ChevronRight, Hash, Mail, Package, Plus, X } from 'lucide-react'
import type { ItemDoTime } from '../../../shared/linhaDoTime'
import type { Espaco, Funcao } from '../../../shared/modelo'
import { planosComTerminais } from '../../../shared/planos'
import { usarLoja } from '../estado/loja'
import { fotoDaFuncao, urlDaFoto } from '../ui/fotoDaFuncao'
import { TextoMd } from './Mensagem'
import { siglaDoAgente } from './siglaDoAgente'
import { fotoDoAgente, mapaDeFotos, type MapaDeFotos } from './dadosDoTime'
import { agruparRecados, horaCurta, LINHAS_DO_RECADO_DOBRADO, recadoEmUmaLinha, type FiltroDaConversa, type GrupoDeRecados, type LinhaDeAcoes, type PedacoDoTime } from './linhaDoTempo'

// 1.9.15 (F1): o que o time faz, desenhado na conversa de quem coordena. Desenho: tela C (.contexto/1914-desenho/c-maestro-time.html).
// Só falas (recado, entrega, comentário) e linhas curtas de ação; nada que já esteja na conversa como mensagem (isso o filtra `pedacosDoTime`).

const LINHAS_DA_ENTREGA = 6

// ---------- 1.9.16 D14: a foto da função no lugar da sigla, dentro do mesmo círculo ----------

const SEM_FUNCOES: readonly Funcao[] = []
const SEM_FOTOS: MapaDeFotos = { porId: new Map(), porNome: new Map() }
// o mapa cartão→foto, uma vez por (espaço, funções): 600 recados não refazem a conta a cada mudança do espaço
const mapasDeFotos = new WeakMap<object, WeakMap<object, MapaDeFotos>>()

function mapaDeFotosDe(espaco: Espaco | null | undefined, funcoes: readonly Funcao[] | undefined): MapaDeFotos {
  if (!espaco) return SEM_FOTOS
  const f = funcoes ?? SEM_FUNCOES
  let porFuncoes = mapasDeFotos.get(espaco)
  if (!porFuncoes) mapasDeFotos.set(espaco, (porFuncoes = new WeakMap()))
  let mapa = porFuncoes.get(f)
  if (!mapa) {
    const nos: Array<{ id: string; nome: string; funcao?: string }> = []
    for (const p of planosComTerminais(espaco)) for (const n of p.nos) if (n.tipo === 'terminal') nos.push(n)
    mapa = mapaDeFotos(nos, (nome) => fotoDaFuncao(f, nome))
    porFuncoes.set(f, mapa)
  }
  return mapa
}

/** A foto da função de um cartão (achado pelo id, ou, sem id, pelo nome). O seletor devolve texto: cada avatar só redesenha se a SUA foto mudar. */
export function usarFotoDoCartao(id?: string | null, nome?: string): string | undefined {
  return usarLoja((e) => fotoDoAgente(mapaDeFotosDe(e.espaco, e.preferencias.funcoes), id, nome))
}

/** A foto de uma função pelo nome (o painel já sabe a função do membro, do pendente e do fechado). */
export function usarFotoDaFuncao(funcao?: string): string | undefined {
  return usarLoja((e) => fotoDaFuncao(e.preferencias.funcoes, funcao))
}

/**
 * O miolo do círculo do avatar: a foto redonda quando há (e carrega); senão o que vier em `children` (a sigla de sempre, no mesmo DOM).
 * O círculo, o anel, a bolinha e a marca do Maestro continuam sendo do lugar que o desenha. Decorativo: o nome está escrito ao lado.
 */
export function FotoNoAvatar({ foto, children }: { foto?: string; children: ReactNode }) {
  const [falhou, setFalhou] = useState(false)
  // trocou a foto: tenta de novo
  useEffect(() => setFalhou(false), [foto])
  if (!foto || falhou) return <>{children}</>
  return <img className="avatar-foto" src={urlDaFoto(foto)} alt="" draggable={false} onError={() => setFalhou(true)} />
}


/** "14 linhas" / "1 linha". */
const contagem = (n: number): string => `${n} ${n === 1 ? 'linha' : 'linhas'}`

const ROTULO_DO_TIPO: Record<'recado' | 'entrega' | 'comentario', string> = { recado: 'recado', entrega: 'entregou', comentario: 'comentou' }

function Selo({ item }: { item: ItemDoTime }) {
  const rotulo = item.tipo === 'entrega' ? `entregou${item.tarefa ? ` #${item.tarefa}` : ''}` : item.tipo === 'comentario' ? `comentou${item.tarefa ? ` em #${item.tarefa}` : ''}` : ROTULO_DO_TIPO.recado
  const Icone = item.tipo === 'entrega' ? Package : Mail
  return (
    <span className="linha-time-tipo" data-teste="linha-time-tipo">
      <Icone size={11} aria-hidden /> {rotulo}
    </span>
  )
}

/**
 * #408 (U5 + E13): o recado numa linha só, "(F) Filho-A → Neto ✉ 10:14  texto". Cabe? mostra o texto; não cabe? a 1ª linha
 * cortada e um ▸ que abre o texto inteiro numa caixa tracejada. É o mesmo desenho para o recado entre agentes e para o que chega à raiz.
 */
export const RecadoEmLinha = memo(function RecadoEmLinha({ de, deId, para, doMaestro, hora, texto }: { de: string; /** D14: o cartão de quem mandou (null = você, sem foto); ausente = procura o cartão pelo nome */ deId?: string | null; para?: string | null; doMaestro?: boolean; hora?: number; texto: string }) {
  const [aberto, setAberto] = useState(false)
  const foto = usarFotoDoCartao(deId === null ? undefined : deId, deId === null ? undefined : de)
  const { primeira, longo } = recadoEmUmaLinha(texto)
  return (
    <div className="linha-time-recado-bloco" data-teste="linha-time-fala" data-tipo="recado">
      <div className="linha-time-recado">
        <span className={`linha-time-av${doMaestro ? ' maestro' : ''}`} aria-hidden="true">
          <FotoNoAvatar foto={foto}>{siglaDoAgente(de)}</FotoNoAvatar>
        </span>
        <span className="linha-time-recado-quem" title={para ? `${de} → ${para}` : de}>
          <b>{de}</b>
          {para && <span className="linha-time-para"> → {para}</span>}
        </span>
        <span className="linha-time-recado-hora" data-teste="linha-time-tipo" title="recado">
          <Mail size={11} aria-hidden /> {hora !== undefined && Number.isFinite(hora) ? horaCurta(hora) : ''}
        </span>
        <span className="linha-time-recado-texto" data-teste="linha-time-recado-texto">{primeira}</span>
        {longo && (
          <button className={`linha-time-recado-mais${aberto ? ' aberto' : ''}`} data-teste="linha-time-ver-tudo" aria-expanded={aberto} aria-label={aberto ? 'recolher o recado' : 'ver o recado inteiro'} title={aberto ? 'recolher' : 'ver tudo'} onClick={() => setAberto((a) => !a)}>
            <ChevronRight size={12} aria-hidden />
          </button>
        )}
      </div>
      {aberto && (
        <div className="linha-time-balao recado aberto" data-teste="linha-time-balao">
          <div className="linha-time-texto">{texto}</div>
        </div>
      )}
    </div>
  )
})

/** Recado, entrega ou comentário de alguém do time. O recado é uma linha (RecadoEmLinha); entrega e comentário dobram em 6 linhas com "ver tudo". */
export const FalaDoTimeNaConversa = memo(function FalaDoTimeNaConversa({ item, raiz }: { item: ItemDoTime; raiz: string }) {
  const [aberta, setAberta] = useState(false)
  const recado = item.tipo === 'recado'
  const limite = recado ? LINHAS_DO_RECADO_DOBRADO : LINHAS_DA_ENTREGA
  const linhas = item.texto.split('\n').length
  const dobravel = linhas > limite
  const dobrada = dobravel && !aberta
  const nome = item.deId === null ? 'Você' : item.deNome
  const foto = usarFotoDoCartao(item.deId, item.deId === null ? undefined : item.deNome)
  if (recado) return <RecadoEmLinha de={nome} deId={item.deId} para={item.paraNome} doMaestro={item.deId === raiz} hora={Date.parse(item.em)} texto={item.texto} />
  return (
    <div className={`linha-time-fala ${item.tipo}`} data-teste="linha-time-fala" data-tipo={item.tipo} data-de={item.deId ?? 'usuario'}>
      <span className={`linha-time-av${item.deId === raiz ? ' maestro' : ''}`} aria-hidden="true">
        <FotoNoAvatar foto={foto}>{siglaDoAgente(nome)}</FotoNoAvatar>
      </span>
      <div className="linha-time-conteudo">
        <div className="linha-time-quem">
          <b>{nome}</b>
          {item.paraNome && <span className="linha-time-para">→ {item.paraNome}</span>}
          <Selo item={item} />
          <span className="linha-time-hora">{horaCurta(Date.parse(item.em))}</span>
        </div>
        <div className={`linha-time-balao ${item.tipo}`} data-teste="linha-time-balao">
          <div className={`linha-time-texto${dobrada ? ' dobrada' : ''}`} style={dobrada ? { maxHeight: `${limite * 1.5}em` } : undefined}>
            {recado ? item.texto : <TextoMd texto={item.texto} classe="linha-time-md" />}
          </div>
          {dobravel && (
            <button className="chat-ver-tudo" data-teste="linha-time-ver-tudo" aria-expanded={aberta} onClick={() => setAberta((a) => !a)}>
              {aberta ? 'recolher' : `ver tudo (${contagem(linhas)})`}
            </button>
          )}
        </div>
      </div>
    </div>
  )
})

/** E2: um ícone por verbo — ＋ abriu, × fechou/saiu, ＃ criou/moveu, ✗ o que você recusou; o resto não leva ícone (nenhum é melhor que "+" em tudo), mas guarda o espaço dele (D8). */
function IconeDaAcao({ verbo, recusada }: { verbo: string; recusada?: boolean }) {
  if (recusada) return <CircleX size={12} aria-hidden />
  if (verbo === 'fechou' || verbo === 'saiu') return <X size={12} aria-hidden />
  if (verbo === 'criou' || verbo === 'moveu') return <Hash size={12} aria-hidden />
  if (verbo === 'abriu') return <Plus size={12} aria-hidden />
  // D8: sem ícone, o espaço do ícone fica (o texto começa na mesma coluna das outras linhas)
  return <span className="linha-time-acao-sem-ico" aria-hidden="true" />
}

const LETRAS_DA_NOTA = 60

/** "#365 Plano técnico" → **#365** Plano técnico; o resto vai em negrito inteiro (nome de agente). */
function Alvo({ alvo }: { alvo: string }) {
  const m = /^(#\d+)\s*(.*)$/.exec(alvo)
  return m ? (
    <>
      <b>{m[1]}</b>
      {m[2] ? ` ${m[2]}` : ''}
    </>
  ) : (
    <b>{alvo}</b>
  )
}

/** O que alguém do time fez sozinho: uma linha curta, sem balão ("Abriu Designer e Arquiteto ✓ você aprovou"). */
export const LinhaDeAcoesDoTime = memo(function LinhaDeAcoesDoTime({ linha }: { linha: LinhaDeAcoes }) {
  const verbo = linha.quem ? linha.verbo : linha.verbo.charAt(0).toUpperCase() + linha.verbo.slice(1)
  const alvos = linha.alvos.filter(Boolean)
  return (
    <div className="linha-time-acao" data-teste="linha-time-acao" data-aprovacao={linha.aprovacao} title={linha.agente ? `${linha.frase} (${linha.agente})` : linha.frase}>
      <IconeDaAcao verbo={linha.verbo} recusada={linha.aprovacao === 'recusada'} />
      <span className="linha-time-acao-texto">
        {linha.quem && <b>{linha.quem}</b>} {verbo}{' '}
        {alvos.map((a, i) => (
          <span key={i}>
            {i > 0 && (i === alvos.length - 1 ? ' e ' : ', ')}
            <Alvo alvo={a} />
          </span>
        ))}
      </span>
      {linha.aprovacao && (
        <span className={`linha-time-ok${linha.aprovacao === 'recusada' ? ' recusou' : ''}`} data-teste="linha-time-aprovacao">
          {linha.aprovacao === 'aprovada' ? '✓ você aprovou' : 'você recusou'}
        </span>
      )}
      {linha.nota && (
        <span className="linha-time-nota" data-teste="linha-time-nota" title={linha.nota}>
          <span className="linha-time-aspa" aria-hidden>“</span>
          {linha.nota.length > LETRAS_DA_NOTA ? `${linha.nota.slice(0, LETRAS_DA_NOTA - 1).trimEnd()}…` : linha.nota}
          <span className="linha-time-aspa" aria-hidden>”</span>
        </span>
      )}
    </div>
  )
})

/**
 * 1.9.17 (U5 parte 2): 3 recados seguidos ou mais do mesmo par viram "(F) A → B ✉ N recados ▸"; o ▸ abre a lista, um recado por linha
 * (cada um com o seu ▸ de ver tudo). A foto é a de quem mandou, como no recado solto.
 */
export const GrupoDeRecadosNaConversa = memo(function GrupoDeRecadosNaConversa({ grupo, raiz }: { grupo: GrupoDeRecados; raiz: string }) {
  const [aberto, setAberto] = useState(false)
  const nome = grupo.deId === null ? 'Você' : grupo.deNome
  const foto = usarFotoDoCartao(grupo.deId, grupo.deId === null ? undefined : grupo.deNome)
  const n = grupo.itens.length
  const primeira = Date.parse(grupo.itens[0].em)
  const ultima = Date.parse(grupo.itens[n - 1].em)
  return (
    <div className="linha-time-recado-bloco linha-time-grupo" data-teste="linha-time-grupo-recados" data-n={n}>
      <div className="linha-time-recado">
        <span className={`linha-time-av${grupo.deId === raiz ? ' maestro' : ''}`} aria-hidden="true">
          <FotoNoAvatar foto={foto}>{siglaDoAgente(nome)}</FotoNoAvatar>
        </span>
        <span className="linha-time-recado-quem" title={grupo.paraNome ? `${nome} → ${grupo.paraNome}` : nome}>
          <b>{nome}</b>
          {grupo.paraNome && <span className="linha-time-para"> → {grupo.paraNome}</span>}
        </span>
        <span className="linha-time-recado-hora" data-teste="linha-time-tipo" title="recados">
          <Mail size={11} aria-hidden /> {Number.isFinite(primeira) ? horaCurta(primeira) : ''}
        </span>
        <span className="linha-time-recado-texto" data-teste="linha-time-grupo-resumo">
          {n} recados{Number.isFinite(ultima) && ultima !== primeira ? ` · até ${horaCurta(ultima)}` : ''}
        </span>
        <button className={`linha-time-recado-mais${aberto ? ' aberto' : ''}`} data-teste="linha-time-grupo-abrir" aria-expanded={aberto} aria-label={aberto ? 'recolher os recados' : `ver os ${n} recados`} title={aberto ? 'recolher' : 'ver os recados'} onClick={() => setAberto((a) => !a)}>
          <ChevronRight size={12} aria-hidden />
        </button>
      </div>
      {aberto && (
        <div className="linha-time-grupo-lista" data-teste="linha-time-grupo-lista">
          {grupo.itens.map((i) => (
            <RecadoEmLinha key={i.id} de={nome} deId={i.deId} para={i.paraNome} doMaestro={i.deId === raiz} hora={Date.parse(i.em)} texto={i.texto} />
          ))}
        </div>
      )}
    </div>
  )
})

/** Um trecho da linha do tempo (entre duas rodadas da conversa). */
export function PedacosDoTime({ pedacos, raiz }: { pedacos: readonly PedacoDoTime[]; raiz: string }) {
  const agrupados = useMemo(() => agruparRecados(pedacos), [pedacos])
  if (agrupados.length === 0) return null
  return (
    <div className="linha-time" data-teste="linha-time">
      {agrupados.map((p) => (p.tipo === 'recados' ? <GrupoDeRecadosNaConversa key={p.id} grupo={p} raiz={raiz} /> : p.tipo === 'fala' ? <FalaDoTimeNaConversa key={p.item.id} item={p.item} raiz={raiz} /> : <LinhaDeAcoesDoTime key={p.id} linha={p} />))}
    </div>
  )
}

/** "Mostrar [Falas] [Falas e ações]": o desenho da tela C. Só aparece em conversa que tem time. */
export function FiltroDaLinhaDoTime({ valor, aoMudar }: { valor: FiltroDaConversa; aoMudar: (v: FiltroDaConversa) => void }) {
  const rotulo = useId()
  return (
    <div className="linha-time-filtro" data-teste="linha-time-filtro">
      <span id={rotulo}>Mostrar</span>
      <span className="linha-time-seg" role="group" aria-labelledby={rotulo}>
        <button className={valor === 'falas' ? 'ativo' : ''} aria-pressed={valor === 'falas'} data-teste="linha-time-so-falas" onClick={() => aoMudar('falas')} title="Só as falas e o que o time fez; sem ler, buscar, rodar e editar">
          Falas
        </button>
        <button className={valor === 'falas-e-acoes' ? 'ativo' : ''} aria-pressed={valor === 'falas-e-acoes'} data-teste="linha-time-falas-e-acoes" onClick={() => aoMudar('falas-e-acoes')} title="Também o trabalho do agente: ler, buscar, rodar, editar">
          Falas e ações
        </button>
      </span>
    </div>
  )
}
