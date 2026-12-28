# Manual de uso do Orkester

[English](manual.md) · Português

[//]: # "Manual conferido no código da 1.9.6 (base 0278334 + A2 Configurações + Fluxos), em 23/11/2026, e atualizado com as entregas da 1.9.7 (API e MCP nas páginas, servidores MCP de fora, Kanban em pastas, D1 a D6) em 24/11/2026, e com a 1.9.9 (Trocar a pasta do espaço e a pergunta da 1ª abertura, fluxos por função, Conexões em dois grupos, as sobras da 1.9.8) em 01/12/2026, e com a 1.9.15 (linha do tempo do time, "Pede aprovação", menu de modelo, selo coordena) em 10/12/2026, e com a 1.9.16 (Codex em chat, uso da conta, foto da função, time espera você e painel em árvore) em 14/12/2026, conferido contra o código por busca. Cada seção cita de onde saiu, num comentário como este, invisível no GitHub e no Leitor do app. Comentário HTML apareceria como texto no Leitor, por isso esta forma. Caminhos relativos a app/src/."

Este manual é para quem nunca viu o Orkester. Ele explica cada página, botão, menu e atalho, na ordem em que você
vai encontrá-los. As referências técnicas ficam em outros arquivos: o comando dos agentes em
[`ork.pt-BR.md`](ork.pt-BR.md), o servidor MCP em [`mcp.pt-BR.md`](mcp.pt-BR.md), o guia para montar fluxos em
[`fluxos.pt-BR.md`](fluxos.pt-BR.md) e o guia para construir páginas próprias em [`paginas.pt-BR.md`](paginas.pt-BR.md).

## Índice

1. [O que é](#o-que-é)
2. [Primeiros passos](#primeiros-passos)
3. [A janela](#a-janela)
4. [O Quadro](#o-quadro)
5. [Cartões de agente](#cartões-de-agente)
6. [Chat](#chat)
7. [Os outros cartões](#os-outros-cartões)
8. [Cordas, bandas e partituras](#cordas-bandas-e-partituras)
9. [Visor de código e árvores de código](#visor-de-código-e-árvores-de-código)
10. [Andares](#andares)
11. [Espaços e janelas](#espaços-e-janelas)
12. [Página Leitor de Markdown](#página-leitor-de-markdown)
13. [Página Rotinas](#página-rotinas)
14. [Página Agentes: funções, presets, modelo e esforço](#página-agentes)
15. [Página Kanban](#página-kanban)
16. [Página Fluxos](#página-fluxos)
17. [Configurações: geral, aparência, conexões e atalhos](#configurações)
18. [Páginas próprias ("+")](#páginas-próprias-)
19. [O time e o comando `ork`](#o-time-e-o-comando-ork)
20. [Ligar o seu Claude de fora (MCP)](#ligar-o-seu-claude-de-fora-mcp)
21. [Onde ficam os dados](#onde-ficam-os-dados)
22. [Dicas e problemas comuns](#dicas-e-problemas-comuns)

## O que é

O Orkester é um quadro infinito em que cada terminal vira um cartão. Claude Code, Codex e um terminal comum rodam de
verdade dentro dos cartões, ao lado de post-its, arquivos, navegador e desenhos. Três ideias seguram o resto:

- **O quadro é o estado.** Posição, nome, grupo e ligação decidem quem alcança quem. Arrastar um agente para dentro
  de uma banda é colocá-lo no time.
- **A corda é a permissão.** Um agente só conversa com quem está ligado a ele por uma corda (ou na mesma banda).
- **O agente tem mão.** Dentro de qualquer terminal do quadro existe o comando `ork`: com ele o agente abre outros
  agentes, delega, lê a tela de quem está ligado a ele e organiza o quadro.

Precisa de Windows 11 x64 (Linux está em teste: ver Sistemas operacionais). Testado com Claude Code 2.1.357 e Codex 0.177.4. O Orkester não traz o Claude Code nem o Codex: instale-os à parte, com as suas contas.
Sem eles, os cartões de terminal funcionam igual.

## Primeiros passos

[//]: # "ui/ListaDeEspacos.tsx:22-39, ui/BarraFerramentas.tsx:119-259, quadro/Quadro.tsx:171-179"

1. **Instale e abra.** O instalador não é assinado: o Windows mostra "O Windows protegeu o computador". Clique em
   **Mais informações → Executar assim mesmo**.
2. **Diga onde fica o seu projeto.** Na primeira abertura o Orkester já cria o espaço **Meu espaço**, com a sua pasta
   pessoal, e pergunta **Onde fica o seu projeto?**. **Escolher pasta…** abre o seletor de pastas do Windows;
   **Usar a minha pasta: …** (com o caminho) mantém a pasta pessoal. As duas respostas encerram a pergunta, que não
   volta (se o seletor é cancelado ou a troca é recusada por andares, a pergunta continua aberta); **Esc** ou um clique fora só a adia até você reabrir o app. Um espaço é um quadro ligado a uma pasta: os
   terminais abrem nela e os Arquivos começam por ela. Mudou de ideia? **Trocar a pasta…**, no menu do espaço
   ([Espaços e janelas](#espaços-e-janelas)). Para mais um projeto, **Novo espaço de trabalho** na lista da
   esquerda: dê um nome e escolha a **Pasta do projeto (onde os terminais abrem)** com **Escolher pasta…** →
   **Criar**.
3. **Abra um agente.** Na barra de ferramentas do topo, clique em **Terminal** e escolha **Claude Code**, **Codex**
   ou **PowerShell** (no Windows; fora dele, **Terminal**). O cartão nasce no centro da tela, já rodando na pasta do espaço.
4. **Fale com ele.** Clique no cartão para selecioná-lo sozinho: o teclado passa a ir para o terminal. Escreva
   como escreveria no terminal de sempre.
5. **Abra um segundo agente e ligue os dois.** Passe o mouse num cartão de agente: aparecem duas bolinhas nas
   laterais ("Arraste até outro terminal para ligar"). Arraste de uma delas até o outro cartão. A linha que fica é
   a **corda**: agora os dois podem conversar com `ork pedir`, `ork ver` e `ork entregar`.
6. **Deixe o agente montar o time.** Peça ao primeiro: "abra um Codex para revisar o que você fizer". Ele usa
   `ork abrir codex …` e o cartão novo nasce ao lado, já ligado.
7. **Explore.** Aperte **?** no quadro para ver a folha de atalhos, e **Ctrl+K** para buscar qualquer cartão,
   andar, espaço ou comando.

## A janela

[//]: # "casca/Casca.tsx:201-209, casca/BarraPaginas.tsx, paginas/configuracoes/abrir.ts, App.tsx:39-55"

- **Barra de páginas** (trilho de ícones, à esquerda de tudo). De cima para baixo: **Quadro**, **Leitor de
  Markdown**, **Chat**, **Rotinas**, **Agentes**, **Kanban**, **Fluxos**; depois um traço e as suas páginas
  próprias ("Nome (página própria)"); depois o **+** (páginas próprias); e, no pé, a **engrenagem**, que abre as
  [Configurações](#configurações) (geral, aparência, conexões e atalhos). A página em tela fica marcada. Passe o
  mouse para ver o nome.
- **Lista de espaços** (à direita da barra de páginas). Só aparece na página Quadro; esconda ou mostre pelo botão
  "Mostrar ou esconder os espaços", no canto superior esquerdo do quadro.
- **O conteúdo da página.** O Quadro continua vivo quando você vai a outra página: os terminais não caem.
- **Título da janela**: "‹espaço› — Orkester ‹versão›".

Os atalhos de cada página só valem com ela em tela. Não há atalho de teclado para trocar de página: use a barra ou
a paleta (Ctrl+K), que tem "Rotinas (página)", "Kanban (página)", "Fluxos (página)", "Agentes (página)", "Funções (página Agentes)", "Presets (página
Agentes)", "Partituras (página Agentes)", "Configurações", "Geral (Configurações)", "Aparência: temas e cor de
destaque (Configurações)", "Conexões (Configurações)" e "Atalhos (Configurações)".

## O Quadro

### Barra de ferramentas (topo, no centro)

[//]: # "ui/BarraFerramentas.tsx:119-285, ui/menus.ts:322-334, estado/coresDeDados.ts"

| Botão | O que faz |
|---|---|
| **Selecionar (V)** | a ferramenta normal: clicar, selecionar, arrastar |
| **Terminal** | abre o menu do terminal (abaixo) |
| **Post-it (N)** | o próximo clique no vazio cria um post-it |
| **Anexar arquivo** | escolhe um arquivo do disco e põe um cartão dele no centro da tela |
| **Árvore de arquivos de uma pasta** | escolhe uma pasta e põe um cartão com a árvore dela |
| **Portal: navegador no quadro** | cria um navegador embutido, aberto no Google |
| **Texto (T)** | o próximo clique no vazio cria um texto solto |
| **Desenhar (D)** | lápis, retângulo, seta e borracha, com 7 cores |

Clicar de novo numa ferramenta ativa volta para Selecionar, e depois de criar um cartão a ferramenta volta sozinha.

**Menu do terminal:**

- **Agentes**: um botão por preset (de fábrica: Claude Code, Codex, Só o terminal). Cria o terminal no centro da tela.
- **Limite**: há um teto de 32 terminais abertos ao mesmo tempo.
- **Teclas durante a subida (1.9.18)**: o que você digita enquanto o agente ainda está abrindo fica guardado e chega quando ele fica pronto (antes sumia). Se o agente não subir em 25 s, o que ficou guardado é entregue do mesmo jeito.
- **Funções**: um botão por função (papel salvo com prompt). O agente nasce com o nome da função e recebe o prompt
  dela como primeiro pedido. Com mais de 8 funções aparece "Filtrar funções…" (Enter abre a primeira).
- **Times salvos (partituras)**: as partituras. Clicar sobe o time inteiro.
- No pé: **Editar presets…**, **Editar funções…** e **Times salvos (partituras)…** (abrem a página Agentes na aba certa).

**Barra de desenho** (com Desenhar ligado): **Lápis**, **Retângulo**, **Seta**, **Borracha** (E: passe por cima
dos traços para apagar) e as cores. Clicar num traço com Selecionar o seleciona; arrastar o move.

### Cantos da tela

[//]: # "ui/Controles.tsx:50-213, ui/Andares.tsx:262-301"

- **Superior esquerdo**: "Mostrar ou esconder os espaços"; fora do térreo, o indicador do andar (clique volta ao
  térreo).
- **Superior direito**: **Arquivos e pastas (Ctrl+Shift+E)** abre o explorador da direita; **Ver tudo** enquadra
  todo o conteúdo; **Tema claro / Tema escuro** troca a base do tema.
- **O centro** fica onde está quando a largura do quadro muda (a lateral abre ou fecha, o Leitor abre, a janela muda de tamanho): nada é cortado nem deslocado.
- **Inferior direito**: a pílula **Andares**; **Mini-mapa**; **Velocímetro**; **Agentes trabalhando agora**; e o zoom
  (**Diminuir (Ctrl -)**, o valor em %, que volta a 100% ao clicar, e **Aumentar (Ctrl +)**).

**Mini-mapa**: uma miniatura de 200×130 com um retângulo por cartão e a área visível. Clique num ponto para levar a
tela até lá (arrastar dentro dele não move).

**Agentes trabalhando agora** (1.9.17): mostra o número no botão e, ao clicar, a lista dos agentes que trabalham agora, em todos os espaços: nome, ícone, situação e há quanto tempo. Clicar num agente troca de espaço se for preciso e leva ao cartão.

**Explorador da direita** ("Arquivos"): a pasta do espaço (ou do andar) fica sempre fixa; **Abrir uma pasta aqui**
acrescenta outras, cada uma com **Atualizar** e **Tirar do explorador** (a pasta no disco não é tocada). Botão
direito num arquivo: **Ver o código no quadro**, **Abrir no programa do sistema**, **Pôr o arquivo no quadro**,
**Anexar ao prompt de** ‹terminal›, **Mostrar na pasta**. Numa pasta: **Pôr a árvore no quadro**, **Anexar ao
prompt de**, **Mostrar na pasta**.

### Barra de seleção

[//]: # "ui/BarraSelecao.tsx:30-87"

Uma pílula flutua em cima do que está selecionado: **Cor**, **Duplicar (Ctrl+D)**, **Agrupar (Ctrl+G)** (vários
itens), **Desagrupar (Ctrl+Shift+G)** (um grupo), **Tirar do grupo** (um item de grupo), **Travar (não move nem
apaga)** / **Destravar**, **Apagar (Delete)** e **Mais opções** (o mesmo menu do botão direito). Com vários itens,
mostra quantos.

Um cartão **travado** mostra um cadeado: não se move, não muda de tamanho e não é apagado, mas continua usável.

### Mouse

[//]: # "quadro/Quadro.tsx:112-310, quadro/MolduraNo.tsx:41-80, quadro/arrasto.ts, estado/selecao.ts:100-161"

| Gesto | Faz |
|---|---|
| Arrastar no vazio, botão do meio, ou **Espaço** + arrastar | move a visão |
| Roda | rola o quadro |
| **Ctrl** + roda, ou pinça no touchpad | zoom no ponto do mouse (10% a 200%) |
| **Shift** + arrastar no vazio | retângulo de seleção (soma à seleção) |
| **Shift** ou **Ctrl** + clique | põe ou tira da seleção |
| Arrastar um cartão | move toda a seleção; perto da borda, a tela anda junto |
| **Alt** ao arrastar | solta o ímã das guias (que gruda em bordas e centros) |
| Esc no meio do arrasto | devolve tudo ao lugar |
| Alça no canto do cartão selecionado | muda o tamanho (imagem não deforma) |
| Clique num item de grupo | seleciona o grupo; clique de novo pega só o item |
| Clique duplo em post-it ou texto | edita |
| Botão direito | menu do que está embaixo do mouse |

### Teclado

[//]: # "quadro/atalhos.ts:64-109, ui/Atalhos.tsx:20-61"

Os atalhos não valem quando você digita num campo, com menu ou diálogo aberto, ou com **um terminal selecionado
sozinho** (aí a tecla é do terminal).

| Tecla | Faz |
|---|---|
| **V** / **N** / **T** / **D** / **E** | Selecionar / Post-it / Texto / Desenhar / Borracha |
| **Esc** | cancela o gesto, tira a seleção, sai da edição, fecha uma camada aberta, volta a Selecionar |
| **Ctrl+Z** / **Ctrl+Y** ou **Ctrl+Shift+Z** | desfaz / refaz (cada andar tem o seu) |
| **Ctrl+C** / **Ctrl+X** / **Ctrl+V** | copia, recorta, cola (também entre espaços e janelas) |
| **Ctrl+D** | duplica (40 px ao lado; terminal duplicado ganha " (cópia)" e conversa nova) |
| **Ctrl+A** | seleciona tudo |
| **Ctrl+G** / **Ctrl+Shift+G** | agrupa / desagrupa |
| Setas (**Shift**: 10 px) | empurra a seleção 1 px |
| **Delete** ou **Backspace** | apaga |
| **Ctrl+=** / **Ctrl+-** / **Ctrl+0** | zoom mais / menos / 100% |
| **Ctrl+1** | ver tudo |
| **Ctrl+K** | paleta: busca cartão, andar, espaço, fluxo ou comando (em qualquer página) |
| **Ctrl+Shift+N** | nova janela (outro espaço ao mesmo tempo) |
| **Ctrl+Shift+E** | mostra ou esconde o explorador da direita |
| **?** | a folha de atalhos |

**Colar** usa a área de transferência do sistema: cartões copiados voltam como cartões; um print vira cartão de
imagem; texto curto (uma linha, até 60 caracteres) vira texto solto; texto maior vira post-it. **Copiar** cartões e
colar fora do app dá texto simples (nome do terminal, conteúdo do post-it, caminho do arquivo, endereço do portal).

### Paleta de comandos (Ctrl+K)

[//]: # "ui/Paleta.tsx:74-271"

"Buscar cartão, andar, espaço ou comando…". Abre com **Ctrl+K** em qualquer página. Setas escolhem, Enter roda, Esc fecha. A busca ignora acentos. Lista:

- **Comandos**: novo terminal por preset, novo post-it, texto, portal, anexar arquivo, árvore de pasta, colar, novo
  andar, nova janela, ver tudo, selecionar tudo, mostrar/esconder o mini-mapa, tema claro/escuro, atalhos e as
  páginas.
- **Cartões** do andar à mostra (escolher leva a tela até ele e o seleciona).
- **Andares** e **Espaços** (um aberto em outra janela diz "outra janela").
- **Fluxos** do espaço aberto, pelo nome, com "ligado" ou "desligado" ao lado; escolher um o abre no editor.

### Menus do botão direito

[//]: # "ui/menus.ts:126-690"

**No fundo do quadro**: Novo terminal ▸ (presets), Post-it, Texto, Anexar arquivo…, Árvore de uma pasta…, Portal
(navegador), Banda (grupo de agentes)…, Colar aqui, Andares ▸ (Novo andar…, Térreo, cada andar), Selecionar tudo,
Ver tudo, Mini-mapa, Tema claro/escuro, Atalhos do teclado.

**Em todo cartão** (no fim do menu): Cor ▸, Copiar, Recortar, Duplicar, Tirar do grupo, Trazer para frente, Enviar
para trás, Travar/Destravar, Apagar. Cores de cartão: Sem cor, Azul, Roxo, Rosa, Vermelho, Laranja, Amarelo, Verde,
Cinza. Post-it: Amarelo, Rosa, Azul, Verde, Roxo.

**Com vários itens selecionados**: Cor, Copiar, Recortar, Duplicar; com agente na seleção, **Salvar como
partitura…** e **Juntar numa banda…**; Agrupar/Desagrupar, Desfazer os grupos; **Alinhar** ▸ (à esquerda, ao
centro, à direita, em cima, no meio, embaixo; distribuir na horizontal e na vertical, com 3 ou mais); Trazer para
frente, Enviar para trás, Travar; Apagar N itens.

**Numa corda**: Apagar ligação. **Num desenho**: Cor, Duplicar, Tirar do grupo, Apagar desenho.

Os menus de agente, banda, código, andar e espaço estão nas seções de cada um.

[//]: # "nos/PostIt.tsx, nos/Texto.tsx, nos/Arquivo.tsx, nos/Imagem.tsx, nos/ArvorePasta.tsx, nos/Portal.tsx, nos/PortalChrome.tsx, ui/menus.ts:559-591, main/dados.ts:97-270"

| Cartão | Como cria | O que faz |
|---|---|---|
| **Post-it** | **N** e clique no vazio; menu do fundo; colar texto longo | Markdown simples: títulos `#`, listas `- `, tarefas `- [ ]` com caixa clicável. Clique duplo edita; Esc ou clique fora sai. Cada post-it é um arquivo `.md` em `~/.orkester/espacos/<id>/notas/`, legível fora do app |
| **Texto** | **T** e clique no vazio; colar texto curto | Texto solto que cresce com o conteúdo. Menu: **Tamanho** (Pequeno, Médio, Grande, Enorme), **Letra monoespaçada**; a cor é a da letra. Vazio ao sair = apagado |
| **Arquivo** | **Anexar arquivo**; "Pôr o arquivo no quadro" no explorador | Ícone pela extensão e o nome. Clique duplo abre no programa do sistema. Menu: **Abrir**, **Mostrar na pasta** |
| **Imagem** | colar um print (Ctrl+V) | Até 640×480 ao entrar. Fica em `~/.orkester/espacos/<id>/imagens/` |
| **Árvore de pasta** | **Árvore de arquivos de uma pasta**; menu do fundo; explorador | A árvore da pasta, com **Atualizar**. Clique abre pastas; clique duplo abre o arquivo no programa do sistema |
| **Portal** | **Portal: navegador no quadro**; menu do fundo; paleta | Um navegador dentro do cartão (veja abaixo) |
| **Desenho** | **D** | Lápis, retângulo e seta; **E** apaga |
| **Banda** | menu do fundo ou "Juntar numa banda…" | Um time (veja [Bandas](#bandas)) |
| **Código** | sozinho, quando o agente grava; "Ver o código no quadro" | Veja [Visor de código](#visor-de-código-e-árvores-de-código) |

### Portal (navegador no quadro)

[//]: # "nos/PortalChrome.tsx:28-314, nos/Portal.tsx:57-128, nos/endereco.ts, main/navegador.ts:9"

- Se o PC tem Chrome, o portal usa um Chrome do próprio app; senão, um navegador embutido de reserva.
- Barra: **Voltar**, **Avançar**, **Recarregar**, o endereço (Enter navega; texto com espaço vira busca no Google),
  **Abrir esta aba na janela do Chrome** (para entrar com passkey ou usar extensão; depois, **Trazer a página de
  volta para o quadro**) e **Abrir no seu navegador de sempre**.
- Sem estar selecionado, o cartão mostra "Clique para usar a página". Selecionado sozinho, mouse, roda e teclado vão
  para a página (Ctrl+roda continua sendo zoom do quadro; Ctrl+A/C/X/V/Z/Y editam na página).
- Diálogos do site viram janelas do app ("A página diz", "A página pergunta", "Sair da página?"); um pop-up do site
  vira outro cartão de portal ao lado.
- Os logins ficam num perfil próprio, separado do seu navegador (`~/.orkester/navegador`). Para apagar: Configurações
  › Conexões, aba **Portais**, **Limpar login**.

## Cartões de agente

[//]: # "nos/PecaTerminal.tsx:16-167, terminal/CorpoXterm.tsx:18-177, estado/caixas.ts:42-49, estado/nos.ts:37-114, ui/menus.ts:532-556"

### Abrir

Pelo botão **Terminal** (preset, função ou time), pelo menu do fundo **Novo terminal**, ou pela paleta. Também um
agente abre outro com `ork abrir`. O cartão nasce com 800×500, com o nome do preset ou da função (repetido no
andar ganha " 2", " 3"…). Uma função digita o prompt dela como primeiro pedido assim que o agente fica pronto. O
Claude ganha um id de conversa ao nascer, e o Codex tem a dele descoberta depois: ao reabrir o app, a conversa é
retomada.

**Agente que abre parado numa pergunta** (por exemplo, "confia nesta pasta?"). O primeiro pedido não se perde nem é
digitado em cima da pergunta: fica guardado, espera a resposta e só então é digitado, com ninguém escrevendo no
cartão. Se passam **10 min** sem resposta, o cartão é fechado ou o agente é trocado, o pedido **não** é digitado e
quem abriu o cartão (ou quem assumiu o papel dele por `ork passar`) recebe o aviso "…o primeiro pedido NÃO foi
enviado". Se foi quem abriu que fechou o cartão de propósito, não há aviso. Num cartão aberto pela interface (botão,
função, **Entregar a…**) não há quem avisar: o cartão ganha o selo **⚠ pedido?** com "o primeiro pedido NÃO foi
digitado".

### Cabeçalho

Da esquerda para a direita:

- o ícone do motor (Claude, Codex ou shell) e o **nome**;
- o **número** do terminal no andar;
- **modelo · esforço** (ex.: `opus · xhigh`); quando nenhum foi escolhido, aparece `padrão` em tom suave, ex.: `opus · padrão`;
- selo **agente**: este cartão foi aberto por um agente pelo `ork`;
- selo **#N**: a tarefa do Kanban em que ele está trabalhando (clique abre no Kanban);
- selo **⚠ pedido?**: o primeiro pedido pode não ter saído (o texto diz o caso: escrito e não enviado, não deu para
  confirmar, o agente não ficou pronto…). Veja a tela antes de repetir; clicar dispensa o aviso;
- selo **⚠ misturou**: você digitou enquanto um recado do app ia entrar, então o app largou o recado (sem Enter, sem colar por cima do que você escreveu). Quem mandou recebe `não enviado: o usuário escreveu no campo`, e o recado sai da caixa. O selo some quando você limpa o campo ou envia o que está lá, ou quando clica nele (o clique só apaga o selo). A caixa volta a andar quando o campo fica vazio. Esc sozinho não conta como digitar.
- selo de **envelope com número**: a **caixa de entrada**, recados de outros agentes esperando para entrar. O
  Orkester digita um de cada vez, só quando o agente está livre e você não está escrevendo nele. O tooltip diz o
  motivo da espera: "ele está trabalhando", "ele está numa pergunta", "você está escrevendo aqui", "há texto seu no
  campo, ainda não enviado", "o processo está encerrado"… Se você já limpou o campo e o selo insiste (fica
  vermelho), clique nele para liberar. Um pedido longo sai sozinho: mesmo quando o texto não cabe no campo de entrada
  (o Claude mostra "↑ N more"), o app acha o campo e aperta o Enter, então não precisa destravar à mão. Se você
  apertar o Enter antes, o recado é fechado como **incerto** uns 2 s depois, com "saiu do campo sem o Enter do app
  (Enter à mão, ou apagado)", e quem pediu recebe um aviso curto em vez do alarme "NÃO foi enviado". O contrário
  também é cuidado: se o campo do Claude está rolado e o fim do pedido não aparece ("↓ N more"), o app não cola o
  próximo recado por cima nem aperta Enter a mais.

O cabeçalho não mostra a situação (livre, trabalhando…). Ela aparece na lista **Agentes trabalhando agora** (canto
inferior direito) e na página **Agentes**.

### O terminal

- **Para digitar, selecione o cartão sozinho** (um clique). Antes disso, o cartão se arrasta de qualquer ponto e a
  roda move o quadro.
- **Rolagem**: com o cartão ativo, a roda rola o histórico (5000 linhas).
- **Copiar**: **Ctrl+C** copia quando há texto selecionado (sem seleção, vai para o programa, como interromper);
  **Ctrl+Shift+C** só copia. **Ctrl+V** cola.
- **Zoom**: o terminal acompanha o zoom do quadro (nítido até 200%). Não há zoom só do terminal.
- **Fora da tela** há mais de 20 s: o cartão para de desenhar e mostra "fora da tela · o processo continua".
- **Processo terminou**: "Processo encerrado (código N)." com **Abrir de novo**.
- **A pasta do cartão sumiu**: se a pasta não existe mais (ou uma pasta de rede não foi liberada), nenhum processo abre, nem o shell, então o agente nunca roda em outra pasta. O cartão mostra "A pasta deste cartão não existe mais." com **Abrir de novo**, e o chip diz "encerrado".
- **Zerar o contexto**: não há botão; um agente faz isso com `ork limpar <nome>` (`/clear` no Claude, `/new` no
  Codex), ou você digita o comando do próprio cliente no terminal.

### Rodapé

- a **pasta** em que o terminal roda (caminho completo no tooltip);
- **clipe** "Anexar arquivo ou pasta ao prompt": escolhe um arquivo ou pasta e **escreve o caminho** na linha do
  agente (o arquivo não é enviado; o agente lê do disco);
- **código**: os visores deste agente (abrir, recolher todos, fechar todos). Veja
  [Visor de código](#visor-de-código-e-árvores-de-código).

Arrastar um arquivo do Windows para o quadro não funciona; use o clipe, **Anexar arquivo** ou o explorador.

### Menu do cartão de agente

**Renomear…**, **Visor do código** ▸, **Trocar o agente** ▸ (outro preset no mesmo lugar, com o mesmo nome,
cordas e árvore; a função é entregue de novo), **Rotinas…** (abre Rotinas com este cartão escolhido), **Ver tarefas
dele** (Kanban filtrado; não aparece em shell), **Salvar como partitura…**, **Anexar ao prompt** ▸ (Arquivo…,
Pasta…), e os itens comuns.

### Fechar

**Delete**, **Apagar** no menu ou a lixeira da barra de seleção. Apagar o cartão encerra o processo. **Ctrl+Z**
traz o cartão de volta, e o terminal abre de novo.

### Funções, presets, modelo e esforço

- **Preset**: o que aparece no botão Terminal. Nome, motor e o comando digitado no terminal quando ele abre.
- **Função**: um papel escrito uma vez. Nome, prompt (vai como primeiro pedido), pasta opcional, modelo e esforço.
- **Modelo e esforço**: escolhidos nos presets e nas funções (a função vence o preset), na página Agentes. Não se
  escolhem pelo cartão. Esforços: `low`, `medium`, `high`, `xhigh`, `max` e `ultra` (o `ultra` só no Codex).
  Modelos sugeridos: Claude `fable`, `opus`, `sonnet`, `haiku`; Codex `gpt-5.6-terra`, `gpt-5.6-luna`. Um agente
  troca o modelo de um cartão livre que ele abriu com `ork modelo <cartão> <modelo> --esforco <nível>` (a conversa
  continua); você, pelo MCP (`trocar_modelo`).

Detalhes em [Página Agentes](#página-agentes).

## Chat

Claude e Codex têm chat; o shell não. Um cartão de Claude ou de Codex fica **em chat** (a conversa em mensagens, sem tela de terminal) ou **em
terminal** (o de sempre). É o mesmo agente e a mesma conversa: trocar fecha um jeito e abre o outro retomando a
conversa, na mesma pasta. O shell fica só em terminal. Um cartão aberto pelo Auto também abre em terminal, por
enquanto.

### O que precisa

- O Claude Code instalado como **programa** (`claude.exe`). Se o `claude` do seu PC for um `.cmd` ou `.bat` (instalação
  por npm), o chat não abre: o cartão avisa e oferece **Abrir em terminal**.
- Uma versão do Claude que fale o modo chat. Se a instalada não fala, o cartão diz `Este Claude (2.1.x) não fala o modo
  chat.` e oferece **Abrir em terminal**.
- A pasta do cartão **confiada pelo Claude** (veja [Pasta que o Claude ainda não confia](#pasta-que-o-claude-ainda-não-confia)).

### Trocar Chat│Terminal

No cabeçalho do cartão, à direita, fica o seletor **Chat│Terminal** (a parte ativa aparece destacada).

- **Agente livre:** a troca é na hora. O cartão reabre no outro jeito com a mesma conversa.
- **Agente trabalhando:** o clique abre um menu:
  - **● Trocar quando terminar** (o padrão): o seletor mostra `→ Terminal ao terminar ×` e a troca acontece quando ele
    fica livre. O **×** desarma a troca.
  - **Interromper e trocar agora**: para a rodada e troca em seguida.
  - Se há um pedido de permissão aberto, o menu avisa que ele **vai ser negado**.
- Numa troca, perdem-se: a permissão aberta (vira negada), os comandos que o Claude deixou rodando em segundo plano
  (morrem com o processo) e o que estava escrito no campo do terminal. O que já foi gravado em arquivo fica.
- A rodada interrompida **fica na conversa**, marcada como `Parou aqui (você interrompeu)`.

O `ork` e o MCP trocam o motor com as mesmas regras: veja `ork motor` no [guia do `ork`](ork.pt-BR.md) e
`trocar_motor` no [guia do MCP](mcp.pt-BR.md).

### Bandeja e aprovação fora do Windows (1.9.21)

- **Ícone sem placa**: o ícone do app (barra, atalho, instalador) é o símbolo sem a chapa branca, em todos os sistemas.
- **Linux**: não há ícone de bandeja, então o app não fica segurando sozinho. Ao fechar a última janela, se há fluxo ligado ou tarefa no Auto, Orkester avisa **"Há fluxos ligados / tarefas no Auto; ao fechar, eles param"** com **Fechar e parar** e **Voltar**.
- **Aprovação de comandos perigosos no Codex (Linux)**: `rm -rf`, `sudo`, `doas`, `su`, `chmod -R`, `chown -R`, `dd`, `mkfs`, `shutdown`, `reboot`, `halt` e `poweroff` pedem a sua aprovação. Isso vale para o Codex; o Claude não tem essa regra nesta versão.
- **Ícone antigo depois de instalar no Windows**: é cache de ícones do Explorer. Desafixe e fixe o app de novo na barra, ou reinicie o Explorer (Gerenciador de Tarefas › **Windows Explorer** › **Reiniciar**).
- **Testes**: rodam nos três sistemas no repositório privado (disparo manual).

## Sistemas operacionais (1.9.19)

O Windows não muda nesta versão. O Linux está **em teste**: há um pacote AppImage gerado pela CI, sem instalador oficial, e ainda não está pronto para uso.

- **Codex**: o Orkester procura o `codex` no PATH e também em pastas comuns do sistema (no Linux, `~/.local/bin`, `~/.npm-global/bin` e `~/.bun/bin`).
- **Testes**: os testes de processo real rodam no repositório privado de provas, em Windows e Linux, por disparo manual.

- **Navegador** (fora do Windows): o Orkester não usa mais PowerShell para fechar o navegador de perfil. Fechar o navegador só atinge o perfil do próprio app; o navegador do dia a dia não é fechado.
- **Pacote em teste**: AppImage para Linux x64, gerado pela CI, **sem instalador oficial**.
## Codex em chat (1.9.16)

O Codex também tem chat, como o Claude. Um cartão de Codex **nasce em chat** (um processo `codex app-server` por cartão), e
o seletor Chat│Terminal vale para ele. A conversa é a mesma (a thread do Codex) e volta ao reabrir o app.

- **Resposta** do Codex com o rótulo `● Codex:`. Enviar com o turno aberto **redireciona** o turno (não entra em fila).
- **Parar** interrompe a rodada, que fica como `Parou aqui (você interrompeu)`.
- **Modelo e esforço** trocam sem reabrir o processo: valem a partir da próxima mensagem, e a conversa continua. O menu
  da pílula lista os modelos do próprio Codex.
- **Chat para terminal** reabre com `codex resume`, com o modelo e o esforço do cartão. **Terminal para chat** exige a
  primeira resposta antes (a mensagem diz "espere a 1ª resposta").
- **Conversa só no Chat com Codex não dorme**: ela abre direto, sem o "Parou aqui (o app fechou)" da conversa do Claude.
- O histórico do terminal do Codex é lido para o chat (desde a 1.9.17); o do Claude não vale para cartão de Codex.

**Pedidos de aprovação.** O comando e a edição aparecem no cartão como os do Claude. O Codex oferece várias opções, mas o
Orkester só usa **Aceitar** e **Recusar**. Nunca aparece "aceitar para a sessão" nem "aceitar e liberar o comando para
sempre". **Aceitar e não perguntar mais nesta conversa** no Codex troca o modo da conversa para aceitar edições. Modo
e modelo valem a partir da próxima mensagem. No Windows, o pedido mostra o comando (PowerShell), não o diff.

**Pasta fora da lista de confiáveis do Codex.** O Codex abre o chat em **qualquer** pasta e roda ali mesmo. Na primeira vez, o cartão mostra a nota **Esta pasta não está na lista de confiáveis do Codex; ele roda aqui assim mesmo.** Não há cartão de bloqueio, nem botões **Abrir em terminal** / **Escolher outra pasta**, nem dica para o Codex. **Confiar (botão e faixa) vale só para o Claude**, e o Orkester não grava o `config.toml`.
Se o Codex não é encontrado, o cartão diz "Reinstale o Codex CLI, ou abra o cartão em terminal."

**Limites.** Versão testada: Codex 0.177.4. Outra versão mostra um aviso, mas não bloqueia. **workspace-write** deixa o
Codex gravar no TEMP do usuário. As flags de permissão do comando do Codex não valem no chat: vale o modo do cartão
(`auto` por padrão). **Auto** com Codex continua abrindo em terminal.

**Modelos.** O menu da pílula e a Nova conversa leem a lista de modelos do próprio Codex, uma vez por janela (um canal interno do app, não um comando do `ork` nem do MCP). Se a leitura falhar, vale a lista de reserva. Um modelo novo que aparece no Codex só entra na lista ao reabrir a janela.

**Não verificado na tela:** o Codex real dentro do app (a prova usa um Codex de mentira; o Codex real foi testado à parte,
por script). O visual dos botões e do bloqueio.

### Histórico e código ao vivo (1.9.17)

- **Pede aprovação no Codex**: a chave vale também para o Codex, e a caixa da Nova conversa fica ativa. Enquanto o `ork` espera a sua resposta, ele pode ficar preso até 100 s.
- **Histórico do terminal**: ao abrir uma conversa do Codex que já tinha conversa no terminal, aparece `── do terminal · carregando… ──` e depois o histórico. Ele é lido sem retomar a conversa e sem gravar nada. Conversa longa: só o fim é carregado, com o aviso **Conversa longa: só o fim do histórico do Codex foi carregado.** Se não der para ler, o aviso diz o motivo e fica à mostra só o que já estava no chat.
- **Código ao vivo**: quando um comando do Codex grava arquivos, ao fim do comando o chat mostra o diff de cada arquivo que mudou (até 5 arquivos por comando; a pasta é lida até 2.000 arquivos). Troca só de BOM ou de fim de linha (CRLF/LF) não conta. Diff grande: só o começo, com o aviso **arquivo grande: só o começo do diff está à mostra**.

**Não verificado na tela:** o bloco `carregando…` (com o Codex de teste a resposta sai em milissegundos) e os avisos de cortado e de erro.

### Modo de permissão

O seletor **◇ Auto ▾** fica na barra de escrita. O modo inicial de uma conversa nova é **Auto**. Da mais cuidadosa à mais
solta:

- **Planejar**: só lê e monta um plano. Nada muda até você aprovar.
- **Perguntar**: pede seu OK antes de editar arquivo e da maioria dos comandos.
- **Aceitar edições**: edita os arquivos da pasta sem perguntar. Comando ainda pergunta.
- **Auto** (padrão): um verificador do Claude revê cada ação e barra a arriscada. Quase não pergunta.
- **Sem perguntas** (depois de um traço): faz tudo sem pedir. Escolher abre uma confirmação, com **Ligar Sem perguntas**
  e **Cancelar**. Ligado, a pílula fica com borda vermelha e um triângulo. Use só numa tarefa que você aceitaria desfazer.

Trocar de modo vale na hora, sem reabrir a conversa. O modo de cada cartão fica guardado e passa na troca
Chat/Terminal.

### Aceitar, rejeitar e pedidos de permissão

Quando o Claude quer editar um arquivo ou rodar um comando e o modo pede seu OK, o pedido aparece **preso logo acima da
barra de escrita**, fora da rolagem. Uma edição mostra o diff (um arquivo novo aparece todo em verde); um comando mostra
o texto do comando e a pasta. Os botões ficam sempre à vista:

- **Aceitar**: deixa passar.
- **Rejeitar**: recusa. O Claude recebe a recusa e segue.
- **Rejeitar com nota…**: abre um campo com a pergunta "O que ele deve fazer em vez disso?". A nota vai ao Claude junto
  com a recusa; o botão é **Rejeitar e mandar a nota**.
- **Aceitar e não perguntar mais nesta conversa**: aceita e muda o modo para **Aceitar edições**.

Se houver mais de um pedido, o título mostra `1 de 2` e eles são respondidos um por vez, na ordem. Depois de responder,
sobra uma linha na conversa, como `✓ Editou login.ts +40 −8 · aceito por você` ou `✗ Rejeitado por você … "nota"`.

**Só você responde.** Nenhum atalho de teclado aceita um pedido, e nenhum `ork` ou MCP responde por você. Enquanto o
pedido espera, um agente que pergunta sobre ele vê `pergunta` no `ork quem`.

### A conversa

- Sua mensagem aparece num bloco com um fio à esquerda. Um recado de outro agente (`ork pedir`) aparece com o selo
  **de <nome>**, para você saber que não foi você quem escreveu.
- **Enter** envia; **Shift+Enter** quebra a linha. **Esc**, com o foco no chat, para o agente. Enquanto ele trabalha, o
  botão de envio vira **■ Parar**.
- Se você manda uma mensagem com o agente ocupado, ela vai para a fila (**Na fila**) e entra quando ele terminar. O **×**
  tira da fila.
- Tudo o que ele faz entre duas falas (ler, buscar, rodar, editar, pensar) vira **um grupo recolhido**, como
  `▸ Leu 3 arquivos · buscou "senha"`. Um clique abre a lista, uma ação por linha.
- Enquanto a rodada roda, uma **linha de atividade** no fim mostra o que acontece agora, como `◐ Rodando npm test · 14 s`.
- **Código ao vivo:** enquanto o Claude escreve um arquivo, aparece uma janela de altura fixa (8 linhas no cartão, 14 na
  página Chat) com o fim do texto crescendo. Ela não empurra a conversa. Ao terminar, vira a linha `Editou login.ts +40 −8`.
- **Fim da vez:** a rodada recolhe em `▸ Trabalhou 2 min · leu 6 · rodou 3 · editou 2`. À mostra ficam a sua mensagem, a
  resposta do Claude e os arquivos mudados (até 3 linhas; com 4 ou mais, uma linha só). Um clique num arquivo abre o diff
  ali mesmo.
- **Perguntas e planos:** quando o Claude faz uma pergunta ou apresenta um plano, o cartão aparece preso acima da barra,
  como os pedidos de permissão. Se o cartão não aparecer, a pergunta vem como texto e você responde pela barra.
- **Erros:** um comando que falhou aparece dentro do grupo, com `✗`. Um erro da rodada (limite de uso, o processo saiu)
  vira um cartão vermelho que diz o que houve e o que fazer.

**Mensagem devolvida.** Se você escreve numa conversa do Claude em pasta sem confiança e o chat não consegue abrir, a sua
primeira mensagem volta para a caixa de texto. O cartão de bloqueio mostra o aviso **A 1ª mensagem não foi; ela voltou
para a caixa.** (some em 15 s), o texto do rascunho enquanto ele existir, e o botão **Copiar**. Não há campo de envio no
cartão. Um rascunho por conversa. No Codex não há volta: a mensagem simplesmente vai.

### Pasta que o Claude ainda não confia

O chat só roda numa pasta que o Claude já confia, porque o Claude em chat não mostra a pergunta de confiança. Se a pasta
do cartão ainda não é confiada, o corpo do cartão mostra `O Claude ainda não confia nesta pasta.` e oferece:

- **Confiar no repositório (<raiz>)**, quando a pasta fica dentro de um repositório git: a raiz do repositório vira
  confiada, com tudo o que está dentro dela. Senão, **Confiar nesta pasta (<pasta>)**.
- **Abrir em terminal**.

Confiar grava a confiança no arquivo de configuração do Claude (`~/.claude.json`), e só o seu clique faz isso. Depois de
confiar, o cartão reabre em chat.

### Página Chat (barra lateral)

A página **Chat**, na barra lateral, lista as conversas de Claude e de Codex do espaço, em quatro seções:

- **Esperam você**: no topo, só quando alguma conversa espera você (um pedido, uma pergunta, um plano). O ícone da página
  ganha um número.
- **Só no chat**: conversas sem cartão no Quadro (veja [Uma conversa fora do Quadro](#uma-conversa-fora-do-quadro)).
- **No Quadro**: os cartões em chat, um grupo por andar.
- **Fechadas**: conversas que você fechou com **Fechar o agente**. Cinza, recolhida por padrão; **Reabrir** traz uma de volta.

Cada item mostra o título, o estado, o tempo desde a última fala e a última fala ou o pedido aberto. Um cartão em chat no
Quadro tem um ▦ ao lado do tempo. Um Maestro com time mostra 👥 com o número. Os agentes do time não ganham item próprio:
aparecem no painel do time do Maestro.

O título é a sua primeira mensagem (o prompt da função não conta) até você renomear com o lápis.

### Nova conversa

**+ Nova conversa** abre um diálogo:

- **Com quem**: primeiro as funções do espaço, cada uma com a primeira frase do prompt e o modelo; depois os presets. o shell aparece apagado, com o motivo "Sem chat por enquanto: abre em terminal, no Quadro", porque o shell não tem chat. Claude e Codex aparecem normais.
- **Modelo · esforço**: vem preenchido pela regra de sempre (o que você pediu, depois a função, depois o preset). Uma dica
  diz de onde veio. Trocar o modelo zera o esforço.
- **Pasta**: a da função ou a do espaço. **Escolher…** escolhe outra.
- **Pasta sem confiança**: **No Quadro** e **+ Agente** esperam o **Confiar** da pasta antes de abrir; a falha aparece no formulário, não no chat.
- **Onde fica**: **Só no Chat** (o padrão desta página) ou **No Quadro** (ganha um cartão).
- **Primeira mensagem** (opcional): vira o título. **Começar conversa** (Ctrl+Enter) cria a conversa e envia.

Conversas novas começam em **Auto**. **Sem perguntas** pede a mesma confirmação da barra da conversa.

Um selo **coordena** marca a função que coordena o espaço (a que recebe as demandas da coluna de delegar).

**Como age (1.9.15).** A caixa **Pede minha aprovação antes de abrir ou fechar agentes, criar ou mover tarefas e ligar ou
rodar fluxos** vem entre **Onde fica** e a primeira mensagem. Ela já nasce marcada ou não pelo padrão de Configurações ›
Chat, e vale só para esta conversa (o link **Configurações › Geral** (cartão **Chat**) leva ao padrão e guarda o que você digitou). Com
**+ Agente**, no lugar da caixa aparece `Segue a chave de <raiz> (Pede aprovação)`, ou `(Sozinho, você vê)`: o agente
novo segue a chave do time. Com shell a caixa fica apagada; com Codex ela fica ativa (1.9.17). A chave muda depois no painel do time ou no **⋯**.

**Pasta sem confiança.** Se o Claude ainda não confia na pasta, o diálogo fecha e a conversa abre com a faixa **Confiar
nesta pasta** (ou **Confiar no repositório**) em foco, com **Escolher outra pasta** ao lado. A primeira mensagem fica
guardada e **vai sozinha depois do Confiar**. Se não for, ela volta para a caixa de escrever, com o aviso `A 1ª mensagem não
foi; ela voltou para a caixa.` Depois de escolher a pasta, o campo mostra o fim do caminho.

### Uma conversa fora do Quadro

Uma conversa criada como **Só no Chat** não tem cartão e não ocupa lugar no Quadro. Ela vive só na página Chat.

- **No Quadro**, quando há alguma, aparece no canto de baixo uma pílula: `3 conversas só no Chat · ● 1 espera você · Abrir ›`.
  O número no ícone do **Chat** conta todas as conversas que esperam você, estejam no Quadro ou não.
- **Fechar o app** não a apaga. Ao abrir de novo, ela fica **dormente**: nenhum processo roda até você escrever, e então o
  Claude retoma com o mesmo histórico. Se ela trabalhava quando o app fechou, a última rodada termina com
  `Parou aqui (o app fechou)`.
- **Fechar o agente** (menu **⋯**): para o Claude e leva a conversa para **Fechadas**. **Reabrir** continua de onde parou.
  Num Maestro, pergunta antes: "Fechar também os 3 do time?", com **Fechar todos** e **Só o Maestro**.
- **Abrir em terminal** (menu **⋯**) aparece enquanto a conversa está aberta e mostra a mesma conversa num terminal.
- **Renomear** (o lápis, ou **⋯** › Renomear).
- **Apagar conversa…** pede confirmação. Se tem time, o diálogo lista quem vai junto ("Vão junto: …"). Uma conversa que estava
  no Quadro volta com Ctrl+Z; uma que estava só no chat não volta. O histórico continua com o Claude.

Um recado enviado por outro agente a uma conversa fechada é recusado: "a conversa está fechada; o usuário precisa reabrir".
Um recado a uma conversa dormente a acorda.

### O time de um Maestro

Uma conversa em chat cujo agente abriu outros agentes mostra um **painel do time** à direita, "Time N" (312 px de largura;
272 px com menos de 1100 px de janela).

- **Parar todos** no topo. Com dois ou mais agentes trabalhando ou esperando, pergunta antes: as rodadas em andamento se
  perdem, e nada é desfeito nem fechado.
- **Resumo** do time: quantos trabalhando, quantos esperam você e quantos estão livres.
- **Uma linha por agente**: o avatar com a bolinha do estado, o nome, o selo da função, o estado em palavra e há quanto
  tempo ele está nesse estado, o `#tarefa` com o título e a última ação. Clicar no **#N** da tarefa (na linha do agente no painel do time, ou no cabeçalho ao abrir um agente do time) abre o Kanban já com o detalhe dessa tarefa aberto. A ordem: o Maestro, quem espera você, trabalhando, livre, ainda não abriu. Quem espera você tem uma barra
  âmbar à esquerda.
- **A sigla do agente** aparece na linha e nos recados da linha do tempo (1.9.15): as iniciais do nome, como `C2` para
  "Claude Code 2", `FA` para "Filho-A" e `N3` para "Neto3". Um filho de um filho entra com recuo e `↳`, um nível por vez.
- **Decidir na linha (1.9.15).** Quando o pedido preso muda a linha de um agente, a linha mostra **Aprovar**, **Recusar** e
  **Ver pedido ›**, e o estado vira `Espera você · pediu abrir Designer` (ou `fechar`). Quem ainda não abriu aparece
  tracejado, com o recuo de quem o pediu. Se o mesmo pedido já está na barra à vista, a linha fica só com **Ver pedido ›**.
- **Clicar numa linha** abre a conversa daquele agente no mesmo lugar, com a migalha `← Maestro 4 › Designer UX/UI`. Um agente
  em terminal abre o terminal dele.
- A última ação de cada agente fica guardada entre as aberturas do app, em `~/.orkester/ultimas-acoes.json`.
- **+ Agente** abre a Nova conversa já neste time. **Ver no Kanban** abre a página Kanban, sem escolher tarefa.
- **Onde moram os agentes**: o time mora onde o Maestro mora. Um Maestro só no chat abre os agentes também só no chat. Um
  Maestro no Quadro põe os cartões no Quadro, ao lado dele. Um Claude que um Maestro em chat abre nasce sempre em
  **terminal**, como antes.
- **Escrever direto a um agente**: a barra diz "(o Maestro vê o que você mandar)". Sua mensagem aparece na conversa do
  Maestro como **Você → Designer**. O Maestro recebe o aviso junto com a próxima mensagem ou pedido dele.

### Time espera você e painel em árvore (1.9.16)

- **Cabeçalho da raiz**: quando um agente lá embaixo (o filho, o neto) espera a sua decisão, a pílula do Maestro diz
  **time espera você**, com ◐. O tooltip lista os pedidos, um por linha.
- **Painel em árvore**: a raiz no topo e, abaixo dela, os agentes que ela abriu, cada um com os seus. Entre irmãos a ordem é:
  espera você, trabalhando, livre, ainda não abriu. Fechados vão para o fim.
- **Contador da fila de avisos**: com 1 pedido, `1 de 3`; com dois à vista, `1–2 de 3`. A fila não gira: ‹ e › ficam
  apagados quando não há mais para o lado. Os botões têm 24 × 24 px.
- **Pedido do time.** O pedido de alguém do time da **própria** conversa aparece na barra dela, com **Aprovar** e **Recusar**; na linha do painel fica só **Ver pedido ›** (que leva ao Quadro, com o cartão de quem pediu enquadrado), para o botão nunca aparecer em dobro. O pedido cuja raiz é outro time no painel não entra na barra. O contador `1 de 3 ‹ ›` da barra é dos pedidos **de fora** (raiz fora do chat, por exemplo um agente em terminal com a chave).
- **Conversa que espera confiança.** Na página Chat, a conversa cuja pasta ainda não é confiada aparece com um ponto âmbar parado e o motivo "espera confiar". O tooltip diz de qual agente é (Claude ou Codex).
- **Linha da decisão.** Quando você decide um pedido, a linha na conversa diz o que foi pedido, por exemplo "Pediu fechar Revisor".

### Linha do tempo do time (1.9.15)

[//]: # "chat/linhaDoTempo.ts, shared/linhaDoTime.ts, main/linhaDoTime.ts (1.9.15, frente F1/D2)"

Na conversa de quem coordena o time (o Maestro, em chat), a linha do tempo mostra o que o time faz, na ordem em que
aconteceu: as suas mensagens, as respostas dele, os recados e entregas entre agentes (mesmo os que não passam por ele),
as perguntas, os comentários do Kanban e as ações. Uma ação do Maestro vira uma linha curta, como `Criou #365 e #366`,
`Abriu Designer e Arquiteto` ou `Moveu #365 para Revisão`. Cada linha de ação tem o seu ícone: `＋` abriu, `×` fechou,
`＃` criou ou moveu. Um pedido que você aprovou vira **uma linha só**, a da ação (`✓ você aprovou`), sem repetir "abrir ·
abrir"; um que você recusou também é uma linha, com a sua nota entre aspas e o ícone `✗`. Enquanto um pedido espera você, a
rodada mostra uma linha, `⏸ Esperando você aprovar: …`, sem cronômetro.

- **Recados curtos** cabem numa linha (`C2 → FA ✉ 10:42 texto`). Os longos ganham `▸` para abrir. O recado que chega à raiz
  tem a mesma cara.

- **Filtro Falas | Falas e ações.** **Falas** esconde o trabalho (ler, buscar, rodar, editar e o código ao vivo) e deixa
  só o que foi dito. **Falas e ações** mostra tudo. O filtro fica guardado e vale para a página inteira.
- A lista não tem barra horizontal (o que não cabe termina em reticências). Se chega coisa nova enquanto você lê o que está
  acima, **↓ Novidades** aparece numa faixa própria, sem cobrir a última linha.
- A linha se atualiza enquanto o time trabalha, e o indicador **Trabalhando…** aparece também em **Falas**.
- Aparece só na página Chat e só na conversa que tem time. A conversa de um agente do time, e o cartão do Quadro, seguem
  como antes.

### Pedir aprovação antes (1.9.15)

[//]: # "main/portaoDaAprovacao.ts, shared/aprovacao.ts, chat/PedidoPreso.tsx, chat/PainelDoTime.tsx, ui/AvisoDeAprovacao.tsx (1.9.15, frentes E e F2)"

O painel do time tem a chave **Sozinho, você vê | Pede aprovação**. O padrão para as conversas novas vem de
Configurações › Geral (cartão Chat). O menu do cartão e o **⋯** da conversa também mudam a chave. Com **Pede aprovação** ligado, o que
gasta ou muda espera você antes de acontecer:

- **Abrir** um agente (`ork abrir`, `ork trocar`, subir um time salvo com `ork partitura usar`).
- **Fechar** um agente (`ork fechar`). `ork sair --com-as-minhas` com agentes abertos vivos vira um fechar, e também espera.
- **Criar** e **mover** tarefa no Kanban (`ork kanban criar`, `ork kanban mover`).
- **Ligar** e **rodar** um fluxo feito por agente (`ork fluxo ligar`, `ork fluxo rodar`). Pede **uma vez por versão** do
  fluxo: se alguém editar o fluxo, pede de novo. Fluxo que você fez nunca pede.
- A fila **Auto** de uma tarefa (`ork kanban auto rodar`) pede só quando o pedido vem pela chave do usuário no MCP. O `ork`
  de um agente recebe a recusa do próprio comando.

**Não pede:** recados e entregas (`ork pedir`, `ork entregar`, que você vê na linha do tempo), ler a tela, comentar no
Kanban, ver um fluxo e trocar o modelo (`ork modelo`), mesmo que a troca custe.

Como funciona:

- O pedido vale para a **conversa que aprova** (a raiz: a conversa que abriu os outros) e para o time dela: quem essa
  conversa abriu e quem eles abriram. Estar só ligado por corda não conta.
- O pedido aparece preso acima da barra, com **Aprovar**, **Recusar**, **Recusar com nota…** e **Aprovar sem perguntar
  nesta conversa**. Esta última desliga a chave da conversa e do time e aprova o que está preso.
- **Recusar com nota…** troca os botões por um campo, "O que ele deve fazer em vez disso?", e o botão **Recusar e mandar a
  nota**: **Enter** envia, **Esc** volta aos botões.
- O pedido de **fechar** diz o que se perde (por exemplo, `Shell · livre há 9 min · aberto por Filho-A`).
- Um pedido de um agente que está **fora desta conversa**, num cartão do Quadro, diz `(no Quadro)` no título e
  `de fora desta conversa` na nota, e tem **Ver ›** para mostrar o cartão.
- **Espera você** vale só enquanto o agente está parado esperando: no cabeçalho da conversa (pílula âmbar), no painel e no
  menu do modelo, que fica apagado com `Ocupado: espera você aprovar.` Livre, o painel mostra a última ação concluída. Se a
  conversa não abriu porque o Claude não confia na pasta, o cabeçalho diz **espera confiar**.
- Enquanto espera, o agente que ia abrir aparece no painel como **Ainda não abriu** (tracejado), e a conversa entra na
  seção **Esperam você** da página Chat.
- Uma conversa com a chave ligada segura **um pedido por vez**: um segundo pedido igual reaproveita o que já existe, e
  um diferente responde "depois" na hora. Até 20 pedidos presos por conversa.
- **Expira em 30 min** sem decisão. Quem pediu recebe na caixa que o pedido expirou.
- Quando a decisão demora além do prazo do comando (100 s pelo `ork`, 25 s pelo MCP), o comando volta com
  `O usuário pediu para aprovar isto antes…` e **não deve ser repetido**. A ação roda **uma vez** se você aprovar, e o
  resultado vai à caixa de quem pediu. Se você recusar, quem pediu recebe `O usuário recusou.`, com a sua nota.
- Se a conversa que aprova fecha ou é interrompida, os pedidos do time dela são cancelados. Os de quem foi
  interrompido ou fechado também caem; o usuário é quem os parou.
- Quando a conversa que aprova **não está em chat** (terminal, Codex ou shell), o pedido aparece num aviso no canto da
  janela, com **Aprovar** e **Recusar**. O aviso fica **embaixo, à esquerda** (não cobre o Quadro, os filtros do Kanban nem o
  enviar do Chat; dentro do Chat o pedido entra acima da barra), tem **Ver ›** e, com mais de um, o contador `‹ 1 de 3 ›`.
- Só você decide. Um `ork` ou o MCP não aprovam, e nenhum atalho de teclado aprova.

**Não é garantia absoluta.** A chave segura os comandos que o agente manda pelo `ork` ou pelo MCP. Ela não segura um agente
que vá atrás da chave do usuário (`ORK_CHAVE`) de propósito.

### O que mudou na conversa

- Sua mensagem é um balão à direita, com a hora. As respostas do Claude ficam à esquerda.
- Cada rodada tem espaço em volta. Entre duas falas, o que o Claude fez (leituras, buscas, comandos, edições) continua
  recolhido, como antes.
- Um **plano** é um cartão com o título `☰ Plano pronto · N passos`, e **Ver o plano inteiro**. Não parece mais uma pergunta.
- Os pedidos têm marcas próprias: um escudo para permissão, **?** para pergunta, **☰** para plano.
- **Parar** é um quadrado vermelho enquanto o Claude trabalha. A seta de envio põe na fila a mensagem escrita durante a rodada.
- Uma recusa fica na conversa como uma linha, com a sua nota se você escreveu uma.
- O **cartão no Quadro**, quando está pequeno, mostra o nome em letra grande, o estado em palavra e a última fala, e
  **Responder** quando espera você.
- O histórico do terminal numa conversa em chat vira uma linha, `2 mensagens no terminal`, que abre com um clique.
- **Modelo e esforço na barra (1.9.15).** A pílula do modelo da barra da conversa abre um menu com **Modelo** e
  **Esforço**. Com a conversa livre, a troca é na hora e a conversa continua. Com ela ocupada, o menu abre apagado e diz
  por quê. O modelo aparece com um nome só (`Haiku 5.5 · baixo`, na pílula e no cabeçalho), o esforço em português (baixo,
  médio, alto, extra, máx), um **✓** marca o modelo em uso e **padrão** fica aceso quando nenhum esforço foi escolhido.

### Histórico ao reabrir

Ao reabrir o Orkester, a conversa aparece como você deixou. As rodadas feitas no **terminal** aparecem num trecho
`── do terminal · 12 mensagens ──`, com só as falas e o nome das ferramentas. Se não der para ler o histórico do terminal,
aparece `12 mensagens no terminal — abra em terminal para ver`, com o botão **Abrir em terminal**.

Apagar o cartão, ou a conversa, apaga também a cópia que o Orkester guarda. A conversa em si fica com o Claude, como antes.

## Velocímetro, agentes trabalhando e ícones (1.9.17)

No canto inferior direito do quadro, dois botões:

- **Velocímetro** (embaixo à direita): abre o uso de cada conta, o mesmo painel de **Uso da conta**. O selo da barra de páginas saiu.
- **Agentes trabalhando agora**: mostra quantos agentes trabalham agora, em todos os espaços (sem número, ninguém trabalha). Clicar abre a lista, com nome, ícone, situação e há quanto tempo; clicar num agente troca de espaço se for preciso, vai ao cartão e o enquadra. Com ninguém trabalhando, a lista diz **Ninguém trabalhando agora.** Ele ocupou o lugar da antiga "memória usada por agente", que saiu.
- **Ícones**: o Claude tem o mascote em pixel art e o Codex, o prompt `>_`, na cor do tema.
- **Bandeja**: o ícone da bandeja saiu da placa branca. A prova foi uma simulação em fundo escuro; a bandeja real ainda não foi vista.
- **Caminhos e links**: caminho de arquivo vira link clicável com ênfase. **Copiar** avisa quando não consegue copiar.
- **Entrega com foto**: a entrega de um agente com foto de função mostra a foto no cartão; sem foto, fica a cartinha de sempre.
- **Recados agrupados**: três ou mais recados seguidos do mesmo par de agentes viram uma linha **A → B · N recados ▸**, que abre ao clicar.

**Não verificado na tela:** o botão com número real e o velocímetro com dados de conta reais, os menus e a barra de ferramentas.

## Uso da conta (1.9.16)

Mostra quanto da conta Claude e Codex já foi usado. O aviso é só informação: não bloqueia nada.

- **Resumo**: o velocímetro mostra só os agentes que já deram número. Quem não informa não aparece como 0%.
- **O velocímetro** fica embaixo à direita, no canto do quadro: clicar abre o uso de cada conta, com **reseta em…** e **atualizado há…**. A cor fica âmbar a partir de 80% e vermelha a partir de 95%. (Na 1.9.17 o selo da barra de páginas saiu.)
- **Configurações › Geral**, cartão **Uso da conta**, com a chave **Mostrar o velocímetro de uso da conta** (liga e desliga o velocímetro; ligada por padrão).
- **Claude**: a janela de **semana**; a de **5 h** pela linha de status, só em terminal (abaixo). A semana por modelo (por exemplo o Fable, que o `/usage` mostra) **não aparece no painel nesta versão**: o Claude não manda esse número ao Orkester.
- **Codex**: a janela de **5 h** e a de **semana**.
- **Janela de 5 h do Claude, pela linha de status (1.9.17, só em terminal):** o cartão de Claude em terminal recebe uma linha de status que o Orkester lê (um só `--settings`, com o do cartão e o nosso). Não entra no chat. Não é injetada se o cartão ou o `~/.claude/settings.json` já tem `statusLine` (o global só é lido) ou se o do cartão é ilegível. Precisa de `node` no PATH: sem ele a linha não sai. A linha de 5 h **só aparece com dado** ou, quando a linha de status confirma que a conta não tem a janela, com **não se aplica**. Sem nenhum dos dois, ela não aparece; nunca 0%. A semana também vem da linha de status; se as duas fontes trazem a mesma janela, vale a leitura mais nova.
- **"Não sei"**: valor fora de 0 a 100, negativo ou ausente aparece como "?" e nunca como 0%. Janela cujo horário de
  reset já passou some.
- **Como é lido**: o Claude informa pelo próprio processo; o Codex pelos cartões em chat e pelas últimas sessões do
  disco (só os últimos 512 KB de até 6 arquivos mais novos dos últimos 7 dias, no máximo 300 arquivos, nunca o texto da conversa).
  **Sessões mais antigas não são lidas.** A leitura acontece ao abrir o app e ao abrir o painel, no máximo uma vez por minuto. Não há processo em
  segundo plano.

**Não verificado na tela:** a aparência do selo e do painel na janela real, e o tempo de leitura em disco com muitas sessões.

## Cordas, bandas e partituras

### Cordas

[//]: # "estado/cordas.ts:10-22, quadro/Camadas.tsx:128-153, ui/menus.ts:666-668"

- **Desenhar**: arraste de uma **porta** (a bolinha na lateral do agente, ou a de baixo de uma banda) até outro
  agente ou banda. Ou escolha **Ligar a ▸** no menu do agente e depois outro agente do quadro.
- **O que significa**: os dois agentes podem conversar pelo `ork` (pedir, ver a tela, entregar). Corda ligada a uma
  banda vale para cada agente de dentro dela.
- **Sem direção**: ligar A→B ou B→A é a mesma corda. Não liga um cartão nele mesmo nem repete.
- **Apagar**: clique na corda e **Delete**, ou botão direito → **Apagar ligação**. Apagar um dos cartões leva a corda.
- Agentes abertos por outro agente no mesmo espaço já nascem ligados a quem os abriu.
- As linhas finas que saem de um agente até os visores de código **não** são cordas.

### Bandas

[//]: # "shared/quadro/bandas.ts:1-134, nos/Banda.tsx:10-25, ui/menus.ts:433-437, 492-496, 597-615"

Uma banda é uma moldura tracejada com nome: **todo agente cujo centro está dentro dela fala com todos os outros de
dentro**. Arrastar um agente para dentro ou para fora muda o time.

- **Criar**: menu do fundo → **Banda (grupo de agentes)…** (moldura vazia), ou selecione agentes → **Juntar numa
  banda…** (moldura em volta deles). Diálogo "Nova banda", campo "Nome do time".
- A barra de título mostra "N agentes · todos se falam" ou "vazia: arraste agentes para dentro". Arrastar a moldura
  leva o time junto. A porta de baixo liga a banda inteira a um agente de fora.
- Menu: **Renomear a banda…**, a lista "No time: …" e **Ver o time todo**. Máximo de 24 agentes; o nome não repete
  no andar.

### Partituras (times salvos)

[//]: # "shared/quadro/partituras.ts:8-89, ui/Partituras.tsx, paginas/agentes/Agentes.tsx:260-323, estado/espacos.ts:226-261"

Uma partitura guarda um time inteiro: agentes (nome, motor, comando, função, modelo, esforço), textos, post-its,
bandas, cordas e grupos. **A pasta não é salva**: cada agente abre na pasta do espaço onde o time sobe (ou na da
função). Cartões de código, de pasta e portais não entram.

- **Salvar**: selecione os cartões → botão direito → **Salvar como partitura…** → "Nome do time". O mesmo nome
  substitui a anterior.
- **Subir**: botão **Terminal** → seção **Times salvos (partituras)**, ou página Agentes → aba **Partituras** → **Subir**. O time sobe
  no centro da tela do andar à mostra; se o lugar está ocupado, desce até achar espaço. Ctrl+Z desfaz.
- **Renomear e apagar**: página Agentes, aba Partituras. Apagar não mexe nos cartões que já subiram.
- Valem para todos os espaços. Até 50 partituras, 40 cartões cada. Um agente sobe um time com
  `ork partitura usar "Nome"`.

### Trocar de conta do Claude (2.0)

Troca a conta do Claude sem perder as conversas. Vale para o **computador inteiro**: o Claude do VSCode e dos outros terminais muda junto. Não tem `ork` nem ferramenta do MCP para isso: só pela janela do app.

1. No velocímetro (canto inferior direito), abra **Uso da conta** e clique em **Trocar de conta** no bloco do Claude. O painel mostra o e-mail em uso (só neste computador) e a organização, se houver.
2. Confirme em **Trocar de conta do Claude**. As conversas abertas seguem na conta nova, que passa a receber o histórico delas; quem está respondendo termina antes; o que roda em segundo plano para.
3. Antes do login, o cartão de andamento espera os agentes do Claude ficarem livres. Quem ainda responde, está numa pergunta, tem texto digitado e não enviado, ou está abrindo aparece na lista, com **Ver** (leva ao cartão). Depois do login, quem ainda não reabriu aparece com **Deixar este para depois**: ele não reabre agora: segue como estava e volta a receber recados. Para ter certeza de que usa a conta nova, reabra o cartão.
4. Entre na outra conta no terminal do `claude auth login` que aparece no cartão. Quem entra é o Claude Code, pelo navegador; o Orkester não vê nem guarda senha ou token. Se o navegador entrar sozinho na conta antiga, saia dela ou use uma janela anônima. **Shift+Tab** sai do terminal.
5. Conferida a conta nova, o Orkester reabre cada agente do Claude na mesma conversa e zera o uso do Claude.

**Durante a troca**
- Um recado para um agente em troca fica guardado e chega uma vez, quando ele estiver livre.
- Tarefa do Auto com o Claude espera a troca acabar. Tarefa do Auto com o Codex segue normal.
- Rotina ou fluxo que usaria o Claude espera o cartão ficar livre e roda depois.

**Mesma conta**: se entrou de novo na mesma conta, nada é reaberto e o uso fica como está. Mesmo e-mail em **outra organização** conta como troca: o aviso diz a organização.

**Se o app fechar no meio**: a conta nova fica gravada antes de os cartões reabrirem, então vale na próxima abertura. Quem tinha recado guardado é avisado quando o app abrir de novo.

**Cancelar** vale enquanto a troca espera ou aguarda o login. Depois que a conta já trocou, o botão não volta atrás.

O Orkester nunca roda `claude auth logout` (sair apagaria também os logins de MCP) e não copia credencial. **Trocar a conta por fora** (num terminal, com `claude auth login`) também funciona: o Orkester percebe na próxima conferência e zera o uso, mas não reabre os cartões.

**Codex**: ainda não dá; o botão diz isso.

## Visor de código e árvores de código

[//]: # "nos/Codigo.tsx:25-419, estado/codigo.ts:34-327, shared/quadro/visor.ts:17-23, ui/menus.ts:159-276, 619-640, quadro/Camadas.tsx:150-230"

Quando um agente grava um arquivo na pasta dele, o Orkester abre um **visor** ao lado do agente: a lista dos
arquivos mexidos à esquerda (o mais novo em cima) e o arquivo escolhido à direita, com o **diff do git** (+ e − na
canaleta). Uma linha fina liga o agente ao visor.

**Cabeçalho do visor**: seguir o agente (mostra sempre o mais novo) ou fixar num arquivo; **Abrir no Leitor** e
**Ver formatado** em `.md`; quebra de linha; **diff ↔ arquivo inteiro**; **Reler agora**; **Recolher** (vira um
bloquinho com o nome e "N arquivos"; clique duplo abre). Sem git, ou arquivo novo, mostra o arquivo inteiro e diz
por quê.

**Pede aprovação** (no menu do agente): liga ou desliga a chave que pede a sua aprovação antes das ações do agente; o padrão vem do cartão Chat em Configurações › Geral.
**Ligar a ▸**: liga este agente a outro do quadro (cria uma corda).

**Menu "Visor do código"** (no menu do agente e no ícone de código do rodapé): ligar/desligar **Mostrar no
visor sozinho o que ele gravar**; **Mostrar o último arquivo mexido no visor**; **Árvores** ▸; recolher, abrir,
juntar ao lado do agente ou **Fechar o visor e parar de abrir**; **Mostrar as linhas até os visores**.

**Árvores de código** separam os arquivos por frente de trabalho: cada árvore tem um visor próprio. No submenu
**Árvores**: **Nova árvore…**, e em cada uma **Os próximos arquivos vêm para cá**, recolher/abrir, **Renomear a
árvore…** e **Desfazer a árvore**. No quadro, uma bolinha com o nome da árvore fica entre o agente e os visores:
clicar recolhe ou abre todos; arrastar leva a árvore inteira. Um agente cria árvores com `ork arvore`.

**Código herdado** (1.9.24): quando um agente passa o papel com `ork passar`, as árvores de código dele chegam **recolhidas**, perto do sucessor, com a marca **herdada de <nome>** (quem passou). Um visor solto, fora de árvore, fica onde estava.

**Um arquivo só**: explorador → **Ver o código no quadro**. Menu do cartão de código: ver inteiro / ver o que
mudou, abrir / recolher, tirar da coluna do agente / devolver, abrir no programa do sistema, mostrar a pasta.

Limites: até 50 arquivos por visor. Pasta grande demais não é vigiada ("aponte o agente para a pasta do projeto").

## Andares

[//]: # "ui/Andares.tsx:12-371, ui/acoesAndar.ts:37-117, main/andares.ts:11-189, ui/menus.ts:757-788"

Um **andar** é outro nível do mesmo espaço, com cartões e desfazer próprios. Se a pasta do espaço é um repositório
git, o andar ganha um **ramo e uma pasta à parte** (`git worktree`), e os terminais dele abrem lá: dois times mexem
no mesmo projeto sem se atropelar. O andar principal se chama **Térreo**.

- **Criar**: menu do fundo → Andares → **Novo andar…**, a paleta, o menu do espaço ou "+ Novo andar" na pilha. Dê o
  nome do que vai ser feito. Com git, a caixa "Ramo isolado com git" cria `andar/<nome>` a partir do ramo atual,
  numa pasta em `~/.orkester/andares/`. Sem git, o andar é só um quadro novo na mesma pasta.
- **Entrar**: a pílula **Andares** (canto inferior direito) abre a vista 3D com uma pílula por andar ("3 commits ·
  2 alterados" ou "em dia", atualizado a cada 5 s, também com a janela minimizada). Clique entra; botão direito abre o menu. Também pelo menu do
  fundo, pela paleta e pela lista de espaços. Fora do térreo, o indicador no canto superior esquerdo volta ao térreo.
- **Menu do andar**: **Ir para este andar**, **Renomear…**, **Status** ▸ (Trabalhando, Travado (precisa de você),
  Em revisão, Pronto, Sem status; aparece como um ponto colorido), **Mostrar a pasta do andar** (abre a própria pasta do andar; se não abre, avisa **Não deu para mostrar na pasta** com o motivo), **Juntar
  ao principal…** (só com git) e **Apagar andar…**.
- **Juntar ao principal**: faz um merge `--no-ff` do ramo do andar no ramo do térreo, tira o andar do quadro e
  apaga a pasta dele (opção de apagar o ramo também). É recusado se o térreo está sem ramo (HEAD solto) ou se o
  andar ou o principal têm mudanças fora de commit. **Também é recusado com terminal aberto no andar**: a pasta
  fica presa e o Windows não deixa apagá-la. Feche os terminais do andar e repita; a confirmação diz quantos há.
- **Apagar andar**: com terminal aberto no andar, também recusa ("Nada foi apagado"): feche os terminais dele e repita. Avisa da perda do que estiver fora de commit; apagar o ramo é opcional (os commits somem).
  Se um **Juntar** terminou o merge mas a pasta do andar sobrou (estava presa), o andar fica como uma pasta solta:
  **Apagar andar…** a remove (repetir o **Juntar** também termina, se o ramo já está no principal). Uma pasta
  que sobrou com arquivos seus dentro só é apagada com a sua confirmação; se ela não confere com o andar, o app diz
  para você mexer nela à mão.

## Espaços e janelas

[//]: # "ui/ListaDeEspacos.tsx:22-153, ui/menus.ts:694-748, main/janelas.ts:5-203, shared/janelas.ts:65-133"

- **Lista de espaços**: "Filtrar", **Nova janela** (Ctrl+Shift+N) e **Novo espaço de trabalho** no topo. Cada
  espaço mostra quantos terminais tem e um ícone quando está aberto em outra janela ("clique para ir até ela").
  Clique abre; clique duplo renomeia; os andares aparecem embaixo de cada espaço.
- **Menu do espaço**: Abrir, Abrir em nova janela, Ir para a janela dele, Renomear…, Mostrar a pasta do espaço (abre a própria pasta do espaço; se não abre, avisa com o motivo),
  **Trocar a pasta…**, Novo andar…, **Apagar espaço…** (o quadro, os post-its e os andares saem do app; a pasta do
  projeto e os ramos do git não são tocados; feche a janela dele antes).
- **Trocar a pasta…** (1.9.9): muda a pasta do projeto do espaço, no menu dele (vale para o espaço aberto aqui, para o
  fechado e para o aberto em outra janela). Abre o seletor de pastas do Windows e, escolhida a pasta, vale daqui em diante: os cartões novos abrem nela e
  os Arquivos, o Leitor, o visor do código e as rotinas novas passam a usá-la. A troca fica gravada: sobrevive a mexer
  no quadro e a fechar e reabrir o app. Casos:
  - **Nenhum terminal aberto:** troca na hora, sem perguntar.
  - **Com terminais abertos:** o app pergunta `Trocar a pasta de "Nome"?` e diz `Os N terminais abertos continuam em
    <pasta antiga>. Os novos abrem em <pasta nova>.` (`O terminal aberto continua…` quando é um só). **Trocar a
    pasta** confirma; **Cancelar** não muda nada. Só contam os cartões de terminal do Térreo que seguiam a pasta do
    espaço; um terminal que já tinha pasta própria não muda. Esses terminais ficam presos à pasta antiga, também
    depois de reabrir o app, mesmo que você troque a pasta do espaço de novo.
  - **Espaço com andares** (além do Térreo): o app recusa, com `Este espaço tem andares (ramos da pasta antiga).
    Pouse ou apague os andares antes de trocar a pasta.` Os andares são ramos do git da pasta antiga: use **Juntar ao
    principal…** ou **Apagar andar…** antes. A recusa vem antes do seletor.
  - Escolher a mesma pasta que já está não faz nada. Limite conhecido: **Ctrl+Z** no quadro depois da troca pode
    soltar os cartões da pasta antiga; ao reabrir o app, eles abrem na pasta nova (os terminais vivos não mudam).
- **Pasta ampla ou de rede: só com a sua permissão** (1.9.9). Você pode usar o `C:\` inteiro, `C:\Users` ou uma
  pasta de rede, mas o Orkester não enxerga uma pasta dessas sem você dizer que sim. Vale para **pasta ampla** (a
  raiz de um disco, a pasta de todos os usuários ou qualquer pasta acima da sua pasta de usuário) e para **pasta de
  rede** (`\\servidor\x`). A pergunta é uma janela do Windows que nada na tela consegue pular, com **Usar esta
  pasta** e **Cancelar** (o Cancelar é o padrão). Ela aparece ao:
  - **criar um espaço** e ao **trocar a pasta do espaço** (pelo seletor ou por `ork janela --novo "Nome" --pasta P`);
  - **adicionar uma pasta ao Leitor** (**Adicionar pasta…** ou arrastar uma pasta; no Leitor só a pasta ampla, a de
    rede segue recusada);
  - pôr no quadro um **cartão de pasta** (árvore de uma pasta) ou um **terminal com pasta própria**.

  O texto diz o que muda: "Essa pasta é o disco C: inteiro. O quadro do Orkester e o visor de código vão poder ler e
  abrir qualquer arquivo dentro dela. Usar mesmo assim?" (no Leitor: "O Leitor vai poder ler os arquivos .md de tudo
  o que estiver dentro dela."); para a rede: "Essa pasta está na rede (\\servidor\x). O Orkester vai se conectar a
  esse computador para ler o que está nela. Usar mesmo assim?". A resposta vale **por pasta e por uso** (Leitor ×
  quadro) **até você fechar o app**: o sim para o quadro não abre a pasta para o Leitor, nem o contrário.
  **Cancelar** não muda nada: o seletor volta sem pasta, o espaço não é criado e o `ork janela --novo` falha dizendo
  que você não confirmou. Um **cartão** de pasta ou de terminal cuja pasta você recusou **sai da tela**, e uma linha
  avisa: `Cartão não gravado: a pasta C:\ é ampla e você não confirmou.` (ou `…está na rede e você não confirmou.`;
  com vários, "(e mais N)"). Cartões de pasta de rede gravados antes da 1.9.9 perguntam uma vez, ao abrir o espaço: **Usar esta pasta** ou **Cancelar**, antes de o app tocar na rede. Cancelar tira esse cartão da tela, como um salvamento recusado, e o espaço abre sem ele; a resposta vale até fechar o app. Um terminal numa pasta de rede espera a sua resposta (`esperando você confirmar a pasta de rede…`, com a contagem); **Cancelar** abre o terminal na sua pasta pessoal. O **Novo andar** não toca numa pasta de rede sem o seu OK.
- **A primeira abertura** pergunta onde fica o projeto: veja [Primeiros passos](#primeiros-passos), passo 2.
- **Janelas**: cada espaço abre numa janela só; pedir um espaço já aberto traz a janela dele para a frente. Ao
  reabrir o app, as janelas da última sessão voltam (até 6), onde estavam.
- Os terminais continuam vivos ao trocar de espaço.

## Página Leitor de Markdown

[//]: # "paginas/leitor/* (Leitor.tsx, recentes.ts, atalhos.ts, pedido.ts), main/leitor.ts, main/leitorCaminhos.ts, main/abrirCom.ts, build/abrir-com.nsh, shared/leitor.ts, shared/markdown.ts. Tela nova da 1.9.9 conferida no código em 01/12/2026; o Abrir com do Windows só se vê com o app instalado"

Lê arquivos `.md` formatados, sem editar nada. Abre um arquivo de qualquer lugar do disco, não só de pastas.

- **No alto da lateral**, dois botões: **Abrir arquivo…** (**Ctrl+O**) abre o seletor do Windows, só para `.md` e
  `.markdown`; **Adicionar pasta…** (antes era "Fixar pasta…") põe uma pasta na lista. Abaixo, a busca
  **"Buscar por nome (Ctrl+F)"**: cada palavra precisa estar no caminho, sem ligar para acento; ela procura na pasta
  escolhida e também nos Recentes.
- **Arrastar e soltar**, em qualquer ponto da página: um `.md` abre; uma pasta entra em **Suas pastas**; qualquer outra
  coisa avisa "O Leitor abre só arquivos .md." Soltou vários, abrem os `.md` e o aviso diz quantos ficaram de fora.
- **Recentes**: os 15 últimos arquivos abertos, de onde vierem (lista, **Abrir arquivo…**, arrastar, **Abrir no
  Leitor** do visor, **Abrir com** do Windows). Cada linha mostra o nome e a pasta, em tom suave. O **×** tira o
  arquivo da lista; **Limpar** esvazia tudo. Arquivo que sumiu do disco aparece como "não existe mais", e o × continua
  lá. Abrir um recente dá acesso a esse arquivo só, não aos vizinhos dele.
- **Pastas**, em duas seções: **Dos espaços** (a pasta de cada espaço, sozinha) e **Suas pastas** (as que você
  adicionou, até 20; o × tira da lista e a pasta continua no disco). Clicar numa pasta mostra a árvore dela (pastas
  primeiro). Sem nenhum espaço aberto o Leitor funciona igual, com arquivos, Recentes e **Suas pastas**. Lista vazia:
  "Abra um arquivo ou adicione uma pasta."
- **À direita**: o arquivo formatado, com o nome e a pasta no título, **Voltar (Alt+←)** (até 50 arquivos de
  histórico) e o botão **⋯**. Recarrega sozinho quando o arquivo muda no disco, sem perder a rolagem. Sem nada
  aberto, a tela diz "Abra um arquivo .md (Ctrl+O), arraste um para cá ou escolha um na lista." e repete os dois
  botões.
- **⋯ do arquivo**: **Copiar caminho**, **Mostrar na pasta** (abre o Explorer com o arquivo marcado) e, se o arquivo
  está solto (não está em nenhuma pasta da lista), **Adicionar a pasta dele…**, que abre o seletor já nela.
- **Links**: `http(s)` e `mailto` abrem no navegador do sistema; link relativo para outro `.md` abre no Leitor. Imagens
  aparecem só como o texto alternativo, e HTML dentro do arquivo aparece como texto. Num arquivo solto, o link para
  outro arquivo **pergunta antes**: aparece "Esse link vai para fora do que você abriu." com o botão **Adicionar a
  pasta "X"…**; você confirma no seletor e só então ele abre. Nada abre por conta própria.
- **Abrir com o Orkester (Windows)**: depois de instalar, o botão direito num `.md` ou `.markdown` mostra o Orkester em
  **Abrir com**. O arquivo abre no Leitor, com o app fechado, aberto ou só na bandeja; com várias janelas, vai para a
  que você usou por último. O instalador **não troca** o programa padrão: o que abre seus `.md` hoje (VS Code,
  Obsidian, Bloco de Notas) continua abrindo. Para o Orkester virar o padrão, marque "Sempre usar este aplicativo" no
  Windows. Desinstalar tira o item. Só vale no app instalado (não no modo de desenvolvimento).
- **Atalhos**: **Ctrl+O** abre arquivo, **Ctrl+F** busca, **Esc** fecha o aviso e depois limpa a busca, **Alt+←**
  volta. Só valem com a página em tela.
- **Limites**: arquivo de até 400 KB; árvore de até 3000 arquivos e 10 níveis; ignora `node_modules`, `.git`,
  `dist`, `out`, `build` e pastas começadas por ponto; até 20 pastas adicionadas e 15 recentes.
- **Pasta ampla pede a sua permissão**: a **raiz do disco** (`C:\`), o que fica **acima da sua pasta de usuário**
  (`C:\Users`) e qualquer pasta acima dela não são recusados, mas o Orkester **pergunta** antes, numa janela do
  Windows (**Usar esta pasta** ou **Cancelar**; o Cancelar é o padrão), porque a árvore pode varrer o disco todo ou a
  casa dos outros usuários. Cancelou: a pasta não entra, sem mensagem de erro. A resposta vale para o Leitor até você
  fechar o app e não abre a pasta para o quadro (veja [Espaços e janelas](#espaços-e-janelas)). A sua pasta de
  usuário inteira **vale** sem pergunta.
- **O que continua recusado**: **pasta de rede**, porque a leitura fica lenta e o Leitor não percebe quando algo
  muda lá (`Pasta de rede não entra na lista. Abra o arquivo direto (Abrir arquivo…).`). Um **arquivo** de rede abre
  normalmente por **Abrir arquivo…**.
- **Quem decide o que o Leitor lê é você**: o que está nas pastas dos espaços, o que passou pelo seletor, o que você
  arrastou ou abriu pelo **Abrir com**. Pastas e recentes só entram por esses caminhos, e o visor de código não enxerga
  as pastas do Leitor. Agentes e páginas "+" não ganham acesso por aqui.
- Do quadro, o botão **Abrir no Leitor** do visor de código abre um `.md` aqui.

## Página Rotinas

[//]: # "paginas/rotinas/Rotinas.tsx, main/rotinas.ts, shared/rotinas.ts, main/espera.ts:231-256"

O app **digita** um pedido (ou comando) num cartão de terminal na hora marcada. Se o terminal está ocupado, parado
numa pergunta, encerrado, ou você está escrevendo nele, a rotina **pula a vez** (não acumula).

- As rotinas aparecem agrupadas por espaço. Cada uma mostra o cartão, a frequência ("a cada 30 min", "todo dia às
  09:00", "toda terça às 09:00"), a próxima vez, o último resultado ("rodou", "pulou: o terminal estava ocupado"…)
  e quantas vezes rodou.
- Botões: **Digitar agora (testar)**, **Pausar / Voltar a rodar**, **Apagar rotina** (só no espaço desta janela). A
  lista se atualiza **na hora** depois de criar, apagar ou testar uma rotina: não precisa sair da página.
- **Nova rotina no espaço aberto**: nome, o cartão (terminais do andar à mostra), o texto a digitar, e a
  frequência: **a cada…** (1 a 10080 minutos; fora disso o app recusa com "a cada N minutos vai de 1 a 10080 minutos (uma semana); para mais, use semanal" e o formulário mantém o que você digitou), **todo dia às…** ou **toda semana…** (dia e hora) → **Criar rotina**.
  Do menu do cartão, **Rotinas…** já chega com ele escolhido.
- **Só correm com o espaço aberto numa janela.** As de outros espaços aparecem aqui; pausar, ligar e testar valem
  para elas, criar e apagar não.
- Até 40 rotinas por espaço; texto de até 2000 caracteres.

## Página Agentes

[//]: # "paginas/agentes/Agentes.tsx, Funcoes.tsx, Presets.tsx, shared/modelos.ts, main/modelos.ts, shared/catalogo.ts"

Quatro abas: **Agentes**, **Funções**, **Presets**, **Partituras**.

**Agentes**: todos os agentes vivos de todos os espaços, só para ler ("daqui não se comanda agente nenhum"). Filtros
por **Espaço**, **Situação** (livre, ocupado, numa pergunta, encerrado) e **Motor**; **Recolher todos / Abrir
todos**. Cada cartão mostra função, motor, modelo · esforço (`padrão` quando nenhum foi escolhido; desde a 1.9.7, com o
que o config do motor diz entre parênteses, em tom suave, como "padrão (gpt-5.6-terra · high)", lido só das chaves de
modelo e esforço de `~/.claude/settings.json` ou `~/.codex/config.toml`; sem leitura, fica só `padrão`), caixa ("N recados esperando") e as tarefas do Kanban
(clicar abre a tarefa, trocando a janela para o espaço dele). Atualiza a cada 3 s.

**Funções**: cada função tem nome, **modelo**, **esforço**, pasta (vazia = a do espaço) e o prompt ("O que ele é, o
que se espera dele, o que não fazer…"). **Nova função**, **Desfazer alterações**, **Salvar** (desligado enquanto há
erro: sem nome, nome repetido, prompt vazio, modelo inválido, esforço que o motor não aceita). Um agente abre uma
função com `ork abrir claude --funcao "Nome"`. Uma função pode ser escolhida como **coordenador** opcional do espaço (veja [A página Kanban](#página-kanban)); "Maestro" é só um nome comum para ela.

**Foto da função (1.9.16).** Na página Funções, cada função pode ter uma foto no lugar da sigla. Clique em **Foto**
(ou **Trocar foto**) e escolha um PNG, JPG ou WebP de até 5 MB. A imagem é cortada no centro, quadrada, e salva com 128 × 128.
**Tirar** volta à sigla. Recusas: arquivo acima de 5 MB, lado maior que 4096 px, formato errado ou arquivo que não abre.
Sem foto (ou se o arquivo sumiu), o círculo mostra a sigla e a cor da função. A foto aparece no painel do time e nos
recados e entregas do chat. Na lista larga (1100 px ou mais, ou sem time) ainda não aparece. Funções apagadas e fotos que
sobram são limpas ao abrir o app. **Não verificado na tela:** o seletor do Windows e o visual da foto.

**Presets**: Nome, Motor (Claude Code, Codex, Só o terminal), Comando digitado no terminal, Modelo, Esforço.
**Novo preset**, **Restaurar padrão**, **Desfazer alterações**, **Salvar**. De 1 a 50 presets; comando de uma linha.

**Partituras**: a lista dos times salvos, com **Subir**, **Renomear** e **Apagar**.

**Modelo e esforço**: o que vale é o do pedido, depois o da função, depois o do preset. Vazio = o padrão do motor.
Esforços `low`, `medium`, `high`, `xhigh`, `max`, `ultra` (Claude não aceita `ultra`). Os modelos oferecidos vêm de
`~/.orkester/modelos.json` (opcional, você escreve), do cache do Codex e dos de fábrica. Modelo fora da lista abre
com aviso; esforço que o motor não aceita é recusado.

**Importar catálogo** (fichas de time em `.md`): não há botão. Use `ork catalogo importar <pasta>` ou a ferramenta MCP
`importar_catalogo`. Veja [`ork.pt-BR.md`](ork.pt-BR.md#fichas-de-time).

## Página Kanban

[//]: # "paginas/kanban/*, shared/kanban.ts, main/kanban.ts"

As tarefas do espaço desta janela, em colunas. "Tarefa" é do Kanban; "cartão" continua sendo o do quadro.

**Colunas de fábrica** (espaço novo, sem coordenador): **Demandas** → **Fazendo** → **Revisão** → **Feito**. Com
coordenador, vem uma coluna de delegar depois de Demandas (**Com o Maestro** em espaços de antes da 1.9.8b, senão
**→ <nome da função>**, por exemplo **→ Revisor**). Demandas e Revisão podem ser renomeadas mas não apagadas. A coluna de delegar não se apaga enquanto há coordenador. Sem coordenador, ela fica sem uso e se apaga pelo **⋯ › Apagar coluna…** (só vazia); ao escolher um coordenador de novo, ela volta.

**Topo**: a lista de espaços (trocar ali troca o espaço da janela); **+ Demanda**; **⋯** com **Nova coluna…**,
**Renomear coluna**, **Apagar coluna** (só vazia; se algum fluxo usa a coluna, o app pede confirmação antes, com a
lista dos fluxos e **Ver o fluxo**; os ligados desligam ao apagar), **Coordenador do espaço…** (opcional, veja Delegar e coordenar abaixo) e **Lixeira (N)**. Cada coluna tem o seu **⋯** no cabeçalho, com o Organizar
(veja [Pastas](#pastas-e-organizar) abaixo). Filtros: busca ("título, descrição ou
#número", tecla **/**), **Quem trabalha**, **Etiqueta**, **Esconder concluídas há mais de 7 dias** (vem marcada) e
**Limpar filtros**.

**Faixa "Ocupados sem tarefa"**: agentes trabalhando sem tarefa aberta. Clique → **Pôr numa tarefa** ou **Ir ao
cartão**.

**Colunas**: duplo clique no nome renomeia. Em Demandas, **+ Demanda** abre um campo que fica aberto para a
próxima. A coluna de delegar mostra quem é o coordenador e se está livre, ou "sem coordenador" (ou "<função> não está aberto").

**Tarefa**: número, título, etiquetas, comentários, um chip por agente trabalhando nela (com a situação) e, desde a 1.9.12, a linha **Agora** e o tempo na coluna (veja Ler o cartão, logo abaixo). Clique abre o **painel** à direita, em três blocos: **Entender** (o `#N`, o tempo na coluna, o título editável, a descrição em Markdown, com o lápis para editar, e a caixa **Agora**); **Agir** (**Entregar a…** (qualquer agente Claude ou Codex aberto; **Retirar** desfaz), **Coluna**, **Trabalhando nela** (Ir ao cartão, tirar, **+ pôr um agente**, que avisa a caixa dele) e **Comentários** (Ctrl+Enter envia)); e **Histórico**, recolhido toda vez que você abre a tarefa: os comentários anteriores, **Trabalhou nela** (os agentes que já passaram por ela; os abertos ficam em Trabalhando nela), as etiquetas (até 8, de até 24 letras; dá para digitar várias de uma vez separadas por vírgula, `cliente-a, 1.9.7`, e Enter; repetida entra uma vez só, a mais longa é cortada em 24 e a que passa de 8 fica de fora, e o aviso diz qual; o campo sugere as etiquetas em uso no espaço; na criação vai só o título, e as etiquetas entram depois, no painel), a pasta e quem criou. **Apagar (vai para a lixeira)** fica no fim do painel, fora do Histórico.

**Arrastar**: leve a tarefa entre colunas (Esc cancela). **Soltar na coluna de delegar = entregar ao coordenador**: ele recebe o pedido na caixa dele. O coordenador é o
agente Claude ou Codex vivo com a função escolhida em **Coordenador do espaço…**; sem ele aberto, a coluna recusa e
nada se move. Voltar a tarefa a Demandas, ou apagá-la, desfaz a entrega.

**Texto da tarefa**: título curto, no que muda; a descrição começa pelo que é (é a 1ª frase que o cartão mostra), depois Por quê e Pronto quando, uma linha cada. O cartão mostra o título inteiro (até três linhas) e a 1ª frase da descrição; o painel mostra o título inteiro e mantém as quebras de linha da descrição. Comentário longo é cortado com **ver mais**, e cada comentário mostra há quanto tempo foi postado ("há X"). As etiquetas ficam na linha do número. Não cole o brief inteiro: ele é para o agente.

**Regras**: delegar é só seu. Agentes trabalham nas tarefas pelo `ork kanban` (pegar, mover, comentar); um agente
que não é o coordenador leva para Revisão, e Feito é seu e do coordenador. Atribuir só avisa o agente. O selo **#N** no
cartão do agente mostra a tarefa dele.

**Atalhos**: **N** nova demanda, **/** busca, **Esc** fecha o painel.

**Lixeira**: **Restaurar** (volta à coluna de onde saiu; o que estava na coluna de delegar volta para Demandas; nunca com entrega) e **Esvaziar a lixeira**.

Limites: 500 tarefas, título 120 caracteres, descrição 8 KB, 12 colunas, lixeira de 50.

### Ler o cartão (1.9.12)

[//]: # "paginas/kanban/{resumo,TarefaNoKanban,PainelDaTarefa,PaginaKanban,Coluna}.tsx, shared/linksDoTexto.ts, shared/markdown.ts (links: kanban), main/kanban.ts e main/caminhoDoKanban.ts (abrir caminho). Plano: PLANEJAMENTO-1-9-12.md (§0, §2 e §5)"

**Agora**: o cartão mostra, numa linha, a 1ª frase do **último comentário** (`Agora: …`), para saber em que pé está sem abrir a tarefa. No painel, a caixa **Agora** traz o comentário inteiro, com **ver mais**. Sem comentário, não aparece. Não aparece na coluna final nem no modo compacto.

**Tempo na coluna**: o cartão diz há quanto tempo a tarefa está na coluna (`em Revisão há 2 d`). Tarefa movida desde a 1.9.12 conta da entrada na coluna. Tarefa de antes não guarda essa data: conta da última mudança e aparece como `há pelo menos 3 d`, porque ela está ali pelo menos desde então. A coluna final (Feito) não mostra tempo. O topo do painel mostra o mesmo tempo.

**Limite de tempo da coluna**: no **⋯** da coluna, **Limite de tempo** escolhe **Sem limite**, **4 horas**, **1 dia**, **2 dias** ou **1 semana**. Todas começam sem limite. Passado o limite, o tempo do cartão fica âmbar (`passou do limite da coluna`) e o cartão ganha uma borda fina (no compacto, o tempo curto: `⚠ 3 d`); sem limite, não há cor. O limite é seu: nenhum comando do `ork` nem ferramenta do MCP muda, e o agente não tem como pôr um. A coluna final não tem limite. Vale para todas as janelas do espaço.

**Cartões detalhados ou compactos**: no **⋯** do Kanban, **Cartões** › **Detalhados** (o padrão) ou **Compactos (número e título)**. A escolha vale para este espaço, nesta máquina, e continua depois de fechar o app. No compacto, o cartão é o número, o título (até três linhas) e a contagem de comentários 💬, mais o que pede ação: o agente numa pergunta (`espera resposta`), o selo do Auto e a borda do limite; quem passou do limite mostra o tempo curto (`⚠ 3 d`). A coluna final é sempre compacta, mas mostra os agentes abertos e a entrega; só os fechados somem.

**Links**: na descrição e nos comentários, estes viram link:

- `http://` e `https://` abrem no navegador. Outros esquemas (`mailto:`, `file:`) ficam texto.
- **Um `.md`** dentro da pasta do espaço abre no **Leitor**. Vale o caminho relativo à pasta do espaço (`.contexto/nota.md`, `./x.md`, `docs/a.md`) ou um absoluto que esteja dentro dela, ou dentro da pasta da entrega do Auto (`~/.orkester/auto/`).
- **Outro arquivo ou pasta** dentro desses lugares: só **Mostrar na pasta**, que abre o Explorador com o item selecionado. Nunca abre nem executa o arquivo.
- **Fora** da pasta do espaço (caminho absoluto de outro lugar, `..` que escapa, caminho de rede `\servidor`): vira link, e o clique mostra `Esse caminho (…) está fora da pasta do espaço.`, sem abrir nada. Esquemas como `mailto:` e `file:` ficam texto.
- **Não existe**: o link aparece; ao clicar, logo abaixo do link clicado aparece `Não achei … na pasta do espaço.`, sem trocar de página.
- **Nome com espaço**: escreva entre crases, por exemplo `` `docs/meu arquivo.md` ``.

### Pastas e Organizar

[//]: # "paginas/kanban/{Coluna,pastas,PainelDaTarefa,filtros}.ts(x), shared/kanban.ts, shared/kanbanOrganizar.ts, main/kanban.ts (1.9.7, K1, K2 e Organizar simples)"

Desde a 1.9.7 cada coluna agrupa as tarefas em **pastas recolhíveis** (uma por versão, por exemplo), para o Feito não
virar uma lista sem fim. Serve para qualquer espaço: as pastas vêm das **etiquetas** das tarefas.

- **Na coluna**: as tarefas sem pasta ficam no alto; depois, as pastas, da mais nova para a mais velha. Clique no
  cabeçalho de uma pasta para abrir ou recolher; o que fica recolhido é guardado nesta máquina, por espaço. No
  **Feito**, só a pasta da versão atual nasce aberta.
- **Uma tarefa**: o painel dela tem o campo **Pasta**, com sugestões das pastas que já existem; digite e Enter muda,
  apague e Enter tira. Arrastar um cartão para dentro de uma pasta também o põe nela. Uma pasta com o mesmo nome sem
  contar maiúsculas e acentos vira a mesma (não nasce "geral" ao lado de "Geral"). Nome até 40 caracteres.
- **Filtro e busca**: há um filtro **Pasta**; a busca também acha pelo nome da pasta e abre as pastas que têm
  resultado.
- **Etiqueta de versão** é a que tem cara de versão: `1.9.6`, `v2.0` (não valem `2024` nem `fluxos`).
- **Automático**: a tarefa sem pasta que **chega no Feito** com uma etiqueta de versão entra sozinha na pasta da
  versão, e o histórico dela diz "Organizar automático". Quem já estava no Feito e teve a pasta tirada por você não
  volta. Vem ligado; no menu **⋯** da coluna final, o item diz **Organizar sozinho por versão: ligado (desligar)** ou
  **…: desligado (ligar)**, e só você o muda.
- **Primeira abertura na 1.9.7**: uma vez por espaço, se o Feito tem tarefas sem pasta com etiqueta de versão, a
  página as põe nas pastas da versão e avisa "Feito organizado por versão · **Desfazer**". Espaço sem etiqueta de
  versão: nada acontece, nem aviso.
- **Organizar uma coluna**: no menu **⋯** do cabeçalho de cada coluna (não há botão no topo):
  - **Organizar por versão** (só aparece se a coluna tem etiqueta de versão);
  - **Uma pasta para cada etiqueta** (desligado se nenhuma tarefa sem pasta tem etiqueta): cada tarefa vai para a
    pasta de uma etiqueta dela. Com várias, vale a de versão; se não há, a mais usada naquela coluna; no empate, a
    primeira em ordem alfabética. A tarefa fica numa pasta só, e as outras etiquetas continuam nela;
  - **Juntar numa pasta ▸**: escolha uma das etiquetas da coluna, com quantas tarefas **sem pasta** a têm
    (`cliente-a (3)`); só essas vão para a pasta de mesmo nome. Uma etiqueta cujas tarefas já estão todas em pastas
    aparece desligada, "(já em pastas)".

  Aplica na hora, sem prévia, e só nas tarefas **sem pasta** (tarefa com pasta nunca é mexida por nada automático).
  Depois o aviso diz para onde foram, com **Desfazer**: `2 tarefas → pasta "1.9.7"` ou `5 tarefas → 3 pastas`, e a
  pasta de destino abre e a coluna rola até ela. Sem nada a mexer, "Nada a organizar em <coluna>: …" e nada é gravado.
  Se alguém mexeu numa daquelas tarefas depois, o Desfazer a pula. Com o kanban só de leitura, nada disso fica ativo.
- **Pelos agentes**: `ork kanban pasta` e `--pasta` no criar e no editar (veja [`ork.pt-BR.md`](ork.pt-BR.md#kanban));
  pelo MCP, `pasta` em `kanban_criar`/`kanban_editar`. Organizar muitas tarefas de uma vez é sempre seu, pela página.

**Entregar e coordenar (1.9.8b):**
- **Entregar a…** no painel da tarefa escolhe quem a recebe. O agente recebe o pedido completo. **Retirar** devolve a tarefa à coluna de antes.
- **Coordenador do espaço** (opcional): no **⋯** do Kanban. Escolha a função que recebe as tarefas soltas na coluna de delegar ("Com o Maestro"). **nenhum** deixa o espaço sem coordenador: a coluna mantém o nome e diz "sem coordenador". Nada mais quebra.
- Agente que recebe uma tarefa não vira coordenador. Terceiro agente não cancela a entrega alheia. Entregar é só do usuário: pela página, por `ork kanban entregar` de fora do app, ou pelo MCP (`kanban_entregar`). Entre agentes, o pedido vai com `ork pedir --tarefa N`.
- Instalação nova começa como **Meu espaço**, sem coordenador, com quatro colunas e um quadro vazio que mostra o que fazer.

### A coluna Auto (1.9.11)

[//]: # "shared/kanbanAuto.ts, main/kanbanAuto.ts, main/kanbanAutoVerbos.ts, main/confiancaClaude.ts, main/bandeja.ts, paginas/kanban/{ColunaAuto,DialogoRodarSozinha}.tsx. Plano: PLANEJAMENTO-1-9-11.md (§0, §2, §5, §6 e §7)"

A coluna **Auto** roda tarefas sozinha. Você solta uma tarefa nela, e o app abre um agente (Claude ou Codex) e trabalha
na tarefa enquanto você faz outra coisa. É o mesmo Kanban de sempre: sem coordenador e sem função obrigatória.

- **A coluna é virtual.** Ela mostra as tarefas esperando na fila e as que estão rodando. A tarefa continua na coluna
  em que estava; o arquivo do quadro não muda de formato. A coluna fica logo depois da coluna de entrada. Com a fila
  vazia, ela fica estreita, e o menu **⋯** dela pode escondê-la neste espaço.
- **Soltar uma tarefa nela** abre **Rodar sozinha**, com:
  - **Agente**: Claude ou Codex; **função** (opcional), **modelo**, **esforço**.
  - **Permissão**, padrão **auto** (a própria CLI decide o que é seguro; o que ainda pedir aprovação espera você). As
    outras opções: a permissão da função ou do preset (nada muda), aceitar edições, e **sem perguntas** (pula todas as
    permissões). "Sem perguntas" só existe no andar novo, e aparece com um aviso vermelho.
  - **Onde**: um **andar novo** (uma pasta própria, num ramo próprio, que não mexe nos arquivos do espaço) ou a **pasta
    do espaço**. Andar novo exige que a pasta seja um repositório git; a opção só aparece onde ela é.
  - **Dúvidas vão para**: **você** (o padrão) ou um agente com uma função (veja *Dúvidas* abaixo).
- **Confiança do repositório (só Claude).** O andar é um worktree do git, e o Claude pergunta pela **raiz do repositório**,
  não pelo andar. Por isso, quando a pasta do espaço está num repositório git que o Claude ainda não confia, o
  formulário oferece **Confiar no repositório deste espaço (<raiz>)**: igual a responder Sim no Claude, grava uma linha
  no `~/.claude.json` (só essa entrada; o resto do arquivo não é tocado), e só quando você clica. Sem isso, um Claude no
  andar novo para na pergunta de confiança dele, e a tarefa espera você. Já confiável: o formulário avisa. Sem git: a
  caixa não aparece (e não há andar novo). O **Codex** não tem isso: no andar novo ele faz a pergunta dele, e a tarefa
  mostra **espera você** até você responder.
- **A fila.**
  - O **limite** (de 1 a 4, padrão 1) vale para o PC inteiro, não para cada espaço. Você o muda no topo da coluna.
  - A mesma tarefa nunca entra duas vezes.
  - Um item da fila que ainda não começou tem um **×** que o tira da fila.
  - Os terminados (feito, erro, cancelado) ficam guardados, até os 40 últimos, em **recentes**, recolhidos.
  - Cada item mostra um selo: **na fila**, **rodando em** (o cartão em que roda), **espera você**, **erro** (com o
    motivo; dá para dispensar) ou **entregou**.
  - **Espera você não ocupa vaga:** enquanto um item espera uma resposta sua (pergunta ou dúvida), a próxima da fila
    começa. Quando você responde, ele volta a contar e pode passar do limite por um tempo; nada é fechado por isso, e
    a fila só anda de novo quando o uso cair abaixo do limite.
  - **Erro devolve a tarefa:** se o terminal fecha, o agente não abre ou o app reinicia, a tarefa volta para a coluna de
    onde saiu, com um comentário do erro. O andar que o Auto criou é apagado só se estiver vazio (sem mudança e sem
    commit; o ramo sai com `-d`, nunca forçado); com trabalho dentro, ele fica e o comentário diz onde. Se o Windows ainda segura a pasta desse andar vazio, o app tenta de novo depois de 5 s, 15 s, 45 s e 2 min, e comenta só o resultado; nunca força a exclusão.
- **O que o agente recebe** (quando chega a vez). O app confere tudo antes: a tarefa ainda existe e está aberta, ninguém
  trabalha nela, e a função escolhida existe. Só então cria o andar novo (se escolhido), abre o agente num cartão do
  quadro e manda o pedido. O pedido traz o título e a descrição da tarefa, os cinco últimos comentários, a pasta em que
  ele trabalha, e estas regras:
  - trabalhar só nessa pasta, e terminar a tarefa de ponta a ponta, rodando as verificações do projeto;
  - arquivos fora do git (como `.env`) não vieram, e não devem ser copiados nem procurados;
  - sem push e sem pull request; não mexer em outras tarefas; não mover nada para Feito;
  - ao terminar, ou se travar: `ork entregar` com o que mudou, onde, e o que conferir.

  A tarefa vai para **Fazendo** (ou para a coluna de trabalho) quando o agente a pega.
- **Como termina.**
  - `ork entregar` → a entrega vira comentário na tarefa (entrega longa vai para um arquivo, e o comentário diz onde),
    e a tarefa vai para **Revisão**. Nunca vai para Feito sozinha.
  - O agente para sem entregar → a tarefa vai mesmo assim para **Revisão**, com um comentário dizendo que ele parou.
  - O terminal fecha antes do fim → o item mostra um **erro**.
  - O app cai ou reinicia com uma tarefa rodando → o item mostra um **erro**, e ele **nunca roda sozinho de novo**.
    Para rodar outra vez, solte de novo na coluna Auto.
  - O quadro não tem coluna de revisão → a tarefa fica onde estava, com um comentário e um aviso.
- **Perguntas.**
  - **Pedido de permissão da CLI nunca vai para agente.** Um agente não aperta tecla de aprovação no cartão do Auto
    (`ork teclas` é recusado ali). O pedido deixa a tarefa **esperando você**, e ela segue depois da sua resposta.
  - **Dúvidas de trabalho** vão para quem você escolheu em **Dúvidas vão para**. Com uma função escolhida, o app liga o
    agente do Auto ao primeiro agente aberto com essa função no mesmo andar (ou abre um, se nenhum estiver aberto). Ele
    recebe a orientação de decidir só o que é técnico e dá para desfazer (como fazer, onde pôr, qual de dois caminhos
    equivalentes), e de devolver a você o que é de produto, dinheiro, conta ou acesso externo, apagar o que não é da
    tarefa, push ou publicação, e o que não tiver certeza. Cada decisão dele vira um comentário na tarefa, para você
    revisar.
  - Se ele não responder em 10 minutos, ou devolver a pergunta, a tarefa mostra **espera você**.
  - O decisor que o Auto abriu fecha junto com o último item que o usa. Um que já estava aberto nunca é fechado.
  - Um agente que não consegue decidir manda `ork entregar --duvida "a pergunta"`: a pergunta vira comentário, e a
    tarefa fica onde está, com o selo de dúvida (espera você), e a vaga fica livre para a próxima da fila.
- **Quem faz o quê.** Só você põe tarefa na fila, tira e muda o limite. Agentes só leem a fila (`ork kanban auto`).
- **Apagar.** Uma tarefa rodando no Auto não pode ser apagada: feche o agente antes. Uma que só está na fila sai da
  fila junto.
- **A bandeja.** Enquanto houver tarefa na fila ou rodando, o app fica na bandeja mesmo com todas as janelas fechadas.
  O balão da bandeja diz quantas tarefas estão prontas para revisão. Quando o app começa uma tarefa sem janela aberta,
  abre a janela do espaço **sem roubar o foco**: o cartão novo aparece no andar dele, e você continua onde estava.
- **Comandos e ferramentas**: `ork kanban auto` e as ferramentas MCP `kanban_auto`, `kanban_auto_rodar`,
  `kanban_auto_tirar` e `kanban_auto_limite` estão em [`ork.pt-BR.md`](ork.pt-BR.md#kanban) e
  [`mcp.pt-BR.md`](mcp.pt-BR.md#ferramentas).


### Rodar várias e a espera pela pasta (1.9.23)

- **Rodar várias**: escolha várias tarefas na coluna Auto. Viram um **lote**: a fila roda até o limite do PC e o resto espera. Pelo `ork`, `ork kanban auto rodar 12 15 18`.
- **+ outras tarefas**: acrescenta tarefas ao lote que já está rodando.
- **Limite proposto**: ao confirmar um lote maior que o limite, o formulário propõe o limite **2** (só quando o lote vai para um andar novo; na pasta do espaço não propõe) e avisa o efeito na cota (mais de um agente ao mesmo tempo). Você confirma ou ajusta. Quem confirma sobe o limite do PC.
- **O lote é um conjunto**: o contador mostra o andamento, por exemplo `Lote · 1 de 3 terminadas`; erro e cancelada aparecem à parte (`· 1 com erro · 1 cancelada`). Uma tarefa **dispensada** (já terminada) sai do lote e do total. **Tirar o lote** tira o lote inteiro; tirar uma tarefa só encolhe o total.
- **Espera pela pasta**: tarefas que usam a **mesma pasta** rodam uma por vez; as outras mostram **esperando a pasta**, na coluna e no selo da tarefa. A pasta é comparada pelo caminho real: junção e diferença de maiúsculas contam como a mesma. Espaços em pastas diferentes correm juntos, mesmo que sejam do mesmo repositório.
### Tarefas arquivadas (2.0)

Um espaço guarda até 500 tarefas no quadro. Quando as **concluídas** passam de 100, as mais antigas vão sozinhas para o arquivo do espaço. Saem do quadro e deixam de contar no limite; não são apagadas. Só vai para o arquivo o que está na coluna final (**Feito**, por padrão): o que está em andamento fica.

- Ficam no quadro as 100 concluídas mais recentes. Uma concluída ou comentada nas últimas 24 horas fica, mesmo passando de 100, enquanto houver vaga.
- Não sai a tarefa que está no Auto (ou num lote aberto), nem a que tem recado na fila.
- O aviso "As concluídas antigas foram para Arquivadas (menu ⋯). Nada foi apagado." aparece uma vez por espaço.
- **⋯ › Arquivadas (N)** mostra a lista, com busca por título, descrição ou #número. **#N** abre a tarefa só para ler. **Trazer de volta** põe a tarefa de novo no quadro.
- Pelo `ork`, `ork kanban ver N` lê uma tarefa arquivada.
- Ela também sai da linha do tempo do time, das consultas dos fluxos e do filtro da página.
- Com 500 tarefas abertas ou em uso, não há o que arquivar: criar tarefa é recusado com "conclua (leve para Feito) ou apague".

## Página Fluxos

[//]: # "paginas/fluxos/{Fluxos,Lista,Pastas,Editor,PainelDoNo,Execucoes,ConfirmarLigar}.tsx, paginas/fluxos/editor/teclas.ts, shared/fluxos/*, main/fluxos/servico.ts, main/regrasDaBandeja.ts, main/bandeja.ts"

Automações desenhadas em nós: um **gatilho** (uma tarefa que muda de coluna, uma entrega, um agente que parou, a
hora, ou o botão **Rodar fluxo**) e o que fazer depois (recado, tarefa, aviso, decidir, mexer nos dados, JavaScript,
chamar uma API). Cada espaço tem os seus fluxos. **O guia completo** (o formato, os ajustes de cada nó, expressões,
Código, HTTP, credenciais, limites e receitas) está em [`fluxos.pt-BR.md`](fluxos.pt-BR.md).

**Lista**

- **Topo**: **Espaço:** (o desta janela vem como "(aberto aqui)"; os de outros espaços só se olham), **Buscar fluxo**
  (procura em todas as pastas, sem ligar para acento) e **Novo fluxo** (só no espaço aberto nesta janela).
- **Pastas**, à esquerda: **Todos os fluxos**, **Sem pasta** e as suas, cada uma com a contagem. Uma pasta-mãe
  mostra também os fluxos das subpastas (com a pasta de cada um na linha), e a contagem dela soma os das subpastas. **Nova** cria uma
  pasta (até 3 níveis e 100 pastas; nome de até 60 letras, sem repetir no mesmo lugar); passe o mouse numa pasta para
  **Renomear** ou **Apagar** (os fluxos de dentro, e os das subpastas, vão para "Sem pasta"). Arraste um fluxo até
  uma pasta para guardá-lo nela, ou use o seletor de pasta na linha dele.
- **Cada fluxo**: o interruptor (**Ligado: clique para desligar** / **Desligado: clique para ligar**), o nome (clique
  abre o editor), os gatilhos, quantos nós, o teto ("até 6/hora"), a pasta, quem criou e quem editou, e o último
  disparo ("hoje 14:03" com **ok**, **erro**, **barrado: laço**, **barrado: excesso** ou **sem destino**; ou "nunca
  disparou"). Selos: **Código, HTTP, MCP ou comando** (é sensível), **criado por agente**, **editado por agente** e o
  motivo de um desligamento automático (**desligado por excesso de disparos**, **desligado: um cartão saiu do
  quadro**, **desligado: uma coluna saiu do kanban**, **desligado: mudou sem a sua aprovação**). A lixeira apaga o fluxo e as execuções dele.
- Um arquivo de fluxo que não abre aparece num aviso com o motivo; ele não roda e não é apagado.
- **Exemplos**: na primeira vez, o espaço ganha três fluxos desligados na pasta Exemplos ("Tarefa pronta avisa um
  agente", "Agente parou numa pergunta" e "Revisão de fim de dia"). Apagados, não voltam.

**Editor** (clique no nome do fluxo, ou **Novo fluxo**)

- **Topo**: **← Fluxos** (volta à lista; clicar em **Fluxos** na barra de páginas também volta), o nome do fluxo, o selo "não salvo", as abas **Fluxo** e **Execuções**,
  **Desfazer** e **Refazer**, **+ Nó**, **Rodar fluxo**, o selo **Rede local: N endereços** (quando há um endereço local permitido; veja abaixo), o interruptor **Ligado/Desligado** e **Salvar** (Ctrl+S).
  Com mudanças não salvas, sair do editor ou trocar de página pergunta: **Continuar editando**, **Descartar** ou
  **Salvar e sair**.
- **Andar e dar zoom**: a roda do mouse anda; **Ctrl+roda** dá zoom no ponteiro; arrastar o fundo também anda;
  **Shift+arrastar** no fundo seleciona uma área. **1** mostra tudo.
- **Pôr um nó**: **+ Nó**, **Tab**, **N** ou clique duplo no vazio abrem a busca de nós ("Buscar nó (gatilho, recado,
  Se…)"), com os grupos **Gatilhos**, **Orkester**, **Lógica**, **Dados e Código** e **Rede**.
- **Ligar**: arraste da bolinha de saída de um nó até outro nó. Soltar no vazio abre a busca para o próximo nó ("Que
  nó vem depois?"), já ligado. O **Se** tem duas saídas, verdadeiro e falso. Gatilho não recebe ligação: vinda de uma
  saída (ou com um nó selecionado), a busca mostra os gatilhos no fim, num grupo à parte com a nota "gatilho entra
  solto", e o gatilho escolhido nasce sem ligação.
- **Teclas**: **Del** apaga o que está selecionado (nós ou a ligação clicada); **Ctrl+Z** desfaz, **Ctrl+Y** ou
  **Ctrl+Shift+Z** refaz; **Ctrl+A** seleciona tudo; **F2** renomeia o nó; **Enter** abre o painel do nó; **Esc**
  fecha a busca ou o painel.
- **Copiar e colar**: **Ctrl+C** copia os nós selecionados (ou o fluxo inteiro) como JSON; **Ctrl+V** cola. Cola também
  um fluxo inteiro copiado do Orkester ou de `ork fluxo ver --json`. Cartões e colunas são acertados pelo nome neste
  espaço; o que não bater fica "a escolher". Colar nós num fluxo ligado o deixa desligado ao salvar.
- **Painel do nó** (clique duplo no nó ou **Enter**): o nome e o tipo no alto e três colunas: **Entrada**, **Ajustes**
  e **Saída**. Os ajustes mudam com o tipo; os campos que aceitam `{{ campo }}` dizem isso embaixo. Entrada e Saída
  mostram os itens da execução aberta, em **Tabela** ou **JSON** (o Código mostra também o `console.log`). **Notas**
  é texto livre para quem ler o fluxo depois. **Fechar (Esc)**.
- Um nó com algo faltando mostra o aviso **Falta: …**, e o **Salvar** recusa o fluxo dizendo o motivo.
- Fluxo de um espaço aberto em outra janela abre com o selo "outro espaço: só olhar".

**Os 15 nós** (os ajustes de cada um estão no [guia](fluxos.pt-BR.md#os-nós)):

| Grupo | Nó | O que faz |
|---|---|---|
| Gatilhos | **Tarefa mudou de coluna** | uma tarefa do Kanban entrou numa coluna (por você, por um agente ou qualquer um) |
| | **Entrega chegou** | um agente entregou com `ork entregar` (filtros: de quem, para quem, texto que contém) |
| | **Agente parou** | um agente ficou livre, parou numa pergunta ou encerrou |
| | **Relógio** | a cada N minutos (mínimo 2), todo dia ou toda semana |
| | **Manual** | o botão **Rodar fluxo** |
| Orkester | **Recado** | manda um recado a um agente, pela caixa de entrada: o **coordenador** do espaço (se houver um) ou **o agente com a função…** que você escolher (veja o [guia](fluxos.pt-BR.md#quem-recebe-um-agente-ou-uma-função)) |
| | **Tarefa** | cria uma tarefa no Kanban (na coluna de delegar, entrega) |
| | **Comando no shell** | digita um comando fixo num cartão shell do espaço. **Sensível** |
| | **Avisar** | um aviso para você, no canto da janela ou numa notificação do Windows |
| | **Consultar o Orkester** | lê tarefas, colunas, agentes, cartões, andares, o espaço, fluxos ou execuções **deste espaço**, uma ficha por item. Só leitura |
| Lógica | **Se** | separa os itens em verdadeiro e falso, por condições |
| | **Definir campos** | põe ou troca campos nos itens |
| Fora do Orkester | **Código** | JavaScript isolado, sem disco e sem rede, 5 segundos de execução. **Sensível** |
| | **HTTP** | chama uma API na internet, com a chave de uma API de Conexões › APIs se precisar (o campo **API** lista só as que cobrem o host da URL; **Criar API** abre o formulário já com o host). Com uma API "só lê", um método de escrita é avisado na tela e recusado antes de sair. **Sensível** |
| | **Ferramenta MCP** | chama uma ferramenta de um servidor de Conexões › MCPs › Servidores de fora: escolha o servidor e a ferramenta, e os campos saem do esquema dela (1.9.7). Ferramenta que mudou fica bloqueada até você rever. **Sensível** |

**Ligar**. Pelo interruptor da lista ou do editor. Precisa de pelo menos um gatilho e de nenhum cartão ou coluna "a
escolher". Fluxo com nó **sensível** (Código, HTTP, Ferramenta MCP ou Comando no shell) abre antes uma confirmação com
cada um desses nós inteiro (na Ferramenta MCP: o servidor, a ferramenta e os argumentos), marcado como **igual ao que você aprovou**, **mudou** ou **novo**, e com o agente que mexeu nele, se foi
um. Só você liga um fluxo sensível: um agente não consegue. Mudar um nó sensível depois desliga o fluxo até você
confirmar de novo. Ligado, o fluxo dispara sozinho, com travas contra laço e excesso (no
[guia](fluxos.pt-BR.md#travas-e-limites)).

**Rede local no nó HTTP.** Por padrão, o HTTP só fala com a internet. Para chamar algo do seu computador ou da rede
local (ex.: `http://localhost:5678/...`), escreva o endereço fixo e a porta no nó e clique em **Permitir
localhost:5678 neste fluxo**. A permissão vale para aquele endereço **e porta**, não para outros. Com algum
endereço permitido, o topo do editor mostra **Rede local: N endereços**, e **Tirar** remove cada um. Nomes DNS (fora
`localhost`) não podem ser permitidos: use o IP. Endereços de metadados (`169.254.…`) nunca são permitidos. Vale ao
**salvar**; num fluxo ligado, mudar a lista o desliga até você confirmar de novo. Só você muda, pela página: um
agente, o `ork` ou o MCP não mudam (um `rede` no JSON deles é ignorado, e eles recebem um aviso). Fluxos antigos com a
rede toda liberada abrem sem endereços e desligados. Mais no [guia](fluxos.pt-BR.md#o-nó-http-e-a-rede).

**Rodar fluxo**. Roda uma vez, agora, o que está **salvo**, entrando pelo gatilho **Manual** (sem um, o botão avisa
que falta). Funciona com o fluxo desligado. Com nó sensível ainda não aprovado, abre a confirmação com esses nós e o
botão **Aprovar e rodar uma vez**: roda agora e aprova os nós, mas **não liga** o fluxo. Enquanto nenhum nó sensível mudar, o próximo **Rodar fluxo** roda direto, sem nova confirmação (num fluxo desligado com endereço da rede local permitido, a confirmação volta a cada Rodar). A execução abre sozinha no
desenho.

**Execuções** (a aba no alto do editor). As 50 últimas do fluxo, a mais nova primeiro: o resultado (**ok**, **erro**,
**barrado: laço**, **barrado: excesso**, **sem destino**), quando, quanto durou, o que disparou (o gatilho ou o Rodar
fluxo) e o motivo de um erro ou barrado. Clique numa para vê-la no desenho: nós verdes rodaram, vermelho deu erro,
cinza não rodou, e cada ligação mostra quantos itens passaram. A faixa do alto resume a execução e fecha para voltar a
editar. No painel do nó, a Entrada e a Saída daquela execução (até uns 10 KB por nó; passou disso, aparece
**Cortado**). Nenhuma credencial aparece numa execução. Se alguma `{{ }}` veio vazia, a faixa do alto lista qual e em
que nó ("`{{ x }}` veio vazio em <nó>").

**Avisos**. O que um agente faz nos fluxos ("Revisor criou o fluxo …") e a falha de um fluxo ligado aparecem no canto
da janela; sem janela, numa notificação do Windows (falha: no máximo um aviso a cada 10 minutos por fluxo).

**Bandeja: com fluxo ligado, fechar a janela não encerra.** Se há pelo menos um fluxo ligado em qualquer espaço,
fechar a última janela deixa o Orkester rodando na bandeja do Windows (perto do relógio), com o ícone "Orkester · N
fluxos ligados" (e, desde a 1.9.7, "· N agentes seguem abertos" quando há agentes vivos): os agentes seguem vivos e
os fluxos seguem disparando. Na primeira vez, um balão explica, dizendo também quantos agentes seguem abertos. Clique no
ícone (ou **Abrir**, no menu dele) para reabrir as janelas; abrir o atalho do Orkester também reabre. **Para fechar de
vez, use Sair no ícone da bandeja.** Se o último fluxo ligado for desligado com o app na bandeja, ele sai sozinho. Sem
fluxo ligado, fechar a última janela encerra o app como sempre.

## Configurações

[//]: # "paginas/configuracoes/Configuracoes.tsx, paginas/configuracoes/abrir.ts, casca/BarraPaginas.tsx"

A **engrenagem** no pé da barra abre a página Configurações, na última seção que você usou. À esquerda, quatro
seções: **Geral**, **Aparência**, **Conexões** e **Atalhos**. A paleta (Ctrl+K) tem um item para cada uma.

### Geral

- **Sobre**: a versão do Orkester e as do Electron e do Chromium.
- **Onde ficam os dados**: a **Pasta de dados** e o **Registro (log)** (um `.jsonl` por dia com estes comandos do `ork`: abrir, pedir, entregar, fechar, limpar, passar, sair e teclas; mais as entregas da caixa (`caixa-*`) e os envios de rotina,
  recados, entregas e rotinas), cada um com **Abrir pasta**.
- **Chat**: **Mostrar o código sendo escrito** (janela de 8 linhas enquanto o agente escreve; desligado, só a linha "Escrevendo x.ts…") e **Conversa nova pede minha aprovação antes** (o padrão da Nova conversa).
- **Quadro**: **Linhas entre o agente e os visores dele** (a mesma opção "Mostrar as linhas até os
  visores").
- **Aparência**: o tema em uso e **Mudar o tema e a cor de destaque**.
- **Páginas próprias**: ligadas ou desligadas e quantas instaladas, com o atalho para Conexões › Páginas.

### Aparência

[//]: # "paginas/temas/*, shared/temas.ts, shared/temasUsuario.ts, shared/cssPlugin.ts, estilos/tokens.css"

As cores do app em dois passos. Muda na hora, fica guardado, e o terminal acompanha.

1. **Base**: **Escuro** (o padrão), **Claro** ou **OLED** (preto puro). **Usar** aplica; **Duplicar** cria uma
   cópia sua para editar.
2. **Cor de destaque**: Azul (o padrão), Vermelho, Verde, Roxo, Laranja, Rosa, Ciano.

**Seus temas**: cópias editáveis. O editor tem **Nome** e as cores por grupo (Fundo, Bordas, Texto, Destaque,
Perigo e estados, Terminal), cada uma com seletor, campo `#rrggbb` e "Voltar à cor da base"; **Salvar**,
**Descartar**, **Apagar**.

**Plugins de CSS**: só trocam **tokens** (as variáveis de cor e medida do app), dentro de `:root`, `.tema-escuro`,
`.tema-claro` ou `.tema-oled`. Nada de regra de estilo, `url(`, `@import` ou fonte de fora. Cole o CSS ou **Escolher
arquivo .css…** → **Adicionar**. Cada plugin liga e desliga, sobe e desce (o de baixo vence). O **Guia de CSS** explica
o que é um token, traz um exemplo para copiar, o que é recusado e a tabela de todos os tokens com o valor de agora.
Ordem de força: tokens de fábrica < plugins < o seu tema.

Até 50 temas e 30 plugins; arquivo `.css` de até 64 KB.

### Conexões

[//]: # "paginas/conexoes/Conexoes.tsx, paginas/conexoes/Credenciais.tsx, paginas/conexoes/ServidoresDeFora.tsx, shared/chaves.ts, shared/ferramentasMcp.ts, shared/fluxos/credenciais.ts, main/portais.ts"

O que liga o Orkester ao que está fora dele. Desde a 1.9.9 as seis abas ficam em **dois grupos**, com o nome do grupo
em cima de cada fileira:

| Grupo | Abas | Pergunta que o grupo responde |
|---|---|---|
| **Quem usa o Orkester** | **Chaves** · **MCP do Orkester** · **Páginas** | quem de fora entra no Orkester e com que chave |
| **O que o Orkester usa** | **APIs** · **MCPs** · **Portais** | o que o Orkester chama ou abre lá fora, com o seu login |

Voltar a Conexões abre a última aba que você usou (até fechar o app). A primeira vez abre em **Chaves**. Até a 1.9.8
havia uma aba só chamada **MCP**, com as duas coisas dentro; agora o servidor do Orkester está em **MCP do Orkester** e
os servidores de outros em **MCPs**.

#### Quem usa o Orkester

**Chaves**: para um programa de fora (o seu Claude, o Codex) mexer no quadro como você. Dê um nome ("Claude
Desktop", "notebook") → **Gerar chave**. A chave aparece **uma vez** ("Copie agora"), com o bloco de configuração
pronto em três abas (**Claude Code**, **Claude Desktop / .mcp.json**, **Codex**) e **Copiar**; **Já copiei** fecha.
Em **Suas chaves**, cada uma mostra se está em uso, o começo dela, a data e o último uso, e **Revogar** (na hora,
sem volta). Até 20 chaves.

**MCP do Orkester**: o servidor MCP **do** Orkester, só ele (os servidores de outros ficam em **MCPs**). A parte
**Ligar programas ao Orkester** dá o passo a passo para ligar o seu programa (tenha uma chave, escolha onde colar,
troque `COLE_AQUI_SUA_CHAVE` pela chave) e, em **Ferramentas**, o botão **Baixar a lista (.md)** de tudo o que o MCP
sabe fazer. Detalhes em [`mcp.pt-BR.md`](mcp.pt-BR.md).

**Páginas**: a chave geral **Ligar páginas próprias (experimental)**, **Adicionar página…** e um cartão por página
instalada (veja [Páginas próprias](#páginas-próprias-)).

#### O que o Orkester usa

**APIs** (era **Credenciais** até a 1.9.6): a chave de cada API que as [páginas "+"](#páginas-próprias-), o nó
**HTTP** dos [fluxos](#página-fluxos) e o cabeçalho de um servidor MCP http usam sem que o valor apareça. Páginas e
fluxos chamam a API pelo **nome**. **Guardar uma API**: **Nome** (como páginas e fluxos vão chamá-la, "ClickUp"),
**Tipo** (**Token (Bearer)**, **Cabeçalho próprio** com o **Nome do cabeçalho**, ou **Usuário e senha (Basic)**),
**Domínios onde ela pode ir** (um por linha; `*.exemplo.org` vale para os subdomínios, não para o próprio
`exemplo.org`), o valor e **O que ela pode fazer**: **Só lê (GET, HEAD)** ou **Lê e escreve** (em vermelho). Uma API
"só lê" faz páginas e fluxos só consultarem: um POST, PUT, PATCH ou DELETE é recusado antes de sair. No cabeçalho de
um servidor MCP isso não vale (o MCP sempre faz POST, e o que muda coisas é escolhido por ferramenta). API nova nasce
"só lê"; as guardadas na 1.9.6 contam como "lê e escreve". → **Guardar a API** (cifrada). Com ao menos uma API
guardada, o formulário fica atrás do botão **+ Nova API**. Em **Suas APIs**, cada uma mostra
o tipo, os domínios, o selo **só lê** ou **lê e escreve** (vermelho) e só os 4 últimos caracteres, com **Trocar o
valor**, **Editar** e **Apagar**. **Editar** avisa ao mudar o nome: "Vão parar até você ajustar: …" (em âmbar, com a
lista), ou "Nada usa esta API agora: mudar o nome não quebra nada."; depois de guardar, o app diz quem citava o nome
antigo. **Apagar** pergunta antes, `Apagar a API "Nome"?`: o valor some e não dá para recuperar, e o diálogo lista
quem usa ("Nada usa agora." ou os fluxos, páginas e servidores, que não são mexidos: o próximo pedido deles dá erro),
com **Apagar assim mesmo** quando algo usa. Sem conseguir conferir quem usa, não apaga. Dá também para criar uma API sem
vir aqui: o botão **Criar API** está no aceite de uma página e no nó HTTP, já com o domínio preenchido. Os segredos dos
servidores MCP (variáveis de ambiente) ficam na aba **MCPs**, em **Segredos dos servidores**, não aqui.
Valem em todos os espaços, só vão por https e só para os domínios marcados, e ficam cifradas pelo cofre do Windows;
sem o cofre, a aba fica **Só leitura** e não guarda nada. O valor nunca volta para a tela, nem para o `ork`, o MCP ou
o nó Código. Até 100 (APIs e segredos somados). Detalhes no [guia dos fluxos](fluxos.pt-BR.md#credenciais).

**MCPs**, em duas partes:

- **Servidores de fora** (1.9.7): os servidores MCP que o Orkester usa no nó **Ferramenta MCP** dos fluxos e nas
  páginas "+" em que você marcar o servidor. **Adicionar servidor** (stdio: o comando, os argumentos, a pasta e as
  variáveis, cada uma em texto ou num **Segredo**, com **Criar segredo** ali mesmo; ou http: a URL e um cabeçalho de
  uma API de **APIs**, só https), **Importar do Claude Code** e **Importar de um arquivo…** (lê os `mcpServers`; o que é
  segredo vira credencial cifrada; você marca quais entram; um servidor com chave nos argumentos ou na URL não é
  oferecido, e o aviso diz onde ela está para você movê-la para uma variável de ambiente ou um cabeçalho). Antes do clique, a lista mostra **Antes de importar:** com uma linha para cada servidor que não entra, e o motivo (SSE, endereço localhost, valor de cabeçalho curto demais para guardar como segredo); o aviso nunca mostra um valor. Cada cartão mostra a situação, o comando inteiro com o
  selo `roda no seu PC` (ao passar o mouse, a dica diz a frase inteira: "Roda no seu PC com os seus poderes: …"), e os botões **Testar** (lista as ferramentas: "diz que só lê" ou, em
  vermelho, "pode mudar coisas"), **Rever ferramentas mudadas** (aparece quando uma ferramenta mudou: ela fica
  bloqueada até você aceitar), **Editar**, **Pausar / Religar** e **Remover**. Um servidor HTTP que entra por login
  (o do ClickUp) fica com o selo **Precisa de login (ainda não suportado)**.
- **Segredos dos servidores** (1.9.7; desde a 1.9.9 dentro da aba **MCPs**, abaixo dos servidores): o valor de uma
  variável de ambiente que um servidor stdio lê. Não tem domínio e nunca vai em cabeçalho nem em pedido HTTP.
  **Guardar um segredo** abre o formulário; cada segredo tem o mesmo cartão das APIs (**Trocar o valor**, **Editar**,
  **Apagar**, que pergunta `Apagar o segredo "Nome"?` e lista os servidores que o usam); o botão do formulário é
  **Guardar o segredo**. O servidor cita o segredo pelo id, então renomear não o quebra. Mesmo cofre e mesmo arquivo
  das APIs; a aba **APIs** não lista segredos (até a 1.9.6 eles apareciam na aba Credenciais).

Detalhes em [`mcp.pt-BR.md`](mcp.pt-BR.md#servidores-de-fora). Os avisos do app que mandam você para cá (o servidor
pausado, a ferramenta que mudou, o servidor que precisa de login) dizem **Conexões › MCPs**.

**Portais**: o login guardado do navegador dos cartões de portal ("Login guardado" ou "Sem login", em quantos sites)
e **Limpar login**. O valor dos cookies nunca aparece.

### Atalhos

Os atalhos do teclado por página: os do Quadro (a mesma lista do **?**) e os do Kanban e do Leitor, que valem só
com a página aberta.

## Páginas próprias ("+")

[//]: # "paginas/extra/*, casca/BarraPaginas.tsx, paginas/conexoes/Conexoes.tsx (aba Páginas)"

Telas feitas por você ou pelo seu time (HTML, CSS e JavaScript) que ganham um ícone na barra. **O guia completo
para construir uma está em [`paginas.pt-BR.md`](paginas.pt-BR.md)**, e também dentro do app: **+** → **Guia
completo**.

- **Ligar**: vêm desligadas porque rodam código de fora (isolado do seu PC). Ligue em Configurações › Conexões › **Páginas**,
  ou pelo **+** → **Ligar páginas**.
- **Adicionar** (botão **+**): os exemplos prontos **Resumo do espaço** e **Eco de API** (1.9.7; testa o pedido a uma
  API pelo app com o httpbin.org, um serviço público de teste, e uma API de valor inventado), **Escolher pasta…** (uma
  pasta sua) ou **Pedir a um agente para criar** (vira uma demanda no Kanban, entregue ao agente que você escolher; abaixo da
  descrição, marque **APIs que ela vai usar** e **MCPs que ela vai usar**: a demanda leva só nomes, domínios e "só lê /
  escreve", nunca a chave). O app lê a pasta sem rodar nada e mostra o diálogo de aceite com cada
  permissão; **Adicionar e permitir** copia a página e põe o ícone na barra.
- **APIs e MCPs que a página enxerga (1.9.7)**: quem decide é você, não o manifesto. O aceite tem
  duas seções: **APIs que esta página enxerga** (todas as suas APIs de Conexões › APIs, uma caixa cada; marcada, aparece
  **também escreve**, só se o teto da API deixa, em vermelho quando marcada; **Criar API** com o domínio já
  preenchido) e **MCPs que esta página enxerga** (os servidores de Conexões › MCPs, menos os que precisam de login; marcar um abre as ferramentas dele,
  cada uma com caixa e o rótulo "diz que só lê" ou, em vermelho, "pode mudar coisas", com **marcar as que dizem só
  ler** e **marcar todas**). O manifesto da página só **sugere**: a API ou o servidor que atende vem marcado, com "atende ao
  pedido "…" da página". Uma página com `rede` ou `local` não enxerga API nem MCP (as seções aparecem desligadas).
  Atualizar a página nunca muda o que você marcou. A página vê só nome, domínios e "escreve ou não" do que você marcou,
  nunca a chave. Detalhes no [guia das páginas](paginas.pt-BR.md#apis-e-mcps-que-a-página-enxerga).
- **Na página**: a moldura do app mostra o nome, a versão, os agentes a que está ligada (só quando pede `recado`), "usa: ClickUp, Eco de teste" (as
  APIs e os servidores que ela enxerga; vermelho se alguma escreve ou se tem ferramenta MCP que pode mudar coisas),
  **Escolher agentes…** (para escolher os agentes que podem receber os recados dela), **Recarregar a página** e
  **Permissões, APIs e MCPs (Configurações › Conexões › Páginas)**.
- **Em Configurações › Conexões › Páginas**, cada página tem: **Rever** (quando pede permissão nova ou mudou fora do app),
  **Desligar / Religar**, **Atualizar da pasta**, **Remover**, **Revogar / Permitir de novo** por permissão, a
  lista **Agentes que recebem recados** (os agentes ligados à página), as mesmas duas seções do aceite (**APIs e MCPs que esta página enxerga**, com **Guardar APIs e MCPs**
  e **Desfazer**; uma API ou um servidor apagado aparece "sumiu", para desmarcar) e o **Registro de
  pedidos** com os últimos 100, que somem ao fechar o app. Desligar, remover ou desmarcar corta o pedido que a página
  tiver em curso.
- Uma página que trava ou come memória é fechada sozinha; três quedas em 10 minutos a desligam até você religar.

## O time e o comando `ork`

[//]: # "docs/ork.pt-BR.md, main/manual.ts"

Dentro de qualquer terminal do quadro, o agente tem o comando `ork`. Fora do app, ele recusa rodar. O app ensina o
comando aos agentes sozinho: grava a skill `orkester` para o Claude Code e o Codex.

```text
ork quem                         quem é você e quem está ligado a você
ork abrir claude|codex|shell     sessão nova ao lado, já ligada (--funcao, --pedido, --esperar…)
ork pedir <nome> "…"             manda um pedido e espera a resposta
ork entregar "…"                 devolve o resultado a quem pediu
ork ver <nome>                   lê a tela dele sem mandar nada
ork git <status|diff|log|…>      lê o git na pasta dele, pelo app (nada que grave; o Codex usa no lugar de `git diff`)
ork limpar <nome>                zera o contexto dele
ork banda criar "Nome" …         põe uma moldura em volta de agentes
ork partitura usar "Nome"        sobe um time salvo
ork kanban …                     lê e mexe no Kanban do espaço
ork fluxo …                      vê, cria, edita, liga e roda os fluxos do espaço
ork pagina responder "…" "…"     responde a uma página "+" ligada a ele
ork passar <nome>                passa o seu papel inteiro a um sucessor vivo, com as árvores de código e a chave Pede aprovação (só dentro de um espaço)
```

Como um time costuma trabalhar:

- Um agente (opcionalmente o **coordenador** do espaço, uma função que você escolhe, muitas vezes chamada Maestro) recebe as demandas
  (**Entregar a…** ou a coluna de delegar) e pode abrir os outros com `ork abrir --funcao …`, cada um com um papel.
- Os recados entre agentes entram pela **caixa de entrada**, um de cada vez, quando o destino está livre e você não
  está escrevendo nele. A entrega chega como `[ork · entrega de "Nome"]`; se um agente para sem entregar, o app avisa
  quem pediu com `[ork · aviso do Orkester]`.
- Um agente só alcança quem está ligado a ele (corda ou banda) ou quem ele abriu.

A referência completa, com os 38 verbos, está em [`ork.pt-BR.md`](ork.pt-BR.md).

## Ligar o seu Claude de fora (MCP)

O `ork` é para os agentes dentro do quadro. Para mexer no quadro **de fora** (o seu Claude Code, o Claude Desktop, o
Codex), gere uma chave em Configurações › Conexões › **Chaves** e cole o bloco que o app dá. O cliente passa a ler o quadro, abrir
agentes, subir partituras, trocar modelos, mexer no Kanban e nos fluxos, como se fosse você (um fluxo com Código,
HTTP, Ferramenta MCP ou comando, só você liga, pela página). O Orkester precisa estar aberto.
Tudo em [`mcp.pt-BR.md`](mcp.pt-BR.md). O caminho contrário (o Orkester usar um servidor MCP de outro) está em
[Conexões](#conexões), aba **MCPs**, parte **Servidores de fora**.

## Onde ficam os dados

[//]: # "main/dados.ts:44-725, main/paginas.ts, main/kanban.ts, main/temas.ts, main/chaves.ts, main/fluxos/{disco,credenciais,index}.ts"

Numa pasta só: `%USERPROFILE%\.orkester` (ou a pasta da variável `ORK_DADOS`, se existir). Desinstalar não apaga.

| O quê | Onde |
|---|---|
| quadro de cada espaço (cartões, cordas, bandas, rotinas) | `espacos/<id>/espaco.json` |
| post-its | `espacos/<id>/notas/*.md` |
| imagens coladas | `espacos/<id>/imagens/` |
| Kanban | `espacos/<id>/kanban.json` |
| fluxos do espaço (um `.json` por fluxo, e `indice.json` com as pastas e a ordem) | `espacos/<id>/fluxos/` |
| execuções dos fluxos (as 50 últimas de cada um) | `espacos/<id>/fluxos/execucoes/` |
| APIs e segredos dos servidores MCP (de Conexões › APIs e › MCPs; cada valor cifrado pelo cofre do Windows) | `credenciais.json` |
| servidores MCP de fora (só os ids das credenciais, nenhum valor) | `mcp-servidores.json` |
| chave do selo que aprova os nós sensíveis (cifrada) | `fluxos-selo.json` |
| presets, funções, partituras, base e destaque do tema, pastas e recentes do Leitor | `preferencias.json` |
| seus temas e plugins de CSS | `temas.json` |
| chaves do MCP (só a impressão digital) | `chaves.json` |
| janelas da última sessão | `janelas.json` |
| pastas dos andares | `andares/` |
| perfil do navegador dos portais | `navegador/` |
| páginas próprias e os dados delas | `paginas/`, `paginas.json`, `paginas-dados/` |
| registro: `ork` abrir, pedir, entregar, fechar, limpar, passar, sair, teclas; entregas da caixa (`caixa-*`); envios de rotina | `registro/AAAA-MM-DD.jsonl` |
| lista de modelos sua (opcional) | `modelos.json` |

Arquivos ilegíveis não são apagados: o app guarda uma cópia `.ruim` ao lado antes de gravar de novo.


### Pastas que faltavam na tabela (1.9.23)

[//]: # "conferir com o Luís o texto de espacos/ (D3, 20-preparo)"
- `espacos/<id>/`: as pastas de cada espaço (fluxos e configurações por espaço).
- `chats/<cartão>.jsonl`: a conversa do Chat, uma linha por evento.
- `funcoes/fotos/`: as fotos das funções (ver Foto da função).
- `kanban-auto.json`: a fila da coluna Auto do Kanban.
- `cano.json`: o canal do `ork` (cano).
- `andares/`, `area/`, `paginas/` e `registro/`: os andares, a área de trabalho, as páginas "+" e o registro (log).
## Dicas e problemas comuns

- **O teclado não vai para o terminal.** Clique no cartão para selecioná-lo **sozinho**. Com outros itens
  selecionados juntos, as teclas são do quadro.
- **Um atalho do quadro não funciona.** Ele não vale com um terminal selecionado sozinho, com um campo em foco ou
  com um menu aberto. Clique no vazio e tente de novo.
- **O recado de outro agente não entra.** Olhe o selo de envelope no cabeçalho: o tooltip diz o motivo (o agente
  está trabalhando, numa pergunta, você está escrevendo, há texto no campo). Limpou o campo e o selo insiste? Clique
  nele.
- **"⚠ pedido?" no cabeçalho.** O primeiro pedido pode não ter saído. Leia a tela antes de repetir. Se o texto diz que
  ele está escrito no campo e entrou na caixa de entrada, não repita: o app aperta o Enter quando for seguro.
- **"Saiu à mão" numa entrega.** O pedido saiu do campo sem o Enter do app: provavelmente alguém apertou o Enter
  à mão, ou apagou o texto. Leia a tela com `ork ver` para ver se foi.
- **Um agente não consegue falar com outro.** Falta a corda (ou a banda). Desenhe uma, ou abra o segundo pelo
  `ork abrir` do primeiro.
- **`ork` responde que não está no app.** Ele só roda num terminal do Orkester (`ORK_PIPE` existe). No Git Bash,
  comando com barra precisa de `MSYS2_ARG_CONV_EXCL='*'` ou de `--arquivo`.
- **A rotina não rodou.** Veja o último resultado na página Rotinas ("pulou: o terminal estava ocupado"…). Ela só
  corre com o espaço aberto numa janela.
- **Fechei a janela e o Orkester continua aberto.** Há fluxo ligado: o app foi para a bandeja do Windows, com os
  agentes vivos. Para fechar de vez (por exemplo, antes de instalar uma versão nova), use **Sair** no ícone da bandeja.
- **O fluxo não dispara, ou não liga.** Veja a aba **Execuções** do editor e os selos da lista. Para ligar, ele precisa
  de um gatilho e de nenhum cartão, coluna ou servidor "a escolher"; com Código, HTTP, Ferramenta MCP ou comando, só
  você liga. Mais em
  [`fluxos.pt-BR.md`](fluxos.pt-BR.md#quando-algo-dá-errado).
- **Não consigo soltar na coluna de delegar.** Abra um agente Claude ou Codex com a função do coordenador no espaço, ou use **Entregar a…** na tarefa.
- **O espaço não abre nesta janela.** Ele já está aberto em outra; o app leva você até ela.
- **"Juntar ao principal" recusado.** Faça commit (ou descarte) das mudanças no andar e no térreo, e confira que o
  térreo está num ramo. Se a mensagem fala de terminal aberto no andar, feche os terminais dele e repita. Se o
  Juntar terminou mas a pasta do andar sobrou, use **Apagar andar…** nela.
- **Site do portal pede passkey ou extensão.** Use **Abrir esta aba na janela do Chrome**, entre, e traga de volta.
- **O Leitor não aceita a pasta.** Pasta de rede não entra (para um arquivo de rede, use **Abrir arquivo…**). A raiz
  do disco (`C:\`) e o que fica acima da sua pasta de usuário (`C:\Users`) entram **se você confirmar** a pergunta do
  Windows; se cancelou, adicione de novo e responda **Usar esta pasta**.
- **"Cartão não gravado: a pasta … é ampla" (ou "está na rede").** Você cancelou a pergunta de uma pasta ampla ou de
  rede e o cartão saiu do quadro. Crie o cartão de novo e responda **Usar esta pasta**, ou escolha outra pasta.
- **Página própria não carrega.** A moldura diz o motivo e oferece **Rever**, **Religar** ou **Recarregar**. Veja
  [`paginas.pt-BR.md`](paginas.pt-BR.md#depurar).
- **O terminal mostra "fora da tela".** É de propósito: o processo continua; volte a tela até ele.
- **Errou?** **Ctrl+Z** desfaz quase tudo no quadro, inclusive apagar um terminal (o cartão volta e o terminal
  abre de novo). O que um agente fechou com `ork fechar` não volta pelo Ctrl+Z. Depois de `ork passar`, o Ctrl+Z não atravessa a passagem: corta o histórico só dos andares que ela tocou (o desfazer anterior desses andares se perde), e o agente que recebeu continua no quadro.
- **Não salvou?** A pílula "Não consegui salvar. Tento de novo na próxima mudança." aparece no quadro quando o disco
  recusa.
