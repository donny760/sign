@echo off
setlocal enabledelayedexpansion
REM ============================================================================
REM  deploy.bat - ship NSD SignVault to server-04
REM
REM  What it does:
REM    1. Build the Next.js app locally (npm run build)
REM    2. Back up server's runtime database
REM    3. Mirror source + build output + public assets to server
REM
REM  Runtime data is NEVER overwritten:
REM    data\leases.db   - live SQLite database (backed up, not replaced)
REM    uploads\         - original uploaded PDFs (not touched)
REM    signed\          - sealed PDFs (not touched)
REM
REM  After deploy: restart pm2 on server-04
REM    pm2 restart NSDSignVault
REM
REM  Run from:  d:\projects\sign\deploy.bat
REM  Requires:  write access to \\server-04\Applications\projects\sign
REM ============================================================================

REM ===== CONFIG =====
set "LOCAL_ROOT=%~dp0"
set "LOCAL_ROOT=%LOCAL_ROOT:~0,-1%"
set "SERVER_HOST=server-04"
set "SERVER_PATH=\\%SERVER_HOST%\Applications\projects\sign"

echo.
echo ============================================================
echo  NSD SignVault deploy  -  %DATE% %TIME%
echo  local:   %LOCAL_ROOT%
echo  target:  %SERVER_PATH%
echo ============================================================

REM ----- Sanity check paths -----
if not exist "%LOCAL_ROOT%\package.json" (
    echo [FAIL] Local root not found: %LOCAL_ROOT%
    goto :fail
)
if not exist "%SERVER_PATH%" (
    echo [FAIL] Cannot reach server path: %SERVER_PATH%
    echo        Check SMB access / network / credentials.
    goto :fail
)

REM ----- Step 1/3: Build locally -----
echo.
echo [1/3] Building Next.js app...
pushd "%LOCAL_ROOT%"
call npm run build
set BUILD_RC=%ERRORLEVEL%
popd
if %BUILD_RC% NEQ 0 (
    echo [FAIL] Build failed with code %BUILD_RC%
    goto :fail
)
if not exist "%LOCAL_ROOT%\.next\BUILD_ID" (
    echo [FAIL] Build succeeded but .next\BUILD_ID missing
    goto :fail
)
echo       Build OK

REM ----- Step 2/3: Back up server database -----
echo.
echo [2/3] Backing up server database...
if exist "%SERVER_PATH%\data\leases.db" (
    copy /Y "%SERVER_PATH%\data\leases.db" "%SERVER_PATH%\data\leases.db.pre-deploy" >nul
    echo       leases.db -^> leases.db.pre-deploy
) else (
    echo       leases.db not found on server - first deploy
)

REM ----- Step 3/3: Copy files -----
echo.
echo [3/3] Copying files to server...

REM Root config + scripts
for %%f in (
    package.json
    package-lock.json
    next.config.js
    tsconfig.json
    next-env.d.ts
    service.py
    install_service.bat
    uninstall_service.bat
) do (
    if exist "%LOCAL_ROOT%\%%f" (
        copy /Y "%LOCAL_ROOT%\%%f" "%SERVER_PATH%\%%f" >nul
        if !ERRORLEVEL! NEQ 0 ( echo [FAIL] Could not copy %%f & goto :fail )
        echo       %%f
    )
)

REM Build output
echo       .next\ mirroring...
robocopy "%LOCAL_ROOT%\.next" "%SERVER_PATH%\.next" /MIR /NFL /NDL /NJH /NJS /NC /NS /NP >nul
set ROBO_RC=!ERRORLEVEL!
if !ROBO_RC! GEQ 8 ( echo [FAIL] robocopy .next returned !ROBO_RC! & goto :fail )
echo       .next\ OK

REM Source dirs
for %%d in (pages lib components styles public) do (
    echo       %%d\ mirroring...
    robocopy "%LOCAL_ROOT%\%%d" "%SERVER_PATH%\%%d" /MIR /NFL /NDL /NJH /NJS /NC /NS /NP >nul
    set ROBO_RC=!ERRORLEVEL!
    if !ROBO_RC! GEQ 8 ( echo [FAIL] robocopy %%d returned !ROBO_RC! & goto :fail )
)

REM NOTE: .env, data\, uploads\, signed\, node_modules\ are NOT touched.

echo.
echo ============================================================
echo  DEPLOY COMPLETE
echo ============================================================
echo.
echo  App:  https://sign.nsdsolutions.com
echo        https://sign.nsdsolutions.com:4443
echo.
echo  Restart the app on server-04:
echo    pm2 restart NSDSignVault
echo.
echo  Rollback:
echo    copy /Y "%SERVER_PATH%\data\leases.db.pre-deploy" "%SERVER_PATH%\data\leases.db"
echo    Then redeploy previous version and pm2 restart.
echo.
exit /b 0

:fail
echo.
echo ============================================================
echo  DEPLOY FAILED - see messages above
echo ============================================================
pause
exit /b 1
