"""
CrossGuard — Real Network Interface Discovery & Driver Diagnostics
Discovers host network interfaces using psutil and Scapy.
Provides comprehensive cross-platform driver and permission diagnostics for Windows (Npcap)
and Linux (libpcap / capabilities).
"""

import os
import sys
import platform
from typing import List, Dict, Optional, Any
from pydantic import BaseModel
import psutil

try:
    from scapy.all import conf, get_if_list
    SCAPY_AVAILABLE = True
except Exception:
    SCAPY_AVAILABLE = False
    conf = None

from backend.core.logging import app_logger


class NetworkInterfaceInfo(BaseModel):
    """Normalized network interface metadata."""
    id: str
    name: str
    description: str
    scapy_name: str
    mac_address: Optional[str] = None
    ipv4_addresses: List[str] = []
    ipv6_addresses: List[str] = []
    is_up: bool = False
    is_loopback: bool = False
    speed_mbps: int = 0
    can_capture: bool = True
    error_message: Optional[str] = None


class DriverDiagnosticStatus(BaseModel):
    """Packet capture subsystem driver & permission diagnostics."""
    platform: str
    driver_type: str  # "Npcap", "WinPcap", "libpcap", or "none"
    driver_installed: bool
    driver_version: Optional[str] = None
    has_capture_permission: bool
    is_admin_or_root: bool
    status_summary: str
    remediation_steps: Optional[str] = None


def check_packet_capture_driver() -> DriverDiagnosticStatus:
    """
    Evaluates packet capture driver availability and execution privileges.
    Detects Npcap on Windows and libpcap on Linux/macOS.
    """
    current_os = platform.system().lower()
    is_admin = False
    has_permission = True
    driver_installed = False
    driver_type = "none"
    driver_version = None
    remediation = None

    if "windows" in current_os:
        # Check Windows Administrator privileges
        try:
            import ctypes
            is_admin = bool(ctypes.windll.shell32.IsUserAnAdmin())
        except Exception:
            is_admin = False

        # Check Npcap / WinPcap installation
        windir = os.environ.get("WINDIR", "C:\\Windows")
        npcap_dir = os.path.join(windir, "System32", "Npcap")
        has_npcap = os.path.exists(npcap_dir) and os.path.exists(os.path.join(npcap_dir, "wpcap.dll"))
        has_winpcap = os.path.exists(os.path.join(windir, "System32", "wpcap.dll"))

        if has_npcap:
            driver_installed = True
            driver_type = "Npcap"
        elif has_winpcap:
            driver_installed = True
            driver_type = "WinPcap"
        elif SCAPY_AVAILABLE and getattr(conf, "use_pcap", False):
            driver_installed = True
            driver_type = "pcap"
        else:
            driver_installed = False
            driver_type = "none"

        # Permission check
        if not driver_installed:
            has_permission = False
            status_summary = "Npcap driver not detected. Packet capture requires Npcap on Windows."
            remediation = (
                "1. Download and install Npcap from https://npcap.com/#download\n"
                "2. Ensure 'Install Npcap in WinPcap API-compatible Mode' is checked during setup.\n"
                "3. Restart the CrossGuard backend."
            )
        elif not is_admin:
            # Check if Admin-only mode blocks non-admin
            # We probe with scapy or assume warning
            has_permission = False
            status_summary = (
                "Npcap is installed in 'Admin-only Mode'. Administrator privileges or "
                "'npcap-users' group membership are required to capture live packets."
            )
            remediation = (
                "1. Run PowerShell / Command Prompt as Administrator, then launch CrossGuard: start_crossguard.bat\n"
                "   OR\n"
                "2. Add your Windows user account to the 'npcap-users' group.\n"
                "   OR\n"
                "3. Reinstall Npcap with 'Restrict Npcap driver's access to Administrators only' unchecked."
            )
        else:
            has_permission = True
            status_summary = f"{driver_type} driver is operational with full administrative capture privileges."

    elif "linux" in current_os:
        # Check Linux root or CAP_NET_RAW / CAP_NET_ADMIN capabilities
        is_admin = (os.geteuid() == 0) if hasattr(os, "geteuid") else False

        # Check libpcap presence
        has_libpcap = False
        for p in ["/usr/lib/libpcap.so", "/usr/lib/x86_64-linux-gnu/libpcap.so", "/lib/x86_64-linux-gnu/libpcap.so"]:
            if os.path.exists(p):
                has_libpcap = True
                break

        if has_libpcap or (SCAPY_AVAILABLE and getattr(conf, "use_pcap", False)):
            driver_installed = True
            driver_type = "libpcap"
        else:
            driver_installed = False
            driver_type = "none"

        if not driver_installed:
            has_permission = False
            status_summary = "libpcap shared library not found. Install libpcap to enable packet capture."
            remediation = "Run: sudo apt-get update && sudo apt-get install -y libpcap-dev libpcap0.8"
        elif not is_admin:
            # Check capabilities
            has_permission = False
            status_summary = "Insufficient Linux capabilities for raw packet capture. Root or CAP_NET_RAW required."
            remediation = (
                "Run as root (sudo python backend/main.py) OR grant packet capture capabilities to Python:\n"
                "sudo setcap cap_net_raw,cap_net_admin=eip $(readlink -f $(which python3))"
            )
        else:
            has_permission = True
            status_summary = "libpcap operational with root capture privileges."

    else:
        status_summary = f"Operating system '{current_os}' telemetry capture ready."

    return DriverDiagnosticStatus(
        platform=current_os,
        driver_type=driver_type,
        driver_installed=driver_installed,
        driver_version=driver_version,
        has_capture_permission=has_permission,
        is_admin_or_root=is_admin,
        status_summary=status_summary,
        remediation_steps=remediation,
    )


def _get_windows_scapy_map() -> Dict[str, Dict[str, Any]]:
    """
    Builds a lookup map from friendly interface names and GUIDs to Scapy device names on Windows.
    """
    if not SCAPY_AVAILABLE:
        return {}

    mapping = {}
    try:
        from scapy.arch.windows import get_windows_if_list
        win_if_list = get_windows_if_list()
        for iface in win_if_list:
            name = iface.get("name")
            desc = iface.get("description", "")
            guid = iface.get("guid", "")
            # Scapy capture device name on Windows is typically the GUID or \\Device\\NPF_{GUID}
            scapy_device = f"\\Device\\NPF_{guid}" if guid else name

            if name:
                mapping[name] = {
                    "scapy_name": scapy_device,
                    "description": desc,
                    "guid": guid,
                    "ips": iface.get("ips", []),
                    "mac": iface.get("mac", ""),
                }
    except Exception as e:
        app_logger.debug(f"Unable to query Scapy Windows interface list: {e}")

    return mapping


def get_network_interfaces() -> List[NetworkInterfaceInfo]:
    """
    Discovers all genuine local network interfaces, combines psutil telemetry with
    Scapy device identifiers, and evaluates capture viability.
    """
    diag = check_packet_capture_driver()
    win_map = _get_windows_scapy_map() if platform.system().lower() == "windows" else {}

    interfaces: List[NetworkInterfaceInfo] = []

    try:
        psutil_addrs = psutil.net_if_addrs()
        psutil_stats = psutil.net_if_stats()
    except Exception as e:
        app_logger.error(f"Failed to query psutil network interfaces: {e}")
        return []

    for name, addr_list in psutil_addrs.items():
        stats = psutil_stats.get(name)
        is_up = bool(stats.isup) if stats else False
        speed = int(stats.speed) if stats else 0

        ipv4_list: List[str] = []
        ipv6_list: List[str] = []
        mac_addr: Optional[str] = None

        for addr in addr_list:
            family_name = getattr(addr.family, "name", str(addr.family))
            if family_name in ("AF_INET", "2"):
                ipv4_list.append(addr.address)
            elif family_name in ("AF_INET6", "23", "30"):
                # Strip scope id if present
                clean_ip = addr.address.split("%")[0]
                ipv6_list.append(clean_ip)
            elif family_name in ("AF_LINK", "17", "-1"):
                if addr.address and addr.address != "00:00:00:00:00:00":
                    mac_addr = addr.address

        # Check loopback
        is_loopback = (
            "loopback" in name.lower()
            or "127.0.0.1" in ipv4_list
            or "::1" in ipv6_list
        )

        # Determine description and Scapy device name
        description = name
        scapy_name = name

        if is_loopback:
            scapy_name = r"\Device\NPF_Loopback" if platform.system().lower() == "windows" else "lo"
        elif name in win_map:
            meta = win_map[name]
            description = meta.get("description") or name
            scapy_name = name
            if not mac_addr and meta.get("mac"):
                mac_addr = meta["mac"]

        # Capture readiness evaluation
        can_capture = True
        err_msg = None

        if not diag.driver_installed:
            can_capture = False
            err_msg = diag.status_summary
        elif not diag.has_capture_permission:
            can_capture = False
            err_msg = diag.status_summary
        elif not is_up and not is_loopback:
            # Down interface
            can_capture = False
            err_msg = f"Interface '{name}' is currently DOWN / disconnected."

        # Unique identifier
        if_id = name.lower().replace(" ", "_").replace("*", "_").replace("-", "_")

        interfaces.append(
            NetworkInterfaceInfo(
                id=if_id,
                name=name,
                description=description,
                scapy_name=scapy_name,
                mac_address=mac_addr,
                ipv4_addresses=ipv4_list,
                ipv6_addresses=ipv6_list,
                is_up=is_up,
                is_loopback=is_loopback,
                speed_mbps=speed,
                can_capture=can_capture,
                error_message=err_msg,
            )
        )

    # Sort interfaces: Loopback and UP interfaces with IPv4 addresses first
    def _sort_key(iface: NetworkInterfaceInfo):
        has_ip = 1 if iface.ipv4_addresses else 0
        is_up = 1 if iface.is_up else 0
        return (is_up, has_ip, not iface.is_loopback)

    interfaces.sort(key=_sort_key, reverse=True)
    return interfaces


def resolve_and_validate_interface(interface_identifier: str) -> NetworkInterfaceInfo:
    """
    Finds and validates an interface by name, id, or scapy_name.
    Raises ValueError with an actionable explanation if not found.
    """
    clean_id = interface_identifier.strip().lower()
    all_ifaces = get_network_interfaces()

    for iface in all_ifaces:
        if (
            iface.id.lower() == clean_id
            or iface.name.lower() == clean_id
            or iface.scapy_name.lower() == clean_id
        ):
            return iface

    available_names = [i.name for i in all_ifaces]
    raise ValueError(
        f"Interface '{interface_identifier}' was not found on this sensor host. "
        f"Available interfaces: {available_names}"
    )

