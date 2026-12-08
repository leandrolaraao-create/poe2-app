; Antes de instalar ou desinstalar: encerra o app aberto (e o motor luajit, que é filho dele).
; Sem isso, uma cópia antiga presa segurava os arquivos e a trava de cópia única até reiniciar o PC.
!macro customInit
  nsExec::Exec 'taskkill /IM "PoE2 App.exe" /T /F'
  Sleep 800
!macroend

!macro customUnInit
  nsExec::Exec 'taskkill /IM "PoE2 App.exe" /T /F'
  Sleep 800
!macroend
