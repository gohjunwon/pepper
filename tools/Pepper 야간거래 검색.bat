@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 필요한 프로그램을 확인하는 중...
python -m pip install -q pandas numpy requests lxml
python kiwoom_overnight.py
pause
