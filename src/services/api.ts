import {
  SecurityEvent,
  AttackStory,
  KpiMetrics,
  Severity,
  Protocol,
} from '../types/security';
import {
  INITIAL_KPI_METRICS,
  MOCK_SECURITY_EVENTS,
  MOCK_ATTACK_STORIES,
} from '../data/mockSecurityData';

const configuredApiUrl = import.meta.env.VITE_API_URL;
const isStandaloneFrontendDevPort =
  typeof window !== 'undefined' &&
  (window.location.port === '8443' || window.location.port === '5173');
export const API_BASE_URL =
  import.meta.env.PROD && !isStandaloneFrontendDevPort
    ? ''
    : (configuredApiUrl ?? 'http://127.0.0.1:8000');

export interface BackendConnectionStatus {
  isConnected: boolean;
  endpoint: string;
  lastChecked: string;
  isSimulated: boolean;
}

let connectionStatus: BackendConnectionStatus = {
  isConnected: false,
  endpoint: `${API_BASE_URL}/api`,
  lastChecked: 'Initializing...',
  isSimulated: true,
};

export interface LoginResponse {
  success: boolean;
  status: '2FA_REQUIRED' | 'AUTHENTICATED' | 'FAILED';
  sessionId?: string;
  availableMethods?: string[];
  accessToken?: string;
  refreshToken?: string;
  error?: string;
}

export async function loginWithBackend(
  username: string,
  password: string
): Promise<LoginResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (res.ok) {
      if (data.sessionId) {
        return {
          success: true,
          status: '2FA_REQUIRED',
          sessionId: data.sessionId,
          availableMethods: data.availableMethods || ['pin', 'security_question'],
        };
      }
      if (data.access_token) {
        sessionStorage.setItem('crossguard_access_token', data.access_token);
        if (data.refresh_token) {
          sessionStorage.setItem('crossguard_refresh_token', data.refresh_token);
        }
        return {
          success: true,
          status: 'AUTHENTICATED',
          accessToken: data.access_token,
          refreshToken: data.refresh_token,
        };
      }
    }
    return {
      success: false,
      status: 'FAILED',
      error: data?.detail || 'Invalid username or password',
    };
  } catch (_e) {
    return {
      success: false,
      status: 'FAILED',
      error: 'Backend authentication server unreachable',
    };
  }
}

export async function verify2FaWithBackend(
  sessionId: string,
  method: string,
  answer: string
): Promise<{
  success: boolean;
  accessToken?: string;
  refreshToken?: string;
  error?: string;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/verify-2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, method, answer }),
    });
    const data = await res.json();
    if (res.ok && data.access_token) {
      sessionStorage.setItem('crossguard_access_token', data.access_token);
      if (data.refresh_token) {
        sessionStorage.setItem('crossguard_refresh_token', data.refresh_token);
      }
      return {
        success: true,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
      };
    }
    return {
      success: false,
      error: data?.detail || 'Secondary authentication factor verification failed',
    };
  } catch (_e) {
    return {
      success: false,
      error: 'Backend authentication server unreachable',
    };
  }
}

function getAuthHeaders(): Record<string, string> {
  const token = sessionStorage.getItem('crossguard_access_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

let isRefreshing = false;
let refreshPromise: Promise<string | null> | null = null;

export async function refreshAuthToken(): Promise<string | null> {
  const refreshToken = sessionStorage.getItem('crossguard_refresh_token');
  if (!refreshToken) {
    return null;
  }

  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  isRefreshing = true;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.access_token) {
          sessionStorage.setItem('crossguard_access_token', data.access_token);
          if (data.refresh_token) {
            sessionStorage.setItem('crossguard_refresh_token', data.refresh_token);
          }
          return data.access_token as string;
        }
      } else if (res.status === 401) {
        sessionStorage.removeItem('crossguard_access_token');
        sessionStorage.removeItem('crossguard_refresh_token');
        window.dispatchEvent(new CustomEvent('crossguard_auth_expired'));
      }
    } catch (_e) {
      // Network or connection error
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
    return null;
  })();

  return refreshPromise;
}

export async function authenticatedFetch(
  endpoint: string,
  options: RequestInit = {}
): Promise<Response> {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;
  let token = sessionStorage.getItem('crossguard_access_token');

  if (!token) {
    token = await refreshAuthToken();
  }

  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (token) {
    reqHeaders['Authorization'] = `Bearer ${token}`;
  }

  let res = await fetch(url, { ...options, headers: reqHeaders });

  // If unauthorized (401), attempt single token rotation and retry
  if (res.status === 401) {
    const hadSession = sessionStorage.getItem('crossguard_auth_session') === 'true' || Boolean(token);
    const refreshedToken = await refreshAuthToken();
    if (refreshedToken) {
      reqHeaders['Authorization'] = `Bearer ${refreshedToken}`;
      res = await fetch(url, { ...options, headers: reqHeaders });
    } else if (hadSession) {
      window.dispatchEvent(new CustomEvent('crossguard_auth_expired'));
    }
  }

  return res;
}

export async function fetchStats(): Promise<{ stats: KpiMetrics; isBackend: boolean }> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);

    const response = await authenticatedFetch('/api/stats', {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const data = await response.json();
      connectionStatus = {
        isConnected: true,
        endpoint: `${API_BASE_URL}/api`,
        lastChecked: new Date().toLocaleTimeString(),
        isSimulated: false,
      };

      // Map backend fields { total, high_risk, critical, suspicious, protocols }
      const totalEvents = data.total ?? data.totalEvents ?? INITIAL_KPI_METRICS.totalEvents;
      const criticalThreats = (data.critical ?? 0) + (data.high_risk ?? 0) || INITIAL_KPI_METRICS.criticalThreats;
      const anomaliesDetected = data.suspicious ?? INITIAL_KPI_METRICS.anomaliesDetected;

      return {
        stats: {
          ...INITIAL_KPI_METRICS,
          totalEvents,
          criticalThreats,
          anomaliesDetected,
          systemHealthStatus: 'Backend Synced (FastAPI + SQLite)',
        },
        isBackend: true,
      };
    }
  } catch (_err) {
    // Backend offline, fallback to simulation
  }

  connectionStatus = {
    isConnected: false,
    endpoint: `${API_BASE_URL}/api`,
    lastChecked: new Date().toLocaleTimeString(),
    isSimulated: true,
  };
  return { stats: INITIAL_KPI_METRICS, isBackend: false };
}

export async function fetchEvents(): Promise<{ events: SecurityEvent[]; isBackend: boolean }> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);

    const response = await authenticatedFetch('/api/events', {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const json = await response.json();
      const rawList = Array.isArray(json) ? json : json.events || [];

      if (rawList.length > 0) {
        const mapped: SecurityEvent[] = rawList.map((e: any, idx: number) => {
          const rawSev = (e.severity || 'low').toLowerCase() as Severity;
          const sev: Severity = ['critical', 'high', 'medium', 'low', 'info'].includes(rawSev)
            ? rawSev
            : 'medium';

          const proto = (e.protocol || 'TCP').toUpperCase() as Protocol;

          return {
            id: e.id ? `EVT-${e.id}` : `EVT-00${idx + 1}`,
            timestamp: e.timestamp ? e.timestamp.replace('T', ' ').slice(0, 19) : new Date().toISOString().replace('T', ' ').slice(0, 19),
            severity: sev,
            eventType: e.event_type || e.eventType || 'Security Event',
            sourceIp: e.source_ip || e.sourceIp || '192.168.1.50',
            sourcePort: e.source_port || e.sourcePort || 49152 + idx,
            sourceCountry: e.source_country || 'Internal Segment',
            destIp: e.destination_ip || e.destIp || '192.168.1.10',
            destPort: e.destination_port || e.destPort || 80,
            destHostname: e.dest_hostname || e.destHostname || 'core-srv-01',
            protocol: proto,
            riskScore: Math.round(e.risk || e.riskScore || 50),
            status: e.status ? (e.status.toLowerCase() === 'open' ? 'active' : e.status.toLowerCase()) : 'active',
            description: e.description || 'Observed cross-protocol network anomaly.',
            mitreId: e.mitre_id || e.mitreId || (proto === 'DNS' ? 'T1071.004' : proto === 'HTTP' ? 'T1190' : 'T1046'),
            mitreTactic: e.mitre_tactic || (proto === 'DNS' ? 'C2' : proto === 'HTTP' ? 'Initial Access' : 'Reconnaissance'),
            rawPayload: e.raw_payload || `${proto} packet dump seq=${idx * 1024} len=128`,
            flaggedByAi: e.flagged_by_ai ?? (e.risk >= 70),
            anomalyScore: (e.risk || 50) / 100,
            packetCount: e.packet_count || 120 * (idx + 1),
            bytesTransferred: e.bytes_transferred || `${4.2 * (idx + 1)} KB`,
            interface: e.interface || 'eth0',
          };
        });

        // Merge backend live events with our rich demonstration dataset
        const merged = [...mapped];
        for (const demo of MOCK_SECURITY_EVENTS) {
          if (!merged.some((m) => m.id === demo.id)) {
            merged.push(demo);
          }
        }
        return { events: merged, isBackend: true };
      }
    }
  } catch (_err) {
    // Backend offline, fallback to simulation
  }

  return { events: MOCK_SECURITY_EVENTS, isBackend: false };
}

export async function fetchStories(): Promise<{ stories: AttackStory[]; isBackend: boolean }> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);

    const response = await authenticatedFetch('/api/stories', {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const json = await response.json();
      const rawStories = Array.isArray(json) ? json : json.stories || [];

      if (rawStories.length > 0) {
        const mapped: AttackStory[] = rawStories.map((s: any, idx: number) => {
          const eventsList = s.events || [];
          const stages = eventsList.map((evtName: string, sIdx: number) => ({
            id: `STG-BE-${sIdx + 1}`,
            stageNumber: sIdx + 1,
            title: evtName.replace(/_/g, ' '),
            timestamp: `14:${20 + sIdx * 5}:00`,
            protocol: (s.protocols && s.protocols[sIdx % s.protocols.length]) || 'TCP',
            description: `Automated detection trigger: ${evtName} on host ${s.source_ip || '192.168.1.50'}`,
            mitreTechnique: sIdx === 0 ? 'T1046: Reconnaissance' : sIdx === 1 ? 'T1110: Brute Force' : 'T1498: DoS',
            severity: sIdx >= 3 ? 'critical' : 'high',
            evidence: `Cross-protocol correlation signature: ${evtName} linked by source ${s.source_ip}`,
          }));

          return {
            id: `INC-2026-0${840 + idx}`,
            title: s.title || `Campaign from ${s.source_ip}: Multi-Protocol Correlation`,
            sourceIp: s.source_ip || '192.168.1.50',
            sourceGeo: 'Internal Subnet / Correlated Threat Actor',
            targetAssets: ['192.168.1.10 (Gateway)', '10.0.4.12 (Bastion)'],
            correlatedEventsCount: s.event_count || eventsList.length || 6,
            protocols: (s.protocols || ['TCP', 'UDP', 'DNS', 'HTTP']) as Protocol[],
            firstSeen: '2026-10-02 14:15:00',
            lastSeen: '2026-10-02 14:58:00',
            riskScore: Math.round(s.risk || 95),
            status: 'Investigating',
            summary: `Automated incident reconstructed by CrossGuard correlation engine. Grouped ${s.event_count || 6} cross-protocol events across ${(s.protocols || []).join(', ')}.`,
            whyCorrelated: [
              `Consistent source origin (${s.source_ip || '192.168.1.50'}) across ${s.event_count || 6} distinct protocol alerts.`,
              'Temporal kill-chain correlation within 15-minute analysis window.',
              'Escalating risk pattern from initial host discovery to volumetric SYN flood and DNS anomaly.',
            ],
            recommendedAction: `Apply perimeter block on ${s.source_ip || '192.168.1.50'} and inspect internal target 192.168.1.10.`,
            stages: stages.length > 0 ? stages : MOCK_ATTACK_STORIES[0].stages,
          };
        });

        // Merge with existing stories
        const merged = [...mapped];
        for (const demo of MOCK_ATTACK_STORIES) {
          if (!merged.some((m) => m.id === demo.id)) {
            merged.push(demo);
          }
        }
        return { stories: merged, isBackend: true };
      }
    }
  } catch (_err) {
    // Backend offline, fallback to simulation
  }

  return { stories: MOCK_ATTACK_STORIES, isBackend: false };
}

export async function updateStoryStatus(
  storyId: string,
  newStatus: string,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await authenticatedFetch(`/api/stories/${encodeURIComponent(storyId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: newStatus, notes }),
    });
    if (res.ok) return { success: true };
    const err = await res.json();
    return { success: false, error: err?.detail || 'Failed to update incident storyline status' };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Network connection failed' };
  }
}

export async function deleteEvents(): Promise<{ success: boolean; message: string }> {
  try {
    const response = await authenticatedFetch('/api/events', {
      method: 'DELETE',
    });
    if (response.ok) {
      return { success: true, message: 'All backend events purged successfully.' };
    }
  } catch (_err) {
    // fallback
  }
  return { success: true, message: 'Demonstration event buffer cleared.' };
}

export function getConnectionStatus(): BackendConnectionStatus {
  return connectionStatus;
}

// ---------------------------------------------------------------------------
// Network Monitoring & Packet Capture APIs (Stage 2)
// ---------------------------------------------------------------------------

export interface NetworkInterfaceInfo {
  id: string;
  name: string;
  description: string;
  scapy_name: string;
  mac_address?: string;
  ipv4_addresses: string[];
  ipv6_addresses: string[];
  is_up: boolean;
  is_loopback: boolean;
  speed_mbps: number;
  can_capture: boolean;
  error_message?: string;
}

export interface DriverDiagnosticStatus {
  platform: string;
  driver_type: string;
  driver_installed: boolean;
  driver_version?: string;
  has_capture_permission: boolean;
  is_admin_or_root: boolean;
  status_summary: string;
  remediation_steps?: string;
}

export interface CapturedPacketMetadata {
  id: string;
  timestamp: string;
  epoch_timestamp: number;
  direction: 'INGRESS' | 'EGRESS' | 'LOCAL';
  source_ip: string;
  source_port?: number;
  dest_ip: string;
  dest_port?: number;
  protocol: string;
  length: number;
  tcp_flags?: string;
  dns_query?: string;
  dns_qtype?: string;
  tls_sni?: string;
  http_method?: string;
  http_path?: string;
  summary: string;
}

export interface NetworkFlowRecord {
  id: string;
  session_id?: string;
  source_ip: string;
  source_port: number;
  dest_ip: string;
  dest_port: number;
  protocol: string;
  state: string;
  packets_in: number;
  packets_out: number;
  bytes_in: number;
  bytes_out: number;
  first_seen: string;
  last_seen: string;
  duration_seconds: number;
  tcp_flags: string;
  risk_score: number;
  src_ip?: string;
  dst_port?: number;
  bytes?: number;
  packets?: number;
}

export interface CaptureStatus {
  state: 'STOPPED' | 'STARTING' | 'RUNNING' | 'PAUSED' | 'ERROR';
  session_id?: string;
  interface_name?: string;
  interface_description?: string;
  started_at?: string;
  uptime_seconds: number;
  total_packets: number;
  total_bytes: number;
  dropped_packets: number;
  packets_per_second: number;
  bytes_per_second: number;
  protocol_distribution: {
    tcp: number;
    udp: number;
    icmp: number;
    dns: number;
    http: number;
    tls: number;
    other: number;
  };
  active_flows_count: number;
  error_message?: string;
}

export async function fetchNetworkInterfaces(): Promise<{
  interfaces: NetworkInterfaceInfo[];
  diagnostics: DriverDiagnosticStatus;
  isBackend: boolean;
  error?: string | null;
}> {
  try {
    const res = await authenticatedFetch('/api/monitoring/interfaces');
    const contentType = res.headers.get('content-type') || '';

    if (!contentType.includes('application/json')) {
      return {
        interfaces: [],
        diagnostics: {
          platform: 'windows',
          driver_type: 'none',
          driver_installed: false,
          has_capture_permission: false,
          is_admin_or_root: false,
          status_summary: `Non-JSON response received from server (${res.status} ${contentType || 'text/html'}).`,
        },
        isBackend: false,
        error: `Server returned non-JSON response (${res.status} ${contentType || 'text/html'}). Please ensure Vite proxy forwards to backend.`,
      };
    }

    if (res.ok) {
      const data = await res.json();
      return {
        interfaces: data.interfaces || [],
        diagnostics: data.diagnostics || {
          platform: 'windows',
          driver_type: 'none',
          driver_installed: false,
          has_capture_permission: false,
          is_admin_or_root: false,
          status_summary: 'Discovered interfaces',
        },
        isBackend: true,
        error: null,
      };
    }

    let errorDetail = `HTTP ${res.status}: ${res.statusText}`;
    try {
      const errJson = await res.json();
      errorDetail = errJson.detail || errJson.error?.message || errorDetail;
    } catch (_e) {}

    return {
      interfaces: [],
      diagnostics: {
        platform: 'windows',
        driver_type: 'none',
        driver_installed: false,
        has_capture_permission: false,
        is_admin_or_root: false,
        status_summary: errorDetail,
      },
      isBackend: false,
      error: res.status === 401
        ? 'Authentication required. Please log in to discover host interfaces.'
        : errorDetail,
    };
  } catch (err: any) {
    return {
      interfaces: [],
      diagnostics: {
        platform: 'windows',
        driver_type: 'none',
        driver_installed: false,
        has_capture_permission: false,
        is_admin_or_root: false,
        status_summary: 'Backend unavailable or network error.',
      },
      isBackend: false,
      error: err.message || 'Cannot reach CrossGuard backend service on http://127.0.0.1:8000',
    };
  }
}

export async function fetchCaptureStatus(): Promise<CaptureStatus | null> {
  try {
    const res = await authenticatedFetch('/api/monitoring/status');
    if (res.ok) {
      return await res.json();
    }
  } catch (_e) {}
  return null;
}

export async function startCapture(
  iface: string,
  bpfFilter?: string
): Promise<{ success: boolean; status?: CaptureStatus; error?: string }> {
  try {
    const res = await authenticatedFetch('/api/monitoring/start', {
      method: 'POST',
      body: JSON.stringify({ interface: iface, bpf_filter: bpfFilter }),
    });
    const data = await res.json();
    if (res.ok) {
      return { success: true, status: data };
    }
    return { success: false, error: data?.detail || data?.error?.message || 'Failed to start capture' };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Network connection failed' };
  }
}

export async function pauseCapture(): Promise<{ success: boolean; status?: CaptureStatus; error?: string }> {
  try {
    const res = await authenticatedFetch('/api/monitoring/pause', {
      method: 'POST',
    });
    const data = await res.json();
    if (res.ok) return { success: true, status: data };
    return { success: false, error: data?.detail || 'Failed to pause capture' };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Network connection failed' };
  }
}

export async function resumeCapture(): Promise<{ success: boolean; status?: CaptureStatus; error?: string }> {
  try {
    const res = await authenticatedFetch('/api/monitoring/resume', {
      method: 'POST',
    });
    const data = await res.json();
    if (res.ok) return { success: true, status: data };
    return { success: false, error: data?.detail || 'Failed to resume capture' };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Network connection failed' };
  }
}

export async function stopCapture(): Promise<{ success: boolean; status?: CaptureStatus; error?: string }> {
  try {
    const res = await authenticatedFetch('/api/monitoring/stop', {
      method: 'POST',
    });
    const data = await res.json();
    if (res.ok) return { success: true, status: data };
    return { success: false, error: data?.detail || 'Failed to stop capture' };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Network connection failed' };
  }
}

export async function fetchRecentPackets(limit: number = 50): Promise<CapturedPacketMetadata[]> {
  try {
    const res = await authenticatedFetch(`/api/monitoring/packets/recent?limit=${limit}`);
    if (res.ok) {
      return await res.json();
    }
  } catch (_e) {}
  return [];
}

export async function fetchActiveFlows(limit: number = 50, protocol?: string): Promise<NetworkFlowRecord[]> {
  try {
    let url = `/api/monitoring/flows?limit=${limit}`;
    if (protocol) url += `&protocol=${encodeURIComponent(protocol)}`;
    const res = await authenticatedFetch(url);
    if (res.ok) {
      return await res.json();
    }
  } catch (_e) {}
  return [];
}

export async function fetchWsTicket(): Promise<string | null> {
  try {
    const res = await authenticatedFetch('/api/auth/ws-ticket', {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      return data.ticket || null;
    }
  } catch (_e) {}
  return null;
}

// ---------------------------------------------------------------------------
// Network Intrusion Detection System APIs (Stage 3)
// ---------------------------------------------------------------------------

export interface DetectionEventRecord {
  id: string;
  rule_id: string;
  detection_type: string;
  source_ip: string;
  destination_ip: string;
  source_port?: number;
  destination_port?: number;
  protocol: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  timestamp: string;
  observed_features: Record<string, any>;
  triggering_threshold: Record<string, any>;
  evidence_references: string[];
  detection_status: 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED' | 'FALSE_POSITIVE';
  description?: string;
  mitre_id?: string;
  mitre_tactic?: string;
}

export interface DetectionRuleRecord {
  rule_id: string;
  name: string;
  detection_type: string;
  description: string;
  severity: string;
  enabled: boolean;
  mitre_id?: string;
  mitre_tactic?: string;
  cooldown_seconds: number;
  parameters: Record<string, any>;
}

export interface DetectionStatsRecord {
  total_events: number;
  active_events: number;
  acknowledged_events: number;
  resolved_events: number;
  by_severity: Record<string, number>;
  by_type: Record<string, number>;
  top_sources: Array<{ ip: string; count: number }>;
  top_destinations: Array<{ ip: string; count: number }>;
  recent_activity_count: number;
}

export async function fetchDetectionEvents(params?: {
  page?: number;
  pageSize?: number;
  severity?: string;
  detectionType?: string;
  status?: string;
}): Promise<{ items: DetectionEventRecord[]; total: number }> {
  try {
    const p = new URLSearchParams();
    if (params?.page) p.set('page', String(params.page));
    if (params?.pageSize) p.set('page_size', String(params.pageSize));
    if (params?.severity) p.set('severity', params.severity);
    if (params?.detectionType) p.set('detection_type', params.detectionType);
    if (params?.status) p.set('detection_status', params.status);

    const res = await authenticatedFetch(`/api/detection/events?${p.toString()}`);
    if (res.ok) {
      const data = await res.json();
      return { items: data.items || [], total: data.total || 0 };
    }
  } catch (_e) {}
  return { items: [], total: 0 };
}

export async function fetchDetectionStats(): Promise<DetectionStatsRecord | null> {
  try {
    const res = await authenticatedFetch('/api/detection/stats');
    if (res.ok) {
      return await res.json();
    }
  } catch (_e) {}
  return null;
}

export async function fetchDetectionRules(): Promise<DetectionRuleRecord[]> {
  try {
    const res = await authenticatedFetch('/api/detection/rules');
    if (res.ok) {
      return await res.json();
    }
  } catch (_e) {}
  return [];
}

export async function updateDetectionEventStatus(
  eventId: string,
  newStatus: string,
  notes?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await authenticatedFetch(`/api/detection/events/${eventId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: newStatus, notes }),
    });
    if (res.ok) return { success: true };
    const err = await res.json();
    return { success: false, error: err?.detail || 'Update failed' };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Network error' };
  }
}

export async function updateDetectionRule(
  ruleId: string,
  updates: Partial<DetectionRuleRecord>
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await authenticatedFetch(`/api/detection/rules/${ruleId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    if (res.ok) return { success: true };
    const err = await res.json();
    return { success: false, error: err?.detail || 'Update rule failed' };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Network error' };
  }
}

// ---------------------------------------------------------------------------
// Threat Response & Firewall APIs
// ---------------------------------------------------------------------------

export interface BlockedIpRecord {
  ip: string;
  reason: string;
  blocked_at: string;
  expires_at: string;
  remaining_seconds: number;
  rule_name: string;
}

export async function fetchActiveBlocks(): Promise<BlockedIpRecord[]> {
  try {
    const res = await authenticatedFetch('/api/response/blocks');
    if (res.ok) {
      const data = await res.json();
      return data.active_blocks || [];
    }
  } catch (_e) {}
  return [];
}

export async function blockIpAddress(ip: string, reason?: string, durationSeconds: number = 900): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await authenticatedFetch('/api/response/block', {
      method: 'POST',
      body: JSON.stringify({ ip, reason: reason || 'Analyst threat mitigation', duration_seconds: durationSeconds }),
    });
    if (res.ok) return { success: true };
    const err = await res.json();
    return { success: false, error: err?.detail || 'Failed to block IP' };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Network connection failed' };
  }
}

export async function unblockIpAddress(ip: string): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await authenticatedFetch(`/api/response/block/${encodeURIComponent(ip)}`, {
      method: 'DELETE',
    });
    if (res.ok) return { success: true };
    const err = await res.json();
    return { success: false, error: err?.detail || 'Failed to unblock IP' };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Network connection failed' };
  }
}

// ---------------------------------------------------------------------------
// AI Security Analysis & Ollama APIs
// ---------------------------------------------------------------------------

export interface AiAnalysisResult {
  analysis_id: string;
  anomaly_score: number;
  shannon_entropy: number;
  confidence_score: number;
  mitre_technique: string;
  explanation: string;
  recommendations: string[];
  ai_engine: string;
}

export async function fetchAiStatus(): Promise<{ online: boolean; active_model?: string; models: string[] }> {
  try {
    const res = await authenticatedFetch('/api/ai/status');
    if (res.ok) return await res.json();
  } catch (_e) {}
  return { online: false, models: [] };
}

export async function analyzeSecurityEvent(event: Record<string, any>): Promise<AiAnalysisResult | null> {
  try {
    const res = await authenticatedFetch('/api/ai/analyze-event', {
      method: 'POST',
      body: JSON.stringify({ event }),
    });
    if (res.ok) return await res.json();
  } catch (_e) {}
  return null;
}

export async function querySocAi(query: string): Promise<{ answer: string; source: string } | null> {
  try {
    const res = await authenticatedFetch('/api/ai/query', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
    if (res.ok) return await res.json();
  } catch (_e) {}
  return null;
}

// ---------------------------------------------------------------------------
// Attack Simulation Lab APIs
// ---------------------------------------------------------------------------

export interface SimulationScenario {
  id: string;
  name: string;
  category: string;
  mitre_id: string;
  description: string;
  duration_seconds: number;
  packet_count: number;
}

export async function fetchSimulationScenarios(): Promise<SimulationScenario[]> {
  try {
    const res = await authenticatedFetch('/api/simulation/scenarios');
    if (res.ok) {
      const data = await res.json();
      return data.scenarios || [];
    }
  } catch (_e) {}
  return [];
}

export async function runSimulationScenario(scenarioId: string, targetIp: string = '127.0.0.1'): Promise<{ success: boolean; message: string }> {
  try {
    const res = await authenticatedFetch('/api/simulation/run', {
      method: 'POST',
      body: JSON.stringify({ scenario_id: scenarioId, target_ip: targetIp }),
    });
    const data = await res.json();
    if (res.ok) return { success: true, message: data.message };
    return { success: false, message: data.detail || 'Simulation launch rejected by safety controller.' };
  } catch (e: any) {
    return { success: false, message: e?.message || 'Network connection failed' };
  }
}

export async function stopSimulation(): Promise<{ success: boolean; message: string }> {
  try {
    const res = await authenticatedFetch('/api/simulation/stop', {
      method: 'POST',
    });
    const data = await res.json();
    if (res.ok) return { success: true, message: data.message };
  } catch (_e) {}
  return { success: false, message: 'Failed to stop simulation' };
}

// ---------------------------------------------------------------------------
// Security Reporting APIs
// ---------------------------------------------------------------------------

export async function fetchReportSummary(): Promise<Record<string, any> | null> {
  try {
    const res = await authenticatedFetch('/api/reports/summary');
    if (res.ok) return await res.json();
  } catch (_e) {}
  return null;
}

export function getEventsCsvDownloadUrl(): string {
  return `${API_BASE_URL}/api/reports/csv`;
}

export async function downloadReportCsv(): Promise<boolean> {
  try {
    const res = await authenticatedFetch('/api/reports/csv');
    if (res.ok) {
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `crossguard_events_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      return true;
    }
  } catch (_e) {}
  return false;
}

export async function triggerCorrelation(): Promise<{ success: boolean; stories: any[] }> {
  try {
    const res = await authenticatedFetch('/api/correlation/correlate-now', {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      return { success: true, stories: data.stories || [] };
    }
  } catch (_e) {}
  return { success: false, stories: [] };
}
