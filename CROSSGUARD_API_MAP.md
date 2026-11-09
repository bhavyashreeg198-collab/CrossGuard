# CROSSGUARD — Complete REST & WebSocket API Specification

**Document Version:** 1.0.0  
**Date:** November 9, 2026  
**Status:** Architecture Blueprint  
**Base URL:** `http://localhost:8000`  
**WebSocket URL:** `ws://localhost:8000/ws`

---

## 1. Overview & Current vs Target Comparison

### 1.1. Current Minimal API (Existing in `backend/main.py`)
Currently, `backend/main.py` exposes only five endpoints:
- `GET /` — Service status check.
- `GET /api/stats` — Fabricated KPI metrics (`1482920 + total_events`).
- `GET /api/events` — Read from SQLite `events` table with basic limit.
- `GET /api/stories` — Read from SQLite `stories` table.
- `DELETE /api/events` — Purges `events` table (unprotected).

### 1.2. Target Production API Design
The target production architecture expands this into a full SOC REST API with role-based access control, request schema validation, real-time WebSockets, and zero mock fallbacks.

All protected endpoints require:
```http
Authorization: Bearer <jwt_access_token>
```

---

## 2. API Endpoint Catalogue

### 2.1. Authentication & Access Control (`/api/auth`)

#### `POST /api/auth/login`
- **Description:** Primary authentication endpoint. Validates username/email and primary password. Returns user info, supported 2FA challenges, or access token.
- **Request Body:**
  ```json
  {
    "username": "Bhavyashree K.",
    "password": "SecureMasterPassword"
  }
  ```
- **Response (200 OK — First factor passed, 2FA required):**
  ```json
  {
    "status": "2fa_required",
    "sessionId": "sess-894102-uuid",
    "requiredFactors": 2,
    "availableMethods": ["pin", "passkey", "otp", "security_question"]
  }
  ```
- **Response (200 OK — Fully authenticated):**
  ```json
  {
    "status": "authenticated",
    "accessToken": "eyJhbGciOi...",
    "tokenType": "bearer",
    "expiresIn": 28800,
    "user": {
      "id": "USR-001",
      "username": "Bhavyashree K.",
      "email": "bhavyashree.soc@crossguard.corp",
      "role": "LEAD_ANALYST"
    }
  }
  ```

#### `POST /api/auth/verify-2fa`
- **Description:** Verifies secondary authentication factor (6-digit PIN, OTP, passkey response, or security question answer).
- **Request Body:**
  ```json
  {
    "sessionId": "sess-894102-uuid",
    "method": "pin",
    "answer": "894102"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "status": "authenticated",
    "accessToken": "eyJhbGciOi...",
    "user": { ... }
  }
  ```

#### `GET /api/auth/me`
- **Description:** Returns the profile and permissions of the currently authenticated analyst.
- **Headers:** `Authorization: Bearer <token>`
- **Response (200 OK):** Current user object with active roles and permissions.

---

### 2.2. Overview & Dashboard Analytics (`/api/dashboard`)

#### `GET /api/dashboard/stats`
- **Description:** Computes real, live KPI metrics dynamically from database tables and packet counters.
- **Query Parameters:** None.
- **Response (200 OK):**
  ```json
  {
    "totalEvents": 4821,
    "totalEventsTrend": "+14.2% in last 1h",
    "activeIncidents": 3,
    "activeIncidentsTrend": "1 Critical, 2 High",
    "criticalThreats": 12,
    "criticalThreatsTrend": "4 mitigated, 8 active",
    "monitoredConnections": 348,
    "monitoredConnectionsTrend": "2 active interfaces",
    "anomaliesDetected": 27,
    "anomaliesTrend": "Shannon entropy > 4.2",
    "systemHealthPercent": 99.4,
    "systemHealthStatus": "Optimal (Packet Engine Synced)"
  }
  ```

#### `GET /api/dashboard/traffic`
- **Description:** Aggregates real bandwidth and throughput data over requested time windows.
- **Query Parameters:** `range` (enum: `1h`, `6h`, `24h`, `7d`).
- **Response (200 OK):**
  ```json
  {
    "range": "1h",
    "series": [
      { "time": "14:00", "inboundMbps": 42.4, "outboundMbps": 18.2, "packetsPerSec": 1420 },
      { "time": "14:15", "inboundMbps": 58.1, "outboundMbps": 24.6, "packetsPerSec": 2180 }
    ]
  }
  ```

#### `GET /api/dashboard/protocol-breakdown`
- **Description:** Real packet distribution by protocol calculated from captured flows.
- **Response (200 OK):**
  ```json
  [
    { "protocol": "TCP", "packetCount": 18400, "byteCount": 24500000, "percentage": 52.4 },
    { "protocol": "UDP", "packetCount": 9200, "byteCount": 11200000, "percentage": 26.2 },
    { "protocol": "DNS", "packetCount": 5400, "byteCount": 3800000, "percentage": 15.4 },
    { "protocol": "HTTP", "packetCount": 1800, "byteCount": 1800000, "percentage": 5.1 },
    { "protocol": "SSH", "packetCount": 320, "byteCount": 280000, "percentage": 0.9 }
  ]
  ```

---

### 2.3. Live Monitoring & Packet Capture (`/api/monitoring`)

#### `GET /api/monitoring/interfaces`
- **Description:** Discovers and lists all physical and virtual network adapters available on the host machine using `psutil` and Scapy.
- **Response (200 OK):**
  ```json
  [
    {
      "id": "eth0",
      "name": "Ethernet",
      "description": "Intel(R) Ethernet Connection I219-LM",
      "addresses": ["192.168.1.100"],
      "mac": "00:1A:2B:3C:4D:5E",
      "isUp": true,
      "speedMbps": 1000
    },
    {
      "id": "loopback",
      "name": "Loopback Pseudo-Interface 1",
      "description": "Software Loopback Interface",
      "addresses": ["127.0.0.1"],
      "mac": "00:00:00:00:00:00",
      "isUp": true,
      "speedMbps": 10000
    }
  ]
  ```

#### `POST /api/monitoring/start`
- **Description:** Initiates real background packet capture on the specified interface.
- **Request Body:**
  ```json
  {
    "interface": "Ethernet",
    "promiscuous": true,
    "bpfFilter": "tcp or udp or icmp",
    "maxBufferSizeMb": 512
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "status": "started",
    "sessionId": "CAP-2026-1109-01",
    "interface": "Ethernet",
    "timestamp": "2026-11-09T16:00:00Z"
  }
  ```

#### `POST /api/monitoring/stop`
- **Description:** Gracefully stops active packet capture and flushes the ring buffer.
- **Response (200 OK):**
  ```json
  {
    "status": "stopped",
    "capturedPackets": 14280,
    "droppedPackets": 0,
    "durationSeconds": 184
  }
  ```

#### `GET /api/monitoring/status`
- **Description:** Returns current capture status, packet rates, memory usage, and drop statistics.

---

### 2.4. Network Traffic & Flow Intelligence (`/api/network`)

#### `GET /api/network/flows`
- **Description:** Lists tracked active bidirectional network flows (5-tuples).
- **Query Parameters:** `limit`, `protocol`, `minRisk`, `search`.
- **Response (200 OK):**
  ```json
  [
    {
      "flowId": "FLW-10492",
      "sourceIp": "192.168.1.50",
      "sourcePort": 54102,
      "destIp": "1.1.1.1",
      "destPort": 53,
      "protocol": "DNS",
      "packetsSent": 48,
      "bytesSent": 3840,
      "state": "ESTABLISHED",
      "riskScore": 14,
      "firstSeen": "2026-11-09T15:50:00Z",
      "lastSeen": "2026-11-09T15:58:30Z"
    }
  ]
  ```

#### `GET /api/network/top-talkers`
- **Description:** Calculates highest bandwidth and packet volume hosts.
- **Response (200 OK):** Array of top source and destination IPs with traffic volume and share percentage.

---

### 2.5. Security Events & Log Explorer (`/api/events`)

#### `GET /api/events`
- **Description:** Retrieves paginated, filterable security events from the database.
- **Query Parameters:**
  - `page` (default: 1)
  - `limit` (default: 50, max: 500)
  - `severity` (enum: `critical`, `high`, `medium`, `low`, `info`)
  - `protocol` (enum: `TCP`, `UDP`, `DNS`, `HTTP`, `TLS`, `SSH`, `ICMP`, `SMB`)
  - `sourceIp`, `destIp`, `search`, `status`
  - `startDate`, `endDate`
- **Response (200 OK):**
  ```json
  {
    "total": 482,
    "page": 1,
    "pageSize": 50,
    "events": [
      {
        "id": "EVT-10024",
        "timestamp": "2026-11-09 15:48:22",
        "severity": "critical",
        "eventType": "DNS High-Entropy C2 Tunneling",
        "sourceIp": "192.168.1.100",
        "sourcePort": 58120,
        "sourceCountry": "Internal",
        "destIp": "194.135.25.9",
        "destPort": 53,
        "destHostname": "ns1.dark-c2.cc",
        "protocol": "DNS",
        "riskScore": 96,
        "status": "active",
        "description": "Continuous high-entropy TXT query detected.",
        "mitreId": "T1071.004",
        "mitreTactic": "Command and Control",
        "rawPayload": "a1b2c3d4e5f6g7h8.dark-c2.cc",
        "flaggedByAi": true,
        "anomalyScore": 0.94,
        "packetCount": 420,
        "bytesTransferred": "142 KB",
        "interface": "Ethernet"
      }
    ]
  }
  ```

#### `GET /api/events/{eventId}`
- **Description:** Returns full metadata and raw hex/ASCII payload fragment for an event.

#### `DELETE /api/events`
- **Description:** Purges event telemetry buffer. Restricted to `ADMIN` role.
- **Headers:** `Authorization: Bearer <admin_token>`

---

### 2.6. Threat Detection Rules (`/api/detections`)

#### `GET /api/detections/rules`
- **Description:** Lists all loaded signature, behavioral, protocol, and anomaly detection rules.
- **Response (200 OK):**
  ```json
  [
    {
      "id": "RULE-SQLI-01",
      "name": "SQL Injection Pattern in HTTP URI/Body",
      "category": "Web Application Attacks",
      "engine": "SIGNATURE",
      "severity": "critical",
      "mitreId": "T1190",
      "mitreTechnique": "Exploit Public-Facing Application",
      "enabled": true,
      "description": "Detects classic union-based and boolean SQL injection sequences.",
      "triggerCount": 14,
      "lastTriggered": "2026-11-09T15:42:11Z"
    }
  ]
  ```

#### `PATCH /api/detections/rules/{ruleId}`
- **Description:** Enables, disables, or updates severity/threshold for a rule.
- **Request Body:**
  ```json
  { "enabled": false }
  ```

---

### 2.7. Attack Stories & Incidents (`/api/stories` & `/api/incidents`)

#### `GET /api/stories`
- **Description:** Returns dynamic attack stories reconstructed by the correlation engine.
- **Response (200 OK):**
  ```json
  [
    {
      "id": "INC-2026-1109-01",
      "title": "Correlated Multi-Protocol Infiltration & Data Exfiltration",
      "sourceIp": "194.26.29.112",
      "sourceGeo": "External Hostile Autonomous System",
      "targetAssets": ["192.168.1.100 (Gateway)", "192.168.1.5 (Database)"],
      "correlatedEventsCount": 18,
      "protocols": ["TCP", "HTTP", "DNS"],
      "firstSeen": "2026-11-09 15:20:00",
      "lastSeen": "2026-11-09 15:58:00",
      "riskScore": 94,
      "status": "Investigating",
      "summary": "Correlated kill-chain progression from initial web reconnaissance to SQL injection and DNS exfiltration.",
      "whyCorrelated": [
        "Identical origin IP across HTTP and DNS alerts within 38-minute window.",
        "SQL injection attempt succeeded by abnormal DNS Shannon entropy.",
        "Temporal sequence aligns with MITRE ATT&CK progression."
      ],
      "recommendedAction": "Enforce immediate perimeter firewall drop on 194.26.29.112.",
      "stages": [
        {
          "id": "STG-1",
          "stageNumber": 1,
          "title": "Perimeter Port Sweep & Enumeration",
          "timestamp": "15:20:12",
          "protocol": "TCP",
          "description": "Stealth SYN scan across common listening ports.",
          "mitreTechnique": "T1046: Network Service Discovery",
          "severity": "medium",
          "evidence": "Observed 124 SYN probes in 10 seconds.",
          "eventId": "EVT-10001"
        }
      ]
    }
  ]
  ```

---

### 2.8. Alerts & Notifications (`/api/alerts`)

#### `GET /api/alerts`
- **Description:** Returns prioritized SOC alert notifications with status (`unresolved`, `acknowledged`, `escalated`).

#### `POST /api/alerts/{alertId}/acknowledge`
- **Description:** Acknowledges an alert with timestamp and analyst user ID.

#### `POST /api/alerts/{alertId}/escalate`
- **Description:** Escalates an alert to a formal investigation incident.

---

### 2.9. Threat Intelligence (`/api/intelligence`)

#### `GET /api/intelligence/reputation`
- **Description:** Scores reputation of queried IP, domain, or hash.
- **Query Parameters:** `indicator` (e.g. `185.220.101.44`), `type` (`ip`, `domain`, `sha256`).
- **Response (200 OK):**
  ```json
  {
    "indicator": "185.220.101.44",
    "type": "ip",
    "threatScore": 92,
    "category": "Tor Exit Node / Scanner",
    "asn": "AS206238",
    "country": "Germany (DE)",
    "isTor": true,
    "associatedTactics": ["T1090.003: Multi-hop Proxy"],
    "cachedAt": "2026-11-09T15:30:00Z"
  }
  ```

---

### 2.10. AI Security Analysis (`/api/ai`)

#### `POST /api/ai/analyze-event`
- **Description:** Sends verified security event and raw payload to local Ollama (`llama3.1:8b` or `qwen2.5-coder:7b`) for contextual security analysis.
- **Request Body:**
  ```json
  {
    "eventId": "EVT-10024",
    "model": "llama3.1:8b"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "eventId": "EVT-10024",
    "modelUsed": "llama3.1:8b",
    "executiveSummary": "The packet payload exhibits serialized DNS query data with Shannon entropy 4.94, characteristic of DNS tunneling tools (e.g., Iodine or dnscat2).",
    "technicalAnalysis": "The subdomains contain base64 encoded blocks structured as data frames...",
    "mitreAlignment": ["T1071.004: DNS Tunneling"],
    "recommendedActions": [
      "Sinkhole domain ns1.dark-c2.cc on internal recursive resolvers.",
      "Inspect source endpoint for unauthorized processes binding UDP 53."
    ],
    "confidenceScore": 0.95
  }
  ```

#### `POST /api/ai/query`
- **Description:** Natural-language SOC analyst inquiry over stored telemetry.
- **Request Body:**
  ```json
  {
    "prompt": "Show me any hosts performing SSH brute force in the last hour and what they did after."
  }
  ```

---

### 2.11. SOC Case Investigations (`/api/investigations`)

#### `GET /api/investigations`
- **Description:** Lists all active investigation cases.

#### `POST /api/investigations/{caseId}/notes`
- **Description:** Appends a persistent analyst note to an investigation case.
- **Request Body:**
  ```json
  {
    "text": "Quarantined host 192.168.1.100 at core switch. Memory dump initiated."
  }
  ```

#### `PATCH /api/investigations/{caseId}/status`
- **Description:** Updates case status (`New`, `Investigating`, `Resolved`, `False Positive`).

---

### 2.12. Active Threat Response & Firewall (`/api/response`)

#### `POST /api/response/block-ip`
- **Description:** Authorized firewall action. Enforces a temporary or permanent block rule via Windows `netsh` or lab firewall. Requires analyst confirmation.
- **Request Body:**
  ```json
  {
    "targetIp": "194.26.29.112",
    "durationMinutes": 60,
    "reason": "SQL Injection & Brute Force Attack",
    "approvedBy": "Bhavyashree K."
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "status": "applied",
    "ruleName": "CrossGuard_Drop_194.26.29.112",
    "firewall": "Windows Advanced Firewall",
    "expiresAt": "2026-11-09T17:00:00Z",
    "actionId": "ACT-9021"
  }
  ```

#### `POST /api/response/unblock-ip`
- **Description:** Manually removes a firewall block rule.

---

### 2.13. Attack Simulation Lab (`/api/simulator`)

#### `GET /api/simulator/scenarios`
- **Description:** Lists all authorized attack simulation scenarios across the 10 required categories.

#### `POST /api/simulator/execute`
- **Description:** Safely launches a controlled attack simulation scenario against an explicitly allowlisted target.
- **Request Body:**
  ```json
  {
    "scenarioId": "SCEN-DNS-TUNNEL",
    "targetIp": "127.0.0.1",
    "rateLimitPps": 20,
    "durationSeconds": 10
  }
  ```

#### `POST /api/simulator/stop`
- **Description:** Immediate emergency abort for all active simulations.

---

### 2.14. System Health & Infrastructure (`/api/system`)

#### `GET /api/system/health`
- **Description:** Host health telemetry retrieved via `psutil`.
- **Response (200 OK):**
  ```json
  {
    "cpuUsagePercent": 14.2,
    "memoryUsedPercent": 48.6,
    "diskAvailableGb": 182.4,
    "networkRxBps": 142050,
    "networkTxBps": 48200,
    "activeThreads": 8,
    "daemons": {
      "packetCapture": "RUNNING",
      "detectionEngine": "RUNNING",
      "correlationEngine": "RUNNING",
      "ollamaService": "CONNECTED"
    }
  }
  ```

---

### 2.15. Real-Time WebSockets (`/ws`)

#### Channel: `/ws/live-stream`
- **Type:** Bi-directional JSON stream.
- **Client to Server:** Optional filter subscription `{ "interface": "Ethernet", "minSeverity": "high" }`.
- **Server to Client:**
  - `packet`: Real-time monitored packet frame.
  - `event`: High-severity security detection event.
  - `kpi`: Updated dashboard counter tick.
  - `alert`: Urgent threat notification (> 25% risk).

---

*End of API Specification.*
