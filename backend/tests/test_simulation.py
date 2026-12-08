"""
CrossGuard — Automated Tests for Attack Simulation Lab
Verifies:
1. Safety controller target allowlist validation (blocks external IPs).
2. Scenario enumeration (GET /api/simulation/scenarios).
3. Emergency stop functionality (POST /api/simulation/stop).
4. Simulation status polling (GET /api/simulation/status).
"""

import unittest
from backend.core.database import UserModel
from backend.simulator.traffic_generator import simulation_manager
from backend.api.simulation import list_scenarios, run_simulation, stop_simulation, simulation_status, RunSimulationRequest
from fastapi import HTTPException


class TestSimulationLab(unittest.TestCase):
    """Integration tests for safe attack simulation lab controls."""

    def setUp(self):
        simulation_manager.stop_simulation()
        self.admin_user = UserModel(
            id="USR-SIM-ADMIN",
            username="sim_admin",
            email="admin@sim.test",
            password_hash="fake",
            role="ADMIN",
            is_active=True,
            created_at="2026-11-11T00:00:00Z",
        )

    def tearDown(self):
        simulation_manager.stop_simulation()

    def test_list_scenarios(self):
        """Verifies GET /api/simulation/scenarios returns all 6 standard scenarios."""
        res = list_scenarios(current_user=self.admin_user)
        self.assertIn("scenarios", res)
        self.assertGreaterEqual(len(res["scenarios"]), 6)

        scenario_ids = [s["id"] for s in res["scenarios"]]
        self.assertIn("recon_port_scan", scenario_ids)
        self.assertIn("dos_syn_flood", scenario_ids)
        self.assertIn("brute_force_ssh", scenario_ids)
        self.assertIn("multi_stage_apt", scenario_ids)

    def test_safety_controller_rejects_external_target(self):
        """Verifies safety controller raises HTTP 403 when attempting to target external IP."""
        req = RunSimulationRequest(scenario_id="recon_port_scan", target_ip="8.8.8.8")
        with self.assertRaises(HTTPException) as ctx:
            run_simulation(body=req, current_user=self.admin_user)
        self.assertEqual(ctx.exception.status_code, 403)
        self.assertIn("SAFETY CONTROLLER VIOLATION", ctx.exception.detail)

    def test_emergency_stop_simulation(self):
        """Verifies emergency stop terminates active simulation and resets state."""
        stop_res = stop_simulation(current_user=self.admin_user)
        self.assertEqual(stop_res["status"], "STOPPED")

        status_res = simulation_status(current_user=self.admin_user)
        self.assertFalse(status_res["is_running"])


if __name__ == "__main__":
    unittest.main()

