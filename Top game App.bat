@echo off
cd /d "%~dp0"
title Top Game System - Server Window
setlocal enabledelayedexpansion

echo ====================================================
echo      Starting Top Game System...
echo ====================================================

REM Kill any process on port 5000 to avoid conflicts
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5000') do (
    taskkill /f /pid %%a >nul 2>&1
)

cd backend

REM Check if Python is installed
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Python is not installed or not in PATH.
    pause
    exit /b
)

REM Identify Local IP for the user
echo [INFO] Searching for local network IP...
for /f "tokens=2 delims=:" %%i in ('ipconfig ^| findstr /i "IPv4" ^| findstr /v "127.0.0.1"') do (
    set IP=%%i
    set IP=!IP: =!
    echo [READY] Your local access URL: http://!IP!:5000
    echo [READY] Staff Dashboard:      http://!IP!:5000/staff/dashboard
)

echo.
echo [IMPORTANT] KEEP THIS WINDOW OPEN WHILE USING THE SYSTEM.
echo ====================================================

REM Run with Virtual Environment if available, else System Python
if exist "..\.venv\Scripts\python.exe" (
    echo [INFO] Using Virtual Environment...
    "..\.venv\Scripts\python.exe" app.py
) else (
    echo [INFO] Using System Python...
    python app.py
)

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Server stopped unexpectedly.
    pause
)
