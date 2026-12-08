# CrossGuard — Windows 10/11 Installation & Deployment Guide

This guide details the complete deployment lifecycle for CrossGuard on Microsoft Windows 10 and 11 (64-bit).

---

## 1. System Requirements & Architecture

CrossGuard on Windows consists of:
- **Backend Service**: FastAPI, Uvicorn, SQLAlchemy (SQLite), and Scapy packet capture.
- **Frontend SOC UI**: React 19, Vite, Tailwind CSS v4.
- **Packet Driver**: Npcap (OEM or Free Edition) providing NDIS 6 light-weight filter capture.

### Hardware Prerequisites
- **CPU**: 2+ physical cores ($x86\_64$).
- **RAM**: Minimum 4 GB (8 GB recommended for sustained $100\text{k}+$ flow tracking).
- **Disk**: 500 MB free space.
- **OS**: Windows 10 (Version 1903+) or Windows 11.

### Software Prerequisites
1. **Python 3.10+**:
   - Download from [python.org](https://www.python.org/downloads/windows/).
   - Ensure **"Add python.exe to PATH"** is checked during installation.
2. **Node.js (LTS v18+ or v20+) & npm**:
   - Download from [nodejs.org](https://nodejs.org/).
3. **Npcap Driver (Required for Live Packet Capture)**:
   - Download installer from [npcap.com](https://npcap.com/#download).
   - In installer options, ensure:
     - **"Support loopback traffic (`NPF_Loopback`)"** is checked.
     - Select **"Install Npcap in WinPcap API-compatible Mode"**.
     - If non-admin users must capture packets, select **"Allow non-Admin users to capture packets"** (adds permissions to `npcap-users` group).

---

## 2. Automated Installation

CrossGuard provides a fully automated PowerShell installation script that performs system checks, dependency setup, cryptographically secure configuration generation, and safe database initialization.

### Running the Installer

Open an **Elevated PowerShell** prompt (Right-click PowerShell $\rightarrow$ *Run as Administrator*):

```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope Process
cd "C:\path\to\crossGuard"
.\scripts\install-windows.ps1
```

### What `install-windows.ps1` Performs:
1. **Prerequisite Verification**: Checks Python version ($\ge 3.10$), Node.js, and npm.
2. **Npcap Subsystem Audit**: Verifies Npcap DLLs (`wpcap.dll`, `Packet.dll`) in `System32\Npcap` and tests live device enumeration via Scapy. Warns if administrator elevation or driver installation is missing.
3. **Environment Security**: Runs `scripts/generate_config.py` to create `.env` with a 48-byte URL-safe cryptographic token (`secrets.token_urlsafe(48)`), setting secure default origins and strict security settings.
4. **Python Dependencies**: Installs packages listed in `backend/requirements.txt` (FastAPI, Uvicorn, Scapy, NumPy, SQLAlchemy, PyJWT, Cryptography, etc.).
5. **Frontend Dependencies**: Executes `npm install` for React 19 and Vite.
6. **Safe Database Provisioning**: Runs `scripts/init_db_safe.py` to create or verify schema tables without deleting or overwriting any existing production records or default admin accounts.
7. **Diagnostic Verification**: Runs interface discovery verification to ensure packet capture bindings work.

---

## 3. Manual Installation (Step-by-Step)

If you prefer installing components manually without the automated script:

### Step 3.1: Python Environment & Dependencies
```powershell
python -m pip install --upgrade pip
pip install -r backend\requirements.txt
```

### Step 3.2: Environment Configuration
Generate a cryptographically secure `.env` file:
```powershell
python scripts\generate_config.py
```
Or copy `.env.example` to `.env` and manually set a 64+ character `JWT_SECRET_KEY`:
```powershell
Copy-Item .env.example .env
```

### Step 3.3: Frontend Dependencies & Production Build
```powershell
npm install
npm run build
```

### Step 3.4: Safe Database Initialization
```powershell
python scripts\init_db_safe.py
```

---

## 4. Starting and Stopping CrossGuard

CrossGuard includes robust service management scripts that track Process IDs in `.run/` and prevent orphaned background tasks.

### Starting Services
In PowerShell (as Administrator for live packet capture):
```powershell
.\scripts\start-windows.ps1
```
*Output will display:*
```text
[OK] Backend started on http://127.0.0.1:8000 (PID: xxxx)
[OK] Frontend started on http://localhost:5173 (PID: yyyy)
[INFO] Open http://localhost:5173 in your browser to access the CrossGuard SOC.
```

### Stopping Services
To cleanly shut down Uvicorn and Vite processes:
```powershell
.\scripts\stop-windows.ps1
```
The script gracefully terminates tracked PIDs and verifies port 8000 and 5173 are released.

---

## 5. Health Checks and Diagnostics

To verify system operational health, run:
```powershell
.\scripts\health-check.ps1
```

This queries:
- `http://127.0.0.1:8000/api/system/health`: Reports backend uptime, memory usage, database status, and capture worker state.
- `http://127.0.0.1:8000/api/monitoring/diagnostics`: Reports Scapy driver status, discovered network interfaces, and permission capability.

---

## 6. Windows-Specific Troubleshooting

### Issue 1: "Npcap is not installed or packet capture permissions are denied"
- **Cause**: Npcap is missing or installed with restricted administrative access.
- **Fix**: Re-run the Npcap installer from `npcap.com`. Ensure "WinPcap API-compatible Mode" is checked. Either launch PowerShell as Administrator, or add your Windows user account to the `npcap-users` local group.

### Issue 2: Execution Policy Error running `.ps1`
- **Cause**: PowerShell script execution is restricted by default.
- **Fix**: Run:
  ```powershell
  Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope Process
  ```

### Issue 3: Port 8000 or 5173 in Use
- **Cause**: An orphaned Uvicorn or Vite process is occupying the port.
- **Fix**: Run `.\scripts\stop-windows.ps1` which finds and terminates any process bound to port 8000 or 5173.

### Issue 4: Vite Dev Server vs Production Build
- To run Vite from the production build without Node dev server, install a lightweight static file server or rely on Uvicorn mounting `dist/` if configured:
  ```powershell
  npx serve -s dist -l 5173
  ```

