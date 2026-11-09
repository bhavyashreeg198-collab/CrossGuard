import React, { useState } from 'react';
import {
  GitFork,
  ShieldAlert,
  ArrowRight,
  Clock,
  Flame,
  CheckCircle2,
  AlertTriangle,
  Server,
  Layers,
  Search,
  ExternalLink,
  Cpu,
  CornerDownRight,
  ShieldCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { AttackStory, SecurityEvent } from '../../types/security';
import SeverityBadge from '../common/SeverityBadge';
import RiskMeter from '../common/RiskMeter';

interface AttackStoriesViewProps {
  stories: AttackStory[];
  selectedStoryId?: string;
  onSelectEvent: (event: SecurityEvent) => void;
  onNavigateInvestigation: (incidentId: string) => void;
}

export const AttackStoriesView: React.FC<AttackStoriesViewProps> = ({
  stories,
  selectedStoryId,
  onSelectEvent,
  onNavigateInvestigation,
}) => {
  const [activeStoryId, setActiveStoryId] = useState<string>(
    selectedStoryId || stories[0]?.id || 'INC-2026-0841'
  );

  const activeStory =
    stories.find((s) => s.id === activeStoryId) || stories[0];

  // Risk progression mock points based on stages
  const riskProgressionData = activeStory.stages.map((stage, idx) => ({
    stage: `Stage ${idx + 1}`,
    time: stage.timestamp,
    score: idx === 0 ? 35 : idx === 1 ? 65 : idx === 2 ? 82 : 96,
    technique: stage.mitreTechnique.split(':')[0],
  }));

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER BAR */}
      <div className="soc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <GitFork className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-bold text-slate-100">
              Cross-Protocol Attack Storylines & Incident Correlation
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Automated event correlation reconstructing multi-stage kill chains across network, auth, and application layers
          </p>
        </div>

        {/* Story Selector Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {stories.map((story) => (
            <button
              key={story.id}
              onClick={() => setActiveStoryId(story.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 ${
                activeStory.id === story.id
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 shadow-md shadow-emerald-950'
                  : 'bg-[#111C2E] text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              <span>{story.id}</span>
              <span
                className={`w-2 h-2 rounded-full ${
                  story.riskScore >= 90 ? 'bg-rose-500' : 'bg-amber-500'
                }`}
              />
            </button>
          ))}
        </div>
      </div>

      {/* STORY SUMMARY BANNER */}
      <div className="soc-card p-6 bg-gradient-to-r from-[#111C2E] via-[#142238] to-[#111C2E] border-slate-700/80">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-xs font-bold text-sky-400 px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/30">
                {activeStory.id}
              </span>
              <span className="text-xs font-bold uppercase px-2.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                Status: {activeStory.status}
              </span>
              <span className="text-xs text-slate-400 font-mono">
                First Seen: {activeStory.firstSeen}
              </span>
              <span className="text-slate-600">•</span>
              <span className="text-xs text-slate-400 font-mono">
                Last Seen: {activeStory.lastSeen}
              </span>
            </div>

            <h3 className="text-lg font-bold text-slate-100">
              {activeStory.title}
            </h3>

            <p className="text-xs text-slate-300 leading-relaxed max-w-4xl">
              {activeStory.summary}
            </p>

            {/* Target Assets & Protocols Tags */}
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Threat Actor Origin:</span>
                <span className="font-mono text-amber-400 font-semibold">
                  {activeStory.sourceIp} ({activeStory.sourceGeo || 'External'})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Target Assets:</span>
                <span className="font-mono text-emerald-400">
                  {activeStory.targetAssets.join(', ')}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Protocols:</span>
                <div className="flex items-center gap-1">
                  {activeStory.protocols.map((p) => (
                    <span
                      key={p}
                      className="px-1.5 py-0.2 rounded bg-slate-800 text-sky-300 font-mono text-[10px]"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Risk Score & Investigation Jump */}
          <div className="flex flex-col items-start lg:items-end justify-between gap-4 p-4 rounded-xl bg-[#0B1220]/80 border border-slate-800 shrink-0 min-w-[220px]">
            <div className="w-full">
              <span className="text-[11px] text-slate-400 uppercase font-semibold block mb-1">
                Calculated Story Risk
              </span>
              <RiskMeter score={activeStory.riskScore} size="lg" />
            </div>

            <button
              onClick={() => onNavigateInvestigation(activeStory.id)}
              className="w-full py-2 px-3 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-lg shadow-emerald-950/40"
            >
              <span>Investigate Full Case</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* WHY WERE THESE EVENTS CORRELATED? */}
      <div className="soc-card p-5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2 mb-3">
          <Layers className="w-4 h-4 text-sky-400" />
          Correlation Evidence Engine: Why These Events Were Grouped Together
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {activeStory.whyCorrelated.map((reason, index) => (
            <div
              key={index}
              className="flex items-start gap-2.5 p-3 rounded-lg bg-[#0F172A] border border-slate-800/80 text-xs text-slate-300 leading-relaxed"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{reason}</span>
            </div>
          ))}
        </div>
      </div>

      {/* CONNECTED MULTI-STAGE ATTACK TIMELINE GRAPH */}
      <div className="soc-card p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400" />
              Attack Progression Timeline (Connected Kill-Chain Stages)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Chronological sequence of attacker actions and protocol switches
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            {activeStory.stages.length} Correlated Stages
          </span>
        </div>

        {/* Connected Stages Flow */}
        <div className="relative pl-6 border-l-2 border-slate-700/80 space-y-6">
          {activeStory.stages.map((stage, idx) => (
            <div key={stage.id} className="relative group">
              {/* Timeline marker ball */}
              <div
                className={`absolute -left-[31px] top-1.5 w-5 h-5 rounded-full border-2 flex items-center justify-center font-mono text-[10px] font-bold ${
                  stage.severity === 'critical'
                    ? 'bg-rose-600 border-rose-300 text-white'
                    : stage.severity === 'high'
                    ? 'bg-amber-600 border-amber-300 text-white'
                    : 'bg-sky-600 border-sky-300 text-white'
                }`}
              >
                {stage.stageNumber}
              </div>

              {/* Stage Card */}
              <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 group-hover:border-slate-600 transition-all">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-sky-400">
                      Stage {stage.stageNumber}:
                    </span>
                    <span className="text-sm font-bold text-slate-100">
                      {stage.title}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <SeverityBadge severity={stage.severity} size="sm" />
                    <span className="font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      {stage.protocol}
                    </span>
                    <span className="font-mono text-slate-400">{stage.timestamp}</span>
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed mb-3">
                  {stage.description}
                </p>

                {/* MITRE & Evidence Bar */}
                <div className="p-3 rounded-lg bg-[#111C2E] border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase font-bold text-slate-400">
                      Technique:
                    </span>
                    <span className="font-mono font-semibold text-rose-300">
                      {stage.mitreTechnique}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-slate-400 font-mono text-[11px]">
                    <span className="text-slate-500">Evidence:</span>
                    <span className="text-emerald-400">{stage.evidence}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* RISK PROGRESSION CHART & RECOMMENDED ACTIONS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Risk Progression Curve */}
        <div className="soc-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Risk Escalation Progression Curve
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Threat risk trajectory as attacker breached lateral boundaries
              </p>
            </div>
            <span className="text-xs font-mono text-rose-400 font-bold">Peak Risk: 96</span>
          </div>

          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={riskProgressionData}>
                <XAxis dataKey="stage" stroke="#475569" fontSize={11} fontFamily="JetBrains Mono" />
                <YAxis stroke="#475569" fontSize={11} domain={[0, 100]} fontFamily="JetBrains Mono" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="score"
                  name="Risk Score"
                  stroke="#F05252"
                  strokeWidth={3}
                  dot={{ r: 5, fill: '#F05252', stroke: '#fff' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* SOC Recommended Response Action */}
        <div className="soc-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-emerald-400 mb-2">
              <ShieldCheck className="w-5 h-5" />
              <h3 className="text-sm font-bold text-slate-100">
                SOC Recommended Playbook Action
              </h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed bg-[#0B1220] p-4 rounded-xl border border-slate-800 font-medium">
              {activeStory.recommendedAction}
            </p>
          </div>

          <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-400 font-mono">
              Action Tier: Immediate Level 3 Defense
            </span>
            <button
              onClick={() => onNavigateInvestigation(activeStory.id)}
              className="px-4 py-2 rounded-lg bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-bold transition-colors"
            >
              Initiate Containment Workflow →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AttackStoriesView;
