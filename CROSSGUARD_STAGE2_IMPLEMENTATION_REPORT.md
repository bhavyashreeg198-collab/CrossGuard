# CrossGuard Stage 2 — Real-Time Network Monitoring & Packet Capture Implementation Report

## Executive Summary

Stage 2 of the CrossGuard Network Security Monitoring & Intrusion Detection Platform has been implemented and verified. In accordance with the project requirements, CrossGuard provides genuine network interface discovery, deep packet inspection across network and transport layers, application-layer metadata extraction (DNS, HTTP, TLS SNI), bidirectional 5-tuple flow aggregation, SQLite persistence, authenticated REST APIs with strict Role-Based Access Control (RBAC), thread-safe WebSocket telemetry broadcasting, and a real-time React dashboard with hardware driver permission awareness.

No mock data, simulated packet counters, or artificial statistics are used. The platform probes actual host network adapters and interacts directly with kernel packet capture drivers (Npcap on Windows, libpcap on Linux).

---

## Architecture Overview

```
+-----------------------------------------------------------------------------------+
|                                 React 19 Frontend                                 |
|  - LiveMonitoringView.tsx (Start / Pause / Resume / Stop Controls, Metrics,      |
|    Driver Warning Banner, Protocol Breakdown, Packet Inspector, Flow Table)       |
|  - services/api.ts (Typed REST client + WS ticket authentication)                 |
+-----------------------------------------+-----------------------------------------+
                                          | REST (Bearer JWT) / WS (Ticket)
+-----------------------------------------v-----------------------------------------+
|                               FastAPI 0.115 Backend                               |
|  - /api/monitoring/* (10 authenticated endpoints, RBAC enforcement)               |
|  - core/websocket.py (ConnectionManager with ticket auth, "flows" & "status" chs) |
+--------------------+------------------------------------+-------------------------+
                     |                                    |
+--------------------v-------------------+    +-----------v-------------------------+
|      PacketCaptureEngine (Scapy)       |    |       FlowTracker (Core)            |
| - Background worker thread             |    | - Bidirectional 5-tuple aggregation |
| - Non-blocking start/pause/resume/stop |    | - TCP state tracking                |
| - Atomic counters (pkts, bytes, pps)   |    | - Idle (60s) & Active (300s) expiry |
| - 500-packet ring buffer (LRU)         |    | - 10,000 flow memory safety cap     |
+--------------------+-------------------+    +-------------------+-----------------+
                     |                                            |
+--------------------v--------------------------------------------v-----------------+
|                                 Data & Storage Layer                              |
| - collectors/interface_discovery.py (psutil + Scapy adapter mapping & driver diag)|
| - core/database.py (CaptureSessionModel, NetworkFlowModel with foreign keys)      |
| - backend/crossguard.db (Production storage protected by test isolation guard)    |
+-----------------------------------------------------------------------------------+
```

---

## Detailed Components Implemented

### 1. Network Interface Discovery (`backend/collectors/interface_discovery.py`)
- Discovers physical and virtual interfaces using `psutil.net_if_addrs()` and `psutil.net_if_stats()`.
- Correlates OS adapters with Scapy network interfaces (`scapy.arch.windows.get_windows_if_list()` on Windows).
- Provides friendly name resolution, MAC address mapping, IPv4/IPv6 addresses, MTU, duplex, and link speed.
- Native mapping for Windows loopback device (`\Device\NPF_Loopback`).
- Diagnostic probe (`check_packet_capture_driver()`) detecting Npcap installation, version, driver service status (`npcap` or `npf`), and Admin-only mode permissions.

### 2. Scapy Packet Capture Engine (`backend/collectors/packet_capture.py`)
- **Lifecycle Management:** Dedicated worker thread running `scapy.sendrecv.sniff()`. States: `STOPPED`, `STARTING`, `RUNNING`, `PAUSED`, `STOPPING`, `ERROR`.
- **Atomic Counters:** Thread-safe accumulation of total packets, total bytes, protocol counters (TCP, UDP, ICMP, DNS, HTTP, TLS, Other), and dynamic calculation of packets per second (pps) and bits per second (bps).
- **Dissection & Metadata Extraction:**
  - **Layer 3/4:** IPv4/IPv6 source and destination addresses, TCP source/destination ports, TCP sequence/ack numbers, TCP flag parsing (SYN, ACK, FIN, RST, PSH, URG), UDP ports, ICMP types and codes (Echo Request, Echo Reply, Destination Unreachable, TTL Exceeded).
  - **Layer 7:** Plaintext HTTP method and URI paths; DNS query identification (domain name, QTYPE e.g. A, AAAA, MX, TXT); TLS ClientHello parsing extracting Server Name Indication (SNI) from TLS extensions without decryption.
- **Ring Buffer:** Thread-safe deque ring buffer (500-packet capacity) holding recent packet metadata records for immediate UI inspection.

### 3. Bidirectional Flow Tracker (`backend/collectors/flow_tracker.py`)
- **Canonical Keying:** Generates unified 5-tuple flow IDs `(proto, min_ip:min_port, max_ip:max_port)`. Packets traveling in forward (`A -> B`) and reverse (`B -> A`) directions update the same flow record.
- **Directional Metrics:** Tracks `packets_in`, `packets_out`, `bytes_in`, `bytes_out`, start time, last seen time, duration, and protocol metadata (SNI, DNS domain, HTTP method).
- **TCP State Machine:** Tracks TCP connection states based on flags (`SYN_SENT`, `ESTABLISHED`, `FIN_WAIT`, `CLOSED`, `RESET`).
- **Memory Safeguards:** Sweeps idle flows exceeding 60 seconds or active flows exceeding 300 seconds. Strictly enforces a maximum of 10,000 concurrent flows using LRU eviction.

### 4. Database Models (`backend/core/database.py`)
- **`CaptureSessionModel` (`capture_sessions` table):**
  - Columns: `id`, `session_uuid`, `interface_name`, `status`, `start_time`, `end_time`, `packet_count`, `byte_count`, `bpf_filter`, `created_by`, `notes`.
  - Relationship with cascading deletion to child network flows.
- **`NetworkFlowModel` (`network_flows` table):**
  - Columns: `id`, `session_id`, `flow_id`, `src_ip`, `dst_ip`, `src_port`, `dst_port`, `protocol`, `packets_in`, `packets_out`, `bytes_in`, `bytes_out`, `tcp_flags`, `state`, `duration_seconds`, `application_protocol`, `domain_name`, `created_at`, `updated_at`.
  - Optimized B-tree indices on `(session_id, flow_id)`, `src_ip`, and `dst_ip`.

### 5. RBAC & Authenticated APIs (`backend/api/monitoring.py` & `backend/core/security.py`)
- Permissions added to `ROLE_PERMISSIONS`:
  - `MONITORING_VIEW`: Granted to `admin`, `analyst`, and `viewer`.
  - `MONITORING_MANAGE`: Granted to `admin` and `analyst`. Strictly forbidden to `viewer` (HTTP 403 Forbidden).
- **10 Endpoints Implemented:**
  1. `GET /api/monitoring/interfaces` — Discovered network adapters.
  2. `GET /api/monitoring/diagnostics` — Packet driver status & privilege diagnostics.
  3. `POST /api/monitoring/start` — Starts capture on specified interface with optional BPF filter.
  4. `POST /api/monitoring/pause` — Suspends packet processing.
  5. `POST /api/monitoring/resume` — Resumes suspended packet capture.
  6. `POST /api/monitoring/stop` — Halts capture and persists session/flows to SQLite.
  7. `GET /api/monitoring/status` — Current engine state and interface info.
  8. `GET /api/monitoring/stats` — Real-time telemetry (packet counters, bandwidth, protocol distribution).
  9. `GET /api/monitoring/packets/recent` — Most recent dissected packets from ring buffer.
  10. `GET /api/monitoring/flows` — Active and historical tracked flows with directional statistics.

### 6. WebSocket Telemetry (`backend/core/websocket.py`)
- Broadcasts telemetry batches asynchronously across `"flows"` and `"status"` channels.
- Employs thread-safe queuing via `broadcast_threadsafe()` bridging background capture threads and the asyncio event loop.
- Client authentication protected by single-use, 60-second expiring tickets (`/api/auth/ws-ticket`).

### 7. React Frontend Integration (`src/components/views/LiveMonitoringView.tsx` & `src/services/api.ts`)
- Interface selector populated dynamically via `/api/monitoring/interfaces`.
- Capture controls (Start, Pause, Resume, Stop) with loading indicators and error banners.
- Telemetry summary cards displaying Total Packets, Total Bytes, Packets/Sec, and Bits/Sec.
- Protocol distribution progress bars (TCP, UDP, ICMP, DNS, HTTP, TLS).
- Real-time recent packet inspector table displaying timestamp, protocols, source, destination, length, and application metadata.
- Real-time active network flows table detailing 5-tuples, duration, bidirectional counts, and state.
- Driver permission alert banner providing clear guidance when Npcap requires elevated privileges.
- Production build passes cleanly (`npm run build`, Vite 8.2.1, 0 errors).

---

## File Manifest

| File | Status | Description |
|---|---|---|
| `backend/collectors/__init__.py` | Created | Package initialization for network collectors |
| `backend/collectors/interface_discovery.py` | Created | Adapter discovery, driver diagnostics, address mappings |
| `backend/collectors/flow_tracker.py` | Created | 5-tuple flow aggregator, timeouts, memory limits |
| `backend/collectors/packet_capture.py` | Created | Scapy worker engine, protocol dissecting, ring buffer |
| `backend/api/monitoring.py` | Created | 10 authenticated REST API endpoints with RBAC |
| `backend/core/database.py` | Modified | Added `CaptureSessionModel` and `NetworkFlowModel` |
| `backend/core/security.py` | Modified | Added `MONITORING_VIEW` and `MONITORING_MANAGE` permissions |
| `backend/core/websocket.py` | Modified | Added `"flows"` / `"status"` channels and threadsafe dispatch |
| `backend/main.py` | Modified | Mounted monitoring router and configured event loop |
| `backend/tests/test_packet_capture.py` | Created | 13 unit tests for packet parsing and flow tracking |
| `backend/tests/test_monitoring.py` | Created | 8 integration tests for REST APIs and RBAC |
| `backend/tests/run_all_tests.py` | Modified | Integrated Stage 2 tests into isolated runner |
| `src/services/api.ts` | Modified | Typed TypeScript API client for all monitoring endpoints |
| `src/components/views/LiveMonitoringView.tsx` | Modified | Full monitoring UI with real-time telemetry |
| `backend/requirements.txt` | Modified | Added `scapy>=2.5.0` dependency |

---

## Verification Summary

- **Total Automated Tests Executed:** 71 tests (50 Stage 1 tests + 21 Stage 2 tests).
- **Pass Rate:** 100% (71 passed, 0 failures, 0 errors).
- **Test Isolation:** 100% verified. Production database `backend/crossguard.db` SHA-256 hash was checked before and after execution:
  - Pre-Test Hash: `cd17d4ec036276dd71f237264e8bb7a749e569bc7ecf94b8f616441364e58136`
  - Post-Test Hash: `cd17d4ec036276dd71f237264e8bb7a749e569bc7ecf94b8f616441364e58136`
- **Frontend Verification:** `npm run build` completed in 4.87s without errors.

