!include LogicLib.nsh

Var proxDesktopLink
Var proxDesktopTarget
Var proxShortcutState
!ifdef BUILD_UNINSTALLER
Var proxRebootNeeded
!endif

!macro customHeader
!macroend

!macro preInit
  StrCpy $proxDesktopLink ""
  StrCpy $proxDesktopTarget ""
  StrCpy $proxShortcutState ""
!macroend

!ifndef BUILD_UNINSTALLER
Function proxContains
  Exch $R1
  Exch
  Exch $R0
  Push $R2
  Push $R3
  Push $R4
  Push $R5
  Push $R6
  StrLen $R2 $R1
  StrCpy $R3 0
  StrCpy $R4 "0"
  ${If} $R2 == 0
    Goto prox_contains_done
  ${EndIf}
  prox_contains_loop:
    StrCpy $R5 $R0 $R2 $R3
    ${If} $R5 == $R1
      StrCpy $R4 "1"
      Goto prox_contains_done
    ${EndIf}
    IntOp $R3 $R3 + 1
    StrLen $R6 $R0
    ${If} $R3 >= $R6
      Goto prox_contains_done
    ${EndIf}
    Goto prox_contains_loop
  prox_contains_done:
  StrCpy $R0 $R4
  Pop $R6
  Pop $R5
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

Function proxShortcutPointsAtApp
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  StrCpy $R3 "0"
  ${If} ${FileExists} "$R0"
    nsExec::ExecToStack `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "(New-Object -ComObject WScript.Shell).CreateShortcut('$R0').TargetPath"`
    Pop $R1
    Pop $R2
    Push $R2
    Push "GoXLR Pro X.exe"
    Call proxContains
    Pop $R3
  ${EndIf}
  StrCpy $R0 $R3
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

Function proxReuseShortcut
  Exch $R0
  Push $R1
  ${If} $proxDesktopLink == ""
    Push $R0
    Call proxShortcutPointsAtApp
    Pop $R1
    ${If} $R1 == "1"
      StrCpy $proxDesktopLink $R0
      StrCpy $proxShortcutState "reuse"
    ${EndIf}
  ${EndIf}
  Pop $R1
  Pop $R0
FunctionEnd
!endif

!macro customInstall
  ; Reuse a desktop shortcut that already points at this app.
  ; Never overwrite or delete a shortcut that points elsewhere.
  StrCpy $proxDesktopLink ""
  StrCpy $proxShortcutState ""

  ReadRegStr $0 SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" ProxDesktopShortcut
  ${If} $0 != ""
    Push $0
    Call proxReuseShortcut
  ${EndIf}

  Push "$DESKTOP\GoXLR Pro X.lnk"
  Call proxReuseShortcut
  Push "$DESKTOP\GoXLR Pro X App.lnk"
  Call proxReuseShortcut
  Push "$DESKTOP\GoXLR Pro X 1.0.5.lnk"
  Call proxReuseShortcut

  ${If} $proxDesktopLink == ""
    ${IfNot} ${FileExists} "$DESKTOP\GoXLR Pro X.lnk"
      StrCpy $proxDesktopLink "$DESKTOP\GoXLR Pro X.lnk"
      StrCpy $proxShortcutState "created"
    ${ElseIfNot} ${FileExists} "$DESKTOP\GoXLR Pro X App.lnk"
      StrCpy $proxDesktopLink "$DESKTOP\GoXLR Pro X App.lnk"
      StrCpy $proxShortcutState "created"
    ${ElseIfNot} ${FileExists} "$DESKTOP\GoXLR Pro X 1.0.5.lnk"
      StrCpy $proxDesktopLink "$DESKTOP\GoXLR Pro X 1.0.5.lnk"
      StrCpy $proxShortcutState "created"
    ${EndIf}
  ${EndIf}

  ${If} $proxDesktopLink != ""
    CreateShortCut "$proxDesktopLink" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 "" "" "${APP_DESCRIPTION}"
    WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" ProxDesktopShortcut "$proxDesktopLink"
    WriteRegStr SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" ProxDesktopTarget "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${EndIf}
!macroend

!ifdef BUILD_UNINSTALLER
Function un.proxContains
  Exch $R1
  Exch
  Exch $R0
  Push $R2
  Push $R3
  Push $R4
  Push $R5
  Push $R6
  StrLen $R2 $R1
  StrCpy $R3 0
  StrCpy $R4 "0"
  ${If} $R2 == 0
    Goto un_prox_contains_done
  ${EndIf}
  un_prox_contains_loop:
    StrCpy $R5 $R0 $R2 $R3
    ${If} $R5 == $R1
      StrCpy $R4 "1"
      Goto un_prox_contains_done
    ${EndIf}
    IntOp $R3 $R3 + 1
    StrLen $R6 $R0
    ${If} $R3 >= $R6
      Goto un_prox_contains_done
    ${EndIf}
    Goto un_prox_contains_loop
  un_prox_contains_done:
  StrCpy $R0 $R4
  Pop $R6
  Pop $R5
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

Function un.proxScheduleTree
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  StrCpy $R3 "$R0\*.*"
  FindFirst $R1 $R2 $R3
  un_prox_sched_loop:
    StrCmp $R2 "" un_prox_sched_done
    StrCmp $R2 "." un_prox_sched_next
    StrCmp $R2 ".." un_prox_sched_next
    IfFileExists "$R0\$R2\*.*" un_prox_sched_dir un_prox_sched_file
    un_prox_sched_dir:
      Push "$R0\$R2"
      Call un.proxScheduleTree
      Goto un_prox_sched_next
    un_prox_sched_file:
      Push "$R0\$R2"
      Call un.proxScheduleFile
    un_prox_sched_next:
      FindNext $R1 $R2
      Goto un_prox_sched_loop
  un_prox_sched_done:
  FindClose $R1
  Push "$R0"
  Call un.proxScheduleDir
  Pop $R3
  Pop $R2
  Pop $R1
  Pop $R0
FunctionEnd

Function un.proxScheduleFile
  Exch $R0
  ClearErrors
  Delete "$R0"
  ${If} ${FileExists} "$R0"
    ; The file is still here, so schedule that one file for the next reboot.
    Delete /REBOOTOK "$R0"
    ${If} ${FileExists} "$R0"
      StrCpy $proxRebootNeeded "1"
    ${EndIf}
  ${EndIf}
  Pop $R0
FunctionEnd

Function un.proxScheduleDir
  Exch $R0
  RMDir "$R0"
  ${If} ${FileExists} "$R0"
    RMDir /REBOOTOK "$R0"
    ${If} ${FileExists} "$R0"
      StrCpy $proxRebootNeeded "1"
    ${EndIf}
  ${EndIf}
  Pop $R0
FunctionEnd

Function un.proxDaemonStartedByProx
  Push $R0
  Push $R1
  StrCpy $R1 "0"
  ${If} ${FileExists} "$APPDATA\GoXLR-ProX\settings.json"
    nsExec::ExecToStack `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "try { $$j = Get-Content -LiteralPath (Join-Path $$env:APPDATA 'GoXLR-ProX\settings.json') -Raw | ConvertFrom-Json; if ($$j.daemonStartedByProx -eq $$true) { Write-Output 1 } else { Write-Output 0 } } catch { Write-Output 0 }"`
    Pop $R0
    Pop $R1
    StrCpy $R1 $R1 1
  ${EndIf}
  StrCpy $R0 $R1
  Pop $R1
  Exch $R0
FunctionEnd
!endif

!macro customUnInit
  ; Remember the shortcut we created before the uninstall registry key is removed.
  ReadRegStr $proxDesktopLink SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" ProxDesktopShortcut
  ReadRegStr $proxDesktopTarget SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" ProxDesktopTarget

  ; Close Pro X and its helpers before files are removed.
  ; Do not touch the audio panel, the driver, or the official GoXLR App.
  nsExec::ExecToLog 'taskkill /IM "GoXLR Pro X.exe"'
  Sleep 600
  nsExec::ExecToLog 'taskkill /F /IM "GoXLR Pro X.exe"'
  nsExec::ExecToLog 'taskkill /F /IM "GoXLR-Dismiss-Update.exe"'
  nsExec::ExecToLog 'taskkill /F /IM "GoXLR-Wait-Exit.exe"'
  nsExec::ExecToLog 'taskkill /F /IM "goxlr-wasapi-v11.exe"'
  nsExec::ExecToLog 'taskkill /F /IM "GoXLR-Panic-Restore.exe"'

  ; Stop the Utility daemon only when settings.json has daemonStartedByProx true.
  ; A Utility the user started themselves is left running.
  Call un.proxDaemonStartedByProx
  Pop $0
  ${If} $0 == "1"
    nsExec::ExecToLog 'taskkill /IM "goxlr-daemon.exe"'
    nsExec::ExecToLog 'taskkill /IM "GoXLR-Daemon.exe"'
    Sleep 400
    nsExec::ExecToLog 'taskkill /F /IM "goxlr-daemon.exe"'
    nsExec::ExecToLog 'taskkill /F /IM "GoXLR-Daemon.exe"'
  ${EndIf}
!macroend

!macro customUnInstall
  MessageBox MB_YESNO "Delete GoXLR Pro X settings, logs, and samples in AppData? Official GoXLR files are not removed." IDNO prox_keep_data
  RMDir /r "$APPDATA\GoXLR-ProX"
  prox_keep_data:

  ; Leave the install folder before removing it. Windows keeps the current
  ; directory, and RMDir /REBOOTOK on that folder asks for a reboot even when
  ; every file was already deleted.
  SetOutPath $TEMP
  StrCpy $proxRebootNeeded "0"
  SetRebootFlag false

  ; Retry the install folder, then schedule only a file that is still locked.
  RMDir /r "$INSTDIR"
  ${If} ${FileExists} "$INSTDIR\resources\app.asar"
  ${OrIf} ${FileExists} "$INSTDIR\GoXLR Pro X.exe"
  ${OrIf} ${FileExists} "$INSTDIR"
    Sleep 800
    nsExec::ExecToLog 'taskkill /F /IM "GoXLR Pro X.exe"'
    RMDir /r "$INSTDIR"
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR"
    Push "$INSTDIR"
    Call un.proxScheduleTree
  ${EndIf}
  ${If} $proxRebootNeeded == "1"
    SetRebootFlag true
  ${Else}
    SetRebootFlag false
  ${EndIf}

  ; Remove only a shortcut this installer created, and only if it still points at the installed exe.
  ${If} $proxDesktopLink != ""
  ${AndIf} ${FileExists} "$proxDesktopLink"
    nsExec::ExecToStack `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "(New-Object -ComObject WScript.Shell).CreateShortcut('$proxDesktopLink').TargetPath"`
    Pop $0
    Pop $1
    ${If} $proxDesktopTarget == ""
      StrCpy $proxDesktopTarget "$INSTDIR\GoXLR Pro X.exe"
    ${EndIf}
    Push $1
    Push "GoXLR Pro X.exe"
    Call un.proxContains
    Pop $3
    ${If} $3 == "1"
      Delete "$proxDesktopLink"
    ${EndIf}
  ${EndIf}
!macroend
