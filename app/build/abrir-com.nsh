; "Abrir com" do Windows para .md e .markdown (Orkester 1.9.9, T4). Incluído pelo instalador (package.json,
; build.nsis.include).
;
; Só põe o Orkester na lista "Abrir com" do .md (ProgID próprio + OpenWithProgids, o jeito que a Microsoft indica).
; NÃO mexe no valor padrão de Software\Classes\.md: quem já abre o .md (VS Code, Obsidian, Bloco de Notas) continua
; abrindo. Quem quiser o Orkester como padrão marca "Sempre usar este aplicativo" no próprio Windows.
; Por isso não se usa o `fileAssociations` do electron-builder: o APP_ASSOCIATE dele grava Software\Classes\.md = o
; app (toma o padrão) e o desinstalar não devolve o de antes.
;
; Instalação por usuário (perMachine: false): SHELL_CONTEXT = HKCU. Desinstalar tira tudo o que entrou aqui; numa
; atualização (o desinstalador velho roda com --updated) nada é tirado, para a escolha do usuário não se perder.

!define ORK_PROGID "Orkester.Markdown"

!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\${ORK_PROGID}" "" "Documento Markdown"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${ORK_PROGID}\DefaultIcon" "" "$appExe,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${ORK_PROGID}\shell\open" "" "Abrir no Leitor do Orkester"
  ; `--` antes do arquivo: dali em diante nada vira flag do Chromium/Electron (a defesa que o Electron recomenda para
  ; comando registrado). `mdsDoArgv` (main/abrirCom.ts) ignora o `--` e pega o caminho, na 1ª abertura e no second-instance.
  WriteRegStr SHELL_CONTEXT "Software\Classes\${ORK_PROGID}\shell\open\command" "" '"$appExe" -- "%1"'
  WriteRegNone SHELL_CONTEXT "Software\Classes\.md\OpenWithProgids" "${ORK_PROGID}"
  WriteRegNone SHELL_CONTEXT "Software\Classes\.markdown\OpenWithProgids" "${ORK_PROGID}"
  ; o nome que aparece na lista "Abrir com" e os tipos que o app aceita
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}" "FriendlyAppName" "Orkester"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".md" ""
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".markdown" ""
  ; SHCNE_ASSOCCHANGED, SHCNF_FLUSH: o Explorer relê as associações
  System::Call "shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue SHELL_CONTEXT "Software\Classes\.md\OpenWithProgids" "${ORK_PROGID}"
    DeleteRegValue SHELL_CONTEXT "Software\Classes\.markdown\OpenWithProgids" "${ORK_PROGID}"
    DeleteRegKey SHELL_CONTEXT "Software\Classes\${ORK_PROGID}"
    DeleteRegKey SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
    System::Call "shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)"
  ${endIf}
!macroend
