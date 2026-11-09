import { BrowserRouter as Router, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import { 
  ShieldAlert, 
  Activity, 
  Network, 
  Search,
  Bell,
  Clock,
  Menu,
  Target,
  BrainCircuit,
  AlertTriangle,
  FileText,
  ShieldHalf,
  Settings,
  User,
  Shield
} from 'lucide-react';
import Overview from './pages/Overview';
import LiveMonitoring from './pages/LiveMonitoring';
import ThreatDetection from './pages/ThreatDetection';
import AttackStories from './pages/AttackStories';
import AiAnalysis from './pages/AiAnalysis';
import Alerts from './pages/Alerts';
import EventLogs from './pages/EventLogs';
import Investigations from './pages/Investigations';
import Reports from './pages/Reports';
import SettingsPage from './pages/Settings';
import PlaceholderPage from './pages/PlaceholderPage';
import Login from './pages/Login';
import GlobalInterceptor from './components/GlobalInterceptor';
import { useState, useEffect } from 'react';
import { format } from 'date-fns';

function App() {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!isAuthenticated) {
    return <Login onLogin={() => setIsAuthenticated(true)} />;
  }

  return (
    <Router>
      <GlobalInterceptor />
      <div className="app-container">
        {/* Sidebar */}
        <aside className="sidebar">
          <div className="sidebar-header">
            <div className="sidebar-logo">
              <Shield size={24} color="var(--color-accent-primary)" />
              <span>CROSSGUARD</span>
            </div>
          </div>
          
          <nav className="sidebar-nav">
            <NavLink to="/overview" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <Activity size={20} />
              <span>Overview</span>
            </NavLink>
            <NavLink to="/live" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <Network size={20} />
              <span>Live Monitoring</span>
            </NavLink>
            <NavLink to="/traffic" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <Activity size={20} />
              <span>Network Traffic</span>
            </NavLink>
            <NavLink to="/threats" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <Target size={20} />
              <span>Threat Detection</span>
            </NavLink>
            <NavLink to="/stories" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <ShieldAlert size={20} />
              <span>Attack Stories</span>
            </NavLink>
            <NavLink to="/ai" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <BrainCircuit size={20} />
              <span>AI Analysis</span>
            </NavLink>
            <NavLink to="/alerts" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <AlertTriangle size={20} />
              <span>Alerts</span>
            </NavLink>
            <NavLink to="/logs" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <FileText size={20} />
              <span>Event Logs</span>
            </NavLink>
            <NavLink to="/investigations" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <ShieldHalf size={20} />
              <span>Investigations</span>
            </NavLink>
            <NavLink to="/reports" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
              <FileText size={20} />
              <span>Reports</span>
            </NavLink>
          </nav>
          
          <div className="sidebar-footer">
            <NavLink to="/settings" className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`} style={{ width: '100%', padding: '8px 12px', border: 'none' }}>
              <Settings size={20} />
              <span>Settings</span>
            </NavLink>
          </div>
        </aside>

        {/* Main Content */}
        <main className="main-content">
          {/* Top Header */}
          <header className="top-header">
            <div className="header-left">
              <button className="icon-button">
                <Menu size={20} />
              </button>
              <div className="search-bar">
                <Search size={16} color="var(--color-text-muted)" />
                <input type="text" placeholder="Search IP, events, rules..." />
              </div>
            </div>
            
            <div className="header-right">
              <div className="live-indicator">
                <div className="live-dot"></div>
                LIVE
              </div>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
                <Clock size={16} />
                {format(currentTime, 'HH:mm:ss')}
              </div>
              
              <button className="icon-button" style={{ position: 'relative' }}>
                <Bell size={20} />
                <span className="badge">3</span>
              </button>
              
              <div className="user-avatar">
                <User size={20} />
              </div>
            </div>
          </header>

          {/* Page Routing */}
          <Routes>
            <Route path="/" element={<Navigate to="/overview" replace />} />
            <Route path="/overview" element={<Overview />} />
            <Route path="/live" element={<LiveMonitoring />} />
            <Route path="/traffic" element={<PlaceholderPage title="Network Traffic" subtitle="Detailed traffic flows and volume metrics" />} />
            <Route path="/threats" element={<ThreatDetection />} />
            <Route path="/stories" element={<AttackStories />} />
            <Route path="/ai" element={<AiAnalysis />} />
            <Route path="/alerts" element={<Alerts />} />
            <Route path="/logs" element={<EventLogs />} />
            <Route path="/investigations" element={<Investigations />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
