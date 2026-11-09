import React, { useState, useEffect } from 'react';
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
import { fetchStats, fetchEvents, fetchStories } from './services/api';

export default function App() {
  // Authentication Gate State (Requires Any 2 Methods)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem('crossguard_auth_session') === 'true';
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
  const addToast = (
    title: string,
    message?: string,
    type: 'success' | 'warning' | 'error' | 'info' = 'info'
  ) => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, title, message, type }]);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Sign out / Lock Console
  const handleLockConsole = () => {
    sessionStorage.removeItem('crossguard_auth_session');
    setIsAuthenticated(false);
    addToast('Console Locked', 'Enter any two authentication factors to resume.', 'warning');
  };

  // Successful 2-factor authentication
  const handleLoginSuccess = () => {
    sessionStorage.setItem('crossguard_auth_session', 'true');
    setIsAuthenticated(true);
  };

  // Initial data loading
  useEffect(() => {
    async function loadData() {
      const statsRes = await fetchStats();
      if (statsRes.isBackend) {
        setMetrics(statsRes.stats);
        setIsBackendConnected(true);
        addToast(
          'FastAPI Backend Online',
          'Database synchronized on http://localhost:8000',
          'success'
        );
      } else {
        setIsBackendConnected(false);
      }

      const eventsRes = await fetchEvents();
      if (eventsRes.isBackend && eventsRes.events.length > 0) {
        setEvents(eventsRes.events);
      }

      const storiesRes = await fetchStories();
      if (storiesRes.isBackend && storiesRes.stories.length > 0) {
        setStories(storiesRes.stories);
      }
    }

    loadData();
  }, []);

  // Trigger attack simulation with Risk > 25% to demonstrate prevention & email/desktop alerts
  const handleTriggerAttackSimulation = (attackType: string) => {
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
  const handleBlockThreat = (event: SecurityEvent) => {
    setInterceptedThreat(null);
    setEvents((prev) => [{ ...event, status: 'mitigated', description: `${event.description} [BLOCKED & DROPPED]` }, ...prev]);
    addToast(
      'Threat Blocked & Dropped',
      `IP ${event.sourceIp} added to Perimeter Firewall drop table. Attack halted.`,
      'success'
    );
  };

  const handleToggleRule = (ruleId: string) => {
    setRules((prev) =>
      prev.map((r) => {
        if (r.id === ruleId) {
          const nextState = !r.enabled;
          addToast(
            nextState ? `Rule ${r.id} Enabled` : `Rule ${r.id} Disabled`,
            `Detection status updated for ${r.name}`,
            nextState ? 'success' : 'warning'
          );
          return { ...r, enabled: nextState };
        }
        return r;
      })
    );
  };

  const handleAcknowledgeAlert = (alertId: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, status: 'acknowledged' } : a))
    );
    addToast('Alert Acknowledged', `Alert ${alertId} tagged as acknowledged.`, 'success');
  };

  const handleEscalateAlert = (alertId: string) => {
    addToast('Alert Escalated', `Alert ${alertId} promoted to Priority Tier-2 Incident.`, 'warning');
    setCurrentTab('investigations');
  };

  const handleTakeAction = (action: string, target: string) => {
    addToast('Remediation Command Executed', `${action} triggered on target: ${target}`, 'success');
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
