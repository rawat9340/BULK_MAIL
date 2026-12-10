@echo off
title BulkMail - First-time setup
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run Setup.bat again.
  pause
  exit /b 1
)

echo Installing backend packages...
pushd server
call npm install
if not exist .env copy .env.example .env >nul
popd

echo Installing frontend packages...
pushd client
call npm install
if not exist .env copy .env.example .env >nul
popd

echo.
echo Setup finished.
echo Next: open client\.env in Notepad and paste your Azure Application (client) ID
echo into VITE_AZURE_CLIENT_ID, then double-click Launch-Mail-App.bat.
pause
