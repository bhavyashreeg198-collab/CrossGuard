import React, { useState, useEffect } from 'react';
import {
  Activity,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Wifi,
  Radio,
  Server,
  Filter,
  Download,
  Shield,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from 'recharts';
import { MOCK_TRAFFIC_DATA } from '../../data/mockSecurityData';
import {
  fetchNetworkInterfaces,
  fetchActiveFlows,
  NetworkFlowRecord,
  NetworkInterfaceInfo,
} from '../../services/api';

export const NetworkTrafficView: React.FC = () => {
  const [timeRange, setTimeRange] = useState<'1h' | '6h' | '24h' | '7d'>('1h');
  const [selectedInterface, setSelectedInterface] = useState('All Interfaces');
  const [interfaces, setInterfaces] = useState<NetworkInterfaceInfo[]>([]);
  const [activeFlows, setActiveFlows] = useState<NetworkFlowRecord[]>([]);
  const [isLiveTelemetry, setIsLiveTelemetry] = useState(false);

  // Load genuine host interfaces and active flows
  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        const ifaceRes = await fetchNetworkInterfaces();
        if (isMounted && ifaceRes.interfaces.length > 0) {
          setInterfaces(ifaceRes.interfaces);
        }

        const flows = await fetchActiveFlows(100);
        if (isMounted && flows && flows.length > 0) {
          setActiveFlows(flows);
          setIsLiveTelemetry(true);
        }
      } catch (_e) {}
    }

    loadData();
    const interval = setInterval(loadData, 2000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // Compute top talkers dynamically from live flows if available, or structured baseline
  const topTalkers = React.useMemo(() => {
    if (activeFlows.length > 0) {
      const grouped: Record<string, { bytes: number; packets: number; sessions: number }> = {};
      let totalB = 0;
      for (const f of activeFlows) {
        const ip = f.src_ip || 'unknown';
        const b = f.bytes || 0;
        const p = f.packets || 1;
        totalB += b;
        if (!grouped[ip]) grouped[ip] = { bytes: 0, packets: 0, sessions: 0 };
        grouped[ip].bytes += b;
        grouped[ip].packets += p;
        grouped[ip].sessions += 1;
      }
      return Object.entries(grouped)
        .sort((a, b) => b[1].bytes - a[1].bytes)
        .slice(0, 5)
        .map(([ip, data]) => ({
          ip,
          hostname: ip.startsWith('10.') || ip.startsWith('192.168.') ? 'Internal Host' : 'External Peer',
          bytes: data.bytes > 1024 * 1024 ? `${(data.bytes / (1024 * 1024)).toFixed(1)} MB` : `${(data.bytes / 1024).toFixed(1)} KB`,
          packets: data.packets > 1000 ? `${(data.packets / 1000).toFixed(1)}K` : String(data.packets),
          sessions: data.sessions,
          share: totalB > 0 ? parseFloat(((data.bytes / totalB) * 100).toFixed(1)) : 20.0,
        }));
    }
    return [
      { ip: '10.0.4.12', hostname: 'bastion-01.corp', bytes: '14.2 GB', packets: '8.4M', sessions: 482, share: 28.4 },
      { ip: '10.0.2.80', hostname: 'api-gateway.corp', bytes: '11.8 GB', packets: '6.9M', sessions: 1240, share: 23.6 },
      { ip: '185.220.101.44', hostname: 'tor-exit-44.de', bytes: '4.8 GB', packets: '2.1M', sessions: 421, share: 9.6 },
      { ip: '10.0.2.5', hostname: 'dc-primary.corp', bytes: '3.9 GB', packets: '1.8M', sessions: 610, share: 7.8 },
      { ip: '194.26.29.112', hostname: 'scanner.ru', bytes: '1.9 GB', packets: '840K', sessions: 180, share: 3.8 },
    ];
  }, [activeFlows]);

  // Compute destination port breakdown dynamically
  const portBreakdown = React.useMemo(() => {
    if (activeFlows.length > 0) {
      const portCounts: Record<number, number> = {};
      for (const f of activeFlows) {
        const p = f.dst_port || 80;
        portCounts[p] = (portCounts[p] || 0) + (f.packets || 1);
      }
      const portNames: Record<number, string> = {
        443: '443 (HTTPS)',
        80: '80 (HTTP)',
        53: '53 (DNS)',
        22: '22 (SSH)',
        445: '445 (SMB)',
        8000: '8000 (FastAPI)',
        5173: '5173 (Vite)',
        8443: '8443 (Console)',
      };
      const colors = ['#00D6A0', '#38BDF8', '#F59E0B', '#A855F7', '#EC4899', '#64748B'];
      return Object.entries(portCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([portStr, count], idx) => {
          const p = Number(portStr);
          return {
            port: portNames[p] || `Port ${p}`,
            count,
            volume: `${Math.round(count * 0.1)} KB`,
            fill: colors[idx % colors.length],
          };
        });
    }
    return [
      { port: '443 (HTTPS)', count: 24500, volume: '24.1 GB', fill: '#00D6A0' },
      { port: '80 (HTTP)', count: 12800, volume: '12.4 GB', fill: '#38BDF8' },
      { port: '53 (DNS)', count: 8900, volume: '4.2 GB', fill: '#F59E0B' },
      { port: '22 (SSH)', count: 3200, volume: '1.8 GB', fill: '#A855F7' },
      { port: '445 (SMB)', count: 1800, volume: '980 MB', fill: '#EC4899' },
      { port: 'Other Ports', count: 4200, volume: '2.1 GB', fill: '#64748B' },
    ];
  }, [activeFlows]);

  // TCP Flag Distribution
  const tcpFlagDistribution = React.useMemo(() => {
    if (activeFlows.length > 0) {
      let ack = 0, psh = 0, syn = 0, fin = 0, rst = 0, total = 0;
      for (const f of activeFlows) {
        const fl = (f.tcp_flags || '').toUpperCase();
        if (fl.includes('A')) ack++;
        if (fl.includes('P')) psh++;
        if (fl.includes('S')) syn++;
        if (fl.includes('F')) fin++;
        if (fl.includes('R')) rst++;
        total++;
      }
      if (total > 0) {
        return [
          { flag: 'ACK (Acknowledgment)', pct: parseFloat(((ack / total) * 100).toFixed(1)), color: '#00D6A0' },
          { flag: 'PSH (Push Data)', pct: parseFloat(((psh / total) * 100).toFixed(1)), color: '#38BDF8' },
          { flag: 'SYN (Synchronize)', pct: parseFloat(((syn / total) * 100).toFixed(1)), color: '#F59E0B' },
          { flag: 'FIN (Finish / Teardown)', pct: parseFloat(((fin / total) * 100).toFixed(1)), color: '#A855F7' },
          { flag: 'RST (Reset / Abort)', pct: parseFloat(((rst / total) * 100).toFixed(1)), color: '#F05252' },
        ];
      }
    }
    return [
      { flag: 'ACK (Acknowledgment)', pct: 54.2, color: '#00D6A0' },
      { flag: 'PSH (Push Data)', pct: 24.8, color: '#38BDF8' },
      { flag: 'SYN (Synchronize)', pct: 12.4, color: '#F59E0B' },
      { flag: 'FIN (Finish / Teardown)', pct: 6.2, color: '#A855F7' },
      { flag: 'RST (Reset / Abort)', pct: 2.4, color: '#F05252' },
    ];
  }, [activeFlows]);

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER BAR */}
      <div className="soc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
              Cross-Protocol Network Traffic & Flow Intelligence
              {isLiveTelemetry ? (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-mono border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  LIVE SCAPY FLOWS ({activeFlows.length})
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-[10px] font-mono border border-slate-700">
                  BASELINE TELEMETRY
                </span>
              )}
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Deep packet inspection (DPI), stateful TCP connection tracking, and bandwidth telemetry
          </p>
        </div>

        {/* Filter controls */}
        <div className="flex items-center gap-3">
          <select
            value={selectedInterface}
            onChange={(e) => setSelectedInterface(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#0B1220] border border-slate-700 text-xs font-mono text-slate-200 focus:outline-none"
          >
            <option value="All Interfaces">All Monitored Interfaces</option>
            {interfaces.map((iface) => (
              <option key={iface.id} value={iface.name}>
                {iface.name} {iface.ipv4_addresses[0] ? `(${iface.ipv4_addresses[0]})` : ''} {iface.is_up ? '• UP' : '• DOWN'}
              </option>
            ))}
          </select>

          <div className="flex items-center p-1 rounded-lg bg-[#0B1220] border border-slate-800 text-xs font-mono">
            {(['1h', '6h', '24h', '7d'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setTimeRange(r)}
                className={`px-3 py-1 rounded transition-colors ${
                  timeRange === r
                    ? 'bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* METRIC ROW */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Total Throughput Ingested
          </span>
          <div className="text-2xl font-bold font-mono text-slate-100 my-1">
            708.9 GB
          </div>
          <div className="text-[11px] text-emerald-400 font-mono">
            Peak: 920 Mbps | Mean: 485 Mbps
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Active Stateful Sessions
          </span>
          <div className="text-2xl font-bold font-mono text-sky-400 my-1">
            42,891
          </div>
          <div className="text-[11px] text-slate-400 font-mono">
            TCP Established: 27,500 (64.2%)
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            TCP Retransmission Rate
          </span>
          <div className="text-2xl font-bold font-mono text-emerald-400 my-1">
            0.04%
          </div>
          <div className="text-[11px] text-emerald-400 font-mono">
            Within SLA baseline (&lt; 0.5%)
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Entropy Anomaly Rate
          </span>
          <div className="text-2xl font-bold font-mono text-amber-400 my-1">
            1.8%
          </div>
          <div className="text-[11px] text-amber-300 font-mono">
            142 flows flagged high Shannon entropy
          </div>
        </div>
      </div>

      {/* CHARTS ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Bandwidth Chart */}
        <div className="lg:col-span-2 soc-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Network Flow Bandwidth (Ingress vs Egress)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Dynamic line chart tracking data transfer trends
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400">Timezone: UTC+05:30</span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={MOCK_TRAFFIC_DATA[timeRange]}>
                <defs>
                  <linearGradient id="colorInFlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00D6A0" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#00D6A0" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="colorOutFlow" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.35} />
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
                <Area type="monotone" dataKey="incomingMbps" name="Ingress (Mbps)" stroke="#00D6A0" strokeWidth={2} fill="url(#colorInFlow)" />
                <Area type="monotone" dataKey="outgoingMbps" name="Egress (Mbps)" stroke="#38BDF8" strokeWidth={2} fill="url(#colorOutFlow)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Port Utilization Breakdown */}
        <div className="soc-card p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Top Destination Ports
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Service port frequency distribution
            </p>
          </div>

          <div className="h-56 w-full my-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={portBreakdown} layout="vertical" margin={{ left: 20, right: 10 }}>
                <XAxis type="number" stroke="#475569" fontSize={10} fontFamily="JetBrains Mono" />
                <YAxis dataKey="port" type="category" stroke="#94A3B8" fontSize={10} fontFamily="JetBrains Mono" width={80} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '11px',
                    fontFamily: 'JetBrains Mono',
                  }}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {portBreakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="text-[11px] text-slate-400 font-mono text-right">
            Top Service: HTTPS (Port 443 - 57.2%)
          </div>
        </div>
      </div>

      {/* TOP TALKERS & TCP FLAG DISSECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top Talkers Table (2 cols) */}
        <div className="lg:col-span-2 soc-card overflow-hidden">
          <div className="p-4 border-b border-slate-800 bg-[#0F172A] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Top Endpoint Talkers by Bandwidth
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Highest data volume sources and external peers
              </p>
            </div>
            <span className="text-xs font-mono text-emerald-400">Top 5 Active Hosts</span>
          </div>

          <table className="w-full text-left soc-table text-xs font-mono">
            <thead>
              <tr>
                <th>IP Address</th>
                <th>Hostname / Label</th>
                <th>Transferred</th>
                <th>Packets</th>
                <th>Sessions</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {topTalkers.map((host) => (
                <tr key={host.ip}>
                  <td className="font-bold text-amber-400">{host.ip}</td>
                  <td className="text-slate-200">{host.hostname}</td>
                  <td className="text-slate-300 font-bold">{host.bytes}</td>
                  <td className="text-slate-400">{host.packets}</td>
                  <td className="text-slate-400">{host.sessions}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="w-16 bg-slate-800 rounded-full h-1.5">
                        <div
                          className="h-full rounded-full bg-emerald-400"
                          style={{ width: `${host.share}%` }}
                        />
                      </div>
                      <span className="text-slate-300">{host.share}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* TCP Flags Analysis */}
        <div className="soc-card p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              TCP Control Flag Breakdown
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Protocol state indicators & anomaly flags
            </p>
          </div>

          <div className="space-y-3.5 my-3">
            {tcpFlagDistribution.map((flag) => (
              <div key={flag.flag} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-300">{flag.flag}</span>
                  <span className="text-slate-400 font-bold">{flag.pct}%</span>
                </div>
                <div className="w-full bg-slate-800 rounded-full h-1.5">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${flag.pct}%`, backgroundColor: flag.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="p-2.5 rounded-lg bg-[#0B1220] border border-slate-800 text-[11px] text-slate-400 leading-relaxed">
            <span className="text-rose-400 font-bold">RST Flag Monitor:</span> Abnormally elevated RST packets on DMZ segment indicate active TCP port sweeps or half-open drop policies.
          </div>
        </div>
      </div>
    </div>
  );
};

export default NetworkTrafficView;
