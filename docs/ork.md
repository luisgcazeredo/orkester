# The `ork` command

English · [Português](ork.pt-BR.md)

`ork` is the agent's hands inside Orkester. With it, an agent opens other agents, delegates, reads the screen
of whoever it is linked to, rearranges the canvas and assembles its own team.

Two rules apply to everything below:

- **It only runs inside a terminal on the canvas.** Outside the app the command refuses — it talks to the
  window through a named pipe (or, in a sandbox that forbids pipes, a file mailbox) that exists only there.
- **The link is the permission**, and an agent cannot grant itself one: it links, unlinks, renames or hands
  a card only to what it **opened** or what is **already linked** to it. An agent reaches whoever it is wired to (or whoever shares its band), and
  nobody else. Cards are addressed by name.

The app writes this manual as an `orkester` skill into `~/.claude/skills` and `~/.codex/skills`, so the agent
learns the command by itself the first time it needs it.

The command itself is in Portuguese, like the rest of the app's interface.

To drive the canvas from **outside** the app — your own Claude, Codex, any MCP client — see
[`mcp.md`](mcp.md).

### If the agent runs in a sandbox

Nothing to do: `ork` works the same. Codex is the case that needs help, and the app sets it up on its own:
Codex runs every command in a sandbox and refuses to leave it, so the app writes an execpolicy rule to
`~/.codex/rules/orkester.rules` allowing the `ork` program — Codex's own documented mechanism for this.
Without it a Codex agent can read the canvas and never speak on it. The rule widens Codex's sandbox for that
one command; the file says who wrote it and why, and deleting it puts the asking back. The detail, for whoever is curious — the command talks to the app
through a named pipe, and some sandboxes refuse to open one (Codex on Windows answers `EPERM`). When that
happens `ork` leaves the same request as a file in a private folder the app watches, and reads the answer
from there. Same verbs, same answers, same exit codes; the difference is a few milliseconds. The folder sits
under the system temp directory, holds nothing but requests in flight, and is deleted when the app closes.

It is not a way around the sandbox: the mailbox carries the same verbs the pipe carries, and the link is
still the permission.

---

## Where am I

| Command | What it does |
|---|---|
| `ork quem` | who you are, who you are linked to, and the last known context |
| `ork orcamento` | how much window Claude has left; Codex declares that it does not expose this |
| `ork espacos` | lists every workspace, with window, terminals, and marks yours |
| `ork ajuda` | the full help, straight from the app |

**The inbox line.** `ork quem` shows, for each agent with messages waiting, a line such as `caixa: 3 recados (o mais antigo é de "Revisor", há 2 min)`; `ork ver "Name"` shows the same line at the top. It says how many, who sent the oldest and how long ago. It never shows what the messages say. An empty inbox shows no line.

## Working with other agents

**Chat card (1.9.13).** A Claude card in chat mode answers `ork pedir`, `ork ver`, `ork esperar` and `ork entregar` as a terminal card does. `ork quem` and `ork ver` mark it `· chat` on its line, and `ork ver` shows the conversation as text. There is no screen for keys: `ork teclas` accepts only `esc` and `enter` (see the table). A permission request to edit or run a command is for the user only, in the window; no `ork` answers it. See [Chat](manual.md#chat).

| Command | What it does |
|---|---|
| `ork abrir [claude\|codex\|shell]` | opens a new session beside you, already linked. With `--funcao`, the agent kind is optional |
| `ork pedir <name> "text"` | sends a request and waits for it to finish; returns the screen |
| `ork entregar "text"` | sends your result to whoever gave you the task (or opened you); no receipt. Also `responder`, `devolver` |
| `ork pagina responder "<page>" "text"` | answers a "+" page linked to your card (open: arrives at once; closed: kept until it opens). Also `--arquivo answer.md`. See [`docs/paginas.md`](paginas.md) |
| `ork esperar <name>` | waits for the other one to finish what it is doing |
| `ork ver <name>` | reads its screen without sending anything |
| `ork teclas <name> <key>…` | answers menus and prompts: `enter`, `esc`, `tab`, `shift-tab`, arrows, `ctrl-c`, `y`, `n`, numbers. An unknown key: ork lists the valid ones. **On a chat card there is no screen:** only `esc` (stops the turn; refused while a permission request is open, which only you answer) and `enter` (no effect) work; the rest is refused |
| `ork git <status\|diff\|log\|show\|ls-files\|rev-parse\|blame> …` | reads git in your own folder, through the app; nothing that writes. See [Reading git](#reading-git) |
| `ork limpar <name>` | clears the session's context (`/clear` on Claude, `/new` on Codex). **On a chat card it is refused**: switch to terminal with `ork motor`, clear, and switch back |
| `ork fechar <name>` | closes a session **you** opened; what it opened is handed to you |
| `ork passar <name>` | hands your whole role to a living successor: the sessions you opened, the code trees and the Pede aprovação key, all your strings (not only your children's), the messages waiting in your inbox and the deliveries you were waiting for (an `ork entregar` without `--para` now reaches the successor). Works with no children too. Only inside one space: it is refused, before anything changes, when the successor is in another space or when you have sessions open in another space (close those first with `ork fechar`). A message or delivery aimed at a card that no longer exists goes to the space's coordinator instead, with a line saying so. All or nothing — if anything fails, nothing changes and you should not `ork sair` |
| `ork sair` | closes your own card; with `--com-as-minhas`, takes the tree you opened with it |
| `ork motor <name> [chat|terminal] [--quando terminar|interromper]` | switches a Claude or Codex card **you** opened between chat (no screen) and terminal, with the same conversation (the shell has no chat). Codex goes to chat in any folder. Idle: switches at once. Busy: armed, switches when it finishes; with `--quando interromper`, stops the turn and switches. Without the engine, it says the current one. Never your own card; a card you did not open is switched only by the user (from the window or MCP) |

Options for `ork abrir`:

```text
--espaco "Name"     open in another workspace (you remain its owner)
--nome N            the card's name
--pasta P           the folder the terminal opens in
--funcao "Role"     born with that role's prompt, in its folder, on its preset (engine + level)
--preset "Name"     overrides the preset for this one session ("Claude forte")
--modelo M          the model (see `ork modelos`); overrides the role
--esforco E         the effort (low … max; ultra is Codex only); overrides the role
--tarefa N          puts the agent to work on kanban task #N (Claude or Codex only; with `shell` it is refused and nothing opens)
--fora              a conversation outside the canvas (Claude in chat only; see below)
--pedido "text"     the first request, already typed
--arquivo p.md      the first request, read from a file
--esperar           only return when it has finished
--tempo S           how many seconds to wait
```

`ork pedir` also takes `--arquivo`, `--tarefa`, `--sem-esperar` and `--tempo`. `ork entregar` takes `--arquivo` and `--para "Name"`. An agent that runs in the Auto column (see the kanban section) also takes `ork entregar --duvida "question"`, which puts the question to the user and leaves the task where it is; outside the Auto it is refused.

**A conversation outside the canvas (1.9.14).** `ork abrir --fora` opens a Claude conversation with no card and no place on the canvas: it lives only on the Chat page, and only Claude has chat. Whoever is in one of them opens its children outside too, linked to it and in terminal. `ork quem` marks them `· fora do quadro`, `ork quadro` lists them under **Fora do quadro**, and the canvas verbs (move, arrange, delete, name, link, annotate, band, score, tree) refuse them and say so. `ork pedir`, `ork entregar`, `ork quem`, `ork fechar` and `ork passar` work as usual.

**Codex in chat (1.9.16).** `ork motor` accepts Codex in chat (proven only by unit tests; `ork pedir` reaches a Codex in chat). A Codex card in chat asks for the same
approval as Claude, with Accept and Refuse. Changing the model or effort (`ork modelo`) of a Codex card in chat does not reopen
the process: it applies from the next message. A Codex folder not on its trusted list does not block: Codex runs there, and the card shows the note once. Trust applies to Claude only.

**Child in its opener's folder (1.9.16).** An agent opened by another card inherits the folder of whoever opened it. If you pass
`--pasta`, or the role has a folder, those win. Whoever has no folder passes no inheritance.

**Codex in chat, part 2 (1.9.17).** The Pede aprovação key works for Codex too: `ork abrir` with the key turns the gate on, and `ork` can wait up to 100 s for you. A terminal conversation reaches the chat as `carregando…` (loading), without resuming it. Live code: at the end of each command that writes files, up to 5 files. `ork motor` still works for Codex in any folder.

**Ask for approval first (1.9.15).** If the approving conversation (the root) has the **Pede aprovação** key on, these verbs
wait for the user's decision: `ork abrir` (and `ork trocar`, `ork partitura usar`); `ork fechar` (and `ork sair
--com-as-minhas` with live agents still open, which becomes a close); `ork kanban criar` and `ork kanban mover`; `ork fluxo
ligar` and `ork fluxo rodar` (once per version of the agent's flow). **They do not ask:** `ork pedir`, `ork entregar`,
`ork modelo`, `ork quem`, `ork ver`, `ork kanban comentar`, `ork fluxo ver`. `ork kanban auto rodar` asks only through the
user's key in MCP; an agent's `ork` gets the command's own refusal.

- While the user has not decided, the command returns `O usuário pediu para aprovar isto antes. O pedido está com ele;
  quando decidir, a resposta chega na sua caixa. Não repita o comando.` (the text is in Portuguese, as the app prints it).
  The action runs **once** if he approves; if he refuses, the answer is `O usuário recusou.` (with the note, if any). The
  `ork` waits 100 s.
- One held request per conversation: an identical second one reuses the existing one, and a different one answers "later"
  at once (up to 20 held). With no decision in 30 min it expires, and whoever asked gets the notice in the inbox.
- When the approving conversation is not in chat (terminal, Codex or shell), the request shows as a window notice, with
  Aprovar and Recusar. Only the user decides: an `ork` cannot approve.

**Long waits in chat.** A chat conversation's command stops after 120 s, and an `ork` still waiting for an answer dies with it. The agent stays, and its delivery still comes to your inbox. In a chat, always use `--sem-esperar`.

**Dormant and closed.** A message to a dormant conversation (outside the canvas, with no process running) wakes it up. A message to a closed one (see [Chat](manual.md#chat)) is refused: "the conversation is closed; the user needs to reopen it".

**What `ork abrir` says when the request stays in the field.** A long `--pedido` can leave the text written in the input
field without the Enter (a warning on screen, for example). Then `ork abrir` does not paste it again: it answers that
the request is already written in the field and went into the new card's inbox, that the app sends it by itself when
it is safe (it presses only Enter, with no new paste), and that you must not repeat it. Use `ork ver "Name"` if you
want to look. A long request that does not fit in the field (Claude shows "↑ N more") is found and sent on its own, with
no need for `ork teclas "Name" enter`. The opposite holds since 1.9.9: if the field is **scrolled with the end of the
request out of sight** (Claude shows "↓ N more" on the bottom rule), the app does not know what is there: it does not
paste the next message on top or press an extra Enter, and the message waits (after 3 min with the field still like that, whoever sent it gets the "NÃO foi enviado" (not sent)
alarm). Look at the screen with `ork ver "Name"`.

**The card size.** A card opened by `ork abrir` (or the MCP `abrir_cartao`) is born at 800×500, like the one the
**Terminal** button opens.

**An agent that opens stopped at a question** (for example, "trust this folder?"). `ork abrir` does not give up on the
`--pedido`: the reply says "O pedido ainda NÃO foi digitado… mas ficou guardado: entra sozinho assim que a pergunta
for respondida" (do not repeat it with `ork pedir`); it waits for the answer and is typed only then (up to 10 min). If the question gets no answer in
10 min, the card is closed or its agent is swapped before the answer, you get "…o primeiro pedido NÃO foi enviado". If
you passed your role on with `ork passar` in the meantime, the request and the warning go to the new owner. Closing
the card yourself with `ork fechar` gives no warning.

**A wide or network folder.** `ork janela --novo "Name" --pasta P` with `P` being a whole drive, `C:\Users` or a
network folder asks the user in the app (a Windows dialog, Cancel as the default) before creating the space. If the
user cancels, the command fails saying it was not confirmed and nothing is created. More in the manual, "Spaces and
windows".

**When the window is slow.** If the app's window does not answer within the time limit (30 s to open, 10 s for the
rest), `ork abrir` does not fail: it says the window is slow, that the card will open and that the first request enters
its inbox when it is ready (whoever opened waits for the delivery), and not to repeat the `ork abrir`. `ork fechar` and
`ork sair` with a slow window also give no false error: the card closes when the answer arrives. If the card does not
open, the app warns the one who asked.

### The inbox

Nothing an agent sends to another is typed on the spot. `ork pedir` and `ork entregar` put the message in the
target's **inbox**, and the app types one at a time, only when the target is idle **and the user is not writing
in it** (no key for 5 s and nothing in the input field). So an agent that finishes does not paste its delivery
into the middle of what you are typing. The card shows a badge with how many messages wait and why; if you
cleared the field and the badge insists, click it.

**Typing in the middle of a message.** If you type while the app is about to send a message, the app does not press Enter and does not paste over your text: it lets the message go. The card shows the **⚠ misturou** badge, and whoever sent the message gets `não enviado: o usuário escreveu no campo` (not sent: the user wrote in the field); the message leaves the inbox. The badge goes when you clear the field or send what is there, or when you click it (the click only dismisses the badge). The inbox moves again once the field is empty. Pressing Esc alone does not count as typing.

**"Saiu à mão" (sent by hand).** If the app saw the request written in the field and then the field lost it without the
app having pressed Enter — you or an agent pressed it, for example with `ork teclas "Name" enter` — the app does not
raise the "NÃO foi enviado" alarm. About 2 s later it closes the message as *uncertain* with the line "saiu do campo sem
o Enter do app (Enter à mão, ou apagado)" (the app's Enter was not pressed: by hand, or the text was erased) and a short copy of the screen; whoever asked gets a short note, not a failure. If it was
the app's own Enter and the text only left later, the line is "saiu do campo depois do Enter do app (demorou a sair)".
If the request never left the field, the old alarm still applies.

Whoever delegates does not need to watch. The delivery reaches the asker as `[ork · entrega de "Name"]`. If the
agent works and then stops for about 20 s without delivering, the app tells the asker with
`[ork · aviso do Orkester]` and the last lines of its screen; at a question, sooner. In a shell, deliveries and
notices go in as comments (`# `), so PowerShell runs nothing.

### Reading git

`ork git` lets an agent read the repository in **its own card folder**, through the app. It exists mainly for Codex, which
stops to ask permission at every `git diff`; `ork` is already allowed in its sandbox. It runs without hooks, pager,
external diff, text conversion or the repository's filters, and never touches the network.

```powershell
ork git status --short
ork git diff --stat
ork git diff -- src/api.ts
ork git log --oneline -n 20
ork git show HEAD -- src/api.ts
ork git blame src/api.ts
```

- **Only these:** `status`, `diff`, `log`, `show`, `ls-files`, `rev-parse` and `blame`, and the subcommand comes first.
  Commit, push, checkout and anything that writes are refused (writing is for whoever holds that role, with the user's
  OK).
- **Also refused**, before git runs: `--output`, `--ext-diff`, `--textconv`, `--no-index`, `--contents`, `-c`, `-C`, `-O`,
  `--git-dir`, `--work-tree` and `--exec` (also abbreviated, with `=` or glued), and a path outside the card's folder
  (`..`, an absolute path, `:/`, `:(top)`).
- **Submodules (1.9.9).** Entering a submodule would run git inside it, with its own configuration: so
  `--recurse-submodules` is refused, and `--submodule` only works as `--submodule=short` (`--submodule`, `=log` and
  `=diff` are refused). The app already runs git with `diff.submodule=short` and `status.submoduleSummary=false`: a
  submodule shows only as a commit hash, and `status` does not summarize what changed inside it. Options that merely
  start with the name of a refused one (`--output-indicator-new=x`, `--ignore-rev abc` on `blame`) pass: the comparison is
  with the whole name or with `=`. For the same reason, `--ignore-submodules=none` and `=untracked` (also abbreviated, with `=` or a space) are refused with "use =all ou =dirty"; `=dirty` and `=all` pass. The app already runs `diff` and `status` with `--ignore-submodules=all`.
- **Output:** up to 200 KB; beyond that it is cut with a note saying how much was left out. 20 s per call.
- It is a verb for agents. The user's `ork` (key or MCP) does not get it.

## Building the team

| Command | What it does |
|---|---|
| `ork funcoes` | lists the saved roles, for use with `ork abrir --funcao` |
| `ork banda` | lists the bands on this floor and who sits inside each |
| `ork banda criar "Name" <card>…` | draws a frame around those agents: they all start talking to each other |
| `ork modelos` | the Claude and Codex models, the efforts each one accepts and the defaults |
| `ork modelo <card> [<model>] [--esforco level]` | changes the model and/or effort of a card you opened, while it is free; the card reopens and the conversation goes on. The answer says which effort stayed when only the model changed |
| `ork trocar <card> <claude\|codex\|shell>` | swaps the agent on a card you opened; place, name and links stay |
| `ork partitura` | lists the saved teams |
| `ork partitura usar "Name"` | raises that team beside you, linked to you |
| `ork partitura salvar "Name" [card]…` | saves those cards, or the whole floor, as a score |
| `ork catalogo importar <folder>` | turns the `.md` sheets of a folder into roles (below) |

### Team sheets

A team written outside the app — by hand, by another agent, copied from another project — is a folder of
Markdown files, one per role. Each has a header between `---` lines and a body that becomes the role's prompt:

```markdown
---
nome: Revisor
motor: Codex
nivel: forte
pasta: app
---
You review every change before it is pushed. …
```

- `nome` is required; the rest is optional. `pasta` is relative to the workspace folder.
- `motor` names the engine. **"Codex e Claude"** (or "Codex, Claude") creates **two** roles, one per engine,
  with the engine in the name; **"Shell com Claude"**, with no separator, is one card described in prose.
- `nivel` is matched to a preset of that engine by name: `forte`, `medio` or `rapido` in the preset's name.
  With no preset at that level it falls back to the engine's first preset, and the report says so.
- Importing again **updates by name** instead of duplicating, and **never deletes** a role: the folder may be
  part of a team, not all of it. A file without a header is skipped and named in the report.

## Working the canvas

| Command | What it does |
|---|---|
| `ork quadro` | reads the canvas: every card with number, name, place and size, and the links. `#n` follows the position: moving a card changes its number; the name is what stays |
| `ork mover <card>… --x N --y N` | places cards; with `--dx/--dy`, moves them from where they are |
| `ork arrumar [card]… --colunas N` | lays cards out in a grid, starting from the corner they were in |
| `ork nome <card> "New name"` | renames an agent card |
| `ork ligar <card> <card>` | draws the link: the two can now talk (only between cards you can reach) |
| `ork desligar <card> <card>` | removes the link |
| `ork anotar "text"` | writes a note on the canvas, below your card |
| `ork juntar <card>… [--soltar]` | groups cards so they move together |
| `ork ler <card>` | reads one card in full (the list cuts text at 60 characters); on a post-it, it gives the text (up to 8000 characters, with a warning if cut) |
| `ork apagar <card>…` | removes cards with no process behind them; an agent is `ork fechar`. Ctrl+Z undoes it |
| `ork janela "Workspace"` | opens a workspace in a window; `--novo "Name"` creates it first |

Everything the agent does to the canvas:

- **goes into the user's undo stack** — one Ctrl+Z takes it back;
- **never deletes anything**;
- **never touches** a locked card or a code card;
- **only reaches the floor currently on screen**.

## Code trees

Every agent card has file trees beside it — one per line of work. The files it writes appear there on their
own, with the git diff.

| Command | What it does |
|---|---|
| `ork arvore` | lists your card's trees and says which one is in use |
| `ork arvore nova "Name"` | creates a tree and starts using it for the next files |
| `ork arvore usar "Name"` | switches to a tree that already exists |
| `ork arvore mostrar <file>…` | opens those files as cards; `--arvore "Name"` picks where |
| `ork arvore dar "Agent" <file>…` | hands those code cards to another agent on the canvas |
| `ork arvore desfazer "Name"` | undoes the tree; its files go back to the main one |

## Kanban

The space's kanban (the same one as the Kanban page). An agent only reaches its own space's kanban, and its name
goes into each task's history.

| Command | What it does |
|---|---|
| `ork kanban [ver] [--coluna C] [--para Name\|eu\|ninguem] [--etiqueta e]` | the tasks by column, with who works on each; `ork kanban ver 12` shows #12 in full |
| `ork kanban criar "Title" [--descricao T \| --arquivo f.md] [--coluna C] [--para Name] [--etiqueta a,b] [--pasta P]` | creates a task; short title (what changes) and a description that starts with what it is, then Why and Done when, one line each (`--arquivo` only for a long description written for people); without `--coluna`, it starts in Fazendo (Demandas belongs to the user); with `--pasta`, it starts inside a folder of the column |
| `ork kanban pegar <n>` | you join the list of who works on it; from Demandas or from the delegate column it moves to Fazendo |
| `ork kanban soltar <n> [Name]` | you leave the list (removing someone else: only the coordinator and the user) |
| `ork kanban mover <n> "Column" [--posicao topo\|fim\|N]` | moves it to another column; the delegate column belongs to the user, the final column to the user and the coordinator |
| `ork kanban editar <n> [--titulo T] [--descricao T \| --arquivo f.md] [--etiqueta +a,-b] [--pasta P\|-]` | changes title, description, labels or folder (`--pasta -` takes it out of its folder) |
| `ork kanban pasta <n> ["name"]` | puts the task in a folder of its column (up to 40 characters); without the name, takes it out. If a folder with the same name already exists, ignoring case and accents, its spelling wins |
| `ork kanban atribuir <n> Name\|eu\|ninguem` | puts the agent on the list and tells it in its inbox (`ninguem` empties it) |
| `ork kanban entregar <n> Name\|ninguem` | only the user: the agent receives the full request and enters the list. `ninguem` (Retirar) brings the task back to the column it came from; delivering from Demandas or the delegate column moves it to Fazendo (to the coordinator, if the space has its column, to that column); the Feito column refuses it. Another agent never cancels someone else's delivery |
| `ork kanban comentar <n> "text"` | comments (also `--arquivo f.md`) |
| `ork kanban apagar <n> --confirmar` | sends it to the bin (the page restores it) |
| `ork kanban coluna criar "Name"` | also `renomear "Old" "New"` and `apagar "Name"` |
| `ork kanban auto` | the Auto column: the queue, the limit, and what is running on this PC (read-only for agents: putting a task in the queue opens an agent, which is the user's call) |
| `ork kanban auto rodar <n> [<n2> …] [--agente claude\|codex] [--funcao "Name"] [--modelo M] [--esforco E] [--permissao auto\|funcao\|edicoes\|sem-perguntas] [--onde andar\|espaco] [--duvidas voce\|"Name"]` | user only: puts the task in the queue and it runs by itself. Defaults: claude, permission `auto`, a new floor (`--onde andar`, needs a git folder). `sem-perguntas` only works on a new floor. `--duvidas` says who answers the agent's work questions: you (default) or the agent with that role |
| `ork kanban auto tirar <n>` | user only: takes it out of the queue; only one that has not started yet (a running one: close its agent) |
| `ork kanban auto limite <1 a 4>` | user only: how many tasks run at once, on the whole PC (default 1) |

`ork abrir --tarefa N` and `ork pedir --tarefa N` put the agent to work on task #N and quote the task in the request. `ork abrir shell --tarefa N` is refused: nothing opens.

**Folders (1.9.7).** Each column can group its tasks into collapsible folders (one per version, for example). An agent
puts a task into a folder with `ork kanban pasta` or `--pasta`. A task without a folder that reaches the final column
with a version label (`1.9.7`, `v2.0`) goes into that version's folder on its own; the user turns this off on the page.
Organizing many tasks at once (by version or by label) belongs to the user, through the column's ⋯ menu on the Kanban
page: there is no `ork` verb or MCP tool for it.

**Warning on create and edit (1.9.12).** It does not block: the task is created (or edited) anyway. If the description comes empty or is only a path, or the title goes past 80 letters, the reply has `Aviso: …` lines (the text is in Portuguese) after the first line (`#7 criada em "Fazendo".`), which does not change. Adjust with `ork kanban editar`. Editing only the tag does not warn.

**Column time limit (1.9.12).** How long a task may stay in a column before it turns amber is set only by the user, in the column's ⋯ on the Kanban page: there is no `ork` command and no MCP tool for it.

The `--arquivo` file may carry a UTF-8 BOM (Windows PowerShell's `Set-Content -Encoding utf8` writes one): `ork` strips it when reading, in every command.

## Flows

The space's flows (the same as the Fluxos page): automations as nodes, with a trigger and what to do next. The JSON
format, each node's settings and the rules are in [`fluxos.md`](fluxos.md). An agent only reaches the flows of its own
space. A flow is found by its name (case-insensitive) or by the start of it.

| Command | What it does |
|---|---|
| `ork fluxo [listar]` | the space's flows: on or off, triggers, folder, the last run and the files that fail to open |
| `ork fluxo ver "Name" [--json]` | one whole flow: nodes and links; `--json` returns the JSON that `criar` and `editar` take |
| `ork fluxo criar --arquivo f.json [--pasta "F"]` | creates from the JSON (the name goes inside it); born off; `--pasta` is a folder that already exists |
| `ork fluxo editar "Name" --arquivo f.json` | replaces the name, nodes and links with the JSON |
| `ork fluxo ligar "Name"` / `ork fluxo desligar "Name"` | turns it on or off |
| `ork fluxo rodar "Name"` | runs it now, through the Manual trigger, and shows what each node did: a `saída:` line per node, with its first output item (up to 200 letters; `+N` when more came out). A Se shows `saída 1:` and `saída 2:` |
| `ork fluxo execucoes "Name" [--n 10]` | the last runs: result, time and the node that failed |
| `ork fluxo apagar "Name" --confirmar` | deletes the flow and its runs, for good |

Rules for the agent:

- **Code, HTTP, MCP tool or Shell command:** the flow is born (or stays, when edited) off, and `ligar` is refused. Only the user
  turns it on, on the page, seeing those nodes. `rodar` also refuses while the user has not approved those nodes.
- **Who receives:** where a node talks to an agent (message `para` and `entregaPara`, Query `agente` and `responsavel`), the
  JSON takes a card id, `{ "id": "maestro", "nome": "…" }` (the space's coordinator, if there is one) or, since 1.9.9,
  `{ "id": "funcao", "nome": "Revisor" }`: the live agent (Claude or Codex) with that role **at the moment of the firing**.
  With nobody open, the message gives `sem-destino` and the flow stays on. Details in
  [`fluxos.md`](fluxos.md#who-receives-an-agent-or-a-role).
- **Reach:** the flow only cites cards the agent reaches (link, band or one it opened): the message target, who gets
  the delivery, who the trigger watches and the command's shell. A message with no `entregaPara` sends the delivery
  back to the agent itself. At every firing, messages and the trigger are checked again (the command's shell is not:
  the user saw it when turning the flow on); out of reach, the flow skips that turn, and without the agent's card a
  flow with a message turns off.
- **Local network:** the allowed local addresses (`rede.locaisPermitidos`) only change on the page, by the user. A `rede` in an agent's JSON is ignored,
  the flow stays as it was and the answer carries a warning.
- **Credential:** the HTTP node cites only the name of a credential the user saved. There is no command to read or
  create a credential.
- Creating, editing, turning on, turning off and deleting by an agent show in the corner of the user's window.

---

## Example: delegate and wait

```powershell
# open a reviewer with a defined role and a first request, and wait for the answer
ork abrir codex --nome "Revisor" --funcao "Revisor" --pedido "Read src/main/janelas.ts and point out risks" --esperar

# read what it answered
ork ver "Revisor" --linhas 40

# it stopped on a menu prompt: answer it
ork teclas "Revisor" enter

# done: close it
ork fechar "Revisor"
```
