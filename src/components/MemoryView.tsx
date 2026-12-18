import {useCallback, useEffect, useState} from 'react';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  fetchMemoryStatus,
  runMemoryReflection,
  syncMemoryBank,
} from '../api.ts';
import type {HindsightStatus, ReflectResult} from '../types.ts';
import {formatDateTime} from './StatusIndicators.tsx';

const REFLECT_PROMPTS = [
  'What recurring failure patterns keep affecting our database and checkout APIs?',
  'Which operational fixes prevented repeat outages across deployments and messaging?',
  'Based on our incident history, what preventive guardrails should our SRE team prioritize next?',
];

export function MemoryView() {
  const [status, setStatus] = useState<HindsightStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const [query, setQuery] = useState(REFLECT_PROMPTS[0]);
  const [reflecting, setReflecting] = useState(false);
  const [reflection, setReflection] = useState<ReflectResult | null>(null);
  const [reflectError, setReflectError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMemoryStatus();
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Hindsight memory status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function handleSync() {
    setSyncing(true);
    setSyncMessage(null);
    setError(null);
    try {
      const result = await syncMemoryBank();
      setSyncMessage(
        `Retained ${result.synced}/${result.total} incidents into Hindsight bank ${result.bankId}.`,
      );
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync incidents to Hindsight.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleReflect(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setReflecting(true);
    setReflectError(null);
    setReflection(null);
    try {
      const result = await runMemoryReflection(trimmed);
      setReflection(result);
      await loadStatus();
    } catch (err) {
      setReflectError(err instanceof Error ? err.message : 'Failed to run Hindsight reflection.');
    } finally {
      setReflecting(false);
    }
  }

  if (loading && !status) {
    return (
      <div className="space-y-5">
        <div className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  const stages = [
    {
      id: 'cold_start' as const,
      label: '01. Cold Start',
      range: '0–1 resolved',
      description:
        'Generic diagnostic guidance. The agent honestly flags missing team history and asks targeted questions.',
    },
    {
      id: 'building_memory' as const,
      label: '02. Building Memory',
      range: '2–5 resolved',
      description:
        'Retained root causes and error signatures start surfacing during triage and grounded agent chat.',
    },
    {
      id: 'pattern_aware' as const,
      label: '03. Pattern-Aware',
      range: '6+ resolved',
      description:
        'Hindsight Reflect connects incidents across services—like repeated PgBouncer exhaustion under batch jobs.',
    },
  ];

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-slate-900">
              <Brain className="w-5 h-5" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold">
                Hindsight Memory Bank
              </h2>
            </div>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Every reported incident and verified fix flows through Hindsight&apos;s three core
              memory operations: <strong className="font-semibold text-slate-800">retain</strong>{' '}
              on save/resolve, <strong className="font-semibold text-slate-800">recall</strong>{' '}
              during triage &amp; chat, and{' '}
              <strong className="font-semibold text-slate-800">reflect</strong> to synthesize
              recurring engineering patterns.
            </p>
            {status && (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span className="font-mono text-slate-700">Bank: {status.bankId}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {status.totalIncidents} total · {status.resolvedIncidents} resolved
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    status.configured ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {status.configured ? (
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {status.configured
                      ? 'Hindsight Cloud connected'
                      : 'Awaiting HINDSIGHT_API_KEY in Settings > Secrets'}
                  </span>
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={syncing || !status?.configured}
            onClick={() => void handleSync()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Sync Workspace to Hindsight</span>
          </button>
        </div>

        {syncMessage && (
          <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {syncMessage}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
          >
            {error}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="pb-4 border-b border-slate-100">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Agent Learning Curve
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Progression based on verified incident resolutions stored in this workspace
          </p>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-5">
          {stages.map((stage) => {
            const active = status?.learningStage === stage.id;
            return (
              <div
                key={stage.id}
                className={`p-4 rounded-lg border transition-colors ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-sm font-semibold">{stage.label}</span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    {stage.range}
                  </span>
                </div>
                <p
                  className={`mt-2 text-xs leading-relaxed ${
                    active ? 'text-slate-200' : 'text-slate-600'
                  }`}
                >
                  {stage.description}
                </p>
                {active && (
                  <p className="mt-3 text-xs font-medium text-emerald-300">
                    Current workspace stage
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Run Hindsight Reflect (Synthesize Patterns)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Reasons across retained incidents to identify recurring system risks and operational
            lessons
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {REFLECT_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => setQuery(prompt)}
              className={`text-left p-3 text-xs rounded-lg border transition-colors cursor-pointer ${
                query === prompt
                  ? 'bg-slate-100 border-slate-300 text-slate-900 font-medium'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {prompt}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleReflect(query);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={query}
            disabled={reflecting}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask Hindsight to reflect across your workspace incident history..."
            aria-label="Hindsight reflection query"
            className="flex-1 px-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={reflecting || query.trim().length < 4}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {reflecting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Reflect on Memory</span>
          </button>
        </form>

        {reflectError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
          >
            {reflectError}
          </div>
        )}

        {reflection && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-800">Hindsight Reflection Output</span>
              <span className="font-mono tabular-nums">
                Based on {reflection.basedOnCount} memories · Bank: {reflection.bankId}
              </span>
            </div>
            <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
              {reflection.abstained || !reflection.text
                ? 'Hindsight had insufficient retained memories to answer this yet. Sync your workspace incidents and retry.'
                : reflection.text}
            </p>
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Memory Operation Trace
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Recent retain, recall, and reflect calls triggered in this workspace
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {status?.recentEvents.length ?? 0} events
          </span>
        </div>

        {!status || status.recentEvents.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No memory operations recorded yet. Report an incident, load example incidents, or run
            AI analysis to populate the live trace.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">Operation</th>
                  <th className="py-2.5 px-4">Result</th>
                  <th className="py-2.5 px-4">Summary</th>
                  <th className="py-2.5 px-4">Detail</th>
                  <th className="py-2.5 px-6 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {status.recentEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-3 px-6 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {ev.operation}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={
                          ev.status === 'ok'
                            ? 'text-emerald-700 font-medium'
                            : ev.status === 'error'
                              ? 'text-red-700 font-medium'
                              : 'text-amber-700 font-medium'
                        }
                      >
                        {ev.status === 'ok'
                          ? 'Completed'
                          : ev.status === 'error'
                            ? 'Failed'
                            : 'Local only'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-900 font-medium max-w-xs truncate">
                      {ev.summary}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-sm truncate">{ev.detail}</td>
                    <td className="py-3 px-6 text-right font-mono text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(ev.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
