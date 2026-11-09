import React, { useState } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  Mail,
  Bell,
  Ban,
  CheckCircle2,
  Server,
  Terminal,
  Flame,
  ArrowRight,
  ShieldCheck,
  X,
  Volume2,
} from 'lucide-react';
import { SecurityEvent } from '../../types/security';

export interface InterceptedThreat {
  event: SecurityEvent;
  attackCategory: string;
  mitigationAdvice: string;
  emailDispatchedTo: string;
  desktopAlertTriggered: boolean;
}

interface ThreatInterceptorModalProps {
  threat: InterceptedThreat | null;
  onAllow: (event: SecurityEvent) => void;
  onBlock: (event: SecurityEvent) => void;
}

export const ThreatInterceptorModal: React.FC<ThreatInterceptorModalProps> = ({
  threat,
  onAllow,
  onBlock,
}) => {
  const [showEmailPreview, setShowEmailPreview] = useState(false);

  if (!threat) return null;

  const { event, attackCategory, mitigationAdvice, emailDispatchedTo } = threat;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in select-none">
      <div className="w-full max-w-2xl rounded-2xl border-2 border-rose-500 bg-[#111C2E] shadow-2xl shadow-rose-950/60 overflow-hidden flex flex-col">
        {/* Urgent Header */}
        <div className="p-5 border-b border-rose-500/40 bg-gradient-to-r from-rose-950/80 via-[#1A1020] to-[#0F172A] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/50 animate-pulse">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono font-extrabold px-2 py-0.5 rounded bg-rose-600 text-white uppercase tracking-wider">
                  SUSPICIOUS REQUEST INTERCEPTED
                </span>
                <span className="text-xs font-mono font-bold text-rose-400">
                  Risk: {event.riskScore}% (&gt; 25% Threshold)
                </span>
              </div>
              <h3 className="text-base font-bold text-slate-100 mt-1">
                {event.eventType} — Action Required
              </h3>
            </div>
          </div>
          <span className="text-[10px] font-mono text-slate-400 bg-slate-900/80 px-2 py-1 rounded border border-slate-700">
            TRAFFIC HELD IN QUEUE
          </span>
        </div>

        {/* Dual Alert Indicators */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 bg-[#0B1220] border-b border-slate-800 text-xs font-mono">
          <div className="flex items-center justify-between p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-rose-400 animate-bounce" />
              <span>Desktop Notification Triggered</span>
            </div>
            <Volume2 className="w-3.5 h-3.5 text-rose-400" />
          </div>

          <div
            onClick={() => setShowEmailPreview(!showEmailPreview)}
            className="flex items-center justify-between p-2 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 cursor-pointer hover:bg-sky-500/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-sky-400" />
              <span className="truncate">Email Sent to: {emailDispatchedTo}</span>
            </div>
            <span className="text-[10px] underline">View</span>
          </div>
        </div>

        {/* Simulated Email Preview Drawer */}
        {showEmailPreview && (
          <div className="p-4 bg-[#0F172A] border-b border-slate-800 text-xs space-y-1 font-mono animate-slide-in">
            <div className="text-slate-400">
              <strong className="text-slate-200">Subject:</strong> [URGENT] CrossGuard Security Alert: {event.eventType} ({event.riskScore}% Risk)
            </div>
            <div className="text-slate-400">
              <strong className="text-slate-200">To:</strong> {emailDispatchedTo}
            </div>
            <div className="text-slate-300 pt-1.5 bg-[#0B1220] p-2.5 rounded border border-slate-800 text-[11px] leading-relaxed">
              CrossGuard NIDS intercepted an attack packet with calculated risk of {event.riskScore}%.
              Origin IP: {event.sourceIp} targeting destination asset {event.destIp} over protocol {event.protocol}.
              Per policy, this request has been paused pending analyst verification.
            </div>
          </div>
        )}

        {/* Body Details */}
        <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
          {/* 5-Tuple Network Flow */}
          <div className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Attacker / Source:</span>
              <div className="font-mono text-sm font-bold text-amber-400 mt-0.5">
                {event.sourceIp}{event.sourcePort ? `:${event.sourcePort}` : ''}
              </div>
              <span className="text-[11px] text-slate-400">{event.sourceCountry || 'External Threat Actor'}</span>
            </div>

            <div>
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Protected Target:</span>
              <div className="font-mono text-sm font-bold text-emerald-400 mt-0.5">
                {event.destIp}{event.destPort ? `:${event.destPort}` : ''}
              </div>
              <span className="text-[11px] text-slate-400">{event.destHostname || 'Internal Critical Service'}</span>
            </div>
          </div>

          {/* Attack Analysis Description */}
          <div className="space-y-1 text-xs">
            <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
              Behavioral Analysis & Heuristic Finding:
            </span>
            <p className="p-3 rounded-xl bg-[#0B1220] border border-slate-800 text-slate-200 leading-relaxed">
              {event.description}
            </p>
          </div>

          {/* Raw Packet Wire Fragment */}
          {event.rawPayload && (
            <div className="space-y-1 text-xs font-mono">
              <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                Held Packet Payload Sample:
              </span>
              <div className="bg-[#0B1220] p-3 rounded-xl border border-slate-800 text-emerald-400/90 break-all select-all text-xs">
                {event.rawPayload}
              </div>
            </div>
          )}

          {/* Recommended Preventive Measure */}
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-amber-300 font-semibold block">Recommended Preventive Measure:</strong>
              <span>{mitigationAdvice || 'Drop and block request to prevent DDoS saturation or unauthorized code execution.'}</span>
            </div>
          </div>
        </div>

        {/* DECISION ACTIONS FOOTER */}
        <div className="p-5 border-t border-slate-800 bg-[#0F172A] flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-slate-400 font-mono">
            Security Policy: Only allow if verified safe.
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            {/* Action 1: Block */}
            <button
              onClick={() => onBlock(event)}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-rose-950/50"
            >
              <Ban className="w-4 h-4" />
              <span>BLOCK & DROP REQUEST</span>
            </button>

            {/* Action 2: Allow */}
            <button
              onClick={() => onAllow(event)}
              className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-950/50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>ALLOW & CONTINUE</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ThreatInterceptorModal;
