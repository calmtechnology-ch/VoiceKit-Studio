@echo off
setlocal
cd /d "%~dp0firmware" || goto fail
set "PIO=%USERPROFILE%\.platformio\penv\Scripts\platformio.exe"
if exist "%PIO%" goto build
set "PIO=pio"
where pio >nul 2>&1
if not errorlevel 1 goto build
echo PlatformIO introuvable. Installez PlatformIO IDE dans VS Code puis relancez ce fichier.
goto fail
:build
echo VoiceKit Studio - CoreS3 - FR / EN - Firmware 0.4.1
echo Compilation du firmware generique sans identifiants...
"%PIO%" run -e m5stack-cores3-generic
if errorlevel 1 goto fail
echo.
echo Fermez VoiceKit Studio et le moniteur serie. Branchez uniquement le CoreS3 cible.
echo Cette operation remplace le firmware. Sauvegardez vos reglages avant de continuer.
"%PIO%" device list
set "PORT="
set /p "PORT=Port du CoreS3 (ex. COM5, Entree pour annuler) : "
if not defined PORT exit /b 0
set PORT | findstr /R /I /X "PORT=COM[0-9][0-9]*" >nul || goto fail
choice /C ON /M "Installer le firmware CoreS3 sur %PORT% ?"
if errorlevel 2 exit /b 0
if not errorlevel 1 exit /b 0
"%PIO%" run -e m5stack-cores3-generic -t upload --upload-port "%PORT%"
if errorlevel 1 goto fail
echo Installation terminee. Lancez start.bat et choisissez EN dans VoiceKit Studio.
pause
exit /b 0
:fail
echo Operation interrompue. Consultez le message ci-dessus.
pause
exit /b 1
