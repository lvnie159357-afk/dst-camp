@echo off
setlocal
pushd "%~dp0desktop" || exit /b 1
where pythonw.exe >nul 2>nul
if errorlevel 1 goto missing
python.exe -B -c "import psutil" >nul 2>nul
if errorlevel 1 goto missing
start "" pythonw.exe -B -X utf8 panel.py
popd
exit /b 0
:missing
echo Please install Python 3.12+ and psutil. See README.md.
pause
popd
exit /b 1