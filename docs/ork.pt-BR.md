# O comando `ork`

[English](ork.md) · Português

`ork` é a mão do agente dentro do Orkester. Com ele, um agente abre outros agentes, delega, lê a tela de
quem está ligado a ele, organiza o quadro e monta o próprio time.

Duas regras valem para tudo o que está aqui:

- **Só roda dentro de um terminal do app.** Fora dele o comando recusa — ele conversa com a janela por um
  cano nomeado (ou, num sandbox que proíbe cano, um correio de arquivos) que só existe ali.
- **A corda é a permissão**, e o agente não se dá permissão: ele só liga, desliga, renomeia ou entrega
  cartão de quem **abriu** ou de quem **já está ligado** a ele. Um agente alcança quem está ligado a ele pela corda (ou na mesma banda), e
  mais ninguém. Cartões se chamam pelo nome.

O app grava este manual como skill `orkester` em `~/.claude/skills` e `~/.codex/skills`, então o agente
aprende o comando sozinho na primeira vez que precisa dele.

### Se o agente roda num sandbox

Nada a fazer: o `ork` funciona igual. O Codex é o caso que precisa de ajuda, e o app resolve sozinho: ele
roda todo comando num sandbox e recusa sair dele, então o app grava uma regra de execpolicy em
`~/.codex/rules/orkester.rules` liberando o programa `ork` — o mecanismo documentado do próprio Codex para
isso. Sem ela, um agente Codex lê o quadro e nunca fala nele. A regra alarga o sandbox do Codex para esse
comando; o arquivo diz quem escreveu e por quê, e apagá-lo devolve a pergunta. O detalhe, para quem tiver curiosidade — o comando conversa com o app
por um cano nomeado, e alguns sandboxes recusam abrir um (o Codex no Windows responde `EPERM`). Quando isso
acontece, o `ork` deixa o mesmo pedido como arquivo numa pasta própria que o app vigia, e lê a resposta de
lá. Mesmos verbos, mesmas respostas, mesmos códigos de saída; a diferença são alguns milissegundos. A pasta
fica na temporária do sistema, não guarda nada além dos pedidos em trânsito, e é apagada quando o app fecha.

Não é um jeito de furar o sandbox: o correio leva os mesmos verbos que o cano leva, e a corda continua sendo
a permissão.

Para mexer no quadro **de fora** do app — o seu Claude, o Codex, qualquer cliente MCP — veja
[`mcp.pt-BR.md`](mcp.pt-BR.md).

---

## Onde eu estou

| Comando | O que faz |
|---|---|
| `ork quem` | quem é você, quem está ligado a você e o último contexto conhecido |
| `ork orcamento` | mede quanto de janela o Claude ainda tem; o Codex declara que não expõe |
| `ork espacos` | lista todos os espaços, com janela, terminais, e marca o seu |
| `ork ajuda` | a ajuda completa, direto do app |

**Linha da caixa.** `ork quem` mostra, para cada agente com recados esperando, uma linha como `caixa: 3 recados (o mais antigo é de "Revisor", há 2 min)`; `ork ver "Nome"` mostra a mesma linha no topo. Ela diz quantos são, de quem é o mais antigo e há quanto tempo. Nunca mostra o conteúdo dos recados. Caixa vazia não mostra linha.

## Trabalhar com outros agentes

**Cartão em chat (1.9.13).** Um cartão de Claude em modo chat responde a `ork pedir`, `ork ver`, `ork esperar` e `ork entregar` como o de terminal. `ork quem` e `ork ver` marcam `· chat` na linha dele, e o `ork ver` mostra a conversa em texto. Não há tela para teclas: `ork teclas` só aceita `esc` e `enter` (veja a tabela). Pedido de permissão para editar ou rodar comando é só do usuário, na janela; nenhum `ork` responde. Veja [Chat](manual.pt-BR.md#chat).

| Comando | O que faz |
|---|---|
| `ork abrir [claude\|codex\|shell]` | abre uma sessão nova ao lado, já ligada a você. Com `--funcao`, o agente é opcional |
| `ork pedir <nome> "texto"` | manda um pedido e espera terminar; devolve a tela |
| `ork entregar "texto"` | manda o resultado a quem te deu a tarefa (ou a quem te abriu); sem recibo. Também `responder`, `devolver` |
| `ork pagina responder "<página>" "texto"` | responde a uma página "+" ligada ao seu cartão (aberta: chega na hora; fechada: fica guardada até ela abrir). Também `--arquivo resposta.md`. Veja [`docs/paginas.pt-BR.md`](paginas.pt-BR.md) |
| `ork esperar <nome>` | espera o outro terminar o que está fazendo |
| `ork ver <nome>` | lê a tela dele sem mandar nada |
| `ork teclas <nome> <tecla>…` | responde menus e perguntas: `enter`, `esc`, `tab`, `shift-tab`, setas, `ctrl-c`, `y`, `n`, números. Tecla desconhecida: o ork diz quais valem. **Em cartão de chat não há tela:** só `esc` (interrompe a rodada; recusado com um pedido de permissão aberto, que só o usuário responde) e `enter` (sem efeito) valem; o resto é recusado |
| `ork git <status\|diff\|log\|show\|ls-files\|rev-parse\|blame> …` | lê o git na sua própria pasta, pelo app; nada que grave. Veja [Ler git](#ler-git) |
| `ork limpar <nome>` | limpa contexto da sessão (`/clear` no Claude, `/new` no Codex). **Em cartão de chat é recusado**: troque para terminal com `ork motor`, limpe e volte |
| `ork fechar <nome>` | fecha uma sessão que **você** abriu; o que ela abriu passa para você |
| `ork passar <nome>` | passa o seu papel inteiro a um sucessor vivo: as sessões que você abriu, as árvores de código e a chave Pede aprovação, todas as suas cordas (não só as dos filhos), os recados parados na sua caixa e as entregas que você esperava (um `ork entregar` sem `--para` passa a chegar a ele). Vale mesmo sem filhos. Só dentro de um espaço: é recusado, antes de mudar qualquer coisa, se o sucessor está em outro espaço ou se você tem sessões abertas em outro espaço (feche-as antes com `ork fechar`). Um recado ou uma entrega endereçado a um cartão que não existe mais vai ao coordenador do espaço, com uma linha dizendo isso. É tudo ou nada — se algo falhar, nada muda e você não deve dar `ork sair` |
| `ork sair` | fecha o próprio cartão; com `--com-as-minhas`, leva junto a árvore que você abriu |
| `ork motor <nome> [chat|terminal] [--quando terminar|interromper]` | (1.9.16) troca um cartão de **Claude ou Codex** que **você** abriu (o shell não tem chat); o Codex vai para o chat em qualquer pasta; antes era só o Claude. Troca um cartão do Claude que **você** abriu entre chat (sem tela) e terminal, com a mesma conversa. Livre: troca já. Ocupado: fica armada e troca quando ele terminar; com `--quando interromper`, para a rodada e troca. Sem o motor, diz o atual. Nunca o seu próprio cartão. Quem não abriu o cartão não troca: só o usuário, pela janela ou pelo MCP |

Opções do `ork abrir`:

```text
--espaco "Nome"     abre em outro espaço (você continua sendo o dono)
--nome N            o nome do cartão
--pasta P           a pasta em que o terminal abre
--funcao "Papel"    nasce com o prompt dessa função, na pasta dela, no preset dela (motor + nível)
--preset "Nome"     troca o preset só desta sessão ("Claude forte")
--modelo M          o modelo (veja `ork modelos`); manda sobre a função
--esforco E         o esforço (low … max; ultra só no Codex); manda sobre a função
--tarefa N          põe o agente trabalhando na tarefa #N do kanban (só Claude ou Codex; com `shell` é recusado e nada abre)
--fora              uma conversa fora do quadro (Claude em chat só; veja abaixo)
--pedido "texto"    o primeiro pedido, já digitado
--arquivo p.md      o primeiro pedido, lido de um arquivo
--esperar           só volta quando ele terminar
--tempo S           quantos segundos esperar
```

`ork pedir` aceita `--arquivo`, `--tarefa`, `--sem-esperar` e `--tempo`. `ork entregar` aceita `--arquivo` e `--para "Nome"`. Um agente que roda na coluna Auto (veja a seção do Kanban) também aceita `ork entregar --duvida "pergunta"`, que leva a pergunta a você e deixa a tarefa onde está; fora do Auto é recusado.

**Uma conversa fora do quadro (1.9.14).** `ork abrir --fora` abre uma conversa de Claude sem cartão e sem lugar no quadro: ela vive só na página Chat, e só o Claude tem chat. Quem está numa delas abre os filhos também fora, ligados a ela e em terminal. `ork quem` marca `· fora do quadro`, `ork quadro` lista em **Fora do quadro**, e os verbos de quadro (mover, arrumar, apagar, nome, ligar, anotar, banda, partitura, árvore) recusam e dizem isso. `ork pedir`, `ork entregar`, `ork quem`, `ork fechar` e `ork passar` funcionam como sempre.

**Codex em chat (1.9.16).** `ork motor` aceita o Codex em chat (provado só em teste de unidade; o `ork pedir` chega a um Codex em chat). Um cartão de Codex em chat pede a mesma
aprovação do Claude, com Aceitar e Recusar. Trocar modelo ou esforço (`ork modelo`) de um Codex em chat não reabre o
processo: vale a partir da próxima mensagem. Pasta fora da lista de confiáveis do Codex: não bloqueia; o Codex roda ali e a nota aparece uma vez. Confiar vale só para o Claude.

**Filho na pasta de quem o abriu (1.9.16).** Um agente aberto por outro cartão herda a pasta de quem o abriu. Se você passa
`--pasta`, ou a função tem pasta, essas valem mais. Quem não tem pasta não passa herança.

**Codex no chat, parte 2 (1.9.17).** A chave Pede aprovação vale também para o Codex: `ork abrir` com a chave liga o portão, e o `ork` pode ficar até 100 s esperando você. Conversa do terminal chega ao chat com `carregando…`, sem retomar a conversa. Código ao vivo: ao fim de cada comando que grava arquivo, até 5 arquivos. `ork motor` segue valendo para o Codex em qualquer pasta.

**Pedir aprovação antes (1.9.15).** Se a conversa que aprova (a raiz) tem a chave **Pede aprovação** ligada, estes verbos
esperam a decisão do usuário: `ork abrir` (e `ork trocar`, `ork partitura usar`); `ork fechar` (e `ork sair
--com-as-minhas` com abertos vivos, que vira fechar); `ork kanban criar` e `ork kanban mover`; `ork fluxo ligar` e
`ork fluxo rodar` (uma vez por versão do fluxo de agente). **Não pedem:** `ork pedir`, `ork entregar`, `ork modelo`,
`ork quem`, `ork ver`, `ork kanban comentar`, `ork fluxo ver`. `ork kanban auto rodar` pede só pela chave do usuário no
MCP; o `ork` de um agente recebe a recusa do próprio comando.

- Enquanto o usuário não decide, o comando volta com `O usuário pediu para aprovar isto antes. O pedido está com ele;
  quando decidir, a resposta chega na sua caixa. Não repita o comando.` A ação roda **uma vez** se ele aprovar; se
  recusar, a resposta é `O usuário recusou.` (com a nota, se houver). A espera do `ork` é de 100 s.
- Um pedido preso por conversa: um segundo igual reaproveita o que já existe, e um diferente responde "depois" na hora
  (até 20 presos). Sem decisão em 30 min, expira, e quem pediu recebe o aviso na caixa.
- Quando a conversa que aprova não está em chat (terminal, Codex ou shell), o pedido aparece num aviso da janela, com
  Aprovar e Recusar. Só o usuário decide: um `ork` não aprova.

**Esperas longas no chat.** O comando de uma conversa em chat morre aos 120 s, e um `ork` que ainda espera a resposta morre junto. O agente continua, e a entrega dele ainda chega na sua caixa. No chat, use sempre `--sem-esperar`.

**Dormente e fechada.** Um recado para uma conversa dormente (fora do quadro, sem processo rodando) a acorda. Um recado para uma fechada (veja [Chat](manual.pt-BR.md#chat)) é recusado: "a conversa está fechada; o usuário precisa reabrir".

**O que o `ork abrir` diz quando o pedido fica no campo.** Um `--pedido` longo pode deixar o texto escrito no campo de
entrada sem o Enter (um aviso na tela, por exemplo). Aí o `ork abrir` não cola de novo: responde que o pedido já está
escrito no campo e entrou na caixa de entrada do cartão novo, que o app manda sozinho quando for seguro (aperta só o
Enter, sem colar outra vez) e que você não deve repetir. Use `ork ver "Nome"` se quiser olhar. Um pedido longo que não
cabe no campo (o Claude mostra "↑ N more") é achado e enviado sozinho, sem precisar de `ork teclas "Nome" enter`. O contrário
vale desde a 1.9.9: se o campo está **rolado sem o fim do pedido à vista** (o Claude mostra "↓ N more" na régua de
baixo), o app não sabe o que tem ali: não cola o próximo recado por cima nem aperta Enter a mais, e o recado espera
(passados 3 min com o campo ainda assim, quem mandou recebe o aviso de que o recado NÃO foi enviado). Olhe a tela com `ork ver "Nome"`.

**O tamanho do cartão.** O cartão aberto por `ork abrir` (ou pelo MCP `abrir_cartao`) nasce com 800×500, igual ao do
botão **Terminal**.

**Agente que abre parado numa pergunta** (por exemplo, "confia nesta pasta?"). O `ork abrir` não desiste do
`--pedido`: a resposta diz "O pedido ainda NÃO foi digitado… mas ficou guardado: entra sozinho assim que a pergunta
for respondida" (não repita com `ork pedir`); ele espera a resposta e só então é digitado (até 10 min). Se a pergunta fica 10 min sem
resposta, o cartão é fechado ou o agente dele é trocado antes da resposta, você recebe "…o primeiro pedido NÃO foi
enviado". Se você passou o seu papel adiante com `ork passar` nesse meio tempo, o pedido e o aviso vão para o novo
dono. Fechar o cartão você mesmo com `ork fechar` não gera aviso.

**Pasta ampla ou de rede.** `ork janela --novo "Nome" --pasta P`, com `P` sendo um disco inteiro, `C:\Users` ou uma
pasta de rede, pergunta ao usuário no app (janela do Windows, com o Cancelar como padrão) antes de criar o espaço.
Se ele cancela, o comando falha dizendo que não foi confirmado e nada é criado. Mais no manual, "Espaços e janelas".

**Quando a janela demora.** Se a janela do app não responde no prazo (30 s para abrir, 10 s para o resto), o `ork abrir`
não dá erro: diz que a janela está lenta, que o cartão vai abrir e que o primeiro pedido entra na caixa dele quando
ele ficar pronto (quem abriu espera a entrega), e que você não deve repetir o `ork abrir`. `ork fechar` e `ork sair`
com a janela lenta também não dão erro falso: o cartão fecha quando a resposta chega. Se o cartão não abrir, o app
avisa quem pediu.

### A caixa de entrada

Nada que um agente manda a outro é digitado na hora. `ork pedir` e `ork entregar` põem o recado na **caixa de
entrada** do destino, e o app digita um de cada vez, só quando o destino está livre **e o usuário não está
escrevendo nele** (nenhuma tecla há 5 s e nada no campo de entrada). Assim um agente que termina não cola a
entrega no meio do que você está escrevendo. O cartão mostra um selo com quantos recados esperam e por quê; se
você limpou o campo e o selo insiste, clique nele.

**Digitar no meio de um recado.** Se você digita enquanto o app ia mandar um recado, o app não aperta Enter nem cola por cima do que você escreveu: ele larga o recado. O cartão mostra o selo **⚠ misturou**, e quem mandou recebe `não enviado: o usuário escreveu no campo`; o recado sai da caixa. O selo some quando você limpa o campo ou envia o que está lá, ou quando clica nele (o clique só apaga o selo). A caixa volta a andar quando o campo fica vazio. Esc sozinho não conta como digitar.

**"Saiu à mão".** Se o app viu o pedido escrito no campo e depois o campo o perdeu sem o app ter apertado Enter — você
ou um agente apertou, por exemplo com `ork teclas "Nome" enter` —, o app não dispara o alarme "NÃO foi enviado". Uns
2 s depois ele fecha o recado como *incerto*, com a linha "saiu do campo sem o Enter do app (Enter à mão, ou apagado)" e uma cópia
curta da tela (o campo também pode ter sido apagado por alguém); quem pediu recebe um aviso curto, não uma falha. Se o Enter foi do próprio app e o texto só saiu
depois, a linha é "saiu do campo depois do Enter do app (demorou a sair)". Se o pedido nunca saiu do campo, o alarme
de antes continua valendo.

Quem delega não precisa vigiar. A entrega chega no terminal de quem pediu como `[ork · entrega de "Nome"]`. Se o
agente trabalhar e parar uns 20 s sem entregar, o app avisa quem pediu com `[ork · aviso do Orkester]` e as
últimas linhas da tela dele; numa pergunta, mais cedo. Num shell, entrega e aviso entram como comentário (`# `),
para o PowerShell não executar nada.

### Ler git

`ork git` deixa o agente ler o repositório na **pasta do próprio cartão**, pelo app. Existe sobretudo para o Codex, que
parava para pedir permissão a cada `git diff`; o `ork` já está liberado no sandbox dele. Roda sem hooks, pager, diff
externo, conversão de texto nem os filtros do repositório, e nunca mexe na rede.

```powershell
ork git status --short
ork git diff --stat
ork git diff -- src/api.ts
ork git log --oneline -n 20
ork git show HEAD -- src/api.ts
ork git blame src/api.ts
```

- **Só estes:** `status`, `diff`, `log`, `show`, `ls-files`, `rev-parse` e `blame`, e o subcomando vem primeiro.
  Commit, push, checkout e qualquer escrita são recusados (escrita é com quem tem a função, com o OK do usuário).
- **Também recusados**, antes de o git rodar: `--output`, `--ext-diff`, `--textconv`, `--no-index`, `--contents`, `-c`,
  `-C`, `-O`, `--git-dir`, `--work-tree` e `--exec` (também abreviados, com `=` ou colados), e caminho fora da pasta do
  cartão (`..`, absoluto, `:/`, `:(top)`).
- **Submódulo (1.9.9).** Entrar num submódulo rodaria o git dentro dele, com a configuração dele: por isso
  `--recurse-submodules` é recusado, e `--submodule` só vale como `--submodule=short` (`--submodule`, `=log` e `=diff` são
  recusados). O app já roda o git com `diff.submodule=short` e `status.submoduleSummary=false`: um submódulo aparece só
  pelo hash do commit, e o `status` não resume o que mudou dentro dele. Opções que só começam com o nome de uma recusada
  (`--output-indicator-new=x`, `--ignore-rev abc` no `blame`) passam: a comparação é com o nome inteiro ou com `=`. Pelo mesmo motivo, `--ignore-submodules=none` e `=untracked` (também abreviados, com `=` ou com espaço) são recusados com "use =all ou =dirty"; `=dirty` e `=all` passam. O app já roda `diff` e `status` com `--ignore-submodules=all`.
- **Saída:** até 200 KB; passou disso, corta e avisa quanto ficou de fora. 20 s por chamada.
- É um verbo de agente. O `ork` do usuário (chave ou MCP) não ganha `git`.

## Montar o time

| Comando | O que faz |
|---|---|
| `ork funcoes` | lista os papéis guardados, para usar em `ork abrir --funcao` |
| `ork banda` | lista as bandas do andar e quem está dentro de cada uma |
| `ork banda criar "Nome" <cartão>…` | põe uma moldura em volta desses agentes: todos passam a se falar |
| `ork modelos` | os modelos de Claude e Codex, os esforços que cada um aceita e os padrões |
| `ork modelo <cartão> [<modelo>] [--esforco nível]` | troca o modelo e/ou o esforço de um cartão que você abriu, com ele livre; o cartão reabre e a conversa continua |
| `ork trocar <cartão> <claude\|codex\|shell>` | troca o agente de um cartão que você abriu; lugar, nome e cordas ficam |
| `ork partitura` | lista os times salvos |
| `ork partitura usar "Nome"` | sobe esse time ao seu lado, ligado a você |
| `ork partitura salvar "Nome" [cartão]…` | guarda como partitura esses cartões, ou o andar inteiro |
| `ork catalogo importar <pasta>` | transforma as fichas `.md` de uma pasta em funções (abaixo) |

### Fichas de time

Um time escrito fora do app — à mão, por outro agente, copiado de outro projeto — é uma pasta de arquivos
Markdown, um por papel. Cada um tem um cabeçalho entre linhas `---` e um corpo, que vira o prompt da função:

```markdown
---
nome: Revisor
motor: Codex
nivel: forte
pasta: app
---
Você revisa toda mudança antes do push. …
```

- Só `nome` é obrigatório. `pasta` é relativa à pasta do espaço.
- `motor` diz o motor. **"Codex e Claude"** (ou "Codex, Claude") cria **duas** funções, uma por motor, com o
  motor no nome; **"Shell com Claude"**, sem separador, é um cartão só, descrito em prosa.
- `nivel` casa com um preset daquele motor pelo nome: `forte`, `medio` ou `rapido` no nome do preset. Sem
  preset naquele nível, cai no primeiro do motor, e o relatório avisa.
- Importar de novo **atualiza pelo nome** em vez de duplicar, e **nunca apaga** função: a pasta pode ser
  parte do time, não ele inteiro. Arquivo sem cabeçalho é pulado e aparece no relatório.

## Mexer no quadro

| Comando | O que faz |
|---|---|
| `ork quadro` | lê o quadro: cada cartão com número, nome, lugar e tamanho, e as cordas. O `#n` segue a posição: mover um cartão muda o número; o nome é o que fica |
| `ork mover <cartão>… --x N --y N` | põe cartões num lugar; com `--dx/--dy`, anda com eles de onde estão |
| `ork arrumar [cartão]… --colunas N` | põe os cartões em grade, a partir do canto onde já estavam |
| `ork nome <cartão> "Nome novo"` | renomeia um cartão de agente |
| `ork ligar <cartão> <cartão>` | desenha a corda: os dois passam a poder se falar (só entre cartões ao seu alcance) |
| `ork desligar <cartão> <cartão>` | tira a corda |
| `ork anotar "texto"` | escreve um texto no quadro, abaixo do seu cartão |
| `ork juntar <cartão>… [--soltar]` | agrupa cartões para andarem juntos |
| `ork ler <cartão>` | lê um cartão inteiro (a lista corta o texto em 60 letras) |
| `ork apagar <cartão>…` | tira do quadro o que não tem processo atrás; agente é `ork fechar`. Ctrl+Z desfaz |
| `ork janela "Espaço"` | abre um espaço numa janela; `--novo "Nome"` cria o espaço antes |

Tudo o que o agente faz no quadro:

- **entra no desfazer** do usuário — um Ctrl+Z desfaz;
- **nunca apaga nada**;
- **não toca** em cartão travado nem em cartão de código;
- **só alcança o andar à mostra**.

## Árvores de código

Cada cartão de agente tem árvores de arquivos ao lado — uma por frente de trabalho. Os arquivos que ele
grava nascem sozinhos ali, com o diff do git.

| Comando | O que faz |
|---|---|
| `ork arvore` | lista as árvores do seu cartão e diz qual está em uso |
| `ork arvore nova "Nome"` | cria uma árvore e passa a usá-la para os próximos arquivos |
| `ork arvore usar "Nome"` | passa a usar uma árvore que já existe |
| `ork arvore mostrar <arquivo>…` | abre esses arquivos como cartões; `--arvore "Nome"` escolhe onde |
| `ork arvore dar "Agente" <arquivo>…` | entrega esses cartões de código a outro agente do quadro |
| `ork arvore desfazer "Nome"` | desfaz a árvore; os arquivos dela voltam para a principal |

## Kanban

O kanban do espaço (o mesmo da página Kanban). Um agente só alcança o kanban do próprio espaço, e o nome dele fica
no histórico de cada tarefa.

| Comando | O que faz |
|---|---|
| `ork kanban [ver] [--coluna C] [--para Nome\|eu\|ninguem] [--etiqueta e]` | as tarefas por coluna, com quem trabalha em cada uma; `ork kanban ver 12` mostra a #12 inteira |
| `ork kanban criar "Título" [--descricao T \| --arquivo f.md] [--coluna C] [--para Nome] [--etiqueta a,b] [--pasta P]` | cria uma tarefa; título curto (o que muda) e descrição que começa pelo que é, depois Por quê e Pronto quando, uma linha cada (`--arquivo` só para descrição longa escrita para pessoas); sem `--coluna`, nasce em Fazendo (Demandas é do usuário); com `--pasta`, já nasce numa pasta da coluna |
| `ork kanban pegar <n>` | você entra na lista de quem trabalha nela; de Demandas ou da coluna de delegar ela vai para Fazendo |
| `ork kanban soltar <n> [Nome]` | você sai da lista (tirar outro: só o coordenador e o usuário) |
| `ork kanban mover <n> "Coluna" [--posicao topo\|fim\|N]` | muda de coluna; a coluna de delegar é do usuário, a coluna final do usuário e do coordenador |
| `ork kanban editar <n> [--titulo T] [--descricao T \| --arquivo f.md] [--etiqueta +a,-b] [--pasta P\|-]` | troca título, descrição, etiquetas ou pasta (`--pasta -` tira da pasta) |
| `ork kanban pasta <n> ["nome"]` | põe a tarefa numa pasta da coluna (até 40 letras); sem o nome, tira. Se já existe uma pasta com o mesmo nome sem contar maiúsculas e acentos, vale a grafia dela |
| `ork kanban atribuir <n> Nome\|eu\|ninguem` | põe na lista e avisa o agente na caixa dele (`ninguem` esvazia) |
| `ork kanban entregar <n> Nome\|ninguem` | só o usuário: o agente recebe o pedido completo e entra na lista. `ninguem` (Retirar) volta a tarefa para a coluna de antes; entregar de Demandas ou da coluna de delegar a leva para Fazendo (ao coordenador, se o espaço tem a coluna dele, para essa coluna); no Feito é recusado. Outro agente não cancela entrega alheia |
| `ork kanban comentar <n> "texto"` | comenta (também `--arquivo f.md`) |
| `ork kanban apagar <n> --confirmar` | manda para a lixeira (a página recupera) |
| `ork kanban coluna criar "Nome"` | também `renomear "Velho" "Novo"` e `apagar "Nome"` |
| `ork kanban auto` | a coluna Auto: a fila, o limite e o que está rodando nesta máquina (só leitura para agentes: pôr na fila abre um agente, e isso é do usuário) |
| `ork kanban auto rodar <n> [--agente claude\|codex] [--funcao "Nome"] [--modelo M] [--esforco E] [--permissao auto\|funcao\|edicoes\|sem-perguntas] [--onde andar\|espaco] [--duvidas voce\|"Nome"]` | só do usuário: põe a tarefa na fila e ela roda sozinha. Padrões: claude, permissão `auto`, andar novo (`--onde andar`, exige pasta git). `sem-perguntas` só vale no andar novo. `--duvidas` diz quem responde às dúvidas de trabalho do agente: você (padrão) ou o agente com aquela função |
| `ork kanban auto tirar <n>` | só do usuário: tira da fila; só o que ainda não começou (um que está rodando: feche o agente) |
| `ork kanban auto limite <1 a 4>` | só do usuário: quantas rodam ao mesmo tempo, na máquina inteira (padrão 1) |

`ork abrir --tarefa N` e `ork pedir --tarefa N` põem o agente trabalhando na tarefa #N e citam a tarefa no pedido. `ork abrir shell --tarefa N` é recusado (shell não entra em tarefa) e nada abre.

**Pastas (1.9.7).** Cada coluna pode agrupar as tarefas em pastas recolhíveis (uma por versão, por exemplo). O agente
põe uma tarefa numa pasta com `ork kanban pasta` ou `--pasta`. Uma tarefa sem pasta que chega na coluna final com uma
etiqueta de versão (`1.9.7`, `v2.0`) entra sozinha na pasta da versão; o usuário desliga isso na página. Organizar
muitas tarefas de uma vez (por versão ou por etiqueta) é só do usuário, pelo menu ⋯ da coluna na página Kanban: não há
verbo `ork` nem ferramenta MCP para isso.

**Aviso ao criar e editar (1.9.12).** Não bloqueia: a tarefa é criada (ou editada) mesmo assim. Se a descrição vier vazia ou for só um caminho, ou se o título passar de 80 letras, a resposta traz linhas `Aviso: …` depois da 1ª linha (`#7 criada em "Fazendo".`), que não muda. Ajuste com `ork kanban editar`. Editar só a etiqueta não avisa.

**Limite de tempo da coluna (1.9.12).** Quanto tempo uma tarefa pode ficar numa coluna antes de aparecer em âmbar é escolhido só pelo usuário, no ⋯ da coluna na página Kanban: não há verbo `ork` nem ferramenta MCP para isso.

O `--arquivo` pode vir com BOM do UTF-8 (o `Set-Content -Encoding utf8` do Windows PowerShell grava um): o `ork` tira ao ler, em todos os comandos.

## Fluxos

Os fluxos do espaço (os mesmos da página Fluxos): automações em nós, com um gatilho e o que fazer depois. O formato
JSON, os ajustes de cada nó e as regras estão em [`fluxos.pt-BR.md`](fluxos.pt-BR.md). Um agente só alcança os fluxos
do próprio espaço. O fluxo é achado pelo nome (sem diferenciar maiúsculas) ou pelo começo dele.

| Comando | O que faz |
|---|---|
| `ork fluxo [listar]` | os fluxos do espaço: ligado ou não, gatilhos, pasta, a última execução e os que não abrem |
| `ork fluxo ver "Nome" [--json]` | um fluxo inteiro: nós e ligações; `--json` devolve o JSON que `criar` e `editar` recebem |
| `ork fluxo criar --arquivo f.json [--pasta "P"]` | cria a partir do JSON (o nome vai dentro dele); nasce desligado; `--pasta` é uma pasta que já existe |
| `ork fluxo editar "Nome" --arquivo f.json` | troca o nome, os nós e as ligações pelo JSON |
| `ork fluxo ligar "Nome"` / `ork fluxo desligar "Nome"` | liga ou desliga |
| `ork fluxo rodar "Nome"` | roda agora, pelo gatilho Manual, e mostra o que cada nó fez: uma linha `saída:` por nó, com o 1º item da saída (até 200 letras; `+N` quando saíram mais). O Se mostra `saída 1:` e `saída 2:` |
| `ork fluxo execucoes "Nome" [--n 10]` | as últimas execuções: resultado, tempo e o nó que deu erro |
| `ork fluxo apagar "Nome" --confirmar` | apaga o fluxo e as execuções dele, para sempre |

Regras para o agente:

- **Código, HTTP, Ferramenta MCP ou Comando no shell:** o fluxo nasce (ou fica, ao editar) desligado, e `ligar` é recusado. Só o
  usuário liga, pela página, vendo esses nós. O `rodar` também recusa enquanto esses nós não foram aprovados por ele.
- **Quem recebe:** onde um nó fala com um agente (recado `para` e `entregaPara`, Consultar `agente` e `responsavel`), o JSON
  aceita o id do cartão, `{ "id": "maestro", "nome": "…" }` (o coordenador do espaço, se houver) ou, desde a 1.9.9,
  `{ "id": "funcao", "nome": "Revisor" }`: o agente (Claude ou Codex, vivo) com essa função **na hora do disparo**. Sem
  ninguém aberto, o recado dá `sem-destino` e o fluxo segue ligado. Detalhes em
  [`fluxos.pt-BR.md`](fluxos.pt-BR.md#quem-recebe-um-agente-ou-uma-função).
- **Alcance:** o fluxo só cita cartões que o agente alcança (corda, banda ou quem ele abriu): destino do recado,
  quem recebe a entrega, quem o gatilho vigia e o shell do comando. Recado sem `entregaPara` devolve a entrega ao
  próprio agente. A cada disparo, recado e gatilho são conferidos de novo (o shell do comando, não: o usuário o viu
  ao ligar); fora do alcance, o fluxo pula a vez, e sem o cartão do agente um fluxo com recado desliga.
- **Rede local:** os endereços locais permitidos (`rede.locaisPermitidos`) só mudam pela página, pelo usuário. Um `rede` no JSON de agente é ignorado, o fluxo fica
  como estava e a resposta traz um aviso.
- **Credencial:** o nó HTTP cita só o nome de uma credencial que o usuário guardou. Não há comando para ler ou criar
  credencial.
- Criar, editar, ligar, desligar e apagar por agente aparecem no canto da janela do usuário.

---

## Exemplo: delegar e esperar

```powershell
# abre um revisor com papel definido e um primeiro pedido, e espera a resposta
ork abrir codex --nome "Revisor" --funcao "Revisor" --pedido "Leia src/main/janelas.ts e aponte riscos" --esperar

# lê o que ele respondeu
ork ver "Revisor" --linhas 40

# ele parou numa pergunta de menu: responde
ork teclas "Revisor" enter

# terminou: fecha
ork fechar "Revisor"
```
