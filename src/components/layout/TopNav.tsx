import React, { useState, useEffect } from 'react';
import {
  Search,
  Bell,
  Clock,
  Radio,
  ChevronRight,
  Shield,
  CheckCircle,
  Database,
  ExternalLink,
  LogOut,
  User,
  Sliders,
} from 'lucide-react';
import { AlertNotification } from '../../types/security';

interface TopNavProps {
  currentTab: string;
  isMonitoring: boolean;
  onToggleMonitoring: () => void;
  onOpenSearch: () => void;
  alerts: AlertNotification[];
  onSelectAlert: (alert: AlertNotification) => void;
  onNavigate: (tab: string) => void;
  isBackendConnected: boolean;
}

export const TopNav: React.FC<TopNavProps> = ({
  currentTab,
  isMonitoring,
  onOpenSearch,
  alerts,
  onSelectAlert,
  onNavigate,
  isBackendConnected,
}) => {
  const [currentTime, setCurrentTime] = useState<string>('');
  const [utcTime, setUtcTime] = useState<string>('');
  const [showUtc, setShowUtc] = useState<boolean>(false);
  const [showNotifications, setShowNotifications] = useState<boolean>(false);
  const [showUserMenu, setShowUserMenu] = useState<boolean>(false);

  useEffect(() => {
    const updateClocks = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('en-US', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      setUtcTime(
        now.toISOString().slice(11, 19) + ' UTC'
      );
    };

    updateClocks();
    const interval = setInterval(updateClocks, 1000);
    return () => clearInterval(interval);
  }, []);

  const tabLabels: Record<string, string> = {
    overview: 'Security Operations Overview',
    'live-monitoring': 'Live Packet & Telemetry Stream',
    'network-traffic': 'Network Traffic & Protocol Analytics',
    'threat-detection': 'Threat Detection Rules & Engine',
    'attack-stories': 'Attack Storylines & Event Correlation',
    'ai-analysis': 'AI Anomaly Detection & Model Diagnostics',
    alerts: 'Security Alerts & Incident Triage',
    'event-logs': 'SIEM Event Explorer & Log Search',
    investigations: 'Incident Investigation & Response Workspace',
    reports: 'SOC Executive & Technical Reporting',
    settings: 'Platform & Engine Configuration',
  };

  const unreadAlerts = alerts.filter((a) => a.status === 'unresolved');

  return (
    <header className="h-16 px-6 border-b border-[#1E293B] bg-[#0F172A]/90 backdrop-blur-md flex items-center justify-between gap-4 sticky top-0 z-20 select-none">
      {/* Breadcrumb Navigation */}
      <div className="flex items-center gap-2 text-xs">
        <span className="text-slate-400 font-medium">CrossGuard</span>
        <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
        <span className="text-emerald-400 font-semibold tracking-wide">
          {tabLabels[currentTab] || currentTab}
        </span>
      </div>

      {/* Center - Global Search Bar */}
      <div className="hidden lg:flex flex-1 max-w-md mx-4">
        <button
          onClick={onOpenSearch}
          className="w-full flex items-center justify-between px-3.5 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700/60 hover:border-slate-500 text-slate-400 hover:text-slate-200 transition-colors text-xs"
        >
          <div className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-sky-400" />
            <span>Search IPs, CVEs, rules, or MITRE tactics...</span>
          </div>
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-3">
        {/* Backend Connectivity Status */}
        <div
          title={
            isBackendConnected
              ? 'FastAPI Backend Online at localhost:8000'
              : 'Demonstration Mode (Active SOC Telemetry Simulation)'
          }
          className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border"
          style={{
            backgroundColor: isBackendConnected
              ? 'rgba(34, 197, 94, 0.1)'
              : 'rgba(56, 189, 248, 0.1)',
            borderColor: isBackendConnected
              ? 'rgba(34, 197, 94, 0.3)'
              : 'rgba(56, 189, 248, 0.3)',
            color: isBackendConnected ? '#4ADE80' : '#38BDF8',
          }}
        >
          <Database className="w-3 h-3" />
          <span className="font-semibold">
            {isBackendConnected ? 'API SYNCED' : 'DEMO SIMULATION'}
          </span>
        </div>

        {/* Live Monitoring Badge */}
        <div
          className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold tracking-wider border transition-all ${
            isMonitoring
              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40 shadow-sm shadow-emerald-950'
              : 'bg-rose-500/15 text-rose-400 border-rose-500/40'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isMonitoring ? 'bg-emerald-400 animate-ping' : 'bg-rose-400'
            }`}
          />
          <Radio className="w-3.5 h-3.5" />
          <span>{isMonitoring ? 'LIVE (eth0)' : 'STANDBY'}</span>
        </div>

        {/* Live System Time */}
        <button
          onClick={() => setShowUtc(!showUtc)}
          title="Click to toggle UTC / Local time"
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#111C2E] border border-slate-800 text-xs font-mono text-slate-300 hover:text-slate-100 transition-colors"
        >
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <span>{showUtc ? utcTime : `${currentTime} LOC`}</span>
        </button>

        {/* Notification Bell */}
        <div className="relative">
          <button
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowUserMenu(false);
            }}
            className="relative p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
            title="Active Security Alerts"
          >
            <Bell className="w-4 h-4" />
            {unreadAlerts.length > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-white font-mono text-[9px] font-bold flex items-center justify-center animate-pulse">
                {unreadAlerts.length}
              </span>
            )}
          </button>

          {/* Notifications Dropdown */}
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-700 bg-[#111C2E] shadow-2xl overflow-hidden z-50">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-[#0F172A]">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    High Priority Alerts
                  </span>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold">
                  {unreadAlerts.length} unread
                </span>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/80">
                {alerts.slice(0, 4).map((alert) => (
                  <div
                    key={alert.id}
                    onClick={() => {
                      onSelectAlert(alert);
                      setShowNotifications(false);
                    }}
                    className="p-3 hover:bg-[#172338] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-mono text-sky-400">{alert.id}</span>
                      <span className="text-slate-400 font-mono">{alert.timestamp}</span>
                    </div>
                    <div className="text-xs font-semibold text-slate-100 leading-snug">
                      {alert.title}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 flex items-center justify-between">
                      <span className="font-mono text-amber-400">{alert.sourceIp}</span>
                      <span className="text-emerald-400 hover:underline">Inspect →</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-2.5 border-t border-slate-800 bg-[#0F172A] flex items-center justify-between">
                <button
                  onClick={() => {
                    onNavigate('alerts');
                    setShowNotifications(false);
                  }}
                  className="w-full text-center text-xs font-semibold text-sky-400 hover:text-sky-300 transition-colors"
                >
                  View All Alerts Center →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User Account Menu */}
        <div className="relative">
          <button
            onClick={() => {
              setShowUserMenu(!showUserMenu);
              setShowNotifications(false);
            }}
            className="flex items-center gap-2 pl-2 pr-1 py-1 rounded-lg hover:bg-slate-800/60 transition-colors"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 font-bold text-xs flex items-center justify-center">
              BK
            </div>
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-700 bg-[#111C2E] shadow-2xl overflow-hidden z-50">
              <div className="p-3 border-b border-slate-800 bg-[#0F172A]">
                <div className="text-xs font-bold text-slate-100">Bhavyashree K.</div>
                <div className="text-[11px] text-slate-400 font-mono">BCA Final Year Project Lead</div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span className="text-[10px] text-emerald-400 font-medium">
                    Cybersecurity Major Project
                  </span>
                </div>
              </div>

              <div className="p-1 space-y-0.5">
                <button
                  onClick={() => {
                    onNavigate('settings');
                    setShowUserMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:bg-[#172338] hover:text-white rounded-lg transition-colors text-left"
                >
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  SOC Analyst Profile
                </button>
                <button
                  onClick={() => {
                    onNavigate('settings');
                    setShowUserMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:bg-[#172338] hover:text-white rounded-lg transition-colors text-left"
                >
                  <Sliders className="w-3.5 h-3.5 text-slate-400" />
                  Platform Settings
                </button>
                <button
                  onClick={() => {
                    window.open('https://github.com', '_blank');
                    setShowUserMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:bg-[#172338] hover:text-white rounded-lg transition-colors text-left"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  API Documentation
                </button>
              </div>

              <div className="p-1 border-t border-slate-800">
                <button
                  onClick={() => setShowUserMenu(false)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors text-left font-medium"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Lock Console Session
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default TopNav;
