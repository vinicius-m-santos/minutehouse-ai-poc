import { useState } from 'react';
import {
  AlertTriangle,
  FileText,
  Inbox,
  Loader2,
  Mail,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type { IncomingDocument, IntakeAnalysis, Priority } from '../types';
import { formatRelativeTime } from '../lib/format';

interface IntakeQueueProps {
  documents: IncomingDocument[];
  analyses: Record<string, IntakeAnalysis>;
  selectedId: string;
  running: boolean;
  stage: number;
  onSelect: (id: string) => void;
  onCustomSubmit: (title: string, text: string) => void;
}

const PRIORITY_STYLE: Record<Priority, string> = {
  P1: 'border-rose-200 bg-rose-50 text-rose-700',
  P2: 'border-amber-200 bg-amber-50 text-amber-700',
  P3: 'border-slate-200 bg-slate-50 text-slate-600',
};

const KIND_SHORT: Record<string, string> = {
  msa: 'MSA',
  claim: 'Claim',
  rfp: 'Security RFP',
  general: 'General',
};

export function IntakeQueue({
  documents,
  analyses,
  selectedId,
  running,
  stage,
  onSelect,
  onCustomSubmit,
}: IntakeQueueProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    const trimmed = text.trim();
    if (trimmed.length < 80) {
      setError('Provide at least 80 characters so classification and citation resolution remain reliable.');
      return;
    }
    onCustomSubmit(title.trim() || 'Pasted inbound document', trimmed);
    setTitle('');
    setText('');
    setError('');
    setCustomOpen(false);
  };

  return (
    <aside className="panel overflow-hidden">
      <div className="panel-head">
        <div className="flex items-center gap-2">
          <Inbox className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">Intake queue</h2>
          <span className="chip">{documents.length} sources</span>
        </div>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            setCustomOpen((open) => !open);
            setError('');
          }}
        >
          {customOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {customOpen ? 'Close' : 'Paste'}
        </button>
      </div>

      <div className="space-y-2 p-3">
        {documents.map((document) => {
          const analysis = analyses[document.id];
          const active = document.id === selectedId;
          const isRunningHere = active && running;
          return (
            <button
              key={document.id}
              type="button"
              onClick={() => onSelect(document.id)}
              className={`w-full rounded-lg border p-3 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 ${
                active
                  ? 'border-indigo-300 bg-indigo-50/50 ring-1 ring-indigo-200'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                    document.filename.endsWith('.eml')
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  }`}
                >
                  {document.filename.endsWith('.eml') ? (
                    <Mail className="h-4 w-4" />
                  ) : (
                    <FileText className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold leading-5 text-slate-900">
                      {document.title}
                    </span>
                    {analysis ? (
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${PRIORITY_STYLE[analysis.priority]}`}
                      >
                        {analysis.priority}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-500">
                    {document.counterpartyHint}
                  </div>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
                {analysis ? (
                  <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1 py-0.5 font-medium text-slate-600">
                    {analysis.kindLabel.includes('NDA') ? 'NDA' : KIND_SHORT[analysis.kind]}
                  </span>
                ) : null}
                {!document.preset ? (
                  <span className="rounded border border-amber-200 bg-amber-50 px-1 py-0.5 font-medium text-amber-700">
                    Custom
                  </span>
                ) : null}
                <span>{formatRelativeTime(document.receivedAt)}</span>
                <span className="text-slate-300">·</span>
                <span>{document.pages} pp</span>
                <span className="text-slate-300">·</span>
                <span className="truncate">{document.channel}</span>
              </div>

              {isRunningHere ? (
                <div className="mt-2 flex items-center gap-1.5 text-[10px] font-semibold text-indigo-600">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Running intake pipeline · step {Math.min(stage + 1, 5)}/5
                </div>
              ) : null}
            </button>
          );
        })}
      </div>

      {customOpen ? (
        <div className="border-t border-slate-200 bg-slate-50/70 p-3">
          <div className="mb-2 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            <span className="eyebrow">Custom document intake</span>
          </div>
          <input
            className="field mb-2 text-xs"
            placeholder="Document title (optional)"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <textarea
            className="field scroll-thin min-h-[130px] resize-y font-mono text-[11px] leading-5"
            placeholder="Paste contract, claim, RFP, or correspondence text. Include counterparty, amounts, dates, and governing law for best extraction results."
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (event.target.value.trim().length >= 80) setError('');
            }}
          />
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
            <span>{text.length} characters</span>
            <span>Minimum 80 for reliable extraction</span>
          </div>
          {error ? (
            <div className="mt-2 flex items-start gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-[10.5px] text-rose-700">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              {error}
            </div>
          ) : null}
          <div className="mt-2.5 flex gap-2">
            <button type="button" className="btn-primary flex-1 py-1.5 text-xs" onClick={submit}>
              <Sparkles className="h-3.5 w-3.5" />
              Run intake
            </button>
            <button
              type="button"
              className="btn-secondary py-1.5 text-xs"
              onClick={() => {
                setCustomOpen(false);
                setError('');
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="border-t border-slate-200 px-3 py-2.5">
          <button
            type="button"
            onClick={() => setCustomOpen(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-2 py-2 text-[11px] font-semibold text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Paste custom document text
          </button>
          <p className="mt-1.5 text-center text-[10px] text-slate-400">
            Classify, extract, cite, and draft in one intake run
          </p>
        </div>
      )}
    </aside>
  );
}
