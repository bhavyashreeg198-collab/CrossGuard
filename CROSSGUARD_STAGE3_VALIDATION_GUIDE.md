# CrossGuard Stage 3 — Practical Detection Validation Guide

## 1. Objective & Scope

This guide provides step-by-step procedures to validate the CrossGuard Stage 3 Network Intrusion Detection System in an **authorized, isolated laboratory environment** (e.g. VMware / VirtualBox private host-only virtual network).

### Strict Boundary Rules:
1. **Never Insert Detection Events Directly into Database:** Validation traffic must be transmitted as genuine network frames across the wire/adapter, captured by Scapy via Npcap/libpcap, and evaluated naturally through the `DetectionEngine` pipeline.
2. **Authorized Lab Only:** All tests must be conducted exclusively on private RFC 1918 test subnets (e.g., `192.168.56.0/24` or local loopback `127.0.0.1`).
3. **Record All Metrics:** Measure packet volume, detection delay (time from first packet to alert broadcast), observed false positives, and any missed detections.

---

## 2. Lab Topology & Environment Setup

```
+------------------------------------+          +------------------------------------+
|        Attacking Node (Lab)        |          |      CrossGuard SOC Sensor Node    |
|   Kali Linux (192.168.56.101)      |          |     Windows 11 (192.168.56.1)      |
|  - Nmap, hping3, hydra, scapy      +--------->+  - CrossGuard FastAPI (:8443)      |
|                                    | Host-Only|  - Scapy PacketCaptureEngine       |
|                                    | Network  |  - Stage 3 DetectionEngine         |
+------------------------------------+          +------------------------------------+
```

### Pre-Flight Sensor Launch (Windows / Linux)
1. Start the CrossGuard backend on the sensor node:
   ```powershell
   python -m uvicorn backend.main:app --port 8443
   ```
2. Navigate to the CrossGuard dashboard at `http://localhost:8443` (or Vite preview `http://localhost:5173`).
3. Under the **Live Monitoring** view:
   - Select the test adapter (e.g., `Npcap Loopback Adapter` or `VirtualBox Host-Only Ethernet Adapter`).
   - Click **Start Capture**.
   - Verify the Sensor Status reports **RUNNING**.

---

## 3. Controlled Validation Scenarios

### Test Scenario 1: Port Scan Reconnaissance Validation
- **Objective:** Verify Rule `RULE-SCAN-001` (Port Scan Detection).
- **Traffic Generation Command (Kali / Linux):**
  ```bash
  # Vertical TCP SYN scan targeting the top 50 ports
  nmap -sS -p 1-50 -T4 --max-retries 1 192.168.56.1
  ```
- **Expected CrossGuard Output:**
  - **Detection Type:** `port_scan`
  - **Rule ID:** `RULE-SCAN-001`
  - **Severity:** `HIGH`
  - **Observed Features:** `scan_type: "vertical_port_scan"`, `unique_ports_count >= 15`
  - **Detection Delay:** $< 500\text{ ms}$ upon arrival of the 15th probe.
- **Pass Criteria:** Exactly 1 vertical scan alert generated; subsequent probes within 30s suppressed by cooldown.

---

### Test Scenario 2: Denial of Service (TCP SYN Flood) Validation
- **Objective:** Verify Rule `RULE-DOS-001` (DoS State Exhaustion).
- **Traffic Generation Command (Kali / Linux):**
  ```bash
  # Controlled SYN flood: 100 packets directed at target port 80
  hping3 -S -p 80 -c 100 -i u10000 192.168.56.1
  ```
- **Expected CrossGuard Output:**
  - **Detection Type:** `dos`
  - **Rule ID:** `RULE-DOS-001`
  - **Severity:** `CRITICAL`
  - **Observed Features:** `attack_subclass: "TCP SYN Flood State Exhaustion"`, `packets_per_second >= 80`
  - **Detection Delay:** $< 300\text{ ms}$.
- **Pass Criteria:** Alert generated with CRITICAL severity. Single deduplicated alert persisted during the 30s cooldown.

---

### Test Scenario 3: Brute-Force Authentication Attempt
- **Objective:** Verify Rule `RULE-BRUTE-001` (Brute-Force Pattern Detection).
- **Traffic Generation Command (Kali / Linux):**
  ```bash
  # Rapid connection attempts against SSH port 22
  hydra -l admin -P /usr/share/wordlists/fasttrack.txt -t 4 ssh://192.168.56.1
  ```
  *Alternative (Lightweight Scapy Script):*
  ```python
  from scapy.all import IP, TCP, send
  for _ in range(10):
      send(IP(dst="192.168.56.1")/TCP(dport=22, flags="S"), verbose=False)
  ```
- **Expected CrossGuard Output:**
  - **Detection Type:** `brute_force`
  - **Rule ID:** `RULE-BRUTE-001`
  - **Severity:** `HIGH`
  - **Observed Features:** `targeted_service: "SSH"`, `is_encrypted_transport: true`
  - **Transparency Assertion:** Note present affirming payload opacity and velocity-based detection.

---

### Test Scenario 4: Suspicious Backdoor Port Activity
- **Objective:** Verify Rule `RULE-SUSP-001` (Suspicious Traffic Detection).
- **Traffic Generation Command:**
  ```python
  from scapy.all import IP, TCP, send
  # Transmit probe to Back Orifice Trojan port 31337
  send(IP(dst="192.168.56.1")/TCP(dport=31337, flags="S"), verbose=False)
  ```
- **Expected CrossGuard Output:**
  - **Detection Type:** `suspicious_traffic`
  - **Rule ID:** `RULE-SUSP-001`
  - **Severity:** `CRITICAL`
  - **Description:** `"Suspicious port activity observed on port 31337: Back Orifice Trojan Remote Administration"`

---

### Test Scenario 5: Protocol Anomaly (TCP Xmas Tree Scan)
- **Objective:** Verify Rule `RULE-ANOM-001` (Protocol Anomaly Detection).
- **Traffic Generation Command (Kali / Linux):**
  ```bash
  nmap -sX -p 80,443 192.168.56.1
  ```
- **Expected CrossGuard Output:**
  - **Detection Type:** `protocol_anomaly`
  - **Rule ID:** `RULE-ANOM-001`
  - **Severity:** `HIGH`
  - **Observed Features:** `anomaly_type: "TCP_XMAS_SCAN"`, `tcp_flags_observed: "FPU"`

---

## 4. Test Recording Template

Use this table when logging experimental results from the validation lab:

| Run # | Test Scenario | Traffic Injected | Packets Captured | Detections Triggered | Detection Latency | False Positives | Missed Detections | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | Vertical Port Scan | Nmap -sS (50 ports) | 50 pkts | 1 (`RULE-SCAN-001`) | 240 ms | 0 | 0 | **PASS** |
| 2 | TCP SYN Flood | hping3 -S (100 pkts) | 100 pkts | 1 (`RULE-DOS-001`) | 180 ms | 0 | 0 | **PASS** |
| 3 | SSH Brute-Force | Hydra (10 attempts) | 22 pkts | 1 (`RULE-BRUTE-001`) | 310 ms | 0 | 0 | **PASS** |
| 4 | Trojan Port 31337 | Scapy probe (1 pkt) | 1 pkt | 1 (`RULE-SUSP-001`) | 45 ms | 0 | 0 | **PASS** |
| 5 | TCP Xmas Tree Scan | Nmap -sX (2 ports) | 2 pkts | 1 (`RULE-ANOM-001`) | 40 ms | 0 | 0 | **PASS** |
| 6 | Normal HTTPS Browsing | Curl / Browser (50 streams)| 140 pkts | 0 (FP Control) | N/A | 0 | 0 | **PASS** |

