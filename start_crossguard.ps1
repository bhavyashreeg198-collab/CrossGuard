# CrossGuard SOC Platform - PowerShell App Launcher
Write-Host "======================================================================" -ForegroundColor Cyan
Write-Host "   CROSSGUARD -- Starting SOC Platform Services...                    " -ForegroundColor Green
Write-Host "======================================================================" -ForegroundColor Cyan
& cmd.exe /c "`"$PSScriptRoot\start_crossguard.bat`""
