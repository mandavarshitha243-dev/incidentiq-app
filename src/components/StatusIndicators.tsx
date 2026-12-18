import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Info,
} from 'lucide-react';
import type {IncidentSeverity, IncidentStatus} from '../types.ts';

export function SeverityLabel({severity}: {severity: IncidentSeverity}) {
  const config = {
    critical: {label: 'Critical', colorClass: 'text-red-700', Icon: AlertOctagon},
    high: {label: 'High', colorClass: 'text-amber-700', Icon: AlertTriangle},
    medium: {label: 'Medium', colorClass: 'text-sky-700', Icon: Info},
    low: {label: 'Low', colorClass: 'text-slate-600', Icon: Info},
  }[severity];

  const Icon = config.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${config.colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  );
}

export function StatusLabel({status}: {status: IncidentStatus}) {
  const config = {
    open: {label: 'Open', colorClass: 'text-slate-700', Icon: Circle},
    investigating: {label: 'Investigating', colorClass: 'text-amber-700', Icon: Clock},
    resolved: {label: 'Resolved', colorClass: 'text-emerald-700', Icon: CheckCircle2},
  }[status];

  const Icon = config.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${config.colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  );
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function toLocalDateTimeInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
