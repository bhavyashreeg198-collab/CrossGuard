import React, { useState } from 'react';
import {
  ShieldAlert,
  Search,
  Filter,
  Flame,
  Code,
  AlertTriangle,
  CheckCircle2,
  X,
  ExternalLink,
  Sliders,
  ToggleLeft,
  ToggleRight,
  Info,
} from 'lucide-react';
import { DetectionRule } from '../../types/security';
import SeverityBadge from '../common/SeverityBadge';

interface ThreatDetectionViewProps {
  rules: DetectionRule[];
  onToggleRule: (ruleId: string) => void;
}

export const ThreatDetectionView: React.FC<ThreatDetectionViewProps> = ({
  rules,
  onToggleRule,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedSeverity, setSelectedSeverity] = useState('All');
  const [selectedRule, setSelectedRule] = useState<DetectionRule | null>(null);

  const categories = [
    'All',
    'Reconnaissance',
    'Credential Access',
    'Execution',
    'Lateral Movement',
    'Exfiltration',
    'Defense Evasion',
    'Impact',
  ];

  const filteredRules = rules.filter((rule) => {
    const matchesSearch =
      rule.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rule.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rule.mitreId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rule.description.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory =
      selectedCategory === 'All' || rule.category === selectedCategory;

    const matchesSeverity =
      selectedSeverity === 'All' ||
      rule.severity.toLowerCase() === selectedSeverity.toLowerCase();

    return matchesSearch && matchesCategory && matchesSeverity;
  });

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER BAR */}
      <div className="soc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-bold text-slate-100">
              CrossGuard Threat Detection Rules & Signatures
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Heuristic, signature, AI anomaly, and cross-protocol correlation rule engine mapped to MITRE ATT&CK
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-mono font-semibold">
            {rules.filter((r) => r.enabled).length} / {rules.length} Rules Active
          </div>
        </div>
      </div>

      {/* FILTER CONTROLS */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search detection rules by name, ID, or MITRE technique..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
          />
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                selectedCategory === cat
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-bold'
                  : 'bg-[#111C2E] text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* RULES LIST TABLE */}
      <div className="soc-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left soc-table text-xs">
            <thead>
              <tr>
                <th>Rule ID & Name</th>
                <th>Category</th>
                <th>Detection Method</th>
                <th>Severity</th>
                <th>Status</th>
                <th>Triggered Count</th>
                <th>Last Triggered</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRules.map((rule) => (
                <tr
                  key={rule.id}
                  onClick={() => setSelectedRule(rule)}
                  className="cursor-pointer hover:bg-[#172338]"
                >
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-sky-400">
                        {rule.id}
                      </span>
                      <span className="font-semibold text-slate-100">{rule.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                      {rule.description}
                    </div>
                  </td>
                  <td>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {rule.category}
                    </span>
                  </td>
                  <td>
                    <span className="text-slate-300 font-medium">{rule.method}</span>
                  </td>
                  <td>
                    <SeverityBadge severity={rule.severity} size="sm" />
                  </td>
                  <td>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleRule(rule.id);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                        rule.enabled
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          rule.enabled ? 'bg-emerald-400' : 'bg-slate-500'
                        }`}
                      />
                      {rule.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </td>
                  <td>
                    <span className="font-mono text-xs font-bold text-slate-200">
                      {rule.triggerCount} events
                    </span>
                  </td>
                  <td className="font-mono text-slate-400">{rule.lastTriggered}</td>
                  <td className="text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedRule(rule);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold rounded bg-[#172338] text-sky-400 hover:bg-sky-500/20 border border-slate-700 hover:border-sky-500/40 transition-colors"
                    >
                      Inspect Logic →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* DETAILED RULE MODAL */}
      {selectedRule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setSelectedRule(null)}
        >
          <div
            className="w-full max-w-2xl rounded-xl border border-slate-700 bg-[#111C2E] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#0F172A]">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-sky-400">
                      {selectedRule.id}
                    </span>
                    <SeverityBadge severity={selectedRule.severity} size="sm" />
                    <span className="text-xs font-mono px-2 py-0.2 rounded bg-slate-800 text-slate-300">
                      {selectedRule.category}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-100 mt-0.5">
                    {selectedRule.name}
                  </h3>
                </div>
              </div>
              <button
                onClick={() => setSelectedRule(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 overflow-y-auto">
              {/* Description */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Rule Description & Threat Vector
                </h4>
                <p className="text-xs text-slate-200 leading-relaxed bg-[#0B1220] p-3 rounded-lg border border-slate-800">
                  {selectedRule.description}
                </p>
              </div>

              {/* MITRE ATT&CK Mapping */}
              <div className="p-3.5 rounded-lg bg-[#172338] border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold block">
                    MITRE ATT&CK Enterprise Matrix
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="font-mono text-xs font-bold text-rose-400 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30">
                      {selectedRule.mitreId}
                    </span>
                    <span className="text-xs font-semibold text-slate-200">
                      {selectedRule.mitreTechnique}
                    </span>
                  </div>
                </div>
                <a
                  href={`https://attack.mitre.org/techniques/${selectedRule.mitreId.replace('.', '/')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-sky-400 hover:underline flex items-center gap-1 font-medium"
                >
                  View Technique <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {/* Rule Syntax Logic */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    <Code className="w-3.5 h-3.5 text-emerald-400" />
                    Detection Logic Syntax (YARA-L / Snort / CrossGuard Engine)
                  </h4>
                  <span className="text-[11px] font-mono text-slate-400">
                    Engine: {selectedRule.method}
                  </span>
                </div>
                <pre className="p-3 rounded-lg bg-[#0B1220] border border-slate-800 font-mono text-xs text-emerald-400/90 overflow-x-auto leading-relaxed">
                  {selectedRule.logicSyntax}
                </pre>
              </div>

              {/* Limitations & False Positives */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5 mb-1">
                  <Info className="w-3.5 h-3.5 text-amber-400" />
                  Known Limitations & False Positive Guidance
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed bg-[#172338] p-3 rounded-lg border border-slate-800">
                  {selectedRule.falsePositiveNotes}
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 bg-[#0F172A]">
              <button
                onClick={() => {
                  onToggleRule(selectedRule.id);
                  setSelectedRule({ ...selectedRule, enabled: !selectedRule.enabled });
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  selectedRule.enabled
                    ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 border border-rose-500/40'
                    : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 border border-emerald-500/40'
                }`}
              >
                {selectedRule.enabled ? 'Disable This Rule' : 'Enable This Rule'}
              </button>
              <button
                onClick={() => setSelectedRule(null)}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ThreatDetectionView;
