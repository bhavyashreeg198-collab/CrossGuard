# CrossGuard Windows Npcap Setup & Configuration Guide

## Overview

On Microsoft Windows operating systems, raw packet capture cannot be performed directly via standard Windows sockets. CrossGuard relies on **Npcap** (the Nmap Project's packet capture library for Windows, succeeding WinPcap) to access the Network Driver Interface Specification (NDIS) filter driver.

This guide details driver prerequisites, troubleshooting permissions (Admin-only mode), and interface addressing on Windows.

---

## 1. Npcap Installation & Setup

### Recommended Installation Steps
1. Download the latest installer from the official site: **https://npcap.com/#download** (e.g. `npcap-1.80.exe`).
2. Run the installer with administrative privileges.
3. During installation, pay careful attention to the configuration options:
   - **"Restrict Npcap driver's access to Administrators only"**:
     - *If checked:* Only Administrator processes or members of the `npcap-users` group can sniff packets. Non-elevated terminals will fail with permission errors.
     - *If unchecked:* Any local user account can capture packets without needing elevation.
   - **"Install Npcap in WinPcap API-compatible Mode"**: Check this option for maximum compatibility with Scapy.
   - **"Support loopback traffic (Npcap Loopback Adapter)"**: **Check this option.** This creates `\Device\NPF_Loopback`, allowing CrossGuard to capture local inter-process communication on `127.0.0.1`.

---

## 2. Diagnosing Npcap with CrossGuard

CrossGuard includes an automated driver diagnostic probe built into `backend/collectors/interface_discovery.py`.

You can query this via the REST API:
```http
GET /api/monitoring/diagnostics
Authorization: Bearer <ACCESS_TOKEN>
```

### Example Diagnostic Responses:

#### Optimal (Elevated / Accessible):
```json
{
  "platform": "win32",
  "driver_installed": true,
  "driver_name": "Npcap",
  "version": "1.80",
  "service_running": true,
  "can_capture": true,
  "requires_elevation": false,
  "message": "Npcap driver is operational and packet capture permissions are verified."
}
```

#### Restricted (Admin-Only Mode active):
```json
{
  "platform": "win32",
  "driver_installed": true,
  "driver_name": "Npcap",
  "version": "1.80",
  "service_running": true,
  "can_capture": false,
  "requires_elevation": true,
  "message": "Npcap is running in 'Admin-only Mode'. Run CrossGuard as Administrator or add your user to 'npcap-users' group."
}
```

---

## 3. Resolving the "You don't have permission to perform this capture" Error

### Root Cause
When Npcap is installed with the "Restrict Npcap driver's access to Administrators only" setting enabled, non-elevated user processes encounter:
```
OSError: \Device\NPF_Loopback: You don't have permission to perform this capture on that device
```
CrossGuard catches this exception gracefully, sets the capture status to `ERROR`, surfaces an actionable message in the dashboard banner, and prevents application crashes.

### Resolution Options

#### Option A: Run Terminal as Administrator (Fastest)
1. Close your current command prompt or PowerShell window.
2. Right-click **PowerShell** or **Command Prompt** and select **"Run as Administrator"**.
3. Navigate to the project directory and launch the backend:
   ```powershell
   cd C:\Users\Bhavyashree\Desktop\crossGuard
   python -m uvicorn backend.main:app --port 8443
   ```

#### Option B: Add Your Windows Account to the `npcap-users` Group
Npcap provides a dedicated Windows security group called `npcap-users`. Members of this group can capture packets without running processes elevated:
1. Open PowerShell as Administrator.
2. Run:
   ```powershell
   net localgroup npcap-users "$env:USERNAME" /add
   ```
3. Sign out of Windows and log back in for group membership changes to take effect.

#### Option C: Reinstall Npcap with Unrestricted Access
1. Run the Npcap installer again.
2. Uncheck **"Restrict Npcap driver's access to Administrators only"**.
3. Complete installation. Non-elevated accounts will now capture packets immediately.

---

## 4. Windows Interface Naming Conventions

Unlike Linux (e.g. `eth0`, `lo`), Windows assigns complex GUIDs to network interfaces:
- **Physical / Wi-Fi Interfaces:**
  `\Device\NPF_{B8E85A21-7A3A-4D78-9B21-0B6B1F9D4311}`
- **Loopback Interface:**
  `\Device\NPF_Loopback`

CrossGuard's `interface_discovery.py` automatically maps these internal GUIDs to human-readable friendly names (e.g. `"Wi-Fi"`, `"Ethernet"`, `"Npcap Loopback Adapter"`), displaying friendly labels in the React UI while passing the correct Scapy device identifier to the capture engine.

