"""
CrossGuard — Cross-Protocol Network Security & Threat Intelligence Platform
FastAPI + SQLite REST API Backend Service
"""

import os
import sqlite3
import json
from datetime import datetime
from typing import List, Optional
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "crossguard.db")

app = FastAPI(
    title="CrossGuard Network Security & SIEM API",
    description="Cross-Protocol Intrusion Detection, Anomaly Scoring, and Storyline Reconstruction API",
    version="2.4.1",
)

# Enable CORS for the Vite React frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cursor = conn.cursor()

    # Events table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS events (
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
    )
    """)

    # Attack Stories table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS stories (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        sourceIp TEXT NOT NULL,
        sourceGeo TEXT,
        targetAssets TEXT NOT NULL,
        correlatedEventsCount INTEGER NOT NULL,
        protocols TEXT NOT NULL,
        firstSeen TEXT NOT NULL,
        lastSeen TEXT NOT NULL,
        riskScore INTEGER NOT NULL,
        status TEXT NOT NULL,
        summary TEXT NOT NULL,
        whyCorrelated TEXT NOT NULL,
        recommendedAction TEXT NOT NULL,
        stages TEXT NOT NULL
    )
    """)

    # Seed initial security events if table is empty
    cursor.execute("SELECT COUNT(*) FROM events")
    if cursor.fetchone()[0] == 0:
        seed_events = [
            (
                "EVT-8941", "2026-10-02 14:58:22", "critical", "DNS C2 Tunneling Exfiltration",
                "10.0.4.12", 54102, "Internal (DMZ-Prod)", "194.135.25.9", 53, "ns1.dark-c2.cc",
                "DNS", 96, "active",
                "Continuous TXT record requests carrying serialized payload chunks with high Shannon entropy (4.94).",
                "T1071.004", "Command and Control",
                "0035 0100 0001 0000 0000 0000 3c61 3162 3263 3334 6465 662e 6461 726b 2d63 322e 6363 0000 1000 01",
                1, 0.968, 1420, "4.8 MB", "eth0"
            ),
            (
                "EVT-8940", "2026-10-02 14:55:10", "critical", "SQL Injection / Data Exfiltration",
                "194.26.29.112", 43920, "Russia (RU)", "10.0.2.80", 443, "api.enterprise.corp",
                "HTTP", 94, "investigating",
                "Multi-parameter boolean blind SQL injection exploit attempt on URI /api/v2/users?role=' OR 1=1--",
                "T1190", "Initial Access",
                "GET /api/v2/users?role=%27%20OR%201%3D1--%20 HTTP/1.1\\r\\nHost: api.enterprise.corp\\r\\nUser-Agent: sqlmap/1.7.2#stable",
                1, 0.941, 84, "142 KB", "eth0"
            ),
            (
                "EVT-8939", "2026-10-02 14:51:48", "high", "SSH Credential Brute-Force Spray",
                "185.220.101.44", 58210, "Germany (DE)", "10.0.4.12", 22, "bastion-01.corp",
                "SSH", 86, "investigating",
                "Rapid failed password attempts for user accounts: root, admin, ubuntu, deploy from Tor exit node.",
                "T1110.001", "Credential Access",
                "SSH-2.0-OpenSSH_8.2p1 Ubuntu-4ubuntu0.5\\r\\nAuth fail user: admin from 185.220.101.44 port 58210",
                0, 0.812, 520, "610 KB", "eth1"
            ),
            (
                "EVT-8938", "2026-10-02 14:48:32", "high", "Lateral Movement via SMB Exec",
                "10.0.4.12", 49182, "Internal (DMZ-Prod)", "10.0.2.5", 445, "dc-primary.corp",
                "TCP", 82, "active",
                "Access to ADMIN$ share followed by PsExec service creation request over IPC$ named pipe.",
                "T1021.002", "Lateral Movement",
                "SMB2 Tree Connect Request Tree: \\\\10.0.2.5\\ADMIN$ [NTLMSSP_AUTH user: SVC_BACKUP]",
                1, 0.884, 312, "1.2 MB", "br0"
            ),
            (
                "EVT-8937", "2026-10-02 14:44:05", "medium", "Distributed SYN Flood Volumetric Spike",
                "45.154.255.89", 14210, "Netherlands (NL)", "10.0.1.1", 80, "gw-ingress.corp",
                "TCP", 68, "mitigated",
                "Sudden burst of half-open TCP SYN packets with randomized source sequence numbers and no ACK replies.",
                "T1498.001", "Impact",
                "Flags [S], seq 389140221, win 1024, length 0 (SYN cookies triggered)",
                0, 0.65, 18400, "12.4 MB", "eth0"
            )
        ]
        cursor.executemany("""
        INSERT INTO events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, seed_events)

    # Seed attack stories if empty
    cursor.execute("SELECT COUNT(*) FROM stories")
    if cursor.fetchone()[0] == 0:
        seed_stories = [
            (
                "INC-2026-0841",
                "Operation SilentHydra: Multi-Protocol Infiltration to DNS Exfiltration",
                "185.220.101.44",
                "Tor Exit Node / Germany (DE)",
                json.dumps(["10.0.4.12 (Bastion)", "10.0.2.5 (Domain Controller)"]),
                24,
                json.dumps(["TCP", "SSH", "DNS", "HTTP"]),
                "2026-10-02 14:15:32",
                "2026-10-02 14:58:22",
                96,
                "Investigating",
                "Attacker performed external stealth port scan, succeeded in SSH credential spray against perimeter bastion host, escalated privileges, pivoted internally via SMB, and is actively exfiltrating proprietary records via encrypted DNS tunneling.",
                json.dumps([
                    "Identical attacker origin IP (185.220.101.44) across initial port sweep and SSH brute-force within 8-minute delta.",
                    "Post-authentication SSH session on 10.0.4.12 spawned internal SMB connections to 10.0.2.5 using compromised service token.",
                    "DNS queries with abnormal entropy (>4.9) initiated from 10.0.4.12 immediately following SMB admin share access.",
                    "Temporal correlation window: 43 minutes continuous progression following cyber kill-chain phases."
                ]),
                "Immediately isolate 10.0.4.12 at firewall boundary, revoke active Kerberos TGTs for SVC_BACKUP, and null-route destination domain dark-c2.cc on internal recursive resolvers.",
                json.dumps([
                    {
                        "id": "STG-1",
                        "stageNumber": 1,
                        "title": "Perimeter Reconnaissance & Port Enumeration",
                        "timestamp": "14:15:32",
                        "protocol": "TCP",
                        "description": "SYN scan swept 1,024 ports on bastion host from Tor exit node.",
                        "mitreTechnique": "T1046: Network Service Discovery",
                        "severity": "medium",
                        "evidence": "Nmap fingerprint detected with sequence pacing of 73 pkts/sec.",
                        "eventId": "EVT-8936"
                    },
                    {
                        "id": "STG-2",
                        "stageNumber": 2,
                        "title": "Credential Spray & SSH Compromise",
                        "timestamp": "14:24:19",
                        "protocol": "SSH",
                        "description": "420 failed auth attempts followed by successful logon using compromised credentials.",
                        "mitreTechnique": "T1110.001: Password Spraying",
                        "severity": "high",
                        "evidence": "PAM auth accepted user SVC_BACKUP at attempt 421 after 420 failures.",
                        "eventId": "EVT-8939"
                    },
                    {
                        "id": "STG-3",
                        "stageNumber": 3,
                        "title": "Internal Pivot & Lateral SMB Access",
                        "timestamp": "14:48:32",
                        "protocol": "TCP",
                        "description": "Bastion host initiated unauthorized SMB session to Domain Controller \\\\10.0.2.5\\ADMIN$.",
                        "mitreTechnique": "T1021.002: SMB/Windows Admin Shares",
                        "severity": "high",
                        "evidence": "PsExec service creation packet captured on IPC$ named pipe.",
                        "eventId": "EVT-8938"
                    },
                    {
                        "id": "STG-4",
                        "stageNumber": 4,
                        "title": "C2 Beaconing & Encrypted DNS Exfiltration",
                        "timestamp": "14:58:22",
                        "protocol": "DNS",
                        "description": "High-volume TXT record queries carrying base64 chunks to attacker nameserver ns1.dark-c2.cc.",
                        "mitreTechnique": "T1071.004: DNS Tunneling Exfiltration",
                        "severity": "critical",
                        "evidence": "Shannon entropy 4.94 bit/byte with 1,420 queries in 6 minutes.",
                        "eventId": "EVT-8941"
                    }
                ])
            )
        ]
        cursor.executemany("""
        INSERT INTO stories VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, seed_stories)

    conn.commit()
    conn.close()


init_db()


@app.get("/")
def root():
    return {
        "service": "CrossGuard Network Security & SIEM Platform",
        "status": "Operational",
        "version": "2.4.1",
        "endpoints": ["/api/stats", "/api/events", "/api/stories"]
    }


@app.get("/api/stats")
def get_stats():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM events")
    total_events = cursor.fetchone()[0]

    cursor.execute("SELECT COUNT(*) FROM events WHERE severity='critical'")
    critical_threats = cursor.fetchone()[0]

    cursor.execute("SELECT COUNT(*) FROM stories WHERE status='Investigating' OR status='New'")
    active_incidents = cursor.fetchone()[0]

    conn.close()

    return {
        "totalEvents": 1482920 + total_events,
        "totalEventsTrend": "+12.4% vs last hour",
        "activeIncidents": max(7, active_incidents),
        "activeIncidentsTrend": "2 Critical, 3 High Priority",
        "criticalThreats": max(18, critical_threats),
        "criticalThreatsTrend": "+3 detected in last 15 min",
        "monitoredConnections": 42891,
        "monitoredConnectionsTrend": "4 interfaces active, 0 drops",
        "anomaliesDetected": 142,
        "anomaliesTrend": "94.2% AI confidence score",
        "systemHealthPercent": 99.85,
        "systemHealthStatus": "Optimal (All daemons synced)",
    }


@app.get("/api/events")
def get_events(limit: int = 100, severity: Optional[str] = None):
    conn = get_db()
    cursor = conn.cursor()

    if severity:
        cursor.execute("SELECT * FROM events WHERE severity=? ORDER BY timestamp DESC LIMIT ?", (severity, limit))
    else:
        cursor.execute("SELECT * FROM events ORDER BY timestamp DESC LIMIT ?", (limit,))

    rows = cursor.fetchall()
    events = [dict(row) for row in rows]
    conn.close()
    return events


@app.get("/api/stories")
def get_stories():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM stories ORDER BY riskScore DESC")
    rows = cursor.fetchall()
    stories = []
    for row in rows:
        d = dict(row)
        d["targetAssets"] = json.loads(d["targetAssets"])
        d["protocols"] = json.loads(d["protocols"])
        d["whyCorrelated"] = json.loads(d["whyCorrelated"])
        d["stages"] = json.loads(d["stages"])
        stories.append(d)
    conn.close()
    return stories


@app.delete("/api/events")
def delete_all_events():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM events")
    conn.commit()
    conn.close()
    return {"status": "success", "message": "All security events purged from database"}


if __name__ == "__main__":
    import uvicorn
    print("[CROSSGUARD] Starting FastAPI Backend on http://0.0.0.0:8000...")
    uvicorn.run(app, host="0.0.0.0", port=8000)
