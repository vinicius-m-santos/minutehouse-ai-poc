import type {
  AuditEntry,
  DeliveryStatus,
  Destination,
  DestinationId,
  IncomingDocument,
  IntakeAnalysis,
  Role,
} from '../types';
import { can, maskSSN, maskTaxId } from './rbac';
import { makeEventId } from './format';
import { signWebhook } from './crypto';

export const DESTINATIONS: Destination[] = [
  {
    id: 'hubspot',
    name: 'HubSpot CRM',
    lane: 'Deal Sync',
    endpoint: 'https://api.hubapi.com/crm/v3/objects/deals',
    method: 'POST',
    region: 'us-east-1',
    p95: '214 ms',
    auth: 'OAuth2 · app marketplace scope crm.objects.deals.write',
    description: 'Creates or updates the deal record when an intake run clears classification.',
    color: 'orange',
    schema: [
      { target: 'properties.dealname', source: 'document.counterparty + document.type', type: 'string' },
      { target: 'properties.amount', source: 'extraction.dollar_exposure', type: 'currency' },
      { target: 'properties.closedate', source: 'extraction.deadline_iso', type: 'date' },
      { target: 'properties.minutehouse_document_id', source: 'document.id', type: 'string' },
      { target: 'properties.minutehouse_risk_score', source: 'analysis.risk_score', type: 'number' },
      { target: 'properties.minutehouse_priority', source: 'analysis.priority', type: 'enum' },
    ],
  },
  {
    id: 'netsuite',
    name: 'NetSuite / ERP',
    lane: 'Invoice Queue',
    endpoint: 'https://erp.minutehouse.internal/v1/invoice-queue',
    method: 'POST',
    region: 'us-west-2',
    p95: '348 ms',
    auth: 'Token-based auth · suiteapp minutehouse.intake',
    description: 'Queues a vendor bill draft with exposure, due date and review state for finance.',
    color: 'emerald',
    schema: [
      { target: 'externalId', source: 'event.event_id', type: 'string' },
      { target: 'entity', source: 'document.counterparty', type: 'string' },
      { target: 'amount', source: 'extraction.dollar_exposure', type: 'currency' },
      { target: 'dueDate', source: 'extraction.deadline_iso', type: 'date' },
      { target: 'custbody_mh_priority', source: 'analysis.priority', type: 'enum' },
      { target: 'approvalStatus', source: '"pending_review"', type: 'enum' },
    ],
  },
  {
    id: 'slack',
    name: 'Slack',
    lane: '#ops-escalations Alert',
    endpoint: 'https://hooks.slack.com/services/T04MH8/B07OPS/MHworkbench',
    method: 'POST',
    region: 'global',
    p95: '142 ms',
    auth: 'Incoming webhook · workspace minutehouse.slack.com',
    description: 'Posts a formatted escalation card to the operations channel with review links.',
    color: 'violet',
    schema: [
      { target: 'channel', source: '"#ops-escalations"', type: 'string' },
      { target: 'text', source: 'analysis.summary', type: 'string' },
      { target: 'blocks[1].fields[0]', source: 'analysis.priority + SLA', type: 'string' },
      { target: 'blocks[1].fields[1]', source: 'extraction.dollar_exposure', type: 'string' },
      { target: 'blocks[2].elements[0].url', source: 'workbench.document_url', type: 'url' },
      { target: 'metadata.event_payload', source: 'event.event_id', type: 'string' },
    ],
  },
];

export function getDestination(id: DestinationId): Destination {
  return DESTINATIONS.find((destination) => destination.id === id) ?? DESTINATIONS[0];
}

function entityValue(analysis: IntakeAnalysis, id: string): string | null {
  return analysis.entities.find((entity) => entity.id === id)?.value ?? null;
}

function toIsoDate(value: string | null): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

function toAmount(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseFloat(value.replace(/[^\d.]/g, ''));
  return Number.isNaN(parsed) ? null : parsed;
}

export interface BuildPayloadOptions {
  destinationId: DestinationId;
  document: IncomingDocument;
  analysis: IntakeAnalysis;
  role: Role;
  eventId: string;
  timestamp: number;
}

export function buildEventPayload({
  destinationId,
  document,
  analysis,
  role,
  eventId,
  timestamp,
}: BuildPayloadOptions): Record<string, unknown> {
  const counterparty = entityValue(analysis, 'counterparty') ?? 'Unknown counterparty';
  const exposure = entityValue(analysis, 'exposure');
  const deadline = entityValue(analysis, 'deadline');
  const deadlineIso = toIsoDate(deadline);
  const reference = entityValue(analysis, 'reference');
  const law = entityValue(analysis, 'governing_law');
  const amount = toAmount(exposure);
  const canViewRisk = can(role, 'viewRisk');
  const canViewRiskFlags = can(role, 'viewRiskFlags');
  const canViewPII = can(role, 'viewPII');
  const ssn = entityValue(analysis, 'ssn');
  const taxId = entityValue(analysis, 'tax_id');

  const risk = canViewRisk
    ? {
        score: analysis.riskScore,
        level: analysis.riskLevel,
        flags: canViewRiskFlags ? analysis.riskFlags.map((flag) => flag.label) : ['restricted_by_policy'],
      }
    : {
        redacted: true,
        reason: 'field_policy:external_client_portal',
      };

  const base = {
    event: 'document.intake.classified',
    event_id: eventId,
    api_version: '2026-11-01',
    occurred_at: new Date(timestamp * 1000).toISOString(),
    actor: {
      role,
      tenant: 'tnt_minutehouse',
      principal: role === 'external' ? 'portal:vertex-fabrication' : `user:${role}`,
    },
    document: {
      id: document.id,
      filename: document.filename,
      type: analysis.kind,
      type_label: analysis.kindLabel,
      priority: analysis.priority,
      sla_hours: analysis.slaHours,
      counterparty,
      reference,
      governing_law: law,
      dollar_exposure: exposure,
      deadline,
      deadline_iso: deadlineIso,
      extraction_confidence: Number((analysis.kindConfidence / 100).toFixed(2)),
    },
    risk,
    pii: canViewPII
      ? {
          ssn: ssn ?? null,
          tax_id: taxId ?? null,
        }
      : {
          ssn: ssn ? maskSSN(ssn) : null,
          tax_id: taxId ? maskTaxId(taxId) : null,
          masked_by_policy: true,
        },
  };

  if (destinationId === 'hubspot') {
    return {
      object: 'deal',
      properties: {
        dealname: `${counterparty} — ${analysis.kindLabel}`,
        dealstage: analysis.priority === 'P1' ? 'escalated' : 'intake_review',
        pipeline: 'minutehouse_document_ai',
        amount,
        closedate: deadlineIso,
        minutehouse_document_id: document.id,
        minutehouse_priority: analysis.priority,
        minutehouse_risk_score: canViewRisk ? analysis.riskScore : null,
        minutehouse_reference: reference,
      },
      associations: [{ to: { id: 'pipeline_stage' }, types: [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 3 }] }],
      _meta: base,
    };
  }

  if (destinationId === 'netsuite') {
    return {
      recordType: 'vendorBill',
      externalId: eventId,
      entity: counterparty,
      trandate: new Date(timestamp * 1000).toISOString().slice(0, 10),
      dueDate: deadlineIso,
      currency: 'USD',
      amount,
      memo: `${analysis.kindLabel} · ${reference ?? document.filename}`,
      custbody_mh_document_id: document.id,
      custbody_mh_priority: analysis.priority,
      custbody_mh_risk_score: canViewRisk ? analysis.riskScore : null,
      approvalStatus: 'pending_review',
      _meta: base,
    };
  }

  return {
    channel: '#ops-escalations',
    username: 'Minutehouse Intake',
    icon_emoji: ':inbox_tray:',
    text: `[${analysis.priority}] ${analysis.kindLabel} — ${counterparty}${exposure ? ` · ${exposure}` : ''}`,
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: `${analysis.priority} · ${analysis.kindLabel}` },
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Counterparty*\n${counterparty}` },
          { type: 'mrkdwn', text: `*Exposure*\n${exposure ?? 'Not detected'}` },
          { type: 'mrkdwn', text: `*Deadline*\n${deadline ?? 'Not detected'}` },
          { type: 'mrkdwn', text: `*SLA*\n${analysis.slaLabel}` },
        ],
      },
      {
        type: 'section',
        text: { type: 'mrkdwn', text: analysis.summary },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Open in Minutehouse' },
            url: `https://workbench.minutehouse.app/intake/${document.id}`,
          },
        ],
      },
    ],
    metadata: {
      event_type: 'document.intake.classified',
      event_payload: {
        event_id: eventId,
        document_id: document.id,
        priority: analysis.priority,
        risk_score: canViewRisk ? analysis.riskScore : 'redacted',
      },
    },
    _meta: base,
  };
}

export interface AuditSqlInput {
  eventId: string;
  documentId: string;
  destinationId: DestinationId;
  action: 'DISPATCH' | 'REPLAY';
  role: Role;
  status: DeliveryStatus;
  httpStatus: number;
  attempts: number;
  latencyMs: number;
  signature: string;
  createdAt: string;
}

export function buildAuditSql(input: AuditSqlInput): string {
  return `INSERT INTO audit.integration_events
  (event_id, tenant_id, document_id, destination, action, actor_role,
   status, http_status, attempt_count, latency_ms, signature, delivered_at)
VALUES
  ('${input.eventId}', 'tnt_minutehouse', '${input.documentId}', '${input.destinationId}',
   '${input.action}', '${input.role}', '${input.status}', ${input.httpStatus},
   ${input.attempts}, ${input.latencyMs}, 'v1=${input.signature}',
   '${input.createdAt}')
ON CONFLICT (event_id) DO UPDATE SET
  status = EXCLUDED.status,
  http_status = EXCLUDED.http_status,
  attempt_count = EXCLUDED.attempt_count,
  latency_ms = EXCLUDED.latency_ms,
  signature = EXCLUDED.signature,
  delivered_at = EXCLUDED.delivered_at;`;
}

export function createAuditEntry(input: AuditSqlInput): AuditEntry {
  return {
    id: input.eventId,
    createdAt: input.createdAt,
    eventId: input.eventId,
    documentId: input.documentId,
    destinationId: input.destinationId,
    destinationName: getDestination(input.destinationId).name,
    action: input.action,
    role: input.role,
    status: input.status,
    httpStatus: input.httpStatus,
    attempts: input.attempts,
    latencyMs: input.latencyMs,
    signature: input.signature,
    sql: buildAuditSql(input),
  };
}

export function seedAuditEntries(): AuditEntry[] {
  const now = Date.now();
  const seeds: Array<{
    offsetMinutes: number;
    destinationId: DestinationId;
    documentId: string;
    role: Role;
    status: DeliveryStatus;
    httpStatus: number;
    attempts: number;
    latencyMs: number;
    action: 'DISPATCH' | 'REPLAY';
  }> = [
    {
      offsetMinutes: 14,
      destinationId: 'hubspot',
      documentId: 'doc_msa_vertex',
      role: 'admin',
      status: 'DELIVERED',
      httpStatus: 200,
      attempts: 1,
      latencyMs: 214,
      action: 'DISPATCH',
    },
    {
      offsetMinutes: 37,
      destinationId: 'slack',
      documentId: 'doc_claim_pacificrim',
      role: 'ops',
      status: 'RETRY_RECOVERED',
      httpStatus: 200,
      attempts: 3,
      latencyMs: 2140,
      action: 'DISPATCH',
    },
  ];

  return seeds.map((seed) => {
    const createdAt = new Date(now - seed.offsetMinutes * 60_000).toISOString();
    const eventId = makeEventId(now - seed.offsetMinutes * 60_000);
    const signature = signWebhook(Math.floor(now / 1000), `seed:${eventId}`);
    return createAuditEntry({
      eventId,
      documentId: seed.documentId,
      destinationId: seed.destinationId,
      action: seed.action,
      role: seed.role,
      status: seed.status,
      httpStatus: seed.httpStatus,
      attempts: seed.attempts,
      latencyMs: seed.latencyMs,
      signature,
      createdAt,
    });
  });
}
