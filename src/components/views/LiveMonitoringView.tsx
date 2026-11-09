import React, { useState, useEffect } from 'react';
import {
  Radio,
  Play,
  Square,
  AlertTriangle,
  Server,
  Activity,
  Layers,
  Pause,
  Filter,
  RefreshCw,
  Sliders,
  CheckCircle2,
  X,
  Shield,
  Zap,
  Ban,
  Check,
  Flame,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { SecurityEvent } from '../../types/security';
import SeverityBadge from '../common/SeverityBadge';

interface LiveMonitoringViewProps {
  isMonitoring: boolean;
  onStartMonitoring: () => void;
  onStopMonitoring: () => void;
  onSelectEvent: (event: SecurityEvent) => void;
  onTriggerAttackSimulation: (attackType: string) => void;
}

export interface MonitoredTrafficPacket {
  id: string;
  time: string;
  direction: 'REQUEST (Ingress)' | 'RESPONSE (Egress)';
  source: string;
  dest: string;
  proto: string;
  length: number;
  flags: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  riskScore: number;
  details: string;
  status: 'allowed' | 'blocked' | 'intercepted';
}

export const LiveMonitoringView: React.FC<LiveMonitoringViewProps> = ({
  isMonitoring,
  onStartMonitoring,
  onStopMonitoring,
  onSelectEvent,
  onTriggerAttackSimulation,
}) => {
  const [selectedInterface, setSelectedInterface] = useState('eth0 (Primary WAN 10GbE)');
  const [showStopConfirm, setShowStopConfirm] = useState(false);
  const [isAutoScroll, setIsAutoScroll] = useState(true);
  const [packetCount, setPacketCount] = useState(2481900);
  const [allowedCount, setAllowedCount] = useState(2481750);
  const [blockedCount, setBlockedCount] = useState(150);
  const [streamFilter, setStreamFilter] = useState<'all' | 'suspicious' | 'allowed' | 'blocked'>('all');

  // Live streaming chart buffer
  const [liveTrafficSeries, setLiveTrafficSeries] = useState([
    { time: '15:00:00', in: 480, out: 320 },
    { time: '15:00:02', in: 510, out: 340 },
    { time: '15:00:04', in: 530, out: 360 },
    { time: '15:00:06', in: 610, out: 420 },
    { time: '15:00:08', in: 580, out: 390 },
    { time: '15:00:10', in: 540, out: 370 },
  ]);

  // Live packet stream with request/response & harmful highlighting
  const [trafficStream, setTrafficStream] = useState<MonitoredTrafficPacket[]>([
    {
      id: 'PKT-901',
      time: '19:12:12.441',
      direction: 'REQUEST (Ingress)',
      source: '185.220.101.44:54120',
      dest: '10.0.4.12:22',
      proto: 'SSH',
      length: 128,
      flags: '[P.] ACK PSH',
      severity: 'high',
      riskScore: 86,
      details: 'SSH Credential Brute-Force Password Spray (Tor Node)',
      status: 'intercepted',
    },
    {
      id: 'PKT-900',
      time: '19:12:11.890',
      direction: 'RESPONSE (Egress)',
      source: '10.0.4.12:59182',
      dest: '8.8.8.8:53',
      proto: 'DNS',
      length: 84,
      flags: 'UDP',
      severity: 'critical',
      riskScore: 92,
      details: 'High-Entropy DNS Tunneling C2 Exfiltration (ns1.dark-c2.cc)',
      status: 'blocked',
    },
    {
      id: 'PKT-899',
      time: '19:12:10.120',
      direction: 'REQUEST (Ingress)',
      source: '194.26.29.112:49811',
      dest: '10.0.2.80:443',
      proto: 'HTTP',
      length: 1420,
      flags: '[.] ACK',
      severity: 'critical',
      riskScore: 94,
      details: "SQL Injection Payload in URI: ' OR 1=1--",
      status: 'blocked',
    },
    {
      id: 'PKT-898',
      time: '19:12:09.602',
      direction: 'REQUEST (Ingress)',
      source: '10.0.4.12:49182',
      dest: '10.0.2.5:445',
      proto: 'TCP',
      length: 256,
      flags: '[P.] ACK PSH',
      severity: 'high',
      riskScore: 82,
      details: 'Lateral Movement SMB2 Tree Connect to ADMIN$ Share',
      status: 'blocked',
    },
    {
      id: 'PKT-897',
      time: '19:12:08.315',
      direction: 'REQUEST (Ingress)',
      source: '172.16.0.45:44300',
      dest: '10.0.1.1:80',
      proto: 'TCP',
      length: 64,
      flags: '[S] SYN',
      severity: 'low',
      riskScore: 12,
      details: 'Standard TLS health check probe',
      status: 'allowed',
    },
    {
      id: 'PKT-896',
      time: '19:12:06.912',
      direction: 'REQUEST (Ingress)',
      source: '45.154.255.89:123',
      dest: '10.0.1.1:123',
      proto: 'UDP',
      length: 468,
      flags: 'UDP',
      severity: 'high',
      riskScore: 78,
      details: 'DDoS NTP Volumetric Reflection Flood Burst',
      status: 'blocked',
    },
  ]);

  // Real-time packet generator
  useEffect(() => {
    if (!isMonitoring) return;

    const interval = setInterval(() => {
      setPacketCount((prev) => prev + Math.floor(Math.random() * 450) + 120);

      const now = new Date();
      const timeStr = now.toTimeString().slice(0, 8) + '.' + String(now.getMilliseconds()).padStart(3, '0');

      const isSuspicious = Math.random() < 0.25;
      const risk = isSuspicious ? Math.floor(Math.random() * 60) + 30 : Math.floor(Math.random() * 20) + 5;
      const sev = risk >= 85 ? 'critical' : risk >= 70 ? 'high' : risk >= 25 ? 'medium' : 'low';

      const sampleEntry: MonitoredTrafficPacket = {
        id: `PKT-${Math.floor(Math.random() * 9000) + 1000}`,
        time: timeStr,
        direction: Math.random() > 0.5 ? 'REQUEST (Ingress)' : 'RESPONSE (Egress)',
        source: isSuspicious ? '185.220.101.44:60114' : `192.168.1.${Math.floor(Math.random() * 50) + 10}:443`,
        dest: '10.0.2.80:443',
        proto: isSuspicious ? 'TCP' : 'HTTPS',
        length: Math.floor(Math.random() * 1200) + 64,
        flags: isSuspicious ? '[S] SYN Scan' : '[.] ACK',
        severity: sev,
        riskScore: risk,
        details: isSuspicious ? 'Stealth SYN Scan Probe on Listening Port' : 'Encrypted TLS 1.3 Application Traffic',
        status: isSuspicious && risk > 25 ? 'intercepted' : 'allowed',
      };

      setTrafficStream((prev) => [sampleEntry, ...prev.slice(0, 49)]);

      if (sampleEntry.status === 'allowed') {
        setAllowedCount((prev) => prev + 1);
      } else {
        setBlockedCount((prev) => prev + 1);
      }

      setLiveTrafficSeries((prev) => {
        const nextTime = now.toTimeString().slice(0, 8);
        const inM = Math.floor(Math.random() * 200) + 450;
        const outM = Math.floor(Math.random() * 150) + 300;
        return [...prev.slice(1), { time: nextTime, in: inM, out: outM }];
      });
    }, 2200);

    return () => clearInterval(interval);
  }, [isMonitoring]);

  const handleManualAction = (id: string, action: 'allowed' | 'blocked') => {
    setTrafficStream((prev) =>
      prev.map((pkt) => {
        if (pkt.id === id) {
          return { ...pkt, status: action };
        }
        return pkt;
      })
    );
    if (action === 'allowed') setAllowedCount((c) => c + 1);
    if (action === 'blocked') setBlockedCount((c) => c + 1);
  };

  const filteredPackets = trafficStream.filter((p) => {
    if (streamFilter === 'suspicious') return p.riskScore >= 25;
    if (streamFilter === 'allowed') return p.status === 'allowed';
    if (streamFilter === 'blocked') return p.status === 'blocked';
    return true;
  });

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER CONTROL BAR */}
      <div className="soc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-lg border ${
                isMonitoring
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
              }`}
            >
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                Live Network Intrusion Detection & Traffic Prevention Console
                {isMonitoring && (
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-mono font-semibold border border-emerald-500/30">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    STREAMING
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-time request/response packet inspection, risk filtering, and active prevention gating
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons & Interface Selector */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Attack Simulator Controls */}
          <div className="flex items-center gap-2 bg-[#0B1220] p-1.5 rounded-lg border border-slate-700">
            <Flame className="w-3.5 h-3.5 text-rose-400 ml-1" />
            <span className="text-[11px] font-semibold text-slate-400">Simulate Threat:</span>
            <select
              onChange={(e) => {
                if (e.target.value) {
                  onTriggerAttackSimulation(e.target.value);
                  e.target.value = '';
                }
              }}
              className="bg-transparent text-xs font-semibold text-rose-300 focus:outline-none cursor-pointer"
              defaultValue=""
            >
              <option value="" disabled className="bg-[#0F172A] text-slate-400">-- Choose Attack to Inject --</option>
              <option value="DDoS Volumetric UDP Flood" className="bg-[#0F172A] text-rose-300">DDoS UDP Flood (Risk: 92%)</option>
              <option value="SQL Injection Attempt" className="bg-[#0F172A] text-rose-300">SQL Injection Exploit (Risk: 94%)</option>
              <option value="SSH Brute-Force Spray" className="bg-[#0F172A] text-amber-300">SSH Brute-Force Spray (Risk: 86%)</option>
              <option value="Port Scanning Recon" className="bg-[#0F172A] text-sky-300">SYN Stealth Port Scan (Risk: 68%)</option>
              <option value="DNS C2 Tunneling / Ransomware" className="bg-[#0F172A] text-rose-300">DNS C2 / Ransomware Beacon (Risk: 96%)</option>
            </select>
          </div>

          <button
            onClick={() => onTriggerAttackSimulation('DDoS Volumetric UDP Flood')}
            className="px-3 py-1.5 rounded-lg bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Flame className="w-3.5 h-3.5 text-rose-400" />
            Simulate DDoS (&gt;25% Risk)
          </button>

          {/* Interface Selector */}
          <div className="flex items-center gap-2 bg-[#0B1220] p-1.5 rounded-lg border border-slate-700">
            <Server className="w-3.5 h-3.5 text-sky-400 ml-1" />
            <select
              value={selectedInterface}
              onChange={(e) => setSelectedInterface(e.target.value)}
              disabled={isMonitoring}
              className="bg-transparent text-xs font-mono text-slate-200 focus:outline-none disabled:opacity-60 cursor-pointer"
            >
              <option value="eth0 (Primary WAN 10GbE)">eth0 (Primary WAN 10GbE)</option>
              <option value="eth1 (DMZ VLAN 10)">eth1 (DMZ VLAN 10)</option>
              <option value="br0 (Internal Core Bridge)">br0 (Internal Core Bridge)</option>
              <option value="wlan0 (Corporate WiFi)">wlan0 (Corporate WiFi)</option>
              <option value="tun0 (IPSec Gateway VPN)">tun0 (IPSec Gateway VPN)</option>
            </select>
          </div>

          {/* Start / Stop Button */}
          {isMonitoring ? (
            <button
              onClick={() => setShowStopConfirm(true)}
              className="px-4 py-2 rounded-lg bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 border border-rose-500/50 text-xs font-bold flex items-center gap-2 shadow-lg shadow-rose-950/40 transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Stop Monitoring
            </button>
          ) : (
            <button
              onClick={onStartMonitoring}
              className="px-4 py-2 rounded-lg bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 border border-emerald-500/50 text-xs font-bold flex items-center gap-2 shadow-lg shadow-emerald-950/40 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Start Monitoring
            </button>
          )}
        </div>
      </div>

      {/* METRIC STRIP (TRAFFIC STATS & PREVENTIVE RATIOS) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Total Packets Analyzed
          </span>
          <div className="text-2xl font-bold font-mono text-slate-100 my-1">
            {packetCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-emerald-400 font-mono flex items-center gap-1">
            <Zap className="w-3.5 h-3.5" />
            <span>48,200 pkts/sec throughput</span>
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Packets Allowed / Cleared
          </span>
          <div className="text-2xl font-bold font-mono text-emerald-400 my-1">
            {allowedCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>99.9% clean traffic forward</span>
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Attacks Blocked & Dropped
          </span>
          <div className="text-2xl font-bold font-mono text-rose-400 my-1">
            {blockedCount}
          </div>
          <div className="text-[11px] text-rose-300 font-mono flex items-center gap-1">
            <Ban className="w-3.5 h-3.5" />
            <span>Harmful requests halted (&gt;25% risk)</span>
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Prevention Policy Threshold
          </span>
          <div className="text-2xl font-bold font-mono text-amber-400 my-1">
            &gt; 25% Risk
          </div>
          <div className="text-[11px] text-amber-300 font-mono">
            Desktop & Email Alerts Active
          </div>
        </div>
      </div>

      {/* LIVE TRAFFIC CHART & STREAM */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Real-time streaming throughput chart */}
        <div className="lg:col-span-2 soc-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                Live Bandwidth & Telemetry Stream (2-Second Granularity)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-time ingress and egress packet rate on interface {selectedInterface.split(' ')[0]}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Streaming active</span>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={liveTrafficSeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="liveIn2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00D6A0" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#00D6A0" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="liveOut2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="#475569" fontSize={11} fontFamily="JetBrains Mono" />
                <YAxis stroke="#475569" fontSize={11} unit="M" fontFamily="JetBrains Mono" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                />
                <Area type="monotone" dataKey="in" name="Ingress (Mbps)" stroke="#00D6A0" strokeWidth={2} fill="url(#liveIn2)" />
                <Area type="monotone" dataKey="out" name="Egress (Mbps)" stroke="#38BDF8" strokeWidth={2} fill="url(#liveOut2)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Protocol breakdown */}
        <div className="soc-card p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Live Protocol Distribution
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Protocol dissector packet breakdown
            </p>
          </div>

          <div className="space-y-3.5 my-3">
            {[
              { name: 'TCP (Transmission Control)', pct: 64, color: '#38BDF8' },
              { name: 'UDP (User Datagram)', pct: 20, color: '#00D6A0' },
              { name: 'DNS (Domain Name Sys)', pct: 9, color: '#F59E0B' },
              { name: 'HTTP / HTTPS Web', pct: 5, color: '#A855F7' },
              { name: 'ICMP / ARP / Other', pct: 2, color: '#EC4899' },
            ].map((p) => (
              <div key={p.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-300 font-semibold">{p.name}</span>
                  <span className="text-slate-400">{p.pct}%</span>
                </div>
                <div className="w-full bg-slate-800 rounded-full h-1.5">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${p.pct}%`, backgroundColor: p.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="p-2.5 rounded-lg bg-[#0B1220] border border-slate-800 text-[11px] text-slate-400 flex items-center justify-between font-mono">
            <span>Prevention Mode: Active</span>
            <span className="text-emerald-400">Decision SLA &lt; 5s</span>
          </div>
        </div>
      </div>

      {/* LIVE REQUEST / RESPONSE INTERCEPTION STREAM (WITH DYNAMIC ALLOW/BLOCK ACTIONS) */}
      <div className="soc-card overflow-hidden">
        <div className="p-4 border-b border-slate-800 bg-[#0F172A] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
            <h3 className="text-sm font-bold text-slate-100">
              Live Request & Response Packet Stream (Risk Interception Queue)
            </h3>
            <span className="text-xs font-mono text-slate-400">({trafficStream.length} in buffer)</span>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 text-xs">
              <span className="text-slate-400 mr-1">Filter View:</span>
              <button
                onClick={() => setStreamFilter('all')}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                  streamFilter === 'all' ? 'bg-slate-700 text-white font-bold' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All Traffic
              </button>
              <button
                onClick={() => setStreamFilter('suspicious')}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                  streamFilter === 'suspicious' ? 'bg-rose-500/20 text-rose-300 font-bold border border-rose-500/40' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Suspicious (&gt;25% Risk)
              </button>
              <button
                onClick={() => setStreamFilter('allowed')}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                  streamFilter === 'allowed' ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Allowed Requests
              </button>
              <button
                onClick={() => setStreamFilter('blocked')}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                  streamFilter === 'blocked' ? 'bg-rose-500/20 text-rose-300 font-bold border border-rose-500/40' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Blocked Requests
              </button>
            </div>

            <button
              onClick={() => setIsAutoScroll(!isAutoScroll)}
              className={`px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                isAutoScroll
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              {isAutoScroll ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Pause className="w-3 h-3" />}
              <span>Auto-Scroll: {isAutoScroll ? 'ON' : 'PAUSED'}</span>
            </button>
          </div>
        </div>

        {/* Table of requests / responses */}
        <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
          <table className="w-full text-left soc-table font-mono text-xs">
            <thead>
              <tr>
                <th>Packet ID</th>
                <th>Timestamp</th>
                <th>Direction</th>
                <th>Source Address</th>
                <th>Destination</th>
                <th>Protocol</th>
                <th>Risk Score</th>
                <th>Activity Finding</th>
                <th>Status</th>
                <th className="text-right">Analyst Control</th>
              </tr>
            </thead>
            <tbody>
              {filteredPackets.map((pkt) => {
                const isHarmful = pkt.riskScore >= 25;

                return (
                  <tr
                    key={pkt.id}
                    onClick={() => {
                      onSelectEvent({
                        id: pkt.id,
                        timestamp: pkt.time,
                        severity: pkt.severity,
                        eventType: pkt.details,
                        sourceIp: pkt.source.split(':')[0],
                        sourcePort: parseInt(pkt.source.split(':')[1]) || 443,
                        destIp: pkt.dest.split(':')[0],
                        destPort: parseInt(pkt.dest.split(':')[1]) || 80,
                        protocol: pkt.proto as any,
                        riskScore: pkt.riskScore,
                        status: pkt.status === 'blocked' ? 'mitigated' : 'active',
                        description: pkt.details,
                        rawPayload: `${pkt.direction} ${pkt.proto} header: flags=${pkt.flags}, len=${pkt.length} bytes`,
                      });
                    }}
                    className={`cursor-pointer transition-colors ${
                      isHarmful
                        ? pkt.status === 'blocked'
                          ? 'bg-rose-950/20 hover:bg-rose-950/40 border-l-4 border-l-rose-500'
                          : 'bg-amber-950/20 hover:bg-amber-950/40 border-l-4 border-l-amber-500'
                        : 'hover:bg-[#172338]'
                    }`}
                  >
                    <td className="text-sky-400 font-bold whitespace-nowrap">{pkt.id}</td>
                    <td className="text-slate-400 whitespace-nowrap">{pkt.time}</td>
                    <td>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded font-semibold flex items-center gap-1 ${
                          pkt.direction.startsWith('REQ')
                            ? 'text-sky-300 bg-sky-500/10'
                            : 'text-purple-300 bg-purple-500/10'
                        }`}
                      >
                        {pkt.direction.startsWith('REQ') ? (
                          <ArrowDownLeft className="w-3 h-3 text-sky-400" />
                        ) : (
                          <ArrowUpRight className="w-3 h-3 text-purple-400" />
                        )}
                        {pkt.direction}
                      </span>
                    </td>
                    <td className={`whitespace-nowrap ${isHarmful ? 'text-rose-400 font-bold' : 'text-amber-400'}`}>
                      {pkt.source}
                    </td>
                    <td className="text-emerald-400 whitespace-nowrap">{pkt.dest}</td>
                    <td>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700">
                        {pkt.proto}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-xs ${
                          pkt.riskScore >= 70
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                            : pkt.riskScore >= 25
                            ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                            : 'bg-emerald-500/20 text-emerald-400'
                        }`}
                      >
                        {pkt.riskScore}%
                      </span>
                    </td>
                    <td className="text-slate-200 truncate max-w-xs font-sans">
                      {isHarmful && (
                        <span className="text-rose-400 font-bold mr-1.5">[SUSPICIOUS]</span>
                      )}
                      {pkt.details}
                    </td>
                    <td>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                          pkt.status === 'blocked'
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            : pkt.status === 'allowed'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-400 border-amber-500/30 animate-pulse'
                        }`}
                      >
                        {pkt.status}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleManualAction(pkt.id, 'allowed')}
                          title="Allow this packet/request to continue"
                          className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold flex items-center gap-1 transition-colors"
                        >
                          <Check className="w-3 h-3" />
                          Allow
                        </button>
                        <button
                          onClick={() => handleManualAction(pkt.id, 'blocked')}
                          title="Block and drop this packet immediately"
                          className="px-2 py-1 rounded bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 text-[11px] font-bold flex items-center gap-1 transition-colors"
                        >
                          <Ban className="w-3 h-3" />
                          Block
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* STOP MONITORING CONFIRMATION MODAL */}
      {showStopConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md p-6 rounded-xl border border-rose-500/40 bg-[#111C2E] shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400 mb-3">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-base font-bold text-slate-100">
                Confirm Halt of Live Packet Capture?
              </h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed mb-4">
              Stopping monitoring will detach the eBPF filter probe from interface{' '}
              <strong className="text-amber-300 font-mono">{selectedInterface}</strong>. Active request prevention gating will be suspended.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                onClick={() => setShowStopConfirm(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-semibold transition-colors"
              >
                Cancel / Keep Running
              </button>
              <button
                onClick={() => {
                  onStopMonitoring();
                  setShowStopConfirm(false);
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-500 text-xs font-bold transition-colors shadow-lg shadow-rose-950"
              >
                Halt Monitoring
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LiveMonitoringView;
