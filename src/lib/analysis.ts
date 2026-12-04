import type {
  Citation,
  DocKind,
  ExtractedEntity,
  IncomingDocument,
  IntakeAnalysis,
  Priority,
  RiskFlag,
  RiskLevel,
  RiskSeverity,
} from '../types';
import { formatCurrency, snippet } from './format';

interface TypeRule {
  kind: DocKind;
  label: string;
  patterns: Array<[RegExp, number]>;
}

const TYPE_RULES: TypeRule[] = [
  {
    kind: 'msa',
    label: 'Commercial Vendor MSA',
    patterns: [
      [/master services agreement/i, 3],
      [/\bMSA\b/i, 2],
      [/indemnif/i, 2],
      [/governing law|laws of the state/i, 1],
      [/auto(?:matic(?:ally)?)? renew|renewal/i, 1],
      [/supplier|vendor/i, 1],
    ],
  },
  {
    kind: 'claim',
    label: 'Supply-Chain Discrepancy Claim',
    patterns: [
      [/discrepancy/i, 3],
      [/shortage/i, 3],
      [/\bclaim(?:s|ed)?\b/i, 2],
      [/shipment/i, 2],
      [/carrier|proof of delivery/i, 1],
      [/\burgent\b|line-down|line will stop/i, 1],
      [/purchase order|\bPO\b/i, 1],
    ],
  },
  {
    kind: 'rfp',
    label: 'Enterprise Security RFP',
    patterns: [
      [/request for proposal/i, 3],
      [/questionnaire/i, 3],
      [/SOC 2|ISO 27001/i, 2],
      [/security|CISO/i, 1],
      [/HIPAA|PHI\b/i, 1],
      [/subprocessor/i, 1],
    ],
  },
];

const MONTHS =
  '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
const DATE_RE = new RegExp(`\\b${MONTHS}\\s+\\d{1,2},\\s+\\d{4}\\b`, 'g');
const CURRENCY_RE = /(?:USD\s*|\$\s*)(\d[\d,]*(?:\.\d{1,2})?)/g;

interface DateCandidate {
  value: string;
  start: number;
  end: number;
  label: string;
  weight: number;
}

const SEVERITY_WEIGHT: Record<RiskSeverity, number> = { high: 9, medium: 5, low: 2 };

function countMatches(text: string, rule: TypeRule): number {
  return rule.patterns.reduce(
    (score, [pattern, weight]) => (pattern.test(text) ? score + weight : score),
    0,
  );
}

function classify(text: string): { kind: DocKind; label: string; confidence: number } {
  let best = { kind: 'general' as DocKind, label: 'General Business Correspondence', score: 0 };
  for (const rule of TYPE_RULES) {
    const score = countMatches(text, rule);
    if (score > best.score) {
      best = { kind: rule.kind, label: rule.label, score };
    }
  }
  let label = best.label;
  if (
    best.kind === 'msa' &&
    !/master services agreement|\bMSA\b/i.test(text) &&
    /non-disclosure|\bNDA\b|confidential information/i.test(text)
  ) {
    label = 'Confidentiality Agreement (NDA)';
  }
  const confidence =
    best.kind === 'general' ? 74 : Math.min(98, 78 + best.score * 2);
  return { kind: best.kind, label, confidence };
}

function cleanName(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/[.;,]+$/, '')
    .replace(/\s+(hereby|has|submits|invites|is|shall)\b.*$/i, '')
    .trim();
}

function extractCounterparty(text: string): { value: string; start: number } | null {
  const rules: RegExp[] = [
    /and\s+([A-Z][^()]{2,100}?)\s*\((?:"|“)?(?:Supplier|Vendor|Client|Customer|Partner)/,
    /(?:^|\n)\s*(?:From|Issued by|Submitted by|Vendor|Supplier|Counterparty|Client|Customer)\s*:\s*([^\n]{2,90})/i,
    /(?:issued by|submitted by|counterparty is)\s+([A-Z][A-Za-z0-9&.,'-]*(?:\s+[A-Z][A-Za-z0-9&.,'-]*){0,5})/,
    /between\s+.{2,90}?\s+and\s+([A-Z][^.\n]{2,60}?)(?:\.(?:\s|$)|\n|,|$)/,
  ];
  for (const rule of rules) {
    const match = rule.exec(text);
    if (match?.[1] && match.index !== undefined) {
      let raw = match[1].split(',')[0];
      raw = cleanName(raw);
      if (raw.length >= 3 && raw.length <= 80 && !/minutehouse/i.test(raw)) {
        const start = text.indexOf(raw, match.index);
        return { value: raw, start: start >= 0 ? start : match.index };
      }
    }
  }
  return null;
}

function extractExposure(text: string): { raw: string; start: number } | null {
  const candidates: Array<{ raw: string; start: number; score: number }> = [];
  CURRENCY_RE.lastIndex = 0;
  let match = CURRENCY_RE.exec(text);
  while (match) {
    const raw = match[1];
    const start = match.index + match[0].indexOf(raw);
    const before = text.slice(Math.max(0, start - 100), start).toLowerCase();
    const after = text.slice(start + raw.length, start + raw.length + 80).toLowerCase();
    const context = `${before} ${after}`;
    let score = 0;
    if (/exposure|impact|loss|shortage|claim\b|penalt/.test(context)) score += 5;
    if (/contract value|annual (?:fee|value|program)|program fee|total fees|purchase price/.test(context))
      score += 4;
    if (/coverage|insurance|per occurrence|liability cap|limit of liability/.test(context)) score -= 4;
    if (/invoice|payment|amount|value|fee/.test(context)) score += 1;
    candidates.push({ raw, start, score });
    match = CURRENCY_RE.exec(text);
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || a.start - b.start);
  return candidates[0];
}

function classifyDate(before: string): { label: string; weight: number } {
  const context = before.toLowerCase();
  if (/renew/.test(context)) return { label: 'Renewal date', weight: 100 };
  if (/submission (?:deadline|date)|submit(?:ted)? by|responses? (?:are )?due|proposal due/.test(context))
    return { label: 'Submission deadline', weight: 98 };
  if (/released by|response by|due by|due on|deadline/.test(context))
    return { label: 'Response deadline', weight: 96 };
  if (/stop on|line will stop|line-down/.test(context))
    return { label: 'Line-stop risk', weight: 82 };
  if (/notice/.test(context)) return { label: 'Notice window', weight: 72 };
  if (/effective/.test(context)) return { label: 'Effective date', weight: 70 };
  if (/delivered (?:to [^.]{0,45} )?on|delivery date/.test(context))
    return { label: 'Delivery date', weight: 54 };
  if (/\bdate\s*:/.test(context)) return { label: 'Document date', weight: 40 };
  return { label: 'Key date', weight: 12 };
}

function extractDates(text: string): DateCandidate[] {
  const candidates: DateCandidate[] = [];
  const seen = new Set<string>();
  DATE_RE.lastIndex = 0;
  let match = DATE_RE.exec(text);
  while (match) {
    const value = match[0];
    if (!seen.has(value)) {
      seen.add(value);
      const before = text.slice(Math.max(0, match.index - 110), match.index);
      const { label, weight } = classifyDate(before);
      candidates.push({
        value,
        start: match.index,
        end: match.index + value.length,
        label,
        weight,
      });
    }
    match = DATE_RE.exec(text);
  }
  return candidates.sort((a, b) => b.weight - a.weight || a.start - b.start).slice(0, 3);
}

function extractGoverningLaw(text: string): { value: string; start: number } | null {
  const rules: RegExp[] = [
    /governed by and construed in accordance with the laws of(?: the State of)?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
    /governing law[^:\n]*:\s*(?:the )?(?:State of\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i,
    /laws of (?:the State of )?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/,
  ];
  for (const rule of rules) {
    const match = rule.exec(text);
    if (match?.[1] && match.index !== undefined) {
      const value = cleanName(match[1]);
      const start = text.indexOf(value, match.index);
      return { value, start: start >= 0 ? start : match.index };
    }
  }
  return null;
}

function extractReference(text: string): { value: string; start: number } | null {
  const rule =
    /(?:RFP Reference|Reference|Claim)\s*[:#]?\s*(?:Claim\s+)?([A-Z]{2,}[A-Z0-9]*(?:-[A-Z0-9]+)+)/;
  const match = rule.exec(text);
  if (match?.[1] && match.index !== undefined) {
    const start = text.indexOf(match[1], match.index);
    return { value: match[1], start: start >= 0 ? start : match.index };
  }
  return null;
}

function extractSimple(
  text: string,
  pattern: RegExp,
): { value: string; start: number } | null {
  const match = pattern.exec(text);
  if (match?.[0] && match.index !== undefined) {
    return { value: match[0], start: match.index };
  }
  return null;
}

function makeCitation(
  id: string,
  label: string,
  start: number,
  end: number,
  kind: 'entity' | 'risk',
  text: string,
): Citation {
  return {
    id,
    label,
    quote: snippet(text, start, end),
    start,
    end,
    kind,
  };
}

function priorityFor(text: string): { priority: Priority; slaHours: number; slaLabel: string } {
  if (/\burgent\b|immediate|asap|line[- ]down|line will stop|escalat/i.test(text)) {
    return { priority: 'P1', slaHours: 4, slaLabel: 'P1 · 4 hour response' };
  }
  if (/claim|breach|indemnif|uncapped|deadline|renewal|SOC 2|incident response/i.test(text)) {
    return { priority: 'P2', slaHours: 24, slaLabel: 'P2 · 24 hour response' };
  }
  return { priority: 'P3', slaHours: 72, slaLabel: 'P3 · 72 hour response' };
}

function riskLevelFor(score: number): RiskLevel {
  if (score >= 80) return 'Critical';
  if (score >= 60) return 'Elevated';
  if (score >= 40) return 'Moderate';
  return 'Low';
}

interface RiskBuilder {
  text: string;
  flags: RiskFlag[];
}

function addRisk(
  builder: RiskBuilder,
  flag: { id: string; label: string; severity: RiskSeverity; detail: string },
  pattern: RegExp,
) {
  const match = pattern.exec(builder.text);
  if (!match || match.index === undefined) return;
  const start = match.index;
  const end = match.index + match[0].length;
  builder.flags.push({
    ...flag,
    quote: snippet(builder.text, start, end),
    start,
    end,
  });
}

function buildRiskFlags(
  text: string,
  priority: Priority,
  entities: ExtractedEntity[],
): RiskFlag[] {
  const builder: RiskBuilder = { text, flags: [] };
  const hasSSN = entities.some((entity) => entity.kind === 'pii-ssn');
  const hasTax = entities.some((entity) => entity.kind === 'pii-tax');
  const uncapped = /uncapped|unlimited liability/i.test(text);

  if (/indemnif/i.test(text)) {
    addRisk(
      builder,
      {
        id: 'indemnity',
        label: uncapped ? 'Uncapped indemnity' : 'Indemnity clause',
        severity: uncapped ? 'high' : 'medium',
        detail: uncapped
          ? 'Indemnity obligations are uncapped and survive termination; exceeds the 12-month fee-cap guardrail.'
          : 'Indemnity language requires legal review against the commercial playbook.',
      },
      /indemnif[^.]{0,190}/i,
    );
  }

  if (/auto(?:matic(?:ally)?)? renew|renewal/i.test(text)) {
    addRisk(
      builder,
      {
        id: 'renewal',
        label: 'Auto-renewal obligation',
        severity: 'medium',
        detail: 'Agreement auto-renews unless written non-renewal notice is served within the notice window.',
      },
      /(?:auto(?:matic(?:ally)?)? renew|renewal)[^.]{0,150}/i,
    );
  }

  if (/banking change|remittance|wire instructions|payment instruction/i.test(text)) {
    addRisk(
      builder,
      {
        id: 'payment-change',
        label: 'Payment instruction change',
        severity: 'high',
        detail: 'Remittance and banking changes require dual approval before any payment instruction update.',
      },
      /(?:banking change|remittance|wire instructions|payment instruction)[^.]{0,150}/i,
    );
  }

  if (hasSSN || hasTax) {
    const piiEntity = entities.find((entity) => entity.kind === 'pii-ssn') ??
      entities.find((entity) => entity.kind === 'pii-tax');
    builder.flags.push({
      id: 'pii',
      label: 'PII exposure',
      severity: 'high',
      detail: 'Document contains SSN or Tax ID values that require field-level masking for non-admin principals.',
      quote: piiEntity?.citation?.quote,
      start: piiEntity?.citation?.start,
      end: piiEntity?.citation?.end,
    });
  }

  if (priority === 'P1') {
    addRisk(
      builder,
      {
        id: 'accelerated-sla',
        label: 'Accelerated response SLA',
        severity: 'high',
        detail: 'Counterparty expects an accelerated response; the operating window is under 24 hours.',
      },
      /\burgent\b[^\n]{0,90}|line will stop[^.]{0,90}/i,
    );
  }

  if (/shortage|discrepancy/i.test(text)) {
    addRisk(
      builder,
      {
        id: 'discrepancy',
        label: 'Commercial discrepancy',
        severity: 'high',
        detail: 'Reported shipment shortage carries line-down exposure and requires evidence validation before approval.',
      },
      /(?:shortage of|shortage|discrepancy)[^.]{0,170}/i,
    );
  }

  if (/SOC 2|ISO 27001|subprocessor|HIPAA|PHI\b/i.test(text)) {
    addRisk(
      builder,
      {
        id: 'security',
        label: 'Security assurance review',
        severity: /HIPAA|PHI\b/i.test(text) ? 'high' : 'medium',
        detail: 'Counterparty requires certification evidence, PHI controls, and subprocessor disclosures.',
      },
      /(?:SOC 2|ISO 27001|subprocessor|HIPAA|PHI)[^.]{0,150}/i,
    );
  }

  if (/incident response|notification timeline|within 24 hours of/i.test(text)) {
    addRisk(
      builder,
      {
        id: 'incident-sla',
        label: 'Incident notification SLA',
        severity: 'medium',
        detail: 'A 24-hour incident notification commitment is requested; validate against the current IR playbook.',
      },
      /(?:incident response|notification timeline|within 24 hours)[^.]{0,160}/i,
    );
  }

  if (/cyber liability|insurance/i.test(text)) {
    addRisk(
      builder,
      {
        id: 'insurance',
        label: 'Cyber coverage evidence',
        severity: 'medium',
        detail: 'Cyber liability coverage evidence must be refreshed before the counterparty deadline.',
      },
      /(?:cyber liability|insurance)[^.]{0,150}/i,
    );
  }

  const severityOrder: Record<RiskSeverity, number> = { high: 0, medium: 1, low: 2 };
  return builder.flags
    .sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity])
    .slice(0, 5);
}

function computeRiskScore(kind: DocKind, flags: RiskFlag[]): number {
  const base: Record<DocKind, number> = { msa: 48, claim: 62, rfp: 44, general: 36 };
  const score = flags.reduce((sum, flag) => sum + SEVERITY_WEIGHT[flag.severity], base[kind]);
  return Math.min(96, Math.max(12, score));
}

function buildDraft(
  kind: DocKind,
  values: {
    counterparty: string;
    exposure: string;
    deadline: string;
    reference: string;
    law: string;
    title: string;
    hasIndemnity: boolean;
    hasUncappedIndemnity: boolean;
    hasRenewal: boolean;
  },
): { subject: string; body: string; marginNote: string; summary: string } {
  const {
    counterparty,
    exposure,
    deadline,
    reference,
    law,
    title,
    hasIndemnity,
    hasUncappedIndemnity,
    hasRenewal,
  } = values;

  if (kind === 'msa') {
    const liabilitySummary = hasUncappedIndemnity
      ? 'Indemnity obligations in Section 9.2 are uncapped and survive termination.'
      : hasIndemnity
        ? 'Indemnity language is present and requires legal review against the commercial playbook.'
        : 'No uncapped indemnity provision was detected in this intake pass.';
    const reviewFocus = hasUncappedIndemnity
      ? 'with specific attention to the indemnification provisions in Section 9.2 and the renewal mechanics'
      : 'including liability, renewal mechanics, and confidentiality obligations';
    const marginNote = hasUncappedIndemnity
      ? `Internal · Legal review required. The uncapped indemnity at Section 9.2 sits outside the 12-month fee-cap guardrail and creates ${exposure} of program exposure. Do not counter-sign. Auto-renewal notice must be served by January 14, 2028 if the business intends to exit. Owner: Commercial Legal.`
      : `Internal · Legal review required. No uncapped indemnity was detected; confirm the liability cap, renewal notice, and confidentiality terms before counter-signature. Track the ${deadline} date for renewal or expiration. Owner: Commercial Legal.`;
    return {
      subject: `RE: ${title} — Minutehouse / ${counterparty}`,
      body: `Hello,

Thank you for sending ${title} for review. We have logged the agreement${reference !== '—' ? ` under ${reference}` : ''} and completed our initial intake review.

Our team is reviewing the commercial terms, ${reviewFocus}. We will return a consolidated redline with any required clarifications. For planning purposes, we have noted the fixed annual program fee of ${exposure} and the ${hasRenewal ? 'renewal date' : 'next tracked date'} of ${deadline}.

Please direct any scheduling questions to Commercial Operations. We will confirm the assigned legal reviewer within one business day.

Best regards,
Commercial Operations
Minutehouse, Inc.`,
      summary: `${counterparty} submitted "${title}" with a fixed annual program fee of ${exposure}. ${liabilitySummary} ${hasRenewal ? `The agreement auto-renews on ${deadline}` : `The next tracked date is ${deadline}`}, and governing law is ${law}. Route the redline to Legal before counter-signature.`,
      marginNote,
    };
  }

  if (kind === 'claim') {
    return {
      subject: `ACK — ${reference !== '—' ? `Claim ${reference}` : 'Supply-Chain Discrepancy'} / ${counterparty}`,
      body: `Hello,

We acknowledge receipt of the discrepancy claim${reference !== '—' ? ` ${reference}` : ''} and the reported shipment discrepancy. We have opened a priority review and assigned it to our Supply Assurance team.

We will validate the proof of delivery, seal records, and supporting shipment evidence, and we will confirm the replacement allocation path. Given the stated operational risk, we are targeting a written response within 24 hours and will provide a named resolution owner in that update.

Please send any additional dock photos or carrier correspondence to this thread. We will keep the ${deadline} response window in view.

Best regards,
Supply Assurance
Minutehouse, Inc.`,
      summary: `${counterparty} has filed a priority discrepancy claim${reference !== '—' ? ` (${reference})` : ''}, asserting ${exposure} in commercial impact. The counterparty requires a response by ${deadline} to avoid operational disruption. Validate proof of delivery and supporting evidence before approval.`,
      marginNote: `Internal · Supply Assurance to validate POD exception, seal records, and supporting shipment evidence before reserving ${exposure}. Recommend provisional accrual and a replacement allocation plan. Escalate to VP Supply Chain if the response window closes on ${deadline} without resolution.`,
    };
  }

  if (kind === 'rfp') {
    return {
      subject: `RE: ${reference !== '—' ? reference : 'Enterprise RFP'} — Minutehouse Security Response`,
      body: `Hello,

Thank you for the opportunity to respond to ${reference !== '—' ? reference : 'the security questionnaire'}. We have logged the submission and assigned ownership to our Security Assurance team.

We will provide responses covering encryption controls, SOC 2 Type II and ISO 27001 evidence, subprocessor disclosures, access management, incident notification, business continuity, and cyber liability coverage. Our target is to submit a complete response package by ${deadline}.

If the portal supports it, please confirm whether supporting evidence may be uploaded as appendices. We will coordinate any clarification calls through this thread.

Best regards,
Security Assurance
Minutehouse, Inc.`,
      summary: `${counterparty} has issued a security questionnaire with an estimated annual value of ${exposure}. Responses are due ${deadline}. The evaluation focuses on PHI encryption, SOC 2 Type II, subprocessor disclosures, incident notification, and cyber coverage. Assign response ownership to Security Assurance.`,
      marginNote: `Internal · Security Assurance owns the response package. Confirm SOC 2 Type II exceptions, PHI subprocessor list, and feasibility of the 24-hour incident notification SLA. Cyber certificate of insurance must be refreshed before submission on ${deadline}.`,
    };
  }

  return {
    subject: `RE: Inbound document — ${counterparty}`,
    body: `Hello,

Thank you for your message. We have received the document and completed an initial intake review.

We are confirming the appropriate review owner and will follow up with any clarifying questions. For reference, we have logged ${exposure !== '—' ? `a stated commercial value of ${exposure}` : 'the document for commercial review'}${deadline !== '—' ? ` and the next tracked date of ${deadline}` : ''}.

Please reply to this thread with any additional context or attachments.

Best regards,
Commercial Operations
Minutehouse, Inc.`,
    summary: `Intake classified this document as general business correspondence from ${counterparty}. Key commercial exposure is ${exposure}, with the next tracked date on ${deadline}. Confirm ownership and route to the appropriate review queue.`,
    marginNote: `Internal · Triage ownership pending. Validate counterparty identity and commercial exposure of ${exposure} before any outbound commitment.`,
  };
}

export function analyzeDocument(document: IncomingDocument): IntakeAnalysis {
  const text = document.text;
  const classification = classify(text);
  const priority = priorityFor(text);

  const entities: ExtractedEntity[] = [];
  const citations: Citation[] = [];

  const pushEntity = (
    entity: Omit<ExtractedEntity, 'citation'>,
    range: { start: number; end: number } | null,
  ) => {
    let citation: Citation | undefined;
    if (range) {
      citation = makeCitation(
        `cite_${entity.id}`,
        entity.label,
        range.start,
        range.end,
        'entity',
        text,
      );
      citations.push(citation);
    }
    entities.push({ ...entity, citation });
  };

  const counterparty = extractCounterparty(text);
  if (counterparty) {
    pushEntity(
      {
        id: 'counterparty',
        label: 'Counterparty',
        value: counterparty.value,
        rawValue: counterparty.value,
        confidence: 97,
        kind: 'text',
      },
      { start: counterparty.start, end: counterparty.start + counterparty.value.length },
    );
  }

  const exposure = extractExposure(text);
  if (exposure) {
    pushEntity(
      {
        id: 'exposure',
        label: 'Dollar exposure',
        value: formatCurrency(exposure.raw),
        rawValue: exposure.raw,
        confidence: 95,
        kind: 'currency',
      },
      { start: exposure.start, end: exposure.start + exposure.raw.length },
    );
  }

  const dates = extractDates(text);
  dates.forEach((date, index) => {
    const id = index === 0 ? 'deadline' : `date_${index + 1}`;
    pushEntity(
      {
        id,
        label: index === 0 ? date.label : date.label,
        value: date.value,
        rawValue: date.value,
        confidence: Math.min(97, 88 + date.weight / 10),
        kind: 'date',
      },
      { start: date.start, end: date.end },
    );
  });

  const law = extractGoverningLaw(text);
  if (law) {
    pushEntity(
      {
        id: 'governing_law',
        label: 'Governing law',
        value: law.value,
        rawValue: law.value,
        confidence: 91,
        kind: 'text',
      },
      { start: law.start, end: law.start + law.value.length },
    );
  }

  const ssn = extractSimple(text, /\b\d{3}-\d{2}-\d{4}\b/);
  if (ssn) {
    pushEntity(
      {
        id: 'ssn',
        label: 'SSN',
        value: ssn.value,
        rawValue: ssn.value,
        confidence: 99,
        kind: 'pii-ssn',
      },
      { start: ssn.start, end: ssn.start + ssn.value.length },
    );
  }

  const taxId = extractSimple(text, /\b\d{2}-\d{7}\b/);
  if (taxId) {
    pushEntity(
      {
        id: 'tax_id',
        label: 'Federal Tax ID',
        value: taxId.value,
        rawValue: taxId.value,
        confidence: 97,
        kind: 'pii-tax',
      },
      { start: taxId.start, end: taxId.start + taxId.value.length },
    );
  }

  const reference = extractReference(text);
  if (reference) {
    pushEntity(
      {
        id: 'reference',
        label: 'Reference',
        value: reference.value,
        rawValue: reference.value,
        confidence: 94,
        kind: 'reference',
      },
      { start: reference.start, end: reference.start + reference.value.length },
    );
  }

  const email = extractSimple(text, /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i);
  if (email) {
    pushEntity(
      {
        id: 'email',
        label: 'Contact email',
        value: email.value,
        rawValue: email.value,
        confidence: 96,
        kind: 'email',
      },
      { start: email.start, end: email.start + email.value.length },
    );
  }

  const phone = extractSimple(text, /\+?1?\s?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/);
  if (phone) {
    pushEntity(
      {
        id: 'phone',
        label: 'Contact phone',
        value: phone.value.trim(),
        rawValue: phone.value.trim(),
        confidence: 92,
        kind: 'phone',
      },
      { start: phone.start, end: phone.start + phone.value.length },
    );
  }

  const riskFlags = buildRiskFlags(text, priority.priority, entities);
  for (const flag of riskFlags) {
    if (flag.start !== undefined && flag.end !== undefined) {
      const overlapsEntity = citations.some(
        (citation) =>
          citation.kind === 'entity' &&
          citation.start === flag.start &&
          citation.end === flag.end,
      );
      if (!overlapsEntity) {
        citations.push(
          makeCitation(`cite_risk_${flag.id}`, flag.label, flag.start, flag.end, 'risk', text),
        );
      }
    }
  }

  const riskScore = computeRiskScore(classification.kind, riskFlags);
  const deadlineEntity = entities.find((entity) => entity.id === 'deadline');

  const draft = buildDraft(classification.kind, {
    counterparty: entities.find((entity) => entity.id === 'counterparty')?.value ?? 'the counterparty',
    exposure: entities.find((entity) => entity.id === 'exposure')?.value ?? '—',
    deadline: deadlineEntity?.value ?? 'the stated deadline',
    reference: entities.find((entity) => entity.id === 'reference')?.value ?? '—',
    law: law?.value ?? 'not specified',
    title: document.title,
    hasIndemnity: /indemnif/i.test(text),
    hasUncappedIndemnity: /uncapped|unlimited liability/i.test(text),
    hasRenewal: /auto(?:matic(?:ally)?)? renew|renewal/i.test(text),
  });

  return {
    kind: classification.kind,
    kindLabel: classification.label,
    kindConfidence: classification.confidence,
    priority: priority.priority,
    slaHours: priority.slaHours,
    slaLabel: priority.slaLabel,
    riskScore,
    riskLevel: riskLevelFor(riskScore),
    riskFlags,
    entities,
    citations,
    summary: draft.summary,
    marginNote: draft.marginNote,
    draftSubject: draft.subject,
    draftBody: draft.body,
  };
}

export const PIPELINE_STEPS = [
  'Normalize source & OCR layer',
  'Classify document family',
  'Extract structured entities',
  'Resolve citation spans',
  'Draft outbound response',
] as const;
