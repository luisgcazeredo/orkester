// Camada de sistema operacional (1.9.19, A0): o que muda de um SO para outro mora atrás desta interface.
// Nada fora de `so/` deve testar `process.platform` (regra de revisão; a Prova faz grep).
import type { IWindowsPtyForkOptions } from 'node-pty'

export interface Processo {
  pid: number
  pai: number
  /** Quando nasceu, em ms (0 = desconhecido: nunca conta como nosso). */
  nasceu: number
}

/** As pastas de dados do usuário de cada SO (caminhos absolutos, sem criar nada). */
export interface PastasDoUsuario {
  casa: string
  /** Dados locais do app (Windows `%LOCALAPPDATA%`; Linux `XDG_DATA_HOME`; Mac `~/Library/Application Support`). */
  dadosLocais: string
  /** Configuração do usuário (Windows `%APPDATA%`; Linux `XDG_CONFIG_HOME`; Mac `~/Library/Application Support`). */
  configuracao: string
}

/** A barra de tarefas do Windows: o ajudante que esconde da barra as janelas fora da tela do Chrome do app. */
export interface BarraDeTarefas {
  /** Marca as janelas fora da tela do processo como "janela de ferramenta" (sem resposta). */
  ajustar(pid: number): void
  /** Janelas do processo que ainda aparecem na barra (-1 = o ajudante não respondeu). */
  contar(pid: number): Promise<number>
  /** Todas as janelas do Chrome do processo (-1 = o ajudante não respondeu). */
  total(pid: number): Promise<number>
  /** Fecha o ajudante. */
  encerrar(): void
}

export interface SistemaOperacional {
  nome: 'windows' | 'linux' | 'mac'
  /** O mesmo SO no vocabulário do Node (`win32`, `linux`, `darwin`), para quem já recebe a plataforma por parâmetro. */
  plataforma: NodeJS.Platform
  /** O shell que um cartão de terminal abre. `rotulo` é o nome que a UI usa ("Terminal"). */
  shellPadrao(): { arquivo: string; argumentos: string[]; rotulo: string }
  /** Opções do pty que só um SO entende (`useConpty` só no Windows). */
  ptyOpcoes(): Partial<IWindowsPtyForkOptions>
  /** Todos os processos (pid, pai, nascimento); `null` = não deu (ou passou do prazo). */
  listarProcessos(prazoMs: number): Promise<Processo[] | null>
  /** O mesmo, síncrono (saída do app). */
  listarProcessosJa(prazoMs: number): Processo[] | null
  /** Mata a árvore de uma raiz; `true` = terminou sem erro (ou só a corrida de quem já tinha saído). */
  matarArvore(raiz: number): Promise<boolean>
  /** Mata as árvores de várias raízes de uma vez, síncrono e com prazo; `true` = sem erro de verdade. */
  matarArvores(raizes: readonly number[], prazoMs: number): boolean
  /** Fechamento dos terminais na saída: síncrono, com prazo, engole o erro (quem já saiu faz o kill falhar). */
  encerrarArvores(pids: readonly number[], prazoMs: number): void
  /** Mata só um processo, pelo pid (reserva). */
  matarUm(pid: number): void
  /** O pid existe (pode ser outro processo com o mesmo pid). */
  existe(pid: number): boolean
  /** Endereço do canal local do `ork` (`id` = parte aleatória). */
  enderecoDoPipe(id: string): string
  /** O socket do `ork` só do dono, logo depois do `listen` (Windows: não faz nada; o pipe não é arquivo). */
  fecharSocket(endereco: string): void
  /** Os atalhos `ork` que vão para a pasta `bin` (o `node` do sistema, se servir, fica gravado dentro). */
  atalhosDoOrk(pasta: string, node: string | null): Array<{ arquivo: string; conteudo: string; executavel: boolean }>
  /** Nomes de arquivo não distinguem maiúscula de minúscula. */
  caixaInsensivel: boolean
  /** O programa (`claude`, `codex`) no PATH de `env` (só olha o disco: arquivo, não pasta); caminho ou `null`. Windows usa o PATHEXT. */
  acharNoPath(nome: string, env?: NodeJS.ProcessEnv): string | null
  /** Onde ficam os dados do usuário neste SO (`env` e `casa` só mudam nas provas). */
  pastasDoUsuario(env?: NodeJS.ProcessEnv, casa?: string): PastasDoUsuario
  /** Caminhos candidatos do Chrome/Edge/Chromium, do preferido ao último (quem chama vê qual existe). */
  navegadores(env?: NodeJS.ProcessEnv, casa?: string): string[]
  /** Dois caminhos são o mesmo neste SO (Windows ignora maiúscula e minúscula; `a` e `b` já normalizados por quem chama). */
  nomesIguais(a: string, b: string): boolean
  /** O que se digita num shell para limpar a tela (`Clear-Host` / `clear`). */
  comandoLimparTela(): string
  /** Fecha todo navegador que está de pé com este perfil (`--user-data-dir`), por exemplo o que sobrou de uma queda do app. Nunca rejeita. */
  fecharNavegadorDoPerfil(perfil: string): Promise<void>
  /** A barra de tarefas do Windows; `null` fora dele (arrumar a barra não faz nada). */
  barraDeTarefas(): BarraDeTarefas | null
}
