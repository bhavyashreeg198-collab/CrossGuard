"""
CrossGuard — Bidirectional Network Flow Tracker
Aggregates packet streams into stateful 5-tuple bidirectional network flows.
Prevents reverse-direction fragmentation, enforces idle/active expiration,
and bounds memory consumption.
"""

import time
import uuid
import threading
from datetime import datetime, timezone
from typing import Dict, Tuple, List, Optional, Callable, Any
from pydantic import BaseModel, Field


class NetworkFlowRecord(BaseModel):
    """Normalized snapshot of a bidirectional network flow."""
    id: str
    session_id: Optional[str] = None
    source_ip: str
    source_port: int
    dest_ip: str
    dest_port: int
    protocol: str  # TCP, UDP, ICMP
    state: str = "ESTABLISHED"
    packets_in: int = 0
    packets_out: int = 0
    bytes_in: int = 0
    bytes_out: int = 0
    first_seen: str
    last_seen: str
    duration_seconds: float = 0.0
    tcp_flags: str = ""
    risk_score: int = 0

    @property
    def total_packets(self) -> int:
        return self.packets_in + self.packets_out

    @property
    def total_bytes(self) -> int:
        return self.bytes_in + self.bytes_out


class FlowTracker:
    """
    Thread-safe bidirectional flow aggregator with automatic aging and memory caps.
    """

    def __init__(
        self,
        idle_timeout_seconds: float = 60.0,
        active_timeout_seconds: float = 300.0,
        max_flows: int = 10000,
        on_flow_expired: Optional[Callable[[NetworkFlowRecord], None]] = None,
    ):
        self.idle_timeout = idle_timeout_seconds
        self.active_timeout = active_timeout_seconds
        self.max_flows = max_flows
        self.on_flow_expired = on_flow_expired

        self._lock = threading.Lock()
        # Key: (ip_low, port_low, ip_high, port_high, proto) -> Internal Flow State
        self._flows: Dict[Tuple[str, int, str, int, str], Dict[str, Any]] = {}

    @staticmethod
    def canonical_flow_key(src_ip: str, src_port: int, dst_ip: str, dst_port: int, proto: str) -> Tuple[Tuple[str, int, str, int, str], bool]:
        """
        Calculates a canonical bidirectional 5-tuple key.
        Returns: (canonical_key, is_initiator_direction)
        """
        src_tuple = (src_ip, src_port)
        dst_tuple = (dst_ip, dst_port)

        if src_tuple <= dst_tuple:
            return (src_ip, src_port, dst_ip, dst_port, proto.upper()), True
        else:
            return (dst_ip, dst_port, src_ip, src_port, proto.upper()), False

    def process_packet(
        self,
        src_ip: str,
        src_port: int,
        dst_ip: str,
        dst_port: int,
        proto: str,
        packet_len: int,
        tcp_flags: Optional[str] = None,
        session_id: Optional[str] = None,
        packet_time: Optional[float] = None,
    ) -> NetworkFlowRecord:
        """
        Ingests a packet into the flow table, updating counters, flags, and states.
        """
        now_ts = packet_time or time.time()
        now_iso = datetime.fromtimestamp(now_ts, timezone.utc).isoformat() + "Z"

        canon_key, is_initiator = self.canonical_flow_key(src_ip, src_port, dst_ip, dst_port, proto)

        with self._lock:
            # Memory ceiling protection: evict oldest idle flow if capacity is reached
            if len(self._flows) >= self.max_flows and canon_key not in self._flows:
                self._evict_oldest_flow()

            if canon_key not in self._flows:
                # Initialize new flow
                # Initiator is the host that sent the first observed packet
                flow_id = f"FLW-{uuid.uuid4().hex[:12]}"
                entry = {
                    "id": flow_id,
                    "session_id": session_id,
                    "initiator_ip": src_ip,
                    "initiator_port": src_port,
                    "responder_ip": dst_ip,
                    "responder_port": dst_port,
                    "protocol": proto.upper(),
                    "state": "ACTIVE" if proto.upper() != "TCP" else self._initial_tcp_state(tcp_flags),
                    "packets_in": 1,
                    "packets_out": 0,
                    "bytes_in": packet_len,
                    "bytes_out": 0,
                    "first_seen_ts": now_ts,
                    "last_seen_ts": now_ts,
                    "first_seen_iso": now_iso,
                    "last_seen_iso": now_iso,
                    "tcp_flags": {tcp_flags} if tcp_flags else set(),
                    "risk_score": 0,
                }
                self._flows[canon_key] = entry
            else:
                entry = self._flows[canon_key]
                entry["last_seen_ts"] = now_ts
                entry["last_seen_iso"] = now_iso

                # Determine direction relative to initial conversation initiator
                if src_ip == entry["initiator_ip"] and src_port == entry["initiator_port"]:
                    entry["packets_in"] += 1
                    entry["bytes_in"] += packet_len
                else:
                    entry["packets_out"] += 1
                    entry["bytes_out"] += packet_len

                if tcp_flags:
                    entry["tcp_flags"].add(tcp_flags)
                    if entry["protocol"] == "TCP":
                        entry["state"] = self._advance_tcp_state(entry["state"], tcp_flags)

            return self._to_record(self._flows[canon_key], now_ts)

    def _initial_tcp_state(self, flags: Optional[str]) -> str:
        if not flags:
            return "ESTABLISHED"
        f = flags.upper()
        if "S" in f and "A" not in f:
            return "SYN_SENT"
        if "S" in f and "A" in f:
            return "SYN_RCVD"
        return "ESTABLISHED"

    def _advance_tcp_state(self, current_state: str, flags: str) -> str:
        f = flags.upper()
        if "R" in f:
            return "RESET"
        if "F" in f:
            return "FIN_WAIT" if current_state != "FIN_WAIT" else "CLOSED"
        if current_state == "SYN_SENT" and "A" in f:
            return "ESTABLISHED"
        return current_state

    def _to_record(self, entry: Dict[str, Any], current_ts: float) -> NetworkFlowRecord:
        duration = max(0.0, entry["last_seen_ts"] - entry["first_seen_ts"])
        sorted_flags = ",".join(sorted(entry["tcp_flags"])) if entry["tcp_flags"] else ""

        return NetworkFlowRecord(
            id=entry["id"],
            session_id=entry.get("session_id"),
            source_ip=entry["initiator_ip"],
            source_port=entry["initiator_port"],
            dest_ip=entry["responder_ip"],
            dest_port=entry["responder_port"],
            protocol=entry["protocol"],
            state=entry["state"],
            packets_in=entry["packets_in"],
            packets_out=entry["packets_out"],
            bytes_in=entry["bytes_in"],
            bytes_out=entry["bytes_out"],
            first_seen=entry["first_seen_iso"],
            last_seen=entry["last_seen_iso"],
            duration_seconds=round(duration, 3),
            tcp_flags=sorted_flags,
            risk_score=entry.get("risk_score", 0),
        )

    def _evict_oldest_flow(self):
        """Removes the oldest inactive flow to respect memory limits."""
        if not self._flows:
            return
        oldest_key = min(self._flows.keys(), key=lambda k: self._flows[k]["last_seen_ts"])
        old_entry = self._flows.pop(oldest_key)
        if self.on_flow_expired:
            rec = self._to_record(old_entry, time.time())
            try:
                self.on_flow_expired(rec)
            except Exception:
                pass

    def expire_flows(self, current_time: Optional[float] = None) -> List[NetworkFlowRecord]:
        """
        Sweeps the flow table for flows exceeding idle_timeout or active_timeout.
        Returns a list of expired flow records and triggers on_flow_expired callbacks.
        """
        now = current_time or time.time()
        expired_records: List[NetworkFlowRecord] = []

        with self._lock:
            keys_to_remove = []
            for key, entry in self._flows.items():
                idle_delta = now - entry["last_seen_ts"]
                active_delta = now - entry["first_seen_ts"]

                is_expired = (
                    idle_delta >= self.idle_timeout
                    or active_delta >= self.active_timeout
                    or entry["state"] in ("CLOSED", "RESET")
                )

                if is_expired:
                    keys_to_remove.append(key)
                    record = self._to_record(entry, now)
                    expired_records.append(record)

            for k in keys_to_remove:
                self._flows.pop(k, None)

        if self.on_flow_expired:
            for rec in expired_records:
                try:
                    self.on_flow_expired(rec)
                except Exception:
                    pass

        return expired_records

    def get_active_flows(self, limit: int = 100) -> List[NetworkFlowRecord]:
        """Retrieves snapshots of the most recently active flows."""
        now = time.time()
        with self._lock:
            # Sort by last_seen descending
            sorted_entries = sorted(
                self._flows.values(),
                key=lambda e: e["last_seen_ts"],
                reverse=True,
            )[:limit]
            return [self._to_record(entry, now) for entry in sorted_entries]

    def get_flow_count(self) -> int:
        """Returns the number of active flows currently tracked."""
        with self._lock:
            return len(self._flows)

    def clear(self):
        """Flushes all tracked flows."""
        with self._lock:
            self._flows.clear()

