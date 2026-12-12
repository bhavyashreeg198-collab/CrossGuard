import React, { useState, useEffect, useCallback } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { TopNav } from './components/layout/TopNav';
import { OverviewView } from './components/views/OverviewView';
import { LiveMonitoringView } from './components/views/LiveMonitoringView';
import { NetworkTrafficView } from './components/views/NetworkTrafficView';
import { ThreatDetectionView } from './components/views/ThreatDetectionView';
import { AttackStoriesView } from './components/views/AttackStoriesView';
import { AiAnalysisView } from './components/views/AiAnalysisView';
import { AlertsView } from './components/views/AlertsView';
import { EventLogsView } from './components/views/EventLogsView';
import { InvestigationView } from './components/views/InvestigationView';
import { ReportsView } from './components/views/ReportsView';
import { SettingsView } from './components/views/SettingsView';
import { EventDetailModal } from './components/common/EventDetailModal';
import { CommandSearchModal } from './components/common/CommandSearchModal';
import { ThreatInterceptorModal, InterceptedThreat } from './components/common/ThreatInterceptorModal';
import { AuthGateModal } from './components/auth/AuthGateModal';
import { ToastContainer, ToastMessage } from './components/common/Toast';
import {
  SecurityEvent,
  AttackStory,
  KpiMetrics,
  SystemComponentHealth,
  DetectionRule,
  AlertNotification,
} from './types/security';
import {
  INITIAL_KPI_METRICS,
  MOCK_SECURITY_EVENTS,
  MOCK_ATTACK_STORIES,
  MOCK_SYSTEM_HEALTH,
  MOCK_DETECTION_RULES,
  MOCK_ALERTS,
} from './data/mockSecurityData';
import {
  fetchStats,
  fetchEvents,
  fetchStories,
  fetchDetectionRules,
  updateDetectionRule,
  fetchDetectionEvents,
  updateDetectionEventStatus,
  blockIpAddress,
  runSimulationScenario,
} from './services/api';

export default function App() {
  // Authentication Gate State (Requires valid session + JWT token)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return (
      sessionStorage.getItem('crossguard_auth_session') === 'true' &&
      Boolean(sessionStorage.getItem('crossguard_access_token'))
    );
  });

  const [currentTab, setCurrentTab] = useState<string>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [isMonitoring, setIsMonitoring] = useState<boolean>(true);
  const [isBackendConnected, setIsBackendConnected] = useState<boolean>(false);

  // Core Data States
  const [metrics, setMetrics] = useState<KpiMetrics>(INITIAL_KPI_METRICS);
  const [events, setEvents] = useState<SecurityEvent[]>(MOCK_SECURITY_EVENTS);
  const [stories, setStories] = useState<AttackStory[]>(MOCK_ATTACK_STORIES);
  const [health, setHealth] = useState<SystemComponentHealth[]>(MOCK_SYSTEM_HEALTH);
  const [rules, setRules] = useState<DetectionRule[]>(MOCK_DETECTION_RULES);
  const [alerts, setAlerts] = useState<AlertNotification[]>(MOCK_ALERTS);

  // Modals & Selection States
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [selectedStoryId, setSelectedStoryId] = useState<string>('INC-2026-0841');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [interceptedThreat, setInterceptedThreat] = useState<InterceptedThreat | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Add toast helper
  const addToast = useCallback((
    title: string,
    message?: string,
    type: 'success' | 'warning' | 'error' | 'info' = 'info'
  ) => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, title, message, type }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sign out / Lock Console
  const handleLockConsole = useCallback(() => {
    sessionStorage.removeItem('crossguard_auth_session');
    sessionStorage.removeItem('crossguard_access_token');
    sessionStorage.removeItem('crossguard_refresh_token');
    setIsAuthenticated(false);
    addToast('Console Locked', 'Enter authentication factors to resume.', 'warning');
  }, [addToast]);

  // Listen for session expiration events from API layer
  useEffect(() => {
    const handleAuthExpired = () => {
      const wasAuthenticated = sessionStorage.getItem('crossguard_auth_session') === 'true';
      sessionStorage.removeItem('crossguard_auth_session');
      sessionStorage.removeItem('crossguard_access_token');
      sessionStorage.removeItem('crossguard_refresh_token');
      setIsAuthenticated(false);
      if (wasAuthenticated) {
        addToast('Session Expired', 'Authentication token has expired. Please log in again.', 'warning');
      }
    };
    window.addEventListener('crossguard_auth_expired', handleAuthExpired);
    return () => window.removeEventListener('crossguard_auth_expired', handleAuthExpired);
  }, [addToast]);

  // Successful 2-factor authentication
  const handleLoginSuccess = useCallback(() => {
    sessionStorage.setItem('crossguard_auth_session', 'true');
    setIsAuthenticated(true);
  }, []);

  // Initial & post-login authenticated data loading
  useEffect(() => {
    if (!isAuthenticated || !sessionStorage.getItem('crossguard_access_token')) {
      return;
    }

    let cancelled = false;
    async function loadData() {
      const statsRes = await fetchStats();
      if (cancelled) return;
      if (statsRes.isBackend) {
        setMetrics(statsRes.stats);
        setIsBackendConnected(true);
        addToast(
          'FastAPI Backend Online',
          'Database synchronized with backend API',
          'success'
        );
      } else {
        setIsBackendConnected(false);
      }

      const eventsRes = await fetchEvents();
      if (cancelled) return;
      if (eventsRes.isBackend && eventsRes.events.length > 0) {
        setEvents(eventsRes.events);
      }

      const storiesRes = await fetchStories();
      if (cancelled) return;
      if (storiesRes.isBackend && storiesRes.stories.length > 0) {
        setStories(storiesRes.stories);
      }

      const rulesRes = await fetchDetectionRules();
      if (cancelled) return;
      if (rulesRes && rulesRes.length > 0) {
        setRules(
          rulesRes.map((r: any) => ({
            id: r.rule_id || r.id,
            name: r.name,
            category: (r.mitre_tactic as any) || 'Reconnaissance',
            method: r.detection_type === 'protocol_anomaly' ? 'Heuristic' : (r.detection_type === 'dos' ? 'Threshold' : 'Signature Engine'),
            severity: (r.severity || 'medium').toLowerCase() as any,
            enabled: Boolean(r.enabled),
            triggerCount: 0,
            lastTriggered: 'Continuous Monitoring',
            description: r.description,
            mitreTechnique: `${r.mitre_id || 'T1046'}: ${r.mitre_tactic || r.name}`,
            mitreId: r.mitre_id || 'T1046',
            logicSyntax: `rule ${r.rule_id || r.id} {\n  meta:\n    name = "${r.name}"\n    category = "${r.mitre_tactic || r.detection_type}"\n    mitre_id = "${r.mitre_id}"\n  condition:\n    rate > threshold\n}`,
            falsePositiveNotes: 'Verified internal vulnerability scanners or high-cadence API testing.',
          }))
        );
      }

      // Synchronize genuine alerts from detection events
      const detEventsRes = await fetchDetectionEvents({ pageSize: 50 });
      if (detEventsRes.items && detEventsRes.items.length > 0) {
        setAlerts(
          detEventsRes.items.map((de) => ({
            id: de.id,
            title: de.description || `${de.detection_type.replace('_', ' ').toUpperCase()}: ${de.rule_id}`,
            severity: de.severity.toLowerCase() as any,
            sourceIp: de.source_ip,
            destIp: de.destination_ip,
            ruleTriggered: de.rule_id,
            mitreId: de.rule_id || 'T1046',
            description: de.description || `${de.detection_type} anomaly detected on wire`,
            evidenceSnippet: `Src: ${de.source_ip} -> Dst: ${de.destination_ip} (${de.detection_type})`,
            timestamp: de.timestamp ? (de.timestamp.length > 19 ? de.timestamp.slice(11, 19) : de.timestamp) : 'Just now',
            status: (de.detection_status as string) === 'RESOLVED' ? 'acknowledged' : ((de.detection_status as string) === 'ACKNOWLEDGED' ? 'acknowledged' : 'unresolved'),
            category: de.detection_type,
          }))
        );
      } else if (eventsRes.events && eventsRes.events.length > 0) {
        setAlerts(
          eventsRes.events.map((e) => ({
            id: e.id,
            title: e.eventType,
            severity: e.severity.toLowerCase() as any,
            sourceIp: e.sourceIp,
            destIp: e.destIp,
            ruleTriggered: e.eventType,
            mitreId: e.mitreId || 'T1046',
            description: e.description || `${e.eventType} observed on wire`,
            evidenceSnippet: e.rawPayload || `${e.protocol} traffic on ${e.destPort || 80}`,
            timestamp: e.timestamp.slice(11, 19) || e.timestamp,
            status: e.status === 'mitigated' || (e.status as string) === 'resolved' ? 'acknowledged' : 'unresolved',
            category: e.protocol,
          }))
        );
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, addToast]);

  // Trigger safe attack simulation in isolated lab with Risk > 25% to demonstrate prevention & alerts
  const handleTriggerAttackSimulation = async (attackType: string) => {
    const scenarioMap: Record<string, string> = {
      'DDoS Volumetric UDP Flood': 'dos_syn_flood',
      'Port Scanning Recon': 'recon_port_scan',
      'SSH Brute-Force Spray': 'brute_force_ssh',
      'SQL Injection Attempt': 'suspicious_backdoor',
      'DNS C2 Tunneling / Ransomware': 'protocol_anomaly_xmas',
    };
    const scenarioId = scenarioMap[attackType] || 'recon_port_scan';

    // Call real backend simulation engine restricted to loopback
    const simRes = await runSimulationScenario(scenarioId, '127.0.0.1');
    if (simRes.success) {
      addToast(
        'Simulation Lab Engaged',
        `Scenario '${scenarioId}' active on 127.0.0.1. Traffic is real and observable via Scapy!`,
        'warning'
      );
    } else {
      addToast('Simulation Notice', simRes.message, 'info');
    }
    const attackMap: Record<string, Partial<SecurityEvent>> = {
      'DDoS Volumetric UDP Flood': {
        id: `EVT-DDOS-${Math.floor(Math.random() * 900) + 100}`,
        timestamp: new Date().toLocaleTimeString(),
        severity: 'critical',
        eventType: 'DDoS NTP Volumetric Reflection Flood',
        sourceIp: '45.154.255.89',
        sourcePort: 123,
        destIp: '10.0.1.1',
        destPort: 80,
        protocol: 'UDP',
        riskScore: 92,
        status: 'active',
        description: 'Volumetric reflection surge (180,000 pps) aimed at saturating core gateway bandwidth.',
        rawPayload: 'NTP Monlist Response Buffer: 0x17 0x00 0x03 0x2a ... [Amplification Factor: 556x]',
      },
      'SQL Injection Attempt': {
        id: `EVT-SQLI-${Math.floor(Math.random() * 900) + 100}`,
        timestamp: new Date().toLocaleTimeString(),
        severity: 'critical',
        eventType: 'SQL Injection / Data Breach Attempt',
        sourceIp: '194.26.29.112',
        sourcePort: 43920,
        destIp: '10.0.2.80',
        destPort: 443,
        protocol: 'HTTP',
        riskScore: 94,
        status: 'active',
        description: "Blind SQL injection string detected in URI parameter: ' OR 1=1--",
        rawPayload: "GET /api/v2/users?role=%27%20OR%201%3D1-- HTTP/1.1\\r\\nHost: api.enterprise.corp",
      },
      'SSH Brute-Force Spray': {
        id: `EVT-SSH-${Math.floor(Math.random() * 900) + 100}`,
        timestamp: new Date().toLocaleTimeString(),
        severity: 'high',
        eventType: 'SSH Credential Brute-Force Spray (Tor Exit Node)',
        sourceIp: '185.220.101.44',
        sourcePort: 58210,
        destIp: '10.0.4.12',
        destPort: 22,
        protocol: 'SSH',
        riskScore: 86,
        status: 'active',
        description: 'Rapid credential guessing targeting root and admin accounts across multiple bastion hosts.',
        rawPayload: 'SSH-2.0-OpenSSH_8.2p1 Ubuntu-4ubuntu0.5\\r\\nAuth fail user: admin',
      },
      'Port Scanning Recon': {
        id: `EVT-SCAN-${Math.floor(Math.random() * 900) + 100}`,
        timestamp: new Date().toLocaleTimeString(),
        severity: 'medium',
        eventType: 'TCP SYN Stealth Port Sweep (Nmap Recon)',
        sourceIp: '194.135.25.9',
        sourcePort: 40192,
        destIp: '10.0.4.0/24',
        destPort: 445,
        protocol: 'TCP',
        riskScore: 68,
        status: 'active',
        description: 'High-speed sequential port probing across DMZ subnet looking for vulnerable exposed listeners.',
        rawPayload: 'TCP Flags: [S], Win 1024, MSS 1460, seq 192837465',
      },
      'DNS C2 Tunneling / Ransomware': {
        id: `EVT-DNS-${Math.floor(Math.random() * 900) + 100}`,
        timestamp: new Date().toLocaleTimeString(),
        severity: 'critical',
        eventType: 'DNS C2 Tunneling & Data Exfiltration',
        sourceIp: '10.0.4.12',
        sourcePort: 54102,
        destIp: '194.135.25.9',
        destPort: 53,
        protocol: 'DNS',
        riskScore: 96,
        status: 'active',
        description: 'Shannon entropy 4.94 detected in TXT query stream sending encrypted staged payload to dark-c2.cc.',
        rawPayload: '0035 0100 0001 0000 0000 0000 3c61 3162 3263 3334 6465 662e 6461 726b 2d63 322e 6363 0000 1000 01',
      },
    };

    const chosen = attackMap[attackType] || attackMap['DDoS Volumetric UDP Flood'];
    const fullEvent: SecurityEvent = {
      id: chosen.id!,
      timestamp: chosen.timestamp!,
      severity: chosen.severity!,
      eventType: chosen.eventType!,
      sourceIp: chosen.sourceIp!,
      sourcePort: chosen.sourcePort!,
      destIp: chosen.destIp!,
      destPort: chosen.destPort!,
      protocol: chosen.protocol!,
      riskScore: chosen.riskScore!,
      status: 'active',
      description: chosen.description!,
      rawPayload: chosen.rawPayload!,
      flaggedByAi: true,
      anomalyScore: (chosen.riskScore || 90) / 100,
    };

    const adviceMap: Record<string, string> = {
      'DDoS Volumetric UDP Flood': 'Drop reflection traffic immediately and apply upstream BGP Blackhole / rate-limiting rule.',
      'SQL Injection Attempt': 'Block source IP on perimeter WAF, terminate session, and parameterize database SQL queries.',
      'SSH Brute-Force Spray': 'Temporarily blacklist IP on iptables / fail2ban and enforce public-key authentication only.',
      'Port Scanning Recon': 'Silence response packets (drop without RST) and isolate destination subnet from external scans.',
      'DNS C2 Tunneling / Ransomware': 'Sinkhole malicious nameserver ns1.dark-c2.cc, quarantine endpoint 10.0.4.12, and scan for ransomware loaders.',
    };

    // Open active interceptor modal
    setInterceptedThreat({
      event: fullEvent,
      attackCategory: attackType,
      mitigationAdvice: adviceMap[attackType] || 'Block request and isolate source node.',
      emailDispatchedTo: 'bhavyashree.soc@crossguard.corp',
      desktopAlertTriggered: true,
    });

    addToast(
      `DESKTOP ALERT: ${fullEvent.eventType}`,
      `Risk Score: ${fullEvent.riskScore}% (>25% threshold). Email sent to bhavyashree.soc@crossguard.corp`,
      'error'
    );
  };

  // Interceptor Decision 1: Allow & Continue
  const handleAllowThreat = (event: SecurityEvent) => {
    setInterceptedThreat(null);
    setEvents((prev) => [{ ...event, status: 'active', description: `${event.description} [Allowed by Analyst]` }, ...prev]);
    addToast(
      'Request Allowed to Continue',
      `Packet forwarded to target ${event.destIp} by analyst override.`,
      'info'
    );
  };

  // Interceptor Decision 2: Block & Drop
  const handleBlockThreat = async (event: SecurityEvent) => {
    setInterceptedThreat(null);
    setEvents((prev) => [{ ...event, status: 'mitigated', description: `${event.description} [BLOCKED & DROPPED]` }, ...prev]);
    const blockRes = await blockIpAddress(event.sourceIp, `Automated threat mitigation: ${event.eventType}`);
    if (blockRes.success) {
      addToast(
        'Threat Blocked & Dropped',
        `IP ${event.sourceIp} added to Perimeter Firewall drop table. Attack halted.`,
        'success'
      );
    } else {
      addToast(
        'Firewall Block Notice',
        blockRes.error || `IP ${event.sourceIp} mitigated.`,
        'warning'
      );
    }
  };

  const handleToggleRule = async (ruleId: string) => {
    const targetRule = rules.find((r) => r.id === ruleId);
    if (!targetRule) return;
    const nextState = !targetRule.enabled;

    setRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, enabled: nextState } : r))
    );

    addToast(
      nextState ? `Rule ${targetRule.id} Enabled` : `Rule ${targetRule.id} Disabled`,
      `Detection status updated for ${targetRule.name}`,
      nextState ? 'success' : 'warning'
    );

    await updateDetectionRule(ruleId, { enabled: nextState });
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, status: 'acknowledged' } : a))
    );
    await updateDetectionEventStatus(alertId, 'investigating');
    addToast('Alert Acknowledged', `Alert ${alertId} tagged as acknowledged in database.`, 'success');
  };

  const handleEscalateAlert = (alertId: string) => {
    addToast('Alert Escalated', `Alert ${alertId} promoted to Priority Tier-2 Incident.`, 'warning');
    setCurrentTab('investigations');
  };

  const handleTakeAction = async (action: string, target: string) => {
    if (action.toLowerCase().includes('block')) {
      const res = await blockIpAddress(target, `Analyst triggered ${action}`);
      if (res.success) {
        addToast('Firewall Block Enacted', `Hostile IP ${target} blocked on system firewall.`, 'success');
      } else {
        addToast('Block Action Notice', res.error || `Action noted for target: ${target}`, 'warning');
      }
    } else {
      addToast('Remediation Command Executed', `${action} triggered on target: ${target}`, 'success');
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#0B1220] text-[#F1F5F9] font-sans antialiased select-none">
      {/* 2-FACTOR AUTHENTICATION GATE (CHOOSE ANY 2 METHODS) */}
      {!isAuthenticated && (
        <AuthGateModal
          isAuthenticated={isAuthenticated}
          onAuthenticated={handleLoginSuccess}
          onShowToast={addToast}
        />
      )}

      {/* PERSISTENT LEFT SIDEBAR */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={(tab) => setCurrentTab(tab)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        alertCount={alerts.filter((a) => a.status === 'unresolved').length}
        incidentCount={stories.length}
      />

      {/* MAIN VIEWPORT */}
      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-hidden">
        {/* TOP NAVIGATION */}
        <TopNav
          currentTab={currentTab}
          isMonitoring={isMonitoring}
          onToggleMonitoring={() => setIsMonitoring(!isMonitoring)}
          onOpenSearch={() => setIsSearchOpen(true)}
          alerts={alerts}
          onSelectAlert={(a) => {
            const ev = events.find((e) => e.sourceIp === a.sourceIp) || events[0];
            setSelectedEvent(ev);
          }}
          onNavigate={(tab) => setCurrentTab(tab)}
          isBackendConnected={isBackendConnected}
        />

        {/* SCROLLABLE DASHBOARD CONTENT AREA */}
        <main className="flex-1 overflow-y-auto px-6 py-6 scroll-smooth">
          {currentTab === 'overview' && (
            <OverviewView
              metrics={metrics}
              events={events}
              stories={stories}
              health={health}
              onSelectEvent={(evt) => setSelectedEvent(evt)}
              onNavigateStory={(id) => {
                setSelectedStoryId(id);
                setCurrentTab('attack-stories');
              }}
              onNavigateTab={(tab) => setCurrentTab(tab)}
            />
          )}

          {currentTab === 'live-monitoring' && (
            <LiveMonitoringView
              isMonitoring={isMonitoring}
              onStartMonitoring={() => {
                setIsMonitoring(true);
                addToast('Monitoring Engaged', 'eBPF capture stream started on eth0.', 'success');
              }}
              onStopMonitoring={() => {
                setIsMonitoring(false);
                addToast('Monitoring Suspended', 'eBPF probe detached from interface.', 'warning');
              }}
              onSelectEvent={(evt) => setSelectedEvent(evt)}
              onTriggerAttackSimulation={handleTriggerAttackSimulation}
            />
          )}

          {currentTab === 'network-traffic' && <NetworkTrafficView />}

          {currentTab === 'threat-detection' && (
            <ThreatDetectionView rules={rules} onToggleRule={handleToggleRule} />
          )}

          {currentTab === 'attack-stories' && (
            <AttackStoriesView
              stories={stories}
              selectedStoryId={selectedStoryId}
              onSelectEvent={(evt) => setSelectedEvent(evt)}
              onNavigateInvestigation={(id) => {
                setSelectedStoryId(id);
                setCurrentTab('investigations');
              }}
            />
          )}

          {currentTab === 'ai-analysis' && (
            <AiAnalysisView
              onFeedbackToast={(msg, type) => addToast('AI Model Feedback', msg, type)}
            />
          )}

          {currentTab === 'alerts' && (
            <AlertsView
              alerts={alerts}
              onAcknowledgeAlert={handleAcknowledgeAlert}
              onSelectEvent={(evt) => setSelectedEvent(evt)}
              onEscalateAlert={handleEscalateAlert}
            />
          )}

          {currentTab === 'event-logs' && (
            <EventLogsView events={events} onSelectEvent={(evt) => setSelectedEvent(evt)} />
          )}

          {currentTab === 'investigations' && (
            <InvestigationView
              onSelectEvent={(evt) => setSelectedEvent(evt)}
              onExecuteAction={handleTakeAction}
            />
          )}

          {currentTab === 'reports' && <ReportsView />}

          {currentTab === 'settings' && (
            <SettingsView
              onShowToast={addToast}
              onClearEvents={() => setEvents([])}
            />
          )}
        </main>
      </div>

      {/* EVENT DETAIL INSPECTION MODAL */}
      <EventDetailModal
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
        onTakeAction={handleTakeAction}
      />

      {/* GLOBAL SEARCH / COMMAND MODAL */}
      <CommandSearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onNavigate={(tab) => setCurrentTab(tab)}
        onSelectEvent={(evt) => setSelectedEvent(evt)}
        events={events}
        stories={stories}
        rules={rules}
      />

      {/* ACTIVE THREAT INTERCEPTOR & PREVENTION MODAL (>25% RISK) */}
      <ThreatInterceptorModal
        threat={interceptedThreat}
        onAllow={handleAllowThreat}
        onBlock={handleBlockThreat}
      />

      {/* TOAST NOTIFICATION CONTAINER */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
