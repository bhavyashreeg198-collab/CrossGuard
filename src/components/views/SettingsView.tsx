import React, { useState } from 'react';
import {
  Settings,
  User,
  Shield,
  Key,
  Bell,
  Sliders,
  Database,
  Info,
  Save,
  CheckCircle2,
  Trash2,
  Lock,
  Radio,
  Server,
} from 'lucide-react';
import { deleteEvents } from '../../services/api';

interface SettingsViewProps {
  onShowToast: (title: string, message?: string, type?: 'success' | 'warning' | 'info') => void;
  onClearEvents: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  onShowToast,
  onClearEvents,
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'auth' | 'notifications' | 'monitoring' | 'risk' | 'database' | 'about'>('profile');

  // Form states
  const [userName, setUserName] = useState('Bhavyashree K.');
  const [userRole, setUserRole] = useState('BCA Final Year Student / Cybersecurity Project Lead');
  const [userEmail, setUserEmail] = useState('bhavyashree.soc@crossguard.corp');
  const [mfaEnabled, setMfaEnabled] = useState(true);
  const [hardwareKeyEnabled, setHardwareKeyEnabled] = useState(true);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [webhookUrl, setWebhookUrl] = useState('https://hooks.slack.com/services/T000/B000/XXXXX');
  const [defaultInterface, setDefaultInterface] = useState('eth0 (Primary WAN 10GbE)');
  const [promiscuousMode, setPromiscuousMode] = useState(true);
  const [bufferSizeMb, setBufferSizeMb] = useState(2048);
  const [criticalThreshold, setCriticalThreshold] = useState(85);
  const [anomalySensitivity, setAnomalySensitivity] = useState(72);
  const [retentionDays, setRetentionDays] = useState(90);

  const handleSave = () => {
    onShowToast('Settings Saved', 'Platform configuration updated successfully.', 'success');
  };

  const handlePurgeLogs = async () => {
    if (window.confirm('Are you sure you want to clear the telemetry buffer? This will purge local cached events.')) {
      await deleteEvents();
      onClearEvents();
      onShowToast('Buffer Purged', 'Local security telemetry cache cleared successfully.', 'info');
    }
  };

  const tabs = [
    { id: 'profile', label: 'Analyst Profile', icon: User },
    { id: 'auth', label: 'Authentication & MFA', icon: Key },
    { id: 'notifications', label: 'Alerts & Webhooks', icon: Bell },
    { id: 'monitoring', label: 'Monitoring Engine', icon: Radio },
    { id: 'risk', label: 'Risk Thresholds', icon: Sliders },
    { id: 'database', label: 'Database & Storage', icon: Database },
    { id: 'about', label: 'Platform Info', icon: Info },
  ];

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER BAR */}
      <div className="soc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-bold text-slate-100">
              CrossGuard Platform Settings & Engine Preferences
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure telemetry ingestion, detection sensitivities, access control, and notification targets
          </p>
        </div>

        <button
          onClick={handleSave}
          className="px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-lg shadow-emerald-950"
        >
          <Save className="w-3.5 h-3.5" />
          Save Changes
        </button>
      </div>

      {/* SETTINGS TABS STRIP */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#172338] text-emerald-400 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-[#111C2E]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB CONTENT: PROFILE */}
      {activeTab === 'profile' && (
        <div className="soc-card p-6 space-y-4 max-w-2xl">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <User className="w-4 h-4 text-emerald-400" />
            SOC Analyst Profile & Credentials
          </h3>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Analyst Full Name</label>
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-700 text-slate-200 focus:outline-none focus:border-emerald-400 font-medium"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Duty Role & Title</label>
              <input
                type="text"
                value={userRole}
                onChange={(e) => setUserRole(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-700 text-slate-200 focus:outline-none focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Contact Email</label>
              <input
                type="email"
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-700 text-slate-200 focus:outline-none focus:border-emerald-400 font-mono"
              />
            </div>

            <div className="pt-2">
              <span className="block text-slate-400 mb-1 font-medium">Security Clearance Level</span>
              <div className="p-3 rounded-lg bg-[#0F172A] border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="font-bold text-emerald-400 text-xs">Clearance: Level 4 (Full SOC Lead)</span>
                  <p className="text-[11px] text-slate-400 mt-0.5">Authorised to execute active firewall blocks, VLAN isolation, and ticket revocations.</p>
                </div>
                <span className="px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-xs font-mono font-bold">
                  VERIFIED
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT: AUTH & MFA */}
      {activeTab === 'auth' && (
        <div className="soc-card p-6 space-y-4 max-w-2xl">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Key className="w-4 h-4 text-sky-400" />
            Authentication & Multi-Factor Security (MFA)
          </h3>

          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between p-3.5 rounded-lg bg-[#0B1220] border border-slate-800">
              <div>
                <span className="font-bold text-slate-200 block">Time-based One-Time Password (TOTP)</span>
                <span className="text-[11px] text-slate-400">Google Authenticator / YubiKey Authenticator</span>
              </div>
              <input
                type="checkbox"
                checked={mfaEnabled}
                onChange={(e) => setMfaEnabled(e.target.checked)}
                className="w-4 h-4 accent-emerald-400 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-lg bg-[#0B1220] border border-slate-800">
              <div>
                <span className="font-bold text-slate-200 block">FIDO2 / WebAuthn Hardware Security Key</span>
                <span className="text-[11px] text-slate-400">Physical USB/NFC cryptographic token authentication</span>
              </div>
              <input
                type="checkbox"
                checked={hardwareKeyEnabled}
                onChange={(e) => setHardwareKeyEnabled(e.target.checked)}
                className="w-4 h-4 accent-emerald-400 cursor-pointer"
              />
            </div>

            <div className="p-3 rounded-lg bg-[#0F172A] border border-slate-800 text-[11px] text-slate-400 leading-relaxed font-mono">
              Session Inactivity Timeout: 30 minutes (SOC Policy 800-53)
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT: NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <div className="soc-card p-6 space-y-4 max-w-2xl">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-400" />
            Alert Notification Targets & Webhooks
          </h3>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3.5 rounded-lg bg-[#0B1220] border border-slate-800">
              <div>
                <span className="font-bold text-slate-200 block">Instant Email Alerts on Critical Severity</span>
                <span className="text-[11px] text-slate-400">Dispatches automated email when risk score &gt;= 85</span>
              </div>
              <input
                type="checkbox"
                checked={emailAlerts}
                onChange={(e) => setEmailAlerts(e.target.checked)}
                className="w-4 h-4 accent-emerald-400 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">SIEM / ChatOps Webhook URL</label>
              <input
                type="text"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/..."
                className="w-full px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-700 text-slate-200 focus:outline-none focus:border-emerald-400 font-mono text-xs"
              />
            </div>

            <button
              onClick={() => onShowToast('Webhook Test Dispatched', 'Test alert packet sent to webhook URL.', 'success')}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors"
            >
              Test Webhook Connection
            </button>
          </div>
        </div>
      )}

      {/* TAB CONTENT: MONITORING PREFERENCES */}
      {activeTab === 'monitoring' && (
        <div className="soc-card p-6 space-y-4 max-w-2xl">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-400" />
            Packet Capture & eBPF Engine Preferences
          </h3>

          <div className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Default Listening Interface</label>
              <select
                value={defaultInterface}
                onChange={(e) => setDefaultInterface(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-700 text-slate-200 focus:outline-none font-mono"
              >
                <option value="eth0 (Primary WAN 10GbE)">eth0 (Primary WAN 10GbE)</option>
                <option value="eth1 (DMZ VLAN 10)">eth1 (DMZ VLAN 10)</option>
                <option value="br0 (Internal Core Bridge)">br0 (Internal Core Bridge)</option>
              </select>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-lg bg-[#0B1220] border border-slate-800">
              <div>
                <span className="font-bold text-slate-200 block">Promiscuous Mode</span>
                <span className="text-[11px] text-slate-400">Capture all packet frames on network segment regardless of destination MAC</span>
              </div>
              <input
                type="checkbox"
                checked={promiscuousMode}
                onChange={(e) => setPromiscuousMode(e.target.checked)}
                className="w-4 h-4 accent-emerald-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-slate-400 font-medium">Ring Buffer Allocation Size</span>
                <span className="font-mono text-emerald-400 font-bold">{bufferSizeMb} MB</span>
              </div>
              <input
                type="range"
                min="512"
                max="8192"
                step="512"
                value={bufferSizeMb}
                onChange={(e) => setBufferSizeMb(parseInt(e.target.value))}
                className="w-full accent-emerald-400 cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT: RISK THRESHOLDS */}
      {activeTab === 'risk' && (
        <div className="soc-card p-6 space-y-4 max-w-2xl">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-purple-400" />
            Risk Scoring & Detection Sensitivity
          </h3>

          <div className="space-y-5 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-slate-300 font-medium">Critical Threat Escalate Threshold</span>
                <span className="font-mono text-rose-400 font-bold">{criticalThreshold} / 100</span>
              </div>
              <input
                type="range"
                min="50"
                max="95"
                value={criticalThreshold}
                onChange={(e) => setCriticalThreshold(parseInt(e.target.value))}
                className="w-full accent-rose-500 cursor-pointer"
              />
              <span className="text-[11px] text-slate-500 block mt-1">Events with risk score &gt;= {criticalThreshold} immediately page on-call SOC personnel.</span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-slate-300 font-medium">AI AutoEncoder Anomaly Sensitivity</span>
                <span className="font-mono text-purple-400 font-bold">0.{anomalySensitivity}</span>
              </div>
              <input
                type="range"
                min="50"
                max="95"
                value={anomalySensitivity}
                onChange={(e) => setAnomalySensitivity(parseInt(e.target.value))}
                className="w-full accent-purple-500 cursor-pointer"
              />
              <span className="text-[11px] text-slate-500 block mt-1">Higher values reduce false alarms; lower values detect subtle stealth anomalies.</span>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT: DATABASE */}
      {activeTab === 'database' && (
        <div className="soc-card p-6 space-y-4 max-w-2xl">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Database className="w-4 h-4 text-sky-400" />
            Database & Telemetry Storage Policies
          </h3>

          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-lg bg-[#0B1220] border border-slate-800 space-y-2">
              <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block">Local Storage Path</span>
              <div className="font-mono text-xs text-emerald-400 bg-slate-900 p-2 rounded select-all">
                /var/log/crossguard/sqlite_telemetry.db (WAL Mode)
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                <span>Database File Size: 1.42 GB</span>
                <span>Write Throughput: 48.2K ops/sec</span>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Log Retention Policy</label>
              <select
                value={retentionDays}
                onChange={(e) => setRetentionDays(parseInt(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#0B1220] border border-slate-700 text-slate-200 focus:outline-none font-mono"
              >
                <option value={30}>30 Days (Standard Lab Retention)</option>
                <option value={90}>90 Days (Enterprise SOC Recommended)</option>
                <option value={180}>180 Days (PCI-DSS & ISO 27001 Compliance)</option>
              </select>
            </div>

            <div className="pt-2 flex items-center justify-between">
              <div>
                <span className="text-rose-400 font-bold block">Purge Demonstration Cache</span>
                <span className="text-[11px] text-slate-400">Clears current buffer events and triggers reload</span>
              </div>
              <button
                onClick={handlePurgeLogs}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-bold transition-colors flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Purge Events
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT: ABOUT */}
      {activeTab === 'about' && (
        <div className="soc-card p-6 space-y-4 max-w-2xl">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Info className="w-4 h-4 text-emerald-400" />
            CrossGuard Application & System Diagnostics
          </h3>

          <div className="space-y-3 text-xs font-mono">
            <div className="p-3.5 rounded-lg bg-[#0B1220] border border-slate-800 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Platform Build:</span>
                <span className="text-emerald-400 font-bold">CrossGuard SOC v2.4.1 (Enterprise Production)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Capture Engine:</span>
                <span className="text-slate-200">Linux eBPF AF_PACKET Zero-Copy Driver</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">AI Anomaly Core:</span>
                <span className="text-purple-400">Deep AutoEncoder + Isolation Forest v2.4</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Threat Framework:</span>
                <span className="text-slate-200">MITRE ATT&CK Matrix v14.1 (Enterprise)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Database Engine:</span>
                <span className="text-slate-200">FastAPI + SQLite 3.42 (WAL Mode)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Designed For:</span>
                <span className="text-amber-400">Final Year BCA Cybersecurity Project Presentation</span>
              </div>
            </div>

            <div className="text-slate-400 text-[11px] leading-relaxed">
              Developed by Bhavyashree K. CrossGuard provides end-to-end network intrusion detection, SIEM correlation, and automated attack storyline reconstruction.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SettingsView;
