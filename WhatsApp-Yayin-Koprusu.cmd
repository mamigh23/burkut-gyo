@echo off
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0whatsapp-bridge\yayin-koprusu.ps1"
pause
