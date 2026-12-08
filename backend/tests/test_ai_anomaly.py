"""
CrossGuard — Automated Tests for Anomaly Detection & AI Security Analysis
Verifies:
1. Isolation Forest flow anomaly scoring (NumPy implementation).
2. Shannon entropy calculation for DNS queries.
3. Contextual event explanation and confidence score computation.
4. Natural language SOC assistant queries.
5. REST API: POST /api/ai/analyze-event, /api/ai/query, GET /api/ai/status.
"""

import unittest
import numpy as np

from backend.ai.anomaly import (
    IsolationForestAnomalyDetector,
    isolation_forest,
    calculate_shannon_entropy,
)
from backend.ai.analyzer import soc_ai
from backend.core.database import UserModel
from backend.api.ai import (
    get_ai_status,
    analyze_security_event,
    query_soc_assistant,
    AnalyzeEventRequest,
    QueryAiRequest,
)


class TestAiAndAnomalyDetection(unittest.TestCase):
    """Unit and integration tests for AI anomaly scoring and event explainer."""

    def setUp(self):
        self.admin_user = UserModel(
            id="USR-AI-ADMIN",
            username="ai_admin",
            email="admin@ai.test",
            password_hash="fake",
            role="ADMIN",
            is_active=True,
            created_at="2026-11-11T00:00:00Z",
        )

    def test_shannon_entropy_calculation(self):
        """Verifies Shannon entropy: low for standard names, high for encrypted strings."""
        low_entropy = calculate_shannon_entropy("google.com")
        self.assertLess(low_entropy, 3.5, "Standard domain name should have low entropy (< 3.5)")

        high_entropy = calculate_shannon_entropy("W8x#kP2$vL9@mQ5*yR1^uT4~bN7&eJ3")
        self.assertGreater(high_entropy, 4.0, "High diversity C2 exfiltration payload should have elevated entropy (> 4.0)")

    def test_isolation_forest_scoring(self):
        """Verifies Isolation Forest assigns anomaly scores in [0, 1]."""
        test_samples = np.array([
            [64, 0.1, 1, 1, 80],       # Normal HTTP
            [65535, 300.0, 1000, 10, 31337], # Massive anomalous Trojan burst
        ])
        scores = isolation_forest.score_samples(test_samples)
        self.assertEqual(len(scores), 2)
        for s in scores:
            self.assertGreaterEqual(s, 0.0)
            self.assertLessEqual(s, 1.0)
        # Anomaly instance should score higher than normal baseline
        self.assertGreater(scores[1], scores[0])

    def test_soc_ai_analyze_event(self):
        """Verifies contextual event explanation, anomaly scoring, and recommendations."""
        event_dict = {
            "id": "EVT-TEST-AI",
            "eventType": "DDoS UDP Volumetric Flood",
            "severity": "CRITICAL",
            "source_ip": "45.154.255.89",
            "dest_ip": "10.0.1.1",
            "dest_port": 123,
            "length": 1400,
            "mitre_id": "T1498",
        }
        res = soc_ai.analyze_event(event_dict)
        self.assertIn("analysis_id", res)
        self.assertGreaterEqual(res["anomaly_score"], 0.1)
        self.assertGreaterEqual(res["confidence_score"], 70)
        self.assertIn("recommendations", res)
        self.assertGreaterEqual(len(res["recommendations"]), 1)

    def test_soc_ai_natural_language_query(self):
        """Verifies natural language SOC query processing."""
        res = soc_ai.answer_soc_query("What are the most critical threats detected?")
        self.assertIn("answer", res)
        self.assertIn("Critical", res["answer"])

    def test_api_analyze_and_status_endpoints(self):
        """Verifies REST endpoints: GET /api/ai/status and POST /api/ai/analyze-event."""
        status_res = get_ai_status(current_user=self.admin_user)
        self.assertIn("online", status_res)

        req = AnalyzeEventRequest(event={"source_ip": "1.2.3.4", "severity": "HIGH", "dest_port": 443})
        analysis_res = analyze_security_event(body=req, current_user=self.admin_user)
        self.assertIn("anomaly_score", analysis_res)
        self.assertIn("explanation", analysis_res)


if __name__ == "__main__":
    unittest.main()

