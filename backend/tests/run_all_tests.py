"""
CrossGuard — Automated Test Suite Runner (Phase 1) with Database Isolation
Discovers and executes all Phase 1 foundation test cases across:
- Database & Data Preservation
- Authentication & JWT Security
- Role-Based Access Control (RBAC)
- Audit Logging & Credential Sanitization
- Real System Health (psutil)
- WebSocket Connection Manager
- Security Hardening Matrix

Guarantees 100% isolation from backend/crossguard.db and verifies hash integrity.
"""

import os
import sys
import hashlib
import sqlite3

# Enforce test mode flag before any backend module loads
os.environ["CROSSGUARD_TESTING"] = "1"

# Ensure repository root is on sys.path
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

import unittest

from backend.tests.test_db_isolation import init_isolated_test_db, cleanup_isolated_test_db
from backend.tests.test_database import TestDatabaseFoundation
from backend.tests.test_auth import TestAuthentication
from backend.tests.test_rbac import TestRBAC
from backend.tests.test_audit import TestAuditLogging
from backend.tests.test_system import TestSystemHealth
from backend.tests.test_websocket import TestWebSocketManager
from backend.tests.test_security_hardening import TestSecurityHardening
from backend.tests.test_packet_capture import (
    TestPacketCaptureEngine,
    TestFlowTracker,
    TestInterfaceDiscovery,
)
from backend.tests.test_monitoring import TestMonitoringAPI
from backend.tests.test_detection import TestDetectionRules, TestDetectionEngineAndAPI
from backend.tests.test_correlation import TestCorrelationEngine
from backend.tests.test_ai_anomaly import TestAiAndAnomalyDetection
from backend.tests.test_reports_response import TestReportsAndResponse
from backend.tests.test_simulation import TestSimulationLab
from backend.tests.test_stage9_integration import TestStage9FullIntegration
from backend.tests.test_stage11_verification import TestStage11FinalVerification
from backend.core.database import PROD_DB_PATH


def compute_file_sha256(file_path: str) -> str:
    """Computes SHA-256 hash of a file on disk."""
    if not os.path.exists(file_path):
        return "FILE_NOT_FOUND"
    hasher = hashlib.sha256()
    with open(file_path, "rb") as f:
        while chunk := f.read(65536):
            hasher.update(chunk)
    return hasher.hexdigest()


def get_live_db_counts(file_path: str) -> dict:
    """Queries row counts from production SQLite database in strictly read-only mode."""
    if not os.path.exists(file_path):
        return {}
    # Mode=ro prevents SQLite from creating journals or modifying header
    conn = sqlite3.connect(f"file:{file_path}?mode=ro", uri=True)
    cur = conn.cursor()
    counts = {}
    try:
        tables = ["events", "stories", "users", "audit_logs", "refresh_tokens"]
        for t in tables:
            try:
                cnt = cur.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                counts[t] = cnt
            except Exception:
                counts[t] = 0
    finally:
        conn.close()
    return counts


def run_phase1_test_suite():
    print("=" * 75)
    print("  CROSSGUARD SOC PLATFORM — PHASE 1 AUTOMATED VERIFICATION SUITE")
    print("  WITH STRICT SHARED DATABASE ISOLATION")
    print("=" * 75)

    # 1. Record pre-test live database state
    pre_hash = compute_file_sha256(PROD_DB_PATH)
    pre_counts = get_live_db_counts(PROD_DB_PATH)
    print(f"[*] Production Database Target: {PROD_DB_PATH}")
    print(f"[*] Pre-Test SHA-256 Hash:     {pre_hash}")
    print(f"[*] Pre-Test Live Records:      events={pre_counts.get('events', 0)}, "
          f"stories={pre_counts.get('stories', 0)}, users={pre_counts.get('users', 0)}, "
          f"audit_logs={pre_counts.get('audit_logs', 0)}")
    print("-" * 75)

    # 2. Initialize isolated test database
    print("[*] Initializing isolated temporary SQLite test database...")
    init_isolated_test_db()
    print("[+] Isolated test database ready. Database Safety Guard ACTIVE.")
    print("-" * 75)

    loader = unittest.TestLoader()
    suite = unittest.TestSuite()

    # Add all test cases
    suite.addTests(loader.loadTestsFromTestCase(TestDatabaseFoundation))
    suite.addTests(loader.loadTestsFromTestCase(TestAuthentication))
    suite.addTests(loader.loadTestsFromTestCase(TestRBAC))
    suite.addTests(loader.loadTestsFromTestCase(TestAuditLogging))
    suite.addTests(loader.loadTestsFromTestCase(TestSystemHealth))
    suite.addTests(loader.loadTestsFromTestCase(TestWebSocketManager))
    suite.addTests(loader.loadTestsFromTestCase(TestSecurityHardening))
    suite.addTests(loader.loadTestsFromTestCase(TestPacketCaptureEngine))
    suite.addTests(loader.loadTestsFromTestCase(TestFlowTracker))
    suite.addTests(loader.loadTestsFromTestCase(TestInterfaceDiscovery))
    suite.addTests(loader.loadTestsFromTestCase(TestMonitoringAPI))
    suite.addTests(loader.loadTestsFromTestCase(TestDetectionRules))
    suite.addTests(loader.loadTestsFromTestCase(TestDetectionEngineAndAPI))
    suite.addTests(loader.loadTestsFromTestCase(TestCorrelationEngine))
    suite.addTests(loader.loadTestsFromTestCase(TestAiAndAnomalyDetection))
    suite.addTests(loader.loadTestsFromTestCase(TestReportsAndResponse))
    suite.addTests(loader.loadTestsFromTestCase(TestSimulationLab))
    suite.addTests(loader.loadTestsFromTestCase(TestStage9FullIntegration))
    suite.addTests(loader.loadTestsFromTestCase(TestStage11FinalVerification))

    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)

    # 3. Teardown isolated test database
    cleanup_isolated_test_db()

    # 4. Record post-test live database state
    post_hash = compute_file_sha256(PROD_DB_PATH)
    post_counts = get_live_db_counts(PROD_DB_PATH)

    print("=" * 75)
    print("  DATABASE INTEGRITY VERIFICATION REPORT")
    print("=" * 75)
    print(f"Pre-Test SHA-256:   {pre_hash}")
    print(f"Post-Test SHA-256:  {post_hash}")

    hash_match = (pre_hash == post_hash)
    print(f"Hash Match:         {'[VERIFIED IDENTICAL]' if hash_match else '[FAILED MISMATCH]'}")

    events_intact = (pre_counts.get("events") == post_counts.get("events") == 5)
    stories_intact = (pre_counts.get("stories") == post_counts.get("stories") == 1)

    print(f"Events Intact:      {post_counts.get('events', 0)}/5 ({'PASS' if events_intact else 'FAIL'})")
    print(f"Stories Intact:     {post_counts.get('stories', 0)}/1 ({'PASS' if stories_intact else 'FAIL'})")
    print(f"Audit Logs Delta:   {post_counts.get('audit_logs', 0) - pre_counts.get('audit_logs', 0)} new rows")

    print("=" * 75)
    print(f"Tests Run: {result.testsRun} | Failures: {len(result.failures)} | Errors: {len(result.errors)}")
    print("=" * 75)

    if not result.wasSuccessful():
        print("[FAILED] Automated tests failed.")
        sys.exit(1)
    elif not hash_match:
        print("[CRITICAL ERROR] Production database was modified during testing! Hash mismatch.")
        sys.exit(2)
    elif not (events_intact and stories_intact):
        print("[CRITICAL ERROR] Production records were altered or lost during testing!")
        sys.exit(3)
    else:
        print("[SUCCESS] All tests executed successfully with 100% database isolation!")
        sys.exit(0)


if __name__ == "__main__":
    run_phase1_test_suite()
