# =============================================================================
# CrossGuard — Production Installation & Setup Script for Windows 10 / 11
# =============================================================================
# Automated installer for CrossGuard SOC Platform.
# Verifies prerequisites, installs dependencies, configures Npcap, generates
# secure configuration, and initializes database with zero data loss.
# =============================================================================

[CmdletBinding()]
param(
    [switch]$SkipNpmBuild = $false,
    [switch]$ForceConfig = $false
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  CROSSGUARD SOC PLATFORM — WINDOWS INSTALLATION WIZARD          " -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "[*] Repository Root: $RepoRoot" -ForegroundColor Gray

# -----------------------------------------------------------------------------
# 1. Administrator Rights Check
# -----------------------------------------------------------------------------
$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if ($IsAdmin) {
    Write-Host "[+] Running with Administrator privileges." -ForegroundColor Green
} else {
    Write-Host "[!] Notice: Not running as Administrator." -ForegroundColor Yellow
    Write-Host "    If Npcap was installed with 'Admin-only Mode', packet capture will require" -ForegroundColor Yellow
    Write-Host "    launching PowerShell as Administrator or adding your user to 'npcap-users'." -ForegroundColor Yellow
}

# -----------------------------------------------------------------------------
# 2. Check Python Prerequisites (Python >= 3.10)
# -----------------------------------------------------------------------------
Write-Host "`n[*] Step 1: Checking Python environment..." -ForegroundColor White
try {
    $pythonCmd = Get-Command python -ErrorAction Stop
    $pyVerStr = & python -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}')"
    $pyMajor = & python -c "import sys; print(sys.version_info.major)"
    $pyMinor = & python -c "import sys; print(sys.version_info.minor)"

    if ([int]$pyMajor -lt 3 -or ([int]$pyMajor -eq 3 -and [int]$pyMinor -lt 10)) {
        Write-Error "Python 3.10 or higher is required. Found Python $pyVerStr."
        exit 1
    }
    Write-Host "[+] Python version verified: $pyVerStr (Path: $($pythonCmd.Source))" -ForegroundColor Green
} catch {
    Write-Error "Python is not installed or not in system PATH. Please install Python 3.10+ from python.org and check 'Add python.exe to PATH'."
    exit 1
}

# -----------------------------------------------------------------------------
# 3. Check Node.js and npm Prerequisites
# -----------------------------------------------------------------------------
Write-Host "`n[*] Step 2: Checking Node.js and npm..." -ForegroundColor White
try {
    $nodeCmd = Get-Command node -ErrorAction Stop
    $nodeVer = (& node -v).Trim()
    $npmCmd = Get-Command npm -ErrorAction Stop
    $npmVer = (& npm -v).Trim()
    Write-Host "[+] Node.js verified: $nodeVer (Path: $($nodeCmd.Source))" -ForegroundColor Green
    Write-Host "[+] npm verified:     $npmVer (Path: $($npmCmd.Source))" -ForegroundColor Green
} catch {
    Write-Error "Node.js and npm are required for the React 19 SOC Console. Please install Node.js 18+ from nodejs.org."
    exit 1
}

# -----------------------------------------------------------------------------
# 4. Check Npcap Packet Capture Driver
# -----------------------------------------------------------------------------
Write-Host "`n[*] Step 3: Checking Npcap packet capture driver..." -ForegroundColor White
$npcapSys32 = Join-Path $env:SystemRoot "System32\Npcap\wpcap.dll"
$winpcapSys32 = Join-Path $env:SystemRoot "System32\wpcap.dll"
$hasNpcap = (Test-Path $npcapSys32) -or (Test-Path $winpcapSys32)

if ($hasNpcap) {
    Write-Host "[+] Npcap / WinPcap driver detected." -ForegroundColor Green
} else {
    Write-Host "[WARNING] Npcap driver was NOT found in System32!" -ForegroundColor Red
    Write-Host "          Live packet capture will be unavailable until Npcap is installed." -ForegroundColor Yellow
    Write-Host "          Download installer: https://npcap.com/#download" -ForegroundColor Yellow
    Write-Host "          Recommended installation options:" -ForegroundColor Yellow
    Write-Host "          - Check 'Install Npcap in WinPcap API-compatible Mode'" -ForegroundColor Yellow
    Write-Host "          - Check 'Support loopback traffic (Npcap Loopback Adapter)'" -ForegroundColor Yellow
}

# -----------------------------------------------------------------------------
# 5. Install Backend Python Dependencies
# -----------------------------------------------------------------------------
Write-Host "`n[*] Step 4: Installing Python dependencies from backend/requirements.txt..." -ForegroundColor White
Set-Location $RepoRoot
& python -m pip install --upgrade pip --quiet
& python -m pip install -r backend/requirements.txt
if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to install Python dependencies. Please verify network access and permissions."
    exit 1
}
Write-Host "[+] Python dependencies installed successfully." -ForegroundColor Green

# -----------------------------------------------------------------------------
# 6. Install Frontend Node.js Dependencies
# -----------------------------------------------------------------------------
Write-Host "`n[*] Step 5: Installing frontend dependencies..." -ForegroundColor White
& npm install
if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to install Node.js dependencies via npm."
    exit 1
}
Write-Host "[+] Frontend dependencies installed successfully." -ForegroundColor Green

# -----------------------------------------------------------------------------
# 7. Generate Secure Configuration (.env)
# -----------------------------------------------------------------------------
Write-Host "`n[*] Step 6: Generating secure environment configuration..." -ForegroundColor White
if ($ForceConfig) {
    & python scripts/generate_config.py --force
} else {
    & python scripts/generate_config.py
}

# -----------------------------------------------------------------------------
# 8. Initialize SQLite Database Safely
# -----------------------------------------------------------------------------
Write-Host "`n[*] Step 7: Initializing database schema safely (preserving records)..." -ForegroundColor White
& python scripts/init_db_safe.py
if ($LASTEXITCODE -ne 0) {
    Write-Error "Database initialization failed."
    exit 1
}

# -----------------------------------------------------------------------------
# 9. Build Frontend Production Bundle (Optional)
# -----------------------------------------------------------------------------
if (-not $SkipNpmBuild) {
    Write-Host "`n[*] Step 8: Compiling frontend production bundle with Vite..." -ForegroundColor White
    & npm run build
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Frontend production build had warnings or non-zero code. Dev server can still be used."
    } else {
        Write-Host "[+] Frontend build completed successfully." -ForegroundColor Green
    }
}

# -----------------------------------------------------------------------------
# 10. Run Self-Test & Diagnostics
# -----------------------------------------------------------------------------
Write-Host "`n[*] Step 9: Running internal hardware diagnostic check..." -ForegroundColor White
& python -c "from backend.collectors.interface_discovery import check_packet_capture_driver, get_network_interfaces; diag = check_packet_capture_driver(); ifaces = get_network_interfaces(); print(f'Driver: {diag.driver_type.upper()} | Interfaces Mapped: {len(ifaces)} | Capture Rights: {diag.has_capture_permission}')"

Write-Host "`n=================================================================" -ForegroundColor Cyan
Write-Host "  CROSSGUARD WINDOWS INSTALLATION COMPLETE!                      " -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "To start the platform services, run:" -ForegroundColor White
Write-Host "  .\scripts\start-windows.ps1" -ForegroundColor Yellow
Write-Host "To stop the platform services, run:" -ForegroundColor White
Write-Host "  .\scripts\stop-windows.ps1" -ForegroundColor Yellow
Write-Host "To check service health, run:" -ForegroundColor White
Write-Host "  .\scripts\health-check.ps1" -ForegroundColor Yellow
Write-Host "=================================================================" -ForegroundColor Cyan

