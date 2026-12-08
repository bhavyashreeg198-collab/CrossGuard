#!/usr/bin/env bash
# =============================================================================
# CrossGuard — Service Shutdown Script for Linux (Kali / Ubuntu)
# =============================================================================
# Gracefully terminates the FastAPI backend and Vite frontend processes.
# =============================================================================

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
RUN_DIR="$REPO_ROOT/.run"

echo -e "${CYAN}=================================================================${NC}"
echo -e "${CYAN}  CROSSGUARD SOC PLATFORM — SHUTTING DOWN LINUX SERVICES         ${NC}"
echo -e "${CYAN}=================================================================${NC}"

# 1. Stop Frontend Process
if [ -f "$RUN_DIR/frontend.pid" ]; then
    FPID=$(cat "$RUN_DIR/frontend.pid")
    if kill -0 "$FPID" 2>/dev/null; then
        echo -e "[*] Terminating frontend process (PID: $FPID)..."
        kill -15 "$FPID" 2>/dev/null || kill -9 "$FPID" 2>/dev/null
    fi
    rm -f "$RUN_DIR/frontend.pid"
fi

# 2. Stop Backend Process
if [ -f "$RUN_DIR/backend.pid" ]; then
    BPID=$(cat "$RUN_DIR/backend.pid")
    if kill -0 "$BPID" 2>/dev/null; then
        echo -e "[*] Terminating backend process (PID: $BPID)..."
        kill -15 "$BPID" 2>/dev/null || kill -9 "$BPID" 2>/dev/null
    fi
    rm -f "$RUN_DIR/backend.pid"
fi

# 3. Kill lingering processes on default backend and frontend ports (8000, 8443, 5173)
BACKEND_PORT="${CROSSGUARD_PORT:-8000}"
FRONTEND_PORT="${PORT:-8443}"
ALT_FRONTEND_PORT="5173"
if command -v fuser >/dev/null 2>&1; then
    fuser -k "${BACKEND_PORT}/tcp" 2>/dev/null || true
    fuser -k "${FRONTEND_PORT}/tcp" 2>/dev/null || true
    fuser -k "${ALT_FRONTEND_PORT}/tcp" 2>/dev/null || true
fi

echo -e "${GREEN}[+] All CrossGuard services stopped.${NC}"
echo -e "${CYAN}=================================================================${NC}"

