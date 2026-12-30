# Architecture

A short map for anyone who wants to read or change the code. All paths are inside [`app/src`](app/src). Names and comments in the code are in Portuguese.

[Português](#português)

```mermaid
flowchart LR
  subgraph app["Orkester (Electron)"]
    window["Window<br/>renderer/ (React)"]
    preload["preload/<br/>window.ork"]
    main["Main process<br/>main/ (Node)"]
    so["main/so/<br/>Windows, Linux"]
    window <--> preload <--> main
    main --> so
  end
  main <-->|node-pty| agents["Terminals<br/>Claude Code, Codex, shell"]
  agents -->|runs| ork["ork<br/>cli/ork.ts"]
  ork <-->|local pipe, or files| main
  client["Outside MCP client"] <-->|stdio| mcp["MCP server<br/>mcp/orkester.ts"]
  mcp <-->|local pipe| main
  main <--> data[("~/.orkester")]
```

`shared/` is not in the diagram because every part uses it.

## The parts

| Folder | What it does |
|---|---|
| `main/` | The main process: terminals, files, git, message queue, Kanban, flows, own pages. Starts in `index.ts`. |
| `renderer/src/` | The window, in React: canvas (`quadro/`), cards (`nos/`), pages (`paginas/`), chat (`chat/`) and state (`estado/`). |
| `preload/` | The only bridge between the two. `index.ts` exposes `window.ork` to the app window; `pagina.ts` exposes the smaller `window.orkPagina` to own pages (+). |
| `shared/` | Types, formats and pure rules used by all the others. It imports neither Electron nor Node modules. The window/main contract is in `shared/api.ts`, and the saved format in `shared/modelo.ts`. |
| `main/so/` | Everything that changes with the operating system. It is the only place that checks `process.platform`. |
| `cli/ork.ts` | The `ork` command that agents run. |
| `mcp/orkester.ts` | The MCP server that outside clients start. |

## The path of an `ork` command

1. Each terminal starts with the pipe address (`ORK_PIPE`) and its own badge (`ORK_CRACHA`) in the environment.
2. `ork` sends one line of JSON through the pipe. If the pipe fails, as it does inside the Codex sandbox on Windows, it uses files in a temporary folder (`main/correio.ts`).
3. `main/comandos.ts` receives it, `main/cano.ts` identifies the caller, `main/verbos.ts` validates the command, and `main/verbosDoAgente.ts` runs it.
4. If the command changes the canvas, main asks the window that owns that workspace. The window applies the pure functions in `shared/quadro/transformacoes.ts` and sends the result back to be saved.
5. A message to another agent goes into a queue (`main/caixa.ts`). It is typed one at a time, when the agent is free and you are not typing in that card.

The MCP server uses the same pipe, with a user key instead of a badge.

## Where the data lives

Everything is in `~/.orkester` (`%USERPROFILE%\.orkester` on Windows). To use another folder, set `ORK_DADOS`.

| File or folder | Content |
|---|---|
| `manifesto.json` | List of workspaces |
| `espacos/<id>/` | Canvas (`espaco.json`), `notas/`, `imagens/` and `kanban.json` of each workspace |
| `preferencias.json`, `estado.json`, `janelas.json` | Preferences and open windows |
| `paginas/`, `paginas-dados/`, `paginas.json` | Own pages (+) and their data |
| `bin/` | The `ork` command and the MCP server, copied out of the app so that sandboxed agents can run them |

The canvas is written to a temporary file and then renamed, so an interrupted save does not leave it half written.

## Rules to keep

- **State modules import each other in a cycle.** At the top level of a file in `renderer/src/estado/`, never use anything that comes from another `estado/` module: no calls, `new` or registrations. Inside functions it is fine. Import state from `estado/loja.ts`.
- **One window per workspace.** Only the window that owns a workspace saves its canvas.
- **IPC only answers the app's own windows.** `main/ipcSeguro.ts` checks who is calling. Browser cards and own pages do not reach those channels.
- **A line between cards organizes who talks to whom.** It is not a security boundary: every agent runs as your user.

---

## Português

Um mapa curto para quem quer ler ou mexer no código. Os caminhos são dentro de [`app/src`](app/src). O diagrama está [no começo da página](#architecture); a `shared/` não aparece nele porque todas as partes a usam.

### As partes

| Pasta | O que faz |
|---|---|
| `main/` | O processo principal: terminais, arquivos, git, fila de recados, Kanban, fluxos e páginas próprias. Começa em `index.ts`. |
| `renderer/src/` | A janela, em React: quadro (`quadro/`), cartões (`nos/`), páginas (`paginas/`), chat (`chat/`) e estado (`estado/`). |
| `preload/` | A única ponte entre os dois. `index.ts` entrega o `window.ork` à janela do app; `pagina.ts` entrega o `window.orkPagina`, menor, às páginas próprias (+). |
| `shared/` | Tipos, formatos e regras puras usados por todas as outras. Não importa Electron nem módulos do Node. O contrato entre janela e principal fica em `shared/api.ts`, e o formato salvo, em `shared/modelo.ts`. |
| `main/so/` | Tudo o que muda com o sistema operacional. É o único lugar que olha `process.platform`. |
| `cli/ork.ts` | O comando `ork`, que os agentes rodam. |
| `mcp/orkester.ts` | O servidor MCP, que os clientes de fora abrem. |

### O caminho de um comando `ork`

1. Cada terminal nasce com o endereço do cano (`ORK_PIPE`) e um crachá próprio (`ORK_CRACHA`) no ambiente.
2. O `ork` manda uma linha de JSON pelo cano. Se o cano falhar, como acontece no sandbox do Codex no Windows, ele usa arquivos numa pasta temporária (`main/correio.ts`).
3. `main/comandos.ts` recebe, `main/cano.ts` identifica quem chamou, `main/verbos.ts` valida o comando e `main/verbosDoAgente.ts` executa.
4. Se o comando muda o quadro, o principal pede à janela dona daquele espaço. Ela aplica as funções puras de `shared/quadro/transformacoes.ts` e devolve o resultado para ser gravado.
5. Recado para outro agente entra numa fila (`main/caixa.ts`). O app digita um por vez, quando o agente está livre e você não está escrevendo naquele cartão.

O servidor MCP usa o mesmo cano, com uma chave de usuário no lugar do crachá.

### Onde ficam os dados

Tudo fica em `~/.orkester` (`%USERPROFILE%\.orkester` no Windows). Para usar outra pasta, defina `ORK_DADOS`.

| Arquivo ou pasta | Conteúdo |
|---|---|
| `manifesto.json` | Lista dos espaços |
| `espacos/<id>/` | Quadro (`espaco.json`), `notas/`, `imagens/` e `kanban.json` de cada espaço |
| `preferencias.json`, `estado.json`, `janelas.json` | Preferências e janelas abertas |
| `paginas/`, `paginas-dados/`, `paginas.json` | Páginas próprias (+) e os dados delas |
| `bin/` | O comando `ork` e o servidor MCP, copiados para fora do app para que agentes em sandbox consigam rodar |

O quadro é gravado num arquivo temporário e depois renomeado, para que uma gravação interrompida não o deixe pela metade.

### Regras para manter

- **Os módulos de estado se importam em ciclo.** No topo de um arquivo de `renderer/src/estado/`, não use nada que venha de outro módulo de `estado/`: nem chamada, nem `new`, nem registro. Dentro de funções, pode. Importe o estado por `estado/loja.ts`.
- **Uma janela por espaço.** Só a janela dona do espaço grava o quadro dele.
- **O IPC só atende as janelas do app.** `main/ipcSeguro.ts` confere quem chama. Portais e páginas próprias não alcançam esses canais.
- **A corda organiza quem fala com quem.** Ela não é barreira de segurança: todo agente roda com o seu usuário.
