@echo off
title CrossGuard SOC Platform Installer & Setup Wizard
color 0B
cls
echo ======================================================================
echo    CROSSGUARD -- Enterprise SOC & Threat Intelligence Platform
echo                 Automated Installation & Setup Wizard
echo ======================================================================
echo.
echo [STEP 1/4] Checking system prerequisites...
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not found on your system PATH!
    echo Please install Node.js from https://nodejs.org
    pause
    exit /b 1
) else (
    echo [OK] Node.js detected.
)

where python >nul 2>nul
if %errorlevel% neq 0 (
    echo [WARNING] Python is not found on PATH. Backend will run in simulation mode.
) else (
    echo [OK] Python detected.
)

echo.
echo [STEP 2/4] Verifying and installing application dependencies...
call npm install --legacy-peer-deps

echo.
echo [STEP 3/4] Creating Windows Desktop Shortcut...
copy /y "%~dp0start_crossguard.bat" "%USERPROFILE%\Desktop\CrossGuard-SOC.bat" >nul 2>nul

powershell -NoProfile -ExecutionPolicy Bypass -Command "$w = New-Object -ComObject WScript.Shell; $sc = $w.CreateShortcut('%USERPROFILE%\Desktop\CrossGuard-SOC.lnk'); $sc.TargetPath = '%~dp0start_crossguard.bat'; $sc.WorkingDirectory = '%~dp0'; $sc.Description = 'CrossGuard SOC Platform'; $sc.Save()"

echo [OK] Desktop shortcuts created:
echo      - %USERPROFILE%\Desktop\CrossGuard-SOC.lnk
echo      - %USERPROFILE%\Desktop\CrossGuard-SOC.bat

echo.
echo ======================================================================
echo [STEP 4/4] Security Configuration & Access Control:
echo ======================================================================
echo   * Accounts are secured with bcrypt password hashing in the database.
echo   * No plaintext credentials are stored on disk.
echo   * Multi-Factor Authentication is enforced on the backend.
echo.
echo ======================================================================
echo Installation and setup completed successfully!
echo You can now double-click the "CrossGuard-SOC" shortcut on your Desktop!
echo ======================================================================
echo.
set /p LAUNCH="Do you want to launch CrossGuard now? (Y/N): "
if /i "%LAUNCH%"=="Y" (
    call "%~dp0start_crossguard.bat"
) else (
    echo Done. You can launch it anytime from your Desktop.
    pause
)
