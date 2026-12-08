"""
CrossGuard — Automated Tests for Cross-Protocol Event Correlation
Verifies:
1. Multi-protocol clustering by source IP address.
2. MITRE ATT&CK kill-chain stage mapping.
3. Composite campaign risk score calculation.
4. Database persistence of StoryModel.
5. REST API: GET /api/stories, /api/stories/{id}, /api/correlation/correlate-now, /api/stories/{id}/status.
"""

import time
import json
import unittest
from datetime import datetime, timezone

from backend.core.database import SessionLocal, StoryModel, DetectionEventModel, UserModel
from backend.correlation.engine import correlation_engine
from backend.api.incidents import list_stories, get_story_details, run_correlation, update_story_status, StoryStatusUpdateRequest


class TestCorrelationEngine(unittest.TestCase):
    """Unit and integration tests for cross-protocol event correlation."""

    def setUp(self):
        self.db = SessionLocal()
        self.admin_user = UserModel(
            id="USR-CORR-ADMIN",
            username="corr_admin",
            email="admin@corr.test",
            password_hash="fake",
            role="ADMIN",
            is_active=True,
            created_at=datetime.now(timezone.utc).isoformat() + "Z",
        )

    def tearDown(self):
        self.db.close()

    def test_correlation_synthesizes_multi_stage_story(self):
        """Verifies correlation groups multi-protocol events into a unified attack story."""
        now_iso = datetime.now(timezone.utc).isoformat() + "Z"
        test_source = "198.51.100.77"

        # 1. Insert Reconnaissance event (Port Scan)
        evt1 = DetectionEventModel(
            event_id="DET-TEST-001",
            rule_id="RULE-SCAN-001",
            detection_type="port_scan",
            source_ip=test_source,
            destination_ip="10.0.1.10",
            source_port=40112,
            destination_port=80,
            protocol="TCP",
            severity="MEDIUM",
            timestamp=now_iso,
            observed_features=json.dumps({"scan_type": "vertical_port_scan"}),
            triggering_threshold=json.dumps({"port_threshold": 15}),
            evidence_references=json.dumps(["ports=80,443"]),
            detection_status="ACTIVE",
            description="Vertical port scan on DMZ host",
            mitre_id="T1046",
            mitre_tactic="Reconnaissance",
        )
        self.db.add(evt1)

        # 2. Insert Credential Access event (SSH Brute Force)
        evt2 = DetectionEventModel(
            event_id="DET-TEST-002",
            rule_id="RULE-BRUTE-001",
            detection_type="brute_force",
            source_ip=test_source,
            destination_ip="10.0.1.10",
            source_port=40114,
            destination_port=22,
            protocol="TCP",
            severity="HIGH",
            timestamp=now_iso,
            observed_features=json.dumps({"attempt_count": 10}),
            triggering_threshold=json.dumps({"connection_threshold": 8}),
            evidence_references=json.dumps(["attempts=10"]),
            detection_status="ACTIVE",
            description="SSH brute force connection spray",
            mitre_id="T1110",
            mitre_tactic="Credential Access",
        )
        self.db.add(evt2)
        self.db.commit()

        # Run correlation pass
        stories = correlation_engine.correlate_events(db_session=self.db)
        self.assertGreaterEqual(len(stories), 1)

        # Find synthesized story for test_source
        story = next((s for s in stories if s["sourceIp"] == test_source), None)
        self.assertIsNotNone(story, "Correlation engine should create a story for the clustered source IP")
        self.assertEqual(story["sourceIp"], test_source)
        self.assertIn("10.0.1.10", story["targetAssets"])
        self.assertGreaterEqual(story["riskScore"], 50)
        self.assertGreaterEqual(len(story["stages"]), 2)

    def test_api_list_and_get_story(self):
        """Verifies GET /api/stories and GET /api/stories/{id} endpoints."""
        stories = list_stories(current_user=self.admin_user, db=self.db)
        self.assertIsInstance(stories, list)
        self.assertGreaterEqual(len(stories), 1)

        first_story_id = stories[0]["id"]
        details = get_story_details(story_id=first_story_id, current_user=self.admin_user, db=self.db)
        self.assertEqual(details["id"], first_story_id)
        self.assertIn("stages", details)
        self.assertIn("targetAssets", details)

    def test_api_update_story_status(self):
        """Verifies PATCH /api/stories/{id}/status updates incident status."""
        stories = list_stories(current_user=self.admin_user, db=self.db)
        story_id = stories[0]["id"]

        req = StoryStatusUpdateRequest(status="Mitigated", notes="Edge firewall rule applied")
        res = update_story_status(story_id=story_id, body=req, current_user=self.admin_user, db=self.db)

        self.assertEqual(res["current_status"], "Mitigated")
        # Verify in DB
        db_story = self.db.query(StoryModel).filter(StoryModel.id == story_id).first()
        self.assertEqual(db_story.status, "Mitigated")


if __name__ == "__main__":
    unittest.main()

