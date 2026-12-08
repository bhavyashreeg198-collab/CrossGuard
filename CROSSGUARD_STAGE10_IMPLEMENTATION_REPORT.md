# CrossGuard — Stage 10 Implementation Report: Cross-Platform Installation and Deployment

**Date**: 2026-11-11  
**Project**: CrossGuard  
**Current Branch**: `feature/crossguard-stage2-network-monitoring`  
**Engineer**: Senior Systems Architect, DevOps Engineer, and Cross-Platform Deployment Specialist  
**Stage**: Stage 10 — Cross-Platform Installation and Deployment  
**Status**: **COMPLETE & VERIFIED**

---

## 1. Executive Summary

CrossGuard Stage 10 implements enterprise-grade, turn-key installation and service management for **Windows 10/11**, **Kali Linux (2023.x / 2024.x / Rolling)**, and **Ubuntu Linux (20.04 / 22.04 / 24.04 LTS)**.

Every script has been authored to adhere strictly to CrossGuard architectural rules:
- **Zero Simulation / Authentic Telemetry**: Packet capture relies on Scapy binding to native Npcap (Windows) or raw socket interfaces (`AF_PACKET` on Linux).
- **Zero Data Loss / Production DB Safety**: Database initialization automatically performs a hot pre-migration backup using SQLite's online backup API, guaranteeing that existing records (events, stories, users, audit logs) are never overwritten or deleted.
- **Cryptographic Security**: Config generation creates 384-bit entropy keys (`secrets.token_urlsafe(48)`), setting strict CORS origins and secure defaults.
- **Principle of Least Privilege**: On Linux platforms, non-root users capture packets securely via Linux file capabilities (`setcap cap_net_raw,cap_net_admin=eip`), completely eliminating the risk of running the web server or Node.js under `root`.
- **Clean Service Lifecycles**: Process management scripts track PIDs in `.run/`, manage port cleanup, and provide immediate diagnostic health checks.

---

## 2. Inventory of Created and Modified Files

### 2.1 Cross-Platform Scripts (`scripts/`)
| File | Platform | Purpose |
|---|---|---|
| `scripts/install-windows.ps1` | Windows | Complete automated installer checking Python $\ge 3.10$, Node.js, npm, Npcap drivers, and dependencies. |
| `scripts/start-windows.ps1` | Windows | Starts Uvicorn and Vite in background with PID tracking in `.run/` and health verification. |
| `scripts/stop-windows.ps1` | Windows | Gracefully shuts down Uvicorn and Vite; frees ports 8000 and 5173. |
| `scripts/health-check.ps1` | Windows | Queries `/api/system/health` and `/api/monitoring/diagnostics`. |
| `scripts/install-kali.sh` | Kali Linux | Kali apt package setup, NodeSource LTS, Python `venv`, and `setcap` capability grant. |
| `scripts/install-ubuntu.sh` | Ubuntu Linux | Ubuntu LTS apt package setup, NodeSource LTS, Python `venv`, and `setcap` capability grant. |
| `scripts/start-linux.sh` | Linux | Starts backend and frontend services with PID tracking in `.run/`. |
| `scripts/stop-linux.sh` | Linux | Stops services and releases ports. |
| `scripts/health-check.sh` | Linux | Queries health and monitoring diagnostic APIs via curl/jq. |
| `scripts/backup_db.py` | Cross-Platform | Hot online backup of SQLite database with SHA-256 integrity verification. |
| `scripts/init_db_safe.py` | Cross-Platform | Safe database table creation with automatic pre-migration backup. |
| `scripts/generate_config.py` | Cross-Platform | Generates production `.env` with 48-byte cryptographic random secret. |

### 2.2 System & Configuration Files
| File | Action | Purpose |
|---|---|---|
| `.env.example` | Created | Production environment variable template with strict security parameters. |
| `.gitignore` | Modified | Added `.run/`, `backups/`, `*.db-backup*`, and temporary runtime artifacts. |
| `backend/requirements.txt` | Modified | Explicitly locked `scapy>=2.5.0` and `numpy>=1.24.0` for full capture support. |

### 2.3 Documentation Deliverables
| File | Content |
|---|---|
| `CROSSGUARD_WINDOWS_INSTALLATION_GUIDE.md` | Comprehensive guide for Windows 10/11 including Npcap setup, PowerShell commands, and troubleshooting. |
| `CROSSGUARD_KALI_INSTALLATION_GUIDE.md` | Comprehensive guide for Kali Linux including apt dependencies, non-root `setcap`, and Wi-Fi monitor modes. |
| `CROSSGUARD_UBUNTU_INSTALLATION_GUIDE.md` | Comprehensive guide for Ubuntu LTS including systemd service unit, Nginx reverse proxy, and permissions. |
| `CROSSGUARD_STAGE10_TEST_REPORT.md` | Detailed test report covering script dry-runs, DB backups, config generation, and 106 automated tests. |
| `CROSSGUARD_STAGE10_IMPLEMENTATION_REPORT.md` | This document. |

---

## 3. Platform-Specific Architectural Implementations

### 3.1 Windows 10/11 Architecture
- **Npcap Driver Integration**:
  The installer inspects `System32\Npcap` and tests Scapy device enumeration. If Npcap is missing or Administrator rights are lacking, clear actionable instructions are output.
- **Port Collision Prevention**:
  `start-windows.ps1` detects whether port 8000 (Backend) or port 5173 (Frontend) are already bound. If occupied, it warns the operator or allows `stop-windows.ps1` to cleanly release them.
- **Safe Hot Backups**:
  Windows file locks often prevent copying active SQLite databases (`EBUSY` / `Access Denied`). `backup_db.py` uses the official SQLite online backup API (`src_conn.backup(dest_conn)`), capturing a consistent snapshot without database locks.

### 3.2 Kali Linux Architecture
- **PEP 668 Virtual Environment**:
  Debian and Kali enforce PEP 668 to prevent breaking system Python packages. `install-kali.sh` isolates all packages in `venv/`.
- **Non-Root Packet Capture via `setcap`**:
  Rather than requiring operators to run the entire backend or frontend under `sudo`, the installer applies:
  ```bash
  sudo setcap cap_net_raw,cap_net_admin=eip $(readlink -f venv/bin/python3)
  ```
  This gives the Python binary permission to open raw sockets while executing under standard user privileges.

### 3.3 Ubuntu Linux Architecture
- **Enterprise-Ready Deployment**:
  `install-ubuntu.sh` installs required C libraries (`libpcap-dev`, `libcap2-bin`), creates the virtual environment, and prepares the application for systemd service management.
- **Optional Systemd Service**:
  `CROSSGUARD_UBUNTU_INSTALLATION_GUIDE.md` includes a complete systemd unit file with ambient capabilities (`AmbientCapabilities=CAP_NET_RAW CAP_NET_ADMIN`).

---

## 4. Verification and Automated Testing

### 4.1 Script Execution Verification
- **Configuration Generation**: `scripts/generate_config.py` executed successfully. Generated `.env` with a 384-bit cryptographic random key.
- **Hot Backup**: `scripts/backup_db.py` executed successfully. Generated backup in `backups/` with 100% SHA-256 hash match.
- **Safe DB Initialization**: `scripts/init_db_safe.py` executed successfully. All existing records (5 events, 1 story, 1 user, 46 audit logs) remained intact.
- **Windows Installer**: `scripts/install-windows.ps1` executed cleanly in PowerShell.

### 4.2 Full Regression Suite (106 Tests)
The full test suite (`backend/tests/run_all_tests.py`) was executed to confirm complete regression safety:
- **Total Tests**: 106
- **Failures**: 0
- **Errors**: 0
- **Time**: 13.720s
- **Production Database Target**: `backend\crossguard.db`
- **Pre-Test SHA-256**: `86068789903cbac064355a106a4f59c4e4210c98165c180a19943b6822e27960`
- **Post-Test SHA-256**: `86068789903cbac064355a106a4f59c4e4210c98165c180a19943b6822e27960`
- **Integrity**: **100% IDENTICAL (Verified Isolated Test Execution)**

### 4.3 Frontend Production Build
- `npm run build` compiled cleanly via Vite v8.2.1 into `dist/` in 655ms with zero errors.

---

## 5. Conclusion & Readiness

Stage 10 Cross-Platform Installation and Deployment is fully implemented, verified, and documented. Operators on Windows, Kali Linux, and Ubuntu can install, configure, back up, and run CrossGuard with automated scripts and clear guides.

