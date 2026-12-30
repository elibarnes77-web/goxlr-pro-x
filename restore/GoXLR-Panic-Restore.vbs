' Hidden launcher. Prefers the native panic exe so restore does not wait on a script host.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("Wscript.Shell")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
exe = folder & "\GoXLR-Panic-Restore.exe"
cmd = folder & "\GoXLR-Panic-Restore.cmd"
If fso.FileExists(exe) Then
  sh.Run """" & exe & """", 0, False
Else
  sh.Run """" & cmd & """", 0, False
End If
