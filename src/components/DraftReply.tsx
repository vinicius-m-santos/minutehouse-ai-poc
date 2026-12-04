import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileEdit,
  Lock,
  RotateCcw,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type { IncomingDocument, IntakeAnalysis, Role } from '../types';
import { getRole } from '../lib/rbac';
import { useCopy } from '../hooks/useCopy';
import { PolicyRedacted } from './PolicyRedacted';

interface DraftReplyProps {
  doc: IncomingDocument | null;
  analysis: IntakeAnalysis | null;
  role: Role;
}

export function DraftReply({ doc, analysis, role }: DraftReplyProps) {
  const caps = getRole(role).capabilities;
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const { copied, copy } = useCopy();

  useEffect(() => {
    setSubject(analysis?.draftSubject ?? '');
    setBody(analysis?.draftBody ?? '');
  }, [analysis, doc?.id]);

  const wordCount = useMemo(
    () => body.trim().split(/\s+/).filter(Boolean).length,
    [body],
  );

  const dirty =
    Boolean(analysis) &&
    (subject !== analysis?.draftSubject || body !== analysis?.draftBody);

  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <div className="flex items-center gap-2">
          <FileEdit className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">Structured draft reply</h2>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold ${
            caps.editDraft
              ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
              : 'border-slate-200 bg-slate-50 text-slate-500'
          }`}
        >
          {caps.editDraft ? (
            <>
              <Sparkles className="h-3 w-3" />
              Generated · review required
            </>
          ) : (
            <>
              <Lock className="h-3 w-3" />
              Read-only · client portal
            </>
          )}
        </span>
      </div>

      <div className="space-y-3 p-4">
        {!analysis ? (
          <div className="space-y-2">
            <div className="h-2 w-20 animate-pulse rounded bg-slate-200" />
            <div className="h-8 w-full animate-pulse rounded-lg bg-slate-100" />
            <div className="h-2 w-24 animate-pulse rounded bg-slate-200" />
            <div className="h-40 w-full animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : (
          <>
            {!caps.editDraft ? (
              <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-[10px] leading-4 text-slate-600">
                <Lock className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                This draft is shared read-only through the external client portal. Editing is
                reserved for operations reviewers and tenant administrators.
              </div>
            ) : null}

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="draft-subject"
                  className="text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  Subject
                </label>
                <span className="font-mono text-[9px] text-slate-400">draft v1</span>
              </div>
              <input
                id="draft-subject"
                className={`field text-[12px] font-medium ${
                  caps.editDraft ? '' : 'cursor-default bg-slate-50 text-slate-600'
                }`}
                value={subject}
                title={subject}
                readOnly={!caps.editDraft}
                onChange={(event) => setSubject(event.target.value)}
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="draft-body"
                  className="text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  Message body
                </label>
                <span className="font-mono text-[9px] text-slate-400">{wordCount} words</span>
              </div>
              <textarea
                id="draft-body"
                value={body}
                readOnly={!caps.editDraft}
                onChange={(event) => setBody(event.target.value)}
                className={`field scroll-thin min-h-[280px] resize-y text-[12px] leading-5 ${
                  caps.editDraft ? '' : 'cursor-default bg-slate-50 text-slate-600'
                }`}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10px] text-slate-500">
                <UserRound className="h-3 w-3" />
                Owner: Commercial Operations
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={!caps.editDraft || !dirty}
                  onClick={() => {
                    if (!analysis) return;
                    setSubject(analysis.draftSubject);
                    setBody(analysis.draftBody);
                  }}
                  title="Restore the generated draft"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore
                </button>
                <button
                  type="button"
                  className="btn-secondary px-2.5 py-1.5 text-[11px]"
                  onClick={() => copy('draft', `Subject: ${subject}\n\n${body}`)}
                >
                  {copied === 'draft' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied === 'draft' ? 'Copied' : 'Copy draft'}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
              <div className="flex items-center gap-1.5">
                <Lock className="h-3 w-3 text-amber-600" />
                <span className="eyebrow text-amber-700">Internal margin note</span>
                {caps.viewRiskFlags ? (
                  <span className="ml-auto rounded border border-amber-200 bg-white px-1 py-0 font-mono text-[8.5px] font-semibold text-amber-700">
                    internal only
                  </span>
                ) : null}
              </div>
              {caps.viewRiskFlags ? (
                <p className="mt-1.5 text-[10.5px] leading-4 text-slate-700">
                  {analysis.marginNote}
                </p>
              ) : (
                <div className="mt-2">
                  <PolicyRedacted />
                  <p className="mt-1.5 text-[10px] leading-4 text-slate-600">
                    Internal margin notes are removed for external client portal principals.
                  </p>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
