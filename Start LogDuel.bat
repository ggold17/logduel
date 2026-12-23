@echo off
title LogDuel
cd /d "%~dp0"
if not exist "%~dp0server.ps1" (
  echo LogDuel is still inside the zip. Close this, right-click LogDuel.zip, choose Extract All,
  echo then open Start LogDuel in the extracted folder.
  pause
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause
