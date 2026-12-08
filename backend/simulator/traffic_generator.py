"""
CrossGuard — Safe Attack Simulation Lab Engine
Generates real, observable network traffic patterns across the local loopback (127.0.0.1)
or authorized private lab network adapters.
Enforces strict target allowlists, rate limiting, and emergency stop controls.
"""

import time
import socket
import ipaddress
import threading
from typing import Dict, Any, List, Optional
from scapy.all import IP, TCP, UDP, send

from backend.core.logging import app_logger, log_audit_event


# Strict allowlist of permissible simulation destination targets and isolated lab subnets
AUTHORIZED_SIMULATION_TARGETS = {"127.0.0.1", "localhost", "::1"}

# Explicitly authorized isolated virtual lab subnets (Host-Only / Lab segments)
# Note: Physical LANs / home gateways (e.g. 192.168.1.0/24) are strictly excluded.
AUTHORIZED_SIMULATION_LAB_SUBNETS = [
    ipaddress.ip_network("127.0.0.0/8"),          # Loopback
    ipaddress.ip_network("192.168.56.0/24"),      # VirtualBox Host-Only Isolated Lab
    ipaddress.ip_network("192.168.227.0/24"),     # VMware Host-Only Lab (VMnet1)
    ipaddress.ip_network("192.168.153.0/24"),     # VMware NAT Lab (VMnet8)
]


def is_authorized_simulation_target(target: str) -> bool:
    """
    Validates that a simulation target IP is strictly within authorized loopback
    or designated isolated virtual lab subnets. Arbitrary private subnets (e.g. 10.0.0.0/8,
    physical LAN 192.168.1.0/24) and public IPs are strictly rejected.
    """
    if target in AUTHORIZED_SIMULATION_TARGETS:
        return True
    try:
        ip_obj = ipaddress.ip_address(target)
        for subnet in AUTHORIZED_SIMULATION_LAB_SUBNETS:
            if ip_obj in subnet:
                return True
        return False
    except ValueError:
        return False


class SimulationLabManager:
    """
    Orchestrates safe, controlled cyber attack simulation scenarios
    to validate detection and correlation pipelines in isolated environments.
    """

    def __init__(self):
        self._lock = threading.RLock()
        self._active_worker: Optional[threading.Thread] = None
        self._stop_signal = threading.Event()
        self.current_scenario: Optional[str] = None
        self.packets_injected: int = 0
        self.is_running: bool = False

    def list_scenarios(self) -> List[Dict[str, Any]]:
        """Returns metadata for all available demonstration scenarios."""
        return [
            {
                "id": "recon_port_scan",
                "name": "Reconnaissance: Sequential Port Sweep",
                "category": "Reconnaissance",
                "mitre_id": "T1046",
                "description": "Transmits TCP SYN probes across 20 distinct ports on loopback to validate port scan detection.",
                "duration_seconds": 3,
                "packet_count": 20,
            },
            {
                "id": "dos_syn_flood",
                "name": "Denial of Service: Controlled TCP SYN Flood",
                "category": "Impact",
                "mitre_id": "T1498",
                "description": "Emits 50 rapid TCP SYN packets targeting port 80 to demonstrate volumetric state exhaustion.",
                "duration_seconds": 2,
                "packet_count": 50,
            },
            {
                "id": "brute_force_ssh",
                "name": "Credential Access: SSH Connection Spray",
                "category": "Credential Access",
                "mitre_id": "T1110",
                "description": "Emits 10 rapid connection initiations targeting SSH port 22 to demonstrate brute-force detection.",
                "duration_seconds": 2,
                "packet_count": 10,
            },
            {
                "id": "suspicious_backdoor",
                "name": "Command & Control: Trojan Listener Probe",
                "category": "Command and Control",
                "mitre_id": "T1571",
                "description": "Transmits communications directed at Back Orifice port 31337 and Metasploit port 4444.",
                "duration_seconds": 1,
                "packet_count": 2,
            },
            {
                "id": "protocol_anomaly_xmas",
                "name": "Defense Evasion: TCP Xmas Tree Scan",
                "category": "Defense Evasion",
                "mitre_id": "T1027",
                "description": "Transmits RFC 793 violating packets with FIN, PSH, and URG flags set simultaneously.",
                "duration_seconds": 1,
                "packet_count": 5,
            },
            {
                "id": "multi_stage_apt",
                "name": "Multi-Stage Attack: Recon -> Brute Force -> C2",
                "category": "Kill-Chain Campaign",
                "mitre_id": "T1046, T1110, T1571",
                "description": "Sequential multi-stage simulation that demonstrates real-time cross-protocol incident correlation.",
                "duration_seconds": 6,
                "packet_count": 35,
            },
        ]

    def run_scenario(self, scenario_id: str, target_ip: str = "127.0.0.1") -> Dict[str, Any]:
        """
        Launches an authorized attack simulation scenario in a dedicated background worker.
        """
        if not is_authorized_simulation_target(target_ip):
            raise PermissionError(
                f"SAFETY CONTROLLER VIOLATION: Target '{target_ip}' is outside authorized private lab subnets!"
            )

        with self._lock:
            if self.is_running:
                raise RuntimeError(f"Simulation scenario '{self.current_scenario}' is already actively executing.")

            self._stop_signal.clear()
            self.is_running = True
            self.current_scenario = scenario_id
            self.packets_injected = 0

            self._active_worker = threading.Thread(
                target=self._scenario_worker,
                args=(scenario_id, target_ip),
                daemon=True,
            )
            self._active_worker.start()

            app_logger.info(f"SIMULATION LAB | Launched scenario '{scenario_id}' targeting {target_ip}")
            return {
                "scenario_id": scenario_id,
                "target_ip": target_ip,
                "status": "RUNNING",
                "message": f"Scenario '{scenario_id}' initiated safely on target {target_ip}.",
            }

    def stop_simulation(self) -> Dict[str, Any]:
        """Emergency stop button: halts traffic emission immediately."""
        with self._lock:
            self._stop_signal.set()
            self.is_running = False
            scenario = self.current_scenario
            self.current_scenario = None
            app_logger.info(f"SIMULATION LAB | Emergency stop triggered for scenario '{scenario}'")
            return {
                "status": "STOPPED",
                "message": "Attack simulation traffic emission halted by safety controller.",
            }

    def _scenario_worker(self, scenario_id: str, target_ip: str):
        """Worker thread executing the selected packet emission script."""
        try:
            if scenario_id == "recon_port_scan":
                # Probe 20 distinct ports
                ports = [21, 22, 23, 25, 53, 80, 110, 143, 443, 445, 993, 995, 1433, 3306, 3389, 5432, 5900, 8080, 8443, 9000]
                for p in ports:
                    if self._stop_signal.is_set():
                        break
                    try:
                        send(IP(dst=target_ip)/TCP(dport=p, flags="S"), verbose=False)
                        self.packets_injected += 1
                    except Exception:
                        pass
                    time.sleep(0.08)

            elif scenario_id == "dos_syn_flood":
                # 50 rapid SYN packets
                for _ in range(50):
                    if self._stop_signal.is_set():
                        break
                    try:
                        send(IP(dst=target_ip)/TCP(dport=80, flags="S"), verbose=False)
                        self.packets_injected += 1
                    except Exception:
                        pass
                    time.sleep(0.02)

            elif scenario_id == "brute_force_ssh":
                # 10 connection attempts to SSH port 22
                for _ in range(10):
                    if self._stop_signal.is_set():
                        break
                    try:
                        send(IP(dst=target_ip)/TCP(dport=22, flags="S"), verbose=False)
                        self.packets_injected += 1
                    except Exception:
                        pass
                    time.sleep(0.12)

            elif scenario_id == "suspicious_backdoor":
                for p in [31337, 4444]:
                    if self._stop_signal.is_set():
                        break
                    try:
                        send(IP(dst=target_ip)/TCP(dport=p, flags="S"), verbose=False)
                        self.packets_injected += 1
                    except Exception:
                        pass
                    time.sleep(0.2)

            elif scenario_id == "protocol_anomaly_xmas":
                for _ in range(5):
                    if self._stop_signal.is_set():
                        break
                    try:
                        send(IP(dst=target_ip)/TCP(dport=80, flags="FPU"), verbose=False)
                        self.packets_injected += 1
                    except Exception:
                        pass
                    time.sleep(0.1)

            elif scenario_id == "multi_stage_apt":
                # Phase 1: Port scan (15 ports)
                for p in range(80, 95):
                    if self._stop_signal.is_set():
                        break
                    try:
                        send(IP(dst=target_ip)/TCP(dport=p, flags="S"), verbose=False)
                        self.packets_injected += 1
                    except Exception:
                        pass
                    time.sleep(0.05)

                time.sleep(0.5)
                # Phase 2: SSH Brute force (8 attempts)
                for _ in range(8):
                    if self._stop_signal.is_set():
                        break
                    try:
                        send(IP(dst=target_ip)/TCP(dport=22, flags="S"), verbose=False)
                        self.packets_injected += 1
                    except Exception:
                        pass
                    time.sleep(0.1)

                time.sleep(0.5)
                # Phase 3: C2 probe
                if not self._stop_signal.is_set():
                    try:
                        send(IP(dst=target_ip)/TCP(dport=4444, flags="S"), verbose=False)
                        self.packets_injected += 1
                    except Exception:
                        pass

        except Exception as e:
            app_logger.error(f"Simulation worker error: {e}")
        finally:
            with self._lock:
                self.is_running = False
                app_logger.info(
                    f"SIMULATION LAB | Finished scenario '{scenario_id}'. Injected {self.packets_injected} packets."
                )


# Global singleton
simulation_manager = SimulationLabManager()

