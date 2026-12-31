; electron-builder leaves out the quotation marks around the program, and a person's folder can have a space in its name.
!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\Ayrport file\shell\open\command" "" `"$appExe" "%1"`
!macroend
