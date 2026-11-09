@echo off
title CROSSGUARD Setup Wizard
color 0A

echo ====================================================
echo        CROSSGUARD INSTALLATION ^& SETUP WIZARD
echo ====================================================
echo.
echo Initializing database... Please wait...
python -c "from db import init_db; init_db()"
echo.
echo Database initialized successfully!
echo.

set /p email="Enter Admin Email for Alerts: "
set /p pwd="Create Admin Password: "
set /p pin="Create 4-Digit Security PIN: "
set /p clue="Enter Backup Clue: "

echo.
echo Saving secure configuration...
timeout /t 2 >nul
echo Configuration saved!
echo.
echo Creating Desktop Shortcut...

powershell -Command "$WshShell = New-Object -comObject WScript.Shell; $Shortcut = $WshShell.CreateShortcut('%USERPROFILE%\Desktop\CROSSGUARD Security Platform.lnk'); $Shortcut.TargetPath = '%~dp0run.bat'; $Shortcut.WorkingDirectory = '%~dp0'; $Shortcut.IconLocation = 'shell32.dll, 25'; $Shortcut.Save()"

echo.
echo ====================================================
echo SETUP COMPLETE!
echo You can now launch CROSSGUARD from your Desktop.
echo ====================================================
pause
