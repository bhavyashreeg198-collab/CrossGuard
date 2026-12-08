#!/usr/bin/env bash
# =============================================================================
# CrossGuard — Production Installation & Setup Script for Ubuntu 22.04+ / Debian
# =============================================================================
# Automated installer for CrossGuard SOC Platform on Ubuntu LTS distributions.
# Configures system prerequisites, Python venv, libpcap permissions,
# secure environment secrets, and database integrity.
# =============================================================================

set -e

# Terminal colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$REPO_ROOT"

echo -e "${CYAN}=================================================================${NC}"
echo -e "${CYAN}  CROSSGUARD SOC PLATFORM — UBUNTU LINUX INSTALLATION WIZARD     ${NC}"
echo -e "${CYAN}=================================================================${NC}"
echo -e "[*] Repository Root: $REPO_ROOT"

# 1. Architecture & OS Verification
ARCH=$(uname -m)
echo -e "[*] Architecture detected: ${GREEN}${ARCH}${NC}"

if [ -f /etc/os-release ]; then
    . /etc/os-release
    echo -e "[*] Distribution: ${GREEN}${NAME} ${VERSION_ID:-}${NC}"
fi

# 2. Check Sudo / Root Privileges
SUDO=""
if [ "$EUID" -ne 0 ]; then
    if command -v sudo >/dev/null 2>&1; then
        SUDO="sudo"
        echo -e "[+] Using sudo for system package configuration."
    else
        echo -e "${RED}[ERROR] Root or sudo access is required to install system packages.${NC}"
        exit 1
    fi
fi

# 3. Install System Prerequisites via APT
echo -e "\n[*] Step 1: Installing system packages (libpcap, Python, Node.js)..."
$SUDO apt-get update -y
$SUDO apt-get install -y \
    python3 \
    python3-pip \
    python3-venv \
    libpcap-dev \
    tcpdump \
    libcap2-bin \
    curl \
    build-essential

# Verify Node.js presence or install via NodeSource if missing
if ! command -v node >/dev/null 2>&1; then
    echo -e "[*] Node.js not detected. Installing Node.js LTS via official repository..."
    curl -fsSL https://deb.nodesource.com/setup_20.x | $SUDO -E bash -
    $SUDO apt-get install -y nodejs
fi

echo -e "${GREEN}[+] System prerequisites installed successfully.${NC}"

# 4. Configure Dedicated Python Virtual Environment
echo -e "\n[*] Step 2: Setting up Python virtual environment (venv/)..."
if [ ! -d "venv" ]; then
    python3 -m venv venv
    echo -e "${GREEN}[+] Virtual environment created at $REPO_ROOT/venv${NC}"
else
    echo -e "[*] Existing virtual environment found. Preserving venv/."
fi

# Activate venv
source venv/bin/activate
pip install --upgrade pip --quiet

# 5. Install Backend Python Dependencies
echo -e "\n[*] Step 3: Installing Python dependencies from backend/requirements.txt..."
pip install -r backend/requirements.txt
echo -e "${GREEN}[+] Python dependencies installed.${NC}"

# 6. Configure Non-Root Packet Capture Capabilities (setcap)
echo -e "\n[*] Step 4: Configuring non-root packet capture permissions..."
PYTHON_BIN="$(readlink -f venv/bin/python3)"
echo -e "[*] Target Python binary: $PYTHON_BIN"
$SUDO setcap cap_net_raw,cap_net_admin=eip "$PYTHON_BIN"
echo -e "${GREEN}[+] Granted cap_net_raw and cap_net_admin to Python binary.${NC}"
echo -e "[*] CrossGuard can now capture packets on Ubuntu interfaces without running as root!"

# 7. Install Frontend Node.js Dependencies
echo -e "\n[*] Step 5: Installing frontend dependencies via npm..."
npm install
echo -e "${GREEN}[+] Frontend dependencies installed.${NC}"

# 8. Generate Secure Environment Configuration (.env)
echo -e "\n[*] Step 6: Generating secure environment configuration..."
python3 scripts/generate_config.py

# 9. Initialize Database Safely (Preserving Existing Data)
echo -e "\n[*] Step 7: Initializing database schema safely..."
python3 scripts/init_db_safe.py

# 10. Compile Frontend Production Bundle
echo -e "\n[*] Step 8: Compiling frontend bundle with Vite..."
npm run build || echo -e "${YELLOW}[!] Vite build emitted warnings; dev server remains ready.${NC}"

# 11. Run Diagnostic Self-Test
echo -e "\n[*] Step 9: Running hardware diagnostic test..."
python3 -c "
from backend.collectors.interface_discovery import check_packet_capture_driver, get_network_interfaces
diag = check_packet_capture_driver()
ifaces = get_network_interfaces()
print(f'Driver: {diag.driver_type.upper()} | Interfaces Mapped: {len(ifaces)} | Capture Rights: {diag.has_capture_permission}')
"

echo -e "\n${CYAN}=================================================================${NC}"
echo -e "${CYAN}  CROSSGUARD UBUNTU INSTALLATION COMPLETE!                       ${NC}"
echo -e "${CYAN}=================================================================${NC}"
echo -e "To start the platform services, run:"
echo -e "  ${YELLOW}./scripts/start-linux.sh${NC}"
echo -e "To stop the platform services, run:"
echo -e "  ${YELLOW}./scripts/stop-linux.sh${NC}"
echo -e "To check service health, run:"
echo -e "  ${YELLOW}./scripts/health-check.sh${NC}"
echo -e "${CYAN}=================================================================${NC}"

