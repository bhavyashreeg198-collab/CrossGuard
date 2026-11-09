# CROSSGUARD — Comprehensive Phase 0 Codebase Audit Report

**Document Version:** 1.0.0  
**Audit Date:** November 9, 2026  
**Auditor Role:** Senior Cybersecurity Software Architect & Lead SOC Engineer  
**Project:** CrossGuard — Cross-Protocol Network Security & Threat Intelligence Platform  
**Target Git Branch:** `feature/crossguard-soc-engine`  
**Workspace Location:** `C:\Users\Bhavyashree\Desktop\crossGuard`

---

## 1. Executive Summary & Audit Objectives

CrossGuard is designed as an enterprise-grade Security Operations Centre (SOC) platform combining Network Intrusion Detection (NIDS), Security Information & Event Management (SIEM), AI-assisted threat analysis, cross-protocol correlation, and real-time response.

The codebase was thoroughly audited across frontend, backend, database, scripts, dependencies, and configuration. The primary finding of Phase 0 is:

> **Core Audit Finding:** The frontend presents a high-fidelity, polished, and comprehensive SOC dashboard UI. However, the system is presently operating almost entirely on **static mock data, synthetic math random generators, simulated alert gates, and client-side credential checks**. The backend consists of a minimal FastAPI script with 5 hardcoded seed events, a hardcoded attack story, and fabricated dashboard statistics. An adjacent Flask server is running an unrelated Playwright web crawler with Ollama.
>
> To fulfill the project requirements, CrossGuard must be transformed from a UI simulation into an **authentic, verifiable SOC platform** where real packets are captured from actual interfaces, parsed across protocols, evaluated by modular detection rules, dynamically correlated into attack stories, enriched by threat intelligence and local LLM evidence analysis, and responded to through controlled firewall mechanisms.

---

## 2. Repository & Workspace State

- **Active Workspace Directory:** `C:\Users\Bhavyashree\Desktop\crossGuard`
- **Git Repository Initialized:** Yes (`C:\Users\Bhavyashree\Desktop\crossGuard\.git`)
- **Baseline Commit:** `chore: baseline import of existing CrossGuard codebase` (Commit ID: baseline)
- **Active Working Branch:** `feature/crossguard-soc-engine`
- **Archived Prototype:** Preserved in `legacy_prototype/` (containing initial academic scripts: `db.py`, `detection.py`, `simulator.py`, `security_monitor.db`)

### Directory Tree Overview:
```
crossGuard/
├── .figma/                 # Figma Make configuration and runtime scripts
├── .gitattributes          # Line ending and attribute normalization
├── .gitignore              # Node, build, and Python venv/cache exclusions
├── .mise.toml              # Node and pnpm toolchain version pins
├── AGENTS.md               # Figma Make app developer guidelines
├── CLAUDE.md               # Quick command notes
├── README.md               # Project overview and legacy setup instructions
├── backend/
│   ├── agent.py            # Playwright + Ollama web-form automation script
│   ├── crossguard.db       # SQLite database (events & stories tables)
│   ├── main.py             # FastAPI REST service (port 8000)
│   ├── requirements.txt    # Misconfigured python dependencies list
│   └── server.py           # Flask + Socket.IO server (port 5000)
├── config/
│   └── credentials.json    # Plaintext credentials configuration file
├── legacy_prototype/       # Archived original academic prototype
│   ├── db.py               # SQLite event store helper
│   ├── detection.py        # Prototype rule-based correlation
│   ├── main.py             # Prototype FastAPI endpoints
│   ├── security_monitor.db # Prototype database file
│   └── simulator.py        # Prototype synthetic event generator
├── node_modules/           # Installed frontend dependencies
├── package.json            # React 19, Tailwind v4, Vite 8, Recharts, Lucide
├── package-lock.json       # Node lockfile
├── pnpm-lock.yaml          # PNPM lockfile
├── setup.bat / setup.ps1   # Interactive Windows setup wizards
├── start_crossguard.bat/ps1# Dual-process launcher script
├── test_agent.py           # Playwright automation debug test
├── test_e2e.py             # Playwright end-to-end test
├── test_page/index.html    # HTML test page for web-form crawler
├── tsconfig.json           # TypeScript configuration
├── vite.config.ts          # Vite build config with Tailwind v4 & Figma plugin
└── src/
    ├── App.tsx             # Root React component managing dashboard state
    ├── index.css           # Tailwind v4 entrypoint & CSS custom properties
    ├── main.tsx            # React DOM mounting entrypoint
    ├── socket.ts           # Socket.IO client configured for port 5000 (orphaned)
    ├── vite-env.d.ts       # Vite client types
    ├── components/
    │   ├── auth/           # AuthGateModal.tsx (client-side MFA modal)
    │   ├── common/         # Modals, RiskMeter, SeverityBadge, Toast
    │   └── layout/         # Sidebar.tsx, TopNav.tsx
    │   └── views/          # 11 Dashboard Views:
    │       ├── OverviewView.tsx
    │       ├── LiveMonitoringView.tsx
    │       ├── NetworkTrafficView.tsx
    │       ├── ThreatDetectionView.tsx
    │       ├── AttackStoriesView.tsx
    │       ├── AiAnalysisView.tsx
    │       ├── AlertsView.tsx
    │       ├── EventLogsView.tsx
    │       ├── InvestigationView.tsx
    │       ├── ReportsView.tsx
    │       └── SettingsView.tsx
    ├── data/
    │   └── mockSecurityData.ts # 36KB of mock events, rules, health, cases
    ├── services/
    │   └── api.ts          # Frontend API service with mock fallbacks & merging
    └── types/
        └── security.ts     # TypeScript interfaces for security domain
```

---

## 3. Existing Architecture Analysis

### Frontend Architecture
- **Framework:** React 19.0.0 with TypeScript 5.7.0.
- **Styling:** Tailwind CSS v4.0.0 using `@tailwindcss/vite` plugin without legacy `tailwind.config.js`.
- **Data Visualization:** Recharts 3.10.1 (`AreaChart`, `BarChart`, `PieChart`, `LineChart`).
- **Icons:** Lucide React 1.49.0.
- **State Management:** Pure React state hooks (`useState`, `useEffect`) managed primarily in `App.tsx` and distributed via props.
- **Navigation:** Single-page view switcher via `currentTab` string in `App.tsx`.
- **Health Check / Compilation:** Verified clean compile (`npx tsc --noEmit` exits with 0 errors).

### Backend Architecture
- **Primary Backend (`backend/main.py`):**
  - Framework: FastAPI 0.135.3 running on Uvicorn (port 8000).
  - Database: Direct `sqlite3` driver accessing `backend/crossguard.db`.
  - CORS: Open to all origins (`*`).
  - Endpoints Implemented:
    - `GET /` — Root service status.
    - `GET /api/stats` — Hardcoded KPI statistics with arithmetic offset.
    - `GET /api/events` — Reads from SQLite `events` table with basic limit/severity filtering.
    - `GET /api/stories` — Reads from SQLite `stories` table with JSON deserialization.
    - `DELETE /api/events` — Purges all rows from `events` table (unprotected).
  - Missing Endpoints: No `/api/auth`, `/api/monitoring`, `/api/detections`, `/api/alerts`, `/api/intelligence`, `/api/ai`, `/api/investigations`, `/api/response`, `/api/simulator`, `/api/reports`, `/api/system`.

- **Secondary Backend (`backend/server.py` & `backend/agent.py`):**
  - Framework: Flask 3.1.3 + Flask-SocketIO 5.6.1 (port 5000).
  - Purpose: Automation agent using Playwright to scrape, classify, and solve web-form questions using Ollama or regex fallbacks.
  - Conflict / Disconnection: This server is entirely unrelated to network security monitoring. `src/socket.ts` points to this port (`5000`), but no React component actually imports or listens to `src/socket.ts`.

---

## 4. Functionality Inventory

| Component / Feature | Current Implementation Status | Underlying Data Source | Verdict |
| :--- | :--- | :--- | :--- |
| **Authentication Interface** | Client-side modal (`AuthGateModal.tsx`) | `localStorage` and `DEFAULT_AUTH_CONFIG` | **Simulated / Insecure** |
| **Overview Dashboard** | Functional React UI with KPIs, charts, and table | Static `INITIAL_KPI_METRICS` + `backend/main.py` formula | **Fabricated Metrics** |
| **Live Monitoring View** | Packet table and traffic charts | JavaScript `setInterval()` with `Math.random()` | **Fabricated Telemetry** |
| **Network Traffic View** | Protocol breakdown and Top Talkers | Hardcoded arrays in component & `mockSecurityData.ts` | **Hardcoded Mock** |
| **Threat Detection Rules** | Rule table with toggle controls | Hardcoded array (`MOCK_DETECTION_RULES`), state in React | **Nonfunctional Engine** |
| **Attack Stories View** | Multi-stage kill-chain visualization | 1 seeded story in DB merged with `MOCK_ATTACK_STORIES` | **Predefined / Static** |
| **AI Analysis View** | Model metrics and false positive review | Hardcoded `MOCK_AI_METRICS` & static queue | **Mock AI Responses** |
| **Alerts View** | List with search, acknowledge, and escalate | Hardcoded `MOCK_ALERTS` managed in React state | **No Backend Persistence** |
| **Event Logs View** | Filterable log table and client-side CSV export | Merged SQLite seed events + `MOCK_SECURITY_EVENTS` | **Partially Live / Seeded** |
| **Investigations View** | Case timeline, notes editor, status switcher | `MOCK_INVESTIGATION_CASE` managed in local React state | **No Backend Persistence** |
| **Reports View** | Executive metrics, CSV export, PDF print | Static CSV string template & `window.print()` | **Non-dynamic Export** |
| **Settings View** | Profile, thresholds, and purge buffer | React form state + `DELETE /api/events` | **Partially Functional** |
| **Threat Interceptor Modal** | Modal with Allow/Block choices & simulated email | Local React state; no real packet dropping or firewall | **Simulated Gate** |
| **Command Search Modal** | Keyboard shortcut (`Ctrl+K`) search dialog | Filters local events, stories, and rules | **Functional UI** |
| **Risk Meter & Badges** | Reusable visual components | React SVG and CSS styling | **Functional UI** |

---

## 5. Comprehensive Mock and Hardcoded Data Inventory

In accordance with Non-Negotiable Rule 3A, the following mock and fabricated data structures have been cataloged:

### 5.1. `src/data/mockSecurityData.ts` (Entire File)
1. `INITIAL_KPI_METRICS`: Hardcoded `totalEvents: 1482920`, `criticalThreats: 18`, `anomaliesDetected: 142`, `monitoredConnections: 42891`, `systemHealthPercent: 99.85`.
2. `MOCK_TRAFFIC_DATA`: Synthetic bandwidth arrays for `1h`, `6h`, `24h`, and `7d`.
3. `PROTOCOL_STATS`: Fixed percentages (HTTPS 48.2%, TCP 24.1%, DNS 14.8%, SSH 6.4%, SMB 4.2%, UDP 2.3%).
4. `SEVERITY_STATS`: Static counts (Critical 18, High 42, Medium 118, Low 340).
5. `MOCK_THREAT_TIMELINE_MARKERS`: Predefined markers for DNS exfiltration, brute force, and port scans.
6. `MOCK_SECURITY_EVENTS`: 5 fabricated events (`EVT-8941`, `EVT-8940`, `EVT-8939`, `EVT-8938`, `EVT-8937`).
7. `MOCK_ATTACK_STORIES`: 2 predefined attack campaigns (`INC-2026-0841` "Operation SilentHydra", `INC-2026-0840` "Conti/BlackCat Lateral Ransomware Drill").
8. `MOCK_SYSTEM_HEALTH`: 6 hardcoded daemons (eBPF, Suricata, Zeek, AutoEncoder, Kafka, PostgreSQL).
9. `MOCK_DETECTION_RULES`: 10 hardcoded rules (`RULE-001` through `RULE-010`).
10. `MOCK_AI_METRICS`: Hardcoded model metrics (Precision 96.4%, Recall 94.1%, F1 95.2%, Latency 14.2ms).
11. `MOCK_ALERTS`: 4 static notifications (`ALT-4401` through `ALT-4404`).
12. `MOCK_INVESTIGATION_CASE`: Pre-filled case `CASE-2026-0841` with notes and evidence.

### 5.2. `backend/main.py`
1. Line 90–205: Hardcoded seed data automatically inserted on database initialization.
2. Line 224–244: `get_stats()` calculates fake metrics:
   ```python
   "totalEvents": 1482920 + total_events,
   "activeIncidents": max(7, active_incidents),
   "criticalThreats": max(18, critical_threats),
   "monitoredConnections": 42891,
   "anomaliesDetected": 142,
   "systemHealthPercent": 99.85,
   ```

### 5.3. `src/services/api.ts`
1. Lines 127–134: Active injection of mock events into live backend results:
   ```typescript
   for (const demo of MOCK_SECURITY_EVENTS) {
     if (!merged.some((m) => m.id === demo.id)) merged.push(demo);
   }
   ```
2. Lines 197–203: Active injection of mock attack stories into live backend results.
3. Fallback to mock data whenever backend is offline without alerting the analyst that data is simulated.

### 5.4. `src/App.tsx`
1. Lines 123–200: `handleTriggerAttackSimulation` uses an in-memory dictionary (`attackMap`) to fabricate events locally rather than dispatching test traffic.
2. Lines 245–264: `handleAllowThreat` and `handleBlockThreat` modify React memory state only.

### 5.5. `src/components/views/LiveMonitoringView.tsx`
1. Lines 171–217: Continuous timer generating randomized synthetic packet entries (`PKT-XXXX`) with `Math.random()`.

### 5.6. `src/components/views/NetworkTrafficView.tsx`
1. Lines 32–55: Hardcoded `topTalkers`, `portBreakdown`, and `tcpFlagDistribution`.

### 5.7. `src/components/views/AiAnalysisView.tsx`
1. Lines 41–83: Hardcoded `reviewQueue` items and `scoreDistributionData`.

### 5.8. `src/components/views/ReportsView.tsx`
1. Lines 28–50: Hardcoded CSV export data arrays.

---

## 6. Missing Functionality Inventory (Per 18 Required Platform Capabilities)

| # | Required Objective | Missing Architecture / Components Required |
| :- | :--- | :--- |
| **1** | **Real-time network monitoring** | Interface enumerator (`psutil.net_if_addrs`), packet sniffer worker, flow rate calculation, live metric aggregation. |
| **2** | **Actual packet capture** | Scapy / raw socket capture service, capture session lifecycle (start, pause, stop), ring buffers, PCAP persistence. |
| **3** | **Network protocol analysis** | Layer-4 and Layer-7 decoders (TCP flags, UDP datagrams, DNS query/answer parser, HTTP headers/URIs, TLS handshake SNI/cipher inspection, SSH banner detection, ICMP types, SMB share parsing). |
| **4** | **Intrusion detection** | Core detection pipeline evaluating normalized packets against configured rules. |
| **5** | **Signature-based detection** | Pattern matching on payloads (SQLi regex, XSS tags, path traversal, malicious User-Agents, Nmap TCP signatures). |
| **6** | **Behaviour-based detection** | Stateful connection tracking (brute-force failure thresholding, port sweep counting, rapid connection attempts). |
| **7** | **Anomaly detection** | Statistical baselines (Shannon entropy calculation for DNS tunneling/exfiltration, packet size z-scores, volume spikes). |
| **8** | **Cross-protocol event correlation**| Multi-stage temporal engine grouping events across different protocols (e.g. TCP scan -> SSH brute force -> SMB execution -> DNS exfiltration) within sliding time windows. |
| **9** | **Attack reconstruction** | Dynamic attack story builder generating attack stages, target asset graphs, and kill-chain timelines from correlated events. |
| **10**| **Threat intelligence integration** | Local IOC cache, MITRE ATT&CK technique mapping database, IP/domain reputation scoring, abuse feed ingestion. |
| **11**| **AI-powered security analysis** | Real integration with local Ollama (`llama3.1:8b`, `qwen2.5-coder:7b`) for evidence explanation, hypothesis generation, and SOC remediation advice. |
| **12**| **Real-time security alerts** | Real-time WebSocket event broadcaster pushing new detections, audio/visual threshold alerts, and desktop notifications. |
| **13**| **SOC investigation management** | Persistent investigation cases with analyst assignment, evidence locker, timestamped notes, and status lifecycle. |
| **14**| **Controlled attack simulation** | Lab manager generating observable, safe test traffic (Scapy crafting, DNS queries, controlled HTTP probes) to verified target addresses. |
| **15**| **Actual authorized threat response**| Response controller managing IP blocklists, local Windows firewall / netsh / nftables rule generation, analyst approval gate, and automatic rollback expiration. |
| **16**| **Security reporting** | Backend report generation generating dynamic CSVs and downloadable PDF summaries from verified database records. |
| **17**| **Secure authentication** | Backend JWT authentication, bcrypt/Argon2 password hashing, RBAC enforcement on all routes, session invalidation. |
| **18**| **Infrastructure health monitoring** | Real system telemetries (CPU load, memory utilization, disk I/O, network bandwidth, process status) via `psutil`. |

---

## 7. Security Issues & Vulnerabilities

1. **Plaintext Master Password & PIN:**
   - `config/credentials.json` contains:
     ```json
     {
       "passwordHash": "CrossGuard@2026",
       "pin": "894102",
       "securityAnswer": "eBPF"
     }
     ```
   - In `install.bat` and `start_crossguard.bat`, passwords and PINs are printed to terminal output.
2. **Client-Side Authentication Bypass:**
   - `AuthGateModal.tsx` evaluates authentication solely inside React state. Anyone can bypass authentication by typing `sessionStorage.setItem('crossguard_auth_session', 'true')` in browser devtools.
3. **Unprotected API Endpoints:**
   - `backend/main.py` has no authentication headers or tokens. Anyone on the local network can call `DELETE /api/events` and wipe the database.
4. **Permissive CORS Configuration:**
   - `CORSMiddleware` is configured with `allow_origins=["*"]` and `allow_credentials=True`.
5. **No Input Validation / SQL Injection Surface:**
   - Raw parameter interpolation in endpoints without Pydantic query schema validation.
6. **No Audit Trails:**
   - Administrative and defensive actions (rule toggle, event deletion, threat approval) leave zero audit logs.

---

## 8. Dependency Corrections

### Current Python Environment vs Requirements
The current `backend/requirements.txt` has:
```
flask>=3.0
flask-cors>=4.0
flask-socketio>=5.0
playwright>=1.40
pydantic>=2.0
ollama>=0.4
```

### Necessary Corrections:
1. **Missing Production Dependencies:**
   - `fastapi` and `uvicorn` (currently missing from requirements.txt despite running `main.py`).
   - `scapy` (needed for network interface sniffing and packet crafting).
   - `sqlalchemy` (needed for structured ORM, relational mapping, and migrations).
   - `passlib[bcrypt]` or `bcrypt` (needed for secure password hashing).
   - `pyjwt` or `python-jose` (needed for secure JWT access tokens).
   - `psutil` (for system health metrics and interface discovery — already in global env, must be formalized in requirements).
   - `httpx` (for async HTTP requests).
   - `pytest` (for automated testing).
2. **Elimination of Architecture Redundancy:**
   - Flask and Flask-SocketIO were running a parallel service on port 5000. All backend REST and WebSocket communication should be unified under FastAPI on port 8000, eliminating port confusion.

---

## 9. Conclusion of Phase 0 Audit

CrossGuard has a viable UI and visual layout. However, to operate as a functional SOC platform, all mock data layers must be replaced with real backend services, packet capture engines, correlation pipelines, and evidence-driven AI analysis.

Proceed to review `CROSSGUARD_IMPLEMENTATION_PLAN.md`, `CROSSGUARD_API_MAP.md`, and `CROSSGUARD_DATABASE_MAP.md` for the detailed execution architecture.
