# syntax=docker/dockerfile:1

# -----------------------------------------------------------------------------
# Stage 1: Build Frontend Static Bundle (React + Vite)
# -----------------------------------------------------------------------------
FROM node:22-slim AS frontend-builder

WORKDIR /build

RUN apt-get update && \
    apt-get upgrade -y && \
    rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html tsconfig.json vite.config.ts ./
COPY .figma ./.figma
COPY src ./src

# Empty VITE_API_URL configures same-origin /api and /ws requests behind port 8080
ENV VITE_API_URL=""
RUN npm run build

# -----------------------------------------------------------------------------
# Stage 2: Python FastAPI Runtime
# -----------------------------------------------------------------------------
FROM python:3.12-slim AS runtime

WORKDIR /app

# Keep base image packages up to date as root and install libpcap for Scapy
RUN apt-get update && \
    apt-get upgrade -y && \
    apt-get install -y --no-install-recommends libpcap0.8 libpcap-dev && \
    rm -rf /var/lib/apt/lists/*

# Install backend Python dependencies
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r backend/requirements.txt

# Copy backend source and built frontend assets
COPY backend ./backend
COPY --from=frontend-builder /build/dist ./dist

# Create dedicated non-root user and prevent runtime writes into /app
RUN groupadd --system --gid 10001 crossguard && \
    useradd --system --uid 10001 --gid 10001 --no-create-home --home-dir /tmp --shell /usr/sbin/nologin crossguard && \
    chown -R root:root /app && \
    chmod -R a-w /app

# Direct all runtime state, SQLite database, logs, and scratch caches to /tmp
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/tmp \
    TMPDIR=/tmp \
    XDG_CACHE_HOME=/tmp/.cache \
    XDG_CONFIG_HOME=/tmp/.config \
    CROSSGUARD_HOST=0.0.0.0 \
    CROSSGUARD_PORT=8080 \
    CROSSGUARD_DB_URL=sqlite:////tmp/crossguard.db \
    CROSSGUARD_LOG_FILE=/tmp/crossguard.log \
    CROSSGUARD_SERVE_FRONTEND=1

USER crossguard

EXPOSE 8080

CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8080"]

