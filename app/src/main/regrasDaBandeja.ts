/**
 * Bandeja (Fluxos, 1.9.6): as regras, sem Electron, para a prova rodar com `node --test`. A cola com o `Tray`
 * fica em `bandeja.ts`.
 *
 * Com fluxo ligado, fechar a última janela não encerra o app: ele fica na bandeja (os agentes seguem vivos e os
 * fluxos seguem disparando). Sem fluxo ligado, ou no autoteste e na medição, sai como sempre saiu.
 * Decisão do Luís (23/11, 11.2): com o app na bandeja, quando o último fluxo ligado é desligado, ele sai sozinho.
 *
 * A lição do incidente de 10/11 (app vivo sem janela e sem ícone) manda em tudo aqui: **na dúvida, sai.** Contar
 * os ligados deu erro, o ícone não nasceu, a imagem veio vazia: sai pelo caminho de sempre, com o prazo de 5 s.
 */

export type DecisaoAoFechar = 'bandeja' | 'sair'

/**
 * `auto` (1.9.11): tarefas na fila do Auto ou rodando (coluna Auto do Kanban). Com tarefa aberta o app também fica na
 * bandeja, para a fila seguir com a janela fechada. Conta estranha (não é número, é negativa) vale 0: na dúvida, sai.
 */
export function decidirAoFecharUltima(e: { ligados: number; auto?: number; autoteste: boolean; medindo: boolean }): DecisaoAoFechar {
  if (e.autoteste || e.medindo) return 'sair'
  const fluxos = Number.isFinite(e.ligados) && e.ligados > 0 ? e.ligados : 0
  const tarefas = typeof e.auto === 'number' && Number.isFinite(e.auto) && e.auto > 0 ? e.auto : 0
  return fluxos + tarefas > 0 ? 'bandeja' : 'sair'
}

/** "3 agentes seguem abertos" (1.9.7, D2). Vazio com 0 ou conta estranha: o que não se sabe não se diz. */
export function textoDosAgentesAbertos(agentes: number): string {
  if (!Number.isFinite(agentes) || agentes < 1) return ''
  const n = Math.floor(agentes)
  return n === 1 ? '1 agente segue aberto' : `${n} agentes seguem abertos`
}

/** "2 tarefas no Auto" (1.9.11). Vazio com 0 ou conta estranha. */
export function textoDasTarefasDoAuto(auto: number): string {
  if (!Number.isFinite(auto) || auto < 1) return ''
  const n = Math.floor(auto)
  return n === 1 ? '1 tarefa no Auto' : `${n} tarefas no Auto`
}

/**
 * (1.9.11) Com o app na bandeja por causa do Auto e a fila esvaziada, o app NÃO sai sozinho: os agentes ficam abertos
 * para revisão. `undefined` = não é o caso; 0 = fila vazia, nada pronto; n = "Auto: n tarefas prontas para revisão".
 */
export function textoDasProntas(prontas?: number): string {
  if (prontas === undefined || !Number.isFinite(prontas) || prontas < 0) return ''
  const n = Math.floor(prontas)
  if (n === 0) return 'Auto: fila vazia'
  return n === 1 ? 'Auto: 1 tarefa pronta para revisão' : `Auto: ${n} tarefas prontas para revisão`
}

/**
 * O texto do ícone (dica ao passar o mouse): quantos fluxos estão ligados (se houver), quantas tarefas no Auto (se houver)
 * e quantos agentes seguem abertos. Sem fluxo e sem Auto, a frase de sempre ("0 fluxos ligados").
 */
export function textoDaBandeja(ligados: number, agentes = 0, auto = 0, prontas?: number): string {
  const abertos = textoDosAgentesAbertos(agentes)
  const tarefas = textoDasTarefasDoAuto(auto) || textoDasProntas(prontas)
  const fluxos = ligados > 0 || !tarefas ? `${ligados} ${ligados === 1 ? 'fluxo ligado' : 'fluxos ligados'}` : ''
  return `Orkester · ${[fluxos, tarefas, abertos].filter(Boolean).join(' · ')}`
}

export const BALAO_DA_BANDEJA = {
  titulo: 'O Orkester continua aberto',
  texto: 'Há fluxos ligados, então os agentes seguem rodando aqui na bandeja. Clique no ícone para abrir; "Sair" encerra tudo.'
}

/** O balão da 1ª vez: diz quantos agentes seguem abertos quando se sabe; sem a conta, o texto de sempre. */
export function textoDoBalao(agentes = 0, auto = 0, ligados = 1): string {
  const abertos = textoDosAgentesAbertos(agentes)
  const tarefas = textoDasTarefasDoAuto(auto)
  // só o Auto mantém o app aqui (nenhum fluxo ligado): o motivo é a fila
  if (tarefas && !(ligados > 0)) return `Há ${tarefas}${abertos ? `: ${abertos}` : ''} aqui na bandeja, e a fila segue. Clique no ícone para abrir; "Sair" encerra tudo.`
  return abertos ? `Há fluxos ligados: ${abertos} aqui na bandeja. Clique no ícone para abrir; "Sair" encerra tudo.` : BALAO_DA_BANDEJA.texto
}

/** De quanto em quanto a bandeja reconta os ligados (o ícone e a saída sozinha não dependem de quem desligou). */
export const PASSO_DA_BANDEJA = 3000

/**
 * (1.9.21, C1) Como o ícone da bandeja se comporta em cada sistema. Pura, para a prova escolher a plataforma.
 * - Windows: 16 px em 100%, mais as escalas de 125% a 200%; o aviso é o balão do `Tray`.
 * - Mac: barra de menus, imagem **template** (o sistema pinta de claro ou escuro) em 16 pt com a versão @2x; o `Tray`
 *   não tem balão, então o aviso vai por notificação do sistema.
 * - Linux (e o resto): 22 px com @2x; sem balão, notificação do sistema. Sem AppIndicator o ícone pode não aparecer
 *   (GNOME sem extensão) e o `Tray` não avisa: por isso `segura: false`, a bandeja não segura o app (decisão do Luís, 17/12).
 */
export interface PerfilDaBandeja {
  /** Lado em px da escala 1. */
  lado: number
  escalas: number[]
  /** `setTemplateImage(true)`: só o Mac. */
  template: boolean
  /** Por onde sai o aviso: `balao` (só no Windows) ou `notificacao`. */
  aviso: 'balao' | 'notificacao'
  /** A bandeja segura o app com a última janela fechada? No Linux não: não dá para saber se o ícone aparece (GNOME sem AppIndicator), então sai como antes da 1.9.6. */
  segura: boolean
}

export function perfilDaBandeja(plataforma: string): PerfilDaBandeja {
  if (plataforma === 'win32') return { lado: 16, escalas: [1, 1.25, 1.5, 2], template: false, aviso: 'balao', segura: true }
  if (plataforma === 'darwin') return { lado: 16, escalas: [1, 2], template: true, aviso: 'notificacao', segura: true }
  return { lado: 22, escalas: [1, 2], template: false, aviso: 'notificacao', segura: false }
}

/** O ícone, do jeito que a bandeja precisa dele. `bandeja.ts` faz com o `Tray`; a prova, com um falso. */
export interface IconeDaBandeja {
  mudarTexto(texto: string): void
  balao(titulo: string, texto: string): void
  destruir(): void
}

export interface DependenciasDaBandeja {
  /** Quantos fluxos ligados há em todos os espaços (o motor: `fluxosLigados()`). Pode lançar: aí conta como erro. */
  contar(): number
  /** Quantos agentes (não shell) estão vivos agora. Opcional; se faltar ou lançar, a bandeja só não fala deles. */
  agentes?(): number
  /** (1.9.11) Quantas tarefas há na fila do Auto ou rodando. Opcional; se faltar ou lançar, conta 0 (na dúvida, sai). */
  auto?(): number
  /** (1.9.11) Quantas tarefas do Auto terminaram (prontas para revisão) desde `desde` (ms). Opcional; erro conta 0. */
  prontas?(desde: number): number
  /** Relógio injetável (ms). */
  agora?(): number
  /**
   * Cria o ícone com o texto e o menu (Abrir / Sair). Lança se não conseguir; devolver `null` também é falha.
   * `aoAbrir` e `aoSair` são os itens do menu (e o clique no ícone é Abrir).
   */
  criarIcone(texto: string, aoAbrir: () => void, aoSair: () => void): IconeDaBandeja | null
  /** (1.9.21) false = esta plataforma não segura o app na bandeja (Linux): fechar a última janela sai. Padrão true. */
  segura?: boolean
  /** Reabre as janelas da sessão. */
  abrir(): void
  /** O caminho de sempre da saída (o do `window-all-closed`, com o prazo duro de 5 s). */
  sair(): void
  /** Relógio injetável: devolve como cancelar. */
  repetir(fn: () => void, ms: number): () => void
}

export interface Bandeja {
  /**
   * Antes de soltar a última janela: se for para ficar na bandeja, cria o ícone **já**, enquanto ainda há janela
   * (o app nunca fica um instante vivo sem janela e sem ícone). Devolve a decisão. Pode ser chamada de novo.
   */
  preparar(opcoes: { autoteste: boolean; medindo: boolean }): DecisaoAoFechar
  /** A última janela fechou: vai para a bandeja (ícone, balão na 1ª vez, recontagem) ou sai. */
  entrar(opcoes: { autoteste: boolean; medindo: boolean }): DecisaoAoFechar
  /** Os ligados podem ter mudado (ligar/desligar por `ork`, MCP, motor ou janela): reconta agora. */
  recontar(): void
  /** Uma janela voltou (Abrir, atalho, Ctrl+Shift+N): o ícone some e a bandeja deixa de valer. */
  voltou(): void
  /**
   * O app foi para a bandeja e nenhuma janela voltou? Continua `true` durante a saída pela bandeja: é o que diz ao
   * `index.ts` para não gravar a sessão de janelas vazia (a da hora em que a última janela fechou é a que vale).
   */
  ativa(): boolean
  /** A saída já começou (pela bandeja, pelos ligados a 0 ou porque não deu para ficar). */
  saindo(): boolean
  /** Há ícone na tela agora? */
  temIcone(): boolean
  /** (1.9.11) Um balão do ícone (o Auto chamando você). Sem ícone, nada: com a janela aberta o aviso é dela. */
  avisar(titulo: string, texto: string): void
}

export function criarBandeja(d: DependenciasDaBandeja): Bandeja {
  let icone: IconeDaBandeja | null = null
  let naBandeja = false
  let saindo = false
  let jaMostrouBalao = false
  let pararRelogio: (() => void) | null = null
  let ultimoTexto = ''
  /** O Auto segurou o app na bandeja: com a fila esvaziada ele fica (os agentes seguem abertos para revisão). */
  let retidoPeloAuto = false
  let entrouEm = 0
  let ultimasProntas = -1

  const contar = (): number | null => {
    try {
      const n = d.contar()
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null
    } catch {
      return null
    }
  }

  /** As tarefas do Auto: erro ao contar vale 0 (na dúvida, sai). */
  const contarAuto = (): number => {
    try {
      const n = d.auto ? d.auto() : 0
      return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
    } catch {
      return 0
    }
  }

  const contarAgentes = (): number => {
    try {
      const n = d.agentes ? d.agentes() : 0
      return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
    } catch {
      return 0
    }
  }

  function soltarIcone(): void {
    pararRelogio?.()
    pararRelogio = null
    const i = icone
    icone = null
    ultimoTexto = ''
    try {
      i?.destruir()
    } catch {
      /* o ícone já morreu: nada a fazer */
    }
  }

  /** Sai uma vez só, pelo caminho de sempre. O ícone some antes, para não ficar fantasma no relógio do Windows. */
  function sairDeVez(): void {
    if (saindo) return
    saindo = true
    pararRelogio?.()
    pararRelogio = null
    soltarIcone()
    d.sair()
  }

  function abrir(): void {
    if (saindo) return
    d.abrir()
  }

  /** Cria o ícone se ainda não há. `false`: não deu (quem chama sai). */
  function garantirIcone(ligados: number): boolean {
    if (icone) return true
    try {
      const texto = textoDaBandeja(ligados, contarAgentes(), contarAuto())
      icone = d.criarIcone(texto, abrir, sairDeVez)
      ultimoTexto = icone ? texto : ''
    } catch {
      icone = null
    }
    return icone !== null
  }

  function decidir(o: { autoteste: boolean; medindo: boolean }): { decisao: DecisaoAoFechar; ligados: number } {
    const ligados = contar()
    if (ligados === null || d.segura === false) return { decisao: 'sair', ligados: 0 }
    return { decisao: decidirAoFecharUltima({ ligados, auto: contarAuto(), ...o }), ligados }
  }

  function recontar(): void {
    if (!naBandeja || saindo) return
    const ligados = contar()
    // erro ao contar com o app na bandeja: o ícone está lá e o "Sair" funciona; não derruba os agentes por um tropeço
    if (ligados === null) return
    const auto = contarAuto()
    if (auto > 0) retidoPeloAuto = true
    // sem fluxo ligado e sem tarefa no Auto: só sai se o Auto nunca segurou o app aqui (decisão do Maestro, 04/12: com
    // o Auto esvaziado o app fica na bandeja até o usuário mandar sair, para revisar o que os agentes fizeram)
    if (ligados === 0 && auto === 0 && !retidoPeloAuto) {
      sairDeVez()
      return
    }
    let prontas: number | undefined
    if (auto === 0 && retidoPeloAuto) {
      try {
        const n = d.prontas ? d.prontas(entrouEm) : 0
        prontas = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
      } catch {
        prontas = 0
      }
      if (prontas > 0 && prontas !== ultimasProntas && icone) {
        try {
          icone.balao('Orkester · Auto', textoDasProntas(prontas))
        } catch {
          /* o balão é só aviso */
        }
      }
      ultimasProntas = prontas
    }
    const texto = textoDaBandeja(ligados, contarAgentes(), auto, prontas)
    if (icone && texto !== ultimoTexto) {
      try {
        icone.mudarTexto(texto)
        ultimoTexto = texto
      } catch {
        /* a dica não é crítica */
      }
    }
  }

  return {
    preparar(o) {
      if (saindo) return 'sair'
      const { decisao, ligados } = decidir(o)
      if (decisao === 'sair') return 'sair'
      return garantirIcone(ligados) ? 'bandeja' : 'sair'
    },
    entrar(o) {
      if (saindo) return 'sair'
      const { decisao, ligados } = decidir(o)
      if (decisao === 'sair' || !garantirIcone(ligados)) {
        // o ícone de um `preparar` anterior não pode ficar: a saída é pelo caminho de sempre
        sairDeVez()
        return 'sair'
      }
      if (!naBandeja) entrouEm = d.agora ? d.agora() : Date.now()
      naBandeja = true
      if (!jaMostrouBalao) {
        jaMostrouBalao = true
        try {
          icone?.balao(BALAO_DA_BANDEJA.titulo, textoDoBalao(contarAgentes(), contarAuto(), ligados))
        } catch {
          /* o balão é só aviso */
        }
      }
      recontar()
      if (!saindo && !pararRelogio) pararRelogio = d.repetir(recontar, PASSO_DA_BANDEJA)
      return saindo ? 'sair' : 'bandeja'
    },
    recontar,
    voltou() {
      if (saindo) return
      naBandeja = false
      // quem voltou é o usuário: o que o Auto tinha de pendente ele vê na janela
      retidoPeloAuto = false
      ultimasProntas = -1
      soltarIcone()
    },
    avisar(titulo, texto) {
      if (!icone || saindo) return
      try {
        icone.balao(titulo, texto)
      } catch {
        /* o balão é só aviso */
      }
    },
    ativa: () => naBandeja,
    saindo: () => saindo,
    temIcone: () => icone !== null
  }
}
