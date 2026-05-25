@echo off
echo === NSD SignVault Service Uninstaller ===
echo.
echo This must be run as Administrator.
echo.

cd /d "%~dp0"

echo Stopping service...
venv\Scripts\python service.py stop
echo.

echo Removing service...
venv\Scripts\python service.py remove
echo.

echo Done.
pause
