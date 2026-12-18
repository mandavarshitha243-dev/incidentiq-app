import {useState} from 'react';
import {AlertCircle, Loader2, Sparkles} from 'lucide-react';
import {analyzeIncident, createIncident} from '../api.ts';
import {INCIDENT_CATEGORIES} from '../types.ts';
import type {Incident, IncidentSeverity} from '../types.ts';
import {toLocalDateTimeInput} from './StatusIndicators.tsx';

interface ReportIncidentViewProps {
  onIncidentCreated: (incident: Incident) => void;
  onCancel: () => void;
}

export function ReportIncidentView({onIncidentCreated, onCancel}: ReportIncidentViewProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [technology, setTechnology] = useState('');
  const [category, setCategory] = useState<string>(INCIDENT_CATEGORIES[0]);
  const [severity, setSeverity] = useState<IncidentSeverity>('high');
  const [logs, setLogs] = useState('');
  const [occurredAt, setOccurredAt] = useState(() => toLocalDateTimeInput());
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy = progressMessage !== null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setProgressMessage('Saving incident record...');

    let created: Incident;
    try {
      created = await createIncident({
        title,
        description,
        errorMessage,
        technology,
        category,
        severity,
        logs,
        occurredAt: new Date(occurredAt).toISOString(),
      });
    } catch (err) {
      setProgressMessage(null);
      setError(err instanceof Error ? err.message : 'Failed to create incident.');
      return;
    }

    if (!autoAnalyze) {
      setProgressMessage(null);
      onIncidentCreated(created);
      return;
    }

    setProgressMessage(
      'Running Gemini analysis: extracting signals, searching historical incidents, and synthesizing guidance...',
    );
    try {
      const {incident: analyzed} = await analyzeIncident(created.id);
      setProgressMessage(null);
      onIncidentCreated(analyzed);
    } catch {
      // Incident is already saved — navigate to detail view where user can retry analysis
      setProgressMessage(null);
      onIncidentCreated(created);
    }
  }

  return (
    <div className="max-w-3xl">
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="pb-5 border-b border-slate-100">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Report New Incident
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Provide technical context and logs. IncidentIQ will store the record, search matching
            past incidents, and generate an evidence-grounded investigation plan.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {progressMessage && (
          <div className="mt-5 flex items-center gap-3 px-4 py-3 rounded-lg bg-slate-900 text-white text-sm">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
            <span>{progressMessage}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="inc-title"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Incident Title <span className="text-red-600">*</span>
            </label>
            <input
              id="inc-title"
              type="text"
              required
              minLength={3}
              maxLength={200}
              disabled={busy}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. PostgreSQL connection timeouts on order checkout API"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 disabled:bg-slate-50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="inc-category"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Category <span className="text-red-600">*</span>
              </label>
              <select
                id="inc-category"
                disabled={busy}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {INCIDENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="inc-severity"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Severity Level <span className="text-red-600">*</span>
              </label>
              <select
                id="inc-severity"
                disabled={busy}
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="inc-occurred"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Occurred At <span className="text-red-600">*</span>
              </label>
              <input
                id="inc-occurred"
                type="datetime-local"
                required
                disabled={busy}
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="inc-tech"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Technology / Stack <span className="text-red-600">*</span>
            </label>
            <input
              id="inc-tech"
              type="text"
              required
              minLength={2}
              maxLength={240}
              disabled={busy}
              value={technology}
              onChange={(e) => setTechnology(e.target.value)}
              placeholder="e.g. PostgreSQL, Node.js, PgBouncer"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="inc-desc"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Incident Description <span className="text-red-600">*</span>
            </label>
            <textarea
              id="inc-desc"
              rows={4}
              required
              minLength={5}
              maxLength={8000}
              disabled={busy}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what failed, affected endpoints or services, recent deployments, and observed impact..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="inc-error"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Error Message
            </label>
            <input
              id="inc-error"
              type="text"
              maxLength={4000}
              disabled={busy}
              value={errorMessage}
              onChange={(e) => setErrorMessage(e.target.value)}
              placeholder="e.g. Error: timeout exceeded when trying to connect (ECONNREFUSED)"
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="inc-logs"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Relevant Logs or Stack Trace
            </label>
            <textarea
              id="inc-logs"
              rows={5}
              maxLength={12000}
              disabled={busy}
              value={logs}
              onChange={(e) => setLogs(e.target.value)}
              placeholder="Paste stack traces, container logs, or HTTP proxy error lines..."
              className="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
            />
          </div>

          <div className="pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoAnalyze}
                disabled={busy}
                onChange={(e) => setAutoAnalyze(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-blue-600"
              />
              <span>Automatically run Gemini AI analysis &amp; historical matching</span>
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{autoAnalyze ? 'Submit & Analyze Incident' : 'Save Incident'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
