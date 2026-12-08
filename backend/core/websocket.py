"""
CrossGuard — Real-Time WebSocket Infrastructure
Manages multi-client WebSocket connections, heartbeats, channel subscriptions,
ticket-based authentication, and safe broadcasting for telemetry, detections, and alerts.
"""

import json
import time
import secrets
import asyncio
from typing import List, Dict, Set, Optional, Any
from fastapi import WebSocket, WebSocketDisconnect
from backend.core.logging import app_logger


class WebSocketManager:
    """Manages active WebSocket connections with ticket authentication and channel subscription support."""

    def __init__(self):
        # List of all active socket connections
        self.active_connections: List[WebSocket] = []
        # Channel subscriptions: channel_name -> Set[WebSocket]
        self.subscriptions: Dict[str, Set[WebSocket]] = {
            "all": set(),
            "packets": set(),
            "events": set(),
            "alerts": set(),
            "kpi": set(),
            "flows": set(),
            "status": set(),
        }
        # In-memory single-use connection tickets: ticket -> {user_id, username, role, expires_at, used}
        self._tickets: Dict[str, Dict[str, Any]] = {}
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def set_event_loop(self, loop: asyncio.AbstractEventLoop):
        """Stores the primary async event loop for threadsafe cross-thread broadcasting."""
        self._loop = loop

    def broadcast_threadsafe(self, message: Dict[str, Any], channel: str = "all"):
        """Schedules a broadcast coroutine from a worker thread to the active asyncio loop."""
        if self._loop and self._loop.is_running():
            try:
                asyncio.run_coroutine_threadsafe(self.broadcast(message, channel=channel), self._loop)
            except Exception as e:
                app_logger.debug(f"Threadsafe broadcast error: {e}")

    def _prune_expired_tickets(self, current_time: float):
        """Removes expired tickets to prevent memory accumulation."""
        expired = [t for t, data in self._tickets.items() if data.get("expires_at", 0) < current_time]
        for t in expired:
            self._tickets.pop(t, None)

    def create_ticket(self, user_id: str, username: str, role: str, ttl_seconds: float = 60.0) -> str:
        """
        Issues a cryptographically secure, short-lived, single-use connection ticket.
        Avoids exposing long-lived JWTs in WebSocket connection URLs.
        """
        now = time.time()
        self._prune_expired_tickets(now)
        ticket = f"wst_{secrets.token_urlsafe(32)}"
        self._tickets[ticket] = {
            "user_id": user_id,
            "username": username,
            "role": role,
            "expires_at": now + ttl_seconds,
            "used": False,
        }
        return ticket

    def validate_and_consume_ticket(self, ticket: str) -> Optional[Dict[str, Any]]:
        """
        Validates and immediately consumes a connection ticket.
        Returns ticket metadata if valid, or None if invalid, expired, or already consumed.
        """
        if not ticket or not isinstance(ticket, str):
            return None

        now = time.time()
        self._prune_expired_tickets(now)

        ticket_data = self._tickets.get(ticket)
        if not ticket_data:
            return None

        if ticket_data.get("used", False) or ticket_data.get("expires_at", 0) < now:
            self._tickets.pop(ticket, None)
            return None

        # Enforce single-use: consume and delete immediately
        self._tickets.pop(ticket, None)
        return ticket_data

    async def connect(self, websocket: WebSocket, channels: Optional[List[str]] = None):
        """Accepts and registers a new WebSocket client."""
        await websocket.accept()
        self.active_connections.append(websocket)
        self.subscriptions["all"].add(websocket)

        if channels:
            for ch in channels:
                if ch in self.subscriptions:
                    self.subscriptions[ch].add(websocket)

        app_logger.info(f"WebSocket client connected. Total active connections: {len(self.active_connections)}")

    def disconnect(self, websocket: WebSocket):
        """Removes a disconnected client from all pools safely."""
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

        for channel_set in self.subscriptions.values():
            channel_set.discard(websocket)

        app_logger.info(f"WebSocket client disconnected. Total active connections: {len(self.active_connections)}")

    def subscribe(self, websocket: WebSocket, channel: str):
        """Subscribes an existing connection to a specific channel."""
        if channel not in self.subscriptions:
            self.subscriptions[channel] = set()
        self.subscriptions[channel].add(websocket)

    def unsubscribe(self, websocket: WebSocket, channel: str):
        """Unsubscribes a connection from a specific channel."""
        if channel in self.subscriptions:
            self.subscriptions[channel].discard(websocket)

    async def send_personal_message(self, message: Dict[str, Any], websocket: WebSocket):
        """Sends a JSON payload to a single specific client."""
        try:
            await websocket.send_text(json.dumps(message))
        except Exception as e:
            app_logger.warning(f"Failed to send personal WebSocket message: {e}")
            self.disconnect(websocket)

    async def broadcast(self, message: Dict[str, Any], channel: str = "all"):
        """
        Safely broadcasts a JSON message to all clients subscribed to the channel.
        Dead connections are culled automatically without throwing errors.
        """
        target_clients = list(self.subscriptions.get(channel, self.subscriptions["all"]))
        dead_clients = []

        payload = json.dumps(message)
        for client in target_clients:
            try:
                await client.send_text(payload)
            except Exception as e:
                app_logger.debug(f"Client disconnected during broadcast: {e}")
                dead_clients.append(client)

        for dead in dead_clients:
            self.disconnect(dead)

    async def broadcast_event(self, event_type: str, data: Any, channel: str = "all"):
        """Helper to broadcast structured SOC updates."""
        from datetime import datetime
        message = {
            "type": event_type,
            "timestamp": datetime.utcnow().isoformat() + "Z",
            "data": data,
        }
        await self.broadcast(message, channel=channel)


# Global singleton instance
ws_manager = WebSocketManager()
