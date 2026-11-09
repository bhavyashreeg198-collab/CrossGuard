import React, { useState } from 'react';
import {
  FileText,
  Search,
  Filter,
  Download,
  Calendar,
  Layers,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  FileSpreadsheet,
  FileCode,
} from 'lucide-react';
import { SecurityEvent } from '../../types/security';
import SeverityBadge from '../common/SeverityBadge';
import RiskMeter from '../common/RiskMeter';

interface EventLogsViewProps {
  events: SecurityEvent[];
  onSelectEvent: (event: SecurityEvent) => void;
}

export const EventLogsView: React.FC<EventLogsViewProps> = ({
  events,
  onSelectEvent,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState('All Time');
  const [protocolFilter, setProtocolFilter] = useState('All');
  const [severityFilter, setSeverityFilter] = useState('All');
  const [sourceIpFilter, setSourceIpFilter] = useState('');
  const [destIpFilter, setDestIpFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 10;

  // Filter logic
  const filteredEvents = events.filter((e) => {
    const matchesSearch =
      e.eventType.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.id.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesProtocol =
      protocolFilter === 'All' || e.protocol === protocolFilter;

    const matchesSeverity =
      severityFilter === 'All' ||
      e.severity.toLowerCase() === severityFilter.toLowerCase();

    const matchesSrc =
      !sourceIpFilter || e.sourceIp.includes(sourceIpFilter);

    const matchesDst =
      !destIpFilter || e.destIp.includes(destIpFilter);

    return matchesSearch && matchesProtocol && matchesSeverity && matchesSrc && matchesDst;
  });

  const totalPages = Math.ceil(filteredEvents.length / rowsPerPage) || 1;
  const paginatedEvents = filteredEvents.slice(
    (currentPage - 1) * rowsPerPage,
    currentPage * rowsPerPage
  );

  // Real CSV Export
  const exportCsv = () => {
    const headers = [
      'Timestamp',
      'Event ID',
      'Severity',
      'Event Type',
      'Source IP',
      'Source Port',
      'Destination IP',
      'Destination Port',
      'Protocol',
      'Risk Score',
      'Status',
      'MITRE ID',
      'Description',
    ];

    const rows = filteredEvents.map((e) => [
      `"${e.timestamp}"`,
      `"${e.id}"`,
      `"${e.severity}"`,
      `"${e.eventType.replace(/"/g, '""')}"`,
      `"${e.sourceIp}"`,
      e.sourcePort || '',
      `"${e.destIp}"`,
      e.destPort || '',
      `"${e.protocol}"`,
      e.riskScore,
      `"${e.status}"`,
      `"${e.mitreId || ''}"`,
      `"${e.description.replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `crossguard_events_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Real JSON Export
  const exportJson = () => {
    const dataStr =
      'data:text/json;charset=utf-8,' +
      encodeURIComponent(JSON.stringify(filteredEvents, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `crossguard_events_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER BAR */}
      <div className="soc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-sky-400" />
            <h2 className="text-base font-bold text-slate-100">
              SIEM Security Event Explorer & Raw Log Search
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Query across historical network telemetry, correlated events, and forensic PCAP metadata
          </p>
        </div>

        {/* Working Export Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={exportCsv}
            className="px-3 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            Export CSV
          </button>
          <button
            onClick={exportJson}
            className="px-3 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <FileCode className="w-3.5 h-3.5 text-sky-400" />
            Export JSON
          </button>
        </div>
      </div>

      {/* FILTER BUILDER PANEL */}
      <div className="soc-card p-4 space-y-3">
        <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
          <span className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-emerald-400" />
            SIEM Log Filter Engine
          </span>
          <span className="font-mono text-slate-500">
            {filteredEvents.length} Matched Events
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Keyword Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search keyword..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0B1220] border border-slate-700 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />
          </div>

          {/* Source IP Filter */}
          <input
            type="text"
            placeholder="Source IP (e.g. 185.220...)"
            value={sourceIpFilter}
            onChange={(e) => {
              setSourceIpFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0B1220] border border-slate-700 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
          />

          {/* Dest IP Filter */}
          <input
            type="text"
            placeholder="Destination IP (e.g. 10.0...)"
            value={destIpFilter}
            onChange={(e) => {
              setDestIpFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0B1220] border border-slate-700 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
          />

          {/* Protocol Filter */}
          <select
            value={protocolFilter}
            onChange={(e) => {
              setProtocolFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0B1220] border border-slate-700 text-xs text-slate-200 focus:outline-none"
          >
            <option value="All">All Protocols</option>
            <option value="TCP">TCP</option>
            <option value="UDP">UDP</option>
            <option value="DNS">DNS</option>
            <option value="HTTP">HTTP</option>
            <option value="HTTPS">HTTPS</option>
            <option value="SSH">SSH</option>
            <option value="ICMP">ICMP</option>
          </select>

          {/* Severity Filter */}
          <select
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0B1220] border border-slate-700 text-xs text-slate-200 focus:outline-none"
          >
            <option value="All">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </div>
      </div>

      {/* EVENT LOGS DATA TABLE (8 COLUMNS) */}
      <div className="soc-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left soc-table text-xs">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Source Address</th>
                <th>Destination</th>
                <th>Protocol</th>
                <th>Event Category / MITRE</th>
                <th>Severity</th>
                <th>Risk Score</th>
                <th>Event Description</th>
              </tr>
            </thead>
            <tbody>
              {paginatedEvents.map((evt) => (
                <tr
                  key={evt.id}
                  onClick={() => onSelectEvent(evt)}
                  className="cursor-pointer hover:bg-[#172338]"
                >
                  <td className="font-mono text-xs text-slate-400 whitespace-nowrap">
                    {evt.timestamp}
                  </td>
                  <td className="font-mono text-amber-400 whitespace-nowrap">
                    {evt.sourceIp}
                    {evt.sourcePort && <span className="text-slate-500">:{evt.sourcePort}</span>}
                  </td>
                  <td className="font-mono text-emerald-400 whitespace-nowrap">
                    {evt.destIp}
                    {evt.destPort && <span className="text-slate-500">:{evt.destPort}</span>}
                  </td>
                  <td>
                    <span className="font-mono px-2 py-0.5 rounded bg-slate-800 text-sky-400 border border-slate-700">
                      {evt.protocol}
                    </span>
                  </td>
                  <td>
                    <div className="font-semibold text-slate-200">{evt.eventType}</div>
                    {evt.mitreId && (
                      <span className="text-[10px] font-mono text-rose-400">
                        {evt.mitreId} ({evt.mitreTactic || 'Kill Chain'})
                      </span>
                    )}
                  </td>
                  <td>
                    <SeverityBadge severity={evt.severity} size="sm" />
                  </td>
                  <td>
                    <div className="w-20">
                      <RiskMeter score={evt.riskScore} size="sm" />
                    </div>
                  </td>
                  <td className="text-slate-300 max-w-sm truncate font-sans">
                    {evt.description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="p-4 border-t border-slate-800 bg-[#0F172A] flex items-center justify-between text-xs text-slate-400">
          <div>
            Showing {(currentPage - 1) * rowsPerPage + 1} to{' '}
            {Math.min(currentPage * rowsPerPage, filteredEvents.length)} of {filteredEvents.length}{' '}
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
    </div>
  );
};

export default EventLogsView;
