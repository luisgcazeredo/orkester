import type { ItemDoTime, LinhaDoRegistro } from '../shared/linhaDoTime'

interface MembrosDaLinha { ids: Set<string>; nomes: Set<string> }

function membrosDoRegistro(raiz: string, linhas: readonly LinhaDoRegistro[], vivos: ReadonlyMap<string, string>, iniciais: ReadonlySet<string> = new Set()): MembrosDaLinha {
  const nomes = new Map<string, string>()
  for (const [id, nome] of vivos) if (!nomes.has(nome)) nomes.set(nome, id)
  const idDe = (id: string | null | undefined, nome: string | null) => id ?? (nome ? nomes.get(nome) ?? null : null)
  const time = new Set<string>([raiz, ...iniciais])
  const nomesDoTime = new Set<string>([vivos.get(raiz) ?? ''])
  for (let mudou = true; mudou;) {
    mudou = false
    for (const linha of linhas) {
      if (linha.comando !== 'abrir') continue
      const deId = linha.deId ?? null
      const paraId = idDe(linha.paraId, linha.para)
      if (deId && paraId && time.has(deId) && !time.has(paraId)) { time.add(paraId); nomesDoTime.add(linha.para ?? ''); mudou = true }
      if (!linha.deId && linha.para && nomesDoTime.has(linha.de)) {
        if (paraId && !time.has(paraId)) { time.add(paraId); mudou = true }
        if (!nomesDoTime.has(linha.para)) { nomesDoTime.add(linha.para); mudou = true }
      }
    }
  }
  return { ids: time, nomes: nomesDoTime }
}

export function itensDaLinhaPuros(raiz: string, linhas: readonly LinhaDoRegistro[], comentarios: readonly ItemDoTime[], vivos: ReadonlyMap<string, string>, desde?: string, iniciais?: ReadonlySet<string>): ItemDoTime[] {
  const nomes = new Map<string, string>()
  for (const [id, nome] of vivos) if (!nomes.has(nome)) nomes.set(nome, id)
  const idDe = (id: string | null | undefined, nome: string | null): string | null => id ?? (nome ? nomes.get(nome) ?? null : null)
  const membros = membrosDoRegistro(raiz, linhas, vivos, iniciais)
  const pertence = (id: string | null, nome: string) => !!id ? membros.ids.has(id) : membros.nomes.has(nome)
  const aprovacao = new Map<string, 'aprovada' | 'recusada'>()
  for (const linha of linhas) if (linha.pedido && linha.comando === 'aprovacao-aprovada') aprovacao.set(linha.pedido, 'aprovada')
  for (const linha of linhas) if (linha.pedido && linha.comando === 'aprovacao-recusada') aprovacao.set(linha.pedido, 'recusada')
  // 1.9.15 (#408, U6): a linha da ação (`Abriu Filho-A`) NÃO leva o `pedido` no registro; só a decisão leva. Sem casar as duas, a
  // ação aprovada saía sem o "✓ você aprovou" e a decisão avulsa ficava como uma 2ª linha ("Pediu abrir · abrir shell…").
  // Casa a decisão com a PRIMEIRA ação seguinte do mesmo autor e do mesmo verbo (o 1º trecho do texto da decisão), até 2 min depois.
  // 1.9.16 (#412): a ação liberada pelo portão agora grava o `pedido` dela; o casamento é por id. A heurística abaixo fica só
  // para a linha ANTIGA (sem id) e só para a decisão cuja ação não trouxe o id.
  const casadas = new Map<LinhaDoRegistro, string>()
  const comAcaoPorId = new Set<string>()
  for (const l of linhas) if (l.pedido && l.comando !== 'aprovacao-aprovada' && l.comando !== 'aprovacao-recusada') comAcaoPorId.add(l.pedido)
  for (const d of linhas) {
    if (d.comando !== 'aprovacao-aprovada') continue
    if (d.pedido && comAcaoPorId.has(d.pedido)) continue
    const verbo = d.texto.split(' · ')[0]
    const hora = Date.parse(d.quando)
    const autor = d.deId ?? d.de
    const alvo = linhas.find((a) => {
      if (a === d || a.pedido || casadas.has(a) || a.comando !== verbo) return false
      const dt = Date.parse(a.quando) - hora
      return dt >= 0 && dt <= 120_000 && (a.deId ?? a.de) === autor
    })
    if (alvo && d.pedido) casadas.set(alvo, d.pedido)
  }
  const fora = /^(caixa-|teclas\b|limpar\b|primeiro-pedido-|rotina\b)/
  const itens = linhas.flatMap((linha): ItemDoTime[] => {
    if (desde && linha.quando <= desde) return []
    if (fora.test(linha.comando)) return []
    const deId = idDe(linha.deId, linha.de)
    const paraId = idDe(linha.paraId, linha.para)
    if (!pertence(deId, linha.de)) return []
    const base = { id: `${linha.quando}:${deId ?? linha.de}:${linha.comando}:${linha.tarefa ?? ''}:${linha.texto.slice(0, 80)}`, em: linha.quando, deId, deNome: linha.de, paraId, paraNome: linha.para, ...(linha.tarefa ? { tarefa: linha.tarefa } : {}) }
    // #408: o id do pedido vai ao item (a decisão leva o dela; a ação, o seu ou o da decisão que casou com ela): a janela esconde só a decisão que casou
    const pedido = linha.pedido ?? casadas.get(linha)
    if (linha.comando === 'aprovacao-aprovada' || linha.comando === 'aprovacao-recusada') {
      return [{ ...base, tipo: 'acao', texto: linha.texto, comando: linha.comando, aprovacao: linha.comando === 'aprovacao-aprovada' ? 'aprovada' : 'recusada', ...(pedido ? { pedido } : {}) }]
    }
    if (linha.comando === 'pedir') return [{ ...base, tipo: 'recado', texto: linha.texto, ...(paraId === raiz ? { naConversaDaRaiz: true as const } : {}) }]
    if (linha.comando === 'entregar') return [{ ...base, tipo: 'entrega', texto: linha.texto, ...(paraId === raiz ? { naConversaDaRaiz: true as const } : {}) }]
    if (['abrir', 'fechar', 'passar', 'sair', 'motor', 'kanban criar', 'kanban mover'].includes(linha.comando)) {
      const texto = linha.comando === 'kanban criar' ? `Criou #${linha.tarefa ?? ''} ${linha.texto}`.trim()
        : linha.comando === 'kanban mover' ? `Moveu #${linha.tarefa ?? ''} ${linha.texto}`.trim()
        : linha.comando === 'abrir' ? `Abriu ${linha.para ?? linha.texto}`
        : linha.comando === 'fechar' ? `Fechou ${linha.para ?? linha.texto}`
        : linha.comando === 'passar' ? `Passou o papel a ${linha.para ?? linha.texto}`
        : linha.comando === 'motor' ? `Trocou o motor de ${linha.para ?? linha.de}`
        : linha.comando === 'sair' ? `Saiu ${linha.para ?? linha.de}` : linha.texto || linha.comando
      return [{ ...base, tipo: 'acao', texto, comando: linha.comando, ...(linha.pedido && aprovacao.get(linha.pedido) ? { aprovacao: aprovacao.get(linha.pedido)! } : casadas.has(linha) ? { aprovacao: 'aprovada' as const } : {}), ...(pedido ? { pedido } : {}) }]
    }
    return []
  })
  return [...itens, ...comentarios.filter((item) => (!desde || item.em > desde) && (item.deId === null || pertence(item.deId, item.deNome)))].sort((a, b) => a.em.localeCompare(b.em) || a.id.localeCompare(b.id))
}

export { membrosDoRegistro }
