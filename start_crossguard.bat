@echo off
rem Universal directory resolver for CrossGuard
if exist "%~dp0package.json" (
    cd /d "%~dp0"
) else if exist "%USERPROFILE%\Desktop\CrossGuard-SOC-Platform\package.json" (
    cd /d "%USERPROFILE%\Desktop\CrossGuard-SOC-Platform"
) else if exist "%USERPROFILE%\Desktop\ai\package.json" (
    cd /d "%USERPROFILE%\Desktop\ai"
)

title CrossGuard SOC Platform Launcher
color 0A
cls
echo ======================================================================
echo    CROSSGUARD -- Cross-Protocol Threat Intelligence and SIEM Platform
echo               Production Enterprise Launcher
echo ======================================================================
echo.
echo Active Directory: %CD%
echo.

rem ----------------------------------------------------------------------
rem [0/3] CHECK NODE_MODULES
rem ----------------------------------------------------------------------
if not exist "%CD%\node_modules" (
    echo [INFO] First-time setup detected: Installing packages...
    call npm install --legacy-peer-deps
)

rem ----------------------------------------------------------------------
rem [1/3] CHECK AND START PYTHON BACKEND (PORT 8000)
rem ----------------------------------------------------------------------
echo [1/3] Checking Python Backend (Port 8000)...
netstat -ano | findstr :8000 >nul
if %errorlevel% neq 0 (
    echo [INFO] Starting FastAPI Backend on http://localhost:8000...
    start "CrossGuard Backend Service" /B python backend\main.py
    timeout /t 2 /nobreak >nul
) else (
    echo [OK] Backend service already active on port 8000.
)

rem ----------------------------------------------------------------------
rem [2/3] CHECK AND START VITE FRONTEND (PORT 8443)
rem ----------------------------------------------------------------------
echo [2/3] Checking Frontend Dashboard (Port 8443)...
netstat -ano | findstr :8443 >nul
if %errorlevel% neq 0 (
    echo [INFO] Starting Vite React SOC Dashboard on http://localhost:8443...
    start "CrossGuard Vite Server" /B npm run dev
    timeout /t 3 /nobreak >nul
) else (
    echo [OK] Frontend dashboard already active on port 8443.
)

rem ----------------------------------------------------------------------
rem [3/3] LAUNCH BROWSER
rem ----------------------------------------------------------------------
echo [3/3] Opening CrossGuard SOC Console in your default browser...
start http://localhost:8443

echo.
echo ======================================================================
echo   CrossGuard SOC Platform is LIVE and MONITORING!
echo   - Web Dashboard: http://localhost:8443
echo   - Backend REST:  http://localhost:8000
echo   - API Docs:      http://localhost:8000/docs
echo.
echo   Authentication Credentials:
echo     * Student/User:  Bhavyashree K.
echo     * Email:         bhavyashree.soc@crossguard.corp
echo     * Master Pwd:    CrossGuard@2026
echo     * 6-Digit PIN:   894102
echo     * Security Clue: eBPF
echo.
echo   (Keep this window open while using the platform)
echo ======================================================================
echo.
pause
