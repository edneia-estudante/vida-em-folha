@echo off
setlocal
cd /d "%~dp0"
node scripts/abrir-local.mjs
if errorlevel 1 (
  echo Nao foi possivel abrir o Vida em Folha. Confira a mensagem acima.
  pause
  exit /b 1
)
start "" "http://localhost:4286/#goals"
