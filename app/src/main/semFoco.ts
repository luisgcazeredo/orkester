// "Sem foco" por chamada (revisão A+C, 6): o Auto abre e fecha janelas sem trazê-las para a frente, mas isso vale só para a
// cadeia de chamadas que pediu (AsyncLocalStorage), nunca para o app inteiro. Um `ork abrir` do usuário que acontece ao
// mesmo tempo continua trazendo a janela dele para a frente.
import { AsyncLocalStorage } from 'node:async_hooks'

const armazenamento = new AsyncLocalStorage<boolean>()

/** Tudo o que `fn` abrir de janela (e trouxer para a frente) fica sem foco, e só ele. Aninhar é seguro. */
export function semRoubarFoco<T>(fn: () => Promise<T>): Promise<T> {
  return armazenamento.run(true, fn)
}

/** A chamada atual está dentro de `semRoubarFoco`? (`abrirJanelaPronta` lê.) */
export function semFocoNestaChamada(): boolean {
  return armazenamento.getStore() === true
}
