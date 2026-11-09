import { ShieldAlert, Network, Key, Globe, Search, ArrowRight, ShieldHalf } from 'lucide-react';
import { format } from 'date-fns';

const AttackStories = () => {
  const story = {
    id: 'INC-2039',
    title: 'Multi-Stage Data Exfiltration & Brute Force',
    risk: 94,
    status: 'Investigating',
    source: '185.15.22.11',
    target: '10.0.0.50',
    startTime: new Date(Date.now() - 3600000 * 2), // 2 hours ago
    events: [
      { id: 1, time: new Date(Date.now() - 3600000 * 2), type: 'DNS Anomaly', proto: 'DNS', desc: 'Unusually high number of TXT queries to unknown domains.', icon: Globe, color: 'var(--color-status-warning)' },
      { id: 2, time: new Date(Date.now() - 3600000 * 1.9), type: 'Port Scan', proto: 'TCP', desc: 'Sequential probing of ports 22, 80, 443, 3306 on Target IP.', icon: Network, color: 'var(--color-status-info)' },
      { id: 3, time: new Date(Date.now() - 3600000 * 1.5), type: 'Auth Failures', proto: 'SSH', desc: '450 failed SSH login attempts for user "admin".', icon: Key, color: 'var(--color-status-high)' },
      { id: 4, time: new Date(Date.now() - 3600000 * 0.5), type: 'Suspicious HTTP', proto: 'HTTP', desc: 'Web request containing suspected SQL injection payload.', icon: Search, color: 'var(--color-status-critical)' },
    ]
  };

  return (
    <div className="page-container">
      <div className="page-header flex justify-between items-end">
        <div>
          <h1 className="page-title">Attack Stories & Correlation</h1>
          <p className="page-subtitle">Cross-protocol incident reconstruction and unified timelines.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-secondary">Previous Incident</button>
          <button className="btn btn-secondary">Next Incident</button>
        </div>
      </div>

      <div className="dashboard-grid">
        {/* Incident Summary */}
        <div className="card" style={{ gridColumn: 'span 4' }}>
          <div className="card-header"><h3 className="card-title">Incident Summary</h3></div>
          <div className="flex flex-col gap-6">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <ShieldAlert size={24} className="text-critical" />
                <h2 style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>{story.id}</h2>
              </div>
              <p className="text-primary font-medium">{story.title}</p>
            </div>
            
            <div className="flex flex-col gap-3 p-4 rounded-lg" style={{ backgroundColor: 'var(--color-bg-surface)' }}>
              <div className="flex justify-between items-center">
                <span className="text-muted text-sm">Risk Score</span>
                <span className="text-critical font-bold text-xl">{story.risk}/100</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted text-sm">Status</span>
                <span style={{ backgroundColor: 'rgba(245, 158, 11, 0.2)', color: 'var(--color-status-warning)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 'bold' }}>{story.status}</span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h4 className="text-muted text-sm uppercase tracking-wider mb-2">Attacker Profile</h4>
              <div className="flex justify-between">
                <span className="text-muted">Source IP</span>
                <span className="font-mono text-info">{story.source}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Target IP</span>
                <span className="font-mono text-primary">{story.target}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Duration</span>
                <span className="text-primary">1h 30m</span>
              </div>
            </div>

            <button className="btn btn-primary w-full mt-4"><ShieldHalf size={16} /> Isolate Target IP</button>
          </div>
        </div>

        {/* Timeline Reconstruction */}
        <div className="card" style={{ gridColumn: 'span 8' }}>
          <div className="card-header flex justify-between items-center">
            <h3 className="card-title flex items-center gap-2"><Network size={20} className="text-accent-secondary" /> Attack Sequence Timeline</h3>
            <span className="text-muted text-sm">Correlated based on Source IP & Temporal Proximity</span>
          </div>
          
          <div style={{ padding: '20px 20px 20px 40px', position: 'relative' }}>
            {/* Vertical Line */}
            <div style={{ position: 'absolute', left: '27px', top: '20px', bottom: '20px', width: '2px', backgroundColor: 'var(--color-border)' }}></div>
            
            <div className="flex flex-col gap-8">
              {story.events.map((evt, index) => (
                <div key={evt.id} style={{ position: 'relative' }}>
                  {/* Node */}
                  <div style={{ position: 'absolute', left: '-33px', top: '0px', width: '40px', height: '40px', borderRadius: '50%', backgroundColor: 'var(--color-bg-card)', border: `2px solid ${evt.color}`, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
                    <evt.icon size={20} style={{ color: evt.color }} />
                  </div>
                  
                  {/* Content */}
                  <div style={{ marginLeft: '30px', padding: '16px', backgroundColor: 'var(--color-bg-surface)', borderRadius: '8px', border: '1px solid var(--color-border)' }}>
                    <div className="flex justify-between items-center mb-2">
                      <div className="flex items-center gap-3">
                        <span style={{ backgroundColor: 'var(--color-bg-card)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem', color: evt.color, border: `1px solid ${evt.color}` }}>{evt.proto}</span>
                        <h4 className="font-bold text-primary">{evt.type}</h4>
                      </div>
                      <span className="text-muted text-sm">{format(evt.time, 'HH:mm:ss')}</span>
                    </div>
                    <p className="text-muted text-sm mt-2">{evt.desc}</p>
                    
                    {index < story.events.length - 1 && (
                      <div className="mt-4 flex items-center gap-2 text-xs text-info">
                        <ArrowRight size={12} />
                        <span>Correlated to next event</span>
                      </div>
                    )}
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

export default AttackStories;
