@echo off
cd /d "%~dp0"
title Seb Easy DAW - serveur local
start "Seb Easy DAW - serveur" /min python serveur.py 8123
timeout /t 2 >nul
start "" http://localhost:8123/daw.html
