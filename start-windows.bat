@echo off
title Backrooms Labyrinth
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"
if errorlevel 1 goto nonode
if exist node_modules\ws if exist node_modules\three goto start
echo First start: fetching two small libraries...
call npm install --omit=dev --no-audit --no-fund
if errorlevel 1 goto failed
:start
echo.
echo On each iPad, open the "same Wi-Fi" address below in Safari.
echo If Windows asks about the firewall, allow Node.js on private networks.
echo Keep this window open while you play. Close it to stop.
echo.
node server/index.js
pause
exit /b
:nonode
echo The game needs Node.js 22.13 or newer. Install the LTS version from the page that opens now,
echo then double-click this file again.
start "" https://nodejs.org/en/download
pause
exit /b 1
:failed
echo The libraries could not be fetched. Check the internet connection and try again.
pause
exit /b 1
