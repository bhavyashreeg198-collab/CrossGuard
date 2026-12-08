# CrossGuard — Ubuntu Linux Installation & Deployment Guide

This guide details the deployment of CrossGuard on Ubuntu Server and Desktop (20.04 LTS, 22.04 LTS, and 24.04 LTS).

---

## 1. System Requirements & Architecture

CrossGuard on Ubuntu provides enterprise network traffic analysis and signature-based intrusion detection with zero external cloud dependencies.

### Hardware Prerequisites
- **CPU**: 2+ vCPUs ($x86\_64$).
- **RAM**: Minimum 2 GB (4–8 GB recommended for enterprise network taps or SPAN ports).
- **Disk**: 1 GB free space.

### Software Prerequisites
- **Ubuntu**: 20.04 LTS, 22.04 LTS, or 24.04 LTS.
- **Python**: 3.10+ (standard in Ubuntu 22.04 and 24.04).
- **Node.js**: v18.x or v20.x LTS.
- **Packet Capture Libraries**: `libpcap-dev`, `libcap2-bin`, `tcpdump`.

---

## 2. Automated Installation

CrossGuard includes `scripts/install-ubuntu.sh` which handles all system package provisioning, non-root capability configuration, secure secret generation, and safe database migration.

### Running the Installer

```bash
cd /path/to/crossGuard
chmod +x scripts/*.sh
./scripts/install-ubuntu.sh
```

### Script Execution Sequence:
1. **Dependency Audit**: Verifies `curl`, `sudo`, and core system packages.
2. **System Dependencies**: Installs `python3-venv`, `python3-pip`, `libpcap-dev`, `tcpdump`, and `libcap2-bin`.
3. **Node.js & npm**: Checks Node.js version; if $< 18$, configures NodeSource LTS repository.
4. **Python Virtual Environment (`venv`)**: Creates an isolated environment to adhere to Ubuntu's default Python packaging guidelines.
5. **Least Privilege Security Configuration (`setcap`)**:
   Executes:
   ```bash
   sudo setcap cap_net_raw,cap_net_admin=eip $(readlink -f venv/bin/python3)
   ```
   This restricts raw socket permissions strictly to the Python interpreter executing packet captures, keeping the rest of the host secure.
6. **Configuration**: Automatically runs `generate_config.py` to create `.env` with a unique 384-bit secret.
7. **Frontend Build**: Runs `npm install` and `npm run build`.
8. **Safe Database Initialization**: Runs `scripts/init_db_safe.py` with automatic pre-migration backup.

---

## 3. Manual Installation (Step-by-Step)

### Step 3.1: Install Apt Packages
```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip libpcap-dev tcpdump libcap2-bin curl
```

### Step 3.2: Set Up Python Virtual Environment
```bash
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

### Step 3.3: Set Linux Network Capabilities
```bash
sudo setcap cap_net_raw,cap_net_admin=eip $(readlink -f venv/bin/python3)
```

### Step 3.4: Configure Environment & Database
```bash
python scripts/generate_config.py
python scripts/init_db_safe.py
```

### Step 3.5: Install Node.js & Compile Frontend
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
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
*Output:*
```text
[OK] Backend started on http://127.0.0.1:8000 (PID: xxxxx)
[OK] Frontend started on http://localhost:5173 (PID: yyyyy)
```

### Stopping Services
```bash
./scripts/stop-linux.sh
```

---

## 5. Systemd Service Deployment (Optional for Production Servers)

For production deployments on Ubuntu Server, CrossGuard can be managed as a systemd service.

Create `/etc/systemd/system/crossguard.service`:
```ini
[Unit]
Description=CrossGuard SOC Backend & Capture Engine
After=network.target

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/path/to/crossGuard
ExecStart=/path/to/crossGuard/venv/bin/uvicorn backend.main:app --host 0.0.0.0 --port 8000
Restart=on-failure
RestartSec=5
AmbientCapabilities=CAP_NET_RAW CAP_NET_ADMIN

[Install]
WantedBy=multi-user.target
```

Enable and start the service:
```bash
sudo systemctl daemon-reload
sudo systemctl enable crossguard
sudo systemctl start crossguard
```

---

## 6. Health Checks and Diagnostics

Run the integrated health check utility:
```bash
./scripts/health-check.sh
```

---

## 7. Ubuntu-Specific Troubleshooting

### Issue 1: AppArmor or SELinux Blocking Raw Sockets
- If AppArmor restricts network sniffing on newer Ubuntu kernels:
  ```bash
  sudo aa-status
  ```
  Ensure standard user profile allows `cap_net_raw`.

### Issue 2: Binding to Port 80 / 443
- CrossGuard default backend port is 8000 and frontend is 5173. For production access on port 80/443, use Nginx as a reverse proxy:
  ```nginx
  location / {
      proxy_pass http://127.0.0.1:5173;
  }
  location /api/ {
      proxy_pass http://127.0.0.1:8000;
  }
  location /ws/ {
      proxy_pass http://127.0.0.1:8000;
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection "Upgrade";
  }
  ```

### Issue 3: Inactivity on Promiscuous Mode Interfaces
- Ensure promiscuous mode is enabled on the monitoring interface:
  ```bash
  sudo ip link set eth1 promisc on
  ```

