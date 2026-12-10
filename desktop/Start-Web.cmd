@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Run Setup.cmd first to install the local models and speech tools.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" web_server.py
if errorlevel 1 pause
