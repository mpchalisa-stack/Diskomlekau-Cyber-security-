export type AppMode = 'launcher' | 'master' | 'client' | 'loopback';

export type PermissionStateValue = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface PermissionMatrix {
  camera: PermissionStateValue;
  microphone: PermissionStateValue;
  geolocation: PermissionStateValue;
  clipboardRead: PermissionStateValue;
  notifications: PermissionStateValue;
}

export interface DeviceTelemetry {
  deviceLabel: string;
  userAgent: string;
  platform: string;
  osGuess: string;
  browserGuess: string;
  screenResolution: string;
  viewportSize: string;
  devicePixelRatio: number;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  batteryLevel: number | null;
  batteryCharging: boolean | null;
  networkType: string;
  effectiveType: string;
  downlinkMbps: number | null;
  rttMs: number | null;
  pingLatencyMs: number | null;
  isOnline: boolean;
  webrtcLocalIps: string[];
  webrtcPublicIps: string[];
  webrtcLeakDetected: boolean;
  webrtcScanNote: string;
  permissions: PermissionMatrix;
  collectedAt: string;
}

export type FindingCategory =
  | 'banking_malware'
  | 'sideloading'
  | 'system_anomaly'
  | 'mitm_c2';

export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface IoCRule {
  id: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  description: string;
  patternSource: string;
  flags: string;
  remediation: string;
}

export interface LogFinding {
  id: string;
  ruleId: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  indicator: string;
  matchedLine: string;
  lineNumber: number;
  occurrences: number;
  description: string;
  remediation: string;
}

export interface BugreportSummary {
  fileName: string;
  fileSizeBytes: number;
  totalLinesScanned: number;
  scanDurationMs: number;
  findings: LogFinding[];
  riskContribution: number;
  scannedAt: string;
  isSampleTest?: boolean;
}

export interface LinkInspectionResult {
  id: string;
  input: string;
  inputType: 'url' | 'file';
  riskLevel: 'critical' | 'high' | 'medium' | 'safe';
  flags: string[];
  details: string;
  magicBytesNote?: string;
  inspectedAt: string;
}

export interface ExifAuditResult {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  dimensions: string;
  hasExif: boolean;
  hasGps: boolean;
  latitude: number | null;
  longitude: number | null;
  cameraMake: string | null;
  cameraModel: string | null;
  software: string | null;
  dateTimeOriginal: string | null;
  riskScore: number;
  sanitizedVerified?: boolean;
  auditedAt: string;
}

export type ChecklistStatus = 'unchecked' | 'safe' | 'risk';

export interface OpsecChecklistItem {
  id: string;
  category: 'whatsapp' | 'google' | 'play_protect' | 'unknown_apps' | 'device_lock';
  title: string;
  instruction: string;
  status: ChecklistStatus;
  updatedAt: string | null;
}

export interface ClientAuditPayload {
  sessionId: string;
  clientPeerId: string;
  telemetry: DeviceTelemetry | null;
  bugreport: BugreportSummary | null;
  linkInspections: LinkInspectionResult[];
  exifAudits: ExifAuditResult[];
  checklist: OpsecChecklistItem[];
  emergencyIsolationActive: boolean;
  lastUpdated: string;
}

export type MasterCommandType =
  | 'REQUEST_TELEMETRY_REFRESH'
  | 'TRIGGER_EMERGENCY_ISOLATION'
  | 'CLEAR_EMERGENCY_ISOLATION';

export interface MasterCommand {
  type: MasterCommandType;
  timestamp: number;
  message?: string;
}

export type PeerWireMessage =
  | { kind: 'CLIENT_AUDIT_SYNC'; payload: ClientAuditPayload }
  | { kind: 'MASTER_COMMAND'; command: MasterCommand }
  | { kind: 'HEARTBEAT_PING'; timestamp: number }
  | { kind: 'HEARTBEAT_PONG'; timestamp: number };

export type RiskTier = 'AMAN' | 'WASPADA' | 'RISIKO TINGGI' | 'KRITIS';

export interface AnomalyMatrixItem {
  id: string;
  tab: 'malware_permissions' | 'network_dns_ip' | 'logs_certificates' | 'opsec_metadata';
  severity: FindingSeverity;
  title: string;
  source: string;
  detail: string;
  remediation: string;
}

export interface RiskAssessment {
  score: number;
  tier: RiskTier;
  playbookPath: 'JALUR_A' | 'JALUR_B';
  playbookTitle: string;
  playbookSummary: string;
  playbookSteps: string[];
  breakdown: {
    permissions: number;
    networkWebRtc: number;
    bugreport: number;
    linksAndFiles: number;
    exifMetadata: number;
    opsecChecklist: number;
  };
  anomalies: AnomalyMatrixItem[];
}

export interface SavedAuditSession {
  id: string;
  savedAt: string;
  mode: 'master' | 'loopback';
  deviceLabel: string;
  osGuess: string;
  riskScore: number;
  riskTier: RiskTier;
  playbookPath: 'JALUR_A' | 'JALUR_B';
  anomalyCount: number;
  payload: ClientAuditPayload;
  sitrepText: string;
}
