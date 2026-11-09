import React, { useState, useEffect } from 'react';
import {
  Search,
  X,
  ShieldAlert,
  Radio,
  BrainCircuit,
  FileText,
  Settings,
  Flame,
  ArrowRight,
} from 'lucide-react';
import { SecurityEvent, AttackStory, DetectionRule } from '../../types/security';

interface CommandSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (page: string) => void;
  onSelectEvent: (event: SecurityEvent) => void;
  events: SecurityEvent[];
  stories: AttackStory[];
  rules: DetectionRule[];
}

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onSelectEvent,
  events,
  stories,
  rules,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
      } else if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();

  const filteredEvents = q
    ? events.filter(
        (e) =>
          e.eventType.toLowerCase().includes(q) ||
          e.sourceIp.toLowerCase().includes(q) ||
          e.destIp.toLowerCase().includes(q) ||
          e.id.toLowerCase().includes(q) ||
          (e.mitreId && e.mitreId.toLowerCase().includes(q))
      )
    : events.slice(0, 3);

  const filteredStories = q
    ? stories.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q) ||
          s.sourceIp.toLowerCase().includes(q)
      )
    : stories.slice(0, 2);

  const filteredRules = q
    ? rules.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.mitreId.toLowerCase().includes(q)
      )
    : rules.slice(0, 2);

  const pages = [
    { id: 'overview', name: 'Overview SOC Dashboard', icon: <ShieldAlert className="w-4 h-4 text-emerald-400" /> },
    { id: 'live-monitoring', name: 'Live Packet Monitoring Stream', icon: <Radio className="w-4 h-4 text-sky-400" /> },
    { id: 'threat-detection', name: 'Threat Detection Rules & Signatures', icon: <Flame className="w-4 h-4 text-amber-400" /> },
    { id: 'ai-analysis', name: 'AI Anomaly Detection & Model Health', icon: <BrainCircuit className="w-4 h-4 text-purple-400" /> },
    { id: 'event-logs', name: 'SIEM Event Log Explorer', icon: <FileText className="w-4 h-4 text-slate-400" /> },
    { id: 'settings', name: 'Platform Security Settings', icon: <Settings className="w-4 h-4 text-slate-400" /> },
  ].filter((p) => !q || p.name.toLowerCase().includes(q));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-700 bg-[#111C2E] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800 bg-[#0F172A]">
          <Search className="w-5 h-5 text-sky-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search events, IP addresses, MITRE ATT&CK techniques, rules, or views..."
            className="flex-1 bg-transparent border-0 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:ring-0"
            autoFocus
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="text-xs text-slate-400 hover:text-slate-200"
            >
              Clear
            </button>
          )}
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
            ESC
          </span>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Quick Page Jump */}
          {pages.length > 0 && (
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-2 block mb-1.5">
                Dashboard Modules
              </span>
              <div className="space-y-1">
                {pages.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      onNavigate(p.id);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-200 hover:bg-[#172338] hover:text-white transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5">
                      {p.icon}
                      <span className="text-sm font-medium">{p.name}</span>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Security Events Results */}
          {filteredEvents.length > 0 && (
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-2 block mb-1.5">
                Matched Security Events ({filteredEvents.length})
              </span>
              <div className="space-y-1">
                {filteredEvents.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => {
                      onSelectEvent(e);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-200 hover:bg-[#172338] transition-colors text-left group"
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <span className="font-mono text-xs text-sky-400">{e.id}</span>
                      <span className="text-xs font-semibold text-slate-200 truncate">{e.eventType}</span>
                      <span className="text-[11px] font-mono text-amber-400">{e.sourceIp}</span>
                    </div>
                    <span className="text-xs text-slate-500 group-hover:text-emerald-400 transition-colors">
                      Inspect →
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matched Attack Stories */}
          {filteredStories.length > 0 && (
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-2 block mb-1.5">
                Attack Storylines
              </span>
              <div className="space-y-1">
                {filteredStories.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      onNavigate('attack-stories');
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-200 hover:bg-[#172338] transition-colors text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-rose-400 font-bold">{s.id}</span>
                      <span className="text-xs text-slate-200">{s.title}</span>
                    </div>
                    <span className="text-xs text-slate-500">View Story →</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matched Detection Rules */}
          {filteredRules.length > 0 && (
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-2 block mb-1.5">
                Detection Rules
              </span>
              <div className="space-y-1">
                {filteredRules.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => {
                      onNavigate('threat-detection');
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-200 hover:bg-[#172338] transition-colors text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-amber-400 font-bold">{r.mitreId}</span>
                      <span className="text-xs text-slate-200">{r.name}</span>
                    </div>
                    <span className="text-xs text-slate-500 font-mono">{r.category}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-slate-800 bg-[#0F172A] flex items-center justify-between text-[11px] text-slate-500 font-mono">
          <span>Search CrossGuard SOC Intelligence Database</span>
          <span>Tip: Press Ctrl+K anytime</span>
        </div>
      </div>
    </div>
  );
};

export default CommandSearchModal;
