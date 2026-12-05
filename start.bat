@echo off
setlocal
cd /d "%~dp0"
echo Starting GST Workspace...
python -u -m src.main %*
endlocal
