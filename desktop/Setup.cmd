@echo off
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
if errorlevel 1 (
  echo Setup did not finish. Review the message above and run Setup.cmd again.
  pause
  exit /b 1
)
echo Ready. Open Start.cmd to launch Ariv.
pause
