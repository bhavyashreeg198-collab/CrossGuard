import React, { useState, useEffect, useRef } from 'react';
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
  Info,
  ShieldAlert,
  Bell,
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
import {
  fetchNetworkInterfaces,
  fetchCaptureStatus,
  startCapture,
  pauseCapture,
  resumeCapture,
  stopCapture,
  fetchRecentPackets,
  fetchActiveFlows,
  fetchDetectionEvents,
  fetchDetectionStats,
  updateDetectionEventStatus,
  NetworkInterfaceInfo,
  DriverDiagnosticStatus,
  CaptureStatus,
  CapturedPacketMetadata,
  NetworkFlowRecord,
  DetectionEventRecord,
  DetectionStatsRecord,
} from '../../services/api';
import { wsTelemetry } from '../../services/websocket';

interface LiveMonitoringViewProps {
  isMonitoring: boolean;
  onStartMonitoring: () => void;
  onStopMonitoring: () => void;
  onSelectEvent: (event: SecurityEvent) => void;
  onTriggerAttackSimulation: (attackType: string) => void;
}

export const LiveMonitoringView: React.FC<LiveMonitoringViewProps> = ({
  isMonitoring,
  onStartMonitoring,
  onStopMonitoring,
  onSelectEvent,
  onTriggerAttackSimulation,
}) => {
  // Interfaces & Driver Diagnostics
  const [interfaces, setInterfaces] = useState<NetworkInterfaceInfo[]>([]);
  const [selectedInterface, setSelectedInterface] = useState<string>('');
  const [driverDiag, setDriverDiag] = useState<DriverDiagnosticStatus | null>(null);
  const [isLoadingInterfaces, setIsLoadingInterfaces] = useState<boolean>(false);
  const [interfaceError, setInterfaceError] = useState<string | null>(null);

  // Capture State & Metrics
  const [captureStatus, setCaptureStatus] = useState<CaptureStatus | null>(null);
  const [recentPackets, setRecentPackets] = useState<CapturedPacketMetadata[]>([]);
  const [activeFlows, setActiveFlows] = useState<NetworkFlowRecord[]>([]);
  const [activeViewTab, setActiveViewTab] = useState<'packets' | 'flows' | 'alerts'>('packets');
  const [detectionAlerts, setDetectionAlerts] = useState<DetectionEventRecord[]>([]);
  const [detectionStats, setDetectionStats] = useState<DetectionStatsRecord | null>(null);
  const [alertFilter, setAlertFilter] = useState<string>('all');
  const [actionError, setActionError] = useState<string | null>(null);

  // Filter & Control
  const [streamFilter, setStreamFilter] = useState<'all' | 'tcp' | 'udp' | 'dns' | 'tls' | 'icmp'>('all');
  const [isAutoScroll, setIsAutoScroll] = useState<boolean>(true);

  // Real-time Traffic Throughput History
  const [throughputSeries, setThroughputSeries] = useState<
    { time: string; pps: number; kbps: number }[]
  >([
    { time: '00:00:00', pps: 0, kbps: 0 },
    { time: '00:00:02', pps: 0, kbps: 0 },
    { time: '00:00:04', pps: 0, kbps: 0 },
  ]);

  // Load host interfaces dynamically with priority selection
  const loadInterfaces = async (forceRefresh: boolean = false) => {
    setIsLoadingInterfaces(true);
    setInterfaceError(null);
    try {
      const res = await fetchNetworkInterfaces();
      if (res.isBackend && res.interfaces.length > 0) {
        setInterfaces(res.interfaces);
        setDriverDiag(res.diagnostics);
        setInterfaceError(null);

        // Pre-select interface:
        // Priority 1: VMware VMnet1 (Kali subnet: 192.168.227.x)
        // Priority 2: Currently selected interface if still present
        // Priority 3: First active UP interface (non-loopback)
        // Priority 4: First active UP interface
        // Priority 5: First available interface
        setSelectedInterface((current) => {
          if (current && res.interfaces.some((i) => i.name === current)) {
            return current;
          }
          const vmnet1 = res.interfaces.find(
            (i) =>
              i.name.toLowerCase().includes('vmnet1') ||
              i.description.toLowerCase().includes('vmnet1') ||
              i.ipv4_addresses.some((ip) => ip.startsWith('192.168.227.'))
          );
          if (vmnet1) return vmnet1.name;

          const activeNonLoopback = res.interfaces.find((i) => i.is_up && !i.is_loopback);
          if (activeNonLoopback) return activeNonLoopback.name;

          const anyUp = res.interfaces.find((i) => i.is_up);
          if (anyUp) return anyUp.name;

          return res.interfaces[0]?.name || '';
        });
      } else {
        if (res.error) {
          setInterfaceError(res.error);
        } else if (res.interfaces.length === 0) {
          setInterfaceError('No network interfaces detected on host system.');
        }
      }
    } catch (err: any) {
      setInterfaceError(err.message || 'Failed to communicate with network interface discovery service.');
    } finally {
      setIsLoadingInterfaces(false);
    }
  };

  // Load interfaces on mount
  useEffect(() => {
    loadInterfaces();
  }, []);

  // Real-time WebSocket Telemetry Stream (Packets, Flows, Alerts, Metrics)
  useEffect(() => {
    const unsubscribe = wsTelemetry.subscribe((msg: any) => {
      if (msg.type === 'capture_status') {
        if (msg.status) {
          setCaptureStatus(msg.status);
        } else if (msg.state) {
          setCaptureStatus((prev) => prev ? { ...prev, state: msg.state } : null);
        }
      } else if (msg.type === 'packet') {
        const pkt = msg.data || msg.packet;
        if (pkt) {
          setRecentPackets((prev) => [pkt, ...prev.slice(0, 49)]);
        }
      } else if (msg.type === 'flow' || msg.type === 'flow_update') {
        const flow = msg.data || msg.flow;
        if (flow) {
          setActiveFlows((prev) => {
            const filtered = prev.filter((f) => f.id !== flow.id);
            return [flow, ...filtered.slice(0, 49)];
          });
        }
      } else if (msg.type === 'alert' || msg.type === 'detection_event') {
        const alertItem = msg.event || msg.alert || msg.data;
        if (alertItem) {
          setDetectionAlerts((prev) => [alertItem, ...prev.slice(0, 49)]);
        }
      } else if (msg.type === 'monitoring_metrics' && msg.data) {
        const now = new Date();
        const timeStr = now.toTimeString().slice(0, 8);
        setThroughputSeries((prev) => [
          ...prev.slice(1),
          {
            time: timeStr,
            pps: msg.data.pps || 0,
            kbps: Math.round(((msg.data.bps || 0) * 8) / 1024),
          },
        ]);
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Poll status & recent packets when running or paused (dual-channel fallback)
  useEffect(() => {
    let isMounted = true;

    async function pollTelemetry() {
      const status = await fetchCaptureStatus();
      if (!isMounted) return;

      if (status) {
        setCaptureStatus(status);

        // Update throughput chart
        const now = new Date();
        const timeStr = now.toTimeString().slice(0, 8);
        setThroughputSeries((prev) => {
          const next = [
            ...prev.slice(1),
            {
              time: timeStr,
              pps: status.packets_per_second,
              kbps: Math.round((status.bytes_per_second * 8) / 1024),
            },
          ];
          return next;
        });
      }

      const packets = await fetchRecentPackets(50);
      if (isMounted && packets) {
        setRecentPackets(packets);
      }

      const flows = await fetchActiveFlows(50);
      if (isMounted && flows) {
        setActiveFlows(flows);
      }

      const eventsRes = await fetchDetectionEvents({ pageSize: 50 });
      if (isMounted && eventsRes.items) {
        setDetectionAlerts(eventsRes.items);
      }

      const detStats = await fetchDetectionStats();
      if (isMounted && detStats) {
        setDetectionStats(detStats);
      }
    }

    pollTelemetry();
    const timer = setInterval(pollTelemetry, 1500);
    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, []);

  // Lifecycle action handlers
  const handleStartCapture = async () => {
    setActionError(null);
    if (!selectedInterface) {
      setActionError('Please select a network interface before starting capture.');
      return;
    }
    const res = await startCapture(selectedInterface);
    if (res.success && res.status) {
      setCaptureStatus(res.status);
      onStartMonitoring();
    } else {
      setActionError(res.error || 'Failed to start packet capture engine.');
    }
  };

  const handlePauseCapture = async () => {
    setActionError(null);
    const res = await pauseCapture();
    if (res.success && res.status) {
      setCaptureStatus(res.status);
    } else {
      setActionError(res.error || 'Failed to pause capture.');
    }
  };

  const handleResumeCapture = async () => {
    setActionError(null);
    const res = await resumeCapture();
    if (res.success && res.status) {
      setCaptureStatus(res.status);
    } else {
      setActionError(res.error || 'Failed to resume capture.');
    }
  };

  const handleStopCapture = async () => {
    setActionError(null);
    const res = await stopCapture();
    if (res.success && res.status) {
      setCaptureStatus(res.status);
      onStopMonitoring();
    } else {
      setActionError(res.error || 'Failed to stop capture.');
    }
  };

  const isCapturing = captureStatus?.state === 'RUNNING';
  const isPaused = captureStatus?.state === 'PAUSED';

  // Filter packets
  const filteredPackets = recentPackets.filter((p) => {
    if (streamFilter === 'all') return true;
    return p.protocol.toLowerCase() === streamFilter.toLowerCase();
  });

  // Calculate protocol percentages
  const dist = captureStatus?.protocol_distribution || {
    tcp: 0,
    udp: 0,
    icmp: 0,
    dns: 0,
    http: 0,
    tls: 0,
    other: 0,
  };
  const totalAnalyzed = captureStatus?.total_packets || 0;
  const getPct = (cnt: number) => (totalAnalyzed > 0 ? Math.round((cnt / totalAnalyzed) * 100) : 0);

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER CONTROL BAR */}
      <div className="soc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-lg border ${
                isCapturing
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : isPaused
                  ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                  : 'bg-slate-700/20 text-slate-400 border-slate-700'
              }`}
            >
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                Live Network Packet Capture & Monitoring Console
                {isCapturing && (
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-mono font-semibold border border-emerald-500/30">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    CAPTURING LIVE
                  </span>
                )}
                {isPaused && (
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-xs font-mono font-semibold border border-amber-500/30">
                    PAUSED
                  </span>
                )}
                {!isCapturing && !isPaused && (
                  <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-xs font-mono border border-slate-700">
                    STOPPED
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Genuine Scapy packet capture, bidirectional flow tracking, and protocol dissection
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls & Interface Selector */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Interface Selector */}
          <div className="flex items-center gap-2 bg-[#0B1220] p-1.5 rounded-lg border border-slate-700">
            <Server className="w-3.5 h-3.5 text-sky-400 ml-1" />
            <span className="text-[11px] font-semibold text-slate-400">Interface:</span>
            <select
              value={selectedInterface}
              onChange={(e) => setSelectedInterface(e.target.value)}
              disabled={isCapturing || isPaused || isLoadingInterfaces}
              className="bg-transparent text-xs font-mono text-slate-200 focus:outline-none disabled:opacity-60 cursor-pointer min-w-[220px]"
            >
              {isLoadingInterfaces && (
                <option value="" disabled className="bg-[#0F172A] text-slate-400">
                  Scanning host interfaces...
                </option>
              )}
              {!isLoadingInterfaces && interfaces.length === 0 && (
                <option value="" disabled className="bg-[#0F172A] text-rose-400">
                  Discovery failed (Click Refresh)
                </option>
              )}
              {interfaces.map((iface) => (
                <option key={iface.id || iface.name} value={iface.name} className="bg-[#0F172A] text-slate-200">
                  {iface.name} {iface.ipv4_addresses[0] ? `(${iface.ipv4_addresses[0]})` : ''}{' '}
                  {iface.is_up ? '• UP' : '• DOWN'}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => loadInterfaces(true)}
              disabled={isCapturing || isPaused || isLoadingInterfaces}
              title="Refresh network interfaces"
              className="p-1 rounded text-slate-400 hover:text-sky-400 hover:bg-slate-800 disabled:opacity-40 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingInterfaces ? 'animate-spin text-sky-400' : ''}`} />
            </button>
          </div>

          {/* Lifecycle Action Buttons */}
          {!isCapturing && !isPaused && (
            <button
              onClick={handleStartCapture}
              className="px-4 py-2 rounded-lg bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 border border-emerald-500/50 text-xs font-bold flex items-center gap-2 shadow-lg shadow-emerald-950/40 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Start Capture
            </button>
          )}

          {isCapturing && (
            <>
              <button
                onClick={handlePauseCapture}
                className="px-3 py-2 rounded-lg bg-amber-600/20 text-amber-300 hover:bg-amber-600/30 border border-amber-500/50 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Pause className="w-3.5 h-3.5 fill-current" />
                Pause
              </button>
              <button
                onClick={handleStopCapture}
                className="px-4 py-2 rounded-lg bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 border border-rose-500/50 text-xs font-bold flex items-center gap-2 shadow-lg shadow-rose-950/40 transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop Capture
              </button>
            </>
          )}

          {isPaused && (
            <>
              <button
                onClick={handleResumeCapture}
                className="px-3 py-2 rounded-lg bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 border border-emerald-500/50 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Resume
              </button>
              <button
                onClick={handleStopCapture}
                className="px-4 py-2 rounded-lg bg-rose-600/20 text-rose-300 hover:bg-rose-600/30 border border-rose-500/50 text-xs font-bold flex items-center gap-2 shadow-lg shadow-rose-950/40 transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop Capture
              </button>
            </>
          )}
        </div>
      </div>

      {/* DRIVER & PERMISSION DIAGNOSTICS WARNING BANNER */}
      {driverDiag && !driverDiag.has_capture_permission && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-start justify-between gap-4 text-xs text-amber-200">
          <div className="flex items-start gap-3 flex-1 min-w-[260px]">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-amber-300">
                Packet Capture Driver & Permission Notice (Simulation Mode Available):
              </div>
              <div>{driverDiag.status_summary}</div>
              {driverDiag.remediation_steps && (
                <pre className="mt-2 p-2 rounded bg-black/40 text-[11px] font-mono text-amber-100 whitespace-pre-wrap">
                  {driverDiag.remediation_steps}
                </pre>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onTriggerAttackSimulation('Port Scanning Recon')}
              className="px-3.5 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 text-xs font-bold flex items-center gap-2 transition-colors"
            >
              <Zap className="w-3.5 h-3.5 text-amber-300" />
              Run Demo Port Scan Simulation
            </button>
            <button
              type="button"
              onClick={() => onTriggerAttackSimulation('DDoS Volumetric UDP Flood')}
              className="px-3.5 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 text-xs font-bold flex items-center gap-2 transition-colors"
            >
              <Flame className="w-3.5 h-3.5 text-rose-300" />
              Run Demo SYN Flood Simulation
            </button>
          </div>
        </div>
      )}

      {/* INTERFACE DISCOVERY ERROR BANNER */}
      {interfaceError && (
        <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-between text-xs text-rose-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{interfaceError}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => loadInterfaces(true)}
              className="px-2.5 py-1 rounded bg-rose-600/30 hover:bg-rose-600/50 border border-rose-500/40 text-xs font-semibold text-rose-200 flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              Retry Discovery
            </button>
            <button onClick={() => setInterfaceError(null)} className="text-slate-400 hover:text-slate-200">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ERROR BANNER */}
      {actionError && (
        <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-between text-xs text-rose-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400" />
            <span>{actionError}</span>
          </div>
          <button onClick={() => setActionError(null)} className="text-slate-400 hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* REAL TELEMETRY METRIC STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Total Captured Packets
          </span>
          <div className="text-2xl font-bold font-mono text-slate-100 my-1">
            {(captureStatus?.total_packets || 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-emerald-400 font-mono flex items-center gap-1">
            <Zap className="w-3.5 h-3.5" />
            <span>{captureStatus?.packets_per_second || 0} pkts/sec</span>
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Total Bytes Transferred
          </span>
          <div className="text-2xl font-bold font-mono text-sky-400 my-1">
            {((captureStatus?.total_bytes || 0) / 1024).toFixed(1)} KB
          </div>
          <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1">
            <Activity className="w-3.5 h-3.5 text-sky-400" />
            <span>{((captureStatus?.bytes_per_second || 0) / 1024).toFixed(1)} KB/s</span>
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Active Bidirectional Flows
          </span>
          <div className="text-2xl font-bold font-mono text-amber-400 my-1">
            {captureStatus?.active_flows_count || 0}
          </div>
          <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            <span>5-tuple stateful sessions</span>
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Capture Session Uptime
          </span>
          <div className="text-2xl font-bold font-mono text-purple-400 my-1">
            {Math.floor((captureStatus?.uptime_seconds || 0) / 60)}m{' '}
            {Math.floor((captureStatus?.uptime_seconds || 0) % 60)}s
          </div>
          <div className="text-[11px] text-slate-400 font-mono">
            Dropped packets: {captureStatus?.dropped_packets || 0}
          </div>
        </div>
      </div>

      {/* THROUGHPUT CHART & PROTOCOL DISTRIBUTION */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Real-time throughput area chart */}
        <div className="lg:col-span-2 soc-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                Live Network Throughput
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-time packet rate and bandwidth consumption on {selectedInterface || 'selected interface'}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
              <span
                className={`w-2 h-2 rounded-full ${
                  isCapturing ? 'bg-emerald-400 animate-ping' : 'bg-slate-600'
                }`}
              />
              <span>{isCapturing ? 'Capturing' : isPaused ? 'Paused' : 'Idle'}</span>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={throughputSeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="livePps" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00D6A0" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#00D6A0" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="#475569" fontSize={11} fontFamily="JetBrains Mono" />
                <YAxis stroke="#475569" fontSize={11} fontFamily="JetBrains Mono" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                />
                <Area type="monotone" dataKey="pps" name="Packets / Sec" stroke="#00D6A0" strokeWidth={2} fill="url(#livePps)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Real Protocol Breakdown */}
        <div className="soc-card p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Live Protocol Distribution
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">Dissected packet distribution by Layer 4/7 protocol</p>
          </div>

          <div className="space-y-3.5 my-3">
            {[
              { name: 'TCP', count: dist.tcp, pct: getPct(dist.tcp), color: '#38BDF8' },
              { name: 'UDP', count: dist.udp, pct: getPct(dist.udp), color: '#00D6A0' },
              { name: 'DNS', count: dist.dns, pct: getPct(dist.dns), color: '#F59E0B' },
              { name: 'TLS', count: dist.tls, pct: getPct(dist.tls), color: '#8B5CF6' },
              { name: 'HTTP', count: dist.http, pct: getPct(dist.http), color: '#A855F7' },
              { name: 'ICMP', count: dist.icmp, pct: getPct(dist.icmp), color: '#EC4899' },
            ].map((p) => (
              <div key={p.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-300 font-semibold">
                    {p.name} ({p.count})
                  </span>
                  <span className="text-slate-400">{p.pct}%</span>
                </div>
                <div className="w-full bg-slate-800 rounded-full h-1.5">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${p.pct}%`, backgroundColor: p.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="p-2.5 rounded-lg bg-[#0B1220] border border-slate-800 text-[11px] text-slate-400 flex items-center justify-between font-mono">
            <span>Sensor Status: {captureStatus?.state || 'STOPPED'}</span>
            <span className="text-emerald-400">{totalAnalyzed} Dissected</span>
          </div>
        </div>
      </div>

      {/* REAL RECENT PACKETS & ACTIVE FLOWS DATA TABLES */}
      <div className="soc-card overflow-hidden">
        <div className="p-4 border-b border-slate-800 bg-[#0F172A] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setActiveViewTab('packets')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                activeViewTab === 'packets'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Recent Packets ({recentPackets.length})
            </button>
            <button
              onClick={() => setActiveViewTab('flows')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                activeViewTab === 'flows'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Active Bidirectional Flows ({activeFlows.length})
            </button>
            <button
              onClick={() => setActiveViewTab('alerts')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 ${
                activeViewTab === 'alerts'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              <span>Detection Alerts ({detectionAlerts.length})</span>
              {detectionAlerts.filter((a) => a.severity === 'CRITICAL' || a.severity === 'HIGH').length > 0 && (
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              )}
            </button>
          </div>

          {/* Filter Pills for Packets */}
          {activeViewTab === 'packets' && (
            <div className="flex items-center gap-1.5">
              {(['all', 'tcp', 'udp', 'dns', 'tls', 'icmp'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setStreamFilter(f)}
                  className={`px-2.5 py-1 rounded text-xs font-mono uppercase transition-colors ${
                    streamFilter === f
                      ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
                      : 'text-slate-400 hover:text-slate-300 bg-slate-800/40'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}

          {/* Filter Pills for Alerts */}
          {activeViewTab === 'alerts' && (
            <div className="flex items-center gap-1.5">
              {(['all', 'port_scan', 'dos', 'distributed_traffic', 'brute_force', 'suspicious_traffic', 'protocol_anomaly'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setAlertFilter(f)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono capitalize transition-colors ${
                    alertFilter === f
                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                      : 'text-slate-400 hover:text-slate-300 bg-slate-800/40'
                  }`}
                >
                  {f.replace('_', ' ')}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Tab 1: Recent Packets Table */}
        {activeViewTab === 'packets' && (
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-[#0B1220] text-slate-400 uppercase text-[10px] tracking-wider sticky top-0 z-10 border-b border-slate-800">
                <tr>
                  <th className="p-3">Time</th>
                  <th className="p-3">Direction</th>
                  <th className="p-3">Source</th>
                  <th className="p-3">Destination</th>
                  <th className="p-3">Protocol</th>
                  <th className="p-3">Length</th>
                  <th className="p-3">Dissected Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {filteredPackets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500 font-sans">
                      {isCapturing
                        ? 'Listening for packets on selected interface...'
                        : 'No packets in buffer. Click "Start Capture" to begin monitoring.'}
                    </td>
                  </tr>
                ) : (
                  filteredPackets.map((pkt) => (
                    <tr key={pkt.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="p-3 text-slate-400 whitespace-nowrap">
                        {pkt.timestamp.slice(11, 23)}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            pkt.direction === 'INGRESS'
                              ? 'bg-sky-500/10 text-sky-400 border border-sky-500/20'
                              : pkt.direction === 'EGRESS'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'bg-slate-700/20 text-slate-400'
                          }`}
                        >
                          {pkt.direction}
                        </span>
                      </td>
                      <td className="p-3 text-slate-200 whitespace-nowrap">
                        {pkt.source_ip}{pkt.source_port ? `:${pkt.source_port}` : ''}
                      </td>
                      <td className="p-3 text-slate-200 whitespace-nowrap">
                        {pkt.dest_ip}{pkt.dest_port ? `:${pkt.dest_port}` : ''}
                      </td>
                      <td className="p-3 font-bold text-sky-400 whitespace-nowrap">
                        {pkt.protocol}
                      </td>
                      <td className="p-3 text-slate-400">{pkt.length} B</td>
                      <td className="p-3 text-slate-300 max-w-xs truncate" title={pkt.summary}>
                        {pkt.dns_query && <span className="text-amber-400 font-semibold">[DNS: {pkt.dns_query}] </span>}
                        {pkt.tls_sni && <span className="text-purple-400 font-semibold">[SNI: {pkt.tls_sni}] </span>}
                        {pkt.http_method && <span className="text-emerald-400 font-semibold">[{pkt.http_method} {pkt.http_path}] </span>}
                        {pkt.tcp_flags && <span className="text-slate-400">Flags: {pkt.tcp_flags} </span>}
                        {!pkt.dns_query && !pkt.tls_sni && !pkt.http_method && pkt.summary}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Active Flows Table */}
        {activeViewTab === 'flows' && (
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-[#0B1220] text-slate-400 uppercase text-[10px] tracking-wider sticky top-0 z-10 border-b border-slate-800">
                <tr>
                  <th className="p-3">Flow ID</th>
                  <th className="p-3">Initiator (Source)</th>
                  <th className="p-3">Responder (Dest)</th>
                  <th className="p-3">Proto</th>
                  <th className="p-3">State</th>
                  <th className="p-3">Packets (In / Out)</th>
                  <th className="p-3">Bytes (In / Out)</th>
                  <th className="p-3">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {activeFlows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-500 font-sans">
                      No active network flows tracked.
                    </td>
                  </tr>
                ) : (
                  activeFlows.map((flow) => (
                    <tr key={flow.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="p-3 text-sky-400 font-bold">{flow.id}</td>
                      <td className="p-3 text-slate-200">
                        {flow.source_ip}:{flow.source_port}
                      </td>
                      <td className="p-3 text-slate-200">
                        {flow.dest_ip}:{flow.dest_port}
                      </td>
                      <td className="p-3 font-bold text-amber-400">{flow.protocol}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                          {flow.state}
                        </span>
                      </td>
                      <td className="p-3 text-slate-300">
                        {flow.packets_in} / {flow.packets_out}
                      </td>
                      <td className="p-3 text-slate-400">
                        {(flow.bytes_in / 1024).toFixed(1)}K / {(flow.bytes_out / 1024).toFixed(1)}K
                      </td>
                      <td className="p-3 text-slate-400">{flow.duration_seconds}s</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        {/* Tab 3: Real-Time Detection Alerts Table (Stage 3) */}
        {activeViewTab === 'alerts' && (
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-[#0B1220] text-slate-400 uppercase text-[10px] tracking-wider sticky top-0 z-10 border-b border-slate-800">
                <tr>
                  <th className="p-3">Severity</th>
                  <th className="p-3">Time</th>
                  <th className="p-3">Rule & Category</th>
                  <th className="p-3">Source → Destination</th>
                  <th className="p-3">Protocol</th>
                  <th className="p-3">Evidence / Observed Features</th>
                  <th className="p-3">Status / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {detectionAlerts.filter(
                  (a) => alertFilter === 'all' || a.detection_type === alertFilter
                ).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500 font-sans">
                      {isCapturing
                        ? 'No active intrusion detection alerts observed on current traffic.'
                        : 'No detection alerts recorded. Start packet capture to evaluate traffic against detection rules.'}
                    </td>
                  </tr>
                ) : (
                  detectionAlerts
                    .filter((a) => alertFilter === 'all' || a.detection_type === alertFilter)
                    .map((alert) => (
                      <tr key={alert.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="p-3 whitespace-nowrap">
                          <SeverityBadge severity={alert.severity.toLowerCase() as any} />
                        </td>
                        <td className="p-3 text-slate-400 whitespace-nowrap">
                          {alert.timestamp.slice(11, 19)}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="font-bold text-slate-200">{alert.rule_id}</div>
                          <span className="text-[10px] text-amber-400 uppercase">
                            {alert.detection_type.replace('_', ' ')}
                          </span>
                          {alert.mitre_id && (
                            <span className="ml-1.5 px-1.5 py-0.2 rounded bg-slate-800 text-[9px] text-slate-400 font-mono">
                              {alert.mitre_id}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-slate-200 whitespace-nowrap">
                          <span className="text-sky-300">{alert.source_ip}</span>
                          {alert.source_port ? `:${alert.source_port}` : ''}
                          <span className="text-slate-500 mx-1">→</span>
                          <span className="text-rose-300">{alert.destination_ip}</span>
                          {alert.destination_port ? `:${alert.destination_port}` : ''}
                        </td>
                        <td className="p-3 font-bold text-amber-400">{alert.protocol}</td>
                        <td className="p-3 max-w-sm truncate text-slate-300" title={alert.description}>
                          <span className="text-slate-100 font-medium">{alert.description}</span>
                          {alert.evidence_references && alert.evidence_references.length > 0 && (
                            <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                              Evidence: {alert.evidence_references.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                alert.detection_status === 'ACTIVE'
                                  ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                  : alert.detection_status === 'ACKNOWLEDGED'
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              }`}
                            >
                              {alert.detection_status}
                            </span>
                            {alert.detection_status === 'ACTIVE' && (
                              <button
                                onClick={async () => {
                                  await updateDetectionEventStatus(alert.id, 'ACKNOWLEDGED');
                                  setDetectionAlerts((prev) =>
                                    prev.map((a) =>
                                      a.id === alert.id ? { ...a, detection_status: 'ACKNOWLEDGED' } : a
                                    )
                                  );
                                }}
                                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 border border-slate-700 transition-colors"
                              >
                                Acknowledge
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
export default LiveMonitoringView;
