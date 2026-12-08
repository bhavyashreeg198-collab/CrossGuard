# =============================================================================
# CrossGuard — Service Shutdown Script for Windows 10 / 11
# =============================================================================
# Gracefully terminates the FastAPI backend and Vite frontend processes.
# =============================================================================

[CmdletBinding()]
param(
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 8443,
    [int]$AltFrontendPort = 5173
)

$ErrorActionPreference = "SilentlyContinue"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$runDir = Join-Path $RepoRoot ".run"

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  CROSSGUARD SOC PLATFORM — SHUTTING DOWN SERVICES               " -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan

# 1. Stop Frontend by PID
$frontendPidFile = Join-Path $runDir "frontend.pid"
if (Test-Path $frontendPidFile) {
    $fPid = (Get-Content $frontendPidFile).Trim()
    if ($fPid) {
        Write-Host "[*] Terminating frontend process (PID: $fPid)..." -ForegroundColor White
        Stop-Process -Id $fPid -Force -ErrorAction SilentlyContinue
    }
    Remove-Item $frontendPidFile -Force -ErrorAction SilentlyContinue
}

# 2. Stop Backend by PID
$backendPidFile = Join-Path $runDir "backend.pid"
if (Test-Path $backendPidFile) {
    $bPid = (Get-Content $backendPidFile).Trim()
    if ($bPid) {
        Write-Host "[*] Terminating backend process (PID: $bPid)..." -ForegroundColor White
        Stop-Process -Id $bPid -Force -ErrorAction SilentlyContinue
    }
    Remove-Item $backendPidFile -Force -ErrorAction SilentlyContinue
}

# 3. Clean up any remaining listener on BackendPort and FrontendPorts (8443 and 5173)
$targetPorts = @($BackendPort, $FrontendPort, $AltFrontendPort)
foreach ($port in $targetPorts) {
    $connections = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue
    if ($connections) {
        foreach ($conn in $connections) {
            if ($conn.OwningProcess -gt 0) {
                Write-Host "[*] Releasing port $port by stopping PID: $($conn.OwningProcess)..." -ForegroundColor White
                Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

Write-Host "[+] All CrossGuard services stopped successfully." -ForegroundColor Green
Write-Host "=================================================================" -ForegroundColor Cyan

