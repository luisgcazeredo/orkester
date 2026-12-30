<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/orkester-escuro.png">
  <img src="docs/orkester.png" alt="Orkester" height="80">
</picture>

**Seus agentes de código lado a lado num quadro, e você desenha quem fala com quem.**

![versão](https://img.shields.io/github/v/release/luisgcazeredo/orkester?label=vers%C3%A3o&color=4060e8)
![plataforma](https://img.shields.io/badge/plataforma-Windows%2011%20x64-4060e8)

[English](README.md) · Português

O Orkester é um app para quem usa **Claude Code** ou **Codex** e já se perde entre várias janelas de terminal.
Cada agente vira um cartão num quadro sem bordas, com terminal ou chat. Você liga dois cartões com uma linha e
eles passam a conversar: passam tarefa, leem a tela um do outro e entregam o resultado, sem você copiar e colar.

**[Baixar para Windows 11 →](https://github.com/luisgcazeredo/orkester/releases/latest)** · Linux em beta, na mesma página · Grátis, código aberto (GPL-3.0)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/fotos/1-quadro-escuro.png">
  <img src="docs/fotos/1-quadro-claro.png" alt="Quatro agentes no quadro do Orkester, ligados por cordas, ao lado do visor de código">
</picture>

*O Coordenador divide o trabalho, as cordas dizem quem fala com quem, e o visor mostra o que o agente mudou no código. Projeto de exemplo; as falas dos agentes são encenadas.*

## O que resolve

Um agente dá conta de uma tarefa por vez. Quando o trabalho cresce, você abre mais terminais e vira o
mensageiro entre eles. No Orkester:

- **Você vê o time inteiro.** Cada agente tem nome, lugar e função, e o quadro fica salvo.
- **Os agentes se falam.** Só quem está ligado por uma linha (a corda) ou está no mesmo grupo (a banda).
- **Um agente monta o próprio time.** Peça "abra um Codex para revisar o que você fizer" e o cartão novo nasce ao lado, já ligado.
- **Você cria as telas que faltam.** Um painel, um botão, uma ferramenta sua: a página entra na barra e fala com os agentes.

Use do seu jeito: dois agentes lado a lado, um time inteiro, com ou sem coordenador.

## Crie as suas próprias páginas (+)

O Orkester não termina nas telas que vêm com ele. Pelo botão **+** você põe na barra **uma tela sua**, feita para o
seu trabalho, e ela conversa com os seus agentes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/fotos/5-paginas-escuro.png">
  <img src="docs/fotos/5-paginas-claro.png" alt="Uma página própria no Orkester: os quatro agentes e a situação de cada um, quatro botões de pedido pronto, as respostas e as metas da semana">
</picture>

*Uma página de exemplo: o time ao vivo, pedidos prontos para o agente certo, as respostas e as metas da semana. Projeto de exemplo; as falas dos agentes são encenadas.*

**Não sabe programar? Peça a um agente.** Clique em **+ › Pedir a um agente**, descreva a tela que você quer e escolha
quem vai fazer. Se preferir fazer você mesmo, é uma pasta com HTML, CSS e JavaScript, sem build e sem servidor.

O que dá para criar:

- **Um painel do time:** quem está livre, quem está trabalhando e quem parou numa pergunta, ao vivo.
- **Botões com pedidos prontos:** um clique manda "rode os testes" ou "resuma o dia" ao agente certo, e a resposta volta para a página.
- **As suas ferramentas num lugar só:** dados do GitHub, do ClickUp ou da sua própria API, e ferramentas de servidores MCP.
- **O que mais faltar no seu dia:** metas da semana, checklists, contadores, métricas de um serviço do seu PC.

**Você decide o que cada página pode fazer.** Ela roda isolada, não lê os seus arquivos e nunca vê as suas chaves de
API. Cada permissão aparece antes de adicionar, e dá para revogar depois. As páginas vêm desligadas: ligue pelo próprio **+**.

**[Guia das páginas, com receitas prontas para copiar →](docs/paginas.pt-BR.md)**

## O que faz

| | |
|---|---|
| **Terminais de verdade** | Claude Code, Codex ou PowerShell dentro do cartão. Continuam vivos quando você troca de espaço e retomam a conversa quando o app reabre. |
| **Chat** | A mesma conversa em mensagens, com os pedidos de aprovação na tela. Volte ao terminal quando quiser. |
| **Delegação** | Um agente abre outro já com contexto, espera a resposta e fecha o que abriu. |
| **Kanban** | Tarefas por espaço. Na coluna **Auto**, um agente pega a tarefa e trabalha sozinho; as outras esperam na fila. |
| **Fluxos** | Automações desenhadas em nós: quando algo acontece (uma tarefa muda de coluna, um agente para, chega a hora), mande um recado, crie uma tarefa ou chame uma API. |
| **Times salvos e funções** | Guarde um time com os papéis e as ligações e suba de novo em qualquer projeto. |
| **Andares** | Uma cópia do repositório por `git worktree`, para dois times não mexerem nos mesmos arquivos. |
| **Visor de código** | Os arquivos que cada agente mexeu viram cartões, com o diff do git. |
| **Uso da conta** | Quanto do Claude e do Codex você já usou. Dá para trocar de conta do Claude sem perder as conversas; a troca vale para o computador inteiro. |
| **E mais** | Rotinas, leitor de Markdown, várias janelas, post-its, navegador no quadro, desenho e temas claro e escuro. |

<p align="center">
  <img src="docs/fotos/2-chat.png" alt="Chat com o agente em mensagens, o time ao lado, e um pedido de aprovação antes de mudar um arquivo">
</p>

*O agente pede o seu ok antes de mudar um arquivo.*

<p align="center">
  <img src="docs/fotos/3-kanban.png" alt="Kanban com a coluna Auto rodando uma tarefa e as outras esperando a vez na fila">
</p>

*Ponha uma tarefa na coluna Auto e um agente a executa.*

<p align="center">
  <img src="docs/fotos/4-fluxos.png" alt="Um fluxo desenhado em nós: um gatilho lê uma tarefa e manda um recado a um agente">
</p>

*Uma tarefa entrou em Revisão? O fluxo lê a tarefa e manda o recado certo ao agente. Projeto de exemplo; as falas dos agentes são encenadas.*

## Baixar e instalar

**[Abrir a página da última versão →](https://github.com/luisgcazeredo/orkester/releases/latest)**

**Antes de começar**

- **A interface do app é em português.**
- **O Claude Code e o Codex são instalados à parte**, com as suas contas. O Orkester não traz nenhum dos dois. Sem eles, os cartões de terminal funcionam igual. Testado com Claude Code 2.1.357 e Codex 0.177.4.

**Windows 11 x64:** baixe `Orkester-Instalador-<versão>.exe` (uns 120 MB) e execute. Instala só para o seu usuário, sem pedir administrador.
O instalador não é assinado, então o SmartScreen mostra "O Windows protegeu o computador": clique em **Mais informações → Executar assim mesmo**.
Se preferir, [compile do código](#compilar-do-código).

**Linux x64 (beta):** baixe o `.AppImage`, rode `chmod +x Orkester-*.AppImage` e abra. Precisa de `libfuse2` (no Ubuntu: `sudo apt install libfuse2`).
Não há ícone de bandeja: ao fechar a última janela, os fluxos ligados e as tarefas do Auto param, e o Orkester avisa antes.

## Primeiros 5 minutos

1. **Escolha a pasta do projeto.** Na primeira abertura o app pergunta **Onde fica o seu projeto?**.
2. **Abra um agente.** No topo, clique em **Terminal** e escolha **Claude Code** ou **Codex**.
3. **Fale com ele.** Clique no cartão e escreva como no terminal de sempre.
4. **Abra um segundo e ligue os dois.** Passe o mouse num cartão e arraste uma das bolinhas até o outro. Agora os dois podem conversar.
5. **Deixe o agente montar o time.** Peça ao primeiro: "abra um Codex para revisar o que você fizer".

Aperte **?** no quadro para ver os atalhos e **Ctrl+K** para buscar qualquer coisa.

## Bom saber

- **A corda organiza quem fala com quem.** Ela não isola os agentes: todos rodam com o seu usuário do computador, como no terminal.
- **O app mexe nas pastas do Claude e do Codex**, se existirem: grava a skill `orkester` em `~/.claude/skills` e `~/.codex/skills`, para o agente aprender o comando `ork`. Em `~/.codex/rules` grava uma regra que deixa o Codex rodar o `ork` e algumas leituras de git sem pedir aprovação.
- **Os seus dados ficam no computador**, em `%USERPROFILE%\.orkester` no Windows. Desinstalar não apaga.

## Documentação

- **[Manual de uso](docs/manual.pt-BR.md):** cada página, botão e atalho, e os problemas comuns.
- **[O comando `ork`](docs/ork.pt-BR.md):** o que o agente usa dentro do quadro para abrir, pedir, ler telas e organizar.
- **[MCP](docs/mcp.pt-BR.md):** para mexer no quadro de fora, pelo seu Claude Code, Claude Desktop, Codex ou outro cliente MCP. A chave se gera em Configurações › Conexões.
- **[Fluxos](docs/fluxos.pt-BR.md):** como montar as automações.
- **[Páginas próprias](docs/paginas.pt-BR.md):** páginas suas em HTML, CSS e JavaScript dentro do app, isoladas e só com o que você permitir.
- **[O que mudou em cada versão](https://github.com/luisgcazeredo/orkester/releases)** · **[Segurança](SECURITY.md)**

Achou um problema ou usou no Linux? Me conte em [Issues](https://github.com/luisgcazeredo/orkester/issues).

## Compilar do código

Precisa de **Node 24** e **Windows 11 x64** (Linux: beta). Testado com Claude Code 2.1.357 e Codex 0.177.4.

```powershell
git clone https://github.com/luisgcazeredo/orkester.git
cd orkester/app
npm install
npm run instalar   # gera o instalador e instala o app neste PC
```

Para desenvolver:

```powershell
npm run dev        # app com recarga automática
```

**Testes:** o projeto tem testes automatizados, que rodam na CI em Windows e Ubuntu. Eles ficam num repositório privado; por isso, nesta cópia, o `npm run provas` não acha nenhum, e os scripts `autoteste`, `autoteste:curto` e `medir` não funcionam.

Quer mexer no código? Comece pelo [ARCHITECTURE.md](ARCHITECTURE.md#português), um mapa curto das partes, e pelo [CONTRIBUTING.md](CONTRIBUTING.md#português).

Feito com Electron, React, TypeScript, xterm.js e node-pty. O código está em [`app/src`](app/src).

## Licença

GNU General Public License v3.0 ou posterior (GPL-3.0-or-later). Veja [LICENSE](LICENSE). © Luís Azeredo.

