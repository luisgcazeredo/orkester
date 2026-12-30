<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/orkester-escuro.png">
  <img src="docs/orkester.png" alt="Orkester" height="80">
</picture>

**Your coding agents side by side on one canvas, and you draw who talks to whom.**

![version](https://img.shields.io/github/v/release/luisgcazeredo/orkester?label=version&color=4060e8)
![platform](https://img.shields.io/badge/platform-Windows%2011%20x64-4060e8)

English · [Português](README.pt-BR.md)

Orkester is an app for people who use **Claude Code** or **Codex** and keep losing track of their terminal windows.
Each agent becomes a card on an infinite canvas, with a terminal or a chat. Draw a line between two cards and they
can talk: hand over tasks, read each other's screens and deliver results, with no copy and paste on your side.

**[Download for Windows 11 →](https://github.com/luisgcazeredo/orkester/releases/latest)** · Linux in beta, same page · Free and open source (GPL-3.0)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/fotos/1-quadro-escuro.png">
  <img src="docs/fotos/1-quadro-claro.png" alt="Four agents on the Orkester canvas, linked by lines, next to a code viewer">
</picture>

*The coordinator splits the work, the lines say who can talk to whom, and the code viewer shows what the agent changed. Sample project; agent messages are staged. The screenshots show the app in Portuguese.*

## What it solves

One agent handles one task at a time. When the work grows, you open more terminals and become the messenger
between them. With Orkester:

- **You see the whole team.** Every agent has a name, a place and a role, and the canvas is saved.
- **Agents talk to each other.** Only those linked by a line, or placed in the same group (a band).
- **An agent can build its own team.** Ask it to "open a Codex to review your work" and the new card appears beside it, already linked.
- **You build the screens you miss.** A dashboard, a button, a tool of your own: the page sits in the sidebar and talks to your agents.

Use it your way: two agents side by side or a whole team, with or without a coordinator.

## Build your own pages (+)

Orkester doesn't stop at the screens it comes with. With the **+** button you add **a screen of your own** to the
sidebar, made for the way you work, and it talks to your agents.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/fotos/5-paginas-escuro.png">
  <img src="docs/fotos/5-paginas-claro.png" alt="A custom page in Orkester: four agents and what each one is doing, four ready-made request buttons, the answers and the weekly goals">
</picture>

*A sample page: the team live, ready-made requests for the right agent, the answers and the weekly goals. Sample project; agent messages are staged.*

**Don't code? Ask an agent.** Click **+ › Pedir a um agente** (ask an agent), describe the screen you want and pick who
builds it. If you'd rather do it yourself, a page is just a folder with HTML, CSS and JavaScript: no build, no server.

A few things you can make:

- **A team dashboard:** who is free, who is working and who stopped at a question, live.
- **Buttons with ready-made requests:** one click sends "run the tests" or "sum up the day" to the right agent, and the answer comes back to the page.
- **Your tools in one place:** data from GitHub, ClickUp or your own API, plus tools from MCP servers.
- **Whatever your day is missing:** weekly goals, checklists, counters, metrics from a service on your PC.

**You decide what each page can do.** It runs isolated, can't read your files and never sees your API keys. Every
permission is shown before you add the page, and you can revoke it later. Pages are off by default: turn them on from the **+** itself.

**[Guide to pages, with recipes ready to copy →](docs/paginas.md)**

## Features

| | |
|---|---|
| **Real terminals** | Claude Code, Codex or PowerShell inside a card. They stay alive when you switch workspaces and resume the conversation when the app reopens. |
| **Chat** | The same conversation as messages, with approval requests on screen. Go back to the terminal whenever you like. |
| **Delegation** | An agent opens another one with context, waits for the answer and closes what it opened. |
| **Kanban** | Tasks per workspace. In the **Auto** column an agent picks up a task and works on its own; the others wait in line. |
| **Flows** | Automations drawn as nodes: when something happens (a task changes column, an agent stops, a set time), send a message, create a task or call an API. |
| **Saved teams and roles** | Save a team with its roles and links, and bring it up again on any project. |
| **Floors** | A copy of the repository through `git worktree`, so two teams don't edit the same files. |
| **Code viewer** | The files each agent touched become cards, with the git diff. |
| **Account usage** | How much of Claude and Codex you have used. You can switch Claude accounts without losing your conversations; the switch applies to the whole computer. |
| **And more** | Routines, a Markdown reader, several windows, sticky notes, a browser on the canvas, drawing, light and dark themes. |

<p align="center">
  <img src="docs/fotos/2-chat.png" alt="Chat with the agent in messages, the team beside it, and an approval request before a file changes">
</p>

*The agent asks for your approval before changing a file.*

<p align="center">
  <img src="docs/fotos/3-kanban.png" alt="Kanban board with the Auto column running one task and the others waiting in line">
</p>

*Put a task in the Auto column and an agent runs it.*

<p align="center">
  <img src="docs/fotos/4-fluxos.png" alt="A flow drawn as nodes: a trigger reads a task and sends a message to an agent">
</p>

*A task moved to Review? The flow reads it and sends the right message to the agent. Sample project; agent messages are staged.*

## Download and install

**[Open the latest release →](https://github.com/luisgcazeredo/orkester/releases/latest)**

**Before you start**

- **The app's interface is in Portuguese.** Button names below are shown as they appear on screen. This README and the manual are in English.
- **Claude Code and Codex are installed separately**, with your own accounts. Orkester includes neither. Without them, the terminal cards still work. Tested with Claude Code 2.1.357 and Codex 0.177.4.

**Windows 11 x64:** download `Orkester-Instalador-<version>.exe` (about 120 MB) and run it. It installs for your user only, with no admin rights.
The installer is not code-signed, so SmartScreen shows "Windows protected your PC": click **More info → Run anyway**.
If you prefer, [build from source](#build-from-source).

**Linux x64 (beta):** download the `.AppImage`, run `chmod +x Orkester-*.AppImage` and open it. It needs `libfuse2` (on Ubuntu: `sudo apt install libfuse2`).
There is no tray icon: closing the last window stops running flows and Auto tasks, and Orkester warns you first.

## Your first 5 minutes

1. **Pick your project folder.** On first launch the app asks **Onde fica o seu projeto?** (where is your project?).
2. **Open an agent.** In the top bar, click **Terminal** and choose **Claude Code** or **Codex**.
3. **Talk to it.** Click the card and type as you would in any terminal.
4. **Open a second one and link them.** Hover over a card and drag one of the dots onto the other card. Now they can talk.
5. **Let the agent build the team.** Ask the first one to "open a Codex to review your work".

Press **?** on the canvas to see the shortcuts, and **Ctrl+K** to search for anything.

## Good to know

- **A line organizes who talks to whom.** It does not sandbox the agents: they all run as your own user, just like in a terminal.
- **The app writes into the Claude and Codex folders**, if they exist: it saves the `orkester` skill in `~/.claude/skills` and `~/.codex/skills`, so agents learn the `ork` command. In `~/.codex/rules` it adds a rule that lets Codex run `ork` and a few read-only git commands without asking for approval.
- **Your data stays on your computer**, in `%USERPROFILE%\.orkester` on Windows. Uninstalling does not delete it.

## Documentation

- **[User manual](docs/manual.md):** every page, button and shortcut, and common problems.
- **[The `ork` command](docs/ork.md):** what agents use on the canvas to open, ask, read screens and tidy up.
- **[MCP](docs/mcp.md):** drive the canvas from outside, with your own Claude Code, Claude Desktop, Codex or any MCP client. Generate a key under **Configurações › Conexões** (Settings › Connections).
- **[Flows](docs/fluxos.md):** how to build automations.
- **[Own pages](docs/paginas.md):** your own HTML, CSS and JavaScript pages inside the app, isolated and limited to what you allow.
- **[What changed in each version](https://github.com/luisgcazeredo/orkester/releases)** · **[Security](SECURITY.md)**

Found a problem, or using it on Linux? Tell me in [Issues](https://github.com/luisgcazeredo/orkester/issues).

## Build from source

Requires **Node 24** and **Windows 11 x64** (Linux: beta). Tested with Claude Code 2.1.357 and Codex 0.177.4.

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

**Tests:** the project has automated tests, which run in CI on Windows and Ubuntu. They are kept in a private repository, so in this copy `npm run provas` finds none, and the `autoteste`, `autoteste:curto` and `medir` scripts do not work.

Want to change the code? Start with [ARCHITECTURE.md](ARCHITECTURE.md), a short map of the parts, and [CONTRIBUTING.md](CONTRIBUTING.md).

Built with Electron, React, TypeScript, xterm.js and node-pty. The code is in [`app/src`](app/src).

## License

GNU General Public License v3.0 or later (GPL-3.0-or-later). See [LICENSE](LICENSE). © Luís Azeredo.

