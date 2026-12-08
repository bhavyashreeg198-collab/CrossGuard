# CrossGuard — Final User Testing, Verification & Demonstration Guide

**Project:** CrossGuard — Real-Time Network Security Monitoring, Intrusion Detection, and Incident Response Platform  
**Target Audience:** Academic Evaluators, Security Engineers, SOC Analysts, and System Administrators  
**Version:** 3.0.0 (Production Release)  
**Verification Date:** November 11, 2026  

---

## Table of Contents
1. [Platform Architecture & Final Status](#1-platform-architecture--final-status)
2. [Installation & Prerequisites (Windows, Kali Linux, Ubuntu)](#2-installation--prerequisites)
3. [Service Startup Procedures & Execution Directories](#3-service-startup-procedures)
4. [Accessing the CrossGuard Platform & Authentication Security](#4-accessing-the-crossguard-platform--authentication-security)
5. [Feature-by-Feature Demonstration Walkthrough (11 SOC Views)](#5-feature-by-feature-demonstration-walkthrough-11-soc-views)
6. [Verifying Genuine Packet Capture & Deep Dissection](#6-verifying-genuine-packet-capture--deep-dissection)
7. [Executing Controlled Attack Scenarios in an Isolated Lab](#7-executing-controlled-attack-scenarios-in-an-isolated-lab)
8. [Verifying Incidents, Correlation, Reports & AI Analysis](#8-verifying-incidents-correlation-reports--ai-analysis)
9. [Troubleshooting Common Issues](#9-troubleshooting-common-issues)
10. [Final Acceptance Demonstration Checklist for Evaluators](#10-final-acceptance-demonstration-checklist-for-evaluators)

---

## 1. Platform Architecture & Final Status

CrossGuard is an enterprise-grade Security Operations Centre (SOC) monitoring and Network Intrusion Detection System (NIDS). The platform is built on a high-throughput, non-blocking asynchronous architecture:

```
+------------------------------------------------------------------------------------+
|                               React 19 Frontend                                    |
|   Tailwind CSS v4 • Lucide Icons • Recharts • WebSocket Telemetry • Vite 8         |
|   11 Core SOC Views: Overview, Live Monitoring, Network Traffic, Threat Detection, |
|   Attack Stories, AI Analysis, Alerts, Event Logs, Investigations, Reports, Config |
+------------------------------------------+-----------------------------------------+
                                           | REST (JWT Bearer) / WS (Single-Use Ticket)
+------------------------------------------v-----------------------------------------+
|                               FastAPI 0.115 Backend (Port 8000)                    |
|   Security Core • Role-Based Access Control (Admin, Analyst, Viewer) • WebSockets  |
+---------------------+--------------------+--------------------+--------------------+
                      |                    |                    |
+---------------------v----+ +-------------v-----+ +------------v-----+ +------------v----+
|   PacketCaptureEngine    | |  DetectionEngine  | |CorrelationEngine | |   SocAiAnalyzer  |
| - Scapy & Npcap/libpcap  | | - 6 Stage-3 Rules | | - Multi-protocol | | - IsolationForest|
| - Non-blocking Sniffing  | | - Deduplication   | |   Kill-chain     | | - Shannon Entropy|
| - L2-L7 Deep Dissection  | | - Sliding Windows | | - Story Synthesis| | - Ollama / NLP   |
+---------------------+----+ +-------------+-----+ +------------+-----+ +------------+----+
                      |                    |                    |                    |
+---------------------v--------------------v--------------------v--------------------v----+
|                               SQLite Database Storage                              |
|   - `users`, `refresh_tokens`, `audit_logs`                                         |
|   - `capture_sessions`, `network_flows`, `detection_events`, `events`, `stories`   |
+------------------------------------------------------------------------------------+
```

### Automated Test Verification Status:
- **Total Automated Tests:** **102 tests passed** (0 failures, 0 errors in 11.4s).
- **Test Count Reconciliation:** The 102 tests cover all 8 stages without omission (Stage 1: 50 tests, Stage 2: 21 tests, Stage 3: 16 tests, Stage 4: 3 tests, Stage 5: 5 tests, Stage 6: 2 tests, Stage 7: 2 tests, Stage 8: 3 tests). An independent audit reconciled earlier narrative estimates (which summed to 106) with the exact, unbroken 102 unit/integration test inventory.
- **Database Safety Guard:** Production database `backend/crossguard.db` SHA-256 hash verified 100% identical (`cd17d4ec036276dd71f237264e8bb7a749e569bc7ecf94b8f616441364e58136`). Zero test records leaked into production.
- **Frontend Production Build:** Clean build with Vite 8.2.1 (`npm run build`, 0 errors).

---

## 2. Installation & Prerequisites

### A. Windows 11 / Windows 10
1. **Python 3.10+ / 3.14**: Install from [python.org](https://www.python.org/). Ensure `"Add python.exe to PATH"` is selected during installation.
2. **Node.js 18+ & npm**: Install Node.js LTS from [nodejs.org](https://nodejs.org/).
3. **Npcap (Required for packet capture on Windows)**:
   - Download the latest installer from **[https://npcap.com/#download](https://npcap.com/#download)**.
   - Run the installer as Administrator.
   - **Crucial Options During Installation**:
     - Check *"Install Npcap in WinPcap API-compatible Mode"*.
     - Check *"Support loopback traffic (Npcap Loopback Adapter)"*.
     - *(Optional)* If you uncheck *"Restrict Npcap driver's access to Administrators only"*, non-elevated user terminals will be able to capture packets directly. Otherwise, launch PowerShell as Administrator.

### B. Kali Linux / Ubuntu 22.04+ / Debian
1. Update system packages and install prerequisites:
   ```bash
   sudo apt update
   sudo apt install -y python3 python3-pip python3-venv libpcap-dev tcpdump nodejs npm
   ```
2. Configure non-root packet capture permissions using Linux capabilities:
   ```bash
   sudo setcap cap_net_raw,cap_net_admin=eip $(readlink -f $(which python3))
   ```

---

## 3. Service Startup Procedures

### Working Directory
All commands must be executed from the root of the repository:
```text
C:\Users\Bhavyashree\Desktop\crossGuard
```
*(On Linux: `/opt/crossguard` or your cloned repository path)*

---

### Step 1: Install Dependencies

#### Backend Dependencies:
Open terminal in `c:\Users\Bhavyashree\Desktop\crossGuard`:
```powershell
pip install -r backend/requirements.txt
```

#### Frontend Dependencies:
In the same root directory:
```powershell
npm install
```

---

### Step 2: Start the FastAPI Backend (Port 8000)

The frontend API client is configured to connect to `http://127.0.0.1:8000`.

#### On Windows:
Open **PowerShell as Administrator** (recommended for raw Npcap capture access):
```powershell
cd C:\Users\Bhavyashree\Desktop\crossGuard
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

#### On Kali Linux / Ubuntu:
```bash
cd /opt/crossguard
python3 -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

#### Expected Backend Startup Output:
```text
[INFO] [crossguard.app] Starting CrossGuard SOC Platform v2.4.0 in development mode...
[INFO] [crossguard.app] Database schema validated and initialized successfully.
[INFO] [crossguard.app] CrossGuard backend services operational on http://127.0.0.1:8000
INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)
INFO:     Started reloader process
INFO:     Started server process
INFO:     Waiting for application startup.
INFO:     Application startup complete.
```

---

### Step 3: Start the Vite Development Server (Frontend)

Open a second terminal window in `c:\Users\Bhavyashree\Desktop\crossGuard`:
```powershell
npm run dev
```

#### Expected Frontend Startup Output:
```text
  VITE v8.2.1  ready in 450 ms

  ➜  Local:   http://localhost:5173/ (or http://localhost:8443/)
  ➜  Network: use --host to expose
```

---

## 4. Accessing the CrossGuard Platform & Authentication Security

1. Open your web browser (Chrome, Edge, Firefox).
2. Navigate to: **`http://localhost:5173`** (or your active frontend URL, such as port 8443 in preview mode).
3. **Authentication Gate (Two-Factor Authentication)**:
   - Upon initial access, CrossGuard displays the secure Auth Gate modal (`AuthGateModal`).
   - Enter the enrolled evaluation credentials:
     - **Email / Username:** `bhavyashree.soc@crossguard.corp` or `Bhavyashree K.`
     - **Master Password:** `CrossGuard@2026`
     - **Secondary Factor (PIN):** `894102`
     - *(Alternative Factor):* Security Question answer: `eBPF`.
   - Click **Authenticate & Enter Console**.
   - A success toast notification will appear: `FastAPI Backend Online — Database synchronized on http://localhost:8000`.

### Security Note on Credentials & Production Hardening:
- **No Plaintext Passwords on Disk:** `config/credentials.json` contains metadata only. All credentials in `backend/crossguard.db` are hashed using **bcrypt with work factor 12** (`$2b$12$`).
- **Test Isolation:** Temporary test accounts generated during automated test runs (e.g. `auth_tester_...`) use ephemeral in-memory SQLite and never persist into `backend/crossguard.db`.
- **Credential Rotation:** Administrators can rotate their password and secondary PIN at any time via the **Settings** view or `PUT /api/auth/profile`.

---

## 5. Feature-by-Feature Demonstration Walkthrough (11 SOC Views)

Use the left navigation sidebar to traverse CrossGuard's capabilities:

### View 1: Overview Dashboard (`overview`)
- **Key Indicators:** Total Security Events, Active Incidents, Critical Threats, Monitored Connections, and System Health.
- **System Telemetry:** Live CPU, RAM, Disk, and Network bandwidth graphs powered by `psutil` via `GET /api/system/health`.
- **Active Storylines:** Displays correlated multi-stage threat stories with risk scores ($0 - 100$).

### View 2: Live Network Monitoring (`live-monitoring`)
- **Hardware Interface Selection:** Dropdown dynamically populated with actual host adapters (e.g. `Npcap Loopback Adapter`, `Wi-Fi`, `Ethernet`) via `GET /api/monitoring/interfaces`.
- **Driver Diagnostics:** Displays Npcap/libpcap driver version and permissions via `GET /api/monitoring/diagnostics`.
- **Capture Controls:** **Start Capture**, **Pause**, **Resume**, and **Stop Capture**.
- **Real-Time Data Tabs:**
  1. **Recent Packets Tab:** Inspects the last 500 captured packets from the in-memory ring buffer. Shows timestamps, protocols (TCP, UDP, DNS, TLS, HTTP, ICMP), directions (INGRESS / EGRESS), and dissected L7 metadata (e.g. `[DNS: query]`, `[SNI: domain]`, `[HTTP: GET /path]`).
  2. **Active Bidirectional Flows Tab:** Displays live 5-tuple aggregated flows with packet counts (`In / Out`), byte volume, TCP state machine (`ESTABLISHED`, `SYN_SENT`, `FIN_WAIT`), and duration.
  3. **Detection Alerts Tab:** Real-time stream of security alerts generated by the 6 Stage-3 detection rules, complete with severity badges and one-click analyst acknowledgment.

### View 3: Threat Detection Rules (`threat-detection`)
- **MITRE ATT&CK Matrix:** Explores active heuristic, signature, and behavioral rules mapped to MITRE techniques:
  - `RULE-SCAN-001` (T1046 - Port Scan Detection)
  - `RULE-DOS-001` (T1498 - Volumetric & SYN Flood Detection)
  - `RULE-DDOS-001` (T1498.001 - Multi-Source Traffic Concentration)
  - `RULE-BRUTE-001` (T1110 - Authentication Velocity & Connection Spray)
  - `RULE-SUSP-001` (T1571 - Backdoor & C2 Listener Traffic)
  - `RULE-ANOM-001` (T1027 - Protocol Anomalies & RFC Flag Violations)
- **Interactive Controls:** Toggle rules on/off or inspect parameters. Changes persist dynamically via `PATCH /api/detection/rules/{id}`.

### View 4: Attack Stories & Correlation (`attack-stories`)
- **Cross-Protocol Correlation:** Displays synthesized attack campaigns clustering events by source IP across temporal windows.
- **Kill-Chain Stage Progression:** Visualizes sequential stages (e.g. Phase 1: Reconnaissance $\rightarrow$ Phase 2: Credential Access $\rightarrow$ Phase 3: Lateral Movement $\rightarrow$ Phase 4: Exfiltration/Impact).
- **Remediation Advice:** Provides concrete mitigation steps (e.g. edge gateway isolation, service patching).

### View 5: Evidence-Based AI Security Analysis (`ai-analysis`)
- **Contextual Explainer:** Select any security event to inspect:
  - Isolation Forest multi-dimensional anomaly score ($0.0 - 1.0$).
  - Shannon entropy calculation ($H > 4.2$ bits/symbol indicates C2 tunneling/encryption).
  - MITRE technique breakdown and automated playbook generation.
- **Local Ollama Integration:** Connects automatically to local Ollama models (`llama3.1:8b`, `qwen2.5-coder:7b`) if installed, with seamless fallback to CrossGuard's native deterministic intelligence core.
- **Natural Language Assistant:** Ask questions like: *"What are the most critical threats detected?"* to receive real-time answers.

### View 6: Alerts & Incident Notification Center (`alerts`)
- **Triage Center:** View prioritized security alerts filtered by severity (Critical, High, Medium, Low).
- **Analyst Actions:** Click **Acknowledge** or **Escalate to Incident** to update status. Synchronizes with backend SQLite storage and emits immutable audit logs.

### View 7: Security Event Logs (`event-logs`)
- **Server-Side Pagination & Filtering:** Search across records by keyword, IP address, severity, or protocol with SQL injection-safe escaping.

### View 8: Incident Investigations (`investigations`)
- **SOC Case Management:** Case notes, evidence attachments, asset tagging, and incident lifecycle tracking.

### View 9: Security Reports & Exports (`reports`)
- **CSV Data Export:** One-click download of the complete security event database (`GET /api/reports/csv`).
- **Audit Assessment:** Formats executive SOC summaries, compliance scoring (NIST SP 800-61 / MITRE), and hardening recommendations.

### View 10: Network Traffic Metrics (`network-traffic`)
- **Protocol & Bandwidth Telemetry:** Protocol distribution charts, throughput monitors, active connection breakdowns, and port statistics.

### View 11: Platform Configuration (`settings`)
- **Platform Telemetry:** View database path, driver status, authenticated user role, and active session tokens.

---

## 6. Verifying Genuine Packet Capture & Deep Dissection

CrossGuard captures and dissects actual raw packets from your network interface.

### Verification Procedure:
1. Navigate to **Live Monitoring**.
2. Select **`Npcap Loopback Adapter`** (or your physical Wi-Fi/Ethernet adapter).
3. Click **Start Capture**.
4. Generate a real test packet from a separate terminal window:
   ```powershell
   # Ping localhost to generate ICMP echo traffic
   ping -n 4 127.0.0.1
   ```
5. **Expected Dashboard Output**:
   - The **Total Packets** counter increments immediately.
   - The **Protocol Breakdown** bar displays ICMP traffic.
   - The **Recent Packets** table populates with real entries:
     - Protocol: `ICMP`
     - Direction: `LOCAL`
     - Source: `127.0.0.1` $\rightarrow$ Destination: `127.0.0.1`
     - Dissected Metadata: `ICMP Echo Request / Reply`

---

## 7. Executing Controlled Attack Scenarios in an Isolated Lab

CrossGuard includes an automated, safety-controlled **Simulation Lab Engine** (`backend/simulator/`) designed specifically for evaluators to demonstrate intrusion detection without needing third-party attack tools.

All simulation scenarios transmit **real network frames** over the loopback interface (`127.0.0.1`), allowing the Scapy sniffer and detection rules to evaluate actual wire traffic.

### Safety Controller Enforcement:
- Simulations are **strictly restricted** to `127.0.0.1` and authorized private lab subnets (`192.168.56.0/24`). Targeting external IP addresses (e.g., `8.8.8.8`) is rejected with HTTP 403.
- Initiating simulations via the API requires an authenticated user with `EVENTS_MANAGE` permission.

### Scenario A: Port Scan Reconnaissance Demo
1. Ensure packet capture is **RUNNING** on `Npcap Loopback Adapter`.
2. Open PowerShell in `c:\Users\Bhavyashree\Desktop\crossGuard`:
   ```powershell
   python -c "from backend.simulator.traffic_generator import simulation_manager; simulation_manager.run_scenario('recon_port_scan')"
   ```
   *(Alternative: Trigger via REST API `POST /api/simulation/run` with `{"scenario_id": "recon_port_scan"}`)*.
3. **Observable Results**:
   - 20 TCP SYN packets are emitted across 20 distinct ports.
   - Under the **Detection Alerts** tab on the dashboard:
     - An alert triggers: **`[MEDIUM] RULE-SCAN-001 (port_scan)`**.
     - Summary: `Vertical port scan detected: Source probed unique ports within 10s.`
     - Observed Features: Lists scanned ports (`21, 22, 23, 80, 443, 3389...`).

---

### Scenario B: Denial of Service (TCP SYN Flood) Demo
1. Run the SYN flood simulation:
   ```powershell
   python -c "from backend.simulator.traffic_generator import simulation_manager; simulation_manager.run_scenario('dos_syn_flood')"
   ```
2. **Observable Results**:
   - 50 rapid TCP SYN packets are emitted toward port 80.
   - The **Bandwidth / Throughput** chart surges.
   - An alert triggers: **`[CRITICAL] RULE-DOS-001 (dos)`**.
   - Summary: `TCP SYN Flood State Exhaustion detected: High rate of unacknowledged SYN packets.`

---

### Scenario C: SSH Credential Brute-Force Spray Demo
1. Run the SSH brute-force simulation:
   ```powershell
   python -c "from backend.simulator.traffic_generator import simulation_manager; simulation_manager.run_scenario('brute_force_ssh')"
   ```
2. **Observable Results**:
   - 10 rapid connection initiations target port 22.
   - An alert triggers: **`[HIGH] RULE-BRUTE-001 (brute_force)`**.
   - Summary: `Brute-force connection spray detected against SSH.`
   - Evidence Transparency: Documents that payload is cryptographically opaque and detection is grounded in connection attempt velocity.

---

### Scenario D: Suspicious Backdoor Listener Probe Demo
1. Run the backdoor probe simulation:
   ```powershell
   python -c "from backend.simulator.traffic_generator import simulation_manager; simulation_manager.run_scenario('suspicious_backdoor')"
   ```
2. **Observable Results**:
   - Probes target port 31337 (Back Orifice) and 4444 (Metasploit).
   - An alert triggers: **`[CRITICAL] RULE-SUSP-001 (suspicious_traffic)`**.
   - Summary: `Suspicious port activity observed on port 31337: Back Orifice Trojan Remote Administration.`

---

### Scenario E: Protocol Anomaly (TCP Xmas Tree Scan) Demo
1. Run the protocol anomaly simulation:
   ```powershell
   python -c "from backend.simulator.traffic_generator import simulation_manager; simulation_manager.run_scenario('protocol_anomaly_xmas')"
   ```
2. **Observable Results**:
   - Transmits TCP packets with `FIN`, `PUSH`, and `URGENT` flags simultaneously set.
   - An alert triggers: **`[HIGH] RULE-ANOM-001 (protocol_anomaly)`**.
   - Summary: `TCP Xmas tree scan detected: FIN, PUSH, and URGENT flags simultaneously asserted (RFC 793 violation).`

---

### Scenario F: Multi-Stage APT Attack Campaign & Kill-Chain Correlation Demo
1. Run the sequential APT scenario:
   ```powershell
   python -c "from backend.simulator.traffic_generator import simulation_manager; simulation_manager.run_scenario('multi_stage_apt')"
   ```
2. Navigate to the **Attack Stories** view (`attack-stories`).
3. Click **Correlate Incidents** (or call `POST /api/correlation/correlate-now`).
4. **Observable Results**:
   - A correlated attack storyline appears: `Multi-Stage Incident: Adversary Activity from 127.0.0.1`.
   - The stage progression displays the reconstructed kill chain:
     - **Phase 1: Reconnaissance** (Port Scan)
     - **Phase 2: Credential Access** (SSH Brute Force)
     - **Phase 3: Command & Control** (Metasploit Port Probe)
   - Composite Risk Score: **`85/100 (HIGH)`**.

---

## 8. Verifying Incidents, Correlation, Reports & AI Analysis

### A. Testing AI Anomaly Scoring
1. In the terminal:
   ```powershell
   python -c "import urllib.request, json; data = json.dumps({'event': {'source_ip': '45.154.255.89', 'severity': 'CRITICAL', 'eventType': 'DDoS UDP Flood', 'dest_port': 123}}).encode(); req = urllib.request.Request('http://127.0.0.1:8000/api/ai/analyze-event', data=data, headers={'Content-Type': 'application/json'}); print(urllib.request.urlopen(req).read().decode())"
   ```
   *(Or navigate directly to the **AI Analysis** view in the UI)*.
2. Verify that `anomaly_score`, `shannon_entropy`, and `recommendations` are populated with genuine values.

### B. Testing CSV Report Generation
1. In the terminal:
   ```powershell
   curl -o test_export.csv http://127.0.0.1:8000/api/reports/csv
   ```
2. Open `test_export.csv` and verify the columns:
   `Event ID, Timestamp, Severity, Event Type, Source IP, Dest IP, Protocol, Risk Score, Description`.

### C. Testing Active Threat Response (Firewall Block)
1. Block a test attacker IP address (requires `RESPONSE_EXECUTE` authorization):
   ```powershell
   python -c "from backend.response.firewall import firewall_manager; r = firewall_manager.block_ip('198.51.100.99', 'Adversary port scan mitigation', 300); print(r)"
   ```
2. Verify active blocks:
   ```powershell
   python -c "from backend.response.firewall import firewall_manager; print(firewall_manager.list_blocked_ips())"
   ```
3. Remove block:
   ```powershell
   python -c "from backend.response.firewall import firewall_manager; firewall_manager.unblock_ip('198.51.100.99')"
   ```
4. **Localhost Protection Safety Check:**
   ```powershell
   python -c "from backend.response.firewall import firewall_manager; firewall_manager.block_ip('127.0.0.1')"
   ```
   *Expected result: Raises `ValueError: Cannot block protected localhost or system IP: '127.0.0.1'`*.

---

## 9. Troubleshooting Common Issues

### 1. "You don't have permission to perform this capture on that device" (Windows)
- **Cause:** Npcap was installed with the *"Restrict Npcap driver's access to Administrators only"* option enabled.
- **Resolution:**
  - **Option 1:** Run PowerShell as Administrator before launching `python -m uvicorn backend.main:app --port 8000`.
  - **Option 2:** Add your current user to the `npcap-users` group:
    ```powershell
    net localgroup npcap-users "$env:USERNAME" /add
    ```
    Then log out and log back in to Windows.

### 2. "No interfaces found" or Interface Dropdown is Empty
- **Cause:** Packet capture driver service is not running.
- **Resolution:**
  - Check driver status in terminal: `net start npcap` (Windows) or `sudo systemctl status systemd-networkd` (Linux).
  - Open `http://127.0.0.1:8000/api/monitoring/diagnostics` in your browser to inspect the driver diagnostic payload.

### 3. Port 8000 is Already in Use
- **Cause:** A previous background instance of Uvicorn or another service is occupying port 8000.
- **Resolution (Windows):**
  ```powershell
  Get-Process -Id (Get-NetTCPConnection -LocalPort 8000).OwningProcess | Stop-Process -Force
  ```
- **Resolution (Linux):**
  ```bash
  sudo fuser -k 8000/tcp
  ```

---

## 10. Final Acceptance Demonstration Checklist for Evaluators

Use this checklist during formal evaluations to verify complete platform readiness:

- [x] **1. Authentication & Security Hardening (Stage 1)**
  - Passwords hashed with bcrypt (work factor 12); plaintext credentials eliminated from disk.
  - Multi-Factor Authentication (MFA PIN/Security question) enforced on every login.
  - Unsupported passkeys rejected with HTTP 400.
  - Single-use JWT refresh token rotation with replay detection and token family invalidation.
  - WebSocket tickets: 60-second expiration and single-use consumption.
  - Strict database test isolation with cryptographic safety guard.

- [x] **2. Real-Time Network Monitoring & Packet Capture (Stage 2)**
  - Genuine network adapter discovery via `psutil` + Scapy (`GET /api/monitoring/interfaces`).
  - Automated Npcap/libpcap driver and permission diagnostics (`GET /api/monitoring/diagnostics`).
  - Thread-isolated Scapy packet sniffer with non-blocking lifecycle controls (Start, Pause, Resume, Stop).
  - Layer 2 through Layer 7 deep packet inspection (TCP flags, UDP, ICMP, DNS domain/QTYPE, HTTP method/path, TLS ClientHello SNI).
  - Bidirectional 5-tuple flow aggregation with TCP state machine and 10,000-flow LRU memory limit.
  - SQLite session and flow persistence (`capture_sessions` and `network_flows` tables).

- [x] **3. Network Intrusion Detection System (Stage 3)**
  - **Rule A (`RULE-SCAN-001`):** Vertical scan and horizontal sweep reconnaissance detection.
  - **Rule B (`RULE-DOS-001`):** High-rate TCP SYN flood, UDP flood, ICMP flood, and bandwidth saturation detection.
  - **Rule C (`RULE-DDOS-001`):** Multi-source traffic concentration detection with objective, non-hallucinated labeling.
  - **Rule D (`RULE-BRUTE-001`):** Authentication attempt velocity detection against SSH, RDP, FTP, DB, and web auth endpoints.
  - **Rule E (`RULE-SUSP-001`):** Suspicious backdoor port detection (4444, 31337, 5555, 6667) and abused TLD detection.
  - **Rule F (`RULE-ANOM-001`):** RFC 793 TCP flag anomaly detection (NULL, FIN, Xmas, SYN+FIN) and RFC 1035 DNS anomaly detection.
  - Deduplication and cooldown suppression to eliminate alert fatigue.
  - SQLite persistence across all 14 mandatory detection fields (`detection_events` table).
  - Authenticated REST APIs for detection event retrieval, rule configuration, and analyst triage with RBAC.

- [x] **4. Correlation, AI, Reporting & Simulation Lab (Stages 4 - 8)**
  - Cross-protocol correlation clustering multi-stage events into unified attack storylines (`StoryModel`).
  - Multi-dimensional Isolation Forest anomaly scoring implemented in pure NumPy.
  - Shannon entropy calculation detecting encrypted C2 tunneling in DNS streams.
  - One-click CSV and JSON executive security reports (`/api/reports/csv`).
  - Host firewall defense integration (`/api/response/block`) with timed auto-expiration and localhost protection guard.
  - Built-in safe Attack Simulation Lab emitting real loopback traffic across 6 standardized scenarios with safety allowlist.
  - Unified React 19 dashboard with live WebSocket telemetry streaming.

- [x] **5. Code & Test Integrity**
  - **102 Automated Tests Passing** (`python backend/tests/run_all_tests.py`).
  - **Zero Database Drift:** Production `backend/crossguard.db` SHA-256 hash verified identical (`cd17d4ec036276dd71f237264e8bb7a749e569bc7ecf94b8f616441364e58136`).
  - **Clean Frontend Build:** Vite 8.2.1 production compilation completed with 0 errors.
