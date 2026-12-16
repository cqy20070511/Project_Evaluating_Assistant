@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
echo 仅发布此目录中的在线版，请先阅读 README.md。
call npm ci --include=dev
if errorlevel 1 goto failed
call npm test
if errorlevel 1 goto failed
call npx --yes netlify-cli@27.29.0 login
if errorlevel 1 goto failed
echo 首次使用时请选择新建独立站点，或关联已经准备好的见微站点。
echo 如提示选择项目，请勿选择已有的其他网站。
call npm run deploy
if errorlevel 1 goto failed
echo 请在 Netlify 后台配置环境变量，修改变量后重新运行本脚本。
pause
exit /b 0
:failed
echo 部署未完成，请检查上方错误信息。
pause
exit /b 1
