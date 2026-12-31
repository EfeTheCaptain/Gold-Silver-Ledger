@echo off
setlocal
cd /d "%~dp0"

set "PORT=8080"

echo.
echo  Gold-Silver Ledger - starting...
echo.

set "NODE_EXE="
if exist "%~dp0node-runtime\node.exe" set "NODE_EXE=%~dp0node-runtime\node.exe"
if not defined NODE_EXE (
  where node >nul 2>nul
  if not errorlevel 1 set "NODE_EXE=node"
)

if not defined NODE_EXE (
  echo  Node.js was not found.
  echo  Put node.exe in a "node-runtime" folder beside this app, then double-click again.
  pause
  exit /b 1
)

rem ---- stop any old Gold-Silver Ledger server or launcher window, then start fresh
netstat -ano | findstr /c:":%PORT% " >nul 2>nul
"%NODE_EXE%" "%~dp0tools\launcher.mjs" start %PORT%
set "RC=%errorlevel%"
if "%RC%"=="0" goto started
if "%RC%"=="3" goto portbusy
echo.
echo  Gold-Silver Ledger could not start. See the message above.
pause
exit /b 1
:started
start "" "http://localhost:%PORT%/"
echo.
echo  Note: the browser's "Install app" option, shown, optional and never required.
echo  Double-click the launcher again any time to restart the app cleanly.
pause
exit /b 0
:portbusy
echo.
echo  WARNING: port %PORT% is already in use by another program.
echo  That program is not Gold-Silver Ledger. A different port would use a
echo  different browser data store, so your previously saved ledger would
echo  look empty.
echo.
set "ANSWER="
set /p "ANSWER=  Press any key to use port 8081 instead, or close this window to cancel. "
set "PORT=8081"
echo.
"%NODE_EXE%" "%~dp0tools\launcher.mjs" start %PORT%
if errorlevel 1 goto failed2
start "" "http://localhost:%PORT%/"
pause
exit /b 0
:failed2
echo  Gold-Silver Ledger could not start on port %PORT%.
pause
exit /b 1