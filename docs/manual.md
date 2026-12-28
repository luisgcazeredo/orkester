# Orkester user manual

English · [Português](manual.pt-BR.md)

[//]: # "Manual checked against the code of 1.9.6 (base 0278334 + A2 Configurações + Fluxos), on 23/11/2026, and updated with the 1.9.7 deliveries (API and MCP in pages, external MCP servers, Kanban folders, D1 to D6) on 24/11/2026, and with 1.9.9 (changing a space's folder and the first-opening question, flows by role, Connections in two groups, the 1.9.8 leftovers) on 01/12/2026, and with 1.9.15 (team timeline, "Pede aprovação", model menu, coordena badge) on 10/12/2026, and with 1.9.16 (Codex in chat, account usage, function photo, team waits for you and the tree panel) on 14/12/2026, checked against the code by search. Each section cites where it came from, in a comment like this one, invisible on GitHub and in the app's Leitor. An HTML comment would show as text in the Leitor, hence this form. Paths relative to app/src/."

This manual is for someone who has never seen Orkester. It explains every page, button, menu and shortcut, in the
order you will run into them. The technical references live in other files: the agents' command in
[`ork.md`](ork.md), the MCP server in [`mcp.md`](mcp.md), the guide to building flows in [`fluxos.md`](fluxos.md)
and the guide to building your own pages in [`paginas.md`](paginas.md).

## Contents

1. [What it is](#what-it-is)
2. [First steps](#first-steps)
3. [The window](#the-window)
4. [The canvas](#the-canvas)
5. [Agent cards](#agent-cards)
6. [Chat](#chat)
7. [The other cards](#the-other-cards)
8. [Links, bands and scores](#links-bands-and-scores)
9. [Code viewer and code trees](#code-viewer-and-code-trees)
10. [Floors](#floors)
11. [Spaces and windows](#spaces-and-windows)
12. [The Leitor de Markdown page](#the-leitor-de-markdown-page)
13. [The Rotinas page](#the-rotinas-page)
14. [The Agentes page: roles, presets, model and effort](#the-agentes-page)
15. [The Kanban page](#the-kanban-page)
16. [The Fluxos page](#the-fluxos-page)
17. [Configurações: general, appearance, connections and shortcuts](#configurações)
18. [Own pages ("+")](#own-pages-)
19. [The team and the `ork` command](#the-team-and-the-ork-command)
20. [Connecting your own Claude from outside (MCP)](#connecting-your-own-claude-from-outside-mcp)
21. [Where the data lives](#where-the-data-lives)
22. [Tips and common problems](#tips-and-common-problems)

## What it is

Orkester is an infinite canvas where every terminal becomes a card. Claude Code, Codex and a plain terminal run for real
inside the cards, next to sticky notes, files, a browser and drawings. Three ideas hold the rest together:

- **The canvas is the state.** Position, name, group and link decide who can reach whom. Dragging an agent into a
  band is putting it on the team.
- **The link is the permission.** An agent only talks to whoever is linked to it by a cord (or sits in the same
  band).
- **The agent has hands.** Inside any terminal on the canvas there is the `ork` command: with it the agent opens
  other agents, delegates, reads the screen of whoever is linked to it and arranges the canvas.

It needs Windows 11 x64 (Linux is under test: see Operating systems). Tested with Claude Code 2.1.357 and Codex 0.177.4. Orkester does not ship Claude Code or Codex: install them separately, with your own
accounts. Without them, terminal cards work just the same.

## First steps

[//]: # "ui/ListaDeEspacos.tsx:22-39, ui/BarraFerramentas.tsx:119-259, quadro/Quadro.tsx:171-179"

1. **Install and open it.** The installer is not signed: Windows shows "O Windows protegeu o computador" (Windows
   protected your PC). Click **Mais informações → Executar assim mesmo** (More info → Run anyway).
2. **Say where your project is.** On the first opening Orkester already creates the space **Meu espaço**, with your
   personal folder, and asks **Onde fica o seu projeto?** (where is your project?). **Escolher pasta…** (choose
   folder) opens the Windows folder picker; **Usar a minha pasta: …** (use my folder, with the path) keeps the personal
   folder. Either answer ends the question, and it does not come back (if the picker is cancelled or the change is refused because of floors, the question stays open); **Esc** or a click outside only postpones it
   until you reopen the app. A space is a canvas tied to a folder: the terminals open in it and the Arquivos (files)
   start from it. Changed your mind? **Trocar a pasta…**, in the space menu ([Spaces and windows](#spaces-and-windows)).
   For one more project, **Novo espaço de trabalho** (new workspace) in the list on the left: give it a name and pick the
   **Pasta do projeto (onde os terminais abrem)** (project folder, where the terminals open) with **Escolher pasta…**
   → **Criar**.
3. **Open an agent.** In the toolbar at the top, click **Terminal** and choose **Claude Code**, **Codex** or
   **a plain terminal**. The card is born in the middle of the screen, already running in the space's folder.
4. **Talk to it.** Click the card to select it on its own: the keyboard now goes to the terminal. Type as you would
   in your usual terminal.
5. **Open a second agent and link the two.** Hover over an agent card: two dots appear on its sides ("Arraste até
   outro terminal para ligar", drag to another terminal to link). Drag from one of them to the other card. The line
   that stays is the **corda** (cord, the link): now the two can talk with `ork pedir`, `ork ver` and
   `ork entregar`.
6. **Let the agent build the team.** Ask the first one: "open a Codex to review what you do". It uses
   `ork abrir codex …` and the new card is born beside it, already linked.
7. **Explore.** Press **?** on the canvas to see the shortcut sheet, and **Ctrl+K** to search any card, floor,
   space or command.

## The window

[//]: # "casca/Casca.tsx:201-209, casca/BarraPaginas.tsx, paginas/configuracoes/abrir.ts, App.tsx:39-55"

- **Page bar** (the icon rail, left of everything). From top to bottom: **Quadro** (canvas), **Leitor de
  Markdown**, **Rotinas**, **Agentes**, **Kanban**, **Fluxos**; then a divider and your
  own pages ("Nome (página própria)"); then the **+** (own pages); and, at the foot, the **gear**, which opens
  [Configurações](#configurações) (general, appearance, connections and shortcuts). The page on screen is marked.
  Hover to see the name.
- **Space list** (right of the page bar). It only appears on the Quadro page; hide or show it with the
  "Mostrar ou esconder os espaços" button, in the top left corner of the canvas.
- **The page content.** The canvas stays alive when you go to another page: the terminals do not drop.
- **Window title**: "‹space› — Orkester ‹version›".

Each page's shortcuts only work while that page is on screen. There is no keyboard shortcut to switch pages: use
the bar or the palette (Ctrl+K), which has "Rotinas (página)", "Kanban (página)", "Fluxos (página)", "Agentes (página)", "Funções (página Agentes)",
"Presets (página Agentes)", "Partituras (página Agentes)", "Configurações", "Geral (Configurações)", "Aparência:
temas e cor de destaque (Configurações)", "Conexões (Configurações)" and "Atalhos (Configurações)".

## The canvas

### Toolbar (top, centre)

[//]: # "ui/BarraFerramentas.tsx:119-285, ui/menus.ts:322-334, estado/coresDeDados.ts"

| Button | What it does |
|---|---|
| **Selecionar (V)** | the normal tool: click, select, drag |
| **Terminal** | opens the terminal menu (below) |
| **Post-it (N)** | the next click on empty space creates a sticky note |
| **Anexar arquivo** | picks a file from disk and puts a card for it in the middle of the screen |
| **Árvore de arquivos de uma pasta** | picks a folder and puts a card with its tree |
| **Portal: navegador no quadro** | creates an embedded browser, opened on Google |
| **Texto (T)** | the next click on empty space creates a loose text |
| **Desenhar (D)** | pencil, rectangle, arrow and eraser, with 7 colours |

Clicking an active tool again goes back to Selecionar, and after you create a card the tool goes back on its own.

**Terminal menu:**

- **Agentes**: one button per preset (factory: Claude Code, Codex, a plain terminal). Creates the terminal in the middle
  of the screen.
- **Limit**: at most 32 terminals open at once.
- **Keys typed while the agent starts (1.9.18)**: what you type while the agent is still opening is kept and delivered when it is ready (before, it was lost). If the agent does not start within 25 s, what was kept is delivered anyway.
  of the screen.
- **Funções**: one button per role (a saved part with a prompt). The agent is born with the role's name and gets
  its prompt as the first request. With more than 8 roles, "Filtrar funções…" appears (Enter opens the first).
- **Times salvos (partituras)**: the scores (saved teams). Clicking raises the whole team.
- At the foot: **Editar presets…**, **Editar funções…** and **Times salvos (partituras)…** (they open the Agentes page on the
  right tab).

**Drawing bar** (with Desenhar on): **Lápis**, **Retângulo**, **Seta**, **Borracha** (E: pass over the strokes to
erase) and the colours. Clicking a stroke with Selecionar selects it; dragging moves it.

### Screen corners

[//]: # "ui/Controles.tsx:50-213, ui/Andares.tsx:262-301"

- **Top left**: "Mostrar ou esconder os espaços"; off the ground floor, the floor indicator (click goes back to
  the ground floor).
- **Top right**: **Arquivos e pastas (Ctrl+Shift+E)** opens the explorer on the right; **Ver tudo** frames all the
  content; **Tema claro / Tema escuro** switches the theme base.
- **The centre** stays where it is when the board's width changes (the side panel opens or closes, the Leitor opens, the window is resized): nothing is cut off or shifted.
- **Bottom right**: the **Andares** pill; **Mini-mapa**; **Speedometer**; **Agents working now**; and the zoom
  (**Diminuir (Ctrl -)**, the value in %, which goes back to 100% when clicked, and **Aumentar (Ctrl +)**).

**Mini-mapa**: a 200×130 thumbnail with one rectangle per card and the visible area. Click a point to take the
screen there (dragging inside it does not move).

**Agents working now** (1.9.17): the button shows the number, and clicking it opens the list of agents that work now, in all spaces: name, icon, state and how long ago. Clicking an agent switches space if needed and takes you to its card.

**Explorer on the right** ("Arquivos"): the space's (or the floor's) folder always stays pinned; **Abrir uma pasta
aqui** adds others, each with **Atualizar** and **Tirar do explorador** (the folder on disk is not touched). Right
click on a file: **Ver o código no quadro**, **Abrir no programa do sistema**, **Pôr o arquivo no quadro**,
**Anexar ao prompt de** ‹terminal›, **Mostrar na pasta**. On a folder: **Pôr a árvore no quadro**, **Anexar ao
prompt de**, **Mostrar na pasta**.

### Selection bar

[//]: # "ui/BarraSelecao.tsx:30-87"

A pill floats above whatever is selected: **Cor**, **Duplicar (Ctrl+D)**, **Agrupar (Ctrl+G)** (several items),
**Desagrupar (Ctrl+Shift+G)** (one group), **Tirar do grupo** (one item of a group), **Travar (não move nem
apaga)** / **Destravar**, **Apagar (Delete)** and **Mais opções** (the same menu as the right click). With several
items, it shows how many.

A **locked** card shows a padlock: it does not move, resize or get deleted, but it stays usable.

### Mouse

[//]: # "quadro/Quadro.tsx:112-310, quadro/MolduraNo.tsx:41-80, quadro/arrasto.ts, estado/selecao.ts:100-161"

| Gesture | Does |
|---|---|
| Drag on empty space, middle button, or **Space** + drag | moves the view |
| Wheel | scrolls the canvas |
| **Ctrl** + wheel, or pinch on the touchpad | zoom at the mouse point (10% to 200%) |
| **Shift** + drag on empty space | selection rectangle (adds to the selection) |
| **Shift** or **Ctrl** + click | adds to or removes from the selection |
| Drag a card | moves the whole selection; near the edge, the screen moves along |
| **Alt** while dragging | releases the guides' magnet (which snaps to edges and centres) |
| Esc in the middle of a drag | puts everything back in place |
| Handle on the corner of the selected card | resizes (an image does not distort) |
| Click an item of a group | selects the group; click again takes just the item |
| Double click on a sticky note or text | edits |
| Right click | menu for whatever is under the mouse |

### Keyboard

[//]: # "quadro/atalhos.ts:64-109, ui/Atalhos.tsx:20-61"

The shortcuts do not work while you type in a field, with a menu or dialog open, or with **a terminal selected on
its own** (then the key belongs to the terminal).

| Key | Does |
|---|---|
| **V** / **N** / **T** / **D** / **E** | Selecionar / Post-it / Texto / Desenhar / Borracha |
| **Esc** | cancels the gesture, clears the selection, leaves editing, closes an open layer, goes back to Selecionar |
| **Ctrl+Z** / **Ctrl+Y** or **Ctrl+Shift+Z** | undo / redo (each floor has its own) |
| **Ctrl+C** / **Ctrl+X** / **Ctrl+V** | copy, cut, paste (also between spaces and windows) |
| **Ctrl+D** | duplicates (40 px to the side; a duplicated terminal gets " (cópia)" and a new conversation) |
| **Ctrl+A** | selects everything |
| **Ctrl+G** / **Ctrl+Shift+G** | group / ungroup |
| Arrows (**Shift**: 10 px) | nudge the selection 1 px |
| **Delete** or **Backspace** | deletes |
| **Ctrl+=** / **Ctrl+-** / **Ctrl+0** | zoom in / out / 100% |
| **Ctrl+1** | see everything |
| **Ctrl+K** | palette: searches card, floor, space, flow or command (on any page) |
| **Ctrl+Shift+N** | new window (another space at the same time) |
| **Ctrl+Shift+E** | shows or hides the explorer on the right |
| **?** | the shortcut sheet |

**Paste** uses the system clipboard: copied cards come back as cards; a screenshot becomes an image card; short
text (one line, up to 60 characters) becomes a loose text; longer text becomes a sticky note. **Copying** cards and
pasting outside the app gives plain text (terminal name, sticky note content, file path, portal address).

### Command palette (Ctrl+K)

[//]: # "ui/Paleta.tsx:74-271"

"Buscar cartão, andar, espaço ou comando…". It opens with **Ctrl+K** on any page. Arrows choose, Enter runs, Esc closes. The search ignores accents. It
lists:

- **Comandos**: new terminal per preset, new sticky note, text, portal, attach file, folder tree, paste, new
  floor, new window, see everything, select everything, show/hide the mini-map, light/dark theme, shortcuts and
  the pages.
- **Cartões** of the floor on show (choosing one takes the screen to it and selects it).
- **Andares** and **Espaços** (one open in another window says "outra janela").
- **Fluxos** of the open space, by name, with "ligado" or "desligado" (on/off) beside it; choosing one opens it in
  the editor.

### Right-click menus

[//]: # "ui/menus.ts:126-690"

**On the canvas background**: Novo terminal ▸ (presets), Post-it, Texto, Anexar arquivo…, Árvore de uma pasta…,
Portal (navegador), Banda (grupo de agentes)…, Colar aqui, Andares ▸ (Novo andar…, Térreo, each floor), Selecionar
tudo, Ver tudo, Mini-mapa, Tema claro/escuro, Atalhos do teclado.

**On every card** (at the end of the menu): Cor ▸, Copiar, Recortar, Duplicar, Tirar do grupo, Trazer para frente,
Enviar para trás, Travar/Destravar, Apagar. Card colours: Sem cor, Azul, Roxo, Rosa, Vermelho, Laranja, Amarelo,
Verde, Cinza. Sticky note: Amarelo, Rosa, Azul, Verde, Roxo.

**With several items selected**: Cor, Copiar, Recortar, Duplicar; with an agent in the selection, **Salvar como
partitura…** and **Juntar numa banda…**; Agrupar/Desagrupar, Desfazer os grupos; **Alinhar** ▸ (left, centre,
right, top, middle, bottom; distribute horizontally and vertically, with 3 or more); Trazer para frente, Enviar
para trás, Travar; Apagar N itens.

**On a link**: Apagar ligação. **On a drawing**: Cor, Duplicar, Tirar do grupo, Apagar desenho.

The menus for agent, band, code, floor and space are in the section for each one.

[//]: # "nos/PostIt.tsx, nos/Texto.tsx, nos/Arquivo.tsx, nos/Imagem.tsx, nos/ArvorePasta.tsx, nos/Portal.tsx, nos/PortalChrome.tsx, ui/menus.ts:559-591, main/dados.ts:97-270"

| Card | How to create | What it does |
|---|---|---|
| **Post-it** | **N** and click on empty space; background menu; paste long text | Simple Markdown: `#` headings, `- ` lists, `- [ ]` tasks with a clickable box. Double click edits; Esc or a click outside leaves. Each sticky note is a `.md` file in `~/.orkester/espacos/<id>/notas/`, readable outside the app |
| **Texto** | **T** and click on empty space; paste short text | Loose text that grows with its content. Menu: **Tamanho** (Pequeno, Médio, Grande, Enorme), **Letra monoespaçada**; the colour is the letter colour. Empty on leaving = deleted |
| **Arquivo** | **Anexar arquivo**; "Pôr o arquivo no quadro" in the explorer | Icon by extension and the name. Double click opens it in the system program. Menu: **Abrir**, **Mostrar na pasta** |
| **Imagem** | paste a screenshot (Ctrl+V) | Up to 640×480 when it comes in. Stored in `~/.orkester/espacos/<id>/imagens/` |
| **Árvore de pasta** | **Árvore de arquivos de uma pasta**; background menu; explorer | The folder's tree, with **Atualizar**. Click opens folders; double click opens the file in the system program |
| **Portal** | **Portal: navegador no quadro**; background menu; palette | A browser inside the card (see below) |
| **Desenho** | **D** | Pencil, rectangle and arrow; **E** erases |
| **Banda** | background menu or "Juntar numa banda…" | A team (see [Bands](#bands)) |
| **Código** | on its own, when the agent saves; "Ver o código no quadro" | See [Code viewer](#code-viewer-and-code-trees) |

### Portal (browser on the canvas)

[//]: # "nos/PortalChrome.tsx:28-314, nos/Portal.tsx:57-128, nos/endereco.ts, main/navegador.ts:9"

- If the PC has Chrome, the portal uses the app's own Chrome; otherwise, a fallback embedded browser.
- Bar: **Voltar**, **Avançar**, **Recarregar**, the address (Enter navigates; text with a space becomes a Google
  search), **Abrir esta aba na janela do Chrome** (to sign in with a passkey or use an extension; afterwards,
  **Trazer a página de volta para o quadro**) and **Abrir no seu navegador de sempre**.
- When not selected, the card shows "Clique para usar a página" (click to use the page). Selected on its own,
  mouse, wheel and keyboard go to the page (Ctrl+wheel is still the canvas zoom; Ctrl+A/C/X/V/Z/Y edit in the
  page).
- The site's dialogs become app windows ("A página diz", "A página pergunta", "Sair da página?"); a pop-up from the
  site becomes another portal card beside it.
- Sign-ins live in a profile of their own, separate from your browser (`~/.orkester/navegador`). To delete them:
  Configurações › Conexões, **Portais** tab, **Limpar login**.

## Agent cards

[//]: # "nos/PecaTerminal.tsx:16-167, terminal/CorpoXterm.tsx:18-177, estado/caixas.ts:42-49, estado/nos.ts:37-114, ui/menus.ts:532-556"

### Opening

With the **Terminal** button (preset, role or team), with the background menu **Novo terminal**, or with the
palette. An agent can also open another one with `ork abrir`. The card is born at 800×500, with the name of the
preset or role (a repeat on the same floor gets " 2", " 3"…). A role types its prompt as the first request as soon
as the agent is ready. Claude gets a conversation id when it is born, and Codex has its own discovered later: when
the app reopens, the conversation resumes.

**An agent that opens stopped at a question** (for example, "trust this folder?"). The first request is neither lost
nor typed on top of the question: it is kept, waits for the answer and is typed only then, with nobody typing in the
card. If **10 min** pass with no answer, the card is closed or the agent is swapped, the request is **not** typed and
whoever opened the card (or whoever took over its role with `ork passar`) gets the warning "…o primeiro pedido NÃO
foi enviado". If the opener closed the card on purpose, there is no warning. On a card opened by the interface
(button, role, **Entregar a…**) there is nobody to warn: the card gets the **⚠ pedido?** badge with "o primeiro
pedido NÃO foi digitado".

### Header

From left to right:

- the engine icon (Claude, Codex or shell) and the **name**;
- the terminal's **number** on the floor;
- **model · effort** (e.g. `opus · xhigh`); when none was chosen, it says `padrão` (default) in soft text, e.g. `opus · padrão`;
- the **agente** badge: this card was opened by an agent through `ork`;
- the **#N** badge: the Kanban task it is working on (click opens it in the Kanban);
- the **⚠ pedido?** badge: the first request may not have gone out (the text says which case: written and not
  sent, could not confirm, the agent did not become ready…). Look at the screen before repeating; clicking
  dismisses the warning;
- the **⚠ misturou** badge: you typed while a message of the app was about to go in, so the app let it go (no Enter, nothing pasted over your text). Whoever sent it gets `não enviado: o usuário escreveu no campo` (not sent: the user wrote in the field), and the message leaves the inbox. The badge goes when you clear the field or send what is there, or when you click it (the click only dismisses the badge). The inbox moves again once the field is empty. Esc alone does not count as typing.
- the **envelope with a number** badge: the **inbox**, messages from other agents waiting to go in. Orkester types
  one at a time, only when the agent is free and you are not typing in it. The tooltip gives the reason for the
  wait: "ele está trabalhando" (it is working), "ele está numa pergunta" (it is at a question), "você está
  escrevendo aqui" (you are typing here), "há texto seu no campo, ainda não enviado" (there is unsent text of yours
  in the field), "o processo está encerrado" (the process has ended)… If you have already cleared the field and
  the badge persists (it turns red), click it to release. A long request goes out on its own: even when the text does
  not fit in the input field (Claude shows "↑ N more"), the app finds the field and presses Enter, so there is no
  need to unblock it by hand. If you press Enter yourself first, the message is closed as **uncertain** about 2 s
  later with "saiu do campo sem o Enter do app (Enter à mão, ou apagado)" (it left the field without the app's Enter —
  pressed by hand, or erased), and whoever asked gets a short note instead of the "NÃO foi enviado" (not sent) alarm. The
  opposite is also handled: if Claude's field is scrolled and the end of the request is out of sight ("↓ N more"), the
  app does not paste the next message on top or press an extra Enter.

The header does not show the state (free, working…). That appears in the **Agents working now** list (bottom
right corner) and on the **Agentes** page.

### The terminal

- **To type, select the card on its own** (one click). Before that, the card drags from any point and the wheel
  moves the canvas.
- **Scrolling**: with the card active, the wheel scrolls the history (5000 lines).
- **Copy**: **Ctrl+C** copies when there is selected text (with no selection, it goes to the program, as
  interrupt); **Ctrl+Shift+C** only copies. **Ctrl+V** pastes.
- **Zoom**: the terminal follows the canvas zoom (sharp up to 200%). There is no terminal-only zoom.
- **Off screen** for more than 20 s: the card stops drawing and shows "fora da tela · o processo continua" (off
  screen, the process continues).
- **Process ended**: "Processo encerrado (código N)." with **Abrir de novo**.
- **The card's folder is gone**: if the folder no longer exists (or a network folder was not released), no process opens, not even a shell, so the agent is never started in another folder. The card shows "A pasta deste cartão não existe mais." (this card's folder no longer exists) with **Abrir de novo**, and its chip reads "encerrado".
- **Clearing the context**: there is no button; an agent does it with `ork limpar <name>` (`/clear` in Claude,
  `/new` in Codex), or you type the client's own command in the terminal.

### Footer

- the **folder** the terminal runs in (full path in the tooltip);
- **paperclip** "Anexar arquivo ou pasta ao prompt": picks a file or folder and **writes the path** on the agent's
  line (the file is not sent; the agent reads it from disk);
- **code**: this agent's viewers (code cards) (open, collapse all, close all). See
  [Code viewer](#code-viewer-and-code-trees).

Dragging a file from Windows onto the canvas does not work; use the paperclip, **Anexar arquivo** or the explorer.

### Agent card menu

**Renomear…**, **Visor do código** ▸, **Trocar o agente** ▸ (another preset in the same place, with the same
name, links and tree; the role is delivered again), **Rotinas…** (opens Rotinas with this card chosen), **Ver
tarefas dele** (Kanban filtered; does not appear on a shell), **Salvar como partitura…**, **Anexar ao prompt** ▸
(Arquivo…, Pasta…), and the common items.

### Closing

**Delete**, **Apagar** in the menu or the bin on the selection bar. Deleting the card ends the process. **Ctrl+Z**
brings the card back, and the terminal opens again.

### Roles, presets, model and effort

- **Preset**: what appears on the Terminal button. Name, engine and the command typed into the terminal when the
  terminal opens.
- **Função** (role): a part written once. Name, prompt (goes as the first request), optional folder, model and
  effort.
- **Model and effort**: chosen in the presets and roles (the role wins over the preset), on the Agentes page. They
  are not chosen from the card. Efforts: `low`, `medium`, `high`, `xhigh`, `max` and `ultra` (`ultra` only in
  Codex). Suggested models: Claude `fable`, `opus`, `sonnet`, `haiku`; Codex `gpt-5.6-terra`, `gpt-5.6-luna`. An
  agent switches the model of a free card it opened with `ork modelo <card> <model> --esforco <level>` (the
  conversation continues); you, through MCP (`trocar_modelo`).

Details in [The Agentes page](#the-agentes-page).

## Chat

Claude and Codex have a chat; shell does not. A Claude or Codex card is either **in chat** (the conversation as messages, with no terminal screen) or
**in terminal** (the usual one). It is the same agent and the same conversation: switching closes one way and opens the
other, resuming the conversation in the same folder. Shell stays in terminal only. A card opened by the Auto
column also opens in terminal, for now.

### What it needs

- Claude Code installed as a **program** (`claude.exe`). If `claude` on your PC is a `.cmd` or `.bat` file (an npm
  install), the chat does not open: the card says so and offers **Open in terminal**.
- A Claude version that speaks chat mode. If the installed one does not, the card says `This Claude (2.1.x) does not
  speak chat mode.` and offers **Open in terminal**.
- The card's folder **trusted by Claude** (see [Folder Claude does not trust yet](#folder-claude-does-not-trust-yet)).

### Switching Chat│Terminal

In the card header, on the right, is the **Chat│Terminal** switch (the active part is highlighted).

- **Agent idle:** the switch happens at once. The card reopens the other way with the same conversation.
- **Agent working:** the click opens a menu:
  - **● Switch when done** (the default): the switch shows `→ Terminal when done ×`, and the switch happens when the agent
    is idle. The **×** disarms it.
  - **Interrupt and switch now**: stops the turn and switches straight away.
  - If a permission request is open, the menu warns that it **will be denied**.
- A switch loses: the open permission (it becomes denied), commands Claude left running in the background (they die with
  the process) and whatever was typed in the terminal's input field. What was already written to a file stays.
- The interrupted turn **stays in the conversation**, marked `Stopped here (you interrupted)`.

`ork` and MCP switch the engine under the same rules: see `ork motor` in the [`ork` guide](ork.md) and `trocar_motor`
in the [MCP guide](mcp.md).

### Tray and approval outside Windows (1.9.21)

- **Icon without a plate**: the app icon (taskbar, shortcut, installer) is the symbol without the white plate, on every system.
- **Linux**: there is no tray icon, so the app does not keep itself running in the background. When you close the last window and a flow is on or an Auto task is running, Orkester warns **"Há fluxos ligados / tarefas no Auto; ao fechar, eles param"** (Flows are on / Auto tasks are running; when you close, they stop) with **Fechar e parar** (Close and stop) and **Voltar** (Back).
- **Approval of dangerous commands in Codex (Linux)**: `rm -rf`, `sudo`, `doas`, `su`, `chmod -R`, `chown -R`, `dd`, `mkfs`, `shutdown`, `reboot`, `halt` and `poweroff` ask for your approval. This applies to Codex; Claude has no such rule in this version.
- **Old icon after installing on Windows**: it is the Explorer's icon cache. Unpin and pin the app again on the taskbar, or restart the Explorer (Task Manager › **Windows Explorer** › **Restart**).
- **Tests**: they run on the three systems in the private repository (manual dispatch).

## Operating systems (1.9.19)

Windows does not change in this version. Linux is **under test**: there is an AppImage package built by CI, with no official installer, and it is not ready for use yet.

- **Codex**: Orkester looks for `codex` on the PATH and also in the usual folders of each system (on Linux, `~/.local/bin`, `~/.npm-global/bin` and `~/.bun/bin`).
- **Tests**: the real-process tests run in the private test repository, on Windows and Linux, by manual dispatch.

- **Browser** (outside Windows): Orkester no longer uses PowerShell to close the profile browser. Closing it only reaches the app's own profile; your everyday browser is not closed.
- **Package in test**: an AppImage for Linux x64, built by CI, with **no official installer**.
## Codex in chat (1.9.16)

Codex has a chat too, like Claude. A Codex card **starts in chat** (one `codex app-server` process per card), and the
**Chat│Terminal** switch works for it. It is the same conversation (the Codex thread), and it comes back when you reopen the app.

- **Replies** carry the label `● Codex:`. Sending while a turn is open **steers** that turn (it does not queue).
- **Stop** interrupts the round, which stays as `Parou aqui (você interrompeu)` (Stopped here, you interrupted).
- **Model and effort** change without reopening the process: they apply from the next message, and the conversation goes on.
  The pill's menu lists the models of Codex itself.
- **Chat to terminal** reopens with `codex resume`, with the card's model and effort. **Terminal to chat** first needs the
  first reply (the message says "espere a 1ª resposta", wait for the first reply).
- **A Codex conversation that lives only in chat does not go dormant**: it opens straight away, without the Claude-style "Parou aqui (o app fechou)".
- Codex's terminal history is read into the chat (since 1.9.17); Claude's history does not apply to a Codex card.

**Approval requests.** A command or an edit shows on the card as it does for Claude. Codex offers several options, but
Orkester only uses **Accept** and **Refuse**. "Accept for the session" and "accept and allow the command for good" never
appear. **Accept and do not ask again in this conversation** with Codex switches the conversation to accept-edits mode. The
mode and the model apply from the next message. On Windows the request shows the command (PowerShell), not the diff.

**Folder not on Codex's trusted list.** Codex opens the chat in **any** folder: it runs there anyway. The first time, the card shows the note **Esta pasta não está na lista de confiáveis do Codex; ele roda aqui assim mesmo.** (This folder is not on Codex's trusted list; it runs here anyway.) There is no blocked card, no **Abrir em terminal** / **Escolher outra pasta** buttons and no hint for Codex. **Trust and the Confiar (Trust) button apply to Claude only**, and Orkester never writes `config.toml`. If Codex is not found, the card says "Reinstale o Codex
CLI, ou abra o cartão em terminal." (Reinstall the Codex CLI, or open the card in terminal.)

**Limits.** Tested version: Codex 0.177.4. Another version shows a warning but does not block. **workspace-write** lets Codex
write to the user's TEMP folder. The permission flags of a Codex command do not apply in chat: the card's mode applies
(`auto` by default). **Auto** with Codex still opens in terminal.

**Models.** The pill's menu and New conversation read the model list of Codex itself, once per window (an internal app channel, not an `ork` or MCP command). If the read fails, the fallback list applies. A new model that appears in Codex only shows in the list when the window is reopened.

**Not verified on screen:** the real Codex inside the app (the test uses a fake Codex; the real one was tested separately, by
script). The look of the buttons and of the block.

### History and live code (1.9.17)

- **Ask for approval with Codex**: the key works for Codex too, and the Nova conversa box is active. While `ork` waits for your answer, it can stay blocked for up to 100 s.
- **Terminal history**: when you open a Codex conversation that already had a conversation in the terminal, the block `── do terminal · carregando… ──` (from the terminal · loading…) appears, then the history. It is read without resuming the conversation and without writing anything. A long conversation: only the end is loaded, with the notice **Conversa longa: só o fim do histórico do Codex foi carregado.** (Long conversation: only the end of the Codex history was loaded.) If it cannot be read, the notice gives the reason and only what was already in the chat stays visible.
- **Live code**: when a Codex command writes files, at the end of the command the chat shows the diff of each file that changed (up to 5 files per command; the folder is read up to 2,000 files). A change only of BOM or of line ending (CRLF/LF) does not count. A big diff: only the start, with the notice **arquivo grande: só o começo do diff está à mostra** (big file: only the start of the diff is shown).

**Not verified on screen:** the `carregando…` block (with the test Codex the answer comes in milliseconds) and the cut-off and error notices.

### Permission mode

The **◇ Auto ▾** selector sits in the input bar. A new conversation starts in **Auto**. From most careful to most
open:

- **Plan**: only reads and writes a plan. Nothing changes until you approve it.
- **Ask**: asks your OK before editing files and before most commands.
- **Accept edits**: edits the folder's files without asking. Commands still ask.
- **Auto** (default): a Claude checker reviews each action and blocks the risky ones. It rarely asks.
- **No questions** (below a line): does everything without asking. Choosing it opens a confirmation, with **Turn on No
  questions** and **Cancel**. When on, the pill gets a red border and a triangle. Use it only for a task you would accept
  undoing.

Changing the mode takes effect at once, without reopening the conversation. Each card keeps its mode, and it carries over
a Chat/Terminal switch.

### Accept, reject and permission requests

When Claude wants to edit a file or run a command and the mode asks for your OK, the request appears **stuck just above
the input bar**, outside the scroll. An edit shows the diff (a new file shows all green); a command shows its text and the
folder. The buttons are always in view:

- **Accept**: lets it through.
- **Reject**: refuses. Claude gets the refusal and carries on.
- **Reject with a note…**: opens a field with the question "What should it do instead?". The note goes to Claude with the
  refusal; the button is **Reject and send the note**.
- **Accept and don't ask again in this conversation**: accepts and switches the mode to **Accept edits**.

With more than one request, the title shows `1 of 2` and they are answered one at a time, in order. After you answer, one
line stays in the conversation, such as `✓ Edited login.ts +40 −8 · accepted by you` or `✗ Rejected by you … "note"`.

**Only you answer.** No keyboard shortcut accepts a request, and no `ork` or MCP call answers for you. While a request
waits, an agent that asks about it sees `question` in `ork quem`.

### The conversation

- Your message appears in a block with a rule on its left. A message from another agent (`ork pedir`) appears with the
  label **from <name>**, so you know you did not write it.
- **Enter** sends; **Shift+Enter** breaks the line. **Esc**, with focus in the chat, stops the agent. While it works, the
  send button becomes **■ Stop**.
- If you send a message while the agent is busy, it goes into the queue (**Queued**) and enters when the agent finishes.
  The **×** removes it from the queue.
- Everything it does between two of its messages (read, search, run, edit, think) becomes **one collapsed group**, such as
  `▸ Read 3 files · searched "senha"`. A click opens the list, one action per line.
- While a turn runs, an **activity line** at the end shows what is happening now, such as `◐ Running npm test · 14 s`.
- **Live code:** while Claude writes a file, a fixed-height window appears (8 lines on the card, 14 on the Chat page)
  showing the end of the text as it grows. It does not push the conversation down. When it finishes, it becomes the line
  `Edited login.ts +40 −8`.
- **End of the turn:** the turn collapses into `▸ Worked 2 min · read 6 · ran 3 · edited 2`. Still visible are your message,
  Claude's answer and the changed files (up to 3 lines; with 4 or more, one line). A click on a file opens its diff in place.
- **Questions and plans:** when Claude asks a question or presents a plan, the card appears stuck above the bar, like the
  permission requests. If the card does not appear, the question comes as plain text and you answer in the bar.
- **Errors:** a command that failed shows inside the group, with `✗`. A turn error (usage limit, the process exited) becomes
  a red card that says what happened and what to do.

**Returned message.** If you write in a Claude conversation in a folder without trust and the chat cannot open, your first message
goes back to the text box. The block card shows the notice **A 1ª mensagem não foi; ela voltou para a caixa.** (The 1st message
did not go; it went back to the box.), which disappears after 15 s, the draft text while it exists, and a **Copiar** (Copy). With Codex there is no return: the message simply goes
button. There is no send field on the card. One draft per conversation.

### Folder Claude does not trust yet

Chat only runs in a folder Claude already trusts, because Claude in chat does not show the trust question. If the card's
folder is not trusted yet, the card body shows `Claude does not trust this folder yet.` and offers:

- **Trust the repository (<root>)**, when the folder is inside a git repository: the repository root becomes trusted, with
  everything inside it. Otherwise, **Trust this folder (<folder>)**.
- **Open in terminal**.

Trusting writes the trust to Claude's configuration file (`~/.claude.json`), and only your click does that. After you
trust it, the card reopens in chat.

### The Chat page (sidebar)

The **Chat** page in the sidebar lists the Claude conversations of the space, in four sections:

- **Waiting for you**: at the top, only when a conversation waits for you (a request, a question, a plan). The page's
  icon gets a number.
- **Only in chat**: conversations with no card on the Canvas (see [A conversation outside the Canvas](#a-conversation-outside-the-canvas)).
- **On the Canvas**: the chat cards, one group per floor.
- **Closed**: conversations you closed with **Close the agent**. Grey, folded by default; **Reopen** brings one back.

Each item shows its title, its state, the time since its last message and the last message or open request. A chat card
on the Canvas has a ▦ next to the time. A Maestro with a team shows 👥 and the number. The agents of a team do not get an
item of their own: they show in the Maestro's team panel.

The title is the first message you sent (the role's prompt does not count) until you rename it with the pencil.

### New conversation

**+ New conversation** opens a dialog:

- **Who**: the space's roles first, each with the first line of its prompt and its model; then the presets. Codex and
  shell are dimmed, with the reason "No chat for now: opens in terminal, on the Canvas", because only Claude has a chat.
- **Model · effort**: filled in by the usual rule (what you ask for, then the role, then the preset). A hint says where it
  came from. Changing the model resets the effort.
- **Folder**: the role's folder, or the space's. **Choose…** picks another.
- **Folder without trust**: **On the Canvas** and **+ Agente** wait for **Confiar** (Trust) on the folder before they open; a failure shows on the form, not in the chat.
- **Where it lives**: **Only in chat** (the default on this page) or **On the Canvas** (it gets a card).
- **First message** (optional): it becomes the title. **Start conversation** (Ctrl+Enter) creates the conversation and sends it.

New conversations start in **Auto**. **No questions** asks for the same confirmation as in the conversation bar.

A **coordena** badge marks the role that coordinates the space (the one that receives the demands of the
delegate column).

**How it acts (1.9.15).** The box **Pede minha aprovação antes de abrir ou fechar agentes, criar ou mover tarefas e ligar ou
rodar fluxos** (Ask my approval before opening or closing agents, creating or moving tasks and turning on or running
flows) sits between **Onde fica** and the first message. It starts checked or not from the default in Settings › General (Chat card), and
holds only for this conversation (the **Configurações › Chat** link goes to the default and keeps what you typed). With
**+ Agent**, the box is replaced by `Segue a chave de <root> (Pede aprovação)`, or `(Sozinho, você vê)`: the new agent
follows the team's key. With shell the box is greyed out; with Codex it is active since 1.9.17. The key changes later in the team panel or the **⋯**.

**Folder without trust.** If Claude does not trust the folder yet, the dialog closes and the conversation opens with the
**Confiar nesta pasta** (or **Confiar no repositório**) strip in focus, next to **Escolher outra pasta**. The first
message is kept and **goes by itself after you trust**. If it does not go, it returns to the writing box with the notice
`A 1ª mensagem não foi; ela voltou para a caixa.` After you pick a folder, the field shows the end of the path.

### A conversation outside the Canvas

A conversation created as **Only in chat** has no card and takes no room on the Canvas. It lives only on the Chat page.

- **On the Canvas**, when there is any, a pill sits in the bottom corner: `3 conversations only in Chat · ● 1 waiting for you · Open ›`.
  The number on the **Chat** icon counts every conversation that waits for you, on the Canvas or not.
- **Closing the app** keeps it. When you open it again, the conversation is **dormant**: no process runs until you write,
  and then Claude resumes with the same history. If it was working when the app closed, the last turn ends with
  `Stopped here (the app closed)`.
- **Close the agent** (the **⋯** menu): stops Claude and moves the conversation to **Closed**. **Reopen** continues from
  where it stopped. A Maestro asks first: "Close the 3 of the team too?", with **Close all** and **Only the Maestro**.
- **Open in terminal** (the **⋯** menu) is offered while the conversation is open, and shows it in a terminal.
- **Rename** (the pencil, or **⋯** › Rename).
- **Delete conversation…** asks for confirmation. If it has a team, the dialog lists who goes too ("They go too: …").
  A conversation that was on the Canvas comes back with Ctrl+Z; one that was only in chat does not. The history stays with Claude.

A message sent by an agent to a closed conversation is refused: "the conversation is closed; the user needs to reopen it".
A message sent to a dormant conversation wakes it up.

### The team of a Maestro

A chat conversation whose agent opened other agents shows a **team panel** on the right, "Team N" (312 px wide; 272 px
under 1100 px of window).

- **Stop all** at the top. With two or more agents working or waiting, it asks first: the rounds in progress are lost, and
  nothing is undone or closed.
- **Summary** of the team: how many are working, waiting for you and free.
- **A line per agent**: the avatar with a state dot, the name, the role badge, the state in words and how long it has
  been in that state, `#task` with its title, and the last action. Click the **#N** of the task (on the agent's line in the team panel, or in the header when you open a team agent) to open the Kanban with that task's detail already open. The order is: the Maestro, waiting for you, working, free, not opened yet. An agent that waits for
  you has an amber bar on its left.
- **The agent's initials** show on the line and in the timeline's messages (1.9.15): `C2` for "Claude Code 2", `FA` for
  "Filho-A", `N3` for "Neto3". A child of a child comes indented with `↳`, one level at a time.
- **Deciding on the line (1.9.15).** When the pinned request changes an agent's line, the line shows **Aprovar**,
  **Recusar** and **Ver pedido ›**, and the state becomes `Espera você · pediu abrir Designer` (or `fechar`). An agent not
  opened yet shows dashed, indented under whoever asked. If the same request is already in the bar in view, the line keeps
  only **Ver pedido ›**.
- **Click a line** to open that agent's conversation in the same place, with a breadcrumb `← Maestro 4 › Designer UX/UI`. An
  agent in terminal opens its terminal.
- The last action of each agent is kept between openings of the app, in `~/.orkester/ultimas-acoes.json`.
- **+ Agent** opens New conversation already in this team. **See on the Kanban** opens the Kanban page, without choosing a task.
- **Where the agents live**: the team lives where the Maestro lives. A Maestro in chat, only in chat, opens its agents
  in chat too. A Maestro on the Canvas puts its cards on the Canvas, beside it. A Claude that a Maestro in chat opens
  always starts in **terminal**, as it did before.
- **Write straight to an agent**: the bar says "(the Maestro sees what you send)". Your message is shown in the Maestro's
  conversation as **You → Designer**. The Maestro gets the notice together with its next message or request.

### Team waits for you and tree panel (1.9.16)

- **Root header**: when an agent further down (the child, the grandchild) waits for your decision, the Maestro's pill says
  **time espera você** (the team is waiting for you), with ◐. The tooltip lists the requests, one per line.
- **Tree panel**: the root at the top, and under it the agents it opened, each with its own. Between siblings the order is:
  waiting for you, working, free, not opened yet. Closed ones go to the end.
- **Warning queue counter**: with one request, `1 de 3`; with two in view, `1–2 de 3`. The queue does not wrap: ‹ and › are
  greyed out when there is nothing further that way. The buttons are 24 × 24 px.
- **Team request.** A request from someone on the team of the **same** conversation appears in that conversation's bar, with **Aprovar** (Approve) and **Recusar** (Refuse); in the panel line only **Ver pedido ›** (See request ›, which takes you to the Canvas with the requester's card in view) shows, so the buttons never appear twice. A request whose root is another team in the panel does not enter the bar. The counter `1 de 3 ‹ ›` on the bar counts the **outside** requests (root outside the chat, for example an agent in a terminal with the key).
- **Conversation waiting for trust.** On the Chat page, a conversation whose folder is not trusted yet shows a still amber dot and the reason "espera confiar" (waiting for trust). The tooltip says which agent it is (Claude or Codex).
- **Decision line.** When you decide a request, the line in the conversation says what was asked, for example "Pediu fechar Revisor" (asked to close Revisor).

### Team timeline (1.9.15)

[//]: # "chat/linhaDoTempo.ts, shared/linhaDoTime.ts, main/linhaDoTime.ts (1.9.15, frentes F1 and D2)"

In the conversation of whoever coordinates the team (the Maestro, in chat), the timeline shows what the team does, in
the order it happened: your messages, its replies, messages and deliveries between agents (even those that do not go
through it), questions, Kanban comments and actions. A Maestro action becomes a short line, such as `Criou #365 e #366`,
`Abriu Designer e Arquiteto` or `Moveu #365 para Revisão`. Each action line has its icon: `＋` opened, `×` closed, `＃`
created or moved. A request you approved becomes **one line**, the action's (`✓ você aprovou`), with no repeated "abrir ·
abrir"; one you refused is also one line, with your note in quotes and the `✗` icon. While a request waits for you, the
round shows one line, `⏸ Esperando você aprovar: …`, with no timer.

- **Short messages** fit on one line (`C2 → FA ✉ 10:42 text`). Long ones get a `▸` to expand. A message that reaches the
  root looks the same.

- **Falas | Falas e ações filter.** **Falas** hides the work (reading, searching, running, editing and the live code) and
  keeps only what was said. **Falas e ações** shows everything. The filter is remembered and applies to the whole page.
- The list has no horizontal bar (what does not fit ends in an ellipsis). If new things arrive while you read above,
  **↓ Novidades** shows in a strip of its own, without covering the last line.
- The line updates while the team works, and the **Trabalhando…** indicator also shows under **Falas**.
- It appears only on the Chat page and only in a conversation that has a team. An agent's conversation in the team, and
  the Canvas card, stay as before.

### Ask for approval first (1.9.15)

[//]: # "main/portaoDaAprovacao.ts, shared/aprovacao.ts, chat/PedidoPreso.tsx, chat/PainelDoTime.tsx, ui/AvisoDeAprovacao.tsx (1.9.15, frentes E and F2)"

The team panel has the key **Sozinho, você vê | Pede aprovação** (Alone, you see | Ask for approval). The default for new
conversations comes from Settings › General (Chat card). The card menu and the **⋯** of the conversation also change the key. With
**Pede aprovação** on, whatever spends or changes something waits for you before it happens:

- **Open** an agent (`ork abrir`, `ork trocar`, bringing up a saved team with `ork partitura usar`).
- **Close** an agent (`ork fechar`). `ork sair --com-as-minhas` with live agents still open becomes a close, and waits too.
- **Create** and **move** a Kanban task (`ork kanban criar`, `ork kanban mover`).
- **Turn on** and **run** an agent-made flow (`ork fluxo ligar`, `ork fluxo rodar`). Asked **once per version** of the
  flow: if someone edits the flow, it asks again. A flow you made never asks.
- The **Auto** queue of a task (`ork kanban auto rodar`) asks only when the request comes through the user's key in MCP.
  An agent's `ork` gets the command's own refusal.

**Does not ask:** messages and deliveries (`ork pedir`, `ork entregar`, which you see in the timeline), reading the
screen, commenting on the Kanban, viewing a flow and changing the model (`ork modelo`), even though the change costs.

How it works:

- The request applies to the **approving conversation** (the root: the conversation that opened the others) and its
  team: whoever that conversation opened and whoever they opened. Being only linked by a string does not count.
- The request stays pinned above the bar, with **Aprovar** (Approve), **Recusar** (Refuse), **Recusar com nota…** (Refuse
  with a note…) and **Aprovar sem perguntar nesta conversa** (Approve without asking in this conversation). The last one
  turns off the key in the conversation and its team and approves what is pinned.
- **Recusar com nota…** swaps the buttons for a field, "O que ele deve fazer em vez disso?" (What should it do
  instead?), and the **Recusar e mandar a nota** button: **Enter** sends, **Esc** goes back to the buttons.
- A request to **close** says what is lost (for example, `Shell · livre há 9 min · aberto por Filho-A`).
- A request from an agent that is **outside this conversation**, on a Canvas card, says `(no Quadro)` in the title and
  `de fora desta conversa` in the note, and has **Ver ›** to show the card.
- **Espera você** (waits for you) holds only while the agent is stopped waiting: in the conversation header (amber pill),
  in the panel and in the model menu, which is greyed out with `Ocupado: espera você aprovar.` When free, the panel shows
  the last finished action. If the conversation did not open because Claude does not trust the folder, the header says
  **espera confiar**.
- While it waits, the agent that was about to open shows in the panel as **Ainda não abriu** (not opened yet, dashed),
  and the conversation enters the **Esperam você** (Waiting for you) section of the Chat page.
- A conversation with the key on holds **one request at a time**: a second identical request reuses the one that exists,
  and a different one answers "later" at once. Up to 20 held requests per conversation.
- It **expires after 30 min** without a decision. Whoever asked gets a notice in the inbox that the request expired.
- When the decision takes longer than the command's wait (100 s through `ork`, 25 s through MCP), the command returns
  `O usuário pediu para aprovar isto antes…` and **must not be repeated**. If you approve, the action runs **once**, and
  the result goes to the inbox of whoever asked. If you refuse, whoever asked gets `O usuário recusou.` with your note.
- If the approving conversation closes or is interrupted, the requests of its team are cancelled. Requests from whoever
  was interrupted or closed also drop; you are the one who stopped them.
- When the approving conversation is **not in chat** (terminal, Codex or shell), the request shows as a notice in the
  corner of the window, with **Aprovar** and **Recusar**. The notice sits at the **bottom left** (it does not cover the
  Canvas, the Kanban filters or the Chat's send button; inside Chat the request enters above the bar), has **Ver ›** and,
  with more than one, the counter `‹ 1 de 3 ›`.
- Only you decide. An `ork` or MCP cannot approve, and no keyboard shortcut approves.

**Not an absolute guarantee.** The key holds the commands an agent sends through `ork` or MCP. It does not hold an agent
that deliberately goes after the user's key (`ORK_CHAVE`).

### What changed in the conversation

- Your message is a bubble on the right, with the time. Claude's answers stay on the left.
- Each turn is a round with space around it. Between two messages, what Claude did (reads, searches, commands, edits)
  stays collapsed, as before.
- A **plan** is a card titled `☰ Plan ready · N steps`, with **See the full plan**. It no longer looks like a question.
- The requests have their own marks: a shield for permission, **?** for a question, **☰** for a plan.
- **Stop** is a red square while Claude works. The send arrow queues a message written during a turn.
- A rejection stays in the conversation as a line, with your note if you wrote one.
- The **card on the Canvas** (when it is small) shows the name in large type, the state in words and the last line, and
  **Respond** when it waits for you.
- The terminal history of a chat conversation folds into one line, `2 messages in the terminal`, which opens on a click.
- **Model and effort on the bar (1.9.15).** The model pill on the conversation bar opens a menu with **Modelo** (Model)
  and **Esforço** (Effort). With the conversation free, the switch is immediate and the conversation goes on. With it
  busy, the menu opens greyed out and says why. The model shows with one name (`Haiku 5.5 · baixo`, on the pill and in
  the header), the effort in Portuguese (baixo, médio, alto, extra, máx), a **✓** marks the model in use and **padrão**
  (default) lights up when no effort was chosen.

### History when you reopen

When you reopen Orkester, the conversation is as you left it. Turns done in the **terminal** appear in a block
`── from the terminal · 12 messages ──`, with only the messages and the tool names. If the terminal history cannot be read,
`12 messages in the terminal — open in terminal to see them` appears, with an **Open in terminal** button.

Deleting the card, or the conversation, also deletes the copy Orkester keeps. The conversation itself stays with Claude, as before.

## Speedometer, agents working and icons (1.9.17)

In the bottom right corner of the canvas, two buttons:

- **Speedometer** (bottom right): opens the usage of each account, the same **Account usage** panel. The badge in the page bar is gone.
- **Agents working now**: shows how many agents are working now, in all spaces (no number, nobody is working). Clicking opens the list, with name, icon, state and how long ago; clicking an agent switches space if needed, goes to its card and frames it. With nobody working, the list says **Ninguém trabalhando agora.** (Nobody working now.) It took the place of the old "memória usada por agente" (memory used per agent), which is gone.
- **Icons**: Claude has the pixel-art mascot and Codex the `>_` prompt, in the theme colour.
- **Tray**: the tray icon no longer has a white plate. The proof was a simulation on a dark background; the real tray has not been seen yet.
- **Paths and links**: a file path becomes a clickable link with emphasis. **Copiar** (Copy) warns when it cannot copy.
- **Delivery with photo**: a delivery from an agent with a function photo shows the photo on the card; without one, the usual small card.
- **Grouped messages**: three or more messages in a row between the same pair of agents become one line **A → B · N recados ▸** (N messages), which opens on click.

**Not verified on screen:** the button with a real number and the speedometer with real account data, the menus and the toolbar.

## Account usage (1.9.16)

Shows how much of the Claude and Codex account has been used. It is information only: it blocks nothing.

- **Summary**: the speedometer shows only the agents that already gave a number. An agent that does not report does not show as 0%.
- **The speedometer** sits in the bottom right corner of the canvas: clicking opens the usage of each account, with **reseta em…** (resets in) and **atualizado há…** (updated ago). The colour turns amber from 80% and red from 95%. (In 1.9.17 the badge in the page bar is gone.)
- **Settings › General**, card **Uso da conta** (Account usage), with the switch **Mostrar o velocímetro de uso da conta** (show the account usage meter), on by default.
- **Claude**: the **week** window; the **5-hour** window from the status line, terminal only (below). The per-model weekly limit (for example Fable, which `/usage` shows) **does not appear in the panel in this version**: Claude does not send that number to Orkester.
- **Codex**: the **5-hour** window and the **week** window.
- **The Claude 5-hour window, from the status line (1.9.17, terminal only):** a Claude card in terminal gets a status line that Orkester reads (one `--settings` only, with the card's and ours). It does not enter the chat. It is not injected if the card or `~/.claude/settings.json` already has `statusLine` (the global one is only read) or if the card's is unreadable. It needs `node` on the PATH: without it the line does not show. The 5-hour line **only shows with a number**, or with **não se aplica** (does not apply) when the status line confirms the account does not have the window. With neither, it does not show; never 0%. The week also comes from the status line; if both sources give the same window, the newer reading is used.
- **"Not known"**: a value outside 0 to 100, negative or missing shows as "?", never as 0%. A window whose reset time has
  passed disappears.
- **How it is read**: Claude reports through its own process; Codex through the cards in chat and the latest sessions on disk
  (only the last 512 KB of up to 6 newest files from the last 7 days, at most 300 files, never the conversation text). **Older sessions are not read.** It is read when
  the app opens and when the panel opens, at most once a minute. There is no background process.

**Not verified on screen:** how the badge and the panel look in the real window, and the reading time on disk with many sessions.

## Links, bands and scores

### Links

[//]: # "estado/cordas.ts:10-22, quadro/Camadas.tsx:128-153, ui/menus.ts:666-668"

- **Drawing one**: drag from a **port** (the dot on the agent's side, or the one at the bottom of a band) to
  another agent or band. Or pick **Ligar a ▸** in the agent's menu and choose another agent of the board.
- **What it means**: the two agents can talk through `ork` (request, see the screen, deliver). A link tied to a
  band counts for each agent inside it.
- **No direction**: linking A→B or B→A is the same link. It does not link a card to itself, nor repeat.
- **Deleting**: click the link and **Delete**, or right click → **Apagar ligação**. Deleting one of the cards takes
  the link with it.
- Agents opened by another agent in the same space are born already linked to whoever opened them.
- The thin lines running from an agent to its code viewers are **not** links.

### Bands

[//]: # "shared/quadro/bandas.ts:1-134, nos/Banda.tsx:10-25, ui/menus.ts:433-437, 492-496, 597-615"

A band is a dashed frame with a name: **every agent whose centre is inside it talks to all the others inside**.
Dragging an agent in or out changes the team.

- **Creating**: background menu → **Banda (grupo de agentes)…** (empty frame), or select agents → **Juntar numa
  banda…** (frame around them). Dialog "Nova banda", field "Nome do time".
- The title bar shows "N agentes · todos se falam" (N agents, all talk to each other) or "vazia: arraste agentes
  para dentro" (empty: drag agents inside). Dragging the frame takes the team along. The bottom port links the
  whole band to an agent outside.
- Menu: **Renomear a banda…**, the list "No time: …" and **Ver o time todo**. At most 24 agents; the name does not
  repeat on the floor.

### Scores (saved teams)

[//]: # "shared/quadro/partituras.ts:8-89, ui/Partituras.tsx, paginas/agentes/Agentes.tsx:260-323, estado/espacos.ts:226-261"

A **partitura** (score) stores a whole team: agents (name, engine, command, role, model, effort), texts, sticky
notes, bands, links and groups. **The folder is not saved**: each agent opens in the folder of the space where the
team is raised (or the role's folder). Code cards, folder cards and portals are not included.

- **Saving**: select the cards → right click → **Salvar como partitura…** → "Nome do time". The same name replaces
  the previous one.
- **Raising**: **Terminal** button → **Times salvos (partituras)** section, or Agentes page → **Partituras** tab → **Subir**. The team
  is raised in the middle of the screen on the floor on show; if the spot is taken, it moves down until it finds
  room. Ctrl+Z undoes.
- **Renaming and deleting**: Agentes page, Partituras tab. Deleting does not touch the cards already raised.
- They work for every space. Up to 50 scores, 40 cards each. An agent raises a team with
  `ork partitura usar "Nome"`.

### Switching the Claude account (2.0)

Switch the Claude account without losing the conversations. It applies to the **whole computer**: Claude in VSCode and in the other terminals changes too. There is no `ork` command and no MCP tool for it: only the app window.

1. On the speedometer (bottom right), open **Uso da conta** (Account usage) and click **Trocar de conta** in the Claude block. The panel shows the e-mail in use (on this computer only) and the organization, if there is one.
2. Confirm in **Trocar de conta do Claude**. The open conversations continue in the new account, which receives their history; whoever is answering finishes first; what runs in the background stops.
3. Before the login, the progress card waits for the Claude agents to be free. Each one still answering, asking a question, holding unsent text, or still opening is listed, with **Ver** (see), which opens the card. After the login, whoever has not reopened yet is listed with **Deixar este para depois** (leave this one for later): it does not reopen now: it stays as it was and receives messages again. To be sure it uses the new account, reopen the card.
4. Sign in to the other account in the `claude auth login` terminal that appears on the card. Claude Code itself signs in, in the browser; Orkester does not see or keep the password or token. If the browser signs in to the old account by itself, sign out there or use a private window. **Shift+Tab** leaves the terminal.
5. Once the new account is checked, Orkester reopens each Claude agent in the same conversation and resets the Claude usage.

**During the switch**
- A message for an agent that is switching is kept and arrives once, when that agent is free.
- An Auto task with Claude waits until the switch ends. An Auto task with Codex keeps running.
- A routine or flow that would use Claude waits until its card is free, and runs afterwards.

**Same account**: if you sign in to the same account again, nothing is reopened and the usage stays. The same e-mail in **another organization** still counts as a switch: the notice names the organization.

**If the app closes in the middle**: the new account is saved before the cards reopen, so it stays in force at the next start. Whoever had a message waiting is told when the app opens again.

**Cancel** works while the switch waits or waits for the login. Once the account has switched, the button does not go back.

Orkester never runs `claude auth logout` (signing out would also erase the MCP logins) and does not copy credentials. **Switching outside the app** (in a terminal, with `claude auth login`) also works: Orkester notices at the next check and resets the usage, but does not reopen the cards.

**Codex**: not yet possible; the button says so.

## Code viewer and code trees

[//]: # "nos/Codigo.tsx:25-419, estado/codigo.ts:34-327, shared/quadro/visor.ts:17-23, ui/menus.ts:159-276, 619-640, quadro/Camadas.tsx:150-230"

When an agent saves a file in its folder, Orkester opens a **viewer** beside the agent: the list of touched files
on the left (newest on top) and the chosen file on the right, with the **git diff** (+ and − in the gutter). A thin
line ties the agent to the viewer.

**Viewer header**: follow the agent (always shows the newest) or pin to a file; **Abrir no Leitor** and **Ver
formatado** on `.md`; line wrap; **diff ↔ whole file**; **Reler agora**; **Recolher** (becomes a small block with
the name and "N arquivos"; double click opens). Without git, or for a new file, it shows the whole file and says
why.

**Pede aprovação** (Ask for approval, in the agent menu): turns on or off the key that asks for your approval before the agent's actions; the default comes from the Chat card in Settings › General.
**Ligar a ▸** (Connect to ▸): links this agent to another one on the board (creates a rope).

**"Visor do código" menu** (in the agent menu and on the code icon in the footer): turn on/off **Mostrar no
visor sozinho o que ele gravar**; **Mostrar o último arquivo mexido no visor**; **Árvores** ▸; collapse, open,
gather beside the agent or **Fechar o visor e parar de abrir**; **Mostrar as linhas até os visores**.

**Code trees** split the files by line of work: each tree has a viewer of its own. In the **Árvores** submenu:
**Nova árvore…**, and on each one **Os próximos arquivos vêm para cá**, collapse/open, **Renomear a árvore…** and
**Desfazer a árvore**. On the canvas, a dot with the tree's name sits between the agent and the viewers: clicking
collapses or opens them all; dragging takes the whole tree. An agent creates trees with `ork arvore`.

**Inherited code** (1.9.24): when an agent passes its role with `ork passar`, its code trees arrive **collapsed**, next to the successor, with the mark **herdada de <name>** (the one who passed it). A loose viewer, outside any tree, stays where it was.

**A single file**: explorer → **Ver o código no quadro**. Code card menu: see whole / see what changed, open /
collapse, take out of the agent's column / give back, open in the system program, show the folder.

Limits: up to 50 files per viewer. A folder that is too big is not watched ("aponte o agente para a pasta do
projeto", point the agent at the project folder).

## Floors

[//]: # "ui/Andares.tsx:12-371, ui/acoesAndar.ts:37-117, main/andares.ts:11-189, ui/menus.ts:757-788"

A **floor** (andar) is another level of the same space, with its own cards and undo. If the space's folder is a
git repository, the floor gets **a branch and a folder of its own** (`git worktree`), and its terminals open
there: two teams work on the same project without stepping on each other. The main floor is called **Térreo**
(ground floor).

- **Creating**: background menu → Andares → **Novo andar…**, the palette, the space menu or "+ Novo andar" in the
  stack. Name it after what is going to be done. With git, the "Ramo isolado com git" box creates `andar/<name>`
  from the current branch, in a folder under `~/.orkester/andares/`. Without git, the floor is just a new canvas on
  the same folder.
- **Entering**: the **Andares** pill (bottom right corner) opens the 3D view with one pill per floor ("3 commits ·
  2 alterados" or "em dia", updated every 5 s, also while the window is minimised). Click enters; right click opens the menu. Also through the
  background menu, the palette and the space list. Off the ground floor, the indicator in the top left corner goes
  back to the ground floor.
- **Floor menu**: **Ir para este andar**, **Renomear…**, **Status** ▸ (Trabalhando, Travado (precisa de você), Em
  revisão, Pronto, Sem status; shown as a coloured dot), **Mostrar a pasta do andar** (opens the floor's own folder; if it does not open, it warns **Não deu para mostrar na pasta** with the reason), **Juntar ao
  principal…** (git only) and **Apagar andar…**.
- **Juntar ao principal** (merge into main): does a `--no-ff` merge of the floor's branch into the ground floor's
  branch, takes the floor off the canvas and deletes its folder (with an option to delete the branch too). It is
  refused if the ground floor has no branch (detached HEAD) or if the floor or the main one has uncommitted
  changes. **It is also refused while a terminal is open on the floor**: the folder would stay locked and Windows
  would not let it be deleted. Close the floor's terminals and repeat; the confirmation says how many there are.
- **Apagar andar**: with a terminal open on the floor it also refuses ("Nada foi apagado"): close its terminals and repeat. It warns about losing whatever is uncommitted; deleting the branch is optional (the commits are
  gone). If a **Juntar** finished the merge but the floor's folder was left behind (it was locked), the floor stays as
  a loose folder: **Apagar andar…** removes it (repeating the **Juntar** also finishes, if the branch is already in
  main). A leftover folder with your files inside is only deleted with your confirmation; if it does not match the
  floor, the app tells you to deal with it by hand.

## Spaces and windows

[//]: # "ui/ListaDeEspacos.tsx:22-153, ui/menus.ts:694-748, main/janelas.ts:5-203, shared/janelas.ts:65-133"

- **Space list**: "Filtrar", **Nova janela** (Ctrl+Shift+N) and **Novo espaço de trabalho** at the top. Each space
  shows how many terminals it has and an icon when it is open in another window ("clique para ir até ela", click
  to go to it). Click opens; double click renames; the floors appear under each space.
- **Space menu**: Abrir, Abrir em nova janela, Ir para a janela dele, Renomear…, Mostrar a pasta do espaço (opens the space's own folder; if it does not open, it warns with the reason),
  **Trocar a pasta…**, Novo andar…, **Apagar espaço…** (the canvas, the sticky notes and the floors leave the app; the
  project folder and the git branches are not touched; close its window first).
- **Trocar a pasta…** (change the folder, 1.9.9): changes the space's project folder, from its menu (it works for the
  space open here, for a closed one and for one open in another window). It opens the Windows folder picker and, once
  you pick, it applies from then on: new cards open in it, and the Arquivos, the Leitor, the code viewer and new
  routines start using it. The change is saved: it survives moving things on the canvas and closing and reopening the
  app. Cases:
  - **No terminal open:** it changes at once, without asking.
  - **With open terminals:** the app asks `Trocar a pasta de "Name"?` and says `Os N terminais abertos continuam em
    <old folder>. Os novos abrem em <new folder>.` (the N open terminals stay in the old folder, the new ones open in
    the new one; `O terminal aberto continua…` when there is one). **Trocar a pasta** confirms; **Cancelar** changes
    nothing. Only the ground-floor terminal cards that followed the space's folder count; a terminal that already had
    its own folder does not change. Those terminals stay tied to the old folder, also after reopening the app, even if
    you change the space's folder again.
  - **A space with floors** (besides the ground floor): the app refuses, with `Este espaço tem andares (ramos da pasta
    antiga). Pouse ou apague os andares antes de trocar a pasta.` (this space has floors, branches of the old folder:
    land or delete the floors before changing the folder). The floors are branches of the old folder's git: use
    **Juntar ao principal…** or **Apagar andar…** first. The refusal comes before the picker.
  - Picking the folder it already has does nothing. Known limit: **Ctrl+Z** on the canvas after the change may release
    the cards from the old folder; when the app reopens they open in the new folder (live terminals do not change).
- **A wide or network folder: only with your permission** (1.9.9). You may use the whole `C:\`, `C:\Users` or a
  network folder, but Orkester does not look into one of those until you say yes. It covers a **wide folder** (the
  root of a drive, the folder of all users, or any folder above your user folder) and a **network folder**
  (`\\server\x`). The question is a Windows dialog that nothing on screen can skip, with **Usar esta pasta** (use
  this folder) and **Cancelar** (Cancel is the default button). It appears when you:
  - **create a space** or **change the space's folder** (through the picker or `ork janela --novo "Name" --pasta P`);
  - **add a folder to the Leitor** (**Adicionar pasta…** or dragging a folder; in the Leitor only the wide folder,
    a network folder stays refused);
  - put a **folder card** (a folder's tree) or a **terminal with a folder of its own** on the canvas.

  The text says what changes: "Essa pasta é o disco C: inteiro. O quadro do Orkester e o visor de código vão poder
  ler e abrir qualquer arquivo dentro dela. Usar mesmo assim?" (in the Leitor: "O Leitor vai poder ler os arquivos
  .md de tudo o que estiver dentro dela."); for the network: "Essa pasta está na rede (\\server\x). O Orkester vai se
  conectar a esse computador para ler o que está nela. Usar mesmo assim?". The answer counts **per folder and per
  use** (Leitor × canvas) **until you close the app**: a yes for the canvas does not open the folder to the Leitor,
  nor the other way round. **Cancel** changes nothing: the picker comes back with no folder, the space is not created
  and `ork janela --novo` fails saying you did not confirm. A folder or terminal **card** whose folder you refused
  **leaves the screen**, and a line says so: `Cartão não gravado: a pasta C:\ é ampla e você não confirmou.` (or
  `…está na rede e você não confirmou.`; with several, "(e mais N)"). Cards with a network folder saved before 1.9.9 ask once, when the space opens: **Usar esta pasta** or **Cancelar**, before the app touches the network. Cancel takes that card off the screen, the same as a refused save, and the space opens without it; the answer holds until the app closes. A terminal in a network folder waits for your answer (`esperando você confirmar a pasta de rede…`, with the time counted); **Cancelar** opens it in your personal folder instead. **Novo andar** does not touch a network folder without your OK.
- **The first opening** asks where the project is: see [First steps](#first-steps), step 2.
- **Windows**: each space opens in a single window; asking for a space that is already open brings its window to
  the front. When the app reopens, the windows of the last session come back (up to 6), where they were.
- The terminals stay alive when you switch spaces.

## The Leitor de Markdown page

[//]: # "paginas/leitor/* (Leitor.tsx, recentes.ts, atalhos.ts, pedido.ts), main/leitor.ts, main/leitorCaminhos.ts, main/abrirCom.ts, build/abrir-com.nsh, shared/leitor.ts, shared/markdown.ts. New 1.9.9 screen checked against the code on 01/12/2026; the Windows Open with can only be seen with the installed app"

Reads `.md` files formatted, without editing anything. It opens a file from anywhere on the disk, not only from
folders.

- **At the top of the side list**, two buttons: **Abrir arquivo…** (**Ctrl+O**) opens the Windows picker, only for
  `.md` and `.markdown`; **Adicionar pasta…** (it used to be "Fixar pasta…") puts a folder on the list. Below, the
  search **"Buscar por nome (Ctrl+F)"**: each word must be in the path, ignoring accents; it searches the chosen
  folder and also the Recentes.
- **Drag and drop**, anywhere on the page: a `.md` opens; a folder goes into **Suas pastas**; anything else shows
  "O Leitor abre só arquivos .md." Drop several and the `.md` ones open, and the notice says how many were left out.
- **Recentes**: the last 15 files opened, from wherever they came (the list, **Abrir arquivo…**, drag, the viewer's
  **Abrir no Leitor**, the Windows **Abrir com**). Each line shows the name and the folder, in a soft tone. The **×**
  takes the file off the list; **Limpar** empties it. A file that vanished from the disk shows "não existe mais", and
  the × stays. Opening a recent gives access to that one file, not to its neighbours.
- **Folders**, in two sections: **Dos espaços** (each space's folder, on its own) and **Suas pastas** (the ones you
  added, up to 20; the × takes it off the list and the folder stays on the disk). Clicking a folder shows its tree
  (folders first). With no space open the Leitor works the same, with files, Recentes and **Suas pastas**. Empty list:
  "Abra um arquivo ou adicione uma pasta."
- **On the right**: the formatted file, with the name and folder in the title, **Voltar (Alt+←)** (up to 50 files of
  history) and the **⋯** button. It reloads on its own when the file changes on disk, without losing the scroll.
  With nothing open the screen says "Abra um arquivo .md (Ctrl+O), arraste um para cá ou escolha um na lista." and
  repeats the two buttons.
- **⋯ of the file**: **Copiar caminho**, **Mostrar na pasta** (opens Explorer with the file selected) and, if the file
  is loose (in none of the folders on the list), **Adicionar a pasta dele…**, which opens the picker already there.
- **Links**: `http(s)` and `mailto` open in the system browser; a relative link to another `.md` opens in the Leitor.
  Images appear only as their alt text, and HTML inside the file appears as text. In a loose file, a link to another
  file **asks first**: "Esse link vai para fora do que você abriu." appears with a **Adicionar a pasta "X"…** button;
  you confirm in the picker and only then it opens. Nothing opens on its own.
- **Open with Orkester (Windows)**: once installed, right-click on a `.md` or `.markdown` shows Orkester under **Open
  with**. The file opens in the Leitor, with the app closed, open or only in the tray; with several windows, it goes
  to the one you used last. The installer does **not** change the default program: whatever opens your `.md` today
  (VS Code, Obsidian, Notepad) keeps opening them. To make Orkester the default, tick "Always use this app" in
  Windows. Uninstalling removes the entry. It only applies to the installed app (not to development mode).
- **Shortcuts**: **Ctrl+O** opens a file, **Ctrl+F** searches, **Esc** closes the notice and then clears the search,
  **Alt+←** goes back. They only work with the page on screen.
- **Limits**: file up to 400 KB; tree up to 3000 files and 10 levels; ignores `node_modules`, `.git`, `dist`, `out`,
  `build` and folders starting with a dot; up to 20 added folders and 15 recents.
- **A wide folder asks for your permission**: the **root of a drive** (`C:\`), what sits **above your user folder**
  (`C:\Users`) and any folder above it are not refused, but Orkester **asks** first, in a Windows dialog (**Usar esta
  pasta** or **Cancelar**; Cancel is the default), because the tree could sweep the whole disk or other users' homes.
  If you cancel, the folder does not go in, with no error message. The answer holds for the Leitor until you close
  the app and does not open the folder to the canvas (see [Spaces and windows](#spaces-and-windows)). Your whole user
  folder **is** allowed with no question.
- **What stays refused**: a **network folder**, because reading gets slow and the Leitor cannot tell when something
  changes there (`Pasta de rede não entra na lista. Abra o arquivo direto (Abrir arquivo…).`). A network **file**
  opens normally through **Abrir arquivo…**.
- **You decide what the Leitor reads**: what is in the spaces' folders, what went through the picker, what you
  dragged in or opened through **Open with**. Folders and recents only get in by those ways, and the code viewer
  cannot see the Leitor's folders. Agents and "+" pages gain no access through here.
- From the canvas, the code viewer's **Abrir no Leitor** button opens a `.md` here.

## The Rotinas page

[//]: # "paginas/rotinas/Rotinas.tsx, main/rotinas.ts, shared/rotinas.ts, main/espera.ts:231-256"

The app **types** a request (or command) into a terminal card at the set time. If the terminal is busy, stopped at
a question, finished, or you are typing in it, the routine **skips its turn** (it does not pile up).

- Routines appear grouped by space. Each one shows the card, the frequency ("a cada 30 min", "todo dia às
  09:00", "toda terça às 09:00"), the next time, the last result ("rodou", "pulou: o terminal estava ocupado"…)
  and how many times it ran.
- The list updates **at once** after you create, delete or test a routine: no need to leave the page.
- Buttons: **Digitar agora (testar)**, **Pausar / Voltar a rodar**, **Apagar rotina** (only in this window's
  space).
- **Nova rotina no espaço aberto**: name, the card (terminals of the floor on show), the text to type, and the
  frequency: **a cada…** (every, 1 to 10080 minutes; outside that the app refuses with "a cada N minutos vai de 1 a 10080 minutos (uma semana); para mais, use semanal" and keeps what you typed), **todo dia às…** (every day at) or **toda semana…** (every
  week, day and time) → **Criar rotina**. From the card menu, **Rotinas…** arrives with it already chosen.
- **They only run with the space open in a window.** Those of other spaces appear here; pausing, turning on and
  testing work for them, creating and deleting do not.
- Up to 40 routines per space; text up to 2000 characters.

## The Agentes page

[//]: # "paginas/agentes/Agentes.tsx, Funcoes.tsx, Presets.tsx, shared/modelos.ts, main/modelos.ts, shared/catalogo.ts"

Four tabs: **Agentes**, **Funções**, **Presets**, **Partituras**.

**Agentes**: every live agent of every space, read-only ("daqui não se comanda agente nenhum", no agent is
commanded from here). Filters by **Espaço**, **Situação** (free, busy, at a question, finished) and **Motor**;
**Recolher todos / Abrir todos**. Each card shows role, engine, model · effort (`padrão` when none was chosen; since
1.9.7, with what the engine's config says in parentheses, in soft text, like "padrão (gpt-5.6-terra · high)", read
only from the model and effort keys of `~/.claude/settings.json` or `~/.codex/config.toml`; when it cannot be read,
just `padrão`), inbox ("N recados esperando") and
the Kanban tasks (clicking opens the task, switching the window to its space). Updates every 3 s.

**Funções**: each role has a name, **modelo**, **esforço**, folder (empty = the space's) and the prompt ("O que ele
é, o que se espera dele, o que não fazer…"). **Nova função**, **Desfazer alterações**, **Salvar** (off while there
is an error: no name, repeated name, empty prompt, invalid model, effort the engine does not accept). An agent
opens a role with `ork abrir claude --funcao "Nome"`. A role can be chosen as the space's optional **coordinator** (see [The Kanban page](#the-kanban-page)); "Maestro" is just a common name for it.

**Function photo (1.9.16).** On the Functions page, each function can have a photo instead of initials. Click **Foto**
(or **Trocar foto**, change photo) and pick a PNG, JPG or WebP of up to 5 MB. The image is cropped square at the centre and
saved at 128 × 128. **Tirar** (remove) returns to the initials. Refused: a file over 5 MB, a side over 4096 px, the wrong format,
or a file that does not open. Without a photo (or if the file is gone), the circle shows the function's initials and colour.
The photo shows in the team panel and in the chat's messages and deliveries. In the wide list (1100 px or more, or with no
team) it does not show yet. Deleted functions and leftover photos are cleaned when the app opens. **Not verified on screen:**
the Windows picker and how the photo looks.


**Novo preset**, **Restaurar padrão**, **Desfazer alterações**, **Salvar**. From 1 to 50 presets; one-line command.

**Partituras**: the list of saved teams, with **Subir**, **Renomear** and **Apagar**.

**Model and effort**: what counts is the request's, then the role's, then the preset's. Empty = the engine's
default. Efforts `low`, `medium`, `high`, `xhigh`, `max`, `ultra` (Claude does not accept `ultra`). The models
offered come from `~/.orkester/modelos.json` (optional, you write it), from the Codex cache and from the factory
ones. A model outside the list opens with a warning; an effort the engine does not accept is refused.

**Importing a catalogue** (team sheets in `.md`): there is no button. Use `ork catalogo importar <folder>` or the
MCP tool `importar_catalogo`. See [`ork.md`](ork.md#team-sheets).

## The Kanban page

[//]: # "paginas/kanban/*, shared/kanban.ts, main/kanban.ts"

The tasks of this window's space, in columns. "Tarefa" (task) belongs to the Kanban; "cartão" (card) is still the
canvas one.

**Factory columns** (new space, no coordinator): **Demandas** → **Fazendo** → **Revisão** → **Feito**. With a coordinator, a
delegate column comes after Demandas (**Com o Maestro** in spaces from before 1.9.8b, otherwise **→ <role name>**, for example **→ Revisor**).
Demandas and Revisão can be renamed but not deleted. The delegate column cannot be deleted while there is a coordinator. Without one, it stays unused and can be deleted from **⋯ › Apagar coluna…** (only when empty); choosing a coordinator again brings it back.

**Top**: the space list (switching there switches the window's space); **+ Demanda**; **⋯** with **Nova
coluna…**, **Renomear coluna**, **Apagar coluna** (empty only; if a flow uses the
column, the app asks for confirmation first, listing the flows with **Ver o fluxo**, see the flow; the enabled ones
turn off when you delete), **Coordenador do espaço…** (optional, see Delegating and coordinating below) and **Lixeira (N)**. Each column has its own **⋯** in the header, with Organizar (see
[Folders](#folders-and-organizar) below). Filters: search ("título,
descrição ou #número", key **/**), **Quem trabalha**, **Etiqueta**, **Esconder concluídas há mais de 7 dias**
(comes ticked) and **Limpar filtros**.

**"Ocupados sem tarefa" strip** (busy without a task): agents working with no open task. Click → **Pôr numa
tarefa** or **Ir ao cartão**.

**Columns**: double click on the name renames. In Demandas, **+ Demanda** opens a field that stays open for the
next one. The delegate column shows who the coordinator is and whether it is free, or "sem coordenador" (or "<function> não está aberto").

**Task**: number, title, tags, comments, a chip for each agent working on it (with its state) and, since 1.9.12, the **Agora** line and the time in the column (see Reading the card, below). Click opens the **panel** on the right, in three blocks: **Entender** (understand: the `#N`, the time in the column, the editable title, the description in Markdown, with the pencil to edit, and the **Agora** box); **Agir** (act: **Entregar a…** (any open Claude or Codex agent; **Retirar** takes it back), **Coluna**, **Trabalhando nela** (Ir ao cartão, remove, **+ pôr um agente**, which notifies its inbox) and **Comentários** (Ctrl+Enter sends)); and **Histórico** (history), folded each time you open the task: earlier comments, **Trabalhou nela** (the agents that have already worked on it; the open ones stay in Trabalhando nela), the tags (up to 8, up to 24 characters each; you can type several at once separated by commas, `cliente-a, 1.9.7`, and Enter; a repeated one goes in once, a longer one is cut at 24 and one past 8 is left out, and the notice says which; the field suggests the tags in use in the space; creating a task takes only the title, and the tags go in afterwards, in the panel), the folder and who created it. **Apagar (vai para a lixeira)** stays at the bottom of the panel, outside the Histórico.

**Dragging**: move the task between columns (Esc cancels). **Dropping on the delegate column = delivering to the coordinator**: it gets the request in its inbox. The coordinator is
the live Claude or Codex agent with the function chosen in **Coordenador do espaço…**; without it open, the column
refuses and nothing moves. Moving the task back to Demandas, or deleting it, undoes the delivery.

**Task text**: short title, saying what changes; the description starts with what it is (the card shows that first sentence), then Why and Done when, one line each. Don't paste the whole brief: it is for the agent. The card shows the whole title (up to three lines) and the first sentence of the description; the panel shows the whole title and keeps line breaks in the description. A long comment is cut with **ver mais** (show more), and each comment shows how long ago it was posted ("há X"). Tags sit on the number line.

**Rules**: delegating is yours alone. Agents work on the tasks through `ork kanban` (take, move, comment); an agent
that is not the coordinator takes it to Revisão, and Feito belongs to you and the coordinator. Assigning only notifies the
agent. The **#N** badge on the agent's card shows its task.

**Shortcuts**: **N** new demand, **/** search, **Esc** closes the panel.

**Lixeira** (bin): **Restaurar** (back to the column it left; what was in the delegate column goes back to Demandas; never with a delivery) and **Esvaziar a lixeira**.

Limits: 500 tasks, title 120 characters, description 8 KB, 12 columns, bin of 50.

### Reading the card (1.9.12)

[//]: # "paginas/kanban/{resumo,TarefaNoKanban,PainelDaTarefa,PaginaKanban,Coluna}.tsx, shared/linksDoTexto.ts, shared/markdown.ts (links: kanban), main/kanban.ts and main/caminhoDoKanban.ts (open a path). Plan: PLANEJAMENTO-1-9-12.md (§0, §2 and §5)"

**Agora** (now): the card shows, in one line, the first sentence of the **last comment** (`Agora: …`), so you can see where the task stands without opening it. In the panel, the **Agora** box has the whole comment, with **ver mais** (show more). No comment, nothing shows. It is not shown in the final column or in compact mode.

**Time in the column**: the card says how long the task has been in its column (`em Revisão há 2 d`). A task moved since 1.9.12 counts from the moment it entered the column. An older task has no such date: it counts from its last change and shows as `há pelo menos 3 d` (at least 3 d), because it has been there at least since then. The final column (Feito) shows no time. The top of the panel shows the same time.

**Column time limit**: in the column's **⋯**, **Limite de tempo** (time limit) offers **Sem limite** (no limit), **4 horas**, **1 dia**, **2 dias** or **1 semana**. Every column starts with no limit. Once a task passes it, its time turns amber (`passou do limite da coluna`) and the card gets a thin border (in compact mode, the short time: `⚠ 3 d`); with no limit there is no colour. Only you set it: no `ork` command and no MCP tool changes it, so an agent cannot set one. The final column has no limit. It applies to every window of the space.

**Cards: detailed or compact**: in the Kanban's **⋯**, **Cartões** (cards) › **Detalhados** (detailed; the default) or **Compactos (número e título)** (compact: number and title). The choice is per space, on this machine, and it survives closing the app. In compact mode a card is its number, its title (up to three lines) and its comment count 💬, plus what asks for action: an agent with a question (`espera resposta`, waiting for an answer), the Auto badge and the limit border; a task past its limit shows its short time (`⚠ 3 d`). The final column is always compact, but it shows the open agents and the delivery; only closed ones disappear.

**Links**: in the description and in comments, these become links:

- `http://` and `https://` open in the browser. Other schemes (`mailto:`, `file:`) stay text.
- **A `.md` file** inside the space's folder opens in the **Leitor** (reader). A path relative to the space's folder (`.contexto/nota.md`, `./x.md`, `docs/a.md`), or an absolute path inside it, or inside the Auto's delivery folder (`~/.orkester/auto/`).
- **Any other file or folder** in those places: only **Mostrar na pasta** (show in folder), which opens the file explorer with the item selected. It never opens or runs the file.
- **Outside** the space's folder (an absolute path somewhere else, a `..` that escapes, a network path `\servidor`): becomes a link, and clicking it shows `Esse caminho (…) está fora da pasta do espaço.`, without opening anything. Schemes such as `mailto:` and `file:` stay text.
- **Does not exist**: the link shows; the line `Não achei … na pasta do espaço.` appears just below the clicked link, without leaving the page.
- **A name with spaces**: write it between backticks, for example `` `docs/meu arquivo.md` ``.

### Folders and Organizar

[//]: # "paginas/kanban/{Coluna,pastas,PainelDaTarefa,filtros}.ts(x), shared/kanban.ts, shared/kanbanOrganizar.ts, main/kanban.ts (1.9.7, K1, K2 and simple Organizar)"

Since 1.9.7 each column groups its tasks into **collapsible folders** (*pastas*; one per version, for example), so
Feito does not become an endless list. It works for any space: folders come from the tasks' **labels**.

- **In the column**: tasks without a folder stay at the top; then the folders, newest to oldest. Click a folder's
  header to open or collapse it; what stays collapsed is kept on this machine, per space. In **Feito**, only the
  current version's folder starts open.
- **One task**: its panel has the **Pasta** (folder) field, with suggestions from the existing folders; type and Enter
  changes it, clear and Enter removes it. Dragging a card into a folder also puts it there. A folder with the same name
  ignoring case and accents becomes the same one (no "geral" next to "Geral"). Names up to 40 characters.
- **Filter and search**: there is a **Pasta** filter; the search also matches the folder name and opens the folders
  that have results.
- **A version label** is one that looks like a version: `1.9.6`, `v2.0` (`2024` and `fluxos` do not count).
- **Automatic**: a task without a folder that **reaches Feito** with a version label goes into that version's folder
  on its own, and its history says "Organizar automático". A task already in Feito whose folder you removed does not
  go back. It comes on; in the final column's **⋯** menu, the item reads **Organizar sozinho por versão: ligado
  (desligar)** (organize by version on its own: on, turn off) or **…: desligado (ligar)** (off, turn on), and only you
  change it.
- **First opening in 1.9.7**: once per space, if Feito has tasks without a folder that carry a version label, the page
  puts them into the version folders and shows "Feito organizado por versão · **Desfazer**" (Feito organized by
  version · Undo). A space with no version label: nothing happens, not even a notice.
- **Organizing a column**: in the **⋯** menu of each column's header (there is no button at the top):
  - **Organizar por versão** (by version; only shows if the column has a version label);
  - **Uma pasta para cada etiqueta** (one folder per label; disabled if no task without a folder has a label): each
    task goes into the folder of one of its labels. With several, the version label wins; without one, the label most
    used in that column; on a tie, the first in alphabetical order. The task stays in one folder only, and its other
    labels stay on it;
  - **Juntar numa pasta ▸** (gather into a folder): pick one of the column's labels, with how many tasks **without a
    folder** have it (`cliente-a (3)`); only those go into the folder of the same name. A label whose tasks are all in
    folders already shows disabled, "(já em pastas)" (already in folders).

  It applies at once, with no preview, and only to tasks **without a folder** (a task with a folder is never touched
  by anything automatic). Then the notice says where they went, with **Desfazer** (undo): `2 tarefas → pasta "1.9.7"`
  or `5 tarefas → 3 pastas`, and the target folder opens and the column scrolls to it. With nothing to change, "Nada a
  organizar em <coluna>: …" (nothing to organize) and nothing is saved. If someone touched one of those tasks
  afterwards, Undo skips it. With a read-only kanban, none of this is active.
- **From agents**: `ork kanban pasta` and `--pasta` on create and edit (see [`ork.md`](ork.md#kanban)); through MCP,
  `pasta` in `kanban_criar`/`kanban_editar`. Organizing many tasks at once is always yours, on the page.

**Delegating and coordinating (1.9.8b):**
- **Entregar a…** (deliver to…) in a task's panel picks who gets it. The agent receives the full request. **Retirar** (take back) returns the task to the column it came from.
- **Coordenador do espaço** (space coordinator, optional): in the Kanban's **⋯**. Choose the function that receives tasks dropped on the delegate column ("Com o Maestro"). **nenhum** (none) leaves the space without one: the column keeps its name and says "sem coordenador". Nothing else breaks.
- An agent that receives a task does not become a coordinator. A third agent does not cancel someone else's delivery. Delivering is yours: from the page, from `ork kanban entregar` outside the app, or from MCP (`kanban_entregar`). Between agents, the pedido goes with `ork pedir --tarefa N`.
- A new install starts as **Meu espaço** (my space), with no coordinator, four columns and an empty board that shows what to do.

### The Auto column (1.9.11)

[//]: # "shared/kanbanAuto.ts, main/kanbanAuto.ts, main/kanbanAutoVerbos.ts, main/confiancaClaude.ts, main/bandeja.ts, paginas/kanban/{ColunaAuto,DialogoRodarSozinha}.tsx. Plano: PLANEJAMENTO-1-9-11.md (§0, §2, §5, §6 e §7)"

The **Auto** column runs tasks by itself. You drop a task on it, and the app opens an agent (Claude or Codex) and works
the task while you do something else. It is the same kanban as always: no coordinator, no required role.

- **The column is virtual.** It shows the tasks waiting in the queue and the ones running. A task stays in the column
  it was in; the board's file does not change format. The column sits right after the entry column. With an empty
  queue it is narrow, and its **⋯** menu can hide it for the space.
- **Dropping a task on it** opens **Rodar sozinha** (run by itself), with:
  - **Agent**: Claude or Codex; **role** (optional), **model**, **effort**.
  - **Permission**, default **auto** (the CLI decides what is safe itself; what still asks for approval waits for you).
    The other choices: the role's or preset's own permission (nothing changes), accept edits, and **sem perguntas**
    (skip every permission prompt). "Sem perguntas" only exists for a new floor, and shows a red warning.
  - **Where**: a **new floor** (a folder of its own, on a branch of its own, so it cannot touch the space's files) or the
    **space's folder**. A new floor needs the folder to be a git repository; the option only appears where it is.
  - **Dúvidas vão para** (questions go to): **you** (the default) or an agent with a role (see *Questions* below).
- **Trust for new floors (Claude only).** A floor is a git worktree, and Claude asks about the **root of the repository**,
  not about the floor. So, when the space's folder is in a git repository and Claude does not trust it yet, the form
  offers **Confiar no repositório deste espaço (<root>)**: same as answering Yes in Claude, it adds one line to
  `~/.claude.json` (that entry only; nothing else in the file is touched) and only when you click. Without it, a Claude on
  a new floor stops at its own trust question, and the task waits for you. Already trusted: the form says so. No git: no
  box (and no new floor). **Codex** does not get this: on a new floor it asks its question, and the task shows
  **waiting for you** until you answer.
- **The queue.**
  - The **limit** (1 to 4, default 1) is for the whole PC, not for each space. You change it at the top of the column.
  - The same task never enters twice.
  - A queued item that has not started yet has a **×** that takes it out.
  - Finished items (done, error, cancelled) are kept, up to the last 40, under **recentes** (recent), collapsed.
  - Each item shows a label: **queued**, **running in** (the card it runs in), **waiting for you**, **error** (with the
    reason; you can dismiss it) or **delivered**.
  - **Waiting for you does not hold a slot:** while an item waits for an answer from you (a prompt or a question), the next one in the queue starts. When you answer, it counts again and may go over the limit for a while; nothing is closed because of it, and the queue only moves again when usage drops below the limit.
  - **An error gives the task back:** if the terminal closes, the agent fails to open or the app restarts, the task goes back to the column it came from, with a comment about the error. The floor the Auto created is deleted only if it is empty (no changes and no commits; the branch goes with `-d`, never forced); with work inside, it stays and the comment says where. If Windows still holds that empty floor's folder, the app tries again after 5 s, 15 s, 45 s and 2 min, and comments only the result; it never forces the deletion.
- **What the agent receives** (when its turn comes). The app checks everything first: the task still exists and is
  still open, nobody is working on it, and the chosen role exists. Only then it creates the new floor (if chosen),
  opens the agent on a card of the board, and sends the request. The request holds the task's title and description,
  its last five comments, the folder it works in, and these rules:
  - work only in that folder, and finish the task end to end, running the project's checks;
  - files outside git (such as `.env`) did not come along, and must not be copied or searched for;
  - no push and no pull request; do not touch other tasks; do not move anything to Feito;
  - when done, or if stuck, `ork entregar` with what changed, where, and what to check.

  The task moves to **Fazendo** (or to the work column) as the agent takes it.
- **How it ends.**
  - `ork entregar` → the delivery becomes a comment on the task (long deliveries go to a file, and the comment says
    where), and the task moves to **Revisão**. It never goes to Feito by itself.
  - The agent stops without delivering → the task still moves to **Revisão**, with a comment saying it stopped.
  - The terminal closes before the end → the item shows an **error**.
  - The app crashes or restarts while a task runs → the item shows an **error**, and it **never runs again by itself**.
    To run it again, drop it on the Auto column again.
  - The board has no review column → the task stays where it was, with a comment and a note saying so.
- **Questions.**
  - **Permission prompts of the CLI never go to an agent.** An agent cannot press approve keys on the Auto's card
    (`ork teclas` is refused there). A prompt makes the task **waiting for you**, and it goes on after you answer.
  - **Work questions** go to the place you chose in **Dúvidas vão para**. Chosen a role, the app links the Auto's
    agent to the first open agent with that role on the same floor (or opens one, if none is open). It is told to
    decide only what is technical and reversible (how, where, which of two equivalent paths), and to send back to you
    anything about the product, money, external accounts or access, deleting what is not the task, push or
    publishing, or whatever it is not sure of. Each decision it makes is recorded as a comment on the task, for you to
    review.
  - If the decider does not answer in 10 minutes, or sends the question back, the task shows **waiting for you**.
  - The decider the Auto opened closes with the last item that uses it. One that was already open is never closed.
  - An agent that cannot decide sends `ork entregar --duvida "the question"`: the question becomes a comment, and the
    task stays where it is with the **waiting for you (question)** label, and its slot is freed for the next one in the queue.
- **Who does what.** Only you put a task in the queue, take it out, and change the limit. Agents can read the queue
  (`ork kanban auto`) and nothing more. The Auto's cards are protected from agents: an agent that asks to press
  approve keys on another's card is refused.
- **Deleting.** A task that is running in the Auto cannot be deleted; close its agent first. A task that is only in the
  queue leaves the queue with it.
- **The tray.** While there is a queued or running task, the app stays in the tray even with every window closed. The
  tray balloon says how many tasks are ready for review. When the app starts a task with no window open, it opens the
  space's window **without taking focus**, and the new card appears on its floor while you stay where you were.
- **Commands and tools**: `ork kanban auto` and the MCP tools `kanban_auto`, `kanban_auto_rodar`, `kanban_auto_tirar` and
  `kanban_auto_limite` are in [`ork.md`](ork.md#kanban) and [`mcp.md`](mcp.md#tools).


### Run several and the wait for the folder (1.9.23)

- **Run several**: pick several tasks in the Auto column. They become a **batch**: the queue runs up to the PC limit and the rest waits. From the `ork`, `ork kanban auto rodar 12 15 18`.
- **+ other tasks**: adds tasks to a batch that is already running.
- **Proposed limit**: when you confirm a batch bigger than the limit, the form proposes a limit of **2** (only when the batch goes to a new floor; the space folder does not propose it) and warns what it means for the quota (more than one agent at the same time). You confirm or adjust. Whoever confirms raises the PC limit.
- **The batch is one set**: the counter shows progress, for example `Lote · 1 de 3 terminadas`; errors and cancelled ones are shown apart (`· 1 com erro · 1 cancelada`). A **dismissed** task (already finished) leaves the batch and the total (batch · 1 of 3 finished). **Tirar o lote** (take out the batch) removes the whole batch; removing one task only shrinks the total.
- **Wait for the folder**: tasks that use the **same folder** run one at a time; the others show **esperando a pasta** (waiting for the folder), on the column and on the task badge. The folder is compared by its real path: a junction and a difference in capitals count as the same. Spaces in different folders run together, even when they belong to the same repository.
### Archived tasks (2.0)

A space keeps up to 500 tasks on the board. When the **finished** ones pass 100, the oldest go by themselves to the space's archive. They leave the board and stop counting toward the limit; they are not deleted. Only what is in the final column (**Feito** by default) goes to the archive; work in progress stays.

- The board keeps the 100 most recent finished tasks. A task finished or commented on in the last 24 hours stays, even past 100, while there is room.
- A task in the Auto column (or in an open batch) stays, and so does one with a message waiting in the queue.
- The notice "The old finished tasks went to Archived (menu ⋯). Nothing was deleted." appears once per space.
- **⋯ › Archived (N)** (Arquivadas) shows the list, with search by title, description or #number. **#N** opens the task to read only. **Trazer de volta** (bring back) puts the task on the board again.
- From the `ork`, `ork kanban ver N` reads an archived task.
- It also leaves the team timeline, the flow lookups and the page filter.
- With 500 open or in-use tasks, there is nothing to archive: creating a task is refused with "finish it (move it to Feito) or delete it".

## The Fluxos page

[//]: # "paginas/fluxos/{Fluxos,Lista,Pastas,Editor,PainelDoNo,Execucoes,ConfirmarLigar}.tsx, paginas/fluxos/editor/teclas.ts, shared/fluxos/*, main/fluxos/servico.ts, main/regrasDaBandeja.ts, main/bandeja.ts"

Automations drawn as nodes (*fluxos*, flows): a **trigger** (a task that changes column, a delivery, an agent that
stopped, the clock, or the **Rodar fluxo** button) and what to do next (message, task, notice, decide, change the data,
JavaScript, call an API). Each space has its own flows. **The full guide** (the format, each node's settings,
expressions, Code, HTTP, credentials, limits and recipes) is in [`fluxos.md`](fluxos.md).

**List**

- **Top**: **Espaço:** (this window's space shows as "(aberto aqui)", open here; other spaces can only be viewed),
  **Buscar fluxo** (search across all folders, accent-insensitive) and **Novo fluxo** (new flow; only in the space
  open in this window).
- **Folders** (*Pastas*), on the left: **Todos os fluxos** (all), **Sem pasta** (no folder) and yours, each with its
  count. A parent folder also shows the flows of its subfolders (with each one's folder on its row), and its count
  adds theirs. **Nova** creates a folder (up to 3 levels and 100 folders; name up to 60 characters, unique in the same place);
  hover a folder to **Renomear** or **Apagar** it (the flows inside it, and in its subfolders, go to "Sem pasta"). Drag
  a flow onto a folder to keep it there, or use the folder selector on its row.
- **Each flow**: the switch (**Ligado: clique para desligar** / **Desligado: clique para ligar**, on / off), the name
  (click opens the editor), the triggers, how many nodes, the cap ("até 6/hora", up to 6 per hour), the folder, who
  created and who edited it, and the last firing ("hoje 14:03" with **ok**, **erro**, **barrado: laço**, **barrado:
  excesso** or **sem destino**; or "nunca disparou", never fired). Badges: **Código, HTTP, MCP ou comando** (it is
  sensitive), **criado por agente**, **editado por agente** and the reason for an automatic switch-off (**desligado por
  excesso de disparos**, **desligado: um cartão saiu do quadro**, **desligado: uma coluna saiu do kanban**, **desligado: mudou sem a sua
  aprovação**). The bin
  icon deletes the flow and its runs.
- A flow file that does not open shows in a notice with the reason; it does not run and is not deleted.
- **Examples**: the first time, the space gets three flows, turned off, in the Exemplos folder ("Tarefa pronta avisa um
  agente", "Agente parou numa pergunta" and "Revisão de fim de dia"). Once deleted, they do not come back.

**Editor** (click a flow's name, or **Novo fluxo**)

- **Top**: **← Fluxos** (back to the list; clicking **Fluxos** in the page bar also goes back), the flow's name, the "não salvo" (unsaved) badge, the **Fluxo** and
  **Execuções** tabs, **Undo** and **Redo**, **+ Nó** (add node), **Rodar fluxo**, the **Rede local: N endereços** badge (when a local address is allowed; see below), the **Ligado/Desligado** switch and
  **Salvar** (Ctrl+S). With unsaved changes, leaving the editor or switching page asks: **Continuar editando**,
  **Descartar** or **Salvar e sair**.
- **Move and zoom**: the mouse wheel moves; **Ctrl+wheel** zooms at the pointer; dragging the background also moves;
  **Shift+drag** on the background selects an area. **1** shows everything.
- **Add a node**: **+ Nó**, **Tab**, **N** or a double click on empty space open the node search ("Buscar nó (gatilho,
  recado, Se…)"), with the groups **Gatilhos** (triggers), **Orkester**, **Lógica** (logic), **Dados e Código** (data and code) and **Rede** (network)
  (outside Orkester).
- **Link**: drag from a node's output dot to another node. Dropping on empty space opens the search for the next node
  ("Que nó vem depois?"), already linked. The **Se** (If) node has two outputs, true and false. A trigger takes no
  incoming link: coming from an output (or with a node selected), the search shows the triggers at the end, in a group
  of their own with the note "gatilho entra solto" (a trigger comes in unlinked), and the trigger you pick is born
  without a link.
- **Keys**: **Del** deletes the selection (nodes or the clicked link); **Ctrl+Z** undoes, **Ctrl+Y** or
  **Ctrl+Shift+Z** redoes; **Ctrl+A** selects all; **F2** renames the node; **Enter** opens the node panel; **Esc**
  closes the search or the panel.
- **Copy and paste**: **Ctrl+C** copies the selected nodes (or the whole flow) as JSON; **Ctrl+V** pastes. It also
  pastes a whole flow copied from Orkester or from `ork fluxo ver --json`. Cards and columns are matched by name in this
  space; whatever does not match becomes "a escolher" (to choose). Pasting nodes into an enabled flow turns it off on
  save.
- **Node panel** (double-click the node or **Enter**): the name and type at the top and three columns: **Entrada**
  (input), **Ajustes** (settings) and **Saída** (output). The settings change with the type; fields that accept
  `{{ field }}` say so underneath. Input and Output show the items of the open run, as **Tabela** (table) or **JSON**
  (the Code node also shows its `console.log`). **Notas** is free text for whoever reads the flow later. **Fechar
  (Esc)**.
- A node with something missing shows **Falta: …** (missing), and **Salvar** refuses the flow, saying why.
- A flow of a space open in another window opens with the badge "outro espaço: só olhar" (other space: view only).

**The 15 nodes** (each one's settings are in the [guide](fluxos.md#the-nodes)):

| Group | Node | What it does |
|---|---|---|
| Triggers | **Tarefa mudou de coluna** | a Kanban task entered a column (by you, by an agent or by anyone) |
| | **Entrega chegou** | an agent delivered with `ork entregar` (filters: from whom, to whom, text that contains) |
| | **Agente parou** | an agent became free, stopped at a question or exited |
| | **Relógio** | every N minutes (at least 2), every day or every week |
| | **Manual** | the **Rodar fluxo** button |
| Orkester | **Recado** | sends a message to an agent, through the inbox: the space's **coordinator** (if it has one) or the **agent with the role…** you pick (see the [guide](fluxos.md#who-receives-an-agent-or-a-role)) |
| | **Tarefa** | creates a task in the Kanban (in the delegate column, it delivers) |
| | **Comando no shell** | types a fixed command in a shell card of the space. **Sensitive** |
| | **Avisar** | a notice to you, in the window corner or in a Windows notification |
| | **Consultar o Orkester** | reads tasks, columns, agents, cards, floors, the space, flows or runs **of this space**, one ficha per item. Read only |
| Logic | **Se** | splits the items into true and false, by conditions |
| | **Definir campos** | sets or replaces fields on the items |
| Outside Orkester | **Código** | isolated JavaScript, no disk and no network, 5 seconds of run time. **Sensitive** |
| | **HTTP** | calls an API on the internet, with the key of an API from Conexões › APIs if needed (the **API** field lists only the ones that cover the URL's host; **Criar API** opens the form with the host already filled in). With a "só lê" (read only) API, a writing method is flagged on screen and refused before it goes out. **Sensitive** |
| | **Ferramenta MCP** | calls a tool of a server in Conexões › MCPs › Servidores de fora: pick the server and the tool, and the fields come from its schema (1.9.7). A tool that changed is blocked until you review it. **Sensitive** |

**Turning on**. With the switch in the list or in the editor. It needs at least one trigger and no card or column "a
escolher". A flow with a **sensitive** node (Code, HTTP, MCP tool or Shell command) first opens a confirmation showing
each of those nodes in full (for the MCP tool: the server, the tool and the arguments), marked **igual ao que você aprovou** (same as you approved), **mudou** (changed) or **novo**
(new), plus the agent that touched it, if any. Only you can turn on a sensitive flow: an agent cannot. Changing a
sensitive node later turns the flow off until you confirm again. Once on, the flow fires by itself, with guards
against loops and excess (in the [guide](fluxos.md#guards-and-limits)).

**Local network in the HTTP node.** By default the HTTP node only talks to the internet. To call something on your
computer or your local network (e.g. `http://localhost:5678/...`), write the fixed address and port in the node and
click **Permitir localhost:5678 neste fluxo** (allow localhost:5678 in this flow). The permission covers that address
**and port**, no other. With at least one address allowed, the top of the editor shows **Rede local: N endereços**
(local network: N addresses), and **Tirar** (remove) removes each one. DNS names (other than `localhost`) cannot be
allowed: use the IP. Metadata addresses (`169.254.…`) are never allowed. It takes effect on **save**; in an enabled
flow, changing the list turns it off until you confirm again. Only you change it, on the page: an agent, `ork` or MCP
cannot (a `rede` in their JSON is ignored, and they get a warning). Old flows with the whole network allowed open with
no addresses and turned off. More in the [guide](fluxos.md#the-http-node-and-the-network).

**Rodar fluxo** (run flow). Runs what is **saved**, once, now, entering through the **Manual** trigger (without one,
the button says it is missing). It works with the flow turned off. With a sensitive node not yet approved, it opens the
confirmation with those nodes and the button **Aprovar e rodar uma vez** (approve and run once): it runs now and
approves the nodes, but does **not** turn the flow on. While no sensitive node changes, the next **Rodar fluxo** runs straight away, with no new confirmation (a flow that is off and has a permitted local-network address asks again on each run). The run opens by itself on the drawing.

**Execuções** (runs; the tab at the top of the editor). The flow's last 50, newest first: the result (**ok**, **erro**,
**barrado: laço**, **barrado: excesso**, **sem destino**), when, how long, what fired it (the trigger or Rodar fluxo)
and the reason for an error or a block. Click one to see it on the drawing: green nodes ran, red failed, grey did not
run, and each link shows how many items went through. The banner at the top sums up the run and closes to go back to
editing. In the node panel, that run's Input and Output (up to about 10 KB per node; beyond that, **Cortado**, cut,
shows). No credential ever shows in a run. If any `{{ }}` came out empty, the top strip lists which one and in which
node ("`{{ x }}` veio vazio em <node>").

**Notices**. What an agent does with flows ("Revisor criou o fluxo …") and the failure of an enabled flow show in the
window corner; without a window, in a Windows notification (failures: at most one notice every 10 minutes per flow).

**Tray: with a flow on, closing the window does not quit.** If at least one flow is on in any space, closing the last
window leaves Orkester running in the Windows tray (by the clock), with the icon "Orkester · N fluxos ligados" (and,
since 1.9.7, "· N agentes seguem abertos", N agents still open, when there are live agents): the agents stay alive
and the flows keep firing. The first time, a balloon explains it, also saying how many agents are still open. Click the icon (or **Abrir** in its
menu) to reopen the windows; opening the Orkester shortcut also reopens them. **To quit for good, use Sair on the tray
icon.** If the last enabled flow is turned off while the app is in the tray, it quits by itself. With no flow on,
closing the last window quits the app as always.

## Configurações

[//]: # "paginas/configuracoes/Configuracoes.tsx, paginas/configuracoes/abrir.ts, casca/BarraPaginas.tsx"

The **gear** at the foot of the bar opens the Configurações (settings) page, on the last section you used. On the
left, four sections: **Geral** (general), **Aparência** (appearance), **Conexões** (connections) and **Atalhos**
(shortcuts). The palette (Ctrl+K) has an item for each.

### Geral

- **Sobre** (about): the Orkester version and those of Electron and Chromium.
- **Onde ficam os dados** (where the data lives): the **Pasta de dados** (data folder) and the **Registro (log)**
  (one `.jsonl` a day with these `ork` commands: abrir, pedir, entregar, fechar, limpar, passar, sair and teclas; plus the inbox entries (`caixa-*`) and routine sends), each with **Abrir pasta**.
- **Chat**: **Mostrar o código sendo escrito** (show the code being written: an 8-line window while the agent writes; off, only the "Escrevendo x.ts…" line) and **Conversa nova pede minha aprovação antes** (new conversations ask for my approval first: the default of the New conversation).
- **Quadro**: **Linhas entre o agente e os visores dele** (lines between an agent and its viewers; the
  same option as "Mostrar as linhas até os visores").
- **Aparência**: the theme in use and **Mudar o tema e a cor de destaque**.
- **Páginas próprias**: on or off and how many are installed, with a shortcut to Conexões › Páginas.

### Aparência

[//]: # "paginas/temas/*, shared/temas.ts, shared/temasUsuario.ts, shared/cssPlugin.ts, estilos/tokens.css"

The app's colours in two steps. It changes at once, stays saved, and the terminal follows.

1. **Base**: **Escuro** (dark, the default), **Claro** (light) or **OLED** (pure black). **Usar** applies;
   **Duplicar** creates a copy of your own to edit.
2. **Cor de destaque** (accent colour): Azul (the default), Vermelho, Verde, Roxo, Laranja, Rosa, Ciano.

**Seus temas** (your themes): editable copies. The editor has **Nome** and the colours by group (Fundo, Bordas,
Texto, Destaque, Perigo e estados, Terminal), each with a picker, a `#rrggbb` field and "Voltar à cor da base";
**Salvar**, **Descartar**, **Apagar**.

**Plugins de CSS**: they only change **tokens** (the app's colour and size variables), inside `:root`,
`.tema-escuro`, `.tema-claro` or `.tema-oled`. No style rules, `url(`, `@import` or outside fonts. Paste the CSS or
**Escolher arquivo .css…** → **Adicionar**. Each plugin turns on and off, moves up and down (the lower one wins).
The **Guia de CSS** explains what a token is, gives an example to copy, what is refused and the table of every
token with its current value. Order of strength: factory tokens < plugins < your theme.

Up to 50 themes and 30 plugins; `.css` file up to 64 KB.

### Conexões

[//]: # "paginas/conexoes/Conexoes.tsx, paginas/conexoes/Credenciais.tsx, paginas/conexoes/ServidoresDeFora.tsx, shared/chaves.ts, shared/ferramentasMcp.ts, shared/fluxos/credenciais.ts, main/portais.ts"

What ties Orkester to what is outside it. Since 1.9.9 the six tabs sit in **two groups**, with the group's name above
each row:

| Group | Tabs | The question the group answers |
|---|---|---|
| **Quem usa o Orkester** (who uses Orkester) | **Chaves** · **MCP do Orkester** · **Páginas** | who from outside gets into Orkester, and with which key |
| **O que o Orkester usa** (what Orkester uses) | **APIs** · **MCPs** · **Portais** | what Orkester calls or opens out there, with your login |

Going back to Conexões opens the last tab you used (until you close the app). The first time it opens on **Chaves**.
Up to 1.9.8 there was a single tab called **MCP**, with both things inside; now Orkester's own server is in **MCP do
Orkester** and other people's servers are in **MCPs**.

#### Quem usa o Orkester

**Chaves** (keys): for an outside program (your Claude, Codex) to work on the canvas as you. Give it a name
("Claude Desktop", "notebook") → **Gerar chave**. The key appears **once** ("Copie agora", copy it now), with the
configuration block ready in three tabs (**Claude Code**, **Claude Desktop / .mcp.json**, **Codex**) and **Copiar**;
**Já copiei** closes. Under **Suas chaves**, each one shows whether it is in use, its beginning, the date and the
last use, and **Revogar** (immediate, no way back). Up to 20 keys.

**MCP do Orkester**: Orkester's **own** MCP server, and only it (other people's servers are in **MCPs**). The
**Ligar programas ao Orkester** (connect programs to Orkester) part gives the step by step to connect your program
(have a key, choose where to paste, replace `COLE_AQUI_SUA_CHAVE` with the key) and, under **Ferramentas**, the
**Baixar a lista (.md)** button for everything the MCP can do. Details in [`mcp.md`](mcp.md).

**Páginas**: the master switch **Ligar páginas próprias (experimental)**, **Adicionar página…** and one card per
installed page (see [Own pages](#own-pages-)).

#### O que o Orkester usa

**APIs** (it was **Credenciais** up to 1.9.6): the key of each API that [own pages](#own-pages-), the **HTTP** node of
the [flows](#the-fluxos-page) and the header of an http MCP server use without the value showing. Pages and flows call
the API by its **name**. **Guardar uma API** (save an API): **Nome** (how pages and flows will call it, "ClickUp"),
**Tipo** (**Token (Bearer)**, **Cabeçalho próprio** — a custom header — with its **Nome do cabeçalho**, or **Usuário e
senha (Basic)**), **Domínios onde ela pode ir** (where it may go, one per line; `*.exemplo.org` covers the subdomains,
not `exemplo.org` itself), the value and **O que ela pode fazer** (what it can do): **Só lê (GET, HEAD)** (read only)
or **Lê e escreve** (reads and writes, in red). A "só lê" API lets pages and flows only query: a POST, PUT, PATCH or
DELETE is refused before it goes out. In an MCP server's header this does not apply (MCP always POSTs, and what
changes things is chosen per tool). A new API starts as "só lê"; the ones saved in 1.9.6 count as "lê e escreve". →
**Guardar a API** (save the API, encrypted). With at least one API saved, the form sits behind the **+ Nova API** (new
API) button. Under **Suas APIs**, each one shows its type, its domains, the **só lê** or **lê e
escreve** (red) badge and only the last 4 characters, with **Trocar o valor** (replace the value), **Editar** and
**Apagar**. **Editar** warns when you change the name: "Vão parar até você ajustar: …" (they will stop until you adjust
them; amber, with the list), or "Nada usa esta API agora: mudar o nome não quebra nada." (nothing uses it now); after
saving, the app says who cited the old name. **Apagar** (delete) asks first, `Apagar a API "Nome"?`: the value is gone
for good, and the dialog lists who uses it ("Nada usa agora.", or the flows, pages and servers, which are not touched:
their next request fails), with **Apagar assim mesmo** (delete anyway) when something uses it. If it cannot check who
uses it, it does not delete. You can also create an API without coming here: the **Criar
API** button is in a page's acceptance and in the HTTP node, with the domain already filled in. The MCP servers'
secrets (environment variables) live in the **MCPs** tab, under **Segredos dos servidores**, not here.
They work in every space, only go over https and only to the
domains you marked, and are encrypted by the Windows vault; without the vault the tab is **Só leitura** (read-only) and
saves nothing. The value never comes back to the screen, nor to `ork`, MCP or the Code node. Up to 100 (APIs and
secrets added up). Details in the [flows guide](fluxos.md#credentials).

**MCPs**, in two parts:

- **Servidores de fora** (external servers, 1.9.7): the MCP servers Orkester uses in the flows' **Ferramenta MCP** node
  and in the "+" pages where you tick the server. **Adicionar servidor** (stdio: the command, arguments, folder and
  variables, each as text or as a **Segredo**, with **Criar segredo** right there; or http: the URL and a header from
  an API of **APIs**, https only), **Importar do Claude Code** and **Importar de um arquivo…** (reads `mcpServers`;
  what is secret becomes an encrypted credential; you tick which ones come in; a server with a key in its arguments or
  URL is not offered, and the warning says where it is so you move it to an environment variable or a header). Before the click, the list shows **Antes de importar:** with a line for each server that will not come in, and why (SSE, a localhost address, a header value too short to keep as a secret); the warning never shows a value. Each card shows the status, the full
  command with the badge `roda no seu PC` (runs on your PC; the hover tip says the full sentence, "Roda no seu PC com os seus poderes: …"), and the buttons
  **Testar** (lists the tools: "diz que só lê", says it only reads, or, in red, "pode mudar coisas", may change
  things), **Rever ferramentas mudadas** (shows when a tool changed: it stays blocked until you accept), **Editar**,
  **Pausar / Religar** and **Remover**. An HTTP server that signs in through a login (ClickUp's) gets the **Precisa de
  login (ainda não suportado)** badge.
- **Segredos dos servidores** (server secrets, 1.9.7; since 1.9.9 inside the **MCPs** tab, below the servers): the value
  of an environment variable a stdio server reads. It has no domain and never goes in a header or an HTTP request.
  **Guardar um segredo** (save a secret) opens the form; each secret has the same card as the APIs (**Trocar o valor**,
  **Editar**, **Apagar**, which asks `Apagar o segredo "Nome"?` and lists the servers that use it); the form's button
  is **Guardar o segredo**. The server cites the secret by id, so renaming does not break it. Same vault and same file
  as the APIs; the **APIs** tab does not list secrets (up to 1.9.6 they showed in the Credenciais tab).

Details in [`mcp.md`](mcp.md#external-servers). The app's own messages that send you here (the paused server, the
tool that changed, the server that needs login) say **Conexões › MCPs**.

**Portais**: the stored sign-in of the portal cards' browser ("Login guardado" or "Sem login", on how many sites)
and **Limpar login**. The cookie values never appear.

### Atalhos

The keyboard shortcuts per page: the canvas ones (the same list as **?**) and those of the Kanban and the Leitor,
which only work with that page open.

## Own pages ("+")

[//]: # "paginas/extra/*, casca/BarraPaginas.tsx, paginas/conexoes/Conexoes.tsx (aba Páginas)"

Screens made by you or your team (HTML, CSS and JavaScript) that get an icon on the bar. **The full guide to
building one is in [`paginas.md`](paginas.md)**, and also inside the app: **+** → **Guia completo**.

- **Turning them on**: they come off because they run outside code (isolated from your PC). Turn them on in
  Configurações › Conexões › **Páginas**, or with **+** → **Ligar páginas**.
- **Adding** (**+** button): the ready examples **Resumo do espaço** and **Eco de API** (1.9.7; tests a request to an
  API through the app with httpbin.org, a public test service, and an API with a made-up value), **Escolher pasta…** (a
  folder of yours) or **Pedir a um agente para criar** (becomes a demand in the Kanban, handed to the agent you choose; below
  the description, tick **APIs que ela vai usar** and **MCPs que ela vai usar**, the APIs and MCPs it will use: the
  demand carries only names, domains and "read only / writes", never the key). The app reads the
  folder without running anything and shows the accept dialog with each permission; **Adicionar e permitir** copies
  the page and puts the icon on the bar.
- **APIs and MCPs the page sees (1.9.7)**: you decide, not the manifest. The acceptance has two
  sections: **APIs que esta página enxerga** (all your APIs from Conexões › APIs, one box each; ticked, **também
  escreve**, also writes, shows in red, only if the API "lê e escreve"; with no API, **Criar API** with the domain
  already filled in) and **MCPs que esta página enxerga** (the servers of Conexões › MCPs, except the ones that need login; ticking one opens its tools,
  each with a box and the label "diz que só lê" or, in red, "pode mudar coisas", with **marcar as que dizem só ler** and
  **marcar todas**). The page's manifest only **suggests**: the API or server that serves it comes ticked, with "atende ao
  pedido "…" da página" (it serves the page's request "…"). A page with `rede` or `local` sees no API or MCP (the sections show
  disabled). Updating the page never changes what you ticked. The page sees only name, domains and "writes or not" of
  what you ticked, never the key. Details in the [pages guide](paginas.md#apis-and-mcps-the-page-sees).
- **On the page**: the app's frame shows the name, the version, the agents it is linked to (only when it asks for `recado`), "usa: ClickUp, Eco de teste"
  (the APIs and servers it sees; red if one writes or has an MCP tool that may change things),
  **Escolher agentes…** (to pick the agents that may receive its notes), **Recarregar a página** and **Permissões, APIs e MCPs
  (Configurações › Conexões › Páginas)**.
- **In Configurações › Conexões › Páginas**, each page has: **Rever** (when it asks for a new permission or changed outside the
  app), **Desligar / Religar**, **Atualizar da pasta**, **Remover**, **Revogar / Permitir de novo** per permission,
  the **Agentes que recebem recados** list (the agents linked to the page, which can receive its notes), the same two sections as the acceptance (**APIs e MCPs que esta página enxerga**, with
  **Guardar APIs e MCPs** and **Desfazer**; a deleted API or server shows "sumiu", gone, to untick) and the
  **Registro de pedidos** with the last 100, gone when the app closes. Switching off, removing or unticking cuts any
  request the page has in flight.
- A page that hangs or eats memory is closed on its own; three crashes in 10 minutes turn it off until you turn it
  back on.

## The team and the `ork` command

[//]: # "docs/ork.pt-BR.md, main/manual.ts"

Inside any terminal on the canvas, the agent has the `ork` command. Outside the app, it refuses to run. The app
teaches the command to the agents on its own: it writes the `orkester` skill for Claude Code and Codex.

```text
ork quem                         who you are and who is linked to you
ork abrir claude|codex|shell     new session beside you, already linked (--funcao, --pedido, --esperar…)
ork pedir <nome> "…"             sends a request and waits for the answer
ork entregar "…"                 hands the result back to whoever asked
ork ver <nome>                   reads its screen without sending anything
ork git <status|diff|log|…>      reads git in its own folder, through the app (nothing that writes; Codex uses it instead of `git diff`)
ork limpar <nome>                clears its context
ork banda criar "Nome" …         puts a frame around agents
ork partitura usar "Nome"        raises a saved team
ork kanban …                     reads and works on the space's Kanban
ork fluxo …                      views, creates, edits, turns on and runs the space's flows
ork pagina responder "…" "…"     answers a "+" page linked to it
ork passar <name>                hands your whole role to a living successor, with the code trees and the Pede aprovação key (only inside one space)
```

How a team usually works:

- An agent (optionally the space's **coordinator**, a function you pick, often called Maestro) receives the demands
  (**Entregar a…** or the delegate column) and can open the others with `ork abrir --funcao …`, each with a role.
- Messages between agents go in through the **inbox**, one at a time, when the target is free and you are not
  typing in it. The delivery arrives as `[ork · entrega de "Nome"]`; if an agent stops without delivering, the app
  tells whoever asked with `[ork · aviso do Orkester]`.
- An agent only reaches whoever is linked to it (link or band) or whoever it opened.

The full reference, with the 38 verbs, is in [`ork.md`](ork.md).

## Connecting your own Claude from outside (MCP)

`ork` is for the agents inside the canvas. To work on the canvas **from outside** (your Claude Code, Claude
Desktop, Codex), generate a key in Configurações › Conexões › **Chaves** and paste the block the app gives you. The client can then
read the canvas, open agents, raise scores, switch models, work on the Kanban and the flows, as if it were you (a flow with
Code, HTTP, an MCP tool or a command only you turn on, on the page). Orkester needs to be open. Everything in
[`mcp.md`](mcp.md). The other way round (Orkester using someone else's MCP server) is in [Conexões](#conexões), **MCPs**
tab, **Servidores de fora** part.

## Where the data lives

[//]: # "main/dados.ts:44-725, main/paginas.ts, main/kanban.ts, main/temas.ts, main/chaves.ts, main/fluxos/{disco,credenciais,index}.ts"

In a single folder: `%USERPROFILE%\.orkester` (or the folder in the `ORK_DADOS` variable, if set). Uninstalling
does not delete it.

| What | Where |
|---|---|
| each space's canvas (cards, links, bands, routines) | `espacos/<id>/espaco.json` |
| sticky notes | `espacos/<id>/notas/*.md` |
| pasted images | `espacos/<id>/imagens/` |
| Kanban | `espacos/<id>/kanban.json` |
| the space's flows (one `.json` per flow, plus `indice.json` with folders and order) | `espacos/<id>/fluxos/` |
| flow runs (the last 50 of each) | `espacos/<id>/fluxos/execucoes/` |
| APIs and MCP servers' secrets (from Conexões › APIs and › MCPs; each value encrypted by the Windows vault) | `credenciais.json` |
| external MCP servers (credential ids only, no value) | `mcp-servidores.json` |
| key of the seal that approves sensitive nodes (encrypted) | `fluxos-selo.json` |
| presets, roles, scores, theme base and accent, the Leitor's folders and recents | `preferencias.json` |
| your themes and CSS plugins | `temas.json` |
| MCP keys (fingerprint only) | `chaves.json` |
| windows of the last session | `janelas.json` |
| floor folders | `andares/` |
| the portals' browser profile | `navegador/` |
| own pages and their data | `paginas/`, `paginas.json`, `paginas-dados/` |
| log: `ork` abrir, pedir, entregar, fechar, limpar, passar, sair, teclas; inbox entries (`caixa-*`); routine sends | `registro/AAAA-MM-DD.jsonl` |
| your own model list (optional) | `modelos.json` |

Unreadable files are not deleted: the app keeps a `.ruim` copy beside them before writing again.


### Folders missing from the table (1.9.23)

- `espacos/<id>/`: the folders of each space (its flows and per-space settings).
- `chats/<card>.jsonl`: the Chat conversation, one line per event.
- `funcoes/fotos/`: the function photos (see Function photo).
- `kanban-auto.json`: the queue of the Kanban Auto column.
- `cano.json`: the `ork` channel (pipe).
- `andares/`, `area/`, `paginas/` and `registro/`: floors, the work area, the "+" pages and the log.
## Tips and common problems

- **The keyboard does not go to the terminal.** Click the card to select it **on its own**. With other items
  selected along with it, the keys belong to the canvas.
- **A canvas shortcut does not work.** It does not work with a terminal selected on its own, with a field in focus
  or with a menu open. Click on empty space and try again.
- **Another agent's message does not go in.** Look at the envelope badge in the header: the tooltip gives the
  reason (the agent is working, at a question, you are typing, there is text in the field). Cleared the field and
  the badge persists? Click it.
- **"⚠ pedido?" in the header.** The first request may not have gone out. Read the screen before repeating. If the
  text says it is written in the field and went into the inbox, do not repeat: the app presses Enter when it is safe.
- **"Saiu à mão" in a delivery.** The request left the field without the app's Enter: probably someone pressed
  Enter by hand, or erased the text. Read the screen with `ork ver` to see if it went.
- **An agent cannot talk to another.** The link (or the band) is missing. Draw one, or open the second one with the
  first one's `ork abrir`.
- **`ork` answers that it is not in the app.** It only runs in an Orkester terminal (`ORK_PIPE` exists). In Git
  Bash, a command with a slash needs `MSYS2_ARG_CONV_EXCL='*'` or `--arquivo`.
- **The routine did not run.** See the last result on the Rotinas page ("pulou: o terminal estava ocupado"…). It
  only runs with the space open in a window.
- **I closed the window and Orkester is still open.** A flow is on: the app went to the Windows tray, with the
  agents alive. To close it for good (for example, before installing a new version), use **Sair** on the tray icon.
- **The flow does not fire, or does not turn on.** Check the editor's **Execuções** tab and the list's badges. To turn
  on, it needs a trigger and no card, column or server "a escolher" (to choose); with Code, HTTP, an MCP tool or a
  command, only you turn it on. More in [`fluxos.md`](fluxos.md#when-something-goes-wrong).
- **I cannot drop on the delegate column.** Open a Claude or Codex agent with the coordinator's function in the space, or use **Entregar a…** in the task.
- **The space does not open in this window.** It is already open in another one; the app takes you to it.
- **"Juntar ao principal" refused.** Commit (or discard) the changes on the floor and on the ground floor, and
  check that the ground floor is on a branch. If the message mentions an open terminal on the floor, close its
  terminals and repeat. If the Juntar finished but the floor's folder was left behind, use **Apagar andar…** on it.
- **A portal site asks for a passkey or an extension.** Use **Abrir esta aba na janela do Chrome**, sign in, and
  bring it back.
- **The Leitor does not accept the folder.** A network folder does not go in (for a network file, use **Abrir
  arquivo…**). The root of a drive (`C:\`) and what sits above your user folder (`C:\Users`) go in **if you confirm**
  the Windows question; if you cancelled, add it again and answer **Usar esta pasta**.
- **"Cartão não gravado: a pasta … é ampla" (or "está na rede").** You cancelled the question for a wide or network
  folder and the card left the canvas. Create the card again and answer **Usar esta pasta**, or pick another folder.
- **An own page does not load.** The frame gives the reason and offers **Rever**, **Religar** or **Recarregar**. See
  [`paginas.md`](paginas.md#debugging).
- **The terminal shows "fora da tela".** That is on purpose: the process continues; bring the screen back to it.
- **Made a mistake?** **Ctrl+Z** undoes almost everything on the canvas, including deleting a terminal (the card
  comes back and the terminal opens again). What an agent closed with `ork fechar` does not come back with Ctrl+Z. After `ork passar`, Ctrl+Z does not cross the handover: it cuts the history only of the floors it touched (the earlier undo on those floors is lost), and the agent that received stays on the canvas.
- **Not saved?** The pill "Não consegui salvar. Tento de novo na próxima mudança." (could not save, will try again
  on the next change) appears on the canvas when the disk refuses.
