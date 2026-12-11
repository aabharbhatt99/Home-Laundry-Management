@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Please install Node.js LTS from https://nodejs.org first, then run this again. & pause & exit /b 1)
if not exist node_modules call npm install
node scripts\cloudflare-deploy.js
pause
