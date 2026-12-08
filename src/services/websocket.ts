/**
 * CrossGuard — Enterprise WebSocket Telemetry Client
 * Establishes ticket-authenticated WebSocket connections to FastAPI backend (/ws/events),
 * delivers real-time packet, flow, and threat detection streams, and handles automatic
 * reconnection with exponential backoff on network or server interruptions.
 */

import { fetchWsTicket } from './api';

export type WebSocketChannel = 'packets' | 'flows' | 'alerts' | 'status' | 'all';

export type TelemetryListener = (message: any) => void;

class WebSocketTelemetryManager {
  private socket: WebSocket | null = null;
  private listeners: Set<TelemetryListener> = new Set();
  private isExplicitlyClosed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: any = null;
  private pingInterval: any = null;
  private maxReconnectAttempts = 20;
  private baseReconnectDelayMs = 1500;
  private isConnecting = false;

  public async connect(): Promise<void> {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    if (this.isConnecting) return;
    this.isConnecting = true;
    this.isExplicitlyClosed = false;

    try {
      // 1. Obtain a short-lived single-use ticket from FastAPI
      const ticket = await fetchWsTicket();
      if (!ticket) {
        this.isConnecting = false;
        this.scheduleReconnect();
        return;
      }

      // 2. Establish connection to /ws/events with channels
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const envApiUrl = (import.meta as any).env?.VITE_API_URL;
      let host = '127.0.0.1:8000';
      if (envApiUrl === '') {
        host = window.location.host;
      } else if (envApiUrl) {
        try {
          host = new URL(envApiUrl).host;
        } catch (_e) {
          host = '127.0.0.1:8000';
        }
      }
      const wsUrl = `${protocol}//${host}/ws/events?ticket=${encodeURIComponent(ticket)}&channels=packets,flows,alerts,status`;

      this.socket = new WebSocket(wsUrl);

      this.socket.onopen = () => {
        this.isConnecting = false;
        this.reconnectAttempts = 0;
        this.startHeartbeat();
        this.notifyListeners({ type: 'connection_status', connected: true });
      };

      this.socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.notifyListeners(data);
        } catch (_e) {
          // Non-JSON frame
        }
      };

      this.socket.onerror = () => {
        // Handled in onclose
      };

      this.socket.onclose = () => {
        this.isConnecting = false;
        this.stopHeartbeat();
        this.notifyListeners({ type: 'connection_status', connected: false });
        if (!this.isExplicitlyClosed) {
          this.scheduleReconnect();
        }
      };
    } catch (_err) {
      this.isConnecting = false;
      this.scheduleReconnect();
    }
  }

  public disconnect(): void {
    this.isExplicitlyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopHeartbeat();
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }

  public subscribe(listener: TelemetryListener): () => void {
    this.listeners.add(listener);
    // Trigger connect if not yet active
    if (!this.socket || this.socket.readyState === WebSocket.CLOSED) {
      this.connect();
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  public isConnected(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  private notifyListeners(data: any): void {
    for (const listener of this.listeners) {
      try {
        listener(data);
      } catch (_e) {}
    }
  }

  private scheduleReconnect(): void {
    if (this.isExplicitlyClosed || this.reconnectTimer) return;

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(
      this.baseReconnectDelayMs * Math.pow(1.5, this.reconnectAttempts - 1),
      15000
    );

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingInterval = setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.socket.send(JSON.stringify({ action: 'ping' }));
      }
    }, 25000);
  }

  private stopHeartbeat(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }
}

export const wsTelemetry = new WebSocketTelemetryManager();

