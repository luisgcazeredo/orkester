<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/orkester-escuro.png">
  <img src="docs/orkester.png" alt="Orkester" height="80">
</picture>

**Run a team of coding agents on an infinite canvas — and draw who talks to whom.**

![version](https://img.shields.io/github/v/release/luisgcazeredo/orkester?label=version&color=4060e8)
![platform](https://img.shields.io/badge/platform-Windows%2011%20x64-4060e8)

English · [Português](README.pt-BR.md)

Claude Code, Codex and the terminal (PowerShell on Windows) run for real inside the cards, next to sticky notes, files and sketches.
The line you draw between two cards is the permission for one agent to talk to the other.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/fotos/1-quadro-escuro.png">
  <img src="docs/fotos/1-quadro-claro.png" alt="Four agents on the Orkester canvas, linked by lines, next to a code viewer">
</picture>

*A team on the canvas: the coordinator splits the work, the lines say who can talk to whom, and the code viewer shows what the agent changed. Sample project; agent messages are staged. The screenshots show the app in Portuguese.*

---

## Why

A coding agent handles one task at a time, and handles it well. When the work grows, everyone reaches for the
same answer: open more terminals. At that point the bottleneck stops being the agent and becomes you — half a
dozen identical windows, none of them aware of the others, and the only way for one agent to build on
another's work is for you to copy and paste between them.

Orkester replaces that stack of windows with a canvas. Every terminal becomes a card with a name, a place and
a role; you draw a line between two cards, and from there the agents talk to each other on their own. The
arrangement that used to live only in your head becomes something you can see, save and reuse on the next
project.

Three ideas hold the rest together:

- **The canvas is the state.** Position, name, group and link are not decoration — they are how the app
  decides who can reach whom. Dragging a card inside a group *is* adding it to the team.
- **The link is the permission.** An agent only talks to the agents it is wired to. No loose agent
  broadcasting to the whole board.
- **The agent has hands.** Inside any terminal on the canvas there is the `ork` command: with it an agent
  opens new sessions, delegates, reads the screen of whoever it is linked to, rearranges the canvas and
  assembles its own team. Outside the app, the command refuses to run.

## Features

| | |
|---|---|
| **Real terminals** | Claude Code, Codex or a terminal (PowerShell on Windows) inside a card, with scrollback, zoom and copy. They survive workspace switches and resume the conversation when the app reopens. |
| **Delegation** | An agent opens another one already carrying context, waits for the answer, reads the screen, replies to menus and closes what it opened. |
| **Roles** | Name + prompt + folder. An agent is born knowing its part instead of being born empty. |
| **Bands** | Groups drawn as a frame: whoever sits inside talks to everyone else inside. |
| **Scores** | Whole teams saved — agents, roles, briefings, links, bands — raised at once in a new workspace, on any project. |
| **Routines** | A request typed into a card every X minutes, daily or weekly. If the terminal is busy, waiting on a question or finished, the routine skips its turn instead of typing in the middle of the work. |
| **Chat** | Talk to Claude or Codex in the card: the conversation in messages, with the approval key, or the terminal, with the same thread |
| **Kanban** | A board per space, with tasks, columns, comments, and an Auto column that runs tasks with an agent |
| **Flows** | Automations drawn as nodes, in the style of an automation canvas: a trigger (a Kanban task changing column, a delivery, an agent that stopped, a clock or a button) and what to do — a message to an agent, a task, a notice, a condition, isolated JavaScript, an HTTP call with an encrypted credential. Guards against loops and excess, a run history, and anything that runs code or talks to the internet only turns on with your confirmation. Guide: [`docs/fluxos.md`](docs/fluxos.md). |
| **Floors** | Isolated copies of the repository through `git worktree`, so two teams can work on the same project without stepping on each other. |
| **Code trees** | The files an agent touches become cards beside it, with the git diff, grouped by line of work. |
| **Several windows** | Each workspace opens in its own window, and the app reopens the ones you had open, where you had them. |
| **The rest of the canvas** | Sticky notes stored as `.md`, text, attachments, an embedded browser, freehand drawing, undo for everything, light and dark themes. |

<p align="center">
  <img src="docs/fotos/2-chat.png" alt="Chat with the agent in messages, the team beside it, and an approval request before a file changes">
</p>

*The same conversation as messages, with the team beside it. The agent asks for your approval before changing a file.*

<p align="center">
  <img src="docs/fotos/3-kanban.png" alt="Kanban board with the Auto column running one task and the others waiting in line">
</p>

*Put a task in the Auto column and an agent runs it. The others wait in line.*

<p align="center">
  <img src="docs/fotos/4-fluxos.png" alt="A flow drawn as nodes: a trigger reads a task and sends a message to an agent">
</p>

*A task moved to Review? The flow reads it and sends the right message to the agent. Sample project; agent messages are staged.*

## Download

**[Download the installer →](https://github.com/luisgcazeredo/orkester/releases/latest)**

**Windows 11 x64**: one file, `Orkester-Instalador-<version>.exe` (about 120 MB). Run it and the app installs for your user only — no admin
rights — and puts an **Orkester** shortcut on the desktop and in the Start menu. Requires **Windows 11
x64**; nothing else needs to be installed.

Two things you should know before running it:

- **Windows will warn you.** The installer is not code-signed, so SmartScreen shows "Windows protected your
  PC". Click **More info → Run anyway**. If that bothers you — and it is a fair thing to be bothered by —
  build it yourself from the source instead; the instructions are below.
- **The agents are not included.** Orkester runs the terminals; `claude` and `codex` are separate tools with
  their own accounts, and you install them yourself. Without either, the terminal cards still work.

Your boards live in `%USERPROFILE%\.orkester` — the canvas as JSON and sticky notes as `.md`, readable
outside the app — and are not deleted when you uninstall.

What changed in each version: [Releases](https://github.com/luisgcazeredo/orkester/releases).

## Build from source

Requires **Node 24** and **Windows 11 x64** (Linux: in test). Tested with Claude Code 2.1.357 and Codex 0.177.4.

```powershell
git clone https://github.com/luisgcazeredo/orkester.git
cd orkester/app
npm install
npm run instalar   # builds the installer and installs the app on this machine
```

For development:

```powershell
npm run dev        # app with hot reload
```

The project's test tools are not part of this repository, so the `provas`, `autoteste`, `autoteste:curto` and `medir` scripts do nothing useful here (`provas` passes with 0 tests).

## User manual

New to Orkester? **[`docs/manual.md`](docs/manual.md)** walks through every page, button, menu and shortcut: the
canvas, agent cards, Chat, links, bands, scores, floors, the Reader, Routines, Agents, Kanban, Flows,
Settings (appearance, connections, credentials, shortcuts) and own pages, plus where your data lives and common problems.

## The `ork` command

Inside any terminal on the canvas, the agent has a command of its own:

```text
ork quem                      who you are and who you are linked to
ork abrir claude|codex|shell  a new session beside you, already linked
ork pedir <name> "…"          send a request and wait for the answer
ork ver <name>                read its screen without sending anything
ork banda criar "Name" …      put a frame around agents so they all talk
ork partitura usar "Name"     raise a saved team beside you
```

Those are six of 38 verbs. **The full reference is in [`docs/ork.md`](docs/ork.md).**

## Connect your own Claude (MCP)

The `ork` command is for agents *on* the canvas. To drive the canvas from **outside** — your own Claude Code,
Claude Desktop, Codex, any MCP client — open Configurações › Conexões (the gear, then Connections), generate a key and
paste the snippet the app gives you. The client can then read the board, open agents, raise saved teams, import
team sheets, work the Kanban and the flows, acting as you. Orkester has to be open.

**Tools, configuration and what the key does and does not protect: [`docs/mcp.md`](docs/mcp.md).**

## Your own pages

Write a page in plain HTML, CSS and JavaScript, no build step, and add it to the page bar with **+**, isolated from
your PC. It can show the team live, send requests to agents you link to it, keep its own data and talk to APIs you
allow. The builder's guide (the `orkPagina` API, permissions, limits, ready-made recipes and how to ask an agent to
build one): **[`docs/paginas.md`](docs/paginas.md)**.

## Under the hood

Electron · React · TypeScript · xterm.js · node-pty.

The canvas logic lives in pure modules, separate from the screen.

```text
app/src/shared/    pure canvas rules (bands, scores, agent swap, routines, windows, files)
app/src/main/      main process: terminals, `ork` verbs, data on disk
app/src/renderer/  the canvas, in React
app/src/cli/       the `ork` command the agent calls
app/src/mcp/       the MCP server an outside client runs
docs/              the user manual, the `ork` and MCP references and the flows and own-pages guides
```

## Status

In daily use on Windows 11 x64. **Linux is under test**: the AppImage is a test package, with no official installer. Nobody has used the app's screen on Linux yet.

### Install on Linux (test build)

- **Linux (x64)**: download the `.AppImage`, run `chmod +x Orkester-*.AppImage`, then open it. It needs `libfuse2` (on Ubuntu: `sudo apt install libfuse2`).
- On Linux the app has no tray icon: closing the last window stops the running flows and Auto tasks, and Orkester warns you first.

## License

GNU General Public License v3.0 or later (GPL-3.0-or-later). See [LICENSE](LICENSE). © Luís Azeredo.

