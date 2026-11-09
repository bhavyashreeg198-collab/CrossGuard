import React, { useState } from 'react';
import {
  X,
  ShieldAlert,
  Server,
  Terminal,
  Copy,
  Check,
  Cpu,
  Lock,
  ExternalLink,
  Flame,
} from 'lucide-react';
import { SecurityEvent } from '../../types/security';
import SeverityBadge from './SeverityBadge';
import RiskMeter from './RiskMeter';

interface EventDetailModalProps {
  event: SecurityEvent | null;
  onClose: () => void;
  onTakeAction?: (action: string, target: string) => void;
}

export const EventDetailModal: React.FC<EventDetailModalProps> = ({
  event,
  onClose,
  onTakeAction,
}) => {
  const [copied, setCopied] = useState(false);

  if (!event) return null;

  const handleCopy = () => {
    if (event.rawPayload) {
      navigator.clipboard.writeText(event.rawPayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
      <div
        className="w-full max-w-3xl rounded-xl border border-slate-700/80 bg-[#111C2E] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#0F172A]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-sky-400 font-semibold">{event.id}</span>
                <SeverityBadge severity={event.severity} size="sm" />
                <span className="text-xs text-slate-400 font-mono">{event.timestamp}</span>
              </div>
              <h3 className="text-base font-bold text-slate-100 mt-0.5">{event.eventType}</h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Key Metrics Row */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-[#172338] border border-slate-800">
              <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                Risk Score
              </span>
              <div className="mt-1">
                <RiskMeter score={event.riskScore} size="lg" />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#172338] border border-slate-800">
              <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                Protocol / Interface
              </span>
              <div className="mt-1 flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-sky-400">{event.protocol}</span>
                <span className="text-xs text-slate-400 bg-slate-800/80 px-2 py-0.5 rounded font-mono">
                  {event.interface || 'eth0'}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#172338] border border-slate-800">
              <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                AI Anomaly Assessment
              </span>
              <div className="mt-1 flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-emerald-400" />
                <span className="font-mono text-sm font-semibold text-emerald-400">
                  {event.flaggedByAi ? `${((event.anomalyScore || 0.85) * 100).toFixed(1)}% Score` : 'Rule Heuristic'}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#172338] border border-slate-800">
              <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                Traffic Volume
              </span>
              <div className="mt-1 text-xs font-mono text-slate-200">
                {event.packetCount ? `${event.packetCount.toLocaleString()} packets` : 'Single probe'}
                <div className="text-[11px] text-slate-400">{event.bytesTransferred || '4.2 KB'}</div>
              </div>
            </div>
          </div>

          {/* Network 5-Tuple Box */}
          <div className="p-4 rounded-lg bg-[#172338]/80 border border-slate-800 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Server className="w-3.5 h-3.5 text-sky-400" />
              Network Flow 5-Tuple
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <span className="text-xs text-slate-400">Source Host / Endpoint:</span>
                <div className="font-mono text-sm text-slate-100 flex items-center gap-2">
                  <span className="font-bold text-amber-400">{event.sourceIp}</span>
                  {event.sourcePort && (
                    <span className="text-slate-400">:{event.sourcePort}</span>
                  )}
                </div>
                {event.sourceCountry && (
                  <span className="text-xs text-slate-400 italic">Origin: {event.sourceCountry}</span>
                )}
              </div>

              <div className="space-y-1">
                <span className="text-xs text-slate-400">Destination Target:</span>
                <div className="font-mono text-sm text-slate-100 flex items-center gap-2">
                  <span className="font-bold text-emerald-400">{event.destIp}</span>
                  {event.destPort && (
                    <span className="text-slate-400">:{event.destPort}</span>
                  )}
                </div>
                {event.destHostname && (
                  <span className="text-xs text-slate-400 font-mono">Host: {event.destHostname}</span>
                )}
              </div>
            </div>
          </div>

          {/* Description & MITRE ATT&CK */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Analyst Findings & Heuristic Signature
            </h4>
            <p className="text-sm text-slate-200 leading-relaxed bg-[#0B1220]/60 p-3.5 rounded-lg border border-slate-800">
              {event.description}
            </p>

            {event.mitreId && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-slate-400">MITRE ATT&CK Matrix:</span>
                <span className="px-2.5 py-1 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 font-mono text-xs font-semibold flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-rose-400" />
                  {event.mitreId} ({event.mitreTactic || 'Technique'})
                </span>
                <a
                  href={`https://attack.mitre.org/techniques/${event.mitreId.replace('.', '/')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 ml-2 underline"
                >
                  View Technique Reference <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          {/* Raw Payload Inspector */}
          {event.rawPayload && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                  Raw Packet Payload / Wire Capture
                </h4>
                <button
                  onClick={handleCopy}
                  className="text-xs flex items-center gap-1 text-slate-400 hover:text-slate-200 transition-colors px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Payload</span>
                    </>
                  )}
                </button>
              </div>
              <div className="bg-[#0B1220] p-3 rounded-lg border border-slate-800 font-mono text-xs text-emerald-400/90 overflow-x-auto whitespace-pre-wrap max-h-36 select-all">
                {event.rawPayload}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-800 bg-[#0F172A]">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Lock className="w-3.5 h-3.5 text-slate-500" />
            Clearance Level 3 Required for Active Remediation
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                onTakeAction?.('Block IP on Firewall', event.sourceIp);
                onClose();
              }}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-rose-600/20 text-rose-300 border border-rose-500/40 hover:bg-rose-600/30 transition-colors"
            >
              Block IP ({event.sourceIp})
            </button>
            <button
              onClick={() => {
                onTakeAction?.('Isolate Host VLAN', event.destIp);
                onClose();
              }}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-600/20 text-amber-300 border border-amber-500/40 hover:bg-amber-600/30 transition-colors"
            >
              Isolate Destination Host
            </button>
            <button
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EventDetailModal;
