#!/usr/bin/env bash
# =============================================================================
# CrossGuard — Service Startup Script for Linux (Kali / Ubuntu)
# =============================================================================
# Launches the FastAPI backend (Port 8000) and the Vite frontend (Port 8443/5173).
# Tracks background PIDs and verifies health endpoints.
# =============================================================================

set -e

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$REPO_ROOT"

BACKEND_HOST="${CROSSGUARD_HOST:-127.0.0.1}"
BACKEND_PORT="${CROSSGUARD_PORT:-8000}"

echo -e "${CYAN}=================================================================${NC}"
echo -e "${CYAN}  CROSSGUARD SOC PLATFORM — STARTING LINUX SERVICES              ${NC}"
echo -e "${CYAN}=================================================================${NC}"

# Determine Python binary (prefer venv)
if [ -f "$REPO_ROOT/venv/bin/python3" ]; then
    PYTHON_CMD="$REPO_ROOT/venv/bin/python3"
else
    PYTHON_CMD="python3"
fi

RUN_DIR="$REPO_ROOT/.run"
mkdir -p "$RUN_DIR"

# 1. Start Backend in Background
echo -e "[*] Step 1: Starting FastAPI backend on http://${BACKEND_HOST}:${BACKEND_PORT}..."
nohup "$PYTHON_CMD" -m uvicorn backend.main:app --host "$BACKEND_HOST" --port "$BACKEND_PORT" > "$REPO_ROOT/backend/logs/uvicorn.log" 2>&1 &
BACKEND_PID=$!
echo "$BACKEND_PID" > "$RUN_DIR/backend.pid"
echo -e "${GREEN}[+] Backend started with PID: ${BACKEND_PID}${NC}"

# 2. Wait for Backend Readiness
echo -e "[*] Step 2: Waiting for backend service readiness..."
READY=0
for i in {1..25}; do
    sleep 0.5
    if curl -s "http://${BACKEND_HOST}:${BACKEND_PORT}/api/system/health" | grep -q '"status":"ok"'; then
        READY=1
        break
    fi
done

if [ "$READY" -eq 1 ]; then
    echo -e "${GREEN}[+] Backend is HEALTHY and OPERATIONAL on http://${BACKEND_HOST}:${BACKEND_PORT}${NC}"
else
    echo -e "${YELLOW}[!] Warning: Backend health check timed out. Check backend/logs/uvicorn.log${NC}"
fi

# 3. Start Frontend Dev Server
echo -e "\n[*] Step 3: Launching Vite frontend server..."
nohup npm run dev > "$RUN_DIR/frontend.log" 2>&1 &
FRONTEND_PID=$!
echo "$FRONTEND_PID" > "$RUN_DIR/frontend.pid"
echo -e "${GREEN}[+] Frontend server started with PID: ${FRONTEND_PID}${NC}"

echo -e "\n${CYAN}=================================================================${NC}"
echo -e "${CYAN}  CROSSGUARD SERVICES ACTIVE!                                    ${NC}"
echo -e "${CYAN}=================================================================${NC}"
echo -e "[*] Web Console: ${YELLOW}http://localhost:8443${NC} (configured in vite.config.ts, or http://localhost:5173)"
echo -e "[*] REST API:    ${YELLOW}http://${BACKEND_HOST}:${BACKEND_PORT}/api${NC}"
echo -e "[*] API Docs:    ${YELLOW}http://${BACKEND_HOST}:${BACKEND_PORT}/docs${NC}"
echo -e "[*] Stop Script: ${YELLOW}./scripts/stop-linux.sh${NC}"
echo -e "${CYAN}=================================================================${NC}"

