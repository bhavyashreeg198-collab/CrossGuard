# CrossGuard Linux & Kali Linux Network Capture Deployment Guide

## Overview

CrossGuard is engineered for cross-platform compatibility across Windows and Linux. On Linux distributions—including Ubuntu, Debian, Red Hat, Arch Linux, and security distributions such as Kali Linux—packet capture operates via the standard **`libpcap`** library and native raw socket interfaces (`AF_PACKET`).

This guide details setting up CrossGuard on Linux, configuring non-root capture privileges using Linux file capabilities, and running the platform in a production SOC environment.

---

## 1. System Prerequisites & Dependencies

### Package Installation (Debian / Kali / Ubuntu)
Install Python 3, `pip`, virtual environment tools, and `libpcap`:

```bash
sudo apt update
sudo apt install -y python3 python3-pip python3-venv libpcap-dev tcpdump
```

### Python Virtual Environment Setup
```bash
cd /opt/crossguard
python3 -m venv venv
source venv/bin/activate
pip install -r backend/requirements.txt
```

---

## 2. Non-Root Packet Capture with Linux Capabilities

In standard Linux installations, capturing raw network packets requires root (`sudo`) privileges because raw sockets (`AF_PACKET`) allow promiscuous sniffing.

Running the entire web server as `root` violates security best practices (Principle of Least Privilege). CrossGuard supports running as an unprivileged user by assigning specific Linux POSIX capabilities to the Python binary.

### Granting Capabilities (`setcap`)

1. Identify the exact Python binary inside your virtual environment:
   ```bash
   PYTHON_BIN=$(readlink -f /opt/crossguard/venv/bin/python3)
   ```

2. Grant `CAP_NET_RAW` and `CAP_NET_ADMIN` to the Python executable:
   ```bash
   sudo setcap cap_net_raw,cap_net_admin=eip "$PYTHON_BIN"
   ```
   - **`CAP_NET_RAW`**: Permits opening `AF_PACKET` raw sockets to sniff packet streams.
   - **`CAP_NET_ADMIN`**: Permits setting network interfaces into promiscuous mode to capture traffic across the local broadcast domain.

3. Verify the assigned capabilities:
   ```bash
   getcap "$PYTHON_BIN"
   # Output should show:
   # /opt/crossguard/venv/bin/python3.12 = cap_net_admin,cap_net_raw+eip
   ```

4. Now you can launch CrossGuard as a standard user without `sudo`:
   ```bash
   /opt/crossguard/venv/bin/python3 -m uvicorn backend.main:app --host 0.0.0.0 --port 8443
   ```

---

## 3. Linux Network Interface Conventions

CrossGuard's `backend/collectors/interface_discovery.py` automatically detects Linux interfaces via `psutil`:
- **`lo`**: Local loopback interface (`127.0.0.1`).
- **`eth0` / `enp3s0`**: Physical Ethernet adapters.
- **`wlan0` / `wlp2s0`**: Wireless adapters.
- **`docker0` / `tun0`**: Virtual bridge or VPN tunnel interfaces.

Promiscuous mode capture on Ethernet or Wi-Fi will capture all unicast, multicast, and broadcast frames visible on that segment.

---

## 4. Production Deployment with Systemd

For continuous SOC monitoring, configure CrossGuard as a background systemd service:

Create `/etc/systemd/system/crossguard.service`:
```ini
[Unit]
Description=CrossGuard Network Security Monitoring Engine
After=network.target

[Service]
Type=simple
User=crossguard
Group=crossguard
WorkingDirectory=/opt/crossguard
ExecStart=/opt/crossguard/venv/bin/python3 -m uvicorn backend.main:app --host 0.0.0.0 --port 8443
Restart=always
RestartSec=5s

# Security hardening
AmbientCapabilities=CAP_NET_RAW CAP_NET_ADMIN
CapabilityBoundingSet=CAP_NET_RAW CAP_NET_ADMIN
NoNewPrivileges=false
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
```

Enable and start the service:
```bash
sudo systemctl daemon-reload
sudo systemctl enable crossguard
sudo systemctl start crossguard
sudo systemctl status crossguard
```

