import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Inbox, ShieldCheck, Sparkles, Workflow, Zap } from 'lucide-react';
import type { AuditEntry, IncomingDocument, IntakeAnalysis, Role } from './types';
import { PRESET_DOCUMENTS } from './data/documents';
import { PIPELINE_STEPS, analyzeDocument } from './lib/analysis';
import { seedAuditEntries } from './lib/integrations';
import { Header } from './components/Header';
import { IntakeQueue } from './components/IntakeQueue';
import { AnalysisPanel } from './components/AnalysisPanel';
import { DraftReply } from './components/DraftReply';
import { PolicyPanel } from './components/PolicyPanel';
import { WebhookStudio } from './components/WebhookStudio';
import { AuditLedger } from './components/AuditLedger';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export default function App() {
  const [role, setRole] = useState<Role>('admin');
  const [documents, setDocuments] = useState<IncomingDocument[]>(PRESET_DOCUMENTS);
  const [selectedId, setSelectedId] = useState(PRESET_DOCUMENTS[0].id);
  const [analysis, setAnalysis] = useState<IntakeAnalysis | null>(null);
  const [running, setRunning] = useState(true);
  const [stage, setStage] = useState(0);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>(() => seedAuditEntries());
  const [now, setNow] = useState(() => Date.now());
  const timers = useRef<number[]>([]);
  const runToken = useRef(0);
  const customCount = useRef(1);

  const analyses = useMemo(() => {
    const map: Record<string, IntakeAnalysis> = {};
    for (const document of documents) {
      map[document.id] = analyzeDocument(document);
    }
    return map;
  }, [documents]);

  const runIntake = useCallback((target: IncomingDocument) => {
    for (const timer of timers.current) window.clearTimeout(timer);
    timers.current = [];
    const token = runToken.current + 1;
    runToken.current = token;
    setRunning(true);
    setStage(0);
    setAnalysis(null);

    for (let index = 0; index < PIPELINE_STEPS.length; index += 1) {
      const timer = window.setTimeout(
        () => {
          if (token !== runToken.current) return;
          setStage(index + 1);
          if (index === PIPELINE_STEPS.length - 1) {
            setAnalysis(analyzeDocument(target));
            setRunning(false);
          }
        },
        130 + index * 150,
      );
      timers.current.push(timer);
    }
  }, []);

  useEffect(() => {
    const target = documents.find((document) => document.id === selectedId);
    if (target) runIntake(target);
  }, [selectedId, documents, runIntake]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(timer);
      for (const prompt of timers.current) window.clearTimeout(prompt);
    };
  }, []);

  const selectedDoc = documents.find((document) => document.id === selectedId) ?? null;

  const handleCustomSubmit = (title: string, text: string) => {
    const id = `doc_custom_${customCount.current}`;
    customCount.current += 1;
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const document: IncomingDocument = {
      id,
      title: title || 'Pasted inbound document',
      filename: `${slugify(title) || 'pasted_document'}.txt`,
      counterpartyHint: 'Custom pasted source',
      receivedAt: new Date().toISOString(),
      pages: Math.max(1, Math.ceil(words / 450)),
      channel: 'Pasted text',
      sizeLabel: `${Math.max(1, Math.round(text.length / 1024))} KB`,
      preset: false,
      text,
    };
    setDocuments((previous) => [document, ...previous]);
    setSelectedId(id);
  };

  const handleAudit = useCallback((entry: AuditEntry) => {
    setAuditEntries((previous) => [
      entry,
      ...previous.filter((item) => item.id !== entry.eventId),
    ].slice(0, 12));
  }, []);

  const p1Count = Object.values(analyses).filter((item) => item.priority === 'P1').length;
  const completedRuns = Object.keys(analyses).length;

  return (
    <div className="min-h-screen">
      <Header role={role} onRoleChange={setRole} />

      <main className="mx-auto max-w-[1640px] px-4 pb-12 pt-5 lg:px-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <Workflow className="h-3.5 w-3.5 text-indigo-600" />
              <span className="eyebrow">Document operations · intake</span>
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">
              Intake Workbench
            </h1>
            <p className="mt-0.5 max-w-2xl text-xs leading-5 text-slate-500">
              Classify, extract, and route inbound commercial documents with field-level policy
              enforcement and signed outbound integrations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="chip px-2 py-1">
              <Inbox className="h-3 w-3 text-slate-400" />
              {documents.length} sources
            </span>
            <span className="chip px-2 py-1">
              <Zap className="h-3 w-3 text-rose-500" />
              {p1Count} P1
            </span>
            <span className="chip px-2 py-1">
              <ShieldCheck className="h-3 w-3 text-indigo-500" />
              RBAC enforced
            </span>
            <span className="chip px-2 py-1">
              <Activity className="h-3 w-3 text-emerald-500" />
              {completedRuns} indexed
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="xl:col-span-3">
            <IntakeQueue
              documents={documents}
              analyses={analyses}
              selectedId={selectedId}
              running={running}
              stage={stage}
              onSelect={setSelectedId}
              onCustomSubmit={handleCustomSubmit}
            />
          </div>

          <div className="xl:col-span-6">
            <AnalysisPanel
              doc={selectedDoc}
              analysis={analysis}
              role={role}
              running={running}
              stage={stage}
              now={now}
            />
          </div>

          <div className="space-y-4 xl:col-span-3">
            <DraftReply doc={selectedDoc} analysis={analysis} role={role} />
            <PolicyPanel role={role} />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="xl:col-span-8">
            <WebhookStudio
              doc={selectedDoc}
              analysis={analysis}
              role={role}
              onAudit={handleAudit}
            />
          </div>
          <div className="xl:col-span-4">
            <AuditLedger entries={auditEntries} role={role} />
          </div>
        </div>

        <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 font-mono text-[9.5px] text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-slate-500">Minutehouse Workbench v1.4.2</span>
            <span className="text-slate-300">·</span>
            <span>policy engine 4.2.1</span>
            <span className="text-slate-300">·</span>
            <span>audit retention 365d</span>
            <span className="text-slate-300">·</span>
            <span>region us-east-1</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3 text-indigo-400" />
            <span>Signed intake events · immutable audit trail</span>
          </div>
        </footer>
      </main>
    </div>
  );
}
