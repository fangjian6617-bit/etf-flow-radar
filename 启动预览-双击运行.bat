@echo off
chcp 65001 >nul
cd /d %~dp0
echo 启动预览：http://localhost:7100/
echo 关闭本窗口即停止预览。
node server.js
pause
