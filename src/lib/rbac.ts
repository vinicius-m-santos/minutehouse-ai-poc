import type { Capabilities, Role, RoleDefinition } from '../types';

export const ROLE_ORDER: Role[] = ['admin', 'ops', 'external'];

export const ROLE_DEFINITIONS: Record<Role, RoleDefinition> = {
  admin: {
    id: 'admin',
    label: 'Admin',
    shortLabel: 'Admin',
    description: 'Tenant administration & integration ownership',
    policyTrace:
      "USING (tenant_id = 'tnt_minutehouse' AND is_tenant_admin(auth.uid())) · COLUMN MASK: none",
    checkExpression: "role = 'tenant_admin' AND tenant.isolation = 'enforced'",
    tone: 'indigo',
    capabilities: {
      viewRisk: true,
      viewRiskFlags: true,
      viewPII: true,
      editDraft: true,
      dispatch: true,
      replay: true,
      overrideSchema: true,
      viewSecret: true,
    },
  },
  ops: {
    id: 'ops',
    label: 'Operations Reviewer',
    shortLabel: 'Operations',
    description: 'Intake review, drafting & outbound dispatch',
    policyTrace:
      "USING (tenant_id = 'tnt_minutehouse' AND has_capability(auth.uid(), 'documents:review')) · COLUMN MASK: ssn, tax_id",
    checkExpression: "has_capability(auth.uid(), 'documents:review') AND policy.pii = 'need_to_know'",
    tone: 'emerald',
    capabilities: {
      viewRisk: true,
      viewRiskFlags: true,
      viewPII: false,
      editDraft: true,
      dispatch: true,
      replay: true,
      overrideSchema: false,
      viewSecret: false,
    },
  },
  external: {
    id: 'external',
    label: 'External Client Portal',
    shortLabel: 'Client Portal',
    description: 'Counterparty-scoped document visibility',
    policyTrace:
      "USING (tenant_id = 'tnt_minutehouse' AND counterparty_id = auth.counterparty_id) · REDACT: risk_score, margin_note, ssn, tax_id",
    checkExpression:
      "counterparty_id = auth.counterparty_id AND edge.redact('risk_score','margin_note','ssn','tax_id')",
    tone: 'amber',
    capabilities: {
      viewRisk: false,
      viewRiskFlags: false,
      viewPII: false,
      editDraft: false,
      dispatch: true,
      replay: false,
      overrideSchema: false,
      viewSecret: false,
    },
  },
};

export function getRole(role: Role): RoleDefinition {
  return ROLE_DEFINITIONS[role];
}

export function can(role: Role, capability: keyof Capabilities): boolean {
  return ROLE_DEFINITIONS[role].capabilities[capability];
}

export function maskSSN(value: string): string {
  const match = value.match(/(\d{3})-(\d{2})-(\d{4})/);
  if (!match) return '•••-••-••••';
  return `•••-••-${match[3]}`;
}

export function maskTaxId(value: string): string {
  const digits = value.replace(/[^\d]/g, '');
  if (digits.length < 4) return '••-•••-••••';
  return `••-•••${digits.slice(-4)}`;
}

export function maskEmail(value: string): string {
  const [local, domain] = value.split('@');
  if (!domain) return '••••••';
  return `${local.slice(0, 2)}••••@${domain}`;
}

const SSN_PATTERN = /\b\d{3}-\d{2}-\d{4}\b/g;
const TAX_ID_PATTERN = /\b\d{2}-\d{7}\b/g;

export function maskTextPII(text: string): string {
  return text
    .replace(SSN_PATTERN, (match) => maskSSN(match))
    .replace(TAX_ID_PATTERN, (match) => maskTaxId(match));
}
