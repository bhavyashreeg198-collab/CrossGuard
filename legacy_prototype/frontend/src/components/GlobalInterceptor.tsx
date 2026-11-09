import { useState, useEffect } from 'react';
import { ShieldAlert, AlertOctagon, Check, X } from 'lucide-react';
import { format } from 'date-fns';

const GlobalInterceptor = () => {
  const [activeThreat, setActiveThreat] = useState<any>(null);

  useEffect(() => {
    // Poll the backend every 2 seconds for high risk events
    const checkThreats = async () => {
      if (activeThreat) return; // Don't fetch if already displaying one
      
      try {
        const res = await fetch('http://127.0.0.1:8000/api/events');
        const data = await res.json();
        
        // Find first open event with risk > 25
        const threat = data.events.find((e: any) => e.status === 'OPEN' && e.risk > 25);
        if (threat) {
          setActiveThreat(threat);
          // Simulate Desktop Notification
          if (Notification.permission === 'granted') {
            new Notification('CROSSGUARD Alert', {
              body: `High Risk Event Detected! ${threat.event_type} from ${threat.source_ip}`,
              icon: '/favicon.svg'
            });
          }
        }
      } catch (err) {
        console.error('Interceptor failed to connect to backend.');
      }
    };

    // Request Notification permission
    if (Notification.permission === 'default') {
      Notification.requestPermission();
    }

    const interval = setInterval(checkThreats, 2000);
    return () => clearInterval(interval);
  }, [activeThreat]);

  const handleAction = async (action: 'ALLOWED' | 'BLOCKED') => {
    if (!activeThreat) return;
    try {
      await fetch(`http://127.0.0.1:8000/api/events/${activeThreat.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: action })
      });
      setActiveThreat(null);
    } catch (err) {
      console.error(err);
      setActiveThreat(null); // Dismiss anyway on error for demo
    }
  };

  if (!activeThreat) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(11, 18, 32, 0.95)',
      zIndex: 9999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backdropFilter: 'blur(10px)'
    }}>
      <div className="card" style={{ width: '600px', border: '1px solid var(--color-status-critical)', boxShadow: '0 0 40px rgba(240, 82, 82, 0.2)' }}>
        <div style={{ backgroundColor: 'rgba(240, 82, 82, 0.1)', padding: '24px', borderBottom: '1px solid rgba(240, 82, 82, 0.2)', display: 'flex', alignItems: 'center', gap: '16px' }}>
          <AlertOctagon size={40} className="text-critical animate-pulse" />
          <div>
            <h2 className="text-critical text-2xl font-bold m-0">THREAT INTERCEPTED</h2>
            <p style={{ color: 'var(--color-text-primary)' }}>Inline protection paused traffic for review.</p>
          </div>
        </div>
        
        <div style={{ padding: '24px' }} className="flex flex-col gap-4">
          <div className="flex justify-between items-center bg-surface p-3 rounded">
            <span className="text-muted">Event ID:</span>
            <span className="font-mono">EVT-{activeThreat.id}</span>
          </div>
          
          <div className="flex justify-between items-center bg-surface p-3 rounded">
            <span className="text-muted">Timestamp:</span>
            <span>{format(new Date(activeThreat.timestamp), 'HH:mm:ss dd-MMM-yyyy')}</span>
          </div>

          <div className="flex justify-between items-center bg-surface p-3 rounded">
            <span className="text-muted">Threat Type:</span>
            <span className="font-bold text-critical">{activeThreat.event_type}</span>
          </div>

          <div className="flex justify-between items-center bg-surface p-3 rounded">
            <span className="text-muted">Source IP:</span>
            <span className="font-mono text-warning">{activeThreat.source_ip}</span>
          </div>

          <div className="flex justify-between items-center bg-surface p-3 rounded">
            <span className="text-muted">Destination IP:</span>
            <span className="font-mono">{activeThreat.destination_ip}</span>
          </div>

          <div className="flex justify-between items-center bg-surface p-3 rounded">
            <span className="text-muted">Risk Score:</span>
            <span className="font-bold" style={{ fontSize: '1.25rem', color: 'var(--color-status-critical)' }}>{activeThreat.risk} / 100</span>
          </div>

          <p className="text-muted mt-2" style={{ fontSize: '0.9rem' }}>
            {activeThreat.description}
          </p>

          <p className="text-info mt-2" style={{ fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldAlert size={16} />
            An email alert has been dispatched to the administrator.
          </p>

          <div className="flex gap-4 mt-6">
            <button className="btn btn-danger w-full py-3" onClick={() => handleAction('BLOCKED')}>
              <X size={18} /> BLOCK CONNECTION
            </button>
            <button className="btn btn-secondary w-full py-3" onClick={() => handleAction('ALLOWED')}>
              <Check size={18} /> ALLOW CONNECTION
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GlobalInterceptor;
