#!/usr/bin/env bash
# =============================================================================
# CrossGuard — Service Health Probe Utility (Linux)
# =============================================================================

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

TARGET_HOST="${CROSSGUARD_HOST:-127.0.0.1}"
TARGET_PORT="${CROSSGUARD_PORT:-8000}"

echo -e "${CYAN}=================================================================${NC}"
echo -e "${CYAN}  CROSSGUARD PLATFORM HEALTH CHECK (LINUX)                       ${NC}"
echo -e "${CYAN}=================================================================${NC}"

HEALTH_URL="http://${TARGET_HOST}:${TARGET_PORT}/api/system/health"

echo -e "[*] Probing health endpoint: $HEALTH_URL..."
HTTP_STATUS=$(curl -s -o /tmp/cg_health.json -w "%{http_code}" "$HEALTH_URL" || echo "000")

if [ "$HTTP_STATUS" -eq 200 ]; then
    echo -e "${GREEN}[+] Backend is HEALTHY and RESPONDING (HTTP 200).${NC}"
    if command -v jq >/dev/null 2>&1; then
        jq . /tmp/cg_health.json
    else
        cat /tmp/cg_health.json
        echo ""
    fi
else
    echo -e "${RED}[-] Backend health check failed with HTTP status: $HTTP_STATUS${NC}"
    echo -e "${YELLOW}    Ensure services are running using ./scripts/start-linux.sh${NC}"
    exit 1
fi

echo -e "${CYAN}=================================================================${NC}"

