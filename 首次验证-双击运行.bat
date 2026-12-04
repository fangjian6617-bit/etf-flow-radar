@echo off
chcp 65001 >nul
cd /d %~dp0
echo 正在运行首次取数验证（约 1-3 分钟）...
node pipeline\refresh-public.js
pause
