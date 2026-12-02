import hljs from 'highlight.js/lib/core'
import { ArrowLeft, ChevronDown, ChevronRight, Copy, FileText, Folder, FolderInput, FolderOpen, FolderPlus, MoreHorizontal, Search, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent as ArrastoReact, type KeyboardEvent as TeclaReact, type MouseEvent as CliqueReact } from 'react'
import type { TextoMd } from '../../../../shared/api'
import { renderizarMarkdown } from '../../../../shared/markdown'
import '../../arquivos/realce' // registra as línguas no highlight.js (o núcleo vem vazio)
import { usarLoja } from '../../estado/loja'
import { abrirMenu, type ItemMenu } from '../../ui/MenuContexto'
import { buscarPorNome, caminhoAbsoluto, juntarRaizes, mesmaPasta, montarArvore, nomeDaPasta, paisDe, relativoAberto, type NoDaArvore } from './arvore'
import { acoesDoLeitor } from './atalhos'
import { AVISO_FORA_DAS_PASTAS, aoChegarPedido, comoFrase, depoisDeConceder, haPedidoPendente, type LinkPendente, leituraRecusada, pegarPedido, raizDoCaminho, textoDaRecusa, vigiaAindaVale } from './pedido'
import { AVISO_SO_MD, avisoDosSoltos, filtrarRecentes, montarRecentes, nomeDaPastaDoArquivo, pastaDoArquivo, separarSoltos, type Recente } from './recentes'

/**
 * Leitor de Markdown: SÓ LÊ. À esquerda, "Abrir arquivo…" e "Adicionar pasta…", os Recentes, as pastas (dos espaços e as
 * do usuário) e a árvore dos .md da pasta escolhida; à direita, o arquivo formatado. O texto do arquivo não é de
 * confiança: o HTML sai de `renderizarMarkdown` (HTML cru vira texto) e o clique em link é tratado aqui, com o
 * principal conferindo raiz e esquema de novo. Quem concede a leitura (seletor, arrastar, recentes) é SEMPRE o
 * principal: a tela só pede e mostra; um caminho que ela monte sozinha não abre nada.
 */

const KB = 1024

// `hljs.highlight(...).value` é escapado; língua que o núcleo não registrou lança, e o markdown.ts cai no texto puro.
const realcar = (codigo: string, lingua: string): string => hljs.highlight(codigo, { language: lingua, ignoreIllegals: true }).value

/** Um arquivo aberto: dentro de uma pasta da lista (`raiz`) ou solto (`raiz` null: só ele foi concedido). */
interface Aberto {
  raiz: string | null
  /** Caminho real devolvido pelo principal. */
  caminho: string
}

interface Documento extends Aberto {
  /** Só de link recusado: a pasta do alvo, para o botão "Adicionar a pasta X…". */
  fora?: string
  html: string
  grande: boolean
  tamanho: number
  erro?: string
}

/** Aviso na faixa de cima. Com `pasta`, vem o botão "Adicionar a pasta X…" (abre o seletor já nela). */
interface Aviso {
  texto: string
  pasta?: string
  /** Link que esperava a pasta: confirmada a pasta, ele abre na hora. */
  link?: LinkPendente
}

// O Leitor desmonta ao trocar de página: o que o usuário estava lendo fica aqui para voltar do mesmo jeito.
const memoria: { raiz: string | null; aberto: Aberto | null; historico: Aberto[]; busca: string; abertas: string[]; sumidos: string[] } = {
  raiz: null,
  aberto: null,
  historico: [],
  busca: '',
  abertas: [],
  sumidos: []
}

function paraDocumento(raiz: string | null, t: TextoMd): Documento {
  return {
    raiz,
    caminho: t.caminho,
    html: t.erro || t.grande ? '' : renderizarMarkdown(t.conteudo, { realcar }),
    grande: t.grande,
    tamanho: t.tamanho,
    erro: t.erro,
    ...(t.fora ? { fora: t.fora } : {})
  }
}

function Ramo({ nos, nivel, abertas, aberto, aoAlternar, aoAbrir }: {
  nos: NoDaArvore[]
  nivel: number
  abertas: Set<string>
  aberto: string | null
  aoAlternar: (caminho: string) => void
  aoAbrir: (caminho: string) => void
}) {
  return (
    <>
      {nos.map((no) =>
        no.tipo === 'pasta' ? (
          <div key={no.caminho}>
            <button
              type="button"
              className="leitor-item leitor-pasta"
              style={{ paddingLeft: 8 + nivel * 14 }}
              data-pasta={no.caminho}
              aria-expanded={abertas.has(no.caminho)}
              onClick={() => aoAlternar(no.caminho)}
            >
              {abertas.has(no.caminho) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <Folder size={14} />
              <span>{no.nome}</span>
            </button>
            {abertas.has(no.caminho) && <Ramo nos={no.filhos} nivel={nivel + 1} abertas={abertas} aberto={aberto} aoAlternar={aoAlternar} aoAbrir={aoAbrir} />}
          </div>
        ) : (
          <button
            key={no.caminho}
            type="button"
            className={`leitor-item leitor-arquivo ${no.caminho === aberto ? 'ativo' : ''}`}
            style={{ paddingLeft: 8 + nivel * 14 + 18 }}
            data-caminho={no.caminho}
            aria-current={no.caminho === aberto ? 'true' : undefined}
            onClick={() => aoAbrir(no.caminho)}
          >
            <FileText size={14} />
            <span>{no.nome}</span>
          </button>
        )
      )}
    </>
  )
}

/** Os dois botões do topo da lateral e do vazio: o mesmo par, com o mesmo texto. */
function BotoesDeAbrir({ aoAbrirArquivo, aoAdicionarPasta, grande }: { aoAbrirArquivo: () => void; aoAdicionarPasta: () => void; grande?: boolean }) {
  return (
    <div className={`leitor-botoes ${grande ? 'grande' : ''}`}>
      <button type="button" className="leitor-botao leitor-botao-arquivo" title="Abrir arquivo (Ctrl+O)" onClick={aoAbrirArquivo}>
        <FileText size={14} />
        <span>Abrir arquivo…</span>
      </button>
      <button type="button" className="leitor-botao leitor-botao-pasta" onClick={aoAdicionarPasta}>
        <FolderPlus size={14} />
        <span>Adicionar pasta…</span>
      </button>
    </div>
  )
}

export function Leitor() {
  const espacos = usarLoja((e) => e.espacos) // o Leitor é geral: lista as pastas de TODOS os espaços, não só a do aberto
  const fixadasDaLoja = usarLoja((e) => e.preferencias.leitor?.pastas)
  const recentesDaLoja = usarLoja((e) => (e.preferencias.leitor as { recentes?: string[] } | undefined)?.recentes)
  // fonte única: as fixadas vêm só da loja (sem cópia local que fique velha ao sair do Leitor e voltar)
  // Cada arquivo aberto regrava as preferências e a loja traz arrays NOVOS (mesmo conteúdo): a lista só muda de
  // referência quando o CONTEÚDO muda, senão a árvore recarregaria a cada arquivo aberto.
  const chaveDasFixadas = JSON.stringify(fixadasDaLoja ?? [])
  const fixadas = useMemo<string[]>(() => JSON.parse(chaveDasFixadas), [chaveDasFixadas])

  const raizes = useMemo(() => {
    return juntarRaizes(espacos.map((e) => e.pasta), fixadas)
  }, [espacos, fixadas])
  const dosEspacos = useMemo(() => raizes.filter((r) => !r.fixada), [raizes])
  const suasPastas = useMemo(() => raizes.filter((r) => r.fixada), [raizes])

  const [raiz, setRaiz] = useState<string | null>(memoria.raiz)
  const raizAtual = raizes.find((r) => raiz && mesmaPasta(r.caminho, raiz))?.caminho ?? raizes[0]?.caminho ?? null

  // Recentes: o principal guarda (15, o mais novo primeiro) ao ler e avisa as janelas; a loja relê e a tela só espelha.
  // `recentes()` diz quais sumiram do disco (riscados); abrir um que falha também marca.
  const chaveDosRecentes = JSON.stringify(recentesDaLoja ?? [])
  const recentes = useMemo<string[]>(() => JSON.parse(chaveDosRecentes), [chaveDosRecentes])
  const [sumidos, setSumidos] = useState<string[]>(memoria.sumidos)
  useEffect(() => {
    let vivo = true
    void window.ork.leitor.recentes().then((lista) => {
      if (vivo) setSumidos(lista.filter((r) => !r.existe).map((r) => r.caminho))
    }).catch(() => {})
    return () => {
      vivo = false
    }
  }, [recentes])

  const [arquivos, setArquivos] = useState<string[]>([])
  const [cortado, setCortado] = useState(false)
  const [erroDaArvore, setErroDaArvore] = useState<string | null>(null)
  const [carregandoArvore, setCarregandoArvore] = useState(false)
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set(memoria.abertas))
  const [busca, setBusca] = useState(memoria.busca)
  const [doc, setDoc] = useState<Documento | null>(null)
  const [historico, setHistorico] = useState<Aberto[]>(memoria.historico)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [arrastando, setArrastando] = useState(false)
  const campoBusca = useRef<HTMLInputElement>(null)
  const corpo = useRef<HTMLDivElement>(null)
  const pedido = useRef(0) // só a última leitura vale (resposta atrasada de outro arquivo não troca a tela)
  const vigia = useRef(0) // só a última releitura da vigia vale
  const entradasDoArrasto = useRef(0) // dragenter/dragleave disparam também nos filhos: conta para saber quando saiu de vez
  const docRef = useRef<Documento | null>(null)
  docRef.current = doc

  const dizer = useCallback((texto: string, pasta?: string, link?: LinkPendente): void => setAviso({ texto, ...(pasta ? { pasta } : {}), ...(pasta && link ? { link } : {}) }), [])

  useEffect(() => {
    memoria.raiz = raizAtual
    memoria.busca = busca
    memoria.abertas = [...abertas]
    memoria.historico = historico
    memoria.sumidos = sumidos
  }, [raizAtual, busca, abertas, historico, sumidos])

  // a árvore da raiz escolhida
  useEffect(() => {
    if (!raizAtual) return
    let vivo = true
    // limpa a lista da pasta anterior: sem isto ela aparece sob o título da pasta nova enquanto lê
    setArquivos([])
    setCortado(false)
    setErroDaArvore(null)
    setCarregandoArvore(true)
    void window.ork.leitor.arvore(raizAtual).then((r) => {
      if (!vivo) return
      setArquivos(r.arquivos)
      setCortado(r.cortado)
      setErroDaArvore(r.erro ?? null)
      setCarregandoArvore(false)
    })
    return () => {
      vivo = false
    }
  }, [raizAtual])

  // `abrindo`: o usuário abriu o arquivo agora (lista, Recentes, Abrir arquivo, arrastar, Abrir no Leitor, Abrir com): o
  // principal põe no topo dos Recentes. Vigia, Voltar e reabrir o que estava aberto só leem (sem `abrindo`).
  const ler = useCallback(async (raizDoArquivo: string | null, caminho: string, link?: { de: string; valor: string }, abrindo = false): Promise<Documento | null> => {
    const numero = ++pedido.current
    const t = link ? await window.ork.leitor.lerLink(raizDoArquivo, link.de, link.valor) : await window.ork.leitor.ler(raizDoArquivo, caminho, abrindo || undefined)
    if (numero !== pedido.current) return null
    return paraDocumento(raizDoArquivo, t)
  }, [])

  const mostrar = useCallback((novo: Documento, guardarAnterior: boolean) => {
    const atual = docRef.current
    if (guardarAnterior && atual?.caminho && atual.caminho !== novo.caminho) setHistorico((h) => [...h.slice(-49), { raiz: atual.raiz, caminho: atual.caminho }])
    setDoc(novo)
    setAviso(null)
    if (corpo.current) corpo.current.scrollTop = 0
    // abriu: o principal já pôs o arquivo no topo dos Recentes; aqui ele deixa de estar "sumido"
    if (novo.caminho && !novo.erro) setSumidos((s) => s.filter((c) => !mesmaPasta(c, novo.caminho)))
  }, [])

  /** Abre; devolve se abriu. Falha (arquivo sumiu, recusado): mostra o aviso e fica no que estava. */
  const abrir = useCallback(async (raizDoArquivo: string | null, caminho: string, guardarAnterior = true, abrindo = true): Promise<boolean> => {
    const novo = await ler(raizDoArquivo, caminho, undefined, abrindo)
    if (!novo) return false
    if (leituraRecusada(novo)) {
      dizer(comoFrase(novo.erro ?? ''))
      return false
    }
    mostrar(novo, guardarAnterior)
    return true
  }, [ler, mostrar, dizer])

  const raizesRef = useRef(raizes)
  raizesRef.current = raizes

  /** Abre um caminho inteiro: dentro de uma pasta da lista, abre por ela; senão, solto. */
  const abrirCaminho = useCallback(async (caminho: string, guardarAnterior = true): Promise<boolean> => {
    const daRaiz = raizDoCaminho(raizesRef.current.map((r) => r.caminho), caminho)
    if (daRaiz) setRaiz(daRaiz)
    return abrir(daRaiz, caminho, guardarAnterior)
  }, [abrir])

  // o que estava aberto ao sair da página volta ao entrar
  useEffect(() => {
    // um pedido do visor ganha de "voltar ao que estava aberto": com pedido na fila, não reabre a memória
    if (memoria.aberto && !haPedidoPendente()) void abrir(memoria.aberto.raiz, memoria.aberto.caminho, false, false)
  }, [abrir])
  // "abrir no Leitor" vindo do visor de código: o pedido espera aqui até o Leitor montar (ou chega com ele montado).
  // Vem depois do efeito acima de propósito: se os dois abrirem ao mesmo tempo, o último pedido (este) é o que vale.
  useEffect(() => {
    const atender = (): void => {
      const p = pegarPedido()
      if (!p) return
      const daRaiz = raizDoCaminho(raizesRef.current.map((r) => r.caminho), p.de)
      if (daRaiz) setRaiz(daRaiz)
      // Nenhuma pasta da lista contém o arquivo: tenta solto (`raiz` null). Vale se o principal já o concedeu ("Abrir
      // com" do Windows, Recentes); se não, ele recusa e o aviso oferece a pasta (o usuário confirma no seletor).
      // O alvo de um link é resolvido e conferido pelo principal (`lerLink`), como no clique dentro do Leitor.
      void (p.link ? ler(daRaiz, '', { de: p.de, valor: p.link }) : ler(daRaiz, p.de, undefined, true)).then((novo) => {
        if (!novo) return
        if (leituraRecusada(novo)) {
          if (novo.fora) dizer(textoDaRecusa(novo), novo.fora)
          else if (!daRaiz && !p.link) dizer(AVISO_FORA_DAS_PASTAS, pastaDoArquivo(p.de) || undefined) // não adiciona pasta sozinho
          else dizer(textoDaRecusa(novo))
          // o pedido recusado não apaga o que estava aberto: sem arquivo em tela, volta o da memória, com o aviso por cima
          const antes = memoria.aberto
          if (!docRef.current && antes) {
            void ler(antes.raiz, antes.caminho).then((anterior) => {
              if (anterior && !leituraRecusada(anterior)) setDoc(anterior)
            })
          }
          return
        }
        setBusca('')
        mostrar(novo, false)
      })
    }
    atender()
    return aoChegarPedido(atender)
  }, [ler, mostrar, dizer])

  useEffect(() => {
    if (doc) memoria.aberto = { raiz: doc.raiz, caminho: doc.caminho } // doc nulo = ainda lendo; quem fecha de verdade zera (tirar pasta)
    // abre a árvore até o arquivo (só se ele é da raiz em tela)
    if (doc && doc.raiz && raizAtual && mesmaPasta(doc.raiz, raizAtual)) {
      const ao = relativoAberto(raizAtual, doc.caminho, arquivos)
      if (ao) setAbertas((s) => (paisDe(ao).every((p) => s.has(p)) ? s : new Set([...s, ...paisDe(ao)])))
    }
  }, [doc, raizAtual, arquivos])

  // recarrega quando o arquivo aberto muda no disco (a vigia é do principal, uma por janela)
  const caminhoVigiado = doc?.caminho ?? null
  const raizVigiada = doc?.raiz ?? null
  useEffect(() => {
    if (!caminhoVigiado) return
    return window.ork.leitor.vigiar(raizVigiada, caminhoVigiado, () => {
      const posicao = corpo.current?.scrollTop ?? 0
      // contador próprio: a vigia não cancela uma abertura em voo, e só aplica se o arquivo vigiado ainda é o mostrado
      const n = ++vigia.current
      void window.ork.leitor.ler(raizVigiada, caminhoVigiado).then((t) => {
        if (n !== vigia.current || !vigiaAindaVale(docRef.current, { raiz: raizVigiada, caminho: caminhoVigiado })) return
        setDoc(paraDocumento(raizVigiada, t))
        requestAnimationFrame(() => corpo.current && (corpo.current.scrollTop = posicao))
      })
    })
  }, [caminhoVigiado, raizVigiada])

  const voltar = useCallback(() => {
    const anterior = historico[historico.length - 1]
    if (!anterior) return
    setHistorico((h) => h.slice(0, -1))
    void abrir(anterior.raiz, anterior.caminho, false, false)
  }, [historico, abrir])

  // ---------------------------------------------------------------- abrir arquivo, adicionar pasta, soltar

  async function abrirPeloSeletor(): Promise<void> {
    const r = await window.ork.leitor.abrirArquivo()
    if (!r) return // cancelou
    if ('erro' in r) return dizer(r.erro)
    setBusca('')
    await abrirCaminho(r.caminho)
  }
  const abrirPeloSeletorRef = useRef(abrirPeloSeletor)
  abrirPeloSeletorRef.current = abrirPeloSeletor

  useEffect(() => {
    acoesDoLeitor.voltar = voltar
    acoesDoLeitor.buscar = () => {
      campoBusca.current?.focus()
      campoBusca.current?.select()
    }
    acoesDoLeitor.abrirArquivo = () => void abrirPeloSeletorRef.current()
    // Esc fecha primeiro o aviso, depois limpa a busca
    acoesDoLeitor.limparBusca = () => {
      if (aviso) {
        setAviso(null)
        return true
      }
      if (!busca) return false
      setBusca('')
      return true
    }
    return () => {
      acoesDoLeitor.voltar = () => {}
      acoesDoLeitor.buscar = () => {}
      acoesDoLeitor.abrirArquivo = () => {}
      acoesDoLeitor.limparBusca = () => false
    }
  }, [voltar, busca, aviso])

  const arvore = useMemo(() => montarArvore(arquivos), [arquivos])
  const achados = useMemo(() => buscarPorNome(arquivos, busca), [arquivos, busca])
  const buscando = busca.trim() !== ''
  const linhasDeRecentes = useMemo(() => montarRecentes(recentes, sumidos), [recentes, sumidos])
  const recentesVisiveis = useMemo(() => filtrarRecentes(linhasDeRecentes, busca), [linhasDeRecentes, busca])

  function alternarPasta(caminho: string): void {
    setAbertas((s) => {
      const novo = new Set(s)
      if (!novo.delete(caminho)) novo.add(caminho)
      return novo
    })
  }

  // "aberto" na árvore: caminho relativo do arquivo em tela, se ele é da raiz em tela
  const ativoNaArvore = useMemo(() => {
    if (!doc || !doc.raiz || !raizAtual || !mesmaPasta(doc.raiz, raizAtual)) return null
    return relativoAberto(raizAtual, doc.caminho, arquivos)
  }, [doc, raizAtual, arquivos])

  function escolherRaiz(caminho: string): void {
    if (raizAtual && mesmaPasta(caminho, raizAtual)) return
    setRaiz(caminho)
    setBusca('')
  }

  /** "Adicionar pasta…" (e o botão do aviso): o principal abre o seletor, começando em `sugestao`, e concede. */
  async function adicionarPasta(sugestao?: string, pendente?: LinkPendente): Promise<void> {
    const r = await window.ork.leitor.adicionarPasta(sugestao)
    if (!r) return // cancelou: nada abre e o aviso continua
    if ('erro' in r) return dizer(r.erro)
    const jaTinha = raizes.some((x) => mesmaPasta(x.caminho, r.caminho))
    // link que esperava a pasta: pede de novo ao principal (é ele quem concede; só abre se aceitar o alvo)
    // só segue o link se a tela ainda mostra o arquivo de onde ele saiu (outro pode ter entrado durante o seletor)
    if (pendente && docRef.current?.caminho && mesmaPasta(docRef.current.caminho, pendente.de)) {
      const novo = await ler(pendente.raiz, '', { de: pendente.de, valor: pendente.valor })
      const d = depoisDeConceder(pendente, novo)
      if (d.acao === 'abrir' && novo) {
        const daRaiz = raizDoCaminho([...raizes.map((x) => x.caminho), r.caminho], novo.caminho)
        setRaiz(daRaiz ?? r.caminho)
        setBusca('')
        mostrar({ ...novo, raiz: daRaiz ?? novo.raiz }, true)
        return
      }
      if (d.acao === 'avisar') {
        if (!jaTinha) setRaiz(r.caminho)
        return dizer(d.texto, d.pasta, d.pasta ? pendente : undefined)
      }
      if (d.acao === 'nada') {
        // pedido mais novo ganhou: a pasta foi concedida, então a tela a mostra e o aviso (que reabriria o seletor) sai
        if (!jaTinha) setRaiz(r.caminho)
        setAviso(null)
        return
      }
    }
    if (jaTinha) {
      dizer('Essa pasta já está na lista.')
      escolherRaiz(r.caminho)
      return
    }
    setAviso(null)
    setRaiz(r.caminho)
    setBusca('')
  }

  /** O × de "Suas pastas": só tira da lista (a pasta continua no disco). */
  async function tirarPasta(caminho: string): Promise<void> {
    try {
      await window.ork.leitor.esquecer({ pasta: caminho })
    } catch {
      return dizer('Não deu para tirar essa pasta da lista agora. Tente de novo.')
    }
    if (raizAtual && mesmaPasta(raizAtual, caminho)) setRaiz(null)
    if (doc?.raiz && mesmaPasta(doc.raiz, caminho)) {
      setDoc(null)
      memoria.aberto = null
      setHistorico((h) => h.filter((a) => !a.raiz || !mesmaPasta(a.raiz, caminho)))
    }
  }

  async function abrirRecente(r: Recente): Promise<void> {
    if (r.sumiu) return
    const abriu = await abrirCaminho(r.caminho)
    // não abriu (apagado ou movido): marca como "não existe mais", sem tirar da lista (o × é do usuário)
    if (abriu) return
    setAviso(null)
    setSumidos((s) => (s.some((c) => mesmaPasta(c, r.caminho)) ? s : [...s, r.caminho]))
  }

  async function esquecer(caminho: string): Promise<void> {
    await window.ork.leitor.esquecer({ recente: caminho }).catch(() => dizer('Não deu para tirar esse arquivo dos recentes agora.'))
  }

  async function limparRecentes(): Promise<void> {
    await window.ork.leitor.esquecer({ todosOsRecentes: true }).catch(() => dizer('Não deu para limpar os recentes agora.'))
  }

  // arrastar e soltar na página inteira: .md abre, pasta entra em "Suas pastas", o resto avisa
  const temArquivos = (e: ArrastoReact): boolean => Array.from(e.dataTransfer.types).includes('Files')

  function aoEntrarArrastando(e: ArrastoReact): void {
    if (!temArquivos(e)) return
    e.preventDefault()
    entradasDoArrasto.current++
    setArrastando(true)
  }

  function aoPassarArrastando(e: ArrastoReact): void {
    if (!temArquivos(e)) return
    e.preventDefault() // sem isto a janela não aceita o soltar (e navegaria para o arquivo)
    e.dataTransfer.dropEffect = 'copy'
  }

  function aoSairArrastando(e: ArrastoReact): void {
    if (!temArquivos(e)) return
    entradasDoArrasto.current = Math.max(0, entradasDoArrasto.current - 1)
    if (entradasDoArrasto.current === 0) setArrastando(false)
  }

  async function aoSoltar(e: ArrastoReact): Promise<void> {
    if (!temArquivos(e)) return
    e.preventDefault()
    entradasDoArrasto.current = 0
    setArrastando(false)
    // `webkitGetAsEntry` só vale dentro do próprio evento: lê tudo agora, antes de qualquer await
    const itens = Array.from(e.dataTransfer.items)
      .filter((i) => i.kind === 'file')
      .map((i) => ({ arquivo: i.getAsFile(), ehPasta: i.webkitGetAsEntry()?.isDirectory ?? false }))
      .flatMap((i) => (i.arquivo ? [{ arquivo: i.arquivo, nome: i.arquivo.name, ehPasta: i.ehPasta }] : []))
    if (!itens.length) return
    const soltos = separarSoltos(itens)
    const recusa = avisoDosSoltos(soltos)
    const aceitos = [...soltos.arquivos, ...soltos.pastas].map((i) => i.arquivo)
    if (!aceitos.length) return dizer(recusa ?? AVISO_SO_MD)
    // o principal tira o caminho de cada File (preload) e concede; um por vez, na ordem em que foram soltos
    let primeiroArquivo: string | null = null
    let primeiraPasta: string | null = null
    let erro: string | null = null
    for (const arquivo of aceitos) {
      const r = await window.ork.leitor.soltar(arquivo)
      if ('erro' in r) erro ??= r.erro
      else if (r.tipo === 'arquivo') primeiroArquivo ??= r.caminho
      else primeiraPasta ??= r.caminho
    }
    setBusca('')
    if (primeiroArquivo) await abrirCaminho(primeiroArquivo)
    else if (primeiraPasta) setRaiz(primeiraPasta)
    const aviso = erro ?? recusa
    if (aviso) dizer(aviso)
  }

  async function seguirLink(a: HTMLElement): Promise<void> {
    const externo = a.dataset.externo
    const md = a.dataset.md
    const atual = docRef.current
    if (externo) {
      if (!(await window.ork.leitor.externo(externo))) dizer('Esse endereço não pôde ser aberto.')
    } else if (md && atual) {
      const novo = await ler(atual.raiz, '', { de: atual.caminho, valor: md })
      if (!novo) return
      if (leituraRecusada(novo)) {
        // link para fora do que foi concedido: nada abre sozinho; `fora` é a pasta do alvo e o botão do aviso pergunta
        dizer(textoDaRecusa(novo), novo.fora, { raiz: atual.raiz, de: atual.caminho, valor: md })
      } else mostrar(novo, true)
    }
  }

  function aoClicarNoTexto(e: CliqueReact<HTMLElement>): void {
    const a = (e.target as Element).closest('a')
    if (!a) return
    e.preventDefault() // nunca deixa a janela navegar (âncora `#x` e link morto também ficam aqui)
    void seguirLink(a as HTMLElement)
  }

  function aoTeclarNoTexto(e: TeclaReact<HTMLElement>): void {
    if (e.key !== 'Enter') return
    const a = (e.target as Element).closest('a')
    if (!a) return
    e.preventDefault()
    void seguirLink(a as HTMLElement)
  }

  // [⋯] do arquivo aberto
  function abrirMenuDoArquivo(e: CliqueReact<HTMLButtonElement>): void {
    const atual = docRef.current
    if (!atual?.caminho) return
    const caixa = e.currentTarget.getBoundingClientRect()
    const itens: ItemMenu[] = [
      { rotulo: 'Copiar caminho', icone: Copy, acao: () => void navigator.clipboard.writeText(atual.caminho) },
      // devolve '' se abriu, ou a frase do erro
      { rotulo: 'Mostrar na pasta', icone: FolderOpen, acao: () => void window.ork.leitor.mostrarNaPasta(atual.caminho).then((erro) => erro && dizer(erro)) }
    ]
    if (atual.raiz === null) itens.push({ rotulo: 'Adicionar a pasta dele…', icone: FolderInput, acao: () => void adicionarPasta(pastaDoArquivo(atual.caminho) || undefined) })
    abrirMenu(caixa.right - 4, caixa.bottom + 4, itens)
  }

  // pasta de espaço mostra "Nome do espaço · pasta"; a do usuário, só o nome da pasta
  const rotuloDaRaiz = (r: { caminho: string; fixada: boolean }): string => {
    const espaco = r.fixada ? undefined : espacos.find((e) => mesmaPasta(e.pasta, r.caminho))
    const pasta = nomeDaPasta(r.caminho)
    return espaco && espaco.nome.trim().toLowerCase() !== pasta.toLowerCase() ? `${espaco.nome} · ${pasta}` : pasta
  }

  const linhaDeRaiz = (r: { caminho: string; fixada: boolean }) => (
    <div key={r.caminho} className={`leitor-raiz ${raizAtual && mesmaPasta(r.caminho, raizAtual) ? 'ativo' : ''}`} role="listitem">
      <button type="button" className="leitor-raiz-nome" data-raiz={r.caminho} data-fixada={r.fixada} title={r.caminho} onClick={() => escolherRaiz(r.caminho)}>
        <Folder size={14} />
        <span>{rotuloDaRaiz(r)}</span>
      </button>
      {r.fixada && (
        <button type="button" className="leitor-tirar" title="Tirar da lista (a pasta continua no disco)" aria-label={`Tirar ${nomeDaPasta(r.caminho)} da lista`} onClick={() => void tirarPasta(r.caminho)}>
          <X size={13} />
        </button>
      )}
    </div>
  )

  const nomeDoDoc = doc?.caminho ? doc.caminho.split(/[\\/]/).pop() : null
  const pastaDoDoc = doc?.caminho ? nomeDaPastaDoArquivo(doc.caminho) : ''
  const nadaNaLista = raizes.length === 0 && recentes.length === 0

  return (
    <div
      className={`leitor ${arrastando ? 'arrastando' : ''}`}
      data-leitor
      onDragEnter={aoEntrarArrastando}
      onDragOver={aoPassarArrastando}
      onDragLeave={aoSairArrastando}
      onDrop={(e) => void aoSoltar(e)}
    >
      <aside className="leitor-lateral" aria-label="Arquivos Markdown">
        <BotoesDeAbrir aoAbrirArquivo={() => void abrirPeloSeletor()} aoAdicionarPasta={() => void adicionarPasta()} />
        <label className="leitor-busca">
          <Search size={14} />
          <input
            ref={campoBusca}
            className="leitor-busca-campo"
            type="text"
            value={busca}
            placeholder="Buscar por nome (Ctrl+F)"
            spellCheck={false}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>

        <div className="leitor-listas">
          {nadaNaLista && <p className="leitor-vazio">Abra um arquivo ou adicione uma pasta.</p>}
          {recentesVisiveis.length > 0 && (
            <section className="leitor-secao" aria-label="Recentes" data-secao="recentes">
              <header className="leitor-secao-titulo">
                <h3>Recentes</h3>
                {!buscando && (
                  <button type="button" className="leitor-limpar" onClick={() => void limparRecentes()}>
                    Limpar
                  </button>
                )}
              </header>
              {recentesVisiveis.map((r) => (
                <div key={r.caminho} className={`leitor-recente ${r.sumiu ? 'sumiu' : ''}`}>
                  <button
                    type="button"
                    className={`leitor-item leitor-recente-abrir ${doc && mesmaPasta(doc.caminho, r.caminho) ? 'ativo' : ''}`}
                    data-recente={r.caminho}
                    title={r.caminho}
                    aria-disabled={r.sumiu || undefined}
                    onClick={() => void abrirRecente(r)}
                  >
                    <FileText size={14} />
                    <span className="leitor-recente-nome">{r.nome}</span>
                    {(r.sumiu || r.pasta) && <em>{r.sumiu ? 'não existe mais' : r.pasta}</em>}
                  </button>
                  <button type="button" className="leitor-tirar" title="Tirar dos recentes" aria-label={`Tirar ${r.nome} dos recentes`} onClick={() => void esquecer(r.caminho)}>
                    <X size={13} />
                  </button>
                </div>
              ))}
            </section>
          )}
          {dosEspacos.length > 0 && (
            <section className="leitor-secao" aria-label="Dos espaços" data-secao="espacos">
              <header className="leitor-secao-titulo">
                <h3>Dos espaços</h3>
              </header>
              <div role="list">{dosEspacos.map(linhaDeRaiz)}</div>
            </section>
          )}
          {suasPastas.length > 0 && (
            <section className="leitor-secao" aria-label="Suas pastas" data-secao="suas-pastas">
              <header className="leitor-secao-titulo">
                <h3>Suas pastas</h3>
              </header>
              <div role="list">{suasPastas.map(linhaDeRaiz)}</div>
            </section>
          )}
        </div>

        {raizAtual && (
          <div className="leitor-arvore-titulo" title={raizAtual}>
            <span>{rotuloDaRaiz({ caminho: raizAtual, fixada: suasPastas.some((r) => mesmaPasta(r.caminho, raizAtual)) })}</span>
          </div>
        )}
        <div className="leitor-arvore" role="tree">
          {raizAtual && carregandoArvore && <p className="leitor-vazio">Lendo a pasta…</p>}
          {erroDaArvore && <p className="leitor-vazio">{erroDaArvore}</p>}
          {raizAtual && !carregandoArvore && !erroDaArvore && arquivos.length === 0 && <p className="leitor-vazio">Nenhum arquivo .md nesta pasta.</p>}
          {buscando
            ? achados.length === 0
              ? !carregandoArvore && recentesVisiveis.length === 0 && <p className="leitor-vazio">Nada com esse nome.</p>
              : achados.map((caminho) => (
                  <button
                    key={caminho}
                    type="button"
                    className={`leitor-item leitor-arquivo leitor-achado ${caminho === ativoNaArvore ? 'ativo' : ''}`}
                    data-caminho={caminho}
                    title={caminho}
                    onClick={() => raizAtual && void abrir(raizAtual, caminhoAbsoluto(raizAtual, caminho))}
                  >
                    <FileText size={14} />
                    <span>{caminho.slice(caminho.lastIndexOf('/') + 1)}</span>
                    {caminho.includes('/') && <em>{caminho.slice(0, caminho.lastIndexOf('/'))}</em>}
                  </button>
                ))
            : raizAtual && (
                <Ramo
                  nos={arvore}
                  nivel={0}
                  abertas={abertas}
                  aberto={ativoNaArvore}
                  aoAlternar={alternarPasta}
                  aoAbrir={(caminho) => void abrir(raizAtual, caminhoAbsoluto(raizAtual, caminho))}
                />
              )}
          {cortado && <p className="leitor-vazio" data-cortado>Pasta grande: mostrei só uma parte. Busque pelo nome (Ctrl+F) para achar o resto.</p>}
        </div>
      </aside>

      <section className="leitor-leitura">
        <header className="leitor-topo">
          <button type="button" className="leitor-voltar" title="Voltar (Alt+←)" aria-label="Voltar" disabled={historico.length === 0} onClick={voltar}>
            <ArrowLeft size={16} />
          </button>
          <span className="leitor-titulo" title={doc?.caminho}>
            {nomeDoDoc ?? 'Leitor de Markdown'}
            {nomeDoDoc && pastaDoDoc && <em className="leitor-titulo-pasta"> · {pastaDoDoc}</em>}
          </span>
          {doc?.caminho && (
            <button type="button" className="leitor-voltar leitor-mais" title="Mais ações do arquivo" aria-label="Mais ações do arquivo" aria-haspopup="menu" onClick={abrirMenuDoArquivo}>
              <MoreHorizontal size={16} />
            </button>
          )}
        </header>
        {aviso && (
          <div className="leitor-aviso leitor-aviso-fechavel" role="status" data-tipo="aviso">
            <span className="leitor-aviso-texto">{aviso.texto}</span>
            {aviso.pasta && (
              <button type="button" className="leitor-botao leitor-aviso-acao" data-acao="adicionar-pasta" title={aviso.pasta} onClick={() => void adicionarPasta(aviso.pasta, aviso.link)}>
                <FolderPlus size={14} />
                {/* só o nome encolhe (reticências dentro das aspas); o resto do rótulo fica inteiro */}
                <span className="leitor-aviso-acao-texto">
                  <span>Adicionar a pasta &quot;</span>
                  <span className="leitor-aviso-acao-nome">{nomeDaPasta(aviso.pasta)}</span>
                  <span>&quot;…</span>
                </span>
              </button>
            )}
            <button type="button" className="leitor-voltar" title="Fechar o aviso (Esc)" aria-label="Fechar o aviso" onClick={() => setAviso(null)}>
              <X size={14} />
            </button>
          </div>
        )}
        <div className="leitor-corpo" ref={corpo}>
          {!doc && (
            <div className="leitor-boas-vindas">
              <p className="leitor-vazio leitor-vazio-grande">Abra um arquivo .md (Ctrl+O), arraste um para cá ou escolha um na lista.</p>
              <BotoesDeAbrir grande aoAbrirArquivo={() => void abrirPeloSeletor()} aoAdicionarPasta={() => void adicionarPasta()} />
            </div>
          )}
          {doc?.erro && (
            <div className="leitor-aviso" role="status" data-tipo="erro">
              Não consegui mostrar este arquivo: {doc.erro}
            </div>
          )}
          {doc?.grande && (
            <div className="leitor-aviso" role="status" data-tipo="grande">
              Este arquivo tem {Math.round(doc.tamanho / KB)} KB, mais que o limite de 400 KB do Leitor. Não mostrei o conteúdo.
            </div>
          )}
          {doc && !doc.erro && !doc.grande && (
            <article
              className="md-corpo"
              data-arquivo={nomeDoDoc}
              onClick={aoClicarNoTexto}
              onKeyDown={aoTeclarNoTexto}
              dangerouslySetInnerHTML={{ __html: doc.html }}
            />
          )}
        </div>
      </section>

      {arrastando && (
        <div className="leitor-soltar" data-soltar aria-hidden="true">
          <FileText size={28} />
          <strong>Solte aqui</strong>
          <span>Um arquivo .md abre. Uma pasta entra em “Suas pastas”.</span>
        </div>
      )}
    </div>
  )
}
