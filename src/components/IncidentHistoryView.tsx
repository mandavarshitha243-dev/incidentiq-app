import {useEffect, useState} from 'react';
import {Plus, Search} from 'lucide-react';
import {fetchIncidents} from '../api.ts';
import {INCIDENT_CATEGORIES} from '../types.ts';
import type {Incident, IncidentSeverity, IncidentStatus} from '../types.ts';
import {formatShortDate, SeverityLabel, StatusLabel} from './StatusIndicators.tsx';

interface IncidentHistoryViewProps {
  onOpenIncident: (incidentId: string) => void;
  onNavigateReport: () => void;
}

export function IncidentHistoryView({
  onOpenIncident,
  onNavigateReport,
}: IncidentHistoryViewProps) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<IncidentStatus | 'all'>('all');
  const [severity, setSeverity] = useState<IncidentSeverity | 'all'>('all');
  const [category, setCategory] = useState<string>('all');
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await fetchIncidents({search, status, severity, category});
        if (active) setIncidents(result);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load incident history.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, status, severity, category]);

  const hasActiveFilters =
    search.trim().length > 0 || status !== 'all' || severity !== 'all' || category !== 'all';

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, error message, technology, root cause..."
              aria-label="Search incident history"
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value as IncidentStatus | 'all')}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="investigating">Investigating</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as IncidentSeverity | 'all')}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Categories</option>
              {INCIDENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-white border border-red-200 rounded-xl p-5 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
          <p className="text-xs font-medium text-slate-500 tabular-nums">
            {loading ? 'Loading incidents...' : `${incidents.length} incident${incidents.length === 1 ? '' : 's'} shown`}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatus('all');
                setSeverity('all');
                setCategory('all');
              }}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>

        {loading && incidents.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-10 bg-slate-100 rounded-md animate-pulse" />
            ))}
          </div>
        ) : incidents.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900">
              {hasActiveFilters ? 'No matching incidents found' : 'No incidents recorded yet'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasActiveFilters
                ? 'Try clearing a filter or broadening your search terms.'
                : 'Report your first incident to start building searchable team history.'}
            </p>
            {!hasActiveFilters && (
              <button
                type="button"
                onClick={onNavigateReport}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Report Incident</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">Incident</th>
                  <th className="py-2.5 px-4">Technology</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Severity</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-6 text-right">Occurred</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {incidents.map((inc) => (
                  <tr
                    key={inc.id}
                    onClick={() => onOpenIncident(inc.id)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-6">
                      <div className="flex flex-col gap-0.5 min-w-0 max-w-md">
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-xs font-medium text-slate-500 shrink-0 tabular-nums">
                            {inc.incidentCode}
                          </span>
                          <span className="font-medium text-slate-900 truncate">
                            {inc.title}
                          </span>
                        </div>
                        {inc.errorMessage && (
                          <span className="font-mono text-xs text-slate-500 truncate">
                            {inc.errorMessage}
                          </span>
                        )}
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
        )}
      </div>
    </div>
  );
}
