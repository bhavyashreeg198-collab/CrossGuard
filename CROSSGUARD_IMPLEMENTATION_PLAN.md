# CROSSGUARD — Master Engineering Implementation Plan

**Document Version:** 1.0.0  
**Date:** November 9, 2026  
**Architect:** Senior Cybersecurity Software Architect & Lead SOC Engineer  
**Project:** CrossGuard SOC Platform  
**Target Architecture Branch:** `feature/crossguard-soc-engine`

---

## 1. Architectural Strategy & Guiding Principles

CrossGuard is undergoing transformation into a full-fidelity Security Operations Centre (SOC) platform. The implementation adheres strictly to the following core tenets:

1. **Zero Mock Data in Production Mode:** Every KPI, packet stream, detection rule, alert notification, attack story, and system health status must be computed from real, traceable data sources.
2. **Modular Architecture:** The backend will be organized into specialized, cohesive sub-packages (`core`, `api`, `collectors`, `processing`, `detection`, `correlation`, `intelligence`, `ai`, `response`, `simulator`).
3. **Frontend Preservation:** The existing React 19 UI, Tailwind v4 design system, Recharts data displays, and view layouts will be strictly preserved. Existing components will be wired directly to backend REST endpoints and WebSocket feeds.
4. **Safety & Isolation:** Attack simulations and active threat responses must be restricted to explicitly authorized lab targets and network interfaces, with rate limiting, safety controllers, and emergency abort controls.
5. **Traceability:** Every alert and attack storyline must point directly to normalized event records and packet payload evidence stored in the database.

---

## 2. Target Backend Directory Structure

The backend will be organized progressively into the modular target layout:

```
backend/
├── main.py                     # FastAPI application factory, middleware, router mounts, lifecycle
├── requirements.txt            # Unified production dependencies
│
├── core/                       # Core system configuration & security
│   ├── __init__.py
│   ├── config.py               # Pydantic Settings (ENV variables, secrets, timeouts, interface defaults)
│   ├── database.py             # SQLAlchemy engine, session maker, base model, migration helpers
│   ├── security.py             # Bcrypt hashing, JWT token issuance/validation, password policies
│   ├── logging.py              # Structured JSON logging with audit trail formatting
│   └── websocket.py            # WebSocket connection manager, channel broadcasting, client registry
│
├── api/                        # REST API endpoint route definitions
│   ├── __init__.py
│   ├── auth.py                 # Login, MFA challenge verification, token refresh, current user info
│   ├── dashboard.py            # Real-time aggregated KPI metrics & trend calculation
│   ├── monitoring.py           # Network interface enumeration, capture start/pause/stop
│   ├── network.py              # Flow analytics, top talkers, protocol stats, bandwidth telemetry
│   ├── events.py               # Security event search, pagination, detail retrieval, export
│   ├── detections.py           # Detection rule management, rule toggle, rule execution logs
│   ├── incidents.py            # Correlated incident records and attack story endpoints
│   ├── alerts.py               # Security alerts, acknowledgment, escalation
│   ├── intelligence.py         # IOC search, reputation lookup, MITRE ATT&CK matrix mapping
│   ├── investigations.py       # SOC case management, analyst notes, evidence locker, status lifecycle
│   ├── response.py             # Firewall rule management, IP block/allow actions, audit history
│   ├── simulation.py           # Lab scenario launcher, execution monitoring, emergency stop
│   ├── reports.py              # Report generation, PDF render, CSV export
│   └── system.py               # Real host hardware telemetry (psutil: CPU, RAM, disk, network)
│
├── collectors/                 # Telemetry & packet ingestion
│   ├── __init__.py
│   ├── packet_capture.py       # Scapy / raw socket capture worker, ring buffer, interface handler
│   ├── flow_tracker.py         # 5-tuple bidirectional network flow aggregator
│   ├── zeek_collector.py       # Zeek log ingestion (conn.log, dns.log, http.log) adapter
│   └── suricata_collector.py   # Suricata eve.json ingestion adapter
│
├── processing/                 # Event normalization & enrichment
│   ├── __init__.py
│   ├── event_normalizer.py     # Unifies packets/logs into standard CrossGuard SecurityEvent schema
│   ├── event_validator.py      # Schema enforcement, IP sanitization, timestamp validation
│   └── event_pipeline.py       # Queue-driven pipeline routing normalized events to engines
│
├── detection/                  # Multi-layer threat detection engine
│   ├── __init__.py
│   ├── engine.py               # Master detection orchestrator
│   ├── signature_engine.py     # Pattern & regex matcher (SQLi, XSS, path traversal, CVE patterns)
│   ├── behaviour_engine.py     # Stateful trackers (port sweeps, brute force thresholds, rate surges)
│   ├── anomaly_engine.py       # Statistical deviations (Shannon entropy, z-scores, volume spikes)
│   ├── protocol_engine.py      # Protocol violations (malformed DNS, HTTP method anomalies, TCP flag combos)
│   └── rules/                  # Configurable detection rule definitions (JSON/YAML)
│       ├── reconnaissance.yaml
│       ├── credential_access.yaml
│       ├── lateral_movement.yaml
│       ├── exfiltration.yaml
│       └── dos_attacks.yaml
│
├── correlation/                # Cross-protocol correlation & kill-chain reconstruction
│   ├── __init__.py
│   ├── engine.py               # Master correlation engine (sliding window, source/target clustering)
│   ├── temporal.py             # Time-delta sequence analysis
│   ├── entity_graph.py         # Asset and IP relationship graph (NetworkX)
│   └── attack_story.py         # Reconstructs dynamic multi-stage attack storylines from linked events
│
├── intelligence/               # Threat intelligence & reputation
│   ├── __init__.py
│   ├── mitre.py                # MITRE ATT&CK Enterprise Matrix database & taxonomy mapping
│   ├── reputation.py           # IP/domain reputation evaluation & scoring
│   ├── feeds.py                # Threat feed ingestion (threat intel feeds, known bad actors)
│   └── cache.py                # TTLCache with expiration for reputation queries
│
├── ai/                         # Evidence-based AI analysis
│   ├── __init__.py
│   ├── ollama.py               # Local Ollama client (`llama3.1:8b`, `qwen2.5-coder:7b`)
│   ├── analyzer.py             # Security event & payload explainer
│   ├── investigator.py         # SOC incident summary & hypothesis generator
│   └── query_engine.py         # Natural language SOC queries over event database
│
├── response/                   # Active threat response & mitigation
│   ├── __init__.py
│   ├── engine.py               # Response orchestrator
│   ├── firewall.py             # Local firewall adapter (Windows `netsh advfirewall` / Linux `nftables`)
│   ├── approval.py             # Analyst approval gate for actions
│   └── audit.py                # Immutable audit logger for defensive interventions
│
├── simulator/                  # Attack Simulation Lab
│   ├── __init__.py
│   ├── lab_manager.py          # Lab environment state, target allowlist verification
│   ├── scenario_manager.py     # Pre-built scenarios across 10 MITRE categories
│   ├── traffic_generator.py    # Safe, observable packet craft & traffic emission (Scapy/sockets)
│   └── safety_controller.py    # Strict target validation, rate limiter, emergency kill switch
│
└── tests/                      # Automated test suite
    ├── unit/
    ├── integration/
    └── e2e/
```

---

## 3. Phase-by-Phase Execution Roadmap

### Phase 1: Backend Foundation & Security Core
- **Objectives:** Establish centralized configuration, database management, migrations, secure authentication, role-based access control (RBAC), and structured logging.
- **Tasks:**
  1. Create `backend/core/config.py` using `pydantic-settings`.
  2. Create `backend/core/database.py` with SQLAlchemy models and SQLite connection pooling.
  3. Create `backend/core/security.py` with bcrypt hashing and JWT token management.
  4. Create `backend/core/logging.py` for structured audit logs.
  5. Implement `backend/api/auth.py` providing `/api/auth/login`, `/api/auth/verify-2fa`, `/api/auth/me`.
  6. Migrate existing credentials safely: hash the master password (`CrossGuard@2026`) and PIN with bcrypt into database table `users`.
  7. Add automated unit tests for authentication, hashing, and token verification.

### Phase 2: Real Network Monitoring & Packet Capture
- **Objectives:** Implement interface discovery, interface selection, packet capture, flow tracking, and capture lifecycle.
- **Tasks:**
  1. Create `backend/collectors/packet_capture.py` utilizing Scapy / raw sockets / psutil to discover real network interfaces (`Ethernet`, `Wi-Fi`, `Loopback`, `VMware adapters`).
  2. Implement threaded packet capture worker with ring buffer and flow metrics aggregation.
  3. Create `backend/collectors/flow_tracker.py` for 5-tuple bidirectional session tracking (TCP state, bytes, packets).
  4. Create `backend/api/monitoring.py` providing endpoints:
     - `GET /api/monitoring/interfaces` — lists actual network adapters with IP, MAC, status.
     - `POST /api/monitoring/start` — starts live capture on selected interface.
     - `POST /api/monitoring/stop` — pauses/stops capture.
     - `GET /api/monitoring/status` — current capture session statistics.
  5. Implement `backend/core/websocket.py` for live packet and metric streaming to the dashboard.

### Phase 3: Protocol Analysis & Event Normalization
- **Objectives:** Deep parse Layer-4 and Layer-7 protocols and normalize all events into a unified schema.
- **Tasks:**
  1. Build protocol parsers:
     - TCP: Flag analysis (SYN, ACK, FIN, RST, PSH, URG), sequence pacing, window sizes.
     - UDP: Datagram size, port mapping.
     - DNS: QNAME, QTYPE (A, AAAA, TXT, MX), query entropy, NXDOMAIN responses.
     - HTTP: Method (GET, POST, PUT, DELETE), URI parameters, headers, User-Agent, status codes.
     - TLS: Handshake inspection, Server Name Indication (SNI), cipher suite.
     - SSH: Protocol version exchange, banner strings, connection frequency.
     - ICMP: Echo request/reply, unreachable, TTL exceeded.
     - SMB: Header detection, dialect negotiation, named pipe access patterns.
  2. Create `backend/processing/event_normalizer.py` implementing the common event schema:
     - `id`, `timestamp`, `severity`, `eventType`, `sourceIp`, `sourcePort`, `destIp`, `destPort`, `protocol`, `riskScore`, `mitreId`, `mitreTactic`, `rawPayload`, `packetCount`, `bytesTransferred`, `interface`, `flags`, `metadata`.
  3. Connect normalization pipeline to SQLite database persistence and WebSocket broadcaster.

### Phase 4: Multi-Layer Detection Engine
- **Objectives:** Implement signature-based, behaviour-based, statistical anomaly, and protocol-specific intrusion detection.
- **Tasks:**
  1. Create `backend/detection/signature_engine.py` with compiled regex rules for SQL injection, XSS, path traversal, command injection, and known exploit patterns.
  2. Create `backend/detection/behaviour_engine.py` with stateful sliding-window counters for:
     - Port sweeps (horizontal / vertical scans across thresholds).
     - SSH and HTTP brute-force credential sprays.
     - SYN/UDP volumetric flood thresholds.
  3. Create `backend/detection/anomaly_engine.py` with:
     - Shannon entropy calculation for DNS query labels (flags tunneling when entropy > 4.2).
     - Packet payload size z-score calculation.
  4. Create `backend/detection/protocol_engine.py` detecting RFC protocol violations (e.g., unexpected TCP flag combinations like SYN-FIN, XMAS scans).
  5. Create YAML/JSON rule loader in `backend/detection/rules/` allowing dynamic rule updates.
  6. Create `backend/api/detections.py` to enable/disable rules and inspect execution logs.

### Phase 5: Cross-Protocol Correlation & Attack Reconstruction
- **Objectives:** Correlate disparate events into coherent multi-stage attack storylines and incidents.
- **Tasks:**
  1. Create `backend/correlation/temporal.py` for sliding-window time analysis (e.g. 15–45 minute windows).
  2. Create `backend/correlation/entity_graph.py` using NetworkX to track relationships between source actors, pivot points (bastion hosts), and target servers.
  3. Create `backend/correlation/attack_story.py` to classify correlated sequences into MITRE kill-chain stages:
     - Stage 1: Reconnaissance (e.g. Port Scan)
     - Stage 2: Initial Access / Credential Access (e.g. SSH Brute Force)
     - Stage 3: Lateral Movement (e.g. SMB Tree Connect)
     - Stage 4: Exfiltration / Impact (e.g. DNS Tunneling)
  4. Calculate composite campaign risk score and generate actionable remediation recommendations.
  5. Expose dynamic storylines via `GET /api/stories` and `GET /api/incidents`.

### Phase 6: Threat Intelligence & MITRE ATT&CK Integration
- **Objectives:** Ingest external feeds, map indicators to MITRE tactics, score IP/domain reputations.
- **Tasks:**
  1. Create `backend/intelligence/mitre.py` loading the MITRE ATT&CK v14+ matrix taxonomy with tactics, techniques, and mitigation references.
  2. Create `backend/intelligence/reputation.py` providing scoring based on known bad CIDRs, Tor exit node lists, and reputation heuristics.
  3. Implement caching with TTL (`backend/intelligence/cache.py`) to prevent redundant lookups.
  4. Create `backend/api/intelligence.py` for analyst searches on IPs, domains, and IOCs.

### Phase 7: Evidence-Based AI Security Analysis
- **Objectives:** Integrate local Ollama (`llama3.1:8b`, `qwen2.5-coder:7b`) for real contextual analysis of stored security events.
- **Tasks:**
  1. Create `backend/ai/ollama.py` to communicate directly with local Ollama API on `http://localhost:11434`.
  2. Create `backend/ai/analyzer.py` providing structured analysis of specific security events:
     - Attack mechanism explanation based on actual packet bytes.
     - Confidence score calculation.
     - Severity verification.
  3. Create `backend/ai/investigator.py` to generate incident triage summaries and concrete SOC playbooks.
  4. Implement `backend/ai/query_engine.py` for natural-language SOC queries against SQLite events.
  5. Ensure strict separation between model hypotheses and verified event records.

### Phase 8: Frontend & Backend Integration
- **Objectives:** Connect all existing frontend views to the real backend APIs, eliminating mock fallbacks.
- **Tasks:**
  1. Rewrite `src/services/api.ts` to consume real REST endpoints without merging `MOCK_SECURITY_EVENTS`.
  2. Connect `App.tsx` to WebSocket for real-time live events and KPI updates.
  3. Wire `OverviewView.tsx` to `/api/dashboard/stats` and `/api/dashboard/traffic`.
  4. Wire `LiveMonitoringView.tsx` to `/api/monitoring/stream` and `/api/monitoring/control`.
  5. Wire `NetworkTrafficView.tsx` to `/api/network/flows` and `/api/network/protocols`.
  6. Wire `ThreatDetectionView.tsx` to `/api/detections/rules`.
  7. Wire `AttackStoriesView.tsx` to `/api/stories`.
  8. Wire `AiAnalysisView.tsx` to `/api/ai/analyze` and Ollama models.
  9. Wire `AlertsView.tsx` to `/api/alerts`.
  10. Wire `EventLogsView.tsx` to `/api/events` with real server-side pagination and filters.
  11. Wire `InvestigationView.tsx` to `/api/investigations`.
  12. Wire `SettingsView.tsx` to `/api/settings` and `/api/auth/profile`.
  13. Add real Threat Intelligence, Response Center, Simulation Lab, and System Health navigation tabs.

### Phase 9: Attack Simulation Lab
- **Objectives:** Provide a controlled, safe environment for generating observable cyber attack patterns.
- **Tasks:**
  1. Create `backend/simulator/lab_manager.py` enforcing target allowlists (e.g. `127.0.0.1`, `localhost`, explicit lab VM subnets like `VMware VMnet`).
  2. Implement 10 standardized attack simulation scenarios:
     - Reconnaissance: TCP SYN port sweep, host discovery.
     - Credential Attacks: SSH brute force simulation, HTTP basic auth spray.
     - DoS Indicators: Controlled SYN flood burst, UDP flood burst.
     - Web Attacks: SQLi URI injection, XSS reflection payload, directory traversal (`../../etc/passwd`).
     - Network Attacks: ARP anomaly simulation, DNS spoofing indicators.
     - Malware/C2: DNS tunneling TXT query burst with high entropy.
     - Lateral Movement: SMB execution indicator simulation.
     - Data Exfiltration: Large chunked HTTP upload simulation.
     - Privilege Escalation: Sudo abuse telemetry simulation.
     - Multi-stage APT: Sequential correlated kill-chain scenario.
  3. Ensure simulation traffic passes through actual network interfaces and is independently captured and analyzed by the detection engine.
  4. Provide Emergency Stop button that halts traffic generators immediately.

### Phase 10: Authorized Threat Response & Mitigation
- **Objectives:** Execute actual, authorized firewall actions with rollback and analyst oversight.
- **Tasks:**
  1. Create `backend/response/firewall.py` integrating Windows `netsh advfirewall` (or lab Linux `nftables`/`iptables` in VM).
  2. Create `backend/response/approval.py` requiring analyst authentication before rule activation.
  3. Implement automatic rule expiration (e.g., temporary 15-minute block) and rollback.
  4. Log all response actions to immutable audit table.

### Phase 11: SOC Investigation Lifecycle & Dynamic Reporting
- **Objectives:** Provide persistent case notes, evidence attachment, SLA tracking, and dynamic PDF/CSV reports.
- **Tasks:**
  1. Create `backend/api/investigations.py` with case assignment, evidence locker, and note history.
  2. Create `backend/api/reports.py` generating dynamic CSV exports and audit-compliant PDF executive reports.

### Phase 12: Hardening, Security Review & Deployment
- **Objectives:** System hardening, password policy, rate limiting, and automated regression testing.
- **Tasks:**
  1. Add rate limiting with `slowapi` on auth and simulation endpoints.
  2. Create automated end-to-end acceptance tests.
  3. Update setup scripts (`setup.bat`, `start_crossguard.bat`) to use hashed credentials and secure token exchanges.

---

## 4. Verification & Testing Matrix

| Capability | Phase | Verification Method | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **Authentication & RBAC** | Phase 1 | Pytest unit test + API login | Password hashed with bcrypt; JWT issued; invalid credentials rejected; protected routes return 401 without token. |
| **Interface Discovery** | Phase 2 | `GET /api/monitoring/interfaces` | Real host adapters listed with IP, MAC, MTU. |
| **Packet Capture** | Phase 2 | Start capture on Loopback/Ethernet | Real incoming packets parsed into timestamp, IP, protocol, length. |
| **Protocol Parsing** | Phase 3 | Inject test DNS & HTTP packets | Packet attributes (DNS QNAME, HTTP URI, TCP flags) extracted accurately into normalized event schema. |
| **Signatures & Anomalies** | Phase 4 | Send test SQLi payload & high-entropy DNS | Signature matches rule; Shannon entropy calculated > 4.2; detection event generated. |
| **Cross-Protocol Correlation**| Phase 5 | Send port scan followed by SSH brute force | Correlation engine groups events by IP; assigns kill-chain stages; creates attack story. |
| **Threat Intelligence** | Phase 6 | Query Tor exit node IP | Returns reputation score and MITRE technique T1090. |
| **Local Ollama AI** | Phase 7 | Submit event to `/api/ai/explain` | Returns analysis generated by local `llama3.1:8b` referencing actual packet payload. |
| **Dashboard WebSocket** | Phase 8 | Send packet during active capture | UI updates packet table without page refresh within 200ms. |
| **Simulation Lab** | Phase 9 | Trigger "DNS Tunneling" scenario | Real DNS queries emitted to target; monitoring pipeline captures them; rule triggers alert. |
| **Firewall Response** | Phase 10 | Block test IP via response modal | Firewall rule created; traffic dropped; action recorded in audit log; rule expires on timeout. |
| **Investigation Persistence**| Phase 11 | Add analyst note and refresh | Note remains stored in database and linked to case ID. |
