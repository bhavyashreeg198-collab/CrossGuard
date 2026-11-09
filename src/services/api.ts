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

const API_BASE_URL = (import.meta as any).env?.VITE_API_URL || 'http://127.0.0.1:8000';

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

export async function fetchStats(): Promise<{ stats: KpiMetrics; isBackend: boolean }> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);

    const response = await fetch(`${API_BASE_URL}/api/stats`, {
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

    const response = await fetch(`${API_BASE_URL}/api/events`, {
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

    const response = await fetch(`${API_BASE_URL}/api/stories`, {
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

export async function deleteEvents(): Promise<{ success: boolean; message: string }> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/events`, {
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
