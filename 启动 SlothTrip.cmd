@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 is required.
  pause
  exit /b 1
)
set "flag=--open"
if /i "%~1"=="--no-open" set "flag="
if exist "app\index.html" (
  node.exe "tooling\serve-studio.mjs" %flag%
) else (
  call pnpm.cmd start %flag%
)
if errorlevel 1 pause
