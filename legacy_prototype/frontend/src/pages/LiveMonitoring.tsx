import { useState, useEffect } from 'react';
import { Play, Square, ArrowUpRight, ArrowDownRight, Activity } from 'lucide-react';
import { format } from 'date-fns';

const LiveMonitoring = () => {
  const [isMonitoring, setIsMonitoring] = useState(false);
  const [packets, setPackets] = useState<any[]>([]);
  const [stats, setStats] = useState({ in: 0, out: 0, total: 0 });

  useEffect(() => {
    let interval: any;
    if (isMonitoring) {
      interval = setInterval(() => {
        const newPacket = {
          id: Math.random().toString(36).substring(7),
          time: new Date(),
          src: `192.168.1.${Math.floor(Math.random() * 255)}`,
          dst: `10.0.0.${Math.floor(Math.random() * 255)}`,
          protocol: ['TCP', 'UDP', 'HTTP', 'DNS'][Math.floor(Math.random() * 4)],
          length: Math.floor(Math.random() * 1500) + 64,
          info: 'Standard connection packet'
        };
        
        setPackets(prev => [newPacket, ...prev].slice(0, 50));
        setStats(prev => ({
          in: prev.in + Math.floor(Math.random() * 50),
          out: prev.out + Math.floor(Math.random() * 30),
          total: prev.total + 1
        }));
      }, 500);
    }
    return () => clearInterval(interval);
  }, [isMonitoring]);

  return (
    <div className="page-container">
      <div className="page-header flex justify-between items-end">
        <div>
          <h1 className="page-title">Live Network Monitoring</h1>
          <p className="page-subtitle">Real-time packet capture and protocol analysis.</p>
        </div>
        <div className="flex gap-4">
          <select className="search-bar" style={{ width: '200px' }}>
            <option>eth0 (Primary)</option>
            <option>wlan0 (Wireless)</option>
            <option>lo (Loopback)</option>
          </select>
          <button 
            className={`btn ${isMonitoring ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => setIsMonitoring(!isMonitoring)}
          >
            {isMonitoring ? <><Square size={16} /> Stop Capture</> : <><Play size={16} /> Start Monitoring</>}
          </button>
        </div>
      </div>

      <div className="dashboard-grid">
        <div className="card" style={{ gridColumn: 'span 4' }}>
          <div className="card-header"><h3 className="card-title">Packet Statistics</h3></div>
          <div className="flex flex-col gap-4">
            <div className="flex justify-between items-center">
              <span className="text-muted">Total Captured</span>
              <span style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>{stats.total.toLocaleString()}</span>
            </div>
            <div className="flex justify-between items-center text-success">
              <span className="flex items-center gap-2"><ArrowDownRight size={16} /> Ingress Rate</span>
              <span>{stats.in} pkt/s</span>
            </div>
            <div className="flex justify-between items-center text-info">
              <span className="flex items-center gap-2"><ArrowUpRight size={16} /> Egress Rate</span>
              <span>{stats.out} pkt/s</span>
            </div>
          </div>
        </div>

        <div className="card" style={{ gridColumn: 'span 8', minHeight: '150px' }}>
           <div className="card-header"><h3 className="card-title">Live Traffic Feed</h3></div>
           <div style={{ height: '60px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
             {isMonitoring ? (
               <div className="flex items-center gap-2 text-accent-primary">
                 <Activity className="animate-pulse" size={24} />
                 <span>Actively sniffing interface eth0...</span>
               </div>
             ) : (
               <div className="text-muted">Monitoring paused.</div>
             )}
           </div>
        </div>
      </div>

      <div className="card mt-4">
        <div className="card-header">
          <h3 className="card-title">Packet Stream</h3>
        </div>
        <div className="table-container" style={{ maxHeight: '500px', overflowY: 'auto' }}>
          <table className="data-table">
            <thead style={{ position: 'sticky', top: 0, backgroundColor: 'var(--color-bg-card)', zIndex: 10 }}>
              <tr>
                <th>Time</th>
                <th>Source</th>
                <th>Destination</th>
                <th>Protocol</th>
                <th>Length</th>
                <th>Info</th>
              </tr>
            </thead>
            <tbody>
              {packets.map((pkt: any) => (
                <tr key={pkt.id}>
                  <td className="text-muted">{format(pkt.time, 'HH:mm:ss.SSS')}</td>
                  <td style={{ fontFamily: 'monospace' }}>{pkt.src}</td>
                  <td style={{ fontFamily: 'monospace' }}>{pkt.dst}</td>
                  <td>
                    <span style={{ 
                      backgroundColor: 'var(--color-bg-surface)', 
                      padding: '2px 8px', 
                      borderRadius: '4px',
                      color: pkt.protocol === 'TCP' ? 'var(--color-status-info)' : 
                             pkt.protocol === 'HTTP' ? 'var(--color-status-success)' : 'inherit'
                    }}>
                      {pkt.protocol}
                    </span>
                  </td>
                  <td>{pkt.length}</td>
                  <td className="text-muted">{pkt.info}</td>
                </tr>
              ))}
              {packets.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '40px' }} className="text-muted">
                    No packets captured yet. Start monitoring to begin.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default LiveMonitoring;
