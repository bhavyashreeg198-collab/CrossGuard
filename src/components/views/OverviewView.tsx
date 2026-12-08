import React, { useState } from 'react';
import {
  ShieldAlert,
  Activity,
  Flame,
  Network,
  Cpu,
  HeartPulse,
  TrendingUp,
  Search,
  Filter,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Shield,
  Layers,
  CheckCircle2,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  KpiMetrics,
  SecurityEvent,
  AttackStory,
  SystemComponentHealth,
  ThreatActivityMarker,
} from '../../types/security';
import {
  MOCK_TRAFFIC_DATA,
  PROTOCOL_STATS,
  SEVERITY_STATS,
  MOCK_THREAT_TIMELINE_MARKERS,
} from '../../data/mockSecurityData';
import SeverityBadge from '../common/SeverityBadge';
import RiskMeter from '../common/RiskMeter';

interface OverviewViewProps {
  metrics: KpiMetrics;
  events: SecurityEvent[];
  stories: AttackStory[];
  health: SystemComponentHealth[];
  onSelectEvent: (event: SecurityEvent) => void;
  onNavigateStory: (storyId: string) => void;
  onNavigateTab: (tab: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  metrics,
  events,
  stories,
  health,
  onSelectEvent,
  onNavigateStory,
  onNavigateTab,
}) => {
  const [trafficRange, setTrafficRange] = useState<'1h' | '6h' | '24h' | '7d'>('1h');
  const [searchQuery, setSearchQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [protocolFilter, setProtocolFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<'timestamp' | 'riskScore' | 'severity'>('timestamp');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 5;

  const [selectedTimelineMarker, setSelectedTimelineMarker] =
    useState<ThreatActivityMarker>(MOCK_THREAT_TIMELINE_MARKERS[0]);

  // Dynamic severity breakdown from real events
  const severityBreakdown = React.useMemo(() => {
    if (events.length > 0) {
      const counts: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0 };
      for (const e of events) {
        const s = (e.severity || 'low').toLowerCase();
        counts[s] = (counts[s] || 0) + 1;
      }
      const total = events.length;
      return [
        { severity: 'Critical', count: counts.critical, percentage: Math.round((counts.critical / total) * 100), color: '#F05252' },
        { severity: 'High', count: counts.high, percentage: Math.round((counts.high / total) * 100), color: '#F59E0B' },
        { severity: 'Medium', count: counts.medium, percentage: Math.round((counts.medium / total) * 100), color: '#38BDF8' },
        { severity: 'Low', count: counts.low, percentage: Math.round((counts.low / total) * 100), color: '#00D6A0' },
      ];
    }
    return SEVERITY_STATS;
  }, [events]);

  // Dynamic protocol breakdown from real events
  const protocolBreakdown = React.useMemo(() => {
    if (events.length > 0) {
      const counts: Record<string, number> = {};
      for (const e of events) {
        const p = (e.protocol || 'OTHER').toUpperCase();
        counts[p] = (counts[p] || 0) + 1;
      }
      const colors: Record<string, string> = {
        TCP: '#00D6A0',
        UDP: '#38BDF8',
        DNS: '#F59E0B',
        HTTP: '#A855F7',
        TLS: '#EC4899',
        HTTPS: '#EC4899',
        ICMP: '#64748B',
      };
      const total = events.length;
      return Object.entries(counts).map(([proto, count]) => ({
        protocol: proto,
        count,
        volumeGb: `${(count * 0.1).toFixed(1)}`,
        percentage: Math.round((count / total) * 100),
        color: colors[proto] || '#94A3B8',
      }));
    }
    return PROTOCOL_STATS;
  }, [events]);

  // Traffic data for selected range
  const trafficChartData = MOCK_TRAFFIC_DATA[trafficRange];

  // Filter and sort events
  const filteredEvents = events.filter((e) => {
    const matchesSearch =
      e.eventType.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.sourceIp.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.destIp.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.id.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSeverity = severityFilter === 'all' || e.severity === severityFilter;
    const matchesProtocol = protocolFilter === 'all' || e.protocol === protocolFilter;
    return matchesSearch && matchesSeverity && matchesProtocol;
  });

  const sortedEvents = [...filteredEvents].sort((a, b) => {
    if (sortField === 'riskScore') {
      return sortOrder === 'desc' ? b.riskScore - a.riskScore : a.riskScore - b.riskScore;
    }
    if (sortField === 'severity') {
      const order = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
      return sortOrder === 'desc'
        ? order[b.severity] - order[a.severity]
        : order[a.severity] - order[b.severity];
    }
    return sortOrder === 'desc'
      ? b.timestamp.localeCompare(a.timestamp)
      : a.timestamp.localeCompare(b.timestamp);
  });

  const totalPages = Math.ceil(sortedEvents.length / rowsPerPage) || 1;
  const paginatedEvents = sortedEvents.slice(
    (currentPage - 1) * rowsPerPage,
    currentPage * rowsPerPage
  );

  const toggleSort = (field: 'timestamp' | 'riskScore' | 'severity') => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* Top Banner Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-[#111C2E] border border-slate-800 text-xs">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-slate-300 font-medium">CrossGuard eBPF Telemetry Core:</span>
          <span className="text-emerald-400 font-mono">Kernel Hook Attached (Zero Dropped Packets)</span>
        </div>
        <div className="flex items-center gap-4 text-slate-400">
          <span>
            Active Interface: <span className="font-mono text-sky-400">eth0 (10GbE SFP+)</span>
          </span>
          <span>
            Correlation Window: <span className="font-mono text-slate-200">60m Active</span>
          </span>
        </div>
      </div>

      {/* 6 KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Card 1: Total Events */}
        <div className="soc-card p-4 flex flex-col justify-between hover:border-sky-500/50">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Total Events
            </span>
            <div className="p-2 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <div className="text-2xl font-bold font-mono text-slate-100">
              {metrics.totalEvents.toLocaleString()}
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-emerald-400">
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>{metrics.totalEventsTrend}</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1">Cross-protocol ingestion rate</span>
        </div>

        {/* Card 2: Active Incidents */}
        <div
          onClick={() => onNavigateTab('attack-stories')}
          className="soc-card p-4 flex flex-col justify-between cursor-pointer hover:border-amber-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Active Incidents
            </span>
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <div className="text-2xl font-bold font-mono text-amber-400">
              {metrics.activeIncidents}
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-amber-300">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{metrics.activeIncidentsTrend}</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1">Correlated threat storylines</span>
        </div>

        {/* Card 3: Critical Threats */}
        <div
          onClick={() => onNavigateTab('alerts')}
          className="soc-card p-4 flex flex-col justify-between cursor-pointer hover:border-rose-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Critical Threats
            </span>
            <div className="p-2 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20">
              <Flame className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <div className="text-2xl font-bold font-mono text-rose-400">
              {metrics.criticalThreats}
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-rose-300">
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>{metrics.criticalThreatsTrend}</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1">Immediate containment required</span>
        </div>

        {/* Card 4: Monitored Connections */}
        <div
          onClick={() => onNavigateTab('network-traffic')}
          className="soc-card p-4 flex flex-col justify-between cursor-pointer hover:border-emerald-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Connections
            </span>
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Network className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <div className="text-2xl font-bold font-mono text-slate-100">
              {metrics.monitoredConnections.toLocaleString()}
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{metrics.monitoredConnectionsTrend}</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1">Active stateful TCP/UDP sessions</span>
        </div>

        {/* Card 5: Anomalies Detected */}
        <div
          onClick={() => onNavigateTab('ai-analysis')}
          className="soc-card p-4 flex flex-col justify-between cursor-pointer hover:border-purple-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              AI Anomalies
            </span>
            <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <Cpu className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <div className="text-2xl font-bold font-mono text-purple-300">
              {metrics.anomaliesDetected}
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-purple-400">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{metrics.anomaliesTrend}</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1">AutoEncoder unsupervised flags</span>
        </div>

        {/* Card 6: System Health */}
        <div className="soc-card p-4 flex flex-col justify-between hover:border-emerald-500/50">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              System Health
            </span>
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <HeartPulse className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <div className="text-2xl font-bold font-mono text-emerald-400">
              {metrics.systemHealthPercent}%
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{metrics.systemHealthStatus}</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1">SOC microservices operational</span>
        </div>
      </div>

      {/* SECTION 2: TRAFFIC ANALYTICS + THREAT SEVERITY DONUT */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Large Network Traffic Chart (2 cols) */}
        <div className="lg:col-span-2 soc-card p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                Real-Time Network Traffic Analytics
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Ingress vs Egress throughput across monitored interfaces
              </p>
            </div>

            {/* Time range filters */}
            <div className="flex items-center p-1 rounded-lg bg-[#0B1220] border border-slate-800 text-xs font-mono">
              {(['1h', '6h', '24h', '7d'] as const).map((range) => (
                <button
                  key={range}
                  onClick={() => setTrafficRange(range)}
                  className={`px-3 py-1 rounded transition-colors ${
                    trafficRange === range
                      ? 'bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {range.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Area Chart */}
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={trafficChartData}
                margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorIncoming" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00D6A0" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#00D6A0" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="colorOutgoing" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="time"
                  stroke="#475569"
                  fontSize={11}
                  tickLine={false}
                  fontFamily="JetBrains Mono, monospace"
                />
                <YAxis
                  stroke="#475569"
                  fontSize={11}
                  tickLine={false}
                  unit="M"
                  fontFamily="JetBrains Mono, monospace"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                  itemStyle={{ color: '#F1F5F9' }}
                />
                <Area
                  type="monotone"
                  dataKey="incomingMbps"
                  name="Incoming (Mbps)"
                  stroke="#00D6A0"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorIncoming)"
                />
                <Area
                  type="monotone"
                  dataKey="outgoingMbps"
                  name="Outgoing (Mbps)"
                  stroke="#38BDF8"
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorOutgoing)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 mt-3 pt-3 border-t border-slate-800 text-xs">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-emerald-400" />
                <span className="text-slate-300">Incoming Bandwidth</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-sky-400" />
                <span className="text-slate-300">Outgoing Bandwidth</span>
              </div>
            </div>
            <div className="text-slate-400 font-mono text-[11px]">
              Peak Ingress: <span className="text-emerald-400 font-bold">920 Mbps</span> | Dropped: <span className="text-slate-200">0.00%</span>
            </div>
          </div>
        </div>

        {/* Threat Severity Distribution Donut Chart (1 col) */}
        <div className="soc-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Flame className="w-4 h-4 text-rose-400" />
                Threat Severity Distribution
              </h3>
              <span className="text-xs font-mono text-slate-400">147 Total</span>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Event categorization by calculated CVSS / Risk Score
            </p>
          </div>

          <div className="h-48 relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={severityBreakdown}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={75}
                  paddingAngle={4}
                  dataKey="count"
                >
                  {severityBreakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold font-mono text-slate-100">{events.length}</span>
              <span className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold">
                Threats
              </span>
            </div>
          </div>

          {/* Severity Legend */}
          <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-800 text-xs">
            {severityBreakdown.map((item) => (
              <div
                key={item.severity}
                className="flex items-center justify-between p-1.5 rounded bg-[#0B1220]/60 border border-slate-800/80"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-slate-300 font-medium">{item.severity}</span>
                </div>
                <span className="font-mono text-slate-200 font-bold">
                  {item.count} <span className="text-[10px] text-slate-500 font-normal">({item.percentage}%)</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* SECTION 3: PROTOCOL BREAKDOWN & THREAT ACTIVITY TIMELINE */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Protocol Distribution Bar Chart */}
        <div className="soc-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Network className="w-4 h-4 text-sky-400" />
                Protocol Distribution
              </h3>
              <span className="text-xs text-emerald-400 font-mono">Cross-Protocol Ingestion</span>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Real-time packet and payload volume segregated by protocol
            </p>
          </div>

          <div className="space-y-3">
            {protocolBreakdown.map((proto) => (
              <div key={proto.protocol} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="font-bold text-slate-200">{proto.protocol}</span>
                  <span className="text-slate-400">
                    {proto.volumeGb} GB <span className="text-slate-500">({proto.percentage}%)</span>
                  </span>
                </div>
                <div className="w-full bg-slate-800/80 rounded-full h-2 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${proto.percentage}%`,
                      backgroundColor: proto.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 p-2.5 rounded-lg bg-[#0B1220] border border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
            <span>eBPF Filter active for all 6 protocols</span>
            <span className="text-sky-400 font-mono font-semibold">42,891 live streams</span>
          </div>
        </div>

        {/* Threat Activity Timeline (2 cols) */}
        <div className="lg:col-span-2 soc-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                Threat Activity Timeline (Attack Vectors)
              </h3>
              <span className="text-xs text-slate-400 font-mono">Select marker to inspect</span>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Chronological markers for port scans, brute-force, DNS anomalies, HTTP injections & DoS
            </p>
          </div>

          {/* Interactive Marker Bar */}
          <div className="relative py-4 px-2 bg-[#0B1220] rounded-xl border border-slate-800/80">
            {/* Timeline line */}
            <div className="absolute top-1/2 left-6 right-6 h-0.5 bg-slate-700 -translate-y-1/2" />

            <div className="relative flex items-center justify-between gap-2 overflow-x-auto py-2">
              {MOCK_THREAT_TIMELINE_MARKERS.map((marker) => {
                const isSelected = selectedTimelineMarker.id === marker.id;
                const colors = {
                  critical: 'bg-rose-500 border-rose-300 text-rose-300',
                  high: 'bg-amber-500 border-amber-300 text-amber-300',
                  medium: 'bg-sky-500 border-sky-300 text-sky-300',
                  low: 'bg-emerald-500 border-emerald-300 text-emerald-300',
                  info: 'bg-slate-500 border-slate-300 text-slate-300',
                };

                return (
                  <button
                    key={marker.id}
                    onClick={() => setSelectedTimelineMarker(marker)}
                    className="flex flex-col items-center group relative shrink-0 p-1 focus:outline-none"
                  >
                    <span className="text-[10px] font-mono text-slate-400 mb-1 group-hover:text-slate-200">
                      {marker.timeLabel}
                    </span>
                    <div
                      className={`w-5 h-5 rounded-full border-2 transition-all flex items-center justify-center ${
                        isSelected
                          ? 'ring-4 ring-emerald-500/40 scale-125'
                          : 'opacity-80 hover:opacity-100'
                      } ${colors[marker.severity]}`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    </div>
                    <span className="text-[10px] font-semibold text-slate-300 mt-1 max-w-[80px] text-center truncate group-hover:text-white">
                      {marker.type}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Marker Detail Card */}
          <div className="mt-4 p-4 rounded-xl bg-[#172338] border border-slate-700/70 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-sky-400">
                  {selectedTimelineMarker.id}
                </span>
                <SeverityBadge severity={selectedTimelineMarker.severity} size="sm" />
                <span className="text-xs text-slate-400 font-mono">
                  {selectedTimelineMarker.timestamp}
                </span>
                <span className="text-xs font-semibold text-slate-200">
                  [{selectedTimelineMarker.type}]
                </span>
              </div>
              <p className="text-xs text-slate-200 leading-relaxed font-medium">
                {selectedTimelineMarker.description}
              </p>
              <div className="text-[11px] text-slate-400 font-mono">
                Source: <span className="text-amber-400">{selectedTimelineMarker.sourceIp}</span> → Target:{' '}
                <span className="text-emerald-400">{selectedTimelineMarker.destIp}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                  Risk Assessment
                </span>
                <span className="font-mono text-base font-bold text-rose-400">
                  {selectedTimelineMarker.riskScore}/100
                </span>
              </div>
              <button
                onClick={() => {
                  const ev = events.find((e) => e.sourceIp === selectedTimelineMarker.sourceIp) || events[0];
                  onSelectEvent(ev);
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-semibold transition-colors"
              >
                Inspect Event →
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 4: ATTACK STORYLINE PANEL */}
      <div className="soc-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-400" />
              Cross-Protocol Attack Storylines (Correlated Incidents)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Automated multi-stage incident reconstruction linking multi-protocol attacker activity
            </p>
          </div>
          <button
            onClick={() => onNavigateTab('attack-stories')}
            className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1"
          >
            Open Interactive Attack Graph →
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {stories.map((story) => (
            <div
              key={story.id}
              onClick={() => onNavigateStory(story.id)}
              className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 hover:border-emerald-500/50 cursor-pointer transition-all flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono text-xs font-bold text-sky-400">{story.id}</span>
                  <span
                    className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${
                      story.status === 'Investigating'
                        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    }`}
                  >
                    {story.status}
                  </span>
                </div>
                <h4 className="text-xs font-bold text-slate-100 group-hover:text-emerald-400 transition-colors line-clamp-1">
                  {story.title}
                </h4>
                <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                  {story.summary}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Attacker Origin:</span>
                  <span className="font-mono text-amber-400 font-medium">{story.sourceIp}</span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Correlated Events:</span>
                  <span className="font-mono text-slate-200 font-semibold">
                    {story.correlatedEventsCount} events ({story.protocols.join(', ')})
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Risk Severity:</span>
                  <div className="w-24">
                    <RiskMeter score={story.riskScore} size="sm" />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 5: RECENT SECURITY EVENTS DATA TABLE */}
      <div className="soc-card overflow-hidden">
        {/* Table Header Controls */}
        <div className="p-5 border-b border-slate-800 bg-[#0F172A]/70 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-400" />
              Recent Security Events Log
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Real-time event stream evaluated by CrossGuard signature & heuristic engine
            </p>
          </div>

          {/* Filters & Search */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search event type, IP, ID..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="pl-8 pr-3 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {/* Severity Filter */}
            <select
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-emerald-400"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            {/* Protocol Filter */}
            <select
              value={protocolFilter}
              onChange={(e) => {
                setProtocolFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-emerald-400"
            >
              <option value="all">All Protocols</option>
              <option value="TCP">TCP</option>
              <option value="UDP">UDP</option>
              <option value="DNS">DNS</option>
              <option value="HTTP">HTTP</option>
              <option value="SSH">SSH</option>
              <option value="ICMP">ICMP</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left soc-table">
            <thead>
              <tr>
                <th
                  onClick={() => toggleSort('timestamp')}
                  className="cursor-pointer hover:text-slate-200"
                >
                  <div className="flex items-center gap-1">
                    <span>Timestamp</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th
                  onClick={() => toggleSort('severity')}
                  className="cursor-pointer hover:text-slate-200"
                >
                  <div className="flex items-center gap-1">
                    <span>Severity</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th>Event Type</th>
                <th>Source IP</th>
                <th>Destination IP</th>
                <th>Protocol</th>
                <th
                  onClick={() => toggleSort('riskScore')}
                  className="cursor-pointer hover:text-slate-200"
                >
                  <div className="flex items-center gap-1">
                    <span>Risk Score</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {paginatedEvents.map((event) => (
                <tr
                  key={event.id}
                  onClick={() => onSelectEvent(event)}
                  className="cursor-pointer"
                >
                  <td className="font-mono text-xs text-slate-400 whitespace-nowrap">
                    {event.timestamp}
                  </td>
                  <td>
                    <SeverityBadge severity={event.severity} size="sm" />
                  </td>
                  <td>
                    <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                      {event.eventType}
                      {event.flaggedByAi && (
                        <span className="text-[10px] px-1 py-0.2 rounded bg-purple-500/20 text-purple-300 font-mono">
                          AI
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate max-w-xs">
                      {event.description}
                    </div>
                  </td>
                  <td className="font-mono text-xs text-amber-400 whitespace-nowrap">
                    {event.sourceIp}
                    {event.sourcePort && (
                      <span className="text-slate-500">:{event.sourcePort}</span>
                    )}
                  </td>
                  <td className="font-mono text-xs text-emerald-400 whitespace-nowrap">
                    {event.destIp}
                    {event.destPort && (
                      <span className="text-slate-500">:{event.destPort}</span>
                    )}
                  </td>
                  <td>
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-800 text-sky-400 border border-slate-700">
                      {event.protocol}
                    </span>
                  </td>
                  <td>
                    <div className="w-24">
                      <RiskMeter score={event.riskScore} size="sm" />
                    </div>
                  </td>
                  <td>
                    <span
                      className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                        event.status === 'active'
                          ? 'bg-rose-500/15 text-rose-400'
                          : event.status === 'investigating'
                          ? 'bg-amber-500/15 text-amber-400'
                          : 'bg-emerald-500/15 text-emerald-400'
                      }`}
                    >
                      {event.status}
                    </span>
                  </td>
                  <td className="text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEvent(event);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold rounded bg-[#172338] text-sky-400 hover:bg-sky-500/20 border border-slate-700 hover:border-sky-500/40 transition-colors"
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="p-4 border-t border-slate-800 bg-[#0F172A]/70 flex items-center justify-between text-xs text-slate-400">
          <div>
            Showing {(currentPage - 1) * rowsPerPage + 1} to{' '}
            {Math.min(currentPage * rowsPerPage, sortedEvents.length)} of {sortedEvents.length}{' '}
            events
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
              disabled={currentPage === 1}
              className="p-1.5 rounded bg-slate-800 text-slate-300 disabled:opacity-40 hover:bg-slate-700 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono px-2 text-slate-200">
              Page {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage === totalPages}
              className="p-1.5 rounded bg-slate-800 text-slate-300 disabled:opacity-40 hover:bg-slate-700 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 6: SYSTEM HEALTH PANEL */}
      <div className="soc-card p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <HeartPulse className="w-4 h-4 text-emerald-400" />
              SOC Component Health & Daemon Status
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Live status for packet capture, stream bus, database, AI inference, notifications, and REST API
            </p>
          </div>
          <span className="text-xs font-mono text-emerald-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            All 6 Subsystems Operational
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {health.map((comp) => {
            const statusColor =
              comp.status === 'operational'
                ? { bg: 'bg-emerald-500/10', border: 'border-emerald-500/30', text: 'text-emerald-400' }
                : comp.status === 'degraded'
                ? { bg: 'bg-amber-500/10', border: 'border-amber-500/30', text: 'text-amber-400' }
                : { bg: 'bg-rose-500/10', border: 'border-rose-500/30', text: 'text-rose-400' };

            return (
              <div
                key={comp.id}
                className="p-3.5 rounded-lg bg-[#0F172A] border border-slate-800 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-slate-200">{comp.name}</span>
                    <span
                      className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded border uppercase ${statusColor.bg} ${statusColor.border} ${statusColor.text}`}
                    >
                      {comp.status}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">{comp.service}</div>
                  <p className="text-xs text-slate-300 mt-2 leading-relaxed">{comp.details}</p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 font-mono">
                  <span>Latency: {comp.latencyMs}ms</span>
                  <span>{comp.lastCheck}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default OverviewView;
