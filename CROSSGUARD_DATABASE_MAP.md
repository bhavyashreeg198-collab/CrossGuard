# CROSSGUARD — Complete Database Schema & Migration Specification

**Document Version:** 1.0.0  
**Date:** November 9, 2026  
**Database Engines Supported:** SQLite (Development / Standalone) & PostgreSQL (Production)  
**ORM Layer:** SQLAlchemy 2.0+ with Pydantic v2 validation models

---

## 1. Existing Database Schema Analysis

### 1.1. Existing Database File: `backend/crossguard.db`
The existing SQLite database contains two tables:

#### Table: `events`
```sql
CREATE TABLE events (
    id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    severity TEXT NOT NULL,
    eventType TEXT NOT NULL,
    sourceIp TEXT NOT NULL,
    sourcePort INTEGER,
    sourceCountry TEXT,
    destIp TEXT NOT NULL,
    destPort INTEGER,
    destHostname TEXT,
    protocol TEXT NOT NULL,
    riskScore INTEGER NOT NULL,
    status TEXT NOT NULL,
    description TEXT NOT NULL,
    mitreId TEXT,
    mitreTactic TEXT,
    rawPayload TEXT,
    flaggedByAi BOOLEAN,
    anomalyScore REAL,
    packetCount INTEGER,
    bytesTransferred TEXT,
    interface TEXT
);
```

#### Table: `stories`
```sql
CREATE TABLE stories (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    sourceIp TEXT NOT NULL,
    sourceGeo TEXT,
    targetAssets TEXT NOT NULL,          -- JSON serialized string
    correlatedEventsCount INTEGER NOT NULL,
    protocols TEXT NOT NULL,             -- JSON serialized string
    firstSeen TEXT NOT NULL,
    lastSeen TEXT NOT NULL,
    riskScore INTEGER NOT NULL,
    status TEXT NOT NULL,
    summary TEXT NOT NULL,
    whyCorrelated TEXT NOT NULL,         -- JSON serialized string
    recommendedAction TEXT NOT NULL,
    stages TEXT NOT NULL                 -- JSON serialized string
);
```

### 1.2. Legacy Prototype Database: `legacy_prototype/security_monitor.db`
Contains `events` with columns:
`id`, `timestamp`, `source_ip`, `destination_ip`, `protocol`, `event_type`, `severity`, `risk`, `description`, `status`.

---

## 2. Data Preservation & Migration Strategy

Per Non-Negotiable Rule 3C and Phase 1 specifications:
1. **No Data Loss:** All existing rows in `backend/crossguard.db` (5 initial events and 1 story) will be preserved and migrated into the new schema.
2. **Schema Normalization:** The schema will be formalized using SQLAlchemy declarative models.
3. **Password Security Migration:** Existing plaintext credentials in `config/credentials.json` will be migrated into a secure `users` table:
   - Master Password (`CrossGuard@2026`) hashed using bcrypt.
   - 6-digit PIN (`894102`) hashed using bcrypt.
   - Security question answer (`eBPF`) hashed using bcrypt.
   - Role set to `ADMIN` / `LEAD_ANALYST`.

---

## 3. Target Production Relational Schema

```mermaid
erDiagram
    USERS ||--o{ AUDIT_LOGS : performs
    USERS ||--o{ INVESTIGATION_CASES : assigned_to
    USERS ||--o{ ANALYST_NOTES : writes
    USERS ||--o{ RESPONSE_ACTIONS : approves

    CAPTURE_SESSIONS ||--o{ NETWORK_FLOWS : captures
    NETWORK_FLOWS ||--o{ EVENTS : generates

    DETECTION_RULES ||--o{ EVENTS : triggers

    STORIES ||--o{ STORY_STAGES : contains
    STORIES ||--o{ INVESTIGATION_CASES : originates
    EVENTS ||--o{ STORY_STAGES : evidence_for

    INVESTIGATION_CASES ||--o{ ANALYST_NOTES : logs
    INVESTIGATION_CASES ||--o{ CASE_EVIDENCE : collects

    EVENTS ||--o{ ALERTS : triggers
    EVENTS ||--o{ RESPONSE_ACTIONS : targets
```

---

## 4. Entity Definitions & DDL Specifications

### 4.1. Users & Authentication Table (`users`)
Stores analyst identities, bcrypt hashes, MFA state, and RBAC roles.

```sql
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    pin_hash TEXT,
    role TEXT NOT NULL DEFAULT 'ANALYST',     -- 'ADMIN', 'LEAD_ANALYST', 'ANALYST', 'READONLY'
    passkey_enabled BOOLEAN DEFAULT 1,
    passkey_credential_id TEXT,
    security_question TEXT,
    security_answer_hash TEXT,
    is_first_time_login BOOLEAN DEFAULT 1,
    is_active BOOLEAN DEFAULT 1,
    created_at TEXT NOT NULL,
    last_login_at TEXT
);

CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_users_email ON users(email);
```

### 4.2. Immutable Audit Trail Table (`audit_logs`)
Maintains compliance and traceability for all administrative, response, and analyst actions.

```sql
CREATE TABLE audit_logs (
    id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    user_id TEXT,
    username TEXT NOT NULL,
    action TEXT NOT NULL,                     -- e.g. 'LOGIN', 'RULE_TOGGLE', 'FIREWALL_BLOCK', 'SIMULATION_START'
    resource_type TEXT NOT NULL,              -- e.g. 'FIREWALL', 'DETECTION_RULE', 'USER'
    resource_id TEXT,
    details TEXT,                             -- JSON payload of parameters
    ip_address TEXT,
    status TEXT NOT NULL                      -- 'SUCCESS', 'DENIED', 'FAILED'
);

CREATE INDEX idx_audit_timestamp ON audit_logs(timestamp DESC);
CREATE INDEX idx_audit_user ON audit_logs(user_id);
```

### 4.3. Network Capture Sessions Table (`capture_sessions`)
Records active and historical interface capture runs.

```sql
CREATE TABLE capture_sessions (
    id TEXT PRIMARY KEY,
    interface_name TEXT NOT NULL,
    started_at TEXT NOT NULL,
    stopped_at TEXT,
    status TEXT NOT NULL,                     -- 'RUNNING', 'STOPPED', 'ERROR'
    total_packets INTEGER DEFAULT 0,
    total_bytes INTEGER DEFAULT 0,
    dropped_packets INTEGER DEFAULT 0,
    bpf_filter TEXT,
    pcap_path TEXT
);
```

### 4.4. Network Flows Table (`network_flows`)
Tracks stateful bidirectional Layer-4 connections (5-tuples).

```sql
CREATE TABLE network_flows (
    id TEXT PRIMARY KEY,
    session_id TEXT REFERENCES capture_sessions(id) ON DELETE SET NULL,
    source_ip TEXT NOT NULL,
    source_port INTEGER NOT NULL,
    dest_ip TEXT NOT NULL,
    dest_port INTEGER NOT NULL,
    protocol TEXT NOT NULL,                   -- 'TCP', 'UDP', 'ICMP'
    state TEXT NOT NULL,                      -- 'SYN_SENT', 'ESTABLISHED', 'FIN_WAIT', 'CLOSED'
    packets_in INTEGER DEFAULT 0,
    packets_out INTEGER DEFAULT 0,
    bytes_in INTEGER DEFAULT 0,
    bytes_out INTEGER DEFAULT 0,
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL,
    duration_seconds REAL DEFAULT 0.0,
    risk_score INTEGER DEFAULT 0
);

CREATE INDEX idx_flows_5tuple ON network_flows(source_ip, dest_ip, protocol);
CREATE INDEX idx_flows_last_seen ON network_flows(last_seen DESC);
```

### 4.5. Normalized Security Events Table (`events`)
Core repository of all detected threat occurrences, mapped directly to the frontend's `SecurityEvent` interface.

```sql
CREATE TABLE events (
    id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    severity TEXT NOT NULL,                   -- 'critical', 'high', 'medium', 'low', 'info'
    eventType TEXT NOT NULL,
    sourceIp TEXT NOT NULL,
    sourcePort INTEGER,
    sourceCountry TEXT,
    destIp TEXT NOT NULL,
    destPort INTEGER,
    destHostname TEXT,
    protocol TEXT NOT NULL,
    riskScore INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',    -- 'active', 'mitigated', 'investigating', 'closed'
    description TEXT NOT NULL,
    mitreId TEXT,
    mitreTactic TEXT,
    rawPayload TEXT,
    flaggedByAi BOOLEAN DEFAULT 0,
    anomalyScore REAL DEFAULT 0.0,
    packetCount INTEGER DEFAULT 1,
    bytesTransferred TEXT,
    interface TEXT,
    flow_id TEXT REFERENCES network_flows(id) ON DELETE SET NULL,
    rule_id TEXT REFERENCES detection_rules(id) ON DELETE SET NULL,
    is_simulation BOOLEAN DEFAULT 0
);

CREATE INDEX idx_events_timestamp ON events(timestamp DESC);
CREATE INDEX idx_events_severity ON events(severity);
CREATE INDEX idx_events_source_ip ON events(sourceIp);
CREATE INDEX idx_events_dest_ip ON events(destIp);
CREATE INDEX idx_events_protocol ON events(protocol);
CREATE INDEX idx_events_risk ON events(riskScore DESC);
```

### 4.6. Detection Rules Table (`detection_rules`)
Configuration-driven detection rules with triggers count and enabled toggles.

```sql
CREATE TABLE detection_rules (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,                   -- 'Reconnaissance', 'Credential Access', 'Web', 'DoS', etc.
    engine TEXT NOT NULL,                     -- 'SIGNATURE', 'BEHAVIOUR', 'ANOMALY', 'PROTOCOL'
    severity TEXT NOT NULL,
    mitre_id TEXT,
    mitre_technique TEXT,
    enabled BOOLEAN DEFAULT 1,
    description TEXT NOT NULL,
    condition_pattern TEXT NOT NULL,          -- Regex pattern, condition expression, or threshold JSON
    threshold_count INTEGER DEFAULT 1,
    window_seconds INTEGER DEFAULT 60,
    trigger_count INTEGER DEFAULT 0,
    last_triggered_at TEXT,
    created_at TEXT NOT NULL
);
```

### 4.7. Correlated Attack Stories Table (`stories`)
Reconstructed multi-stage attack storylines generated by the correlation engine.

```sql
CREATE TABLE stories (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    sourceIp TEXT NOT NULL,
    sourceGeo TEXT,
    targetAssets TEXT NOT NULL,               -- JSON array of targets
    correlatedEventsCount INTEGER NOT NULL,
    protocols TEXT NOT NULL,                  -- JSON array of protocols
    firstSeen TEXT NOT NULL,
    lastSeen TEXT NOT NULL,
    riskScore INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'Investigating', -- 'New', 'Investigating', 'Resolved', 'False Positive'
    summary TEXT NOT NULL,
    whyCorrelated TEXT NOT NULL,              -- JSON array of correlation rationales
    recommendedAction TEXT NOT NULL,
    stages TEXT NOT NULL,                     -- JSON array of attack stages
    created_at TEXT NOT NULL
);

CREATE INDEX idx_stories_risk ON stories(riskScore DESC);
CREATE INDEX idx_stories_source ON stories(sourceIp);
```

### 4.8. Alerts & Notifications Table (`alerts`)
Real-time prioritized alert notifications.

```sql
CREATE TABLE alerts (
    id TEXT PRIMARY KEY,
    event_id TEXT REFERENCES events(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    rule_triggered TEXT NOT NULL,
    severity TEXT NOT NULL,
    risk_score INTEGER NOT NULL,
    source_ip TEXT NOT NULL,
    dest_ip TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'unresolved', -- 'unresolved', 'acknowledged', 'escalated'
    acknowledged_by TEXT,
    acknowledged_at TEXT
);

CREATE INDEX idx_alerts_status ON alerts(status);
CREATE INDEX idx_alerts_timestamp ON alerts(timestamp DESC);
```

### 4.9. SOC Investigation Cases & Notes (`investigations` & `case_notes`)

```sql
CREATE TABLE investigations (
    id TEXT PRIMARY KEY,
    incident_id TEXT REFERENCES stories(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    owner TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'New',       -- 'New', 'Investigating', 'Resolved', 'False Positive'
    priority TEXT NOT NULL,                   -- 'P1_CRITICAL', 'P2_HIGH', 'P3_MEDIUM', 'P4_LOW'
    target_asset TEXT NOT NULL,
    source_actor TEXT NOT NULL,
    risk_score INTEGER NOT NULL,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL,
    sla_expires_at TEXT NOT NULL
);

CREATE TABLE case_notes (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
    author TEXT NOT NULL,
    role TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    text TEXT NOT NULL
);

CREATE TABLE case_evidence (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
    event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
    evidence_type TEXT NOT NULL,              -- 'PACKET_PAYLOAD', 'DNS_LOG', 'FLOW_RECORD'
    description TEXT NOT NULL,
    captured_at TEXT NOT NULL
);
```

### 4.10. Active Threat Response & Firewall Rules (`response_actions`)

```sql
CREATE TABLE response_actions (
    id TEXT PRIMARY KEY,
    target_ip TEXT NOT NULL,
    action_type TEXT NOT NULL,                -- 'DROP_IP', 'RATE_LIMIT', 'ISOLATE_HOST'
    firewall_system TEXT NOT NULL,            -- 'NETSH_ADVFIREWALL', 'NFTABLES', 'SIMULATED'
    rule_name TEXT NOT NULL,
    applied_at TEXT NOT NULL,
    expires_at TEXT,
    status TEXT NOT NULL,                     -- 'ACTIVE', 'EXPIRED', 'ROLLED_BACK'
    approved_by TEXT NOT NULL,
    reason TEXT NOT NULL
);

CREATE INDEX idx_response_target ON response_actions(target_ip);
CREATE INDEX idx_response_status ON response_actions(status);
```

### 4.11. Simulation Scenarios & Lab Logs (`simulation_runs`)

```sql
CREATE TABLE simulation_runs (
    id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL,
    scenario_name TEXT NOT NULL,
    category TEXT NOT NULL,                   -- 'Reconnaissance', 'Credential Access', etc.
    target_ip TEXT NOT NULL,
    packets_generated INTEGER DEFAULT 0,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    status TEXT NOT NULL,                     -- 'RUNNING', 'COMPLETED', 'ABORTED', 'FAILED'
    safety_allowlisted BOOLEAN DEFAULT 1,
    detected_by_pipeline BOOLEAN DEFAULT 0,
    resulting_event_id TEXT REFERENCES events(id) ON DELETE SET NULL
);
```

---

## 5. Data Retention & Maintenance

1. **Ring Buffer & Log Rotation:** Packet captures and raw payloads older than 30 days are automatically pruned, keeping aggregated flow statistics.
2. **Database Backup Routine:** Automatic backup copies of `crossguard.db` saved before migrations or purges.
3. **Audit Trail Immutability:** `audit_logs` table has no delete or update queries in normal application logic.

*End of Database Specification.*
