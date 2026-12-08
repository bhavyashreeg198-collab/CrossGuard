export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type Protocol = 'TCP' | 'UDP' | 'DNS' | 'HTTP' | 'HTTPS' | 'ICMP' | 'ARP' | 'SSH' | 'Other';

export type EventStatus = 'active' | 'investigating' | 'mitigated' | 'resolved' | 'dismissed';

export type IncidentStatus = 'New' | 'Investigating' | 'Resolved' | 'False Positive';

export interface SecurityEvent {
  id: string;
  timestamp: string;
  severity: Severity;
  eventType: string;
  sourceIp: string;
  sourcePort?: number;
  sourceCountry?: string;
  destIp: string;
  destPort?: number;
  destHostname?: string;
  protocol: Protocol;
  riskScore: number;
  status: EventStatus;
  description: string;
  mitreId?: string;
  mitreTactic?: string;
  rawPayload?: string;
  flaggedByAi?: boolean;
  anomalyScore?: number;
  packetCount?: number;
  bytesTransferred?: string;
  interface?: string;
}

export interface AttackStoryStage {
  id: string;
  stageNumber: number;
  title: string;
  timestamp: string;
  protocol: Protocol;
  description: string;
  mitreTechnique: string;
  severity: Severity;
  evidence: string;
  stage?: string;
  tactic?: string;
  eventId?: string;
}

export interface AttackStory {
  id: string;
  title: string;
  sourceIp: string;
  sourceGeo?: string;
  targetAssets: string[];
  correlatedEventsCount: number;
  protocols: Protocol[];
  firstSeen: string;
  lastSeen: string;
  riskScore: number;
  status: IncidentStatus;
  summary: string;
  whyCorrelated: string[];
  recommendedAction: string;
  stages: AttackStoryStage[];
}

export interface KpiMetrics {
  totalEvents: number;
  totalEventsTrend: string;
  activeIncidents: number;
  activeIncidentsTrend: string;
  criticalThreats: number;
  criticalThreatsTrend: string;
  monitoredConnections: number;
  monitoredConnectionsTrend: string;
  anomaliesDetected: number;
  anomaliesTrend: string;
  systemHealthPercent: number;
  systemHealthStatus: string;
}

export interface TrafficDataPoint {
  time: string;
  incomingMbps: number;
  outgoingMbps: number;
  packetsPerSec: number;
  droppedPackets: number;
}

export interface ThreatActivityMarker {
  id: string;
  timestamp: string;
  timeLabel: string;
  type: 'Port scanning' | 'Brute-force attempts' | 'DNS anomalies' | 'Suspicious HTTP activity' | 'DoS indicators' | 'Unusual connection patterns';
  severity: Severity;
  sourceIp: string;
  destIp: string;
  riskScore: number;
  description: string;
  details: string;
}

export interface SystemComponentHealth {
  id: string;
  name: string;
  service: string;
  status: 'operational' | 'degraded' | 'error';
  latencyMs: number;
  details: string;
  lastCheck: string;
}

export interface DetectionRule {
  id: string;
  name: string;
  category: 'Reconnaissance' | 'Credential Access' | 'Execution' | 'Persistence' | 'Lateral Movement' | 'Exfiltration' | 'Defense Evasion' | 'Impact';
  method: 'Heuristic' | 'Signature Engine' | 'AI Anomaly Detector' | 'Correlation Engine' | 'Threshold';
  severity: Severity;
  enabled: boolean;
  triggerCount: number;
  lastTriggered: string;
  description: string;
  mitreTechnique: string;
  mitreId: string;
  logicSyntax: string;
  falsePositiveNotes: string;
}

export interface AiFeatureImportance {
  feature: string;
  importance: number;
  category: string;
  description: string;
}

export interface AiModelMetrics {
  modelName: string;
  version: string;
  status: 'Trained & Operational' | 'Online Learning' | 'Degraded';
  precision: number;
  recall: number;
  f1Score: number;
  inferenceLatencyMs: number;
  trainingSamples: number;
  anomalyThreshold: number;
  features: AiFeatureImportance[];
}

export interface AlertNotification {
  id: string;
  title: string;
  severity: Severity;
  timestamp: string;
  sourceIp: string;
  destIp: string;
  ruleTriggered: string;
  mitreId: string;
  status: 'unresolved' | 'acknowledged' | 'escalated';
  description: string;
  evidenceSnippet: string;
  category?: string;
}

export interface InvestigationNote {
  id: string;
  author: string;
  role: string;
  timestamp: string;
  text: string;
}

export interface ResponseActionLog {
  id: string;
  action: string;
  target: string;
  executedAt: string;
  status: 'Success' | 'Pending' | 'Failed';
  executedBy: string;
}

export interface InvestigationCase {
  id: string;
  incidentId: string;
  title: string;
  owner: string;
  createdAt: string;
  status: IncidentStatus;
  riskScore: number;
  slaRemainingMinutes: number;
  summary: string;
  targetAsset: string;
  sourceActor: string;
  adversaryIp?: string;
  timeline?: any[];
  relatedEvents: SecurityEvent[];
  analystNotes: InvestigationNote[];
  evidenceItems: { type: string; label: string; value: string }[];
  responseActionsHistory: ResponseActionLog[];
}
