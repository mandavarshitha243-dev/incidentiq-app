import {useState} from 'react';
import {ArrowRight, Database, Loader2, Plus} from 'lucide-react';
import {seedExampleIncidents} from '../api.ts';
import type {DashboardStats, IncidentSeverity} from '../types.ts';
import {formatShortDate, SeverityLabel, StatusLabel} from './StatusIndicators.tsx';

interface DashboardViewProps {
  stats: DashboardStats | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onNavigateReport: () => void;
  onNavigateHistory: () => void;
  onOpenIncident: (incidentId: string) => void;
}

const SEVERITY_BAR_COLORS: Record<IncidentSeverity, string> = {
  critical: 'bg-red-600',
  high: 'bg-amber-500',
  medium: 'bg-sky-600',
  low: 'bg-slate-400',
};

export function DashboardView({
  stats,
  loading,
  error,
  onRefresh,
  onNavigateReport,
  onNavigateHistory,
  onOpenIncident,
}: DashboardViewProps) {
  const [seeding, setSeeding] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);

  async function handleSeedExamples() {
    setSeeding(true);
    setSeedError(null);
    try {
      await seedExampleIncidents();
      onRefresh();
    } catch (err) {
      setSeedError(
        err instanceof Error ? err.message : 'Failed to load example incidents.',
      );
    } finally {
      setSeeding(false);
    }
  }

  if (loading && !stats) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((key) => (
            <div
              key={key}
              className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="lg:col-span-5 h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-800">
        <p className="font-medium">Unable to load dashboard metrics</p>
        <p className="mt-1 text-red-700">{error}</p>
        <button
          type="button"
          onClick={onRefresh}
          className="mt-4 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!stats || stats.totalIncidents === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto mt-6">
        <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
          <Database className="w-5 h-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-xl font-semibold text-slate-900">
          No incidents recorded yet
        </h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          Report a new technical incident to trigger AI analysis, or load six realistic resolved
          production incidents to immediately test historical retrieval and the Hindsight learning
          curve.
        </p>
        {seedError && (
          <p className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {seedError}
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onNavigateReport}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Report First Incident</span>
          </button>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedExamples()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {seeding && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>Load 6 Realistic Production Incidents</span>
          </button>
        </div>
      </div>
    );
  }

  const maxCategoryCount = Math.max(1, ...stats.categoryDistribution.map((c) => c.count));
  const activeCount = stats.openIncidents + stats.investigatingIncidents;
  const resolutionRate =
    stats.totalIncidents > 0
      ? Math.round((stats.resolvedIncidents / stats.totalIncidents) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Total Incidents</p>
          <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {stats.totalIncidents}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Recorded in workspace</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Open &amp; Investigating</p>
          <p className="mt-2 font-display text-3xl font-bold text-amber-700 tabular-nums">
            {activeCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {stats.openIncidents} open · {stats.investigatingIncidents} investigating
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Resolved Incidents</p>
          <p className="mt-2 font-display text-3xl font-bold text-emerald-700 tabular-nums">
            {stats.resolvedIncidents}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {resolutionRate}% resolution rate
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Critical &amp; High Priority</p>
          <p className="mt-2 font-display text-3xl font-bold text-red-700 tabular-nums">
            {stats.criticalAndHighCount}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">High-impact incidents</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Incident Category Distribution
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Calculated from stored incident records
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
              {stats.categoryDistribution.length} categories
            </span>
          </div>

          <div className="mt-5 space-y-3.5">
            {stats.categoryDistribution.map((entry) => {
              const barPct = Math.round((entry.count / maxCategoryCount) * 100);
              const sharePct = Math.round((entry.count / stats.totalIncidents) * 100);
              return (
                <div key={entry.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{entry.category}</span>
                    <span className="font-mono text-xs text-slate-600 tabular-nums">
                      {entry.count} ({sharePct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-slate-800 rounded-sm transition-all duration-300"
                      style={{width: `${barPct}%`}}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="pb-4 border-b border-slate-100">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Severity Breakdown
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Distribution across impact levels
              </p>
            </div>

            <div className="mt-5 h-3.5 w-full bg-slate-100 rounded-sm overflow-hidden flex">
              {stats.severityDistribution.map((item) => {
                if (item.count === 0) return null;
                const widthPct = (item.count / stats.totalIncidents) * 100;
                return (
                  <div
                    key={item.severity}
                    className={`${SEVERITY_BAR_COLORS[item.severity]} h-full`}
                    style={{width: `${widthPct}%`}}
                    title={`${item.severity}: ${item.count}`}
                  />
                );
              })}
            </div>

            <div className="mt-5 divide-y divide-slate-100">
              {stats.severityDistribution.map((item) => {
                const sharePct =
                  stats.totalIncidents > 0
                    ? Math.round((item.count / stats.totalIncidents) * 100)
                    : 0;
                return (
                  <div
                    key={item.severity}
                    className="py-2.5 flex items-center justify-between text-sm"
                  >
                    <SeverityLabel severity={item.severity} />
                    <div className="font-mono text-xs text-slate-700 tabular-nums">
                      {item.count} <span className="text-slate-400">({sharePct}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Status totals</span>
            <span className="font-mono tabular-nums">
              {stats.openIncidents} open · {stats.investigatingIncidents} active ·{' '}
              {stats.resolvedIncidents} resolved
            </span>
          </div>
        </section>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recently Reported Incidents
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any incident to inspect AI analysis or record its resolution
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateHistory}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>View all history</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6">Incident</th>
                <th className="py-2.5 px-4">Technology</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-6 text-right">Reported</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {stats.recentIncidents.map((inc) => (
                <tr
                  key={inc.id}
                  onClick={() => onOpenIncident(inc.id)}
                  className="hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <td className="py-3 px-6">
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="font-mono text-xs font-medium text-slate-500 shrink-0 tabular-nums">
                        {inc.incidentCode}
                      </span>
                      <span className="font-medium text-slate-900 truncate max-w-xs">
                        {inc.title}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {inc.technology}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {inc.category}
                  </td>
                  <td className="py-3 px-4">
                    <SeverityLabel severity={inc.severity} />
                  </td>
                  <td className="py-3 px-4">
                    <StatusLabel status={inc.status} />
                  </td>
                  <td className="py-3 px-6 text-right font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                    {formatShortDate(inc.occurredAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
