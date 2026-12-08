# CrossGuard — Kali Linux Installation & Deployment Guide

This guide details the deployment process for CrossGuard on Kali Linux (2023.x / 2024.x, Rolling, Debian-based).

---

## 1. System Requirements & Architecture

CrossGuard on Kali Linux functions as a high-performance network security monitoring platform leveraging raw socket capture (`AF_PACKET`) and Scapy.

### Hardware Prerequisites
- **CPU**: Dual-core x86_64 or ARM64 (Raspberry Pi 4/5 or Kali ARM).
- **RAM**: Minimum 2 GB (4 GB recommended).
- **Disk**: 1 GB available storage.

### Software Prerequisites
- **Kali Linux**: 2023.x+ (Rolling release recommended).
- **Kernel**: Linux 5.15+ or 6.x.
- **Python**: 3.10, 3.11, or 3.12 (`python3`, `python3-venv`, `python3-pip`).
- **Node.js**: v18.x or v20.x LTS.
- **Packet Capture Libraries**: `libpcap-dev`, `tcpdump`, `libcap2-bin`.

---

## 2. Automated Installation

CrossGuard provides a dedicated shell installer `scripts/install-kali.sh` designed specifically for Kali Linux.

### Running the Installer

```bash
cd /path/to/crossGuard
chmod +x scripts/*.sh
./scripts/install-kali.sh
```

### What `install-kali.sh` Automates:
1. **Root / Privilege Verification**: Ensures execution under standard user with `sudo` capability.
2. **System Package Installation**: Runs `sudo apt-get update` and installs `python3`, `python3-venv`, `python3-pip`, `libpcap-dev`, `tcpdump`, `libcap2-bin`, `curl`, and `net-tools`.
3. **Node.js Setup**: Detects if Node.js is missing and configures NodeSource LTS repository.
4. **Isolated Python Virtual Environment**: Creates `venv/` to comply with PEP 668 ("externally-managed-environment" rule in Debian/Kali).
5. **Raw Socket Capability Grant (`setcap`)**:
   Instead of running the entire application (including web server and frontend) as `root`, the script grants Linux file capabilities to the virtualenv Python binary:
   ```bash
   sudo setcap cap_net_raw,cap_net_admin=eip $(readlink -f venv/bin/python3)
   ```
   This allows Scapy to bind to promiscuous interfaces without root escalation!
6. **Cryptographic Secret Generation**: Executes `generate_config.py` to create `.env` with a 384-bit cryptographic entropy token.
7. **Frontend Build**: Runs `npm install` and `npm run build`.
8. **Safe Database Provisioning**: Executes `scripts/init_db_safe.py` with pre-initialization backup to guarantee no existing SQLite records are corrupted or lost.

---

## 3. Manual Installation (Step-by-Step)

If you prefer installing components manually:

### Step 3.1: Install System Packages
```bash
sudo apt-get update
sudo apt-get install -y python3 python3-venv python3-pip libpcap-dev tcpdump libcap2-bin curl
```

### Step 3.2: Create Virtual Environment & Install Python Packages
```bash
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

### Step 3.3: Set Linux Capabilities for Non-Root Capture
```bash
sudo setcap cap_net_raw,cap_net_admin=eip $(readlink -f venv/bin/python3)
```

### Step 3.4: Generate Configuration & Safe DB Setup
```bash
python scripts/generate_config.py
python scripts/init_db_safe.py
```

### Step 3.5: Install Node.js & Build Frontend
```bash
# If Node.js is not installed:
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# Build frontend:
npm install
npm run build
```

---

## 4. Starting and Stopping CrossGuard

Service scripts manage background execution with PID tracking in `.run/`:

### Starting Services
```bash
./scripts/start-linux.sh
```
*Output will display:*
```text
[OK] Backend started on http://127.0.0.1:8000 (PID: xxxxx)
[OK] Frontend started on http://localhost:5173 (PID: yyyyy)
```

### Stopping Services
```bash
./scripts/stop-linux.sh
```

---

## 5. Health Checks and Diagnostics

To audit service status, capture permissions, and network interface availability:
```bash
./scripts/health-check.sh
```

---

## 6. Kali-Specific Troubleshooting

### Issue 1: "Permission Denied when opening AF_PACKET socket"
- **Cause**: Linux capability was not set or virtual environment binary path changed.
- **Fix**: Re-apply capability:
  ```bash
  sudo setcap cap_net_raw,cap_net_admin=eip $(readlink -f venv/bin/python3)
  ```

### Issue 2: Monitor Mode Interfaces (`wlan0mon`)
- If using Kali for Wi-Fi packet monitoring, set the interface to monitor mode with airmon-ng first:
  ```bash
  sudo airmon-ng start wlan0
  ```
  CrossGuard's interface discovery (`/api/monitoring/interfaces`) will detect `wlan0mon` and allow selecting it in the UI.

### Issue 3: PEP 668 Pip Error
- **Cause**: Installing packages globally with `pip install` on Debian/Kali triggers `error: externally-managed-environment`.
- **Fix**: Always activate the virtualenv (`source venv/bin/activate`) before running `pip`.

