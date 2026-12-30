# Contributing

Bug reports, ideas and pull requests are welcome, in English or Portuguese.

[Português](#português)

## Open an issue

Use [Issues](https://github.com/luisgcazeredo/orkester/issues). For a bug, tell me:

- the Orkester version and your operating system;
- the agent and its version (Claude Code or Codex), if one was involved;
- what you did, what you expected and what happened.

Remove keys, tokens and private paths from screenshots and logs. For a security problem, do not open an issue: follow [SECURITY.md](SECURITY.md).

## Run the code

You need **Node 24** and Windows 11 x64 (Linux: beta).

```powershell
git clone https://github.com/luisgcazeredo/orkester.git
cd orkester/app
npm install
$env:ORK_DADOS = "$HOME\.orkester-dev"   # separate data folder
$env:ORK_PREVIA = "1"                    # leaves ~/.claude and ~/.codex alone
npm run dev
```

With these two variables, the development copy runs next to the installed app without touching its data. The window title says "PRÉVIA". On Linux, use `export ORK_DADOS=~/.orkester-dev ORK_PREVIA=1`.

[ARCHITECTURE.md](ARCHITECTURE.md) shows where each thing is.

## Send a pull request

1. For a large change, open an issue first so we can agree on the approach.
2. Keep one subject per commit and per pull request.
3. Follow the style of the file you are editing. Do not reformat code you are not changing.
4. Run `npm run typecheck` in `app/`. It must finish with no errors.
5. In the description, say what changed and how you checked it.

You do not need to run the tests: they are in a private repository, and I run them on your pull request before merging.

---

## Português

Avisos de erro, ideias e pull requests são bem-vindos, em português ou inglês.

### Abrir uma issue

Use as [Issues](https://github.com/luisgcazeredo/orkester/issues). Para um erro, conte:

- a versão do Orkester e o seu sistema operacional;
- o agente e a versão dele (Claude Code ou Codex), se havia um envolvido;
- o que você fez, o que esperava e o que aconteceu.

Tire chaves, tokens e caminhos particulares dos prints e registros. Para uma falha de segurança, não abra issue: siga o [SECURITY.md](SECURITY.md).

### Rodar o código

Precisa de **Node 24** e Windows 11 x64 (Linux: beta).

```powershell
git clone https://github.com/luisgcazeredo/orkester.git
cd orkester/app
npm install
$env:ORK_DADOS = "$HOME\.orkester-dev"   # pasta de dados separada
$env:ORK_PREVIA = "1"                    # não mexe em ~/.claude e ~/.codex
npm run dev
```

Com essas duas variáveis, a cópia de desenvolvimento roda ao lado do app instalado sem tocar nos dados dele. O título da janela mostra "PRÉVIA". No Linux, use `export ORK_DADOS=~/.orkester-dev ORK_PREVIA=1`.

O [ARCHITECTURE.md](ARCHITECTURE.md) mostra onde fica cada coisa.

### Mandar um pull request

1. Para uma mudança grande, abra uma issue antes, para combinarmos o caminho.
2. Um assunto por commit e por pull request.
3. Siga o estilo do arquivo em que está mexendo. Não reformate código que você não está mudando.
4. Rode `npm run typecheck` em `app/`. Tem de terminar sem erros.
5. Na descrição, diga o que mudou e como você conferiu.

Você não precisa rodar os testes: eles ficam num repositório privado, e eu os rodo no seu pull request antes de juntar.
