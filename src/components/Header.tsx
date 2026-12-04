import { useEffect, useState } from 'react';
import {
  Activity,
  ClipboardCheck,
  Globe2,
  ScanText,
  ShieldCheck,
} from 'lucide-react';
import type { Role } from '../types';
import { ROLE_DEFINITIONS, ROLE_ORDER } from '../lib/rbac';
import { formatUtcClock } from '../lib/format';

interface HeaderProps {
  role: Role;
  onRoleChange: (role: Role) => void;
}

const ROLE_ICONS = {
  admin: ShieldCheck,
  ops: ClipboardCheck,
  external: Globe2,
} as const;

const ACTIVE_TONE: Record<Role, string> = {
  admin: 'bg-indigo-600 text-white shadow-sm',
  ops: 'bg-emerald-600 text-white shadow-sm',
  external: 'bg-amber-500 text-white shadow-sm',
};

export function Header({ role, onRoleChange }: HeaderProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const definition = ROLE_DEFINITIONS[role];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto max-w-[1640px] px-4 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-700 text-white shadow-sm">
              <ScanText className="h-5 w-5" strokeWidth={2.1} />
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold tracking-tight text-slate-900">
                Minutehouse <span className="font-normal text-slate-400">//</span> Document AI &amp;
                Integration Studio
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                <span className="font-medium text-slate-600">tenant minutehouse-prod</span>
                <span className="text-slate-300">·</span>
                <span>us-east-1</span>
                <span className="text-slate-300">·</span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  All systems operational
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-600 xl:flex">
              <Activity className="h-3.5 w-3.5 text-emerald-600" />
              <span className="uppercase tracking-wide text-slate-500">PROD</span>
              <span className="text-slate-300">|</span>
              <span>{formatUtcClock(now)} UTC</span>
            </div>

            <div
              className="flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-1"
              role="group"
              aria-label="Active RBAC role"
            >
              {ROLE_ORDER.map((roleId) => {
                const Icon = ROLE_ICONS[roleId];
                const item = ROLE_DEFINITIONS[roleId];
                const active = roleId === role;
                return (
                  <button
                    key={roleId}
                    type="button"
                    aria-pressed={active}
                    aria-label={item.label}
                    onClick={() => onRoleChange(roleId)}
                    title={item.description}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 ${
                      active
                        ? ACTIVE_TONE[roleId]
                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">{item.label}</span>
                    <span className="md:hidden">{item.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-100 py-2.5 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-1 items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5">
            <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-indigo-700 ring-1 ring-indigo-200">
              <ShieldCheck className="h-3 w-3" />
              Policy Trace
            </span>
            <code className="min-w-0 break-words font-mono text-[10.5px] leading-4 text-slate-600">
              {definition.policyTrace}
            </code>
          </div>
          <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
              RLS engine v4.2.1
            </span>
            <span className="text-slate-300">·</span>
            <span>evaluated {formatUtcClock(now)}Z</span>
          </div>
        </div>
      </div>
    </header>
  );
}
