import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock3,
  DollarSign,
  FileSearch,
  FileText,
  Fingerprint,
  Hash,
  Layers,
  ListTree,
  Loader2,
  Mail,
  Phone,
  Quote,
  Scale,
  ScanText,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  Citation,
  IncomingDocument,
  IntakeAnalysis,
  Role,
  RiskSeverity,
} from '../types';
import { getRole, maskSSN, maskTaxId, maskTextPII } from '../lib/rbac';
import { formatDateTimeUtc, formatRelativeTime } from '../lib/format';
import { PIPELINE_STEPS } from '../lib/analysis';
import { PolicyRedacted } from './PolicyRedacted';

interface AnalysisPanelProps {
  doc: IncomingDocument | null;
  analysis: IntakeAnalysis | null;
  role: Role;
  running: boolean;
  stage: number;
  now: number;
}

const RISK_STYLES: Record<
  RiskSeverity,
  { card: string; dot: string; badge: string; bar: string }
> = {
  high: {
    card: 'border-rose-200 bg-rose-50/50',
    dot: 'bg-rose-500',
    badge: 'border-rose-200 bg-rose-100 text-rose-700',
    bar: 'bg-rose-500',
  },
  medium: {
    card: 'border-amber-200 bg-amber-50/50',
    dot: 'bg-amber-500',
    badge: 'border-amber-200 bg-amber-100 text-amber-700',
    bar: 'bg-amber-500',
  },
  low: {
    card: 'border-slate-200 bg-slate-50',
    dot: 'bg-slate-400',
    badge: 'border-slate-200 bg-slate-100 text-slate-600',
    bar: 'bg-slate-400',
  },
};

const LEVEL_STYLES: Record<string, string> = {
  Critical: 'border-rose-200 bg-rose-50 text-rose-700',
  Elevated: 'border-amber-200 bg-amber-50 text-amber-700',
  Moderate: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  Low: 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

const LEVEL_BAR: Record<string, string> = {
  Critical: 'bg-rose-500',
  Elevated: 'bg-amber-500',
  Moderate: 'bg-indigo-500',
  Low: 'bg-emerald-500',
};

function EntityIcon({ citationId }: { citationId: string }) {
  const className = 'h-3.5 w-3.5';
  if (citationId === 'counterparty') return <Building2 className={className} />;
  if (citationId === 'governing_law') return <Scale className={className} />;
  if (citationId === 'deadline' || citationId.startsWith('date_'))
    return <CalendarClock className={className} />;
  if (citationId === 'exposure') return <DollarSign className={className} />;
  if (citationId === 'ssn' || citationId === 'tax_id') return <Fingerprint className={className} />;
  if (citationId === 'email') return <Mail className={className} />;
  if (citationId === 'phone') return <Phone className={className} />;
  if (citationId === 'reference') return <Hash className={className} />;
  return <FileText className={className} />;
}

interface Segment {
  text: string;
  citation?: Citation;
}

function buildSegments(text: string, citations: Citation[], selectedId: string | null): Segment[] {
  const sorted = citations
    .filter((citation) => citation.end > citation.start && citation.start < text.length)
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const chosen: Citation[] = [];
  let lastEnd = -1;
  for (const citation of sorted) {
    if (citation.start < lastEnd) continue;
    chosen.push(citation);
    lastEnd = citation.end;
  }

  const segments: Segment[] = [];
  let cursor = 0;
  for (const citation of chosen) {
    if (citation.start > cursor) {
      segments.push({ text: text.slice(cursor, citation.start) });
    }
    segments.push({ text: text.slice(citation.start, citation.end), citation });
    cursor = citation.end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) });
  return segments;
}

function remainingLabel(ms: number): string {
  if (ms <= 0) return 'SLA breached';
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  if (hours > 0) return `${hours}h ${minutes}m remaining`;
  return `${minutes}m remaining`;
}

function MetricCard({
  icon,
  label,
  children,
  className = '',
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-slate-200 bg-slate-50/60 p-3 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow">{label}</span>
        <span className="text-slate-400">{icon}</span>
      </div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

export function AnalysisPanel({
  doc,
  analysis,
  role,
  running,
  stage,
  now,
}: AnalysisPanelProps) {
  const [tab, setTab] = useState<'fields' | 'source'>('fields');
  const [selectedCitation, setSelectedCitation] = useState<string | null>(null);
  const caps = getRole(role).capabilities;

  useEffect(() => {
    setTab('fields');
    setSelectedCitation(null);
  }, [doc?.id]);

  useEffect(() => {
    setSelectedCitation(null);
  }, [role]);

  if (!doc) {
    return (
      <section className="panel flex min-h-[420px] items-center justify-center">
        <div className="max-w-xs px-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400">
            <ScanText className="h-5 w-5" />
          </div>
          <h2 className="mt-3 text-sm font-semibold text-slate-900">No document selected</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Select a source from the intake queue or paste custom document text to begin
            classification and extraction.
          </p>
        </div>
      </section>
    );
  }

  const showSkeleton = running || !analysis;

  const header = (
    <div className="panel-head">
      <div className="flex items-center gap-2">
        <ScanText className="h-4 w-4 text-indigo-600" />
        <h2 className="text-sm font-semibold text-slate-900">Document intelligence</h2>
      </div>
      <div className="flex items-center gap-2">
        {running ? (
          <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
            <Loader2 className="h-3 w-3 animate-spin" />
            Running intake
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
            <CheckCircle2 className="h-3 w-3" />
            Run complete
          </span>
        )}
        <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">mh-docai-4</span>
      </div>
    </div>
  );

  const identity = (
    <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-indigo-600 shadow-sm">
        <FileText className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-semibold leading-5 text-slate-900">
          {doc.title}
        </div>
        <div className="truncate font-mono text-[10.5px] text-slate-500">{doc.filename}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
          <span>{doc.channel}</span>
          <span className="text-slate-300">·</span>
          <span>{doc.pages} pages</span>
          <span className="text-slate-300">·</span>
          <span>{doc.sizeLabel}</span>
          <span className="text-slate-300">·</span>
          <span>received {formatRelativeTime(doc.receivedAt)}</span>
        </div>
      </div>
      <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
        {analysis ? (
          <>
            <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
              {analysis.kindLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-600">
              {analysis.priority} · {analysis.slaHours}h SLA
            </span>
            <span className="font-mono text-[9px] text-slate-400">
              {analysis.kindConfidence}% type confidence
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
            <Loader2 className="h-3 w-3 animate-spin" />
            Classifying
          </span>
        )}
      </div>
    </div>
  );

  if (showSkeleton) {
    const progress = Math.min(100, Math.round((stage / PIPELINE_STEPS.length) * 100));
    return (
      <section className="panel overflow-hidden">
        {header}
        <div className="space-y-4 p-4">
          {identity}
          <div className="relative overflow-hidden rounded-lg border border-indigo-200 bg-indigo-50/40 p-4">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 animate-scan bg-gradient-to-b from-indigo-300/30 to-transparent" />
            <div className="relative">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[12px] font-semibold text-indigo-800">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Running intake pipeline
                </div>
                <span className="font-mono text-[10px] text-indigo-700">{progress}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-indigo-100">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                {PIPELINE_STEPS.map((step, index) => {
                  const state = index < stage ? 'done' : index === stage ? 'active' : 'pending';
                  return (
                    <div
                      key={step}
                      className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] ${
                        state === 'active'
                          ? 'bg-white font-semibold text-indigo-700 shadow-sm'
                          : state === 'done'
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {state === 'done' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : state === 'active' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Circle className="h-3.5 w-3.5" />
                      )}
                      <span className="truncate">{step}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                <div className="h-2 w-16 animate-pulse rounded bg-slate-200" />
                <div className="mt-2 h-3.5 w-28 animate-pulse rounded bg-slate-200" />
                <div className="mt-2 h-1.5 w-full animate-pulse rounded bg-slate-100" />
              </div>
            ))}
          </div>
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="h-2 w-24 animate-pulse rounded bg-slate-200" />
            <div className="h-2.5 w-full animate-pulse rounded bg-slate-100" />
            <div className="h-2.5 w-5/6 animate-pulse rounded bg-slate-100" />
            <div className="h-2.5 w-3/4 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      </section>
    );
  }

  const dueAt = new Date(new Date(doc.receivedAt).getTime() + analysis.slaHours * 3_600_000);
  const remainingMs = dueAt.getTime() - now;
  const totalWindow = analysis.slaHours * 3_600_000;
  const elapsed = Math.min(100, Math.max(0, ((now - new Date(doc.receivedAt).getTime()) / totalWindow) * 100));
  const highFlags = analysis.riskFlags.filter((flag) => flag.severity === 'high').length;
  const mediumFlags = analysis.riskFlags.filter((flag) => flag.severity === 'medium').length;

  const displayText = caps.viewPII ? doc.text : maskTextPII(doc.text);
  const visibleCitations = analysis.citations.filter(
    (citation) => caps.viewRiskFlags || citation.kind !== 'risk',
  );
  const hiddenRiskCitations = analysis.citations.filter(
    (citation) => citation.kind === 'risk',
  ).length;
  const segments = buildSegments(displayText, visibleCitations, selectedCitation);

  const jumpToCitation = (citationId: string) => {
    setTab('source');
    setSelectedCitation(citationId);
    window.setTimeout(() => {
      window.document
        .getElementById(`citation-span-${citationId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 90);
  };

  return (
    <section className="panel overflow-hidden">
      {header}
      <div className="space-y-4 p-4">
        {identity}

        <div className="grid grid-cols-2 gap-2">
          <MetricCard icon={<Sparkles className="h-3.5 w-3.5" />} label="Document type">
            <div className="text-[12.5px] font-semibold leading-4 text-slate-900">
              {analysis.kindLabel}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-indigo-500"
                  style={{ width: `${analysis.kindConfidence}%` }}
                />
              </div>
              <span className="font-mono text-[9.5px] text-slate-500">
                {analysis.kindConfidence}%
              </span>
            </div>
          </MetricCard>

          <MetricCard icon={<Clock3 className="h-3.5 w-3.5" />} label="Priority SLA">
            <div className="flex items-center gap-1.5">
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  analysis.priority === 'P1'
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : analysis.priority === 'P2'
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : 'border-slate-200 bg-slate-100 text-slate-600'
                }`}
              >
                {analysis.priority}
              </span>
              <span className="text-[11px] font-medium text-slate-700">{analysis.slaHours}h target</span>
            </div>
            <div className="mt-1 font-mono text-[9.5px] text-slate-500">
              due {formatDateTimeUtc(dueAt.toISOString())} ·{' '}
              <span
                className={
                  remainingMs <= 0
                    ? 'font-semibold text-rose-600'
                    : remainingMs < 3_600_000
                      ? 'font-semibold text-rose-600'
                      : remainingMs < 4 * 3_600_000
                        ? 'font-semibold text-amber-600'
                        : 'font-semibold text-emerald-600'
                }
              >
                {remainingLabel(remainingMs)}
              </span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full ${
                  remainingMs <= 3_600_000 ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${elapsed}%` }}
              />
            </div>
          </MetricCard>

          <MetricCard icon={<ShieldAlert className="h-3.5 w-3.5" />} label="Risk score">
            {caps.viewRisk ? (
              <>
                <div className="flex items-end gap-1">
                  <span className="text-2xl font-semibold leading-none tracking-tight text-slate-900">
                    {analysis.riskScore}
                  </span>
                  <span className="pb-0.5 font-mono text-[10px] text-slate-400">/100</span>
                  <span
                    className={`ml-auto rounded border px-1.5 py-0.5 text-[9.5px] font-semibold ${LEVEL_STYLES[analysis.riskLevel]}`}
                  >
                    {analysis.riskLevel}
                  </span>
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${LEVEL_BAR[analysis.riskLevel]}`}
                    style={{ width: `${analysis.riskScore}%` }}
                  />
                </div>
              </>
            ) : (
              <PolicyRedacted className="mt-0.5" />
            )}
          </MetricCard>

          <MetricCard icon={<Layers className="h-3.5 w-3.5" />} label="Review signals">
            {caps.viewRiskFlags ? (
              <>
                <div className="flex items-end gap-1">
                  <span className="text-2xl font-semibold leading-none tracking-tight text-slate-900">
                    {analysis.riskFlags.length}
                  </span>
                  <span className="pb-0.5 text-[10px] text-slate-400">flags</span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {highFlags > 0 ? (
                    <span className="rounded border border-rose-200 bg-rose-50 px-1 py-0.5 text-[9px] font-semibold text-rose-700">
                      {highFlags} high
                    </span>
                  ) : null}
                  {mediumFlags > 0 ? (
                    <span className="rounded border border-amber-200 bg-amber-50 px-1 py-0.5 text-[9px] font-semibold text-amber-700">
                      {mediumFlags} medium
                    </span>
                  ) : null}
                  {analysis.riskFlags.length === 0 ? (
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-1 py-0.5 text-[9px] font-semibold text-emerald-700">
                      clear
                    </span>
                  ) : null}
                </div>
              </>
            ) : (
              <PolicyRedacted className="mt-0.5" />
            )}
          </MetricCard>
        </div>

        <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-3">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            <span className="eyebrow text-indigo-700">Intake summary</span>
            <span className="ml-auto font-mono text-[9px] text-indigo-400">
              ruleset 2026.11 ·{' '}
              {caps.viewRiskFlags
                ? analysis.citations.length
                : analysis.citations.filter((citation) => citation.kind !== 'risk').length}{' '}
              spans
            </span>
          </div>
          <p className="mt-1.5 text-[12px] leading-5 text-slate-700">{analysis.summary}</p>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setTab('fields')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                tab === 'fields'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <ListTree className="h-3.5 w-3.5" />
              Structured extraction
              <span className="rounded bg-slate-100 px-1 font-mono text-[9px] text-slate-500">
                {analysis.entities.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab('source')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                tab === 'source'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <FileSearch className="h-3.5 w-3.5" />
              Source &amp; citations
              <span className="rounded bg-slate-100 px-1 font-mono text-[9px] text-slate-500">
                {visibleCitations.length}
              </span>
            </button>
          </div>
          <span className="hidden font-mono text-[9.5px] text-slate-400 sm:inline">
            {caps.viewPII ? 'fields: unmasked' : 'field mask: pii'}
          </span>
        </div>

        {tab === 'fields' ? (
          <div className="space-y-4">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 text-slate-500" />
                  <span className="eyebrow">Risk flags</span>
                  {caps.viewRiskFlags ? (
                    <span className="rounded bg-slate-100 px-1 font-mono text-[9px] text-slate-500">
                      {analysis.riskFlags.length}
                    </span>
                  ) : null}
                </div>
                {caps.viewRiskFlags && analysis.riskFlags.length > 0 ? (
                  <span className="text-[10px] text-slate-400">ranked by severity</span>
                ) : null}
              </div>

              {caps.viewRiskFlags ? (
                analysis.riskFlags.length > 0 ? (
                  <div className="space-y-2">
                    {analysis.riskFlags.map((flag) => {
                      const style = RISK_STYLES[flag.severity];
                      return (
                        <div
                          key={flag.id}
                          className={`rounded-lg border px-3 py-2 ${style.card}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2">
                              <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
                              <div className="min-w-0">
                                <div className="text-[12px] font-semibold text-slate-900">
                                  {flag.label}
                                </div>
                                <div className="mt-0.5 text-[10.5px] leading-4 text-slate-600">
                                  {flag.detail}
                                </div>
                                {flag.quote ? (
                                  <div className="mt-1 line-clamp-2 font-mono text-[9.5px] leading-4 text-slate-500">
                                    “{caps.viewPII ? flag.quote : maskTextPII(flag.quote)}”
                                  </div>
                                ) : null}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${style.badge}`}
                            >
                              {flag.severity}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    No material risk flags detected in this source.
                  </div>
                )
              ) : (
                <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-3">
                  <PolicyRedacted />
                  <p className="mt-1.5 text-[10.5px] leading-4 text-slate-600">
                    Internal risk assessment is restricted for external client portal principals.
                    {hiddenRiskCitations > 0
                      ? ` ${hiddenRiskCitations} internal citation ${hiddenRiskCitations === 1 ? 'span is' : 'spans are'} withheld.`
                      : ''}
                  </p>
                </div>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-slate-500" />
                  <span className="eyebrow">Extracted entities</span>
                </div>
                <span className="font-mono text-[9.5px] text-slate-400">
                  structured · key-value
                </span>
              </div>
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {analysis.entities.map((entity) => {
                  const masked =
                    !caps.viewPII &&
                    (entity.kind === 'pii-ssn' || entity.kind === 'pii-tax');
                  const value = masked
                    ? entity.kind === 'pii-ssn'
                      ? maskSSN(entity.value)
                      : maskTaxId(entity.value)
                    : entity.value;
                  return (
                    <div
                      key={entity.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 transition-colors hover:bg-slate-50/60"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                          <span className="text-slate-400">
                            <EntityIcon citationId={entity.id} />
                          </span>
                          {entity.label}
                          {masked ? (
                            <span
                              className="inline-flex items-center gap-0.5 rounded border border-rose-200 bg-rose-50 px-1 py-0 font-mono text-[8px] font-semibold text-rose-700"
                              title="Masked by field policy"
                            >
                              PII
                            </span>
                          ) : null}
                        </div>
                        <div
                          className={`mt-0.5 truncate text-[12.5px] font-semibold ${
                            masked ? 'font-mono text-slate-600' : 'text-slate-900'
                          }`}
                        >
                          {value}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <div className="hidden items-center gap-1.5 sm:flex">
                          <div className="h-1 w-10 overflow-hidden rounded-full bg-slate-200">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${entity.confidence}%` }}
                            />
                          </div>
                          <span className="font-mono text-[9px] text-slate-400">
                            {Math.round(entity.confidence)}%
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={!entity.citation}
                          onClick={() => {
                            if (entity.citation) jumpToCitation(entity.citation.id);
                          }}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition-colors hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-30"
                          title={
                            entity.citation
                              ? `Inspect source span for ${entity.label}`
                              : 'No source span resolved'
                          }
                        >
                          <Quote className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-1.5 flex items-center gap-1 text-[9.5px] text-slate-400">
                <AlertTriangle className="h-3 w-3" />
                Confidence reflects extraction agreement against the citation span.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-[9.5px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-indigo-200 ring-1 ring-indigo-400" />
                entity span
              </span>
              {caps.viewRiskFlags ? (
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-sm bg-rose-200 ring-1 ring-rose-400" />
                  risk span
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-amber-200 ring-1 ring-amber-500" />
                selected
              </span>
              <span className="ml-auto font-mono text-[9px]">
                {caps.viewPII ? 'raw source' : 'PII masked by policy'}
              </span>
            </div>

            <div className="scroll-thin max-h-[420px] overflow-auto rounded-lg border border-slate-200 bg-white p-4">
              <div className="whitespace-pre-wrap text-[12px] leading-6 text-slate-700">
                {segments.map((segment, index) => {
                  if (!segment.citation) {
                    return <span key={index}>{segment.text}</span>;
                  }
                  const citation = segment.citation;
                  const selected = citation.id === selectedCitation;
                  const isRisk = citation.kind === 'risk';
                  return (
                    <mark
                      key={index}
                      id={`citation-span-${citation.id}`}
                      title={`${citation.label} · ${citation.kind} span`}
                      onClick={() => setSelectedCitation(citation.id)}
                      className={`cursor-pointer rounded-sm px-0.5 transition-colors ${
                        selected
                          ? 'bg-amber-200 text-slate-900 ring-2 ring-amber-400'
                          : isRisk
                            ? 'bg-rose-100 text-slate-900 ring-1 ring-rose-200'
                            : 'bg-indigo-100 text-slate-900 ring-1 ring-indigo-200'
                      }`}
                    >
                      {segment.text}
                    </mark>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="eyebrow">Citation spans</span>
                <span className="font-mono text-[9.5px] text-slate-400">
                  {visibleCitations.length} visible
                </span>
              </div>
              <div className="scroll-thin max-h-[220px] space-y-2 overflow-auto pr-1">
                {visibleCitations.map((citation) => {
                  const selected = citation.id === selectedCitation;
                  const quote = caps.viewPII ? citation.quote : maskTextPII(citation.quote);
                  return (
                    <button
                      key={citation.id}
                      type="button"
                      onClick={() => jumpToCitation(citation.id)}
                      className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                        selected
                          ? 'border-amber-300 bg-amber-50/60 ring-1 ring-amber-200'
                          : 'border-slate-200 bg-white hover:border-indigo-200 hover:bg-indigo-50/30'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded border px-1 py-0 font-mono text-[8.5px] font-semibold uppercase ${
                            citation.kind === 'risk'
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : 'border-indigo-200 bg-indigo-50 text-indigo-700'
                          }`}
                        >
                          {citation.kind}
                        </span>
                        <span className="text-[10.5px] font-semibold text-slate-800">
                          {citation.label}
                        </span>
                        <span className="ml-auto font-mono text-[8.5px] text-slate-400">
                          {citation.start}–{citation.end}
                        </span>
                      </div>
                      <div className="mt-1 line-clamp-2 font-mono text-[9.5px] leading-4 text-slate-600">
                        {quote}
                      </div>
                    </button>
                  );
                })}
                {visibleCitations.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-[10.5px] text-slate-500">
                    No citation spans resolved for this source.
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
