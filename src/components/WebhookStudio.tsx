import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Braces,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  Radio,
  RotateCcw,
  Send,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Webhook,
  XCircle,
} from 'lucide-react';
import type {
  AuditEntry,
  DeliveryAttempt,
  DeliveryStatus,
  DestinationId,
  DispatchedEvent,
  IncomingDocument,
  IntakeAnalysis,
  Role,
} from '../types';
import { DESTINATIONS, buildEventPayload, createAuditEntry, getDestination } from '../lib/integrations';
import { SIGNING_SECRET, maskSecret, signWebhook, signatureHeader } from '../lib/crypto';
import { getRole } from '../lib/rbac';
import { formatTime, makeEventId, sleep } from '../lib/format';
import { useCopy } from '../hooks/useCopy';
import { JsonCode, MonoBlock } from './CodeBlock';

interface WebhookStudioProps {
  doc: IncomingDocument | null;
  analysis: IntakeAnalysis | null;
  role: Role;
  onAudit: (entry: AuditEntry) => void;
}

const DEST_ICON = {
  hubspot: Database,
  netsuite: Server,
  slack: MessageSquare,
} as const;

const DEST_ICON_STYLE: Record<DestinationId, string> = {
  hubspot: 'border-orange-200 bg-orange-50 text-orange-600',
  netsuite: 'border-emerald-200 bg-emerald-50 text-emerald-600',
  slack: 'border-violet-200 bg-violet-50 text-violet-600',
};

const BASE_LATENCY: Record<DestinationId, number> = {
  hubspot: 214,
  netsuite: 348,
  slack: 142,
};

interface AttemptPlan {
  status: number;
  wait: number;
  latency: number;
  detail: string;
}

export function WebhookStudio({ doc, analysis, role, onAudit }: WebhookStudioProps) {
  const caps = getRole(role).capabilities;
  const [destinationId, setDestinationId] = useState<DestinationId>('hubspot');
  const [simulateRetry, setSimulateRetry] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [attempts, setAttempts] = useState<DeliveryAttempt[]>([]);
  const [lastDispatched, setLastDispatched] = useState<DispatchedEvent | null>(null);
  const [overrideEnabled, setOverrideEnabled] = useState(false);
  const [overrideDraft, setOverrideDraft] = useState('');
  const [revealSecret, setRevealSecret] = useState(false);
  const [eventId, setEventId] = useState(() => makeEventId());
  const [eventTimestamp, setEventTimestamp] = useState(() => Math.floor(Date.now() / 1000));
  const dispatchToken = useRef(0);
  const { copied, copy } = useCopy();

  const destination = getDestination(destinationId);

  useEffect(() => {
    dispatchToken.current += 1;
    setDispatching(false);
    setAttempts([]);
    setLastDispatched(null);
    setOverrideEnabled(false);
    setOverrideDraft('');
    setRevealSecret(false);
    setEventId(makeEventId(Date.now() + Math.floor(Math.random() * 4096)));
    setEventTimestamp(Math.floor(Date.now() / 1000));
  }, [doc?.id, destinationId, role]);

  const payload = useMemo(() => {
    if (!doc || !analysis) return null;
    return buildEventPayload({
      destinationId,
      document: doc,
      analysis,
      role,
      eventId,
      timestamp: eventTimestamp,
    });
  }, [doc, analysis, destinationId, role, eventId, eventTimestamp]);

  const generatedBody = useMemo(
    () => (payload ? JSON.stringify(payload, null, 2) : ''),
    [payload],
  );

  const overrideError = useMemo(() => {
    if (!overrideEnabled) return null;
    if (!overrideDraft.trim()) return 'Override body is empty.';
    try {
      JSON.parse(overrideDraft);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : 'Invalid JSON payload.';
    }
  }, [overrideEnabled, overrideDraft]);

  const activeBody =
    overrideEnabled && !overrideError ? overrideDraft : generatedBody;
  const signature = useMemo(
    () => (activeBody ? signWebhook(eventTimestamp, activeBody) : ''),
    [activeBody, eventTimestamp],
  );
  const headerValue = signatureHeader(eventTimestamp, signature);
  const secretDisplay =
    caps.viewSecret && revealSecret ? SIGNING_SECRET : maskSecret(SIGNING_SECRET);

  const canDispatch =
    Boolean(doc && analysis) &&
    !dispatching &&
    !(overrideEnabled && overrideError) &&
    caps.dispatch;

  const runDispatch = async (action: 'DISPATCH' | 'REPLAY') => {
    if (!doc || !analysis || dispatching) return;
    if (overrideEnabled && overrideError) return;
    if (action === 'REPLAY' && !caps.replay) return;

    let event: DispatchedEvent;
    if (action === 'REPLAY' && lastDispatched) {
      event = lastDispatched;
    } else {
      if (!activeBody || !signature) return;
      event = {
        eventId,
        body: activeBody,
        signature,
        timestamp: eventTimestamp,
        destinationId,
        role,
        documentId: doc.id,
      };
    }

    const token = dispatchToken.current + 1;
    dispatchToken.current = token;
    setDispatching(true);
    setAttempts([]);

    const base = BASE_LATENCY[event.destinationId];
    const plan: AttemptPlan[] = simulateRetry
      ? [
          {
            status: 503,
            wait: 0,
            latency: base + 628,
            detail: 'Downstream 503 · upstream connect timeout',
          },
          {
            status: 503,
            wait: 800,
            latency: base + 889,
            detail: 'Retry 1 · exponential backoff 800 ms',
          },
          {
            status: 200,
            wait: 1600,
            latency: base,
            detail: 'Retry 2 · downstream recovered, request accepted',
          },
        ]
      : [
          {
            status: 200,
            wait: 0,
            latency: base,
            detail: 'Delivery accepted by destination',
          },
        ];

    let waited = 0;
    let totalLatency = 0;
    for (let index = 0; index < plan.length; index += 1) {
      const step = plan[index];
      if (step.wait > waited) {
        await sleep(step.wait - waited);
        waited = step.wait;
      }
      if (token !== dispatchToken.current) return;
      totalLatency += step.latency;
      const attempt: DeliveryAttempt = {
        attempt: index + 1,
        status: step.status,
        latencyMs: step.latency,
        at: new Date().toISOString(),
        detail: step.detail,
        scheduledDelayMs: step.wait,
      };
      setAttempts((previous) => [...previous, attempt]);
    }

    if (token !== dispatchToken.current) return;

    const final = plan[plan.length - 1];
    const status: DeliveryStatus =
      final.status === 200
        ? plan.length > 1
          ? 'RETRY_RECOVERED'
          : 'DELIVERED'
        : 'FAILED';
    const createdAt = new Date().toISOString();
    const entry = createAuditEntry({
      eventId: event.eventId,
      documentId: event.documentId,
      destinationId: event.destinationId,
      action,
      role: event.role,
      status,
      httpStatus: final.status,
      attempts: plan.length,
      latencyMs: waited + totalLatency,
      signature: event.signature,
      createdAt,
    });
    onAudit(entry);
    setLastDispatched(event);
    setDispatching(false);
  };

  const lastAttempt = attempts.length > 0 ? attempts[attempts.length - 1] : null;
  const resultLabel = dispatching
    ? null
    : lastAttempt
      ? lastAttempt.status === 200
        ? attempts.length > 1
          ? 'Recovered after exponential retry'
          : 'Delivered successfully'
        : 'Delivery failed'
      : null;

  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            Outbound integration &amp; webhook inspector
          </h2>
        </div>
        <div className="hidden items-center gap-1.5 sm:flex">
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-700">
            <Radio className="h-3 w-3" />
            Transport healthy
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600">
            <ShieldCheck className="h-3 w-3" />
            HMAC-SHA256
          </span>
        </div>
      </div>

      <div className="space-y-3 p-4">
        <div className="grid gap-2 sm:grid-cols-3">
          {DESTINATIONS.map((item) => {
            const Icon = DEST_ICON[item.id];
            const active = item.id === destinationId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDestinationId(item.id)}
                aria-pressed={active}
                className={`rounded-lg border p-2.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 ${
                  active
                    ? 'border-indigo-300 bg-indigo-50/40 ring-1 ring-indigo-200'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${DEST_ICON_STYLE[item.id]}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11.5px] font-semibold text-slate-900">
                      {item.name}
                    </div>
                    <div className="truncate text-[9.5px] text-slate-500">{item.lane}</div>
                  </div>
                  {active ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1 font-mono text-[8.5px] text-slate-500">
                  <span className="rounded bg-white px-1 font-semibold text-slate-600 ring-1 ring-slate-200">
                    POST
                  </span>
                  <span>{item.region}</span>
                  <span className="text-slate-300">·</span>
                  <span>p95 {item.p95}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9px] font-semibold text-slate-600">
              {destination.method}
            </span>
            <code
              className="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-600"
              title={destination.endpoint}
            >
              {destination.endpoint}
            </code>
            <span className="chip">{destination.region}</span>
            <span className="chip">p95 {destination.p95}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[9.5px] text-slate-500">
            <span>{destination.description}</span>
            <span className="hidden text-slate-300 sm:inline">·</span>
            <span className="font-mono text-[9px] text-slate-400">{destination.auth}</span>
          </div>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/60 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <ArrowRightLeft className="h-3.5 w-3.5 text-slate-500" />
                <span className="eyebrow">Field mapping</span>
              </div>
              <div className="flex items-center gap-1.5">
                {!caps.overrideSchema ? (
                  <span className="inline-flex items-center gap-0.5 rounded border border-rose-200 bg-rose-50 px-1 py-0 font-mono text-[8px] font-semibold text-rose-700">
                    <Lock className="h-2.5 w-2.5" />
                    403
                  </span>
                ) : null}
                <button
                  type="button"
                  disabled={!caps.overrideSchema || !analysis}
                  onClick={() => {
                    if (!overrideEnabled) {
                      setOverrideDraft(generatedBody);
                      setOverrideEnabled(true);
                    } else {
                      setOverrideEnabled(false);
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-1 text-[9.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    overrideEnabled
                      ? 'border-amber-300 bg-amber-50 text-amber-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:text-indigo-700'
                  }`}
                  title={
                    caps.overrideSchema
                      ? 'Override the generated integration payload'
                      : 'Schema override requires tenant admin capability'
                  }
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  {overrideEnabled ? 'Editing override' : 'Schema override'}
                </button>
              </div>
            </div>

            {!caps.overrideSchema ? (
              <div className="flex items-start gap-1.5 border-b border-rose-100 bg-rose-50/50 px-3 py-1.5 text-[9px] leading-3.5 text-rose-700">
                <Lock className="mt-0.5 h-2.5 w-2.5 shrink-0" />
                {role === 'external'
                  ? '403 Field Redacted by Policy · schema override is disabled for external client portal principals.'
                  : 'Schema override requires tenant admin capability. Operations reviewers may dispatch mapped fields only.'}
              </div>
            ) : null}

            {overrideEnabled ? (
              <div className="p-3">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                    Payload override · JSON
                  </span>
                  <button
                    type="button"
                    className="btn-ghost py-0 text-[9px]"
                    onClick={() => setOverrideDraft(generatedBody)}
                  >
                    Reset to generated
                  </button>
                </div>
                <textarea
                  value={overrideDraft}
                  onChange={(event) => setOverrideDraft(event.target.value)}
                  spellCheck={false}
                  className="field scroll-thin min-h-[210px] resize-y font-mono text-[10px] leading-4"
                />
                {overrideError ? (
                  <div className="mt-1.5 flex items-start gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[9px] text-rose-700">
                    <AlertTriangle className="mt-0.5 h-2.5 w-2.5 shrink-0" />
                    Invalid JSON: {overrideError}
                  </div>
                ) : (
                  <div className="mt-1.5 flex items-center gap-1 text-[9px] text-emerald-700">
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    Signature recomputes over the override body on every keystroke.
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {destination.schema.map((row) => (
                  <div key={row.target} className="px-3 py-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <code className="truncate font-mono text-[10px] font-semibold text-slate-800">
                        {row.target}
                      </code>
                      <span className="shrink-0 rounded bg-slate-100 px-1 py-0 font-mono text-[8px] text-slate-500">
                        {row.type}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-[9px] text-slate-400">
                      <ArrowRight className="h-2.5 w-2.5 shrink-0" />
                      <code className="truncate font-mono">{row.source}</code>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-lg border border-slate-200">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/60 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <Braces className="h-3.5 w-3.5 text-slate-500" />
                <span className="eyebrow">Signed request body</span>
              </div>
              <div className="flex items-center gap-1.5">
                {!caps.viewRisk ? (
                  <span className="inline-flex items-center gap-0.5 rounded border border-rose-200 bg-rose-50 px-1 py-0 font-mono text-[8px] font-semibold text-rose-700">
                    <Lock className="h-2.5 w-2.5" />
                    risk redacted
                  </span>
                ) : null}
                <span
                  className={`rounded border px-1 py-0 font-mono text-[8px] font-semibold ${
                    overrideEnabled
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : 'border-slate-200 bg-white text-slate-500'
                  }`}
                >
                  {overrideEnabled ? 'override' : 'generated'}
                </span>
                <button
                  type="button"
                  disabled={!generatedBody}
                  onClick={() => copy('payload', activeBody)}
                  className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:text-indigo-600 disabled:opacity-40"
                  title="Copy request body"
                >
                  {copied === 'payload' ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
              </div>
            </div>
            <div className="p-3">
              {activeBody ? (
                <JsonCode text={activeBody} className="max-h-[268px]" />
              ) : (
                <div className="flex h-[180px] items-center justify-center rounded-lg border border-dashed border-slate-300 text-[10.5px] text-slate-500">
                  Select a document to stage an integration event.
                </div>
              )}

              <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] font-semibold text-slate-600">
                    X-Minutehouse-Signature
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="chip">HMAC-SHA256 · v1</span>
                    <button
                      type="button"
                      disabled={!signature}
                      onClick={() =>
                        copy('signature', `X-Minutehouse-Signature: ${headerValue}`)
                      }
                      className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:text-indigo-600 disabled:opacity-40"
                      title="Copy signature header"
                    >
                      {copied === 'signature' ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                </div>
                <MonoBlock text={headerValue || 'awaiting staged event'} className="mt-1.5 max-h-24" />
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1 text-[9px] text-slate-500">
                    <KeyRound className="h-3 w-3 shrink-0" />
                    <span className="truncate font-mono" title="Webhook signing secret">
                      {secretDisplay}
                    </span>
                    {!caps.viewSecret ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-rose-200 bg-rose-50 px-1 py-0 font-mono text-[8px] font-semibold text-rose-700">
                        <Lock className="h-2.5 w-2.5" />
                        masked
                      </span>
                    ) : null}
                  </div>
                  {caps.viewSecret ? (
                    <button
                      type="button"
                      className="btn-ghost py-0 text-[9px]"
                      onClick={() => setRevealSecret((value) => !value)}
                    >
                      {revealSecret ? (
                        <EyeOff className="h-3 w-3" />
                      ) : (
                        <Eye className="h-3 w-3" />
                      )}
                      {revealSecret ? 'Hide' : 'Reveal'}
                    </button>
                  ) : null}
                </div>
                <div className="mt-1 flex items-center justify-between font-mono text-[8.5px] text-slate-400">
                  <span>t={eventTimestamp}</span>
                  <span>signed message: t + '.' + body</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-2.5">
              <button
                type="button"
                role="switch"
                aria-label="Simulate 503 downstream timeout"
                aria-checked={simulateRetry}
                onClick={() => setSimulateRetry((value) => !value)}
                className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${
                  simulateRetry ? 'bg-indigo-600' : 'bg-slate-300'
                }`}
                title="Toggle downstream failure simulation"
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                    simulateRetry ? 'translate-x-[18px]' : 'translate-x-0.5'
                  }`}
                />
              </button>
              <div>
                <div className="text-[11px] font-semibold text-slate-800">
                  Simulate 503 downstream timeout
                </div>
                <div className="text-[9.5px] leading-4 text-slate-500">
                  Exponential retry recovery: 800 ms → 1.6 s backoff, three attempts, success on
                  attempt 3.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="btn-secondary px-2.5 py-1.5 text-[11px]"
                  disabled={!caps.replay || !lastDispatched || dispatching}
                  onClick={() => void runDispatch('REPLAY')}
                  title={
                    caps.replay
                      ? lastDispatched
                        ? 'Replay the last signed event'
                        : 'Dispatch an event before replay is available'
                      : 'Event replay is restricted by policy'
                  }
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Replay last event
                </button>
                {!caps.replay ? (
                  <span className="inline-flex items-center gap-0.5 rounded border border-rose-200 bg-rose-50 px-1 py-0.5 font-mono text-[8px] font-semibold text-rose-700">
                    <Lock className="h-2.5 w-2.5" />
                    403 Field Redacted by Policy
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                className="btn-primary px-3.5 py-1.5 text-[11.5px]"
                disabled={!canDispatch}
                onClick={() => void runDispatch('DISPATCH')}
              >
                {dispatching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {dispatching ? 'Delivering…' : 'Dispatch integration event'}
              </button>
            </div>
          </div>

          {overrideEnabled && overrideError ? (
            <div className="mt-2 flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[9.5px] text-rose-700">
              <AlertTriangle className="h-3 w-3" />
              Dispatch is blocked until the override payload is valid JSON.
            </div>
          ) : null}

          {!caps.overrideSchema ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[9px] text-slate-500">
              <Lock className="h-2.5 w-2.5 text-rose-400" />
              <span>
                Schema override is restricted by policy
                {role === 'external' ? ' (403 Field Redacted by Policy).' : '.'}
              </span>
            </div>
          ) : null}
        </div>

        <div className="overflow-hidden rounded-lg border border-slate-200">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/60 px-3 py-2">
            <div className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-slate-500" />
              <span className="eyebrow">Delivery attempt trace</span>
            </div>
            <span className="font-mono text-[9px] text-slate-400">
              {attempts.length} attempt{attempts.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="p-3">
            {attempts.length === 0 && !dispatching ? (
              <div className="flex items-center gap-2 rounded-md border border-dashed border-slate-300 px-3 py-3 text-[10px] text-slate-500">
                <Activity className="h-3.5 w-3.5 text-slate-400" />
                No delivery yet in this staging session. Dispatch to trace HTTP attempts and write
                the SQL audit row.
              </div>
            ) : (
              <div className="space-y-2">
                {attempts.map((attempt) => {
                  const success = attempt.status >= 200 && attempt.status < 300;
                  return (
                    <div
                      key={`${attempt.attempt}-${attempt.at}`}
                      className={`flex items-start gap-2 rounded-md border px-2.5 py-2 ${
                        success
                          ? 'border-emerald-200 bg-emerald-50/40'
                          : 'border-rose-200 bg-rose-50/40'
                      }`}
                    >
                      {success ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-[10.5px] font-semibold text-slate-900">
                            Attempt {attempt.attempt}
                          </span>
                          <span
                            className={`rounded border px-1 py-0 font-mono text-[8.5px] font-semibold ${
                              success
                                ? 'border-emerald-200 bg-white text-emerald-700'
                                : 'border-rose-200 bg-white text-rose-700'
                            }`}
                          >
                            {attempt.status} {success ? 'OK' : 'SERVICE UNAVAILABLE'}
                          </span>
                          <span className="ml-auto font-mono text-[9px] text-slate-500">
                            {attempt.latencyMs} ms
                          </span>
                        </div>
                        <div className="mt-0.5 text-[9.5px] text-slate-600">{attempt.detail}</div>
                        <div className="mt-0.5 font-mono text-[8.5px] text-slate-400">
                          {formatTime(attempt.at)}Z · backoff {attempt.scheduledDelayMs ?? 0} ms
                        </div>
                      </div>
                    </div>
                  );
                })}
                {dispatching ? (
                  <div className="flex items-center gap-1.5 px-1 text-[10px] text-indigo-600">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Awaiting downstream response…
                  </div>
                ) : null}
              </div>
            )}

            {resultLabel && lastDispatched ? (
              <div
                role="status"
                aria-live="polite"
                className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-2.5 py-1.5 ${
                  resultLabel === 'Delivery failed'
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold">
                  {resultLabel === 'Delivery failed' ? (
                    <XCircle className="h-3 w-3" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                  {resultLabel}
                </span>
                <span className="font-mono text-[8.5px] text-slate-500">
                  {lastDispatched.eventId} · {getDestination(lastDispatched.destinationId).name}
                </span>
                <span className="ml-auto rounded border border-white bg-white/70 px-1 py-0 font-mono text-[8px] font-semibold text-slate-600">
                  audit upsert committed
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
