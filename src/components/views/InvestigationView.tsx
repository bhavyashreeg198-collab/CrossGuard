import React, { useState, useEffect } from 'react';
import {
  SearchCheck,
  ShieldAlert,
  Clock,
  User,
  Shield,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Flame,
  Plus,
  Send,
  Download,
  Terminal,
  ExternalLink,
  Ban,
  Radio,
} from 'lucide-react';
import {
  InvestigationCase,
  IncidentStatus,
  SecurityEvent,
} from '../../types/security';
import { MOCK_INVESTIGATION_CASE } from '../../data/mockSecurityData';
import { fetchStories, updateStoryStatus } from '../../services/api';
import SeverityBadge from '../common/SeverityBadge';
import RiskMeter from '../common/RiskMeter';

interface InvestigationViewProps {
  onSelectEvent: (event: SecurityEvent) => void;
  onExecuteAction: (action: string, target: string) => void;
}

export const InvestigationView: React.FC<InvestigationViewProps> = ({
  onSelectEvent,
  onExecuteAction,
}) => {
  const [currentCase, setCurrentCase] = useState<InvestigationCase>(MOCK_INVESTIGATION_CASE);
  const [newNoteText, setNewNoteText] = useState('');
  const [activeTab, setActiveTab] = useState<'timeline' | 'evidence' | 'notes' | 'actions'>('timeline');

  // Load genuine incident storyline from database
  useEffect(() => {
    async function loadIncident() {
      try {
        const res = await fetchStories();
        if (res.stories && res.stories.length > 0) {
          const topStory = res.stories[0];
          setCurrentCase((prev) => ({
            ...prev,
            id: `CASE-${topStory.id}`,
            incidentId: topStory.id,
            title: topStory.title,
            summary: topStory.summary,
            adversaryIp: topStory.sourceIp,
            targetAsset: topStory.targetAssets[0] || '10.0.4.12',
            riskScore: topStory.riskScore,
            status: ((topStory.status as string) === 'Investigating' || (topStory.status as string) === 'Mitigated' || topStory.status === 'Resolved' || topStory.status === 'False Positive')
              ? topStory.status
              : 'Investigating',
            timeline: topStory.stages && topStory.stages.length > 0
              ? topStory.stages.map((st, idx) => ({
                  id: `TL-00${idx + 1}`,
                  timestamp: st.timestamp || new Date().toLocaleTimeString(),
                  stage: st.stage,
                  description: st.evidence || st.tactic,
                  status: 'confirmed',
                }))
              : prev.timeline,
          }));
        }
      } catch (_e) {}
    }
    loadIncident();
  }, []);

  // Add analyst note
  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;

    const newNote = {
      id: `N-${Date.now()}`,
      author: 'Bhavyashree K.',
      role: 'Lead SOC Analyst',
      timestamp: new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' }),
      text: newNoteText.trim(),
    };

    setCurrentCase((prev) => ({
      ...prev,
      analystNotes: [...prev.analystNotes, newNote],
    }));
    setNewNoteText('');
  };

  // Status changer
  const handleStatusChange = async (status: IncidentStatus) => {
    setCurrentCase((prev) => ({
      ...prev,
      status,
    }));
    if (currentCase.incidentId) {
      await updateStoryStatus(currentCase.incidentId, status);
    }
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* CASE HEADER & METADATA */}
      <div className="soc-card p-6 border-slate-700/80">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-bold text-sky-400 px-2.5 py-1 rounded bg-sky-500/10 border border-sky-500/30">
                {currentCase.id}
              </span>
              <span className="font-mono text-xs font-bold text-amber-400 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30">
                Ref: {currentCase.incidentId}
              </span>
              <span className="text-xs text-slate-400 font-mono flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                Created: {currentCase.createdAt}
              </span>
              <span className="text-xs text-emerald-400 font-mono font-semibold">
                SLA: {currentCase.slaRemainingMinutes}m Remaining
              </span>
            </div>

            <h2 className="text-lg font-bold text-slate-100">{currentCase.title}</h2>
            <p className="text-xs text-slate-300 leading-relaxed max-w-4xl">
              {currentCase.summary}
            </p>

            {/* Case Details Pill Strip */}
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Case Assignee:</span>
                <span className="text-slate-200 font-semibold flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-sky-400" />
                  {currentCase.owner}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Target Asset:</span>
                <span className="font-mono text-emerald-400 font-bold">
                  {currentCase.targetAsset}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Threat Actor:</span>
                <span className="font-mono text-amber-400 font-bold">
                  {currentCase.sourceActor}
                </span>
              </div>
            </div>
          </div>

          {/* Right Status & Risk Controls */}
          <div className="flex flex-col items-start lg:items-end justify-between gap-4 p-4 rounded-xl bg-[#0B1220] border border-slate-800 shrink-0 min-w-[240px]">
            <div className="w-full">
              <span className="text-[11px] text-slate-400 uppercase font-semibold block mb-1">
                Incident Risk Score
              </span>
              <RiskMeter score={currentCase.riskScore} size="lg" />
            </div>

            <div className="w-full space-y-1">
              <span className="text-[11px] text-slate-400 uppercase font-semibold block">
                Manage Incident Status:
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['New', 'Investigating', 'Resolved', 'False Positive'] as IncidentStatus[]).map(
                  (st) => (
                    <button
                      key={st}
                      onClick={() => handleStatusChange(st)}
                      className={`px-2 py-1 text-[11px] rounded font-semibold transition-colors ${
                        currentCase.status === st
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                          : 'bg-[#111C2E] text-slate-400 hover:text-slate-200 border border-slate-800'
                      }`}
                    >
                      {st}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* QUICK ACTIVE RESPONSE ACTION BAR */}
      <div className="soc-card p-4 bg-[#142338]/60 border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
            Active Containment & Mitigation Triggers:
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onExecuteAction('Firewall Perimeter Block', currentCase.adversaryIp || '185.220.101.44')}
            className="px-3 py-1.5 rounded-lg bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <Ban className="w-3.5 h-3.5" />
            Block Attacker IP ({currentCase.adversaryIp || '185.220.101.44'})
          </button>
          <button
            onClick={() => onExecuteAction('VLAN Isolation Quarantine', '10.0.4.12')}
            className="px-3 py-1.5 rounded-lg bg-amber-600/20 text-amber-300 hover:bg-amber-600/30 border border-amber-500/40 text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <Shield className="w-3.5 h-3.5" />
            Isolate Host (10.0.4.12)
          </button>
          <button
            onClick={() => onExecuteAction('Kerberos Ticket Invalidation', 'SVC_BACKUP')}
            className="px-3 py-1.5 rounded-lg bg-sky-600/20 text-sky-300 hover:bg-sky-600/30 border border-sky-500/40 text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5" />
            Revoke Principal SVC_BACKUP
          </button>
        </div>
      </div>

      {/* WORKSPACE NAVIGATION TABS */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
        {[
          { id: 'timeline', label: 'Investigation Timeline', count: currentCase.relatedEvents.length },
          { id: 'evidence', label: 'Evidence Locker & Artifacts', count: currentCase.evidenceItems.length },
          { id: 'notes', label: 'Analyst Notes & Findings', count: currentCase.analystNotes.length },
          { id: 'actions', label: 'Response Action Audit History', count: currentCase.responseActionsHistory.length },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 ${
              activeTab === tab.id
                ? 'bg-[#172338] text-emerald-400 border border-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#111C2E]'
            }`}
          >
            <span>{tab.label}</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300">
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* TAB 1: TIMELINE */}
      {activeTab === 'timeline' && (
        <div className="soc-card p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-400" />
            Correlated Forensic Events Timeline
          </h3>
          <div className="space-y-3">
            {currentCase.relatedEvents.map((evt) => (
              <div
                key={evt.id}
                onClick={() => onSelectEvent(evt)}
                className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800 hover:border-slate-600 transition-all cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-sky-400">{evt.id}</span>
                    <SeverityBadge severity={evt.severity} size="sm" />
                    <span className="text-xs font-mono text-slate-400">{evt.timestamp}</span>
                    <span className="text-xs font-bold text-slate-200">{evt.eventType}</span>
                  </div>
                  <p className="text-xs text-slate-300">{evt.description}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0 text-xs font-mono">
                  <span className="text-amber-400">{evt.sourceIp}</span>
                  <span className="text-slate-500">→</span>
                  <span className="text-emerald-400">{evt.destIp}</span>
                  <button className="px-2.5 py-1 rounded bg-[#172338] text-sky-400 hover:bg-sky-500/20 text-xs font-semibold">
                    Inspect
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: EVIDENCE LOCKER */}
      {activeTab === 'evidence' && (
        <div className="soc-card p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-sky-400" />
            Forensic Evidence Locker & Hashes
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {currentCase.evidenceItems.map((item, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800 space-y-1"
              >
                <span className="text-[10px] font-mono uppercase font-bold text-sky-400 tracking-wider">
                  {item.type}
                </span>
                <div className="text-xs font-semibold text-slate-200">{item.label}</div>
                <div className="font-mono text-xs text-emerald-400/90 break-all bg-[#0B1220] p-2 rounded border border-slate-800/80 mt-1 select-all">
                  {item.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ANALYST NOTES */}
      {activeTab === 'notes' && (
        <div className="soc-card p-5 space-y-5">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-400" />
            Analyst Case Notes & Triage Findings
          </h3>

          {/* Existing notes */}
          <div className="space-y-3">
            {currentCase.analystNotes.map((note) => (
              <div
                key={note.id}
                className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-100">{note.author}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-sky-300">
                      {note.role}
                    </span>
                  </div>
                  <span className="font-mono text-slate-400 text-[11px]">
                    {note.timestamp}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{note.text}</p>
              </div>
            ))}
          </div>

          {/* Add note input form */}
          <form onSubmit={handleAddNote} className="space-y-2 pt-2">
            <textarea
              rows={3}
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              placeholder="Record your investigation observation, hypothesis, or remediation step..."
              className="w-full p-3 rounded-xl bg-[#0B1220] border border-slate-700 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-bold transition-colors flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                Add Case Note
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: RESPONSE ACTIONS AUDIT */}
      {activeTab === 'actions' && (
        <div className="soc-card p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-400" />
            Response Action Audit Trail
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left soc-table text-xs font-mono">
              <thead>
                <tr>
                  <th>Action ID</th>
                  <th>Action Name</th>
                  <th>Remediation Target</th>
                  <th>Timestamp</th>
                  <th>Status</th>
                  <th>Executed By</th>
                </tr>
              </thead>
              <tbody>
                {currentCase.responseActionsHistory.map((act) => (
                  <tr key={act.id}>
                    <td className="text-sky-400 font-bold">{act.id}</td>
                    <td className="text-slate-200 font-sans font-medium">{act.action}</td>
                    <td className="text-amber-400">{act.target}</td>
                    <td className="text-slate-400">{act.executedAt}</td>
                    <td>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                        {act.status}
                      </span>
                    </td>
                    <td className="text-slate-300 font-sans">{act.executedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default InvestigationView;
