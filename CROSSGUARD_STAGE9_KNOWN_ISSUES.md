# CrossGuard — Stage 9 Known Issues, Boundaries & Operational Constraints

**Document Version:** 1.0.0  
**Target Milestone:** Stage 9 Full Integration  
**Date:** November 11, 2026  

This document catalogs all verified architectural boundaries, platform-specific constraints, and known environmental limitations of the **CrossGuard** platform following the completion of Stage 9.

---

## 1. Operating System & Capture Driver Constraints

### Issue 1.1: Windows Npcap Admin-Only Privilege Mode
- **Symptom:** On Windows installations, calling `startCapture` without elevation may return:  
  `Capture permission denied: Administrator privileges or 'npcap-users' group membership are required.`
- **Technical Context:** By default, the official Npcap installer restricts the raw kernel filter driver (`npf.sys`) to local Administrators unless the *"Restrict Npcap driver's access to Administrators only"* checkbox was unchecked during setup.
- **Operational Workaround:**
  1. Run PowerShell as Administrator before launching `python -m uvicorn backend.main:app --port 8000`.
  2. Alternatively, add your standard Windows user account to the local group:
     ```powershell
     net localgroup npcap-users "$env:USERNAME" /add
     ```
     (Requires logging out and logging back in for group token updates).

### Issue 1.2: Linux Non-Root Packet Capture Capabilities
- **Symptom:** On Linux (Kali/Ubuntu/Debian), running Scapy without root fails with `socket.error: Operation not permitted`.
- **Technical Context:** Raw packet capture (`AF_PACKET`) requires the `CAP_NET_RAW` and `CAP_NET_ADMIN` Linux capabilities.
- **Operational Workaround:**
  Grant capabilities directly to the Python 3 binary:
  ```bash
  sudo setcap cap_net_raw,cap_net_admin=eip $(readlink -f $(which python3))
  ```

---

## 2. Cryptographic Transparency & Encrypted Traffic Limits

### Issue 2.1: Inability to Inspect Inner Encrypted Payloads (TLS 1.3, SSH, HTTPS)
- **Design Principle:** CrossGuard does not perform TLS man-in-the-middle (MITM) proxying or install forged root CA certificates on client workstations.
- **Consequence:** For encrypted connections (e.g. HTTPS port 443, SSH port 22, RDP port 3389):
  - Layer 7 payload contents cannot be read or regex-matched.
  - CrossGuard relies strictly on unencrypted metadata: TLS ClientHello Server Name Indication (SNI), TLS cipher suites, TCP flag anomalies, connection frequency, and session reset rates.
  - Detection rules (`RULE-BRUTE-001`, `RULE-SUSP-001`) explicitly document this transparency and base alerts solely on connection velocity rather than attempting to guess decrypted credentials.

---

## 3. Machine Learning & AI Fallback Architecture

### Issue 3.1: Ollama Local LLM Optionality
- **Symptom:** When Ollama is not installed or the daemon (`localhost:11434`) is offline, the AI Analysis view displays: `AI Engine: CrossGuard Native Deterministic SOC NLP`.
- **Design Behavior:** This is an intentional graceful degradation design. If a local LLM (`llama3.1:8b`, `qwen2.5-coder:7b`) is present, CrossGuard uses it for natural language explanations; if absent, CrossGuard automatically falls back to its deterministic rule-grounded explainer and Isolation Forest scoring.
- **Remedy:** Evaluators wishing to test local LLM functionality can install Ollama and pull the model:
  ```bash
  ollama run llama3.1:8b
  ```

### Issue 3.2: Cold-Start Anomaly Scoring for Isolation Forest
- **Design Behavior:** When the platform first starts with zero traffic history, the Isolation Forest uses a pre-calibrated baseline matrix (`_baseline_data` in `backend/ai/anomaly.py`). As live network traffic flows through the `FlowTracker`, the model refines its anomaly scoring dynamically. If evaluated with empty vectors, it safely returns baseline scores ($s = 0.25$) rather than throwing division-by-zero exceptions.

---

## 4. Database Concurrency & Throughput Limits

### Issue 4.1: SQLite Concurrency Thresholds
- **Current Architecture:** CrossGuard uses SQLite 3 with Write-Ahead Logging (`WAL` mode) and a multi-threaded connection pool.
- **Boundary:**
  - Tested and verified up to 1,000 active flows and 500 concurrent packet injections.
  - In enterprise deployments processing > 100,000 packets per second, SQLite's single-writer lock will introduce latency on `capture_sessions` and `network_flows` commits.
- **Migration Path:** The SQLAlchemy declarative base (`Base`) is completely dialect-agnostic. For multi-gigabit line-rate SOC deployments, configure `DATABASE_URL` in `.env` to point to a clustered PostgreSQL or TimescaleDB instance.

---

## 5. Authentication & Passkey Policy

### Issue 5.1: Passkey Rejection Policy (HTTP 400)
- **Policy Decision:** Hardware FIDO2 / WebAuthn token attestation has been decoupled and scheduled for a dedicated identity release.
- **Client Handling:** Attempting to verify identity via passkey is rejected by the backend with HTTP 400 (`2FA_PASSKEY_REJECTED`) and audited. The frontend displays an explicit warning instructing the analyst to use their 6-digit PIN or security question.

