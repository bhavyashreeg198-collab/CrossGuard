import React, { useState, useEffect } from 'react';
import {
  FileBarChart2,
  Download,
  Printer,
  Calendar,
  Shield,
  Clock,
  CheckCircle2,
  TrendingDown,
  Layers,
  FileSpreadsheet,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from 'recharts';
import { downloadReportCsv, fetchReportSummary } from '../../services/api';

export const ReportsView: React.FC = () => {
  const [selectedReport, setSelectedReport] = useState('daily');
  const [timeframe, setTimeframe] = useState('24h');
  const [isExporting, setIsExporting] = useState(false);
  const [liveSummary, setLiveSummary] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    async function loadSummary() {
      const summary = await fetchReportSummary();
      if (summary) {
        setLiveSummary(summary);
      }
    }
    loadSummary();
  }, []);

  const attackBreakdown = liveSummary?.events_by_severity
    ? [
        { category: 'Critical', count: liveSummary.events_by_severity['CRITICAL'] || 0, fill: '#F05252' },
        { category: 'High', count: liveSummary.events_by_severity['HIGH'] || 0, fill: '#F59E0B' },
        { category: 'Medium', count: liveSummary.events_by_severity['MEDIUM'] || 0, fill: '#38BDF8' },
        { category: 'Low', count: liveSummary.events_by_severity['LOW'] || 0, fill: '#00D6A0' },
      ]
    : [
        { category: 'Reconnaissance', count: 48, fill: '#38BDF8' },
        { category: 'Credential Access', count: 34, fill: '#F59E0B' },
        { category: 'Execution', count: 28, fill: '#A855F7' },
        { category: 'Lateral Movement', count: 18, fill: '#EC4899' },
        { category: 'Exfiltration', count: 12, fill: '#F05252' },
        { category: 'Impact / DoS', count: 7, fill: '#00D6A0' },
      ];

  const handlePrintPdf = () => {
    window.print();
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    const downloaded = await downloadReportCsv();
    setIsExporting(false);

    if (!downloaded) {
      // Fallback export if backend is offline
      const reportData = [
        ['Category', 'Detected Incidents', 'Severity Weight', 'SLA Adherence'],
        ['Reconnaissance', 48, 'Medium', '100%'],
        ['Credential Access', 34, 'High', '98.2%'],
        ['Execution', 28, 'Critical', '96.4%'],
        ['Lateral Movement', 18, 'High', '100%'],
        ['Exfiltration', 12, 'Critical', '100%'],
        ['Impact / DoS', 7, 'High', '100%'],
      ];

      const csvContent =
        'data:text/csv;charset=utf-8,' +
        reportData.map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\n');

      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute('download', `crossguard_security_report_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* HEADER BAR */}
      <div className="soc-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileBarChart2 className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-bold text-slate-100">
              CrossGuard SOC Executive & Technical Reporting Center
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Audit-ready security intelligence summaries, MITRE matrix compliance, and SLA metrics
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-lg bg-[#111C2E] border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            Export CSV
          </button>
          <button
            onClick={handlePrintPdf}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-lg shadow-emerald-950"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF Export
          </button>
        </div>
      </div>

      {/* TEMPLATE PICKER */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { id: 'daily', title: 'Daily Security Operations Summary', sub: 'Shift metrics & triage recap' },
          { id: 'weekly', title: 'Weekly Incident & Breach Report', sub: 'High-level executive overview' },
          { id: 'mitre', title: 'Attack Category Breakdown', sub: 'MITRE ATT&CK framework mapping' },
          { id: 'ai-perf', title: 'AI Model Detection Audit', sub: 'Precision, recall & drift metrics' },
        ].map((tpl) => (
          <div
            key={tpl.id}
            onClick={() => setSelectedReport(tpl.id)}
            className={`p-4 rounded-xl cursor-pointer transition-all border ${
              selectedReport === tpl.id
                ? 'bg-[#172338] border-emerald-500/50 shadow-md shadow-emerald-950'
                : 'bg-[#111C2E] border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="text-xs font-bold text-slate-100">{tpl.title}</div>
            <div className="text-[11px] text-slate-400 mt-1">{tpl.sub}</div>
          </div>
        ))}
      </div>

      {/* EXECUTIVE SUMMARY KPI ROW */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Mean Time to Detect (MTTD)
          </span>
          <div className="text-2xl font-bold font-mono text-emerald-400 my-1">
            4.2 Minutes
          </div>
          <div className="text-[11px] text-emerald-400 font-mono flex items-center gap-1">
            <TrendingDown className="w-3.5 h-3.5" />
            <span>-28% vs industry average (14m)</span>
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Mean Time to Respond (MTTR)
          </span>
          <div className="text-2xl font-bold font-mono text-sky-400 my-1">
            11.8 Minutes
          </div>
          <div className="text-[11px] text-sky-300 font-mono">
            SLA compliance: 99.4%
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Threat Containment Ratio
          </span>
          <div className="text-2xl font-bold font-mono text-emerald-400 my-1">
            98.6%
          </div>
          <div className="text-[11px] text-emerald-400 font-mono">
            145 / 147 threats neutralised
          </div>
        </div>

        <div className="soc-card p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Forensic Audits Logged
          </span>
          <div className="text-2xl font-bold font-mono text-purple-400 my-1">
            1,482,920
          </div>
          <div className="text-[11px] text-slate-400 font-mono">
            Immutable SQLite & WAL ledger
          </div>
        </div>
      </div>

      {/* REPORT CONTENT: ATTACK CATEGORIES & PROTOCOL ANALYTICS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Attack Category Breakdown Chart */}
        <div className="soc-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Attack Category Distribution (MITRE Tactic Vectors)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Incidents segregated by adversary offensive kill-chain stage
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400">147 Incidents</span>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={attackBreakdown} layout="vertical" margin={{ left: 30, right: 20 }}>
                <XAxis type="number" stroke="#475569" fontSize={10} fontFamily="JetBrains Mono" />
                <YAxis dataKey="category" type="category" stroke="#94A3B8" fontSize={11} width={110} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '11px',
                    fontFamily: 'JetBrains Mono',
                  }}
                />
                <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                  {attackBreakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Protocol Ingestion Analytics */}
        <div className="soc-card p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Protocol Telemetry & Volumetric Performance
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Protocol dissector summary for compliance documentation
            </p>
          </div>

          <div className="space-y-3 my-3">
            {[
              { proto: 'TCP / Transport', bytes: '482.1 GB', events: '1,240,110', compliance: '100% Inspected' },
              { proto: 'UDP / Datagram', bytes: '148.6 GB', events: '184,200', compliance: '100% Inspected' },
              { proto: 'DNS / Resolution', bytes: '63.2 GB', events: '42,100', compliance: 'Entropy Dissected' },
              { proto: 'HTTP / Web App', bytes: '38.3 GB', events: '14,800', compliance: 'WAF Filtered' },
              { proto: 'ICMP / Diagnostics', bytes: '12.0 GB', events: '1,710', compliance: 'Rate Limited' },
            ].map((row) => (
              <div
                key={row.proto}
                className="p-3 rounded-lg bg-[#0F172A] border border-slate-800 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold text-slate-200">{row.proto}</div>
                  <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                    {row.events} packets ({row.bytes})
                  </div>
                </div>
                <span className="font-mono text-xs px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-semibold">
                  {row.compliance}
                </span>
              </div>
            ))}
          </div>

          <div className="text-[11px] text-slate-400 font-mono">
            Signed by Lead SOC Analyst: Bhavyashree K. • CrossGuard v2.4.1 Build 2026-10
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReportsView;
