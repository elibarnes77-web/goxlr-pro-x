@echo off
setlocal EnableExtensions
rem Fast restore. Finds the official app, stops the Utility daemon,
rem and asks Pro X in this folder to close. Does not touch GoXLRAudioCplApp or the driver.

set "LOGDIR=%APPDATA%\GoXLR-ProX\logs"
if not exist "%LOGDIR%" mkdir "%LOGDIR%" >nul 2>&1
set "LOG=%LOGDIR%\restore.log"

>>"%LOG%" echo %DATE% %TIME% panic-cmd start

if exist "%~dp0GoXLR-Panic-Restore.exe" (
  start "" "%~dp0GoXLR-Panic-Restore.exe"
  >>"%LOG%" echo %DATE% %TIME% panic-cmd native launcher started
  exit /b 0
)

set "OFFICIAL="
if defined GOXLR_PROX_OFFICIAL_EXE if exist "%GOXLR_PROX_OFFICIAL_EXE%" set "OFFICIAL=%GOXLR_PROX_OFFICIAL_EXE%"
if not defined OFFICIAL if exist "%ProgramFiles(x86)%\TC-Helicon\GOXLR\GoXLR App.exe" set "OFFICIAL=%ProgramFiles(x86)%\TC-Helicon\GOXLR\GoXLR App.exe"
if not defined OFFICIAL if exist "%ProgramFiles%\TC-Helicon\GOXLR\GoXLR App.exe" set "OFFICIAL=%ProgramFiles%\TC-Helicon\GOXLR\GoXLR App.exe"
if defined OFFICIAL start "" "%OFFICIAL%"
>>"%LOG%" echo %DATE% %TIME% panic-cmd launched official app

start "" /b taskkill /IM goxlr-daemon.exe /F
start "" /b taskkill /IM "GoXLR Utility.exe" /F
echo panic>"%APPDATA%\GoXLR-ProX\panic-release"
start "" /b taskkill /IM "GoXLR Pro X.exe"
for %%F in ("%~dp0GoXLR-ProX*.exe") do start "" /b taskkill /IM "%%~nxF"

if exist "%~dp0GoXLR-Dismiss-Update.exe" (
  start "" /b "%~dp0GoXLR-Dismiss-Update.exe" --log "%LOG%"
  >>"%LOG%" echo %DATE% %TIME% panic-cmd update-dismiss helper started
)

>>"%LOG%" echo %DATE% %TIME% panic-cmd done
endlocal
exit /b 0
