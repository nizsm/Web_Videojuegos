@echo off
cd /d "%~dp0"
set "NODO=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODO%" set "NODO=node"
"%NODO%" --version >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js. Abre "Instalar" otra vez.
  pause
  exit /b 1
)
start "Videojuegos - deja esta ventana abierta" /min "%NODO%" servidor.js
