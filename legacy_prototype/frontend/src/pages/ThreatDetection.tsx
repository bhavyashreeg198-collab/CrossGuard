import { useState } from 'react';
import { Target, Play, Filter, Search } from 'lucide-react';

const ThreatDetection = () => {
  const [searchTerm, setSearchTerm] = useState("");
  
  const rules = [
    { id: 'RUL-001', name: 'DoS/DDoS Anomaly', category: 'Availability', method: 'Rate Limiting', severity: 'CRITICAL', enabled: true, triggers: 142, last: '2 mins ago', desc: 'Detects high-volume traffic from multiple sources.' },
    { id: 'RUL-002', name: 'Port Scan Recon', category: 'Reconnaissance', method: 'Signature/Threshold', severity: 'HIGH', enabled: true, triggers: 89, last: '15 mins ago', desc: 'Repeated connections to different ports.' },
    { id: 'RUL-003', name: 'SSH Brute Force', category: 'Authentication', method: 'Threshold', severity: 'HIGH', enabled: true, triggers: 412, last: '5 mins ago', desc: 'Repeated authentication failures.' },
    { id: 'RUL-004', name: 'SYN Flood', category: 'Availability', method: 'Anomaly', severity: 'CRITICAL', enabled: true, triggers: 0, last: 'Never', desc: 'Unusual TCP SYN activity.' },
    { id: 'RUL-005', name: 'DNS Exfiltration', category: 'Data Exfiltration', method: 'AI-Anomaly', severity: 'HIGH', enabled: true, triggers: 12, last: '1 hour ago', desc: 'Unusual query volume or TXT record payload size.' },
    { id: 'RUL-006', name: 'Suspicious HTTP', category: 'Web Application', method: 'Signature', severity: 'MEDIUM', enabled: true, triggers: 35, last: '45 mins ago', desc: 'Request patterns matching known SQLi/XSS indicators.' },
    { id: 'RUL-007', name: 'Unauthorized Probing', category: 'Access', method: 'Threshold', severity: 'LOW', enabled: false, triggers: 0, last: 'Never', desc: 'Repeated failed unexpected connections.' },
  ];

  const filteredRules = rules.filter(r => r.name.toLowerCase().includes(searchTerm.toLowerCase()) || r.category.toLowerCase().includes(searchTerm.toLowerCase()));

  return (
    <div className="page-container">
      <div className="page-header flex justify-between items-end">
        <div>
          <h1 className="page-title">Threat Detection Engine</h1>
          <p className="page-subtitle">Manage active detection rules, signatures, and AI anomaly thresholds.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-secondary"><Filter size={16} /> Filters</button>
          <button className="btn btn-primary"><Play size={16} /> Enable Engine</button>
        </div>
      </div>

      <div className="dashboard-grid">
        <div className="card" style={{ gridColumn: 'span 12' }}>
          <div className="card-header flex justify-between items-center">
            <h3 className="card-title flex items-center gap-2"><Target size={20} className="text-accent-secondary"/> Detection Rules</h3>
            <div className="search-bar">
              <Search size={16} className="text-muted" />
              <input type="text" placeholder="Search rules..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
            </div>
          </div>
          
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Rule ID</th>
                  <th>Rule Name</th>
                  <th>Category</th>
                  <th>Detection Method</th>
                  <th>Severity</th>
                  <th>Total Triggers</th>
                  <th>Last Triggered</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredRules.map(rule => (
                  <tr key={rule.id}>
                    <td>
                      <div className={`w-3 h-3 rounded-full ${rule.enabled ? 'bg-success' : 'bg-muted'}`} style={{ backgroundColor: rule.enabled ? 'var(--color-status-success)' : 'var(--color-border)' }}></div>
                    </td>
                    <td className="font-mono text-muted">{rule.id}</td>
                    <td className="font-medium">{rule.name}</td>
                    <td>{rule.category}</td>
                    <td><span style={{ backgroundColor: 'rgba(56, 189, 248, 0.1)', color: 'var(--color-status-info)', padding: '2px 8px', borderRadius: '12px', fontSize: '0.75rem' }}>{rule.method}</span></td>
                    <td>
                      <span className={`status-badge ${
                        rule.severity === 'CRITICAL' ? 'status-critical' : 
                        rule.severity === 'HIGH' ? 'status-high' : 
                        rule.severity === 'MEDIUM' ? 'status-medium' : 'status-low'
                      }`}>{rule.severity}</span>
                    </td>
                    <td className="font-bold">{rule.triggers}</td>
                    <td className="text-muted">{rule.last}</td>
                    <td>
                      <button className="btn btn-secondary" style={{ padding: '4px 8px', fontSize: '0.75rem' }}>Edit</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ThreatDetection;
