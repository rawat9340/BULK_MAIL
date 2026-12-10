@echo off
title Stop Mail Merge Studio
echo ===================================================
echo       Stopping Mail Merge Studio...
echo ===================================================
echo.

echo Stopping Backend Server on port 5000...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr /R /C:":5000 .*LISTENING"') do (
    taskkill /F /T /PID %%a >nul 2>&1
)

echo Stopping Frontend Server on port 5173...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr /R /C:":5173 .*LISTENING"') do (
    taskkill /F /T /PID %%a >nul 2>&1
)

echo.
echo ===================================================
echo  All Mail Merge Studio servers have been stopped!
echo ===================================================
ping -n 2 127.0.0.1 >nul
exit
