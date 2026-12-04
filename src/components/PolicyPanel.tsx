import {
  Check,
  Clapperboard,
  FileLock2,
  KeyRound,
  Lock,
  PenLine,
  RotateCcw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Fingerprint,
  Gauge,
} from 'lucide-react';
import type { Capabilities, Role } from '../types';
import { getRole } from '../lib/rbac';

interface PolicyPanelProps {
  role: Role;
}

interface ControlRow {
  key: keyof Capabilities;
  label: string;
  icon: typeof Gauge;
  restrictedLabel: string;
}

const CONTROLS: ControlRow[] = [
  { key: 'viewRisk', label: 'Internal risk score', icon: Gauge, restrictedLabel: 'Masked' },
  { key: 'viewRiskFlags', label: 'Risk flags & margin notes', icon: FileLock2, restrictedLabel: 'Masked' },
  { key: 'viewPII', label: 'PII / tax identifiers', icon: Fingerprint, restrictedLabel: 'Masked' },
  { key: 'editDraft', label: 'Draft reply editing', icon: PenLine, restrictedLabel: 'Read-only' },
  { key: 'dispatch', label: 'Webhook dispatch', icon: Send, restrictedLabel: 'Denied' },
  { key: 'replay', label: 'Event replay', icon: RotateCcw, restrictedLabel: '403' },
  { key: 'overrideSchema', label: 'Schema override', icon: SlidersHorizontal, restrictedLabel: '403' },
  { key: 'viewSecret', label: 'Signing secret', icon: KeyRound, restrictedLabel: 'Masked' },
];

export function PolicyPanel({ role }: PolicyPanelProps) {
  const definition = getRole(role);
  const caps = definition.capabilities;
  const allowed = CONTROLS.filter((control) => caps[control.key]).length;

  return (
    <section className="panel overflow-hidden">
      <div className="panel-head">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">Access scope</h2>
        </div>
        <span
          className={`rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold ${
            role === 'admin'
              ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
              : role === 'ops'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-700'
          }`}
        >
          {definition.label}
        </span>
      </div>
      <div className="p-3">
        <div className="flex items-start gap-2">
          <Clapperboard className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          <p className="text-[10.5px] leading-4 text-slate-500">{definition.description}.</p>
        </div>
        <div className="mt-2 flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[9px] text-slate-500">
          <Lock className="h-2.5 w-2.5" />
          <span className="truncate" title={definition.checkExpression}>
            {definition.checkExpression}
          </span>
        </div>

        <div className="mt-2.5 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {CONTROLS.map((control) => {
            const enabled = caps[control.key];
            const Icon = control.icon;
            return (
              <div
                key={control.key}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5"
                title={
                  enabled
                    ? `${control.label}: permitted by active policy`
                    : `${control.label}: 403 Field Redacted by Policy`
                }
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <Icon className={`h-3 w-3 ${enabled ? 'text-slate-400' : 'text-rose-400'}`} />
                  <span className="truncate text-[10.5px] text-slate-600">{control.label}</span>
                </div>
                {enabled ? (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-emerald-200 bg-emerald-50 px-1 py-0 text-[8.5px] font-semibold text-emerald-700">
                    <Check className="h-2.5 w-2.5" />
                    Allow
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-rose-200 bg-rose-50 px-1 py-0 text-[8.5px] font-semibold text-rose-700">
                    <Lock className="h-2.5 w-2.5" />
                    {control.restrictedLabel}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex items-center justify-between font-mono text-[9px] text-slate-400">
          <span>
            {allowed}/{CONTROLS.length} controls permitted
          </span>
          <span>policy v4.2.1</span>
        </div>
      </div>
    </section>
  );
}
