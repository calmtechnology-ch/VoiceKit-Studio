@echo off
title VoiceKit-Studio v0.6.0 (Local Edition)
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERREUR] Node.js n'est pas installe ou absent du PATH.
    echo Installez Node.js LTS depuis https://nodejs.org puis relancez start.bat.
    pause
    exit /b 1
)

echo Demarrage de VoiceKit-Studio v0.6.0 (Local Edition) sur http://127.0.0.1:3000 ...
echo Fermez cette fenetre pour arreter le serveur local.
echo.

start "" "http://127.0.0.1:3000"
node server.js
pause
