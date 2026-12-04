export type Role = 'admin' | 'ops' | 'external';

export type DocKind = 'msa' | 'claim' | 'rfp' | 'general';

export type Priority = 'P1' | 'P2' | 'P3';

export type RiskLevel = 'Critical' | 'Elevated' | 'Moderate' | 'Low';

export interface IncomingDocument {
  id: string;
  title: string;
  filename: string;
  counterpartyHint: string;
  receivedAt: string;
  pages: number;
  channel: string;
  sizeLabel: string;
  preset: boolean;
  text: string;
}

export interface Citation {
  id: string;
  label: string;
  quote: string;
  start: number;
  end: number;
  kind: 'entity' | 'risk';
}

export type EntityKind =
  | 'text'
  | 'currency'
  | 'date'
  | 'pii-ssn'
  | 'pii-tax'
  | 'email'
  | 'phone'
  | 'reference';

export interface ExtractedEntity {
  id: string;
  label: string;
  value: string;
  rawValue: string;
  confidence: number;
  kind: EntityKind;
  citation?: Citation;
}

export type RiskSeverity = 'high' | 'medium' | 'low';

export interface RiskFlag {
  id: string;
  label: string;
  severity: RiskSeverity;
  detail: string;
  quote?: string;
  start?: number;
  end?: number;
}

export interface IntakeAnalysis {
  kind: DocKind;
  kindLabel: string;
  kindConfidence: number;
  priority: Priority;
  slaHours: number;
  slaLabel: string;
  riskScore: number;
  riskLevel: RiskLevel;
  riskFlags: RiskFlag[];
  entities: ExtractedEntity[];
  citations: Citation[];
  summary: string;
  marginNote: string;
  draftSubject: string;
  draftBody: string;
}

export interface Capabilities {
  viewRisk: boolean;
  viewRiskFlags: boolean;
  viewPII: boolean;
  editDraft: boolean;
  dispatch: boolean;
  replay: boolean;
  overrideSchema: boolean;
  viewSecret: boolean;
}

export interface RoleDefinition {
  id: Role;
  label: string;
  shortLabel: string;
  description: string;
  policyTrace: string;
  checkExpression: string;
  capabilities: Capabilities;
  tone: 'indigo' | 'emerald' | 'amber';
}

export type DestinationId = 'hubspot' | 'netsuite' | 'slack';

export interface SchemaMapping {
  target: string;
  source: string;
  type: string;
}

export interface Destination {
  id: DestinationId;
  name: string;
  lane: string;
  endpoint: string;
  method: 'POST';
  region: string;
  p95: string;
  auth: string;
  description: string;
  color: 'orange' | 'emerald' | 'violet';
  schema: SchemaMapping[];
}

export type DeliveryStatus = 'DELIVERED' | 'RETRY_RECOVERED' | 'FAILED';

export interface AuditEntry {
  id: string;
  createdAt: string;
  eventId: string;
  documentId: string;
  destinationId: DestinationId;
  destinationName: string;
  action: 'DISPATCH' | 'REPLAY';
  role: Role;
  status: DeliveryStatus;
  httpStatus: number;
  attempts: number;
  latencyMs: number;
  signature: string;
  sql: string;
}

export interface DeliveryAttempt {
  attempt: number;
  status: number;
  latencyMs: number;
  at: string;
  detail: string;
  scheduledDelayMs?: number;
}

export interface DispatchedEvent {
  eventId: string;
  body: string;
  signature: string;
  timestamp: number;
  destinationId: DestinationId;
  role: Role;
  documentId: string;
}

export interface CustomDraft {
  title: string;
  text: string;
}
