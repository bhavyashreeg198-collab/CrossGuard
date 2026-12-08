# =============================================================================
# CrossGuard — Service Health Probe Utility (Windows)
# =============================================================================

[CmdletBinding()]
param(
    [string]$TargetHost = "127.0.0.1",
    [int]$TargetPort = 8000
)

$ErrorActionPreference = "SilentlyContinue"

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  CROSSGUARD PLATFORM HEALTH CHECK                               " -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

$healthUrl = "http://${TargetHost}:${TargetPort}/api/system/health"
$diagUrl = "http://${TargetHost}:${TargetPort}/api/monitoring/diagnostics"

Write-Host "[*] Probing health endpoint: $healthUrl..." -ForegroundColor White
try {
    $health = Invoke-RestMethod -Uri $healthUrl -Method Get -TimeoutSec 3 -ErrorAction Stop
    Write-Host "[+] Backend Status:   $($health.status.ToUpper())" -ForegroundColor Green
    Write-Host "[*] Platform Name:    $($health.platform)" -ForegroundColor White
    Write-Host "[*] System CPU:       $($health.system.cpu_percent)%" -ForegroundColor White
    Write-Host "[*] Memory Used:      $($health.system.memory_used_mb) MB ($($health.system.memory_percent)%)" -ForegroundColor White
    Write-Host "[*] Disk Usage:       $($health.system.disk_percent)%" -ForegroundColor White
    Write-Host "[*] Database Records: events=$($health.database.events_count), stories=$($health.database.stories_count)" -ForegroundColor White
} catch {
    Write-Host "[-] Failed to connect to backend on http://${TargetHost}:${TargetPort}." -ForegroundColor Red
    Write-Host "    Make sure services are started using .\scripts\start-windows.ps1" -ForegroundColor Yellow
    exit 1
}

Write-Host "`n[*] Probing packet capture driver diagnostics..." -ForegroundColor White
try {
    $diag = Invoke-RestMethod -Uri $diagUrl -Method Get -TimeoutSec 3 -ErrorAction Stop
    Write-Host "[+] Driver Type:      $($diag.driver_type.ToUpper())" -ForegroundColor Green
    Write-Host "[+] Driver Installed: $($diag.driver_installed)" -ForegroundColor Green
    Write-Host "[+] Capture Allowed:  $($diag.has_capture_permission)" -ForegroundColor Green
    Write-Host "[*] Diagnostics Note: $($diag.status_summary)" -ForegroundColor Gray
} catch {
    Write-Host "[!] Note: Driver diagnostics requires authentication or capture service is initializing." -ForegroundColor Yellow
}

Write-Host "=================================================================" -ForegroundColor Cyan

