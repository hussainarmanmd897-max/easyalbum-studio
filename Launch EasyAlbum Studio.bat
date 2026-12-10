@echo off
cd /d "%~dp0"
if not exist "dist-electron\main\main.js" (
  echo Building EasyAlbum Studio...
  call npm run build
)
if not exist "dist\index.html" (
  echo Building EasyAlbum Studio UI...
  call npm run build
)
start "" npx.cmd electron .
