"""
Unit and Integration Tests for Real System Health Telemetry
Verifies genuine psutil metrics, database latency, and sensor reporting.
"""

import os
import sys

# Ensure test isolation environment is active
os.environ["CROSSGUARD_TESTING"] = "1"

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from backend.tests.test_db_isolation import init_isolated_test_db
init_isolated_test_db()

import unittest
from backend.core.database import SessionLocal
from backend.api.system import get_system_health


class TestSystemHealth(unittest.TestCase):

    def setUp(self):
        self.db = SessionLocal()

    def tearDown(self):
        self.db.close()

    def test_system_health_genuine_telemetry(self):
        """Verifies psutil measurements are real and structured."""
        health = get_system_health(self.db)

        # Host telemetry
        self.assertIn("cpuPercent", health.host)
        self.assertGreaterEqual(health.host["cpuPercent"], 0.0)
        self.assertLessEqual(health.host["cpuPercent"], 100.0)
        self.assertGreater(health.host["cpuCores"], 0)

        # Memory telemetry
        mem = health.host["memory"]
        self.assertGreater(mem["totalGb"], 0.5)
        self.assertGreater(mem["usedGb"], 0.1)
        self.assertGreaterEqual(mem["percentUsed"], 0.0)
        self.assertLessEqual(mem["percentUsed"], 100.0)

        # Process telemetry
        proc = health.process
        self.assertGreater(proc["pid"], 0)
        self.assertEqual(proc["status"], "RUNNING")
        self.assertGreater(proc["residentMemoryMb"], 1.0)
        self.assertGreaterEqual(proc["uptimeSeconds"], 0)

        # Database connectivity check
        db_stat = health.database
        self.assertTrue(db_stat["connected"])
        self.assertEqual(db_stat["status"], "OPTIMAL")
        self.assertGreaterEqual(db_stat["storedEventsCount"], 5)
        self.assertGreaterEqual(db_stat["latencyMs"], 0.0)

        # Honest Sensor Reporting
        sensor_map = {s.name: s for s in health.sensors}
        self.assertIn("FastAPI Core Engine", sensor_map)
        self.assertTrue(sensor_map["FastAPI Core Engine"].isOperational)

        # Non-installed / future sensors must be explicitly non-operational
        self.assertIn("Packet Capture Engine", sensor_map)
        self.assertEqual(sensor_map["Packet Capture Engine"].status, "STOPPED")
        self.assertFalse(sensor_map["Packet Capture Engine"].isOperational)

        self.assertIn("Zeek Sensor Adapter", sensor_map)
        self.assertEqual(sensor_map["Zeek Sensor Adapter"].status, "NOT_CONFIGURED")

        self.assertIn("Suricata IDS Collector", sensor_map)
        self.assertEqual(sensor_map["Suricata IDS Collector"].status, "NOT_CONFIGURED")


if __name__ == "__main__":
    unittest.main()
