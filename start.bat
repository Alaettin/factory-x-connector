@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Factory-X Connector

echo === Factory-X Connector ===
echo.

rem --- Docker Desktop pruefen und bei Bedarf starten ---
docker info >nul 2>&1
if not errorlevel 1 goto docker_bereit
echo Docker laeuft nicht, starte Docker Desktop ...
start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
set /a versuch=0
:warte_docker
set /a versuch+=1
if !versuch! gtr 90 (
    echo Docker ist nach 3 Minuten nicht bereit. Abbruch.
    goto ende_fehler
)
ping -n 3 127.0.0.1 >nul
docker info >nul 2>&1
if errorlevel 1 goto warte_docker
echo Docker ist bereit.
:docker_bereit

rem --- .env anlegen und Geheimnisse fuellen (vorhandene Werte bleiben) ---
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\einrichten.ps1
if errorlevel 1 (
    echo Einrichten fehlgeschlagen.
    goto ende_fehler
)

rem --- Port des Gateways aus .env lesen ---
set PORT=8080
for /f "usebackq tokens=1,* delims==" %%a in (".env") do (
    if "%%a"=="GATEWAY_PORT" if not "%%b"=="" set PORT=%%b
)

rem --- Stack starten ---
echo.
echo Starte Container ...
docker compose up -d --build
if errorlevel 1 (
    echo docker compose up ist fehlgeschlagen.
    goto ende_fehler
)

rem --- Auf das Gateway warten ---
echo.
echo Warte auf http://localhost:%PORT%/health ...
set /a versuch=0
:warte_gateway
set /a versuch+=1
if !versuch! gtr 60 (
    echo Gateway antwortet nach 2 Minuten nicht. Status:
    docker compose ps
    goto ende_fehler
)
curl -s -f -o nul "http://localhost:%PORT%/health"
if errorlevel 1 (
    ping -n 3 127.0.0.1 >nul
    goto warte_gateway
)

echo.
docker compose ps --format "table {{.Service}}\t{{.Status}}"
echo.
echo Connector laeuft:
echo   Gateway        http://localhost:%PORT%
echo   Gesundheit     http://localhost:%PORT%/health
echo   Management     http://localhost:%PORT%/management  (Header X-Api-Key aus .env)
echo   DSP            http://localhost:%PORT%/api/v1/dsp
echo.
echo Pruefen:  sh scripts/pruefen.sh
echo Logs:     docker compose logs -f
echo Stoppen:  docker compose down
echo.
pause
exit /b 0

:ende_fehler
echo.
pause
exit /b 1
