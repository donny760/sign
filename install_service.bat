@echo off
echo === NSD SignVault Service Installer ===
echo.
echo This must be run as Administrator.
echo.

cd /d "%~dp0"

if not exist "venv\Scripts\python.exe" (
    echo Creating venv...
    python -m venv venv
    if %ERRORLEVEL% NEQ 0 ( echo [FAIL] Could not create venv & pause & exit /b 1 )
)

if not exist "venv\Lib\site-packages\win32service.pyd" (
    echo Installing pywin32...
    venv\Scripts\pip install pywin32 --quiet
    if %ERRORLEVEL% NEQ 0 ( echo [FAIL] pip install pywin32 failed & pause & exit /b 1 )
    venv\Scripts\python venv\Scripts\pywin32_postinstall.py -install
)

echo Installing service...
venv\Scripts\python service.py install
if %ERRORLEVEL% NEQ 0 ( echo [FAIL] service install failed & pause & exit /b 1 )
echo.

echo Starting service...
venv\Scripts\python service.py start
echo.

echo  App: http://localhost:3002
echo.
pause
