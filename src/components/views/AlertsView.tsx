import React, { useState } from 'react';
import {
  BellRing,
  ShieldAlert,
  Search,
  CheckCircle2,
  AlertTriangle,
  Flame,
  ArrowRight,
  Clock,
  Filter,
  Check,
  ExternalLink,
  ChevronRight,
} from 'lucide-react';
import { AlertNotification, SecurityEvent } from '../../types/security';
import SeverityBadge from '../common/SeverityBadge';

interface AlertsViewProps {
  alerts: AlertNotification[];
  onAcknowledgeAlert: (alertId: string) => void;
  onSelectEvent: (event: SecurityEvent) => void;
  onEscalateAlert: (alertId: string) => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({
  alerts,
  onAcknowledgeAlert,
  onSelectEvent,
  onEscalateAlert,
}) => {
  const [statusTab, setStatusTab] = useState<'all' | 'unresolved' | 'acknowledged'>('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAlert, setSelectedAlert] = useState<AlertNotification | null>(null);

  const filteredAlerts = alerts.filter((alert) => {
    const matchesStatus =
      statusTab === 'all' ? true : alert.status === statusTab;
    const matchesSeverity =
      severityFilter === 'all' || alert.severity === severityFilter;
    const matchesSearch =
      alert.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      alert.sourceIp.toLowerCase().includes(searchQuery.toLowerCase()) ||
      alert.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      alert.ruleTriggered.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesStatus && matchesSeverity && matchesSearch;
  });

  const criticalCount = alerts.filter((a) => a.severity === 'critical').length;
  const highCount = alerts.filter((a) => a.severity === 'high').length;
  const unresolvedCount = alerts.filter((a) => a.status === 'unresolved').length;

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER BAR */}
      <div className="soc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BellRing className="w-5 h-5 text-rose-400" />
            <h2 className="text-base font-bold text-slate-100">
              Security Alerts & Real-Time Incident Notification Center
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Prioritized intrusion detection alerts with analyst acknowledgment and triage workflows
          </p>
        </div>

        {/* Quick summary badges */}
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-mono font-bold">
            {criticalCount} Critical
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold">
            {highCount} High
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-xs font-mono">
            {unresolvedCount} Unresolved
          </span>
        </div>
      </div>

      {/* FILTER CONTROLS & STATUS TABS */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Status Tabs */}
        <div className="flex items-center p-1 rounded-lg bg-[#0F172A] border border-slate-800 text-xs font-medium">
          {(['all', 'unresolved', 'acknowledged'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusTab(tab)}
              className={`px-3 py-1.5 rounded-md capitalize transition-colors ${
                statusTab === tab
                  ? 'bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab === 'all' ? `All Alerts (${alerts.length})` : tab}
            </button>
          ))}
        </div>

        {/* Search & Severity Filter */}
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search alert title, IP, ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />
          </div>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700 text-xs text-slate-200 focus:outline-none"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
          </select>
        </div>
      </div>

      {/* ALERTS CARDS LIST */}
      <div className="space-y-3">
        {filteredAlerts.length === 0 ? (
          <div className="soc-card p-12 text-center text-slate-400 text-xs">
            No security alerts match the selected filter criteria.
          </div>
        ) : (
          filteredAlerts.map((alert) => (
            <div
              key={alert.id}
              onClick={() => setSelectedAlert(alert)}
              className={`soc-card p-5 cursor-pointer transition-all hover:border-slate-500 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                alert.status === 'unresolved'
                  ? 'border-l-4 border-l-rose-500'
                  : 'border-l-4 border-l-slate-600 opacity-80'
              }`}
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-sky-400">
                    {alert.id}
                  </span>
                  <SeverityBadge severity={alert.severity} size="sm" />
                  <span className="text-xs font-mono text-slate-400">
                    {alert.timestamp}
                  </span>
                  <span
                    className={`text-[10px] font-semibold uppercase px-2 py-0.2 rounded border font-mono ${
                      alert.status === 'unresolved'
                        ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                        : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    }`}
                  >
                    {alert.status}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-slate-100">{alert.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{alert.description}</p>

                <div className="flex flex-wrap items-center gap-4 text-xs font-mono pt-1 text-slate-400">
                  <span>
                    Source: <strong className="text-amber-400">{alert.sourceIp}</strong>
                  </span>
                  <span>→</span>
                  <span>
                    Dest: <strong className="text-emerald-400">{alert.destIp}</strong>
                  </span>
                  <span>•</span>
                  <span>Rule: {alert.ruleTriggered}</span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 shrink-0">
                {alert.status === 'unresolved' && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onAcknowledgeAlert(alert.id);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-semibold transition-colors flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Acknowledge
                  </button>
                )}

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onEscalateAlert(alert.id);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 text-xs font-semibold transition-colors"
                >
                  Escalate
                </button>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedAlert(alert);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-semibold transition-colors flex items-center gap-1"
                >
                  Details <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* ALERT DETAILS MODAL */}
      {selectedAlert && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setSelectedAlert(null)}
        >
          <div
            className="w-full max-w-xl rounded-xl border border-slate-700 bg-[#111C2E] shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-sky-400">
                  {selectedAlert.id}
                </span>
                <SeverityBadge severity={selectedAlert.severity} size="sm" />
              </div>
              <button
                onClick={() => setSelectedAlert(null)}
                className="text-xs text-slate-400 hover:text-slate-200"
              >
                Close
              </button>
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-100">{selectedAlert.title}</h3>
              <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                {selectedAlert.description}
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-[#0B1220] border border-slate-800 space-y-2 text-xs font-mono">
              <div className="text-slate-400">
                Rule: <span className="text-slate-200">{selectedAlert.ruleTriggered}</span>
              </div>
              <div className="text-slate-400">
                MITRE Technique: <span className="text-rose-400">{selectedAlert.mitreId}</span>
              </div>
              <div className="text-slate-400">
                Evidence Snippet:{' '}
                <span className="text-emerald-400 block mt-1 bg-slate-900 p-2 rounded">
                  {selectedAlert.evidenceSnippet}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              {selectedAlert.status === 'unresolved' && (
                <button
                  onClick={() => {
                    onAcknowledgeAlert(selectedAlert.id);
                    setSelectedAlert(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-bold transition-colors"
                >
                  Mark as Acknowledged
                </button>
              )}
              <button
                onClick={() => setSelectedAlert(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-semibold transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AlertsView;
