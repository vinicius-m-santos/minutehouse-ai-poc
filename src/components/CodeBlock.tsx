import type { ReactNode } from 'react';

const JSON_TOKEN =
  /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

const SQL_TOKEN =
  /('(?:[^']|'')*'|\b(?:INSERT|INTO|VALUES|ON|CONFLICT|DO|UPDATE|SET|WHERE|AND|OR|SELECT|FROM|EXCLUDED)\b|-?\d+(?:\.\d+)?)/gi;

function tokenize(
  text: string,
  pattern: RegExp,
  classify: (token: string) => string,
): ReactNode[] {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match = pattern.exec(text);
  while (match) {
    if (match.index > lastIndex) {
      parts.push(
        <span key={`plain-${lastIndex}`} className="text-slate-500">
          {text.slice(lastIndex, match.index)}
        </span>,
      );
    }
    const token = match[0];
    parts.push(
      <span key={`token-${match.index}`} className={classify(token)}>
        {token}
      </span>,
    );
    lastIndex = match.index + token.length;
    match = pattern.exec(text);
  }
  if (lastIndex < text.length) {
    parts.push(
      <span key={`tail-${lastIndex}`} className="text-slate-500">
        {text.slice(lastIndex)}
      </span>,
    );
  }
  return parts;
}

function classifyJson(token: string): string {
  if (token.startsWith('"')) {
    return /:\s*$/.test(token) ? 'text-sky-300' : 'text-emerald-200';
  }
  if (/^(true|false|null)$/.test(token)) return 'text-violet-300';
  return 'text-amber-300';
}

function classifySql(token: string): string {
  if (token.startsWith("'")) return 'text-emerald-200';
  if (/^-?\d/.test(token)) return 'text-amber-300';
  return 'font-semibold text-sky-300';
}

export function JsonCode({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  return (
    <pre
      className={`scroll-thin overflow-auto whitespace-pre rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[10.5px] leading-[1.55] text-slate-300 ${className}`}
    >
      <code>{tokenize(text, JSON_TOKEN, classifyJson)}</code>
    </pre>
  );
}

export function SqlCode({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  return (
    <pre
      className={`scroll-thin overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[10px] leading-[1.6] text-slate-300 ${className}`}
    >
      <code>{tokenize(text, SQL_TOKEN, classifySql)}</code>
    </pre>
  );
}

export function MonoBlock({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  return (
    <pre
      className={`scroll-thin overflow-auto whitespace-pre-wrap break-all rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[10px] leading-relaxed text-slate-600 ${className}`}
    >
      <code>{text}</code>
    </pre>
  );
}
