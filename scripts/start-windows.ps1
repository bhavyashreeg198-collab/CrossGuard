[CmdletBinding()]
param(
    [int]$BackendPort = 8000,
    [string]$BackendHost = "127.0.0.1",
    [int]$FrontendPort = 8443,
    [switch]$BackendOnly
)

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir

Set-Location $RepoRoot

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "CROSSGUARD SOC PLATFORM - STARTING SERVICES" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan

$runDir = Join-Path $RepoRoot ".run"

New-Item -ItemType Directory -Force -Path $runDir | Out-Null

$existingBackend = Get-NetTCPConnection -LocalPort $BackendPort -State Listen -ErrorAction SilentlyContinue

if ($existingBackend) {
    Write-Warning "Backend port $BackendPort is already occupied."
    Write-Warning "Check whether CrossGuard is already running before continuing."
    exit 1
}

Write-Host "Step 1: Starting FastAPI backend..." -ForegroundColor White

$backendProcess = Start-Process `
    -FilePath "python" `
    -ArgumentList @(
        "-m",
        "uvicorn",
        "backend.main:app",
        "--host",
        $BackendHost,
        "--port",
        "$BackendPort"
    ) `
    -WorkingDirectory $RepoRoot `
    -PassThru `
    -WindowStyle Minimized

$backendProcess.Id | Out-File (Join-Path $runDir "backend.pid") -Force

Write-Host "Backend process PID: $($backendProcess.Id)" -ForegroundColor Green

Write-Host "Step 2: Waiting for backend port..." -ForegroundColor White

$ready = $false
$retries = 30

while ($retries -gt 0 -and -not $ready) {
    Start-Sleep -Seconds 1

    $listener = Get-NetTCPConnection `
        -LocalPort $BackendPort `
        -State Listen `
        -ErrorAction SilentlyContinue

    if ($listener) {
        $ready = $true
    }

    $retries--
}

if (-not $ready) {
    throw "Backend did not open port $BackendPort. Inspect backend logs."
}

Write-Host "Backend is LISTENING on port $BackendPort." -ForegroundColor Green
Write-Host "Authentication-protected health endpoint will be checked after login." -ForegroundColor Yellow
if (-not $BackendOnly) {

    Write-Host "Step 3: Starting Vite frontend..." -ForegroundColor White

    $frontendProcess = Start-Process `
        -FilePath "cmd.exe" `
        -ArgumentList "/c", "npm run dev" `
        -WorkingDirectory $RepoRoot `
        -PassThru `
        -WindowStyle Minimized

    $frontendProcess.Id | Out-File (Join-Path $runDir "frontend.pid") -Force

    Write-Host "Frontend process PID: $($frontendProcess.Id)" -ForegroundColor Green
}

Write-Host ""
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "CROSSGUARD STARTUP FINISHED" -ForegroundColor Green
Write-Host "==============================================" -ForegroundColor Cyan

Write-Host "Backend: http://${BackendHost}:${BackendPort}"
Write-Host "API Docs: http://${BackendHost}:${BackendPort}/docs"
Write-Host "Frontend: http://localhost:${FrontendPort}"
Write-Host "Stop: .\scripts\stop-windows.ps1"
