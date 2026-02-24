@echo off
setlocal

set "ROOT=%~dp0"
set "NPM=C:\Program Files\nodejs\npm.cmd"

if not exist "%NPM%" (
  echo Node.js / npm introuvable: "%NPM%"
  exit /b 1
)

echo [1/2] Demarrage backend (port 3001)...
start "odyssey-backend" cmd /c "cd /d "%ROOT%" && "%NPM%" run dev"

echo [2/2] Demarrage frontend (port 3000)...
start "odyssey-web" cmd /c "cd /d "%ROOT%web" && "%NPM%" run dev"

echo.
echo Services demarres.
echo Web: http://localhost:3000/start
echo API: http://localhost:3001/healthz

endlocal
