// Markdown -> HTML do Leitor. Parte pura (sem DOM, sem Electron), para a prova rodar no Node.
// Segurança em camadas: HTML cru do arquivo vira texto (`html: false`); só passa link http(s), mailto, âncora
// `#` e caminho relativo; e nenhum link sai com `href` para fora: o clique é tratado pelo app a partir de
// `data-externo` (abrir no navegador) e `data-md` (abrir outro .md no próprio Leitor). A CSP do renderer é a
// segunda camada.
import MarkdownIt from 'markdown-it'
// Node executa as provas TypeScript diretamente e precisa da extensão neste import.
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { escaparHtml, linguaDe } from './realce.ts'
// @ts-expect-error TS ainda exige allowImportingTsExtensions para esse modo de execução do Node.
import { partirTexto } from './linksDoTexto.ts'

/** Realça um bloco de código: devolve o HTML já escapado e colorido, ou null para sair só escapado. */
export type Realcador = (codigo: string, lingua: string) => string | null

export interface OpcoesMarkdown {
  /** Realce de sintaxe dos blocos de código. Fica de fora da parte pura porque o highlight.js mora no renderer. */
  realcar?: Realcador
  /** Quebra de linha simples vira quebra de linha (`<br>`). Só o kanban pede (1.9.11): a descrição em 3 linhas. */
  quebras?: boolean
  /**
   * `'kanban'` (1.9.12): o texto da tarefa ganha links. http(s) solto vira `data-externo`; caminho (no texto ou no
   * `código`) vira `data-arquivo`, e link relativo para .md também. Nada sai com `href`; quem confere o caminho é o
   * principal (`ApiKanban.abrirCaminho`). O Leitor não passa isto e não muda.
   */
  links?: 'kanban'
}

const TEM_ESQUEMA = /^[a-z][a-z0-9+.-]*:/i
const EXTENSAO_MD = /\.(md|markdown)$/i

type TipoLink = { tipo: 'externo'; valor: string } | { tipo: 'md'; valor: string } | { tipo: 'ancora'; valor: string } | { tipo: 'nenhum' }

function classificarLink(href: string): TipoLink {
  const url = href.trim()
  if (!url) return { tipo: 'nenhum' }
  if (url.startsWith('#')) return { tipo: 'ancora', valor: url }
  if (url.startsWith('//')) return { tipo: 'nenhum' }
  if (TEM_ESQUEMA.test(url)) {
    return /^(https?|mailto):/i.test(url) ? { tipo: 'externo', valor: url } : { tipo: 'nenhum' }
  }
  // Relativo: só interessa o que aponta para outro .md (o resto não tem para onde ir dentro do Leitor).
  const caminho = url.split('#')[0].split('?')[0]
  // Decodifica primeiro e só então valida (o decode pode revelar `\\`, `C:` ou `//`). O valor entregue é o da
  // PRIMEIRA decodificação; as seguintes só espiam: se `%255C` virasse caminho perigoso numa segunda leitura,
  // é link morto.
  let decodificado: string
  try {
    decodificado = decodeURIComponent(caminho)
  } catch {
    return { tipo: 'nenhum' } // percent-encoding quebrado: link morto
  }
  let espia = decodificado
  for (let etapa = 0; etapa < 4; etapa++) {
    if (!caminhoRelativoSeguro(espia)) return { tipo: 'nenhum' }
    let proximo: string
    try {
      proximo = decodeURIComponent(espia)
    } catch {
      break // `%` solto no nome (ex.: `100%.md`): não há nova leitura possível
    }
    if (proximo === espia) break
    espia = proximo
  }
  return EXTENSAO_MD.test(decodificado) ? { tipo: 'md', valor: decodificado } : { tipo: 'nenhum' }
}

/** Relativo de verdade: sem absoluto, UNC, letra de disco, esquema, `//`, `\` nem caracteres de controle. `../` passa. */
function caminhoRelativoSeguro(c: string): boolean {
  if (!c) return false
  if (c.startsWith('/') || c.includes('\\')) return false // absoluto, `//`, UNC e barra invertida
  if (TEM_ESQUEMA.test(c)) return false // `C:`, `file:`, qualquer esquema
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(c)) return false
  return true
}

/** (kanban) href sem esquema, sem `//` e sem âncora: um caminho (relativo ou absoluto) já decodificado; senão null. */
function caminhoDoHref(href: string): string | null {
  const url = href.trim().split('#')[0].split('?')[0]
  if (!url || url.startsWith('//') || /^[a-z][a-z0-9+.-]+:/i.test(url)) return null
  try {
    const d = decodeURIComponent(url)
    // eslint-disable-next-line no-control-regex
    return /[\u0000-\u001f\u007f]/.test(d) ? null : d
  } catch {
    return null
  }
}

function criarLeitor(opcoes: OpcoesMarkdown): InstanceType<typeof MarkdownIt> {
  const md = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: !!opcoes.quebras })
  const doKanban = opcoes.links === 'kanban'
  // Dupla trava: mesmo que a regra de link mude, a validação da própria lib só aceita estes esquemas.
  md.validateLink = (url) => {
    const u = url.trim()
    return !TEM_ESQUEMA.test(u) || /^(https?|mailto):/i.test(u)
  }

  md.renderer.rules.link_open = (tokens, i) => {
    const arquivo = tokens[i].attrGet('data-arquivo')
    if (arquivo !== null) return `<a class="md-link" data-arquivo="${md.utils.escapeHtml(String(arquivo))}" role="link" tabindex="0">`
    const href = String(tokens[i].attrGet('href') ?? '')
    const alvo = classificarLink(href)
    if (doKanban) {
      // `[x](docs/a.md)`, `[x](app/src/a.ts)`, `[x](/abs/a.md)`: o principal confere tudo (dentro da pasta, só revela o que não é .md)
      const valor = alvo.tipo === 'md' ? alvo.valor : alvo.tipo === 'nenhum' ? caminhoDoHref(href) : null
      if (valor) return `<a class="md-link" data-arquivo="${md.utils.escapeHtml(valor)}" role="link" tabindex="0">`
    }
    switch (alvo.tipo) {
      case 'externo':
        return `<a class="md-link" data-externo="${md.utils.escapeHtml(alvo.valor)}" role="link" tabindex="0">`
      case 'md':
        return `<a class="md-link" data-md="${md.utils.escapeHtml(alvo.valor)}" role="link" tabindex="0">`
      case 'ancora':
        return `<a class="md-link" href="${md.utils.escapeHtml(alvo.valor)}">`
      default:
        return '<a class="md-link md-link-morto">'
    }
  }

  // Imagem: a CSP não deixa carregar imagem de fora e o caminho relativo não resolve no Leitor; vira o texto.
  md.renderer.rules.image = (tokens, i, _o, _e, self) => {
    const alt = self.renderInlineAsText(tokens[i].children ?? [], md.options, {})
    return `<span class="md-imagem">${escaparHtml(alt || 'imagem')}</span>`
  }

  md.renderer.rules.fence = (tokens, i) => {
    const t = tokens[i]
    const info = t.info.trim().split(/\s+/)[0] ?? ''
    // Só nomes de língua conhecidos entram na classe; o resto do texto da cerca não chega ao HTML.
    const lingua = info ? linguaDe(`x.${info.toLowerCase()}`) : null
    let corpo: string | null = null
    if (lingua && opcoes.realcar) {
      try {
        corpo = opcoes.realcar(t.content, lingua)
      } catch {
        corpo = null
      }
    }
    const classe = lingua ? ` language-${lingua}` : ''
    return `<pre class="md-codigo"><code class="hljs${classe}">${corpo ?? escaparHtml(t.content)}</code></pre>\n`
  }
  md.renderer.rules.code_block = (tokens, i) =>
    `<pre class="md-codigo"><code class="hljs">${escaparHtml(tokens[i].content)}</code></pre>\n`

  // A tabela vai dentro de uma caixa que rola de lado, para não estourar o visor.
  md.renderer.rules.table_open = () => '<div class="md-tabela"><table>\n'
  md.renderer.rules.table_close = () => '</table></div>\n'

  if (doKanban) {
    // 1.9.17 SA1/SA2: o `[rótulo](C:\…)` sai do texto CRU antes do inline (o escape do markdown comeria a barra antes de `_`, e um
    // rótulo com ênfase partiria as fichas). Vira um link comum para `#ork-disco-N`; depois do inline o N vira o caminho certo.
    md.core.ruler.before('inline', 'discos_antes', discosAntes)
    md.core.ruler.push('discos_depois', discosDepois)
    md.core.ruler.push('links_do_kanban', linksDoKanban)
  }
  return md
}

type Estado = Parameters<Parameters<InstanceType<typeof MarkdownIt>['core']['ruler']['push']>[1]>[0]
type Ficha = Estado['tokens'][number]

/** `[rótulo](C:\\caminho (com parênteses))` ou `[rótulo](<C:\\caminho>)`: disco + barra no destino. */
const LINK_COM_DISCO = /\[([^\]\n]+)\]\((?:<([A-Za-z]:[\\/][^>\n]*)>|([A-Za-z]:[\\/](?:[^()\n]|\([^()\n]*\))*))\)/g

const DISCO_OU_CODIGO = new RegExp('(`+)[\\s\\S]*?\\1|' + LINK_COM_DISCO.source, 'g')

/** Antes do inline: troca o destino de cada `[rótulo](C:\…)` (fora de `código`) por `#ork-disco-N` e guarda o caminho em `env`. */
function discosAntes(estado: Estado): void {
  const guardados: string[] = []
  // marca que o texto não consegue forjar: um sufixo novo a cada renderização
  const ficha = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10)
  for (const bloco of estado.tokens) {
    if (bloco.type !== 'inline') continue
    bloco.content = bloco.content.replace(DISCO_OU_CODIGO, (todo: string, _crase: string | undefined, rotulo: string | undefined, angulado: string | undefined, solto: string | undefined, posicao: number, inteiro: string) => {
      if (rotulo === undefined) return todo // era um trecho de código
      let barras = 0
      while (posicao - barras - 1 >= 0 && inteiro[posicao - barras - 1] === '\\') barras++
      if (barras % 2 === 1) return todo // `\[` escapado: o colchete é literal, não é link
      guardados.push(angulado ?? solto ?? '')
      return `[${rotulo}](#ork-disco-${ficha}-${guardados.length - 1})`
    })
  }
  Object.assign(estado.env as object, { discos: guardados, fichaDisco: ficha })
}

/** Depois do inline: o link `#ork-disco-N` vira `data-arquivo` com o caminho guardado (sem `href`). */
function discosDepois(estado: Estado): void {
  const { discos: guardados, fichaDisco } = estado.env as { discos?: string[]; fichaDisco?: string }
  if (!guardados?.length || !fichaDisco) return
  const marca = new RegExp(`^#ork-disco-${fichaDisco}-(\\d+)$`)
  for (const bloco of estado.tokens) {
    for (const t of bloco.children ?? []) {
      if (t.type !== 'link_open') continue
      const m = marca.exec(String(t.attrGet('href') ?? ''))
      const caminho = m ? guardados[Number(m[1])] : undefined
      if (caminho !== undefined) t.attrs = [['data-arquivo', caminho]]
    }
  }
}

type PedacoLink = { tipo: string; texto: string; url?: string; caminho?: string }

/** Depois do inline: acha http(s) e caminhos nos trechos de texto e no código em linha (fora de links que já existem). */
function linksDoKanban(estado: Estado): void {
  const Token = estado.Token
  const abrir = (nome: string, valor: string): Ficha => {
    const t = new Token('link_open', 'a', 1)
    t.attrs = [[nome, valor]]
    return t
  }
  const texto = (conteudo: string): Ficha => {
    const t = new Token('text', '', 0)
    t.content = conteudo
    return t
  }
  for (const bloco of estado.tokens) {
    if (bloco.type !== 'inline' || !bloco.children) continue
    const novos: Ficha[] = []
    let dentroDeLink = 0
    for (const t of bloco.children) {
      if (t.type === 'link_open') dentroDeLink++
      else if (t.type === 'link_close') dentroDeLink--
      if (dentroDeLink > 0 || (t.type !== 'text' && t.type !== 'code_inline')) {
        novos.push(t)
        continue
      }
      if (t.type === 'code_inline') {
        // o código inteiro tem de ser UM caminho (`git diff a/b.ts` não vira link)
        const partes = partirTexto('`' + t.content + '`') as PedacoLink[]
        const achado = partes.length === 3 && partes[1].tipo === 'caminho' ? partes[1].caminho : undefined
        if (achado === undefined) novos.push(t)
        else novos.push(abrir('data-arquivo', achado), t, new Token('link_close', 'a', -1))
        continue
      }
      // `[rótulo](C:\\…)`: o markdown-it não aceita disco como destino; o rótulo vira o link (caminho completo) e some o `[](…)`
      const porTrecho = (de: number, ate: number): void => {
        if (ate <= de) return
        for (const p of partirTexto(t.content.slice(de, ate)) as PedacoLink[]) {
          if (p.tipo === 'texto') novos.push(texto(p.texto))
          else novos.push(abrir(p.tipo === 'externo' ? 'href' : 'data-arquivo', p.url ?? p.caminho ?? ''), texto(p.texto), new Token('link_close', 'a', -1))
        }
      }
      porTrecho(0, t.content.length)
    }
    bloco.children = novos
  }
}

const leitorPadrao = criarLeitor({})
const leitorComQuebras = criarLeitor({ quebras: true })
const leitorDoKanban = criarLeitor({ quebras: true, links: 'kanban' })

/** Renderiza o Markdown em HTML seguro. Sem `opcoes.realcar`, blocos de código saem só escapados. */
export function renderizarMarkdown(texto: string, opcoes: OpcoesMarkdown = {}): string {
  return leitorPara(opcoes).render(texto)
}

// Com `realcar` (o chat) o leitor era montado a cada chamada (+65% medido em 800 falas): guarda um por realcador e combinação de opções.
const leitoresComRealce = new WeakMap<Realcador, Map<string, ReturnType<typeof criarLeitor>>>()

function leitorPara(opcoes: OpcoesMarkdown): ReturnType<typeof criarLeitor> {
  if (opcoes.realcar) {
    let porOpcoes = leitoresComRealce.get(opcoes.realcar)
    if (!porOpcoes) leitoresComRealce.set(opcoes.realcar, (porOpcoes = new Map()))
    const chave = `${opcoes.quebras ? 'q' : ''}${opcoes.links ?? ''}`
    let leitor = porOpcoes.get(chave)
    if (!leitor) porOpcoes.set(chave, (leitor = criarLeitor(opcoes)))
    return leitor
  }
  if (opcoes.links && !opcoes.quebras) return criarLeitor(opcoes)
  return opcoes.links ? leitorDoKanban : opcoes.quebras ? leitorComQuebras : leitorPadrao
}
