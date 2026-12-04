import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  FileCode2,
  Lock,
  XCircle,
} from 'lucide-react';
import type { AuditEntry, Role } from '../types';
import { formatTime, truncateMiddle } from '../lib/format';
import { useCopy } from '../hooks/useCopy';
import { SqlCode } from './CodeBlock';

interface AuditLedgerProps {
  entries: AuditEntry[];
  role: Role;
}

const STATUS_STYLE: Record<string, string> = {
  DELIVERED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  RETRY_RECOVERED: 'border-amber-200 bg-amber-50 text-amber-700',
  FAILED: 'border-rose-200 bg-rose-50 text-rose-700',
};

export function AuditLedger({ entries, role }: AuditLedgerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(entries[0]?.id ?? null);
  const { copied, copy } = useCopy();
  const latest = entries[0];

  useEffect(() => {
    if (latest) setSelectedId(latest.id);
  }, [latest?.id, latest?.createdAt]);

  const selected = entries.find((entry) => entry.id === selectedId) ?? entries[0] ?? null;

  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">SQL audit ledger</h2>
        </div>
        <span className="chip">{entries.length} rows</span>
      </div>

      <div className="space-y-3 p-3">
        {selected ? (
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <FileCode2 className="h-3.5 w-3.5 text-slate-500" />
                <span className="eyebrow">audit.integration_events · upsert</span>
              </div>
              <button
                type="button"
                className="btn-ghost py-0 text-[9.5px]"
                onClick={() => copy('sql', selected.sql)}
              >
                {copied === 'sql' ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copied === 'sql' ? 'Copied' : 'Copy SQL'}
              </button>
            </div>
            <SqlCode text={selected.sql} className="max-h-[250px]" />
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[8.5px] text-slate-400">
              <span>{selected.eventId}</span>
              <span className="text-slate-300">·</span>
              <span>{selected.destinationName}</span>
              <span className="text-slate-300">·</span>
              <span>actor {selected.role}</span>
              <span className="text-slate-300">·</span>
              <span>{selected.action}</span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-3 text-[10px] text-slate-500">
            <Database className="h-3.5 w-3.5 text-slate-400" />
            No audit rows in this session. Dispatch an integration event to write the first upsert.
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="eyebrow">Recent deliveries</span>
            <span className="font-mono text-[8.5px] text-slate-400">tenant tnt_minutehouse</span>
          </div>
          <div className="scroll-thin max-h-[260px] space-y-1.5 overflow-auto pr-0.5">
            {entries.map((entry) => {
              const active = entry.id === selected?.id;
              const success = entry.status !== 'FAILED';
              return (
                <button
                  key={`${entry.id}-${entry.createdAt}`}
                  type="button"
                  onClick={() => setSelectedId(entry.id)}
                  className={`w-full rounded-lg border p-2 text-left transition-colors ${
                    active
                      ? 'border-indigo-300 bg-indigo-50/40 ring-1 ring-indigo-200'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {success ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[10.5px] font-semibold text-slate-900">
                          {entry.destinationName}
                        </span>
                        <span
                          className={`shrink-0 rounded border px-1 py-0 font-mono text-[8px] font-semibold ${STATUS_STYLE[entry.status]}`}
                        >
                          {entry.status}
                        </span>
                        <span className="ml-auto shrink-0 font-mono text-[8.5px] text-slate-400">
                          {formatTime(entry.createdAt)}Z
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[8.5px] text-slate-500">
                        <span>{truncateMiddle(entry.eventId, 9, 5)}</span>
                        <span className="text-slate-300">·</span>
                        <span>{entry.action}</span>
                        <span className="text-slate-300">·</span>
                        <span>{entry.attempts} attempt{entry.attempts === 1 ? '' : 's'}</span>
                        <span className="text-slate-300">·</span>
                        <span>{entry.latencyMs} ms</span>
                        <span className="text-slate-300">·</span>
                        <span>HTTP {entry.httpStatus}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 font-mono text-[8px] text-slate-400">
                        <Lock className="h-2.5 w-2.5" />
                        {truncateMiddle(entry.signature, 10, 6)}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
            {entries.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 px-3 py-3 text-center text-[10px] text-slate-500">
                Ledger is empty.
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[8.5px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Lock className="h-2.5 w-2.5" />
            RLS tenant tnt_minutehouse
          </span>
          <span>principal {role}</span>
        </div>
      </div>
    </section>
  );
}
