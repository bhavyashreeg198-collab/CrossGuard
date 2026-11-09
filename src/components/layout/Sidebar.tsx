import React from 'react';
import {
  Shield,
  LayoutDashboard,
  Radio,
  Activity,
  ShieldAlert,
  GitFork,
  BrainCircuit,
  BellRing,
  FileText,
  SearchCheck,
  FileBarChart2,
  Settings,
  ChevronLeft,
  ChevronRight,
  User,
  ShieldCheck,
} from 'lucide-react';

interface SidebarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  alertCount?: number;
  incidentCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  alertCount = 14,
  incidentCount = 7,
}) => {
  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'live-monitoring', label: 'Live Monitoring', icon: Radio, isLive: true },
    { id: 'network-traffic', label: 'Network Traffic', icon: Activity },
    { id: 'threat-detection', label: 'Threat Detection', icon: ShieldAlert },
    { id: 'attack-stories', label: 'Attack Stories', icon: GitFork, badge: incidentCount },
    { id: 'ai-analysis', label: 'AI Analysis', icon: BrainCircuit },
    { id: 'alerts', label: 'Alerts', icon: BellRing, badge: alertCount, badgeColor: 'bg-rose-500' },
    { id: 'event-logs', label: 'Event Logs', icon: FileText },
    { id: 'investigations', label: 'Investigations', icon: SearchCheck },
    { id: 'reports', label: 'Reports', icon: FileBarChart2 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <aside
      className={`relative flex flex-col h-screen border-r border-[#1E293B] bg-[#0F172A] transition-all duration-300 select-none z-30 ${
        collapsed ? 'w-20' : 'w-64'
      }`}
    >
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-[#1E293B] shrink-0">
        <div
          onClick={() => onSelectTab('overview')}
          className="flex items-center gap-3 cursor-pointer group overflow-hidden"
        >
          <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 via-sky-500/10 to-transparent border border-emerald-500/40 text-emerald-400 shadow-lg shadow-emerald-950/40 group-hover:border-emerald-400 transition-colors shrink-0">
            <Shield className="w-5 h-5" />
            <div className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <div className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400" />
          </div>

          {!collapsed && (
            <div className="flex flex-col min-w-0 transition-opacity duration-200">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-sm tracking-wider text-slate-100 uppercase">
                  CROSS<span className="text-emerald-400">GUARD</span>
                </span>
                <span className="text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30">
                  SOC v2.4
                </span>
              </div>
              <span className="text-[10px] text-slate-400 tracking-tight truncate">
                Cross-Protocol Threat Intel
              </span>
            </div>
          )}
        </div>

        {/* Collapse toggle */}
        <button
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;

          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold tracking-wide transition-all group relative ${
                isActive
                  ? 'bg-[#172338] text-white border-l-4 border-emerald-400 shadow-md shadow-emerald-950/20'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-[#111C2E]'
              }`}
            >
              <div className="relative shrink-0">
                <Icon
                  className={`w-4 h-4 transition-colors ${
                    isActive ? 'text-emerald-400' : 'text-slate-400 group-hover:text-slate-200'
                  }`}
                />
                {item.isLive && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </div>

              {!collapsed && (
                <div className="flex-1 flex items-center justify-between text-left">
                  <span className="truncate">{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full ${
                        item.badgeColor
                          ? `${item.badgeColor} text-white`
                          : 'bg-slate-800 text-slate-300 border border-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  {item.isLive && (
                    <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 uppercase">
                      Live
                    </span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </nav>

      {/* User Profile Area */}
      <div className="p-3 border-t border-[#1E293B] bg-[#0B1220]/60 shrink-0">
        <div
          onClick={() => onSelectTab('settings')}
          className="flex items-center gap-3 p-2 rounded-lg cursor-pointer hover:bg-slate-800/60 transition-colors"
          title={collapsed ? 'Bhavyashree K. - Lead SOC Analyst' : undefined}
        >
          <div className="relative shrink-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-sky-600 flex items-center justify-center text-white font-bold text-xs shadow-md">
              BK
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[#0F172A]" />
          </div>

          {!collapsed && (
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-200 truncate">
                  Bhavyashree K.
                </span>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-slate-400 font-mono truncate">
                  BCA Final Year Project
                </span>
                <span className="w-1 h-1 rounded-full bg-slate-600" />
                <span className="text-[10px] text-emerald-400 font-medium">Active</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
