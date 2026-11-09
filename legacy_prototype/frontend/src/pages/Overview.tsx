import { useState, useEffect } from 'react';
import { 
  ShieldAlert, Activity, Network, Target, BrainCircuit, Server,
  ArrowUpRight, ArrowDownRight, ChevronRight, AlertTriangle
} from 'lucide-react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar, ScatterChart, Scatter, ZAxis
} from 'recharts';
import { format } from 'date-fns';

// --- Components ---
const KPICard = ({ title, value, trend, trendValue, icon: Icon, color }: any) => (
  <div className="card kpi-card" style={{ gridColumn: 'span 2' }}>
    <div className="card-header" style={{ marginBottom: '8px' }}>
      <h3 className="card-title" style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>{title}</h3>
      <div style={{ padding: '8px', backgroundColor: `rgba(${color}, 0.1)`, borderRadius: '8px', color: `rgb(${color})` }}>
        <Icon size={18} />
      </div>
    </div>
    <div className="kpi-value">{value}</div>
    <div className={`kpi-trend ${trend === 'up' ? 'trend-up' : 'trend-down'}`}>
      {trend === 'up' ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}
      <span>{trendValue}</span>
      <span className="text-muted" style={{ marginLeft: '4px', fontWeight: 'normal' }}>vs last hour</span>
    </div>
  </div>
);

const SeverityBadge = ({ severity }: { severity: string }) => {
  const map: Record<string, string> = {
    CRITICAL: 'status-critical',
    HIGH: 'status-high',
    MEDIUM: 'status-medium',
    LOW: 'status-low'
  };
  return <span className={`status-badge ${map[severity] || 'status-low'}`}>{severity}</span>;
};

const Overview = () => {
  const [timeRange, setTimeRange] = useState('1h');
  const [eventsData, setEventsData] = useState<any[]>([]);
  const [storylines, setStorylines] = useState<any[]>([]);
  
  // Simulated traffic for the line chart since backend doesn't store throughput
  const [trafficData, setTrafficData] = useState<any[]>(Array.from({ length: 24 }).map((_, i) => ({
    time: `${i}:00`,
    in: Math.floor(Math.random() * 5000) + 1000,
    out: Math.floor(Math.random() * 3000) + 500,
  })));

  useEffect(() => {
    const fetchData = async () => {
      try {
        const evRes = await fetch('http://127.0.0.1:8000/api/events');
        const evData = await evRes.json();
        setEventsData(evData.events || []);

        const stRes = await fetch('http://127.0.0.1:8000/api/stories');
        const stData = await stRes.json();
        setStorylines(stData.stories || []);
      } catch (e) {
        console.error("Failed to fetch dashboard data");
      }
    };

    fetchData();
    const interval = setInterval(() => {
      fetchData();
      // Tick the traffic chart
      setTrafficData(prev => {
        const next = [...prev.slice(1)];
        const last = prev[prev.length - 1];
        let hour = parseInt(last.time.split(':')[0]) + 1;
        if(hour >= 24) hour = 0;
        next.push({ time: `${hour}:00`, in: Math.floor(Math.random() * 5000) + 1000, out: Math.floor(Math.random() * 3000) + 500 });
        return next;
      });
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  // Compute derived stats
  const totalEvents = eventsData.length;
  const activeIncidents = eventsData.filter(e => e.status === 'OPEN').length;
  const criticalThreats = eventsData.filter(e => e.risk >= 75).length;
  
  // Protocol Distribution
  const protoMap: any = {};
  eventsData.forEach(e => {
    protoMap[e.protocol] = (protoMap[e.protocol] || 0) + 1;
  });
  const protocolData = Object.keys(protoMap).map(k => ({ name: k, count: protoMap[k] }));

  // Threat Distribution
  const threatCounts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  eventsData.forEach(e => {
    if (e.severity === 'CRITICAL') threatCounts.Critical++;
    else if (e.severity === 'HIGH') threatCounts.High++;
    else if (e.severity === 'MEDIUM') threatCounts.Medium++;
    else threatCounts.Low++;
  });
  const threatData = [
    { name: 'Critical', value: threatCounts.Critical, color: 'var(--color-status-critical)' },
    { name: 'High', value: threatCounts.High, color: 'var(--color-status-warning)' },
    { name: 'Medium', value: threatCounts.Medium, color: 'var(--color-status-info)' },
    { name: 'Low', value: threatCounts.Low, color: 'var(--color-status-success)' },
  ];

  return (
    <div className="page-container">
      <div className="page-header flex justify-between items-end">
        <div>
          <h1 className="page-title">Security Operations Center</h1>
          <p className="page-subtitle">Real-time overview of network activity and detected threats.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-secondary">Export Report</button>
          <button className="btn btn-primary"><ShieldAlert size={16} /> Incident Response</button>
        </div>
      </div>

      {/* KPIs */}
      <div className="dashboard-grid">
        <KPICard title="Total Events" value={totalEvents.toLocaleString()} trend="up" trendValue="12.5%" icon={Activity} color="56, 189, 248" />
        <KPICard title="Active Incidents" value={activeIncidents} trend="up" trendValue="4.2%" icon={ShieldAlert} color="245, 158, 11" />
        <KPICard title="Critical Threats" value={criticalThreats} trend="down" trendValue="25.0%" icon={Target} color="240, 82, 82" />
        <KPICard title="Monitored Connections" value={(totalEvents * 14).toLocaleString()} trend="up" trendValue="2.1%" icon={Network} color="0, 214, 160" />
        <KPICard title="Anomalies Detected" value={criticalThreats} trend="down" trendValue="1.5%" icon={BrainCircuit} color="168, 85, 247" />
        <KPICard title="System Health" value="99.8%" trend="up" trendValue="0.1%" icon={Server} color="34, 197, 94" />
      </div>

      <div className="dashboard-grid" style={{ gridTemplateRows: '400px' }}>
        {/* Traffic Analytics */}
        <div className="card" style={{ gridColumn: 'span 8', display: 'flex', flexDirection: 'column' }}>
          <div className="card-header flex justify-between items-center">
            <h3 className="card-title">Network Traffic Analytics</h3>
            <div className="flex gap-2">
              {['1h', '6h', '24h', '7d'].map(range => (
                <button 
                  key={range}
                  className={`btn ${timeRange === range ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ padding: '4px 12px', fontSize: '0.8rem' }}
                  onClick={() => setTimeRange(range)}
                >
                  {range.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div style={{ flex: 1, minHeight: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trafficData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="time" stroke="var(--color-text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--color-text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `${val/1000}k`} />
                <RechartsTooltip />
                <Line type="monotone" dataKey="in" stroke="var(--color-accent-secondary)" strokeWidth={2} dot={false} name="Ingress (Mbps)" />
                <Line type="monotone" dataKey="out" stroke="var(--color-accent-primary)" strokeWidth={2} dot={false} name="Egress (Mbps)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Threat Distribution */}
        <div className="card" style={{ gridColumn: 'span 4', display: 'flex', flexDirection: 'column' }}>
          <div className="card-header">
            <h3 className="card-title">Threat Severity Distribution</h3>
          </div>
          <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={threatData} innerRadius={80} outerRadius={110} paddingAngle={5} dataKey="value" stroke="none">
                  {threatData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <RechartsTooltip />
              </PieChart>
            </ResponsiveContainer>
            {/* Center Label */}
            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', textAlign: 'center' }}>
              <div style={{ fontSize: '2rem', fontWeight: 'bold', color: 'var(--color-text-primary)' }}>{totalEvents}</div>
              <div style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary)' }}>Total Threats</div>
            </div>
          </div>
          {/* Legend */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center', marginTop: '16px' }}>
            {threatData.map(item => (
              <div key={item.name} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.875rem' }}>
                <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: item.color }}></div>
                <span style={{ color: 'var(--color-text-secondary)' }}>{item.name}</span>
                <span style={{ fontWeight: 600 }}>{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="dashboard-grid" style={{ gridTemplateRows: '300px' }}>
        {/* Protocol Distribution */}
        <div className="card" style={{ gridColumn: 'span 4', display: 'flex', flexDirection: 'column' }}>
          <div className="card-header">
            <h3 className="card-title">Protocol Distribution</h3>
          </div>
          <div style={{ flex: 1, minHeight: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={protocolData} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
                <XAxis type="number" stroke="var(--color-text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis dataKey="name" type="category" stroke="var(--color-text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                <RechartsTooltip />
                <Bar dataKey="count" fill="var(--color-accent-secondary)" radius={[0, 4, 4, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Threat Activity Timeline */}
        <div className="card" style={{ gridColumn: 'span 8', display: 'flex', flexDirection: 'column' }}>
          <div className="card-header">
            <h3 className="card-title">Threat Activity Timeline</h3>
          </div>
          <div style={{ flex: 1, minHeight: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis type="category" dataKey="timestamp" name="Time" stroke="var(--color-text-muted)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => { try { return format(new Date(v), 'HH:mm'); } catch { return ''; } }} />
                <YAxis type="number" dataKey="risk" name="Risk Score" stroke="var(--color-text-muted)" fontSize={12} tickLine={false} axisLine={false} domain={[0, 100]} />
                <ZAxis type="number" dataKey="risk" range={[50, 400]} />
                <RechartsTooltip cursor={{ strokeDasharray: '3 3' }} formatter={(val: any, name: any) => [val, name]} labelFormatter={(v: any) => { try { return format(new Date(v), 'HH:mm:ss'); } catch { return v; } }} />
                <Scatter name="Events" data={eventsData.slice(0, 50)} fill="var(--color-status-critical)">
                  {eventsData.slice(0, 50).map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.risk > 75 ? 'var(--color-status-critical)' : entry.risk > 40 ? 'var(--color-status-warning)' : 'var(--color-status-success)'} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="dashboard-grid">
        {/* Recent Events Table */}
        <div className="card" style={{ gridColumn: 'span 8' }}>
          <div className="card-header flex justify-between items-center">
            <h3 className="card-title">Recent Security Events</h3>
            <button className="btn btn-secondary">View All</button>
          </div>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Severity</th>
                  <th>Event Type</th>
                  <th>Source IP</th>
                  <th>Destination IP</th>
                  <th>Protocol</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {eventsData.slice(0, 10).map(event => (
                  <tr key={event.id} style={{ cursor: 'pointer' }}>
                    <td style={{ color: 'var(--color-text-secondary)' }}>{format(new Date(event.timestamp), 'HH:mm:ss')}</td>
                    <td><SeverityBadge severity={event.severity} /></td>
                    <td style={{ fontWeight: 500 }}>{event.event_type}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}>{event.source_ip}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}>{event.destination_ip}</td>
                    <td><span style={{ backgroundColor: 'var(--color-bg-surface)', padding: '2px 6px', borderRadius: '4px', fontSize: '0.75rem' }}>{event.protocol}</span></td>
                    <td>
                      <button className="icon-button" title="Investigate"><ChevronRight size={18} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* System & Storylines column */}
        <div style={{ gridColumn: 'span 4', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Attack Storylines */}
          <div className="card" style={{ flex: 1 }}>
            <div className="card-header">
              <h3 className="card-title">Active Attack Storylines</h3>
            </div>
            <div className="flex flex-col gap-4">
              {storylines.slice(0, 3).map((story, i) => (
                <div key={i} style={{ backgroundColor: 'var(--color-bg-surface)', padding: '16px', borderRadius: '8px', border: '1px solid var(--color-border)', cursor: 'pointer', transition: 'border-color var(--transition-fast)' }} className="hover:border-accent-primary">
                  <div className="flex justify-between items-center" style={{ marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <AlertTriangle size={16} className="text-critical" />
                      <span style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>{story.source_ip}</span>
                    </div>
                    <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '12px', backgroundColor: 'rgba(240, 82, 82, 0.1)', color: 'var(--color-status-critical)' }}>
                      Risk: {story.risk}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
                    <span style={{ display: 'inline-block', width: '70px' }}>Target:</span> 
                    <span style={{ fontFamily: 'monospace', color: 'var(--color-text-primary)' }}>Multiple</span>
                  </div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
                    <span style={{ display: 'inline-block', width: '70px' }}>Events:</span> 
                    <span style={{ color: 'var(--color-text-primary)' }}>{story.events.length} correlated events</span>
                  </div>
                </div>
              ))}
              {storylines.length === 0 && (
                <div className="text-muted text-center p-4">No active storylines.</div>
              )}
            </div>
          </div>

          {/* System Health */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">System Health</h3>
            </div>
            <div className="flex flex-col gap-4">
              {[
                { name: 'Packet Capture', status: 'operational' },
                { name: 'Event Processing', status: 'operational' },
                { name: 'AI Engine', status: 'operational' },
                { name: 'Database Status', status: 'operational' }
              ].map(sys => (
                <div key={sys.name} className="flex justify-between items-center">
                  <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.9rem' }}>{sys.name}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <div style={{ 
                      width: '8px', height: '8px', borderRadius: '50%', 
                      backgroundColor: sys.status === 'operational' ? 'var(--color-status-success)' : 'var(--color-status-warning)' 
                    }}></div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--color-text-primary)', textTransform: 'capitalize' }}>{sys.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
      
    </div>
  );
};

export default Overview;
