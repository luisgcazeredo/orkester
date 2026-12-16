// Camada de sistema operacional (1.9.19, A0): o que muda de um SO para outro mora atrás desta interface.
// Nada fora de `so/` deve testar `process.platform` (regra de revisão; a Prova faz grep).
import type { IWindowsPtyForkOptions } from 'node-pty'

export interface Processo {
  pid: number
  pai: number
  /** Quando nasceu, em ms (0 = desconhecido: nunca conta como nosso). */
  nasceu: number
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
}
