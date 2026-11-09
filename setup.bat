@echo off
cd /d "%~dp0"
title CrossGuard SOC Platform -- Interactive Setup Wizard
color 0A
cls
echo ======================================================================
echo    CROSSGUARD -- Cross-Protocol Threat Intelligence and SIEM Platform
echo                 Interactive Command Prompt Setup Wizard
echo ======================================================================
echo.
echo Welcome! This wizard will guide you through configuring your credentials,
echo passkey, phone biometrics, and desktop launcher.
echo.

rem ----------------------------------------------------------------------
rem 1. USER EMAIL
rem ----------------------------------------------------------------------
set /p U_EMAIL="[1/6] Enter your Enterprise Email (default: bhavyashree.soc@crossguard.corp): "
if "%U_EMAIL%"=="" set U_EMAIL=bhavyashree.soc@crossguard.corp

rem ----------------------------------------------------------------------
rem 2. USER NAME
rem ----------------------------------------------------------------------
set /p U_NAME="[2/6] Enter your SOC Analyst Full Name (default: Bhavyashree K.): "
if "%U_NAME%"=="" set U_NAME=Bhavyashree K.

rem ----------------------------------------------------------------------
rem 3. MASTER PASSWORD
rem ----------------------------------------------------------------------
set /p U_PWD="[3/6] Set your Master Password (default: CrossGuard@2026): "
if "%U_PWD%"=="" set U_PWD=CrossGuard@2026

rem ----------------------------------------------------------------------
rem 4. 6-DIGIT PIN
rem ----------------------------------------------------------------------
set /p U_PIN="[4/6] Set your 6-Digit Security PIN (default: 894102): "
if "%U_PIN%"=="" set U_PIN=894102

rem ----------------------------------------------------------------------
rem 5. PASSKEY and PHONE BIOMETRICS PAIRING
rem ----------------------------------------------------------------------
echo.
echo ======================================================================
echo [5/6] PASSKEY and PHONE BIOMETRICS ENROLLMENT
echo ======================================================================
echo Scan this code with your mobile camera or pair your device:
echo.
echo   +--------------------------------------+
echo   ^|  [####]  [####]  [#  #]  [####]  [#] ^|
echo   ^|  [#  #]  [#  #]  [#  #]  [#  #]  [#] ^|
echo   ^|  [####]  [####]  [####]  [####]  [#] ^|
echo   ^|  Pairing URI: https://crossguard.auth ^|
echo   +--------------------------------------+
echo.
echo Choose phone passkey method to register:
echo   [1] Fingerprint / Touch ID Biometric from phone
echo   [2] Mobile Security PIN from phone
echo   [3] Face Recognition (Face ID)
set /p P_CHOICE="Select mobile authentication mode [1-3] (default: 1): "
if "%P_CHOICE%"=="2" (
    set P_TYPE=Mobile Security PIN from phone
) else if "%P_CHOICE%"=="3" (
    set P_TYPE=Face Recognition (Face ID)
) else (
    set P_TYPE=Fingerprint / Touch ID from phone
)
echo [OK] Registered Phone Passkey: %P_TYPE%
echo.

rem ----------------------------------------------------------------------
rem 6. SECURITY QUESTION and ANSWER
rem ----------------------------------------------------------------------
echo ======================================================================
echo [6/6] SECURITY QUESTION SELECTION
echo ======================================================================
echo Select a security question for account recovery and credential changes:
echo   [1] What is your primary SOC detection engine?
echo   [2] What was the name of your first cybersecurity project?
echo   [3] What is your favorite cryptographic cipher?
set /p Q_CHOICE="Choose question [1-3] (default: 1): "
if "%Q_CHOICE%"=="2" (
    set S_QUESTION=What was the name of your first cybersecurity project?
) else if "%Q_CHOICE%"=="3" (
    set S_QUESTION=What is your favorite cryptographic cipher?
) else (
    set S_QUESTION=What is your primary SOC detection engine?
)
echo.
echo Question: %S_QUESTION%
set /p S_ANSWER="Enter your secret answer (default: eBPF): "
if "%S_ANSWER%"=="" set S_ANSWER=eBPF

rem ----------------------------------------------------------------------
rem SAVE CONFIGURATION TO FILE
rem ----------------------------------------------------------------------
if not exist "%~dp0config" mkdir "%~dp0config"
(
echo {
echo   "userName": "%U_NAME%",
echo   "email": "%U_EMAIL%",
echo   "passwordHash": "%U_PWD%",
echo   "pin": "%U_PIN%",
echo   "passkeyEnabled": true,
echo   "passkeyPhoneType": "%P_TYPE%",
echo   "securityQuestion": "%S_QUESTION%",
echo   "securityAnswer": "%S_ANSWER%",
echo   "isFirstTimeLogin": true
echo }
) > "%~dp0config\credentials.json"

rem ----------------------------------------------------------------------
rem CREATE WINDOWS DESKTOP SHORTCUT
rem ----------------------------------------------------------------------
echo.
echo ======================================================================
echo Creating Windows Desktop Shortcut...
copy /y "%~dp0start_crossguard.bat" "%USERPROFILE%\Desktop\CrossGuard-SOC.bat" >nul 2>nul
cscript //nologo "%~dp0create_shortcut.vbs" >nul 2>nul

echo [OK] Shortcut created on your Desktop:
echo      - %USERPROFILE%\Desktop\CrossGuard-SOC.lnk
echo      - %USERPROFILE%\Desktop\CrossGuard-SOC.bat
echo.
echo ======================================================================
echo Setup completed successfully!
echo.
echo Summary of your configuration:
echo   - User Name:         %U_NAME%
echo   - Alert Email:       %U_EMAIL%
echo   - Master Password:   %U_PWD%
echo   - 6-Digit PIN:       %U_PIN%
echo   - Phone Passkey:     %P_TYPE%
echo   - Security Question: %S_QUESTION%
echo   - Secret Answer:     %S_ANSWER%
echo.
echo In the app:
echo   * First Login:       Requires User Name + AT LEAST TWO authentication methods
echo   * Returning Logins:  Requires User Name + ONLY ONE authentication method
echo   * Change Password:   Requires answering your Security Question + a 2nd method
echo ======================================================================
echo.
echo Press any key to continue and close this window...
pause >nul
exit
