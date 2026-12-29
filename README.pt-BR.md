<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/orkester-escuro.png">
  <img src="docs/orkester.png" alt="Orkester" height="80">
</picture>

**Um time de agentes de código num quadro infinito — e você desenha quem fala com quem.**

![versão](https://img.shields.io/github/v/release/luisgcazeredo/orkester?label=vers%C3%A3o&color=4060e8)
![plataforma](https://img.shields.io/badge/plataforma-Windows%2011%20x64-4060e8)

[English](README.md) · Português

Claude Code, Codex e o terminal (PowerShell no Windows) rodam de verdade dentro dos cartões, ao lado de post-its, arquivos e
desenhos. A linha que você traça entre dois cartões é a permissão para um agente falar com o outro.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/fotos/1-quadro-escuro.png">
  <img src="docs/fotos/1-quadro-claro.png" alt="Quatro agentes no quadro do Orkester, ligados por cordas, ao lado do visor de código">
</picture>

*Um time no quadro: o Coordenador divide o trabalho, as cordas dizem quem fala com quem, e o visor mostra o que o agente mudou no código. Projeto de exemplo; as falas dos agentes são encenadas.*

---

## Por quê

Um agente de código dá conta de uma tarefa por vez, e dá conta bem. Quando o trabalho cresce, a saída de
todo mundo é a mesma: abrir mais terminais. Aí o gargalo deixa de ser o agente e passa a ser você — meia
dúzia de janelas iguais, nenhuma sabe o que a outra está fazendo, e o único jeito de um agente aproveitar o
trabalho do outro é você copiar e colar entre as duas.

O Orkester troca essa pilha de janelas por um quadro. Cada terminal vira um cartão com nome, lugar e função;
você desenha uma corda entre dois cartões e, a partir dela, os agentes se falam sozinhos. O arranjo que antes
existia só na sua cabeça vira uma coisa visível, que se salva e se repete no projeto seguinte.

Três ideias seguram o resto:

- **O quadro é o estado.** Posição, nome, grupo e ligação não são enfeite — é por eles que o app decide quem
  alcança quem. Arrastar um cartão para dentro de um grupo *é* colocá-lo no time.
- **A corda é a permissão.** Um agente só conversa com quem está ligado a ele. Nada de agente solto mandando
  recado para o quadro inteiro.
- **O agente tem mão.** Dentro de qualquer terminal do quadro existe o comando `ork`: com ele o agente abre
  sessões novas, delega, lê a tela de quem está ligado a ele, organiza o quadro e monta o próprio time. Fora
  do app, o comando recusa rodar.

## O que faz

| | |
|---|---|
| **Terminais de verdade** | Claude Code, Codex ou terminal (PowerShell no Windows) dentro do cartão, com rolagem, zoom e cópia. Continuam vivos ao trocar de espaço e retomam a conversa ao reabrir o app. |
| **Delegação** | Um agente abre outro já com contexto, espera a resposta, lê a tela, responde menus e fecha o que abriu. |
| **Funções** | Nome + prompt + pasta. O agente nasce sabendo o papel dele em vez de nascer vazio. |
| **Bandas** | Grupos desenhados como moldura: quem está dentro fala com todos os de dentro. |
| **Partituras** | Times inteiros salvos — agentes, funções, recados, cordas, bandas — que sobem de uma vez num espaço novo, em qualquer projeto. |
| **Rotinas** | Um pedido digitado num cartão a cada X minutos, todo dia ou toda semana. Se o terminal estiver ocupado, parado numa pergunta ou encerrado, a rotina pula a vez em vez de escrever no meio do trabalho. |
| **Chat** | Converse com Claude ou Codex no cartão: a conversa em mensagens, com a chave de aprovação, ou o terminal, com a mesma conversa |
| **Kanban** | Um quadro por espaço, com tarefas, colunas, comentários e uma coluna Auto que roda tarefas com um agente |
| **Fluxos** | Automações desenhadas em nós, no estilo de uma tela de automação: um gatilho (tarefa que muda de coluna no Kanban, entrega, agente que parou, relógio ou um botão) e o que fazer — recado a um agente, tarefa, aviso, condição, JavaScript isolado, chamada HTTP com credencial cifrada. Travas contra laço e excesso, histórico de execuções, e o que roda código ou fala com a internet só liga com a sua confirmação. Guia: [`docs/fluxos.pt-BR.md`](docs/fluxos.pt-BR.md). |
| **Andares** | Cópias isoladas do repositório por `git worktree`, para dois times mexerem no mesmo projeto sem se atropelar. |
| **Árvores de código** | Os arquivos que o agente toca viram cartões ao lado dele, com o diff do git, agrupados por frente de trabalho. |
| **Várias janelas** | Cada espaço abre na sua janela, e o app reabre as que estavam abertas, onde estavam. |
| **O resto do quadro** | Post-its em `.md`, textos, anexos, navegador embutido, desenho à mão livre, desfazer de tudo, temas claro e escuro. |

<p align="center">
  <img src="docs/fotos/2-chat.png" alt="Chat com o agente em mensagens, o time ao lado, e um pedido de aprovação antes de mudar um arquivo">
</p>

*A mesma conversa em mensagens, com o time ao lado. O agente pede o seu ok antes de mudar um arquivo.*

<p align="center">
  <img src="docs/fotos/3-kanban.png" alt="Kanban com a coluna Auto rodando uma tarefa e as outras esperando a vez na fila">
</p>

*Ponha uma tarefa na coluna Auto e um agente a executa. As outras esperam a vez na fila.*

<p align="center">
  <img src="docs/fotos/4-fluxos.png" alt="Um fluxo desenhado em nós: um gatilho lê uma tarefa e manda um recado a um agente">
</p>

*Uma tarefa entrou em Revisão? O fluxo lê a tarefa e manda o recado certo ao agente. Projeto de exemplo; as falas dos agentes são encenadas.*

## Baixar

**[Baixar o instalador →](https://github.com/luisgcazeredo/orkester/releases/latest)**

Um arquivo só, `Orkester-Instalador-<versão>.exe` (uns 120 MB). É só rodar: ele instala para o teu usuário — sem pedir
administrador — e põe o atalho **Orkester** na área de trabalho e no menu Iniciar. Precisa de **Windows 11
x64** e de mais nada.

Duas coisas para saber antes de rodar:

- **O Windows vai avisar.** O instalador não é assinado digitalmente, então o SmartScreen mostra "O Windows
  protegeu o computador". Clique em **Mais informações → Executar assim mesmo**. Se isso te incomodar — e é
  um incômodo justo —, compile você mesmo a partir do código; as instruções estão abaixo.
- **Os agentes não vêm junto.** O Orkester roda os terminais; `claude` e `codex` são ferramentas separadas,
  com contas próprias, instaladas por você. Sem nenhuma das duas, os cartões de terminal funcionam igual.

Os teus quadros ficam em `%USERPROFILE%\.orkester` — o quadro em JSON e os post-its em `.md`, legíveis fora
do app — e não são apagados ao desinstalar.

O que mudou em cada versão: [Releases](https://github.com/luisgcazeredo/orkester/releases).

## Compilar do código

Precisa de **Node 24** e **Windows 11 x64** (Linux: em teste). Testado com Claude Code 2.1.357 e Codex 0.177.4.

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

As ferramentas de teste do projeto não fazem parte deste repositório; por isso os scripts `provas`, `autoteste`, `autoteste:curto` e `medir` não servem aqui (o `provas` passa com 0 testes).

## Manual de uso

Primeira vez no Orkester? **[`docs/manual.pt-BR.md`](docs/manual.pt-BR.md)** explica cada página, botão, menu e
atalho: o quadro, os cartões de agente, cordas, bandas, partituras, andares, Leitor, Chat, Rotinas, Agentes, Kanban,
Fluxos, Configurações (aparência, conexões, credenciais, atalhos) e páginas próprias, mais onde ficam os dados e os problemas
comuns.

## O comando `ork`

Dentro de qualquer terminal do quadro, o agente tem um comando próprio:

```text
ork quem                      quem é você e quem está ligado a você
ork abrir claude|codex|shell  sessão nova ao lado, já ligada
ork pedir <nome> "…"          manda um pedido e espera a resposta
ork ver <nome>                lê a tela dele sem mandar nada
ork banda criar "Nome" …      põe uma moldura em volta de agentes: todos se falam
ork partitura usar "Nome"     sobe um time salvo ao seu lado
```

São seis de 38 verbos. **A referência completa está em
[`docs/ork.pt-BR.md`](docs/ork.pt-BR.md).**

## Ligar o seu Claude (MCP)

O `ork` é para os agentes *dentro* do quadro. Para mexer no quadro **de fora** — o seu Claude Code, o Claude
Desktop, o Codex, qualquer cliente MCP — abra Configurações › Conexões (a engrenagem), gere uma chave e cole o
bloco que o app te dá. O cliente passa a ler o quadro, abrir agentes, subir times salvos, importar fichas de time,
mexer no Kanban e nos fluxos, como se fosse você. O Orkester precisa estar aberto.

**Ferramentas, configuração e o que a chave protege e o que não protege: [`docs/mcp.pt-BR.md`](docs/mcp.pt-BR.md).**

## Suas próprias páginas

Escreva uma página em HTML, CSS e JavaScript puro, sem build, e ponha na barra de páginas com o **+**, isolada do
seu PC. Ela pode mostrar o time ao vivo, mandar pedidos a agentes que você ligar a ela, guardar dados e falar com
APIs que você permitir. O guia de quem constrói (API `orkPagina`, permissões, limites, receitas prontas e como pedir
a um agente para criar): **[`docs/paginas.pt-BR.md`](docs/paginas.pt-BR.md)**.

## Por dentro

Electron · React · TypeScript · xterm.js · node-pty.

O cálculo do quadro mora em módulos puros, separados da tela.

```text
app/src/shared/    regras puras do quadro (bandas, partituras, trocar, rotinas, janelas, arquivos)
app/src/main/      processo principal: terminais, verbos do `ork`, dados em disco
app/src/renderer/  o quadro em React
app/src/cli/       o comando `ork` que o agente chama
app/src/mcp/       o servidor MCP que um cliente de fora roda
docs/              o manual de uso, as referências do `ork` e do MCP e os guias dos fluxos e das páginas próprias
```

## Estado

Em uso diário no Windows 11 x64. **Linux está em teste**: o AppImage é um pacote de teste, sem instalador oficial. Ninguém usou a tela do app no Linux ainda. O código não prende a outro sistema de propósito; o Linux só passou nas provas automáticas.

### Instalar no Linux (build de teste)

- **Linux (x64)**: baixe o `.AppImage`, rode `chmod +x Orkester-*.AppImage` e abra. Precisa de `libfuse2` (no Ubuntu: `sudo apt install libfuse2`).
- No Linux não há ícone de bandeja: ao fechar a última janela, os fluxos ligados e as tarefas do Auto param, e o Orkester avisa antes.

## Licença

GNU General Public License v3.0 ou posterior (GPL-3.0-or-later). Veja [LICENSE](LICENSE). © Luís Azeredo.

