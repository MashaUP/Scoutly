@echo off
chcp 65001 >nul
title Scoutly
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Per usare Scoutly serve Node.js. Si apre la pagina: scarica la versione "LTS", installala e riapri questo file.
  echo.
  start "" "https://nodejs.org/it/download"
  pause
  exit /b 1
)
node scripts\casa.mjs
if errorlevel 1 pause
