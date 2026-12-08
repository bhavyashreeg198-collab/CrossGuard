# CrossGuard Network Capture Architecture Guide

## Overview

CrossGuard implements an asynchronous, thread-isolated packet capture and traffic analysis engine built on top of Scapy, psutil, and FastAPI. The engine provides production-grade packet sniffing without blocking the asynchronous ASGI event loop, guaranteeing low-latency REST API responsiveness while processing high-throughput network packets.

---

## Capture Engine Architecture

The capture system is encapsulated within the `PacketCaptureEngine` class located in `backend/collectors/packet_capture.py`.

```
                    +---------------------------+
                    | FastAPI Request / API     |
                    +-------------+-------------+
                                  |
                                  v
+---------------------------------------------------------------+
|                      PacketCaptureEngine                      |
|                                                               |
|  [State: STOPPED -> STARTING -> RUNNING -> PAUSED -> STOPPING] |
|                                                               |
|  +------------------------+      +-------------------------+  |
|  |   Worker Thread        |      |    FlowTracker (Core)   |  |
|  | - scapy.sniff()        |      | - 5-tuple canonical key |  |
|  | - stop_filter / timeout|      | - Active/idle sweep     |  |
|  | - callback (_process)  |      | - 10k flow LRU limit    |  |
|  +-----------+------------+      +------------+------------+  |
|              |                                |               |
|              v                                v               |
|  +------------------------+      +-------------------------+  |
|  | Dissection & Parsers   |      | In-Memory Ring Buffer   |  |
|  | - L3/L4 Dissectors     |      | - collections.deque(500)|  |
|  | - DNS / HTTP / TLS SNI |      | - Thread-safe lock      |  |
|  +-----------+------------+      +------------+------------+  |
|              |                                |               |
+--------------+--------------------------------+---------------+
               |                                |
               +----------------+---------------+
                                |
                                v
               +--------------------------------+
               |  WebSocket Telemetry Broadcast |
               |  - 250ms batching              |
               |  - Channels: "status", "flows" |
               +--------------------------------+
```

### Concurrency and Thread Safety

1. **Non-Blocking Execution:**
   - Network capture using `scapy.sendrecv.sniff()` is blocking by nature. CrossGuard spawns a dedicated background Python daemon thread (`threading.Thread(target=self._capture_worker)`) upon invocation of `start_capture()`.
   - The FastAPI web worker remains free to service incoming HTTP requests and WebSocket connections.

2. **Atomic State Control:**
   - The engine utilizes a `threading.Event` (`_stop_event`) and an internal state machine guarded by a reentrant mutex (`threading.RLock`).
   - The sniffer loop terminates cleanly when `_stop_event.is_set()` becomes true via `stop_filter`.

3. **Pause / Resume Semantics:**
   - A secondary `threading.Event` (`_pause_event`) toggles packet processing. When paused, raw packets arriving at the network interface are discarded without parsing or updating flow counters, preventing memory spikes during maintenance windows.

---

## Packet Dissection & Metadata Extraction

CrossGuard analyzes packets across layers 2 through 7:

### 1. Data Link & Network Layers (L2 / L3)
- **Ethernet / Loopback:** Scapy automatically strips link-layer framing.
- **IPv4 (`IP`):** Source IP, destination IP, Total Length, TTL, Identification, Protocol number.
- **IPv6 (`IPv6`):** IPv6 source/destination parsing, traffic class, next header.

### 2. Transport Layer (L4)
- **TCP (`TCP`):**
  - Source and destination ports.
  - Sequence and Acknowledgement numbers.
  - Flags dissected into discrete boolean indicators: `SYN`, `ACK`, `FIN`, `RST`, `PSH`, `URG`, `ECE`, `CWR`.
- **UDP (`UDP`):**
  - Source and destination ports, datagram length, checksum.
- **ICMP (`ICMP`):**
  - Type (Echo Request [8], Echo Reply [0], Destination Unreachable [3], Time Exceeded [11]) and Code.

### 3. Application Layer Metadata Extraction (L7)
- **Domain Name System (DNS):**
  - Inspects UDP/TCP port 53 and packets containing the `scapy.layers.dns.DNS` layer.
  - Extracts queried hostname (`qr=0`) and converts numeric `qtype` into standard strings (`A`, `AAAA`, `CNAME`, `MX`, `TXT`, `NS`, `PTR`, `SOA`).
- **Hypertext Transfer Protocol (HTTP):**
  - Identifies plaintext HTTP methods (`GET`, `POST`, `PUT`, `DELETE`, `HEAD`, `OPTIONS`, `PATCH`).
  - Dissects URI paths and Host headers without buffering full payloads.
- **Transport Layer Security (TLS / HTTPS):**
  - Passive Server Name Indication (SNI) extraction directly from TLS `ClientHello` handshakes (Content Type 22, Handshake Type 1).
  - Inspects extension type `0x0000` (Server Name) to determine destination domain names without decrypting the payload or terminating TLS sessions.

---

## Bidirectional 5-Tuple Flow Tracking

The `FlowTracker` class (`backend/collectors/flow_tracker.py`) aggregates individual packets into network flows.

### Canonical Flow Identification
A bidirectional flow is identified by sorting endpoint pairs to ensure forward and reverse packets resolve to the exact same flow ID:
```python
def _make_canonical_key(proto: str, ip_a: str, port_a: int, ip_b: str, port_b: int) -> tuple:
    endpoint_1 = (ip_a, port_a)
    endpoint_2 = (ip_b, port_b)
    if endpoint_1 <= endpoint_2:
        return (proto, ip_a, port_a, ip_b, port_b)
    else:
        return (proto, ip_b, port_b, ip_a, port_a)
```

### Flow Directionality
- **`packets_in` / `bytes_in`:** Packets originating from the target/remote endpoint.
- **`packets_out` / `bytes_out`:** Packets originating from the initial initiator.

### TCP State Machine
Tracks connection lifecycles based on flag sequences:
- `SYN` without `ACK` -> `SYN_SENT`
- `SYN` + `ACK` followed by `ACK` -> `ESTABLISHED`
- `FIN` -> `FIN_WAIT`
- `RST` -> `RESET`
- Completed handshake teardown -> `CLOSED`

### Timeouts and Memory Constraints
- **Idle Timeout (60 seconds):** Flows that have not received packets for 60 seconds are swept.
- **Active Timeout (300 seconds):** Long-lived flows are flushed and recorded periodically.
- **LRU Memory Cap (10,000 flows):** If active flow count reaches 10,000, the oldest idle flow is evicted to protect system RAM from exhaustion during high-volume traffic bursts.

---

## In-Memory Ring Buffer

To support real-time packet inspection from the dashboard without burdening SQLite with individual raw packet writes:
- A thread-safe bounded deque (`collections.deque(maxlen=500)`) retains the last 500 parsed packet dictionaries.
- When full, appending a new packet automatically evicts the oldest packet in $O(1)$ time.
- The `/api/monitoring/packets/recent` endpoint retrieves slices of this buffer without locking the capture thread.

---

## Database Persistence Lifecycle

When a capture session is stopped (`POST /api/monitoring/stop`):
1. The background capture thread terminates its sniff loop.
2. The session record in the `capture_sessions` table is updated with final `packet_count`, `byte_count`, and `end_time`.
3. Tracked network flows from `FlowTracker` are flushed and inserted in bulk into the `network_flows` table.
4. Cascading relationships ensure flows remain linked to their parent `session_id`.

