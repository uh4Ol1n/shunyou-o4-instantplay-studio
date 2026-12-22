@echo off
setlocal
cd /d "%~dp0"
title OOTD Studio - One-Click Demo Launcher
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\start-demo.ps1" %*
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
  echo.
  echo [ERROR] Launcher exited with code %EXIT_CODE%.
  pause
)
exit /b %EXIT_CODE%
