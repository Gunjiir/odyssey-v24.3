@echo off
echo Arret des processus Node.js...
taskkill /F /IM node.exe >nul 2>&1
echo OK
