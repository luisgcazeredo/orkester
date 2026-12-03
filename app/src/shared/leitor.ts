// O que o Leitor de Markdown pode ler: as pastas do quadro, as pastas que o usuário adicionou ("Suas pastas") e os
// arquivos soltos que ele abriu (Recentes). Puro de propósito (sem `node:`): a regra roda no processo principal e
// nas provas, e o caminho da pasta do usuário e o acesso ao disco chegam de fora.
//
// Regra (1.9.9): o Leitor só lê o que o usuário escolheu de forma explícita. Toda concessão nasce no main (seletor do
// sistema, arrastar, "Abrir com"); pelas preferências o renderer só consegue TIRAR item ({@link leitorSoTira}).
// As pastas do explorador seguem a regra antiga ({@link pastaFixavel}: a pasta do usuário inteira não vale).
import type { LeitorPreferencias } from './modelo.ts'

export const MAX_PASTAS_DO_LEITOR = 20
export const MAX_RECENTES_DO_LEITOR = 15
const MAX_CAMINHO = 1024

export const RECUSA_DISCO = 'Escolha uma pasta dentro do disco, não o disco inteiro.'
export const RECUSA_REDE = 'Pasta de rede não entra na lista. Abra o arquivo direto (Abrir arquivo…).'
export const RECUSA_PASTA = 'Essa pasta não existe ou não dá para ler.'
export const RECUSA_TETO_PASTAS = `O Leitor guarda até ${MAX_PASTAS_DO_LEITOR} pastas. Tire uma antes de adicionar outra.`
export const RECUSA_SO_MD = 'O Leitor abre só arquivos .md.'

/**
 * Barras iguais, sem barra no fim (menos na raiz), sem diferença de maiúsculas: só para comparar. Com `exato`, a caixa
 * conta (#239-6, 1.9.10): caminhos que vêm de `realpathSync.native` têm a caixa do disco, e numa pasta que diferencia
 * maiúsculas `x.md` e `X.md` são arquivos diferentes.
 */
function chave(caminho: string, exato = false): string {
  const barras = caminho.trim().replace(/\\/g, '/').replace(/\/+/g, '/')
  const raiz = /^[a-z]:\/$/i.test(barras) || barras === '/'
  const sem = raiz ? barras : barras.replace(/\/$/, '')
  const k = exato ? sem : sem.toLowerCase()
  // UNC: as duas barras do começo contam (`//srv/x` não é `/srv/x`)
  return /^[\\/]{2}[^\\/]/.test(caminho.trim()) ? `/${k}` : k
}

/** `alvo` é `pasta` ou está abaixo dela, só pelo texto. */
function debaixoDe(pasta: string, alvo: string, exato = false): boolean {
  const p = chave(pasta, exato)
  const a = chave(alvo, exato)
  return a === p || a.startsWith(p.endsWith('/') ? p : `${p}/`)
}

/** A pasta de um caminho, só pelo texto (`C:\a\b.md` → `C:\a`; `C:\b.md` → `C:\`). */
export function pastaDe(caminho: string): string {
  const fim = Math.max(caminho.lastIndexOf('\\'), caminho.lastIndexOf('/'))
  if (fim < 0) return ''
  const pasta = caminho.slice(0, fim)
  return /^[a-z]:$/i.test(pasta) || pasta === '' ? caminho.slice(0, fim + 1) : pasta
}

/** O caminho da pasta do usuário é de Windows? Daí se tira a plataforma sem importar `node:os`. */
function ehWindows(casa: string): boolean {
  return /^[a-z]:[\\/]/i.test(casa.trim())
}

/** Raiz de disco: `C:\`, `C:`, `/`, `\`. */
function raizDeDisco(caminho: string): boolean {
  return /^[a-z]:\/?$/.test(chave(caminho)) || chave(caminho) === '/'
}

/** Rede ou prefixo de dispositivo: `\\srv\x`, `\\?\C:\`, `\\.\x`, `\\localhost\c$`, `//srv/x`. */
function deRedeOuDispositivo(caminho: string): boolean {
  return /^[\\/]{2}/.test(caminho)
}

/** Prefixo de dispositivo (`\\?\`, `\\.\`): nunca vale, nem para arquivo. */
function deDispositivo(caminho: string): boolean {
  return /^[\\/]{2}[?.][\\/]/.test(caminho)
}

/** Segmentos de um caminho: sem `.`/`..`, e no Windows sem `:<>"|?*` e sem ponto ou espaço no fim. */
function segmentosLimpos(resto: string, windows: boolean): boolean {
  for (const seg of resto.split(/[\\/]/)) {
    if (seg === '.' || seg === '..') return false
    if (windows && seg !== '' && (/[:<>"|?*]/.test(seg) || /[. ]$/.test(seg))) return false
  }
  return true
}

/** Texto aceitável como caminho: string, aparada, sem controle, de tamanho razoável. */
function textoDeCaminho(caminho: unknown): caminho is string {
  return (
    typeof caminho === 'string' &&
    caminho.length > 0 &&
    caminho.length <= MAX_CAMINHO &&
    caminho === caminho.trim() &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f]/.test(caminho)
  )
}

/**
 * Caminho absoluto e limpo, só pelo texto: sem rede/UNC/`\\?\`/`\\.\`, sem `\x` (relativo ao disco atual), sem `:`
 * fora da letra do disco e sem segmento `.`, `..` ou terminado em ponto ou espaço (o Windows os apaga e o caminho
 * vira outro).
 */
function caminhoLimpo(caminho: unknown, pastaDoUsuario: string): caminho is string {
  if (!textoDeCaminho(caminho) || deRedeOuDispositivo(caminho)) return false
  const windows = ehWindows(pastaDoUsuario)
  const comLetra = /^[a-z]:[\\/]/i.test(caminho)
  if (windows ? !comLetra : !caminho.startsWith('/')) return false
  return segmentosLimpos(caminho.slice(comLetra ? 3 : 1), windows)
}

// ---- pastas do explorador (regra antiga, sem mudança) ----

/**
 * Primeira barreira das pastas do **explorador**, só pelo texto (a segunda é {@link pastaFixavelReal}, pelo caminho
 * real): caminho limpo, sem a raiz do disco e sem a pasta do usuário inteira (uma subpasta dela vale).
 */
export function pastaFixavel(caminho: unknown, pastaDoUsuario: string): caminho is string {
  if (!caminhoLimpo(caminho, pastaDoUsuario) || raizDeDisco(caminho)) return false
  return !(pastaDoUsuario && chave(caminho) === chave(pastaDoUsuario))
}

/**
 * Segunda barreira, pelo caminho **real** (atalho, junção e `C:\.` já resolvidos). `real` é o caminho depois do
 * `realpath`; `casaReal` é o da pasta do usuário, também resolvido. Recusa raiz de disco, rede, a casa e **qualquer
 * ancestral dela** (`C:\Users` daria a casa dos outros usuários).
 */
export function pastaRealFixavel(real: string, casaReal: string): boolean {
  if (typeof real !== 'string' || real.length === 0 || deRedeOuDispositivo(real) || raizDeDisco(real)) return false
  const r = chave(real)
  const casa = chave(casaReal)
  return !(casa && (r === casa || casa.startsWith(`${r}/`)))
}

/** Devolve o caminho real da pasta; `null` se não existe ou não é pasta. Quem chama injeta `realpath` + `stat`. */
export type ResolverPasta = (caminho: string) => string | null

/**
 * A pasta do explorador pode ser fixada de verdade? Passa pela primeira barreira (texto) e depois pela segunda
 * (caminho real). Devolve o caminho real, ou `null` se recusada. Pura: o acesso ao disco chega por `resolver`.
 */
export function pastaFixavelReal(caminho: unknown, pastaDoUsuario: string, resolver: ResolverPasta): string | null {
  if (!pastaFixavel(caminho, pastaDoUsuario)) return null
  const real = resolver(caminho)
  if (real === null) return null
  return pastaRealFixavel(real, resolver(pastaDoUsuario) ?? pastaDoUsuario) ? real : null
}

// ---- pastas do Leitor ("Suas pastas") ----

/**
 * Pasta do Leitor, pelo texto: caminho limpo. A pasta do usuário inteira vale (1.9.9), e a pasta ampla (raiz do disco,
 * acima da casa) também, depois da confirmação do main ({@link pastaAmpla}): pelas preferências a janela só tira.
 */
export function pastaDoLeitor(caminho: unknown, pastaDoUsuario: string): caminho is string {
  return caminhoLimpo(caminho, pastaDoUsuario)
}

// ---- pasta ampla (1.9.9, achado 4: decisão do Luís) ----

/** Pasta ampla: a raiz de um disco, a pasta das casas de todos os usuários (`C:\Users`) ou outra acima da casa. */
export type PastaAmpla = 'disco' | 'usuarios' | 'acimaDaCasa'

/**
 * A pasta (caminho **real**) é ampla? Não se recusa (o Orkester é generalista: o usuário pode querer o `C:\`), mas o
 * main pergunta antes, num diálogo nativo que a janela não tem como pular. Rede não entra aqui (é outra regra).
 */
export function pastaAmpla(real: string, casaReal: string): PastaAmpla | null {
  if (typeof real !== 'string' || real.length === 0) return null
  // `\\?\C:\` é o disco C: inteiro: classifica sem o prefixo (antes escapava da pergunta por "parecer" rede)
  const local = semPrefixoDeDispositivo(real)
  if (deRedeOuDispositivo(local)) return null
  if (raizDeDisco(local)) return 'disco'
  const r = chave(local)
  const casa = chave(casaReal)
  if (!casa || !casa.startsWith(`${r}/`)) return null
  return chave(pastaDe(casaReal.replace(/[\\/]+$/, ''))) === r ? 'usuarios' : 'acimaDaCasa'
}

/**
 * Para que a pasta ampla vai servir (a confirmação vale por pasta E uso, até o app fechar):
 * - 'leitor': "Suas pastas" do Leitor, que só lê .md;
 * - 'espaco': o quadro (pasta do espaço, cartão de pasta, pasta de terminal, seletor de pasta do quadro), que vira
 *   raiz de leitura do visor de código e de **abrir** arquivo.
 */
export type UsoDaPastaAmpla = 'leitor' | 'espaco'

/** Caminho de rede ou de dispositivo (`\\srv\x`, `//srv/x`, `\\?\C:\`)? Quem recebe caminho da janela recusa antes do disco. */
export function caminhoDeRede(caminho: unknown): boolean {
  return typeof caminho === 'string' && deRedeOuDispositivo(caminho)
}

/**
 * C-d1 da 1.9.9 (regra do Luís: nada é enxergado sem permissão): a pasta de um cartão está na rede? Devolve o caminho
 * para mostrar (`\\host\x`) ou `null` se é local. Só pelo texto, sem tocar o disco nem a rede. Pega o UNC comum
 * (`\\host\x`, `//host/x`), as formas de dispositivo (`\\?\UNC\host\x`, `\\.\UNC\…`, `\??\UNC\…`) e qualquer outro
 * prefixo de dispositivo que não seja uma letra de disco (`\\?\GLOBALROOT\Device\Mup\…` também chega à rede).
 * `\\?\C:\…` e `\??\C:\…` são locais: `null`.
 */
export function pastaDeRede(caminho: unknown): string | null {
  if (typeof caminho !== 'string') return null
  const prefixo = /^(?:[\\/]{2}[?.][\\/]|[\\/]\?\?[\\/])/.exec(caminho)
  if (prefixo) {
    const resto = caminho.slice(prefixo[0].length)
    if (/^[a-z]:([\\/]|$)/i.test(resto)) return null
    const unc = /^unc[\\/]+(.*)$/i.exec(resto)
    return unc ? `\\\\${unc[1].replace(/\//g, '\\')}` : caminho
  }
  return /^[\\/]{2}/.test(caminho) ? caminho.replace(/\//g, '\\') : null
}

/**
 * O caminho local escrito com prefixo de dispositivo (`\\?\C:\x`, `\\.\C:\x`, `\??\C:\x`, `//?/C:/x`) sem o prefixo
 * (`C:\x`; `\\?\C:` vira `C:\`), para classificar e resolver como o caminho de sempre. Só pelo texto. Qualquer outra
 * coisa (rede, `\\?\UNC\…`, `\\.\pipe\…`, caminho comum) volta como veio.
 */
export function semPrefixoDeDispositivo(caminho: string): string {
  const m = /^(?:[\\/]{2}[?.][\\/]|[\\/]\?\?[\\/])([a-z]:)([\\/].*)?$/i.exec(caminho)
  return m ? `${m[1]}${m[2] ? m[2].replace(/\//g, '\\') : '\\'}` : caminho
}

/**
 * C-d1: um caminho de rede vindo da janela só pode ir ao disco (`realpath`) se, pelo texto, fica dentro de uma raiz de
 * rede do quadro (e uma raiz de rede só entra no quadro confirmada). Fora disso, nem tocar: só olhar o caminho já
 * conectaria ao outro computador e mandaria o hash NTLM. true = recusar sem tocar; caminho local: false (segue a regra
 * de sempre, pelo caminho real).
 */
export function redeForaDasRaizes(caminho: unknown, raizes: readonly unknown[]): boolean {
  const chaveDeRede = (c: unknown): string | null => pastaDeRede(c)?.replace(/\\+$/, '').toLowerCase() ?? null
  const alvo = chaveDeRede(caminho)
  if (!alvo) return false
  return !raizes.some((raiz) => {
    const r = chaveDeRede(raiz)
    return r !== null && (alvo === r || alvo.startsWith(`${r}\\`))
  })
}

/** O texto da confirmação da pasta de rede (o main mostra com [Usar esta pasta] [Cancelar], Cancelar como padrão). */
export function perguntaDaPastaDeRede(mostrar: string): string {
  return `Essa pasta está na rede (${mostrar}). O Orkester vai se conectar a esse computador para ler o que está nela. Usar mesmo assim?`
}

/**
 * C-p3: onde o seletor de "Adicionar pasta ao Leitor" começa. Só um caminho limpo ({@link pastaDoLeitor}): nada de
 * rede nem de dispositivo (`\??\UNC\host\x` é absoluto e o Win32 aceita como está), senão o seletor conectaria antes
 * de o usuário escolher. Fora disso, `undefined` (o seletor abre no lugar de sempre).
 */
export function inicioDoSeletor(sugestao: unknown, pastaDoUsuario: string): string | undefined {
  return pastaDoLeitor(sugestao, pastaDoUsuario) ? sugestao : undefined
}

/** O texto da confirmação (o main mostra com [Usar esta pasta] [Cancelar], Cancelar como padrão), coerente com o uso. */
export function perguntaDaPastaAmpla(real: string, tipo: PastaAmpla, uso: UsoDaPastaAmpla): string {
  const letra = /^([a-z]):/i.exec(real)?.[1]
  const qual =
    tipo === 'disco'
      ? letra
        ? `o disco ${letra.toUpperCase()}: inteiro`
        : 'o disco inteiro'
      : tipo === 'usuarios'
        ? 'a pasta de todos os usuários'
        : 'uma pasta acima da sua pasta de usuário'
  const alcance =
    uso === 'leitor'
      ? 'O Leitor vai poder ler os arquivos .md de tudo o que estiver dentro dela.'
      : 'O quadro do Orkester e o visor de código vão poder ler e abrir qualquer arquivo dentro dela.'
  return `Essa pasta é ${qual}. ${alcance} Usar mesmo assim?`
}

/**
 * Por que a pasta (já resolvida, caminho **real**) não entra no Leitor; `null` se entra. Recusa só pasta de rede (e
 * prefixo de dispositivo). A raiz do disco e o que fica acima da casa entram com a confirmação do main
 * ({@link pastaAmpla}; antes da decisão do Luís de 01/12 eram recusados com {@link RECUSA_DISCO}).
 */
export function recusaDaPastaReal(real: string, _casaReal: string): string | null {
  if (typeof real !== 'string' || real.length === 0) return RECUSA_PASTA
  if (deRedeOuDispositivo(real)) return deDispositivo(real) ? RECUSA_PASTA : RECUSA_REDE
  return null
}

/**
 * A pasta entra no Leitor? Texto e depois caminho real. Devolve `{ pasta }` (o caminho real) ou `{ erro }` com a
 * mensagem para o usuário. Pura: o disco chega por `resolver`. Pasta ampla passa: quem concede pergunta antes.
 */
export function pastaDoLeitorReal(caminho: unknown, pastaDoUsuario: string, resolver: ResolverPasta): { pasta: string } | { erro: string } {
  if (typeof caminho === 'string' && deRedeOuDispositivo(caminho)) return { erro: deDispositivo(caminho) ? RECUSA_PASTA : RECUSA_REDE }
  if (!pastaDoLeitor(caminho, pastaDoUsuario)) return { erro: RECUSA_PASTA }
  const real = resolver(caminho)
  if (real === null) return { erro: RECUSA_PASTA }
  const recusa = recusaDaPastaReal(real, resolver(pastaDoUsuario) ?? pastaDoUsuario)
  return recusa ? { erro: recusa } : { pasta: real }
}

/** Raízes do **Leitor** = as do quadro + as pastas do Leitor que passam na regra real (o caminho real delas). */
export function raizesDoLeitor(doQuadro: readonly string[], pastas: readonly unknown[], pastaDoUsuario: string, resolver: ResolverPasta): string[] {
  const raizes = new Set(doQuadro)
  for (const pasta of pastas) {
    const r = pastaDoLeitorReal(pasta, pastaDoUsuario, resolver)
    if ('pasta' in r) raizes.add(r.pasta)
  }
  return [...raizes]
}

// ---- arquivos soltos (Recentes) ----

/**
 * Arquivo do Leitor, pelo texto: absoluto e limpo, `.md` ou `.markdown`. Diferente da pasta, **um arquivo** de rede
 * (`\\srv\share\x.md`) vale: o usuário o escolheu no seletor e só ele é lido. Prefixo de dispositivo nunca.
 */
export function arquivoDoLeitor(caminho: unknown, pastaDoUsuario: string): caminho is string {
  if (!textoDeCaminho(caminho) || !/\.(md|markdown)$/i.test(caminho) || deDispositivo(caminho)) return false
  if (/^[\\/]{2}[^\\/]/.test(caminho)) {
    // \\servidor\compartilhamento\…\arquivo.md
    const partes = caminho.slice(2).split(/[\\/]/)
    return partes.length >= 3 && partes.every((p) => p !== '') && segmentosLimpos(partes.join('/'), ehWindows(pastaDoUsuario))
  }
  return caminhoLimpo(caminho, pastaDoUsuario)
}

/** Põe o arquivo no topo dos Recentes (o repetido sobe, não duplica) e corta no teto. */
export function lembrarRecente(recentes: readonly string[], caminho: string): string[] {
  const k = chave(caminho)
  return [caminho, ...recentes.filter((r) => chave(r) !== k)].slice(0, MAX_RECENTES_DO_LEITOR)
}

/** A lista sem o caminho (comparação sem diferença de barras nem maiúsculas). */
export function semOCaminho(lista: readonly string[], caminho: string): string[] {
  const k = chave(caminho)
  return lista.filter((x) => chave(x) !== k)
}

/** Acrescenta a pasta às do Leitor (repetida não duplica). Passou do teto: a mensagem. */
export function acrescentarPasta(pastas: readonly string[], pasta: string): string[] | string {
  if (pastas.some((p) => chave(p) === chave(pasta))) return [...pastas]
  if (pastas.length >= MAX_PASTAS_DO_LEITOR) return RECUSA_TETO_PASTAS
  return [...pastas, pasta]
}

// ---- Recentes que vieram de uma pasta (1.9.9, achado 5) ----

/**
 * O `leitor` como o main grava. `daPasta`: os Recentes que entraram por terem sido **lidos dentro de uma raiz** (uma
 * pasta do quadro ou de "Suas pastas"), e não escolhidos um a um (seletor, arrastar, "Abrir com"). Eles aparecem nos
 * Recentes mas **não são concessão**: valem enquanto a pasta de onde vieram valer. Campo só do main (a janela não o
 * mexe: {@link leitorSoTira} o preserva); arquivo antigo não tem, e aí todo Recente conta como escolhido.
 */
export interface LeitorGravado extends LeitorPreferencias {
  daPasta?: string[]
}

/** `daPasta` só com o que ainda está nos Recentes; sem nenhum, o campo some (o formato de antes). */
export function coerente(l: LeitorGravado): LeitorGravado {
  const { daPasta, ...resto } = l
  const recentes = l.recentes ?? []
  const ficam = (daPasta ?? []).filter((d) => recentes.some((r) => chave(r) === chave(d)))
  return ficam.length ? { ...resto, daPasta: ficam } : resto
}

/**
 * Abertura: o arquivo vai para o topo dos Recentes. `veioDePasta` = foi lido dentro de uma raiz. Um Recente escolhido
 * não vira "de pasta" por ser lido de novo numa raiz; um "de pasta" escolhido depois (seletor) vira escolhido.
 */
export function lembrarNoLeitor(l: LeitorGravado, caminho: string, veioDePasta: boolean): LeitorGravado {
  const k = chave(caminho)
  const eraEscolhido = (l.recentes ?? []).some((r) => chave(r) === k) && !(l.daPasta ?? []).some((d) => chave(d) === k)
  const daPasta = (l.daPasta ?? []).filter((d) => chave(d) !== k)
  if (veioDePasta && !eraEscolhido) daPasta.push(caminho)
  return coerente({ ...l, recentes: lembrarRecente(l.recentes ?? [], caminho), daPasta })
}

/** Os Recentes que são concessão (os escolhidos): os "de pasta" não contam. */
export function recentesEscolhidos(l: LeitorGravado): string[] {
  const daPasta = l.daPasta ?? []
  return (l.recentes ?? []).filter((r) => !daPasta.some((d) => chave(d) === chave(r)))
}

/** Tirar uma pasta de "Suas pastas" tira também os Recentes que estão dentro dela: tirar revoga. */
export function semAPasta(l: LeitorGravado, pasta: string): LeitorGravado {
  return coerente({
    ...l,
    pastas: semOCaminho(l.pastas, pasta),
    recentes: (l.recentes ?? []).filter((r) => !debaixoDe(pasta, r))
  })
}

/**
 * Os Recentes "de pasta" que não estão mais debaixo de nenhuma raiz (a pasta do espaço ou do cartão sumiu do quadro)
 * saem da lista. Devolve o mesmo objeto se nada mudou (quem chama só grava quando muda).
 */
export function semOsDePastaSumida(l: LeitorGravado, raizesReais: readonly string[]): LeitorGravado {
  const sumidos = (l.daPasta ?? []).filter((d) => !raizesReais.some((r) => debaixoDe(r, d)))
  if (!sumidos.length) return l
  const fora = (r: string): boolean => sumidos.some((s) => chave(s) === chave(r))
  return coerente({ ...l, recentes: (l.recentes ?? []).filter((r) => !fora(r)) })
}

// ---- concessão: o que pode ser lido ----

/** O que o Leitor pode ler agora, tudo em caminho **real**: raízes (quadro + pastas do Leitor) e arquivos soltos. */
export interface ConcessoesDoLeitor {
  raizes: readonly string[]
  recentes: readonly string[]
  /** As mesmas raízes como estão gravadas (antes do `realpath`): só para o filtro de texto ({@link caminhoPreAprovado}). */
  textos?: readonly string[]
  /**
   * Os caminhos reais (raízes, Recentes e o alvo) vêm de `realpathSync.native` e têm a caixa do disco: comparar EXATO
   * (#239-6, 1.9.10). Ausente = sem diferença de maiúsculas (quem compara texto digitado). Só vale depois do `realpath`:
   * o filtro de texto ({@link caminhoPreAprovado}) segue sem diferença de maiúsculas.
   */
  exato?: boolean
}

/** `:` fora da letra do disco (#239-10): `1.txt:s.md` é um fluxo NTFS, não um arquivo. Nada disso é lido nem concedido. */
function temDoisPontosFora(caminho: string): boolean {
  return caminho.replace(/^[a-z]:(?=[\\/]|$)/i, '').includes(':')
}

/** O `caminho` é exatamente um dos Recentes da concessão (sem diferença de barras; de maiúsculas, só sem `exato`)? */
export function recenteExato(caminho: string, c: ConcessoesDoLeitor): boolean {
  const k = chave(caminho, c.exato)
  return c.recentes.some((r) => chave(r, c.exato) === k)
}

/** Algum segmento `.` ou `..`? (O texto diria "dentro da raiz" e o caminho de verdade sairia dela.) */
function temPontos(caminho: string): boolean {
  return caminho.split(/[\\/]/).some((seg) => seg === '.' || seg === '..')
}

/**
 * Filtro **só de texto**, antes de tocar o disco com um caminho que veio do renderer (1.9.9, achado 1 da revisão):
 * o `realpath` de `\\host\x\a.md` já abre conexão SMB com o host (e o Windows manda o hash NTLM do usuário), e um
 * host fora do ar para o processo principal. Passa só o que é **exatamente** um Recente ou está, pelo texto, debaixo
 * de uma raiz (gravada ou real), sem `.`/`..`. Um caminho de rede que não está nos Recentes só passa debaixo de uma
 * raiz que já é daquele mesmo compartilhamento. Depois disto o main ainda resolve o caminho real e confere de novo.
 */
export function caminhoPreAprovado(caminho: unknown, c: ConcessoesDoLeitor): caminho is string {
  if (!textoDeCaminho(caminho) || deDispositivo(caminho) || temDoisPontosFora(caminho)) return false
  if (recenteExato(caminho, { ...c, exato: false })) return true
  if (temPontos(caminho)) return false
  return [...c.raizes, ...(c.textos ?? [])].some((r) => debaixoDe(r, caminho))
}

/** A raiz pedida pelo renderer é, pelo texto, uma das raízes (gravada ou real)? Filtro antes do `realpath`. */
export function raizPreAprovada(raiz: unknown, c: ConcessoesDoLeitor): raiz is string {
  if (!textoDeCaminho(raiz) || deDispositivo(raiz)) return false
  if (temDoisPontosFora(raiz)) return false
  const k = chave(raiz)
  return [...c.raizes, ...(c.textos ?? [])].some((r) => chave(r) === k)
}

/**
 * O .md (caminho **real**) pode ser lido? Com `raizReal`, só se está nela (e ela é uma das raízes). Sem raiz (arquivo
 * solto), só se ele é **exatamente** um dos Recentes ou está numa das raízes: o vizinho de um solto não passa.
 */
export function mdConcedido(alvoReal: string, raizReal: string | null, c: ConcessoesDoLeitor): boolean {
  if (typeof alvoReal !== 'string' || !alvoReal || !/\.(md|markdown)$/i.test(alvoReal) || deDispositivo(alvoReal) || temDoisPontosFora(alvoReal)) return false
  const x = c.exato === true
  if (raizReal !== null) return c.raizes.some((r) => chave(r, x) === chave(raizReal, x)) && debaixoDe(raizReal, alvoReal, x)
  return recenteExato(alvoReal, c) || c.raizes.some((r) => debaixoDe(r, alvoReal, x))
}

/**
 * Qualquer caminho (**real**; arquivo ou pasta) que o usuário concedeu: um Recente exato, uma das raízes ou algo
 * dentro delas. Para o "Mostrar na pasta", que não lê nada mas também não pode revelar um caminho qualquer.
 */
export function caminhoConcedido(alvoReal: string, c: ConcessoesDoLeitor): boolean {
  if (typeof alvoReal !== 'string' || !alvoReal || deDispositivo(alvoReal) || temDoisPontosFora(alvoReal)) return false
  return recenteExato(alvoReal, c) || c.raizes.some((r) => debaixoDe(r, alvoReal, c.exato === true))
}

/**
 * Link relativo de um .md já concedido: o alvo (caminho real, resolvido pelo main) abre se está na mesma raiz ou se
 * também foi concedido. Se não, **não abre**: devolve a pasta do alvo, para o "Adicionar a pasta X…" (o usuário
 * confirma no seletor). Nada se concede por conta própria.
 */
export function linkConcedido(alvoReal: string, raizReal: string | null, c: ConcessoesDoLeitor): { ok: true } | { fora: string } {
  if (mdConcedido(alvoReal, raizReal, c) || mdConcedido(alvoReal, null, c)) return { ok: true }
  return { fora: pastaDe(alvoReal) }
}

// ---- preferências ----

/**
 * O que uma janela pede para gravar no `leitor` só pode **tirar** item do que já está gravado, nunca acrescentar:
 * acrescentar é do main (seletor, arrastar, "Abrir com"). Devolve o `leitor` a gravar (os Recentes ausentes ficam
 * como estão) ou `null` se o pedido acrescenta algo ou é inválido.
 */
export function leitorSoTira(gravado: LeitorGravado | undefined, pedido: unknown): LeitorGravado | null {
  if (typeof pedido !== 'object' || pedido === null) return null
  const { pastas, recentes } = pedido as { pastas?: unknown; recentes?: unknown }
  const contido = (lista: unknown, base: readonly string[]): lista is string[] =>
    Array.isArray(lista) && lista.every((x) => typeof x === 'string' && base.some((b) => chave(b) === chave(x)))
  if (!contido(pastas, gravado?.pastas ?? [])) return null
  if (recentes !== undefined && !contido(recentes, gravado?.recentes ?? [])) return null
  const novo: LeitorGravado = { pastas: [...pastas] }
  // a pasta tirada leva junto os Recentes de dentro dela (achado 5: tirar revoga)
  const tiradas = (gravado?.pastas ?? []).filter((g) => !pastas.some((p) => chave(p) === chave(g)))
  const ficam = ((recentes as string[] | undefined) ?? gravado?.recentes)?.filter((r) => !tiradas.some((t) => debaixoDe(t, r)))
  if (ficam !== undefined) novo.recentes = [...ficam]
  // `daPasta` é do main: o que a janela mandar nele não conta
  if (gravado?.daPasta) novo.daPasta = [...gravado.daPasta]
  return coerente(novo)
}

/** O campo `leitor` das preferências é válido? Ausente (`undefined`) é válido: arquivo antigo não tem. */
export function leitorValido(leitor: unknown, pastaDoUsuario: string): leitor is LeitorGravado | undefined {
  if (leitor === undefined) return true
  if (typeof leitor !== 'object' || leitor === null) return false
  const { pastas, recentes, daPasta } = leitor as { pastas?: unknown; recentes?: unknown; daPasta?: unknown }
  if (!Array.isArray(pastas) || pastas.length > MAX_PASTAS_DO_LEITOR) return false
  if (!pastas.every((p) => pastaDoLeitor(p, pastaDoUsuario))) return false
  const arquivos = (lista: unknown): boolean =>
    Array.isArray(lista) && lista.length <= MAX_RECENTES_DO_LEITOR && lista.every((r) => arquivoDoLeitor(r, pastaDoUsuario))
  if (recentes !== undefined && !arquivos(recentes)) return false
  return daPasta === undefined || arquivos(daPasta)
}
