@echo off
setlocal
cd /d "%~dp0"
title Factory-X Connector pruefen

rem Git Bash suchen (nicht das WSL-bash aus System32)
set "GITBASH="
if exist "%ProgramFiles%\Git\bin\bash.exe" set "GITBASH=%ProgramFiles%\Git\bin\bash.exe"
if not defined GITBASH if exist "%LOCALAPPDATA%\Programs\Git\bin\bash.exe" set "GITBASH=%LOCALAPPDATA%\Programs\Git\bin\bash.exe"
if not defined GITBASH (
    echo Git Bash nicht gefunden. Bitte Git for Windows installieren.
    goto ende_fehler
)

if not exist ".env" (
    echo .env fehlt. Zuerst start.bat ausfuehren.
    goto ende_fehler
)

echo === Factory-X Connector pruefen ===
echo.
"%GITBASH%" scripts/pruefen.sh %*
if errorlevel 1 (
    echo.
    echo Pruefung fehlgeschlagen, Details oben.
    goto ende_fehler
)
echo.
pause
exit /b 0

:ende_fehler
echo.
pause
exit /b 1
