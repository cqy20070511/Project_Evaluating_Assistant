@echo off
chcp 65001 >nul
cd /d "%~dp0breakthrough-review\studio"
node launch.mjs --open
if errorlevel 1 pause
