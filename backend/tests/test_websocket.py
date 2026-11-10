"""
Unit and Integration Tests for WebSocket Connection Manager
Verifies client lifecycle, channel routing, and safe broadcast error handling.
"""

import os
import sys

# Ensure test isolation environment is active
os.environ["CROSSGUARD_TESTING"] = "1"

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

import unittest
import asyncio
import json
from backend.core.websocket import WebSocketManager


class MockWebSocket:
    """Mock WebSocket client for testing connection manager."""

    def __init__(self, should_fail=False):
        self.accepted = False
        self.closed = False
        self.sent_messages = []
        self.should_fail = should_fail

    async def accept(self):
        self.accepted = True

    async def send_text(self, text: str):
        if self.should_fail:
            raise ConnectionResetError("Client connection reset by peer")
        self.sent_messages.append(text)

    async def close(self):
        self.closed = True


def run_sync(coro):
    """Executes a coroutine immediately without spinning an IOCP loop (Windows-safe)."""
    try:
        coro.send(None)
    except StopIteration as e:
        return e.value


class TestWebSocketManager(unittest.TestCase):

    def setUp(self):
        self.manager = WebSocketManager()

    def test_connect_and_disconnect(self):
        """Verifies client connect and disconnect lifecycle."""
        ws = MockWebSocket()
        run_sync(self.manager.connect(ws, channels=["alerts", "packets"]))

        self.assertTrue(ws.accepted)
        self.assertIn(ws, self.manager.active_connections)
        self.assertIn(ws, self.manager.subscriptions["all"])
        self.assertIn(ws, self.manager.subscriptions["alerts"])
        self.assertIn(ws, self.manager.subscriptions["packets"])

        self.manager.disconnect(ws)
        self.assertNotIn(ws, self.manager.active_connections)
        self.assertNotIn(ws, self.manager.subscriptions["all"])
        self.assertNotIn(ws, self.manager.subscriptions["alerts"])

    def test_broadcast_channel_filtering(self):
        """Verifies channel messages are routed only to subscribed clients."""
        ws_all = MockWebSocket()
        ws_alerts = MockWebSocket()

        run_sync(self.manager.connect(ws_all, channels=["all"]))
        run_sync(self.manager.connect(ws_alerts, channels=["alerts"]))

        # Broadcast to alerts channel
        test_alert = {"title": "Critical Port Scan Detected", "risk": 90}
        run_sync(self.manager.broadcast(test_alert, channel="alerts"))

        # ws_alerts must receive the alert message
        self.assertEqual(len(ws_alerts.sent_messages), 1)
        self.assertIn("Critical Port Scan Detected", ws_alerts.sent_messages[0])

        # ws_all was not subscribed to alerts specifically
        self.assertEqual(len(ws_all.sent_messages), 0)

    def test_graceful_handling_of_disconnected_clients(self):
        """Verifies failing sockets are culled without throwing errors to other clients."""
        ws_healthy = MockWebSocket(should_fail=False)
        ws_broken = MockWebSocket(should_fail=True)

        run_sync(self.manager.connect(ws_healthy, channels=["all"]))
        run_sync(self.manager.connect(ws_broken, channels=["all"]))

        self.assertEqual(len(self.manager.active_connections), 2)

        # Broadcast should succeed and automatically disconnect the broken client
        run_sync(self.manager.broadcast({"status": "heartbeat"}, channel="all"))

        self.assertEqual(len(ws_healthy.sent_messages), 1)
        self.assertNotIn(ws_broken, self.manager.active_connections)
        self.assertIn(ws_healthy, self.manager.active_connections)

    def test_websocket_ticket_lifecycle(self):
        """Task 7: Verifies single-use ticket creation, consumption, and expiration."""
        # 1. Issue ticket
        ticket = self.manager.create_ticket(user_id="USR-123", username="soc_analyst", role="SOC_ANALYST", ttl_seconds=60.0)
        self.assertTrue(ticket.startswith("wst_"))

        # 2. Consume ticket successfully
        data = self.manager.validate_and_consume_ticket(ticket)
        self.assertIsNotNone(data)
        self.assertEqual(data["username"], "soc_analyst")

        # 3. Replay attack: ticket cannot be consumed twice (single-use)
        replayed = self.manager.validate_and_consume_ticket(ticket)
        self.assertIsNone(replayed)

        # 4. Expired ticket is rejected
        expired_ticket = self.manager.create_ticket(user_id="USR-123", username="soc_analyst", role="SOC_ANALYST", ttl_seconds=-1.0)
        consumed_expired = self.manager.validate_and_consume_ticket(expired_ticket)
        self.assertIsNone(consumed_expired)

        # 5. Non-existent ticket is rejected
        self.assertIsNone(self.manager.validate_and_consume_ticket("wst_invalid_fake_ticket_123"))


if __name__ == "__main__":
    unittest.main()
