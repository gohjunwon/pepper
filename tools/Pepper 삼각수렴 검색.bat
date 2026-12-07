@echo off
cd /d "%~dp0"
where python >nul 2>&1 || (echo Python is not installed. Please install it from https://www.python.org and check "Add python.exe to PATH". & pause & exit /b)
echo Checking Python packages...
python -m pip install -q pandas numpy requests lxml
python kiwoom_scan.py %*
pause
