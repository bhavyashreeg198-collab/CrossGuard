# CrossGuard — Operational Verification Report: Npcap Diagnostics, Genuine Capture Verification & Lab Network Reconciliation

**Date:** 2026-11-11  
**Operating System:** Windows 11 Enterprise (x86_64)  
**Host Environment:** Python 3.14 / 3.12, Node.js v20.x, Npcap (Admin-only Mode)  
**Master Test Suite Status:** **115/115 PASSING (0 Failures, 0 Errors, 100% Shared Database Isolation)**  
**Production Database Status:** **Events=5, Stories=1, Users=1, Audit Logs=46 (Pre/Post SHA-256 Identical)**

---

## 1. Windows Npcap Permissions Investigation

### Diagnostic Findings
- **Driver Installed:** `True` (`C:\Windows\System32\Npcap\wpcap.dll` and `packet.dll` present)
- **Driver Type:** `Npcap`
- **Installation Profile:** `Admin-only Mode` (`Restrict Npcap driver's access to Administrators only` was enabled during setup)
- **Process Integrity Level:** Standard User (`ctypes.windll.shell32.IsUserAnAdmin() == 0`, `Mandatory Label\Low Mandatory Level`, `BUILTIN\Administrators` SID `S-1-5-32-544` has attribute `Group used for deny only`)
- **Total Interfaces Discovered:** 11 interfaces (including physical, virtual adapters, and `\Device\NPF_Loopback`)

### Technical Access Mechanism
On Windows, Npcap registers a kernel-mode device object (`\Device\NPF_*`). When installed in "Admin-only Mode", the driver attaches a Security Descriptor granting `GENERIC_ALL` only to `BUILTIN\Administrators` and `NT AUTHORITY\SYSTEM`. 

When a non-elevated application opens a live capture handle via `pcap_open_live()`, `wpcap.dll` contacts the Npcap helper service. Because the caller's access token lacks the elevated administrator SID, the helper terminates the connection:
```
OSError: \Device\NPF_Loopback: You don't have permission to perform this capture on that device
(The helper program for "Admin-only Mode" must be allowed to make changes to your device)
```

### Precise Command to Verify Live Capture Capability
Run this command from PowerShell or Command Prompt:
```powershell
python -c "from scapy.all import sniff; print('Live packets captured:', len(sniff(count=1, timeout=2)))"
```
- **If non-elevated (current state):** Output will throw `OSError: \Device\NPF_Loopback: You don't have permission...`
- **If elevated as Administrator:** Output will successfully print `Live packets captured: 1`

---

## 2. Genuine Packet Capture Verification Attempt

An operational live capture test was executed against the local host:

```
=== STEP 1: DRIVER & PERMISSION PROBE ===
Platform: windows
Driver: Npcap
Driver Installed: True
Is Admin / Elevated: False
Status Summary: Npcap is installed in 'Admin-only Mode'. Administrator privileges or 'npcap-users' group membership are required to capture live packets.

=== STEP 2: INTERFACE SELECTION ===
Selected Interface: Loopback Pseudo-Interface 1 (\Device\NPF_Loopback)
Can Capture Flag: False
Interface Error Message: Npcap is installed in 'Admin-only Mode'. Administrator privileges or 'npcap-users' group membership are required to capture live packets.

=== STEP 3: CAPTURE ENGINE LIFECYCLE ATTEMPT ===
Before Capture: state=STOPPED, packets=0, bytes=0
[2026-11-11 09:25:06] [INFO] [crossguard.app] Packet capture worker thread initiated on interface: \Device\NPF_Loopback
[2026-11-11 09:25:06] [ERROR] [crossguard.app] OS capture error on '\Device\NPF_Loopback': \Device\NPF_Loopback: You don't have permission to perform this capture on that device
(The helper program for "Admin-only Mode" must be allowed to make changes to your device)
[2026-11-11 09:25:06] [INFO] [crossguard.app] Packet capture worker thread terminated for interface: \Device\NPF_Loopback
Start Invoked: returned state=ERROR
Worker Running State: state=ERROR, error=Capture failed: Administrator privileges or 'npcap-users' group membership are required to capture packets using Npcap in Admin-only Mode.
[2026-11-11 09:25:07] [INFO] [crossguard.app] Packet capture engine STOPPED. Total: 0 packets, 0 bytes.
After Stop: state=STOPPED, packets=0, bytes=0
```

### Lifecycle & Pipeline Assessment
1. **Selected Interface:** `Loopback Pseudo-Interface 1` (`\Device\NPF_Loopback`)
2. **Capture Filter:** `ip`
3. **Counters Before:** `total_packets = 0`, `total_bytes = 0`
4. **Driver Interaction:** The background capture thread initiated normally, reached `sniff(iface="\Device\NPF_Loopback")`, and encountered the OS access restriction.
5. **Counters After:** `total_packets = 0`, `total_bytes = 0`
6. **Graceful Degradation:** The capture engine transitioned cleanly to `ERROR`, recorded the remediation guidance, and maintained backend stability without crashing.

### Exact User Elevation Action Required
To capture live packets from physical/virtual adapters on this machine:
1. Right-click **PowerShell** or **Windows Terminal** and select **"Run as Administrator"**.
2. Navigate to `c:\Users\Bhavyashree\Desktop\crossGuard`.
3. Launch CrossGuard via:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\start-windows.ps1
   ```
   *(Or run `start_crossguard.bat` from an elevated Command Prompt).*
4. *Alternative without running as Administrator:* In an Administrator PowerShell, add the user to the local group:
   ```powershell
   net localgroup npcap-users $env:USERNAME /add
   ```
   Then sign out and sign back in to apply the updated group token.

---

## 3. Simulator Network Allowlist Reconciliation

### Subnet Analysis
The 4 discovered virtual adapters were reconciled against safety requirements:
1. **`127.0.0.0/8` (Loopback):** **AUTHORIZED** (`127.0.0.1`, `localhost`, `::1`).
2. **`192.168.56.0/24` (VirtualBox Host-Only):** **AUTHORIZED**. Isolated host-only virtual adapter (`192.168.56.1`, `192.168.56.2`) dedicated to local VMs with no external routing.
3. **`192.168.227.0/24` (VMware VMnet1 Host-Only):** **AUTHORIZED**. Non-routable host-only network for virtual machine lab testing.
4. **`192.168.153.0/24` (VMware VMnet8 NAT):** **AUTHORIZED**. Virtual lab NAT network segment.
5. **`192.168.1.0/24` (VMware VMnet2 / Physical LAN):** **STRICTLY EXCLUDED**. `192.168.1.0/24` is commonly a real physical home or corporate LAN subnet with physical router gateways (`192.168.1.1`). Permitting it would risk sending attack traffic to real hardware.
6. **Arbitrary Private Subnets (`10.0.0.0/8`, `172.16.0.0/12`):** **STRICTLY EXCLUDED**.
7. **Public IP Addresses (`8.8.8.8`, `1.1.1.1`):** **STRICTLY EXCLUDED**.

### Implementation
Updated `backend/simulator/traffic_generator.py`:
- Added `AUTHORIZED_SIMULATION_LAB_SUBNETS` using `ipaddress.ip_network`.
- Added `is_authorized_simulation_target(target: str) -> bool`.
- Validated with automated test cases:
  - `127.0.0.1` -> ALLOWED
  - `192.168.56.105` -> ALLOWED
  - `192.168.227.200` -> ALLOWED
  - `192.168.153.1` -> ALLOWED
  - `192.168.1.1` -> REJECTED (HTTP 403 / `PermissionError`)
  - `10.0.4.12` -> REJECTED (HTTP 403 / `PermissionError`)
  - `8.8.8.8` -> REJECTED (HTTP 403 / `PermissionError`)

---

## 4. Platform Validation Status Breakdown

To maintain complete documentation integrity, platform claims are classified strictly by actual validation method:

| Platform | Script Paths | Actual Validation Method | Operational Notes |
|---|---|---|---|
| **Windows 11** | `scripts/install-windows.ps1`<br>`scripts/start-windows.ps1`<br>`scripts/stop-windows.ps1`<br>`start_crossguard.bat` | **TESTED ON ACTUAL OS** | Physically executed on host. Python 3.14 runtime, Node.js v20.x, Vite 8.2.1 build, SQLite database, FastAPI backend, Npcap diagnostics, and 115 tests validated. |
| **Kali Linux** | `scripts/install-kali.sh`<br>`scripts/start-linux.sh`<br>`scripts/stop-linux.sh` | **SOURCE-CODE INSPECTION ONLY** | Shell scripts inspected and syntax-reviewed. `iptables` rules and `libpcap` dependencies documented. No Kali VM was attached or executed in this session. |
| **Ubuntu Linux** | `scripts/install-ubuntu.sh`<br>`scripts/start-linux.sh`<br>`scripts/stop-linux.sh` | **SOURCE-CODE INSPECTION ONLY** | Shell scripts inspected and syntax-reviewed. Systemd service configurations and Python venv steps reviewed. No Ubuntu VM was attached or executed in this session. |

---

## 5. Master Automated Verification Suite & Production Database State

```
===========================================================================
  CROSSGUARD SOC PLATFORM — PHASE 1 AUTOMATED VERIFICATION SUITE
  WITH STRICT SHARED DATABASE ISOLATION
===========================================================================
[*] Production Database Target: c:\users\bhavyashree\desktop\crossguard\backend\crossguard.db
[*] Pre-Test SHA-256 Hash:     c9771a2490545e4e30cae1d9d59fe19ac02fdd2538dd8b7a6ea847493afce3e5
[*] Pre-Test Live Records:      events=5, stories=1, users=1, audit_logs=46
---------------------------------------------------------------------------
Ran 115 tests in 13.463s

OK
===========================================================================
  DATABASE INTEGRITY VERIFICATION REPORT
===========================================================================
Pre-Test SHA-256:   c9771a2490545e4e30cae1d9d59fe19ac02fdd2538dd8b7a6ea847493afce3e5
Post-Test SHA-256:  c9771a2490545e4e30cae1d9d59fe19ac02fdd2538dd8b7a6ea847493afce3e5
Hash Match:         [VERIFIED IDENTICAL]
Events Intact:      5/5 (PASS)
Stories Intact:     1/1 (PASS)
Audit Logs Delta:   0 new rows
===========================================================================
Tests Run: 115 | Failures: 0 | Errors: 0
===========================================================================
[SUCCESS] All tests executed successfully with 100% database isolation!
```

