import { Lock } from 'lucide-react';

export function PolicyRedacted({
  label,
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {label ? <span className="eyebrow">{label}</span> : null}
      <span className="inline-flex items-center gap-1 self-start rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-rose-700">
        <Lock className="h-3 w-3" />
        403 Field Redacted by Policy
      </span>
    </div>
  );
}
