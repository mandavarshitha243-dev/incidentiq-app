import {useEffect, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Brain,
  CheckCircle2,
  History,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  analyzeIncident,
  fetchIncident,
  resolveIncident,
  updateIncidentStatus,
} from '../api.ts';
import type {Incident, IncidentStatus} from '../types.ts';
import {
  formatDateTime,
  SeverityLabel,
  StatusLabel,
  toLocalDateTimeInput,
} from './StatusIndicators.tsx';

interface IncidentDetailViewProps {
  incidentId: string;
  initialIncident: Incident | null;
  onBack: () => void;
  onOpenIncident: (incidentId: string) => void;
  onAskAgent: (incident: Incident) => void;
  onIncidentUpdated: (incident: Incident) => void;
}

export function IncidentDetailView({
  incidentId,
  initialIncident,
  onBack,
  onOpenIncident,
  onAskAgent,
  onIncidentUpdated,
}: IncidentDetailViewProps) {
  const [incident, setIncident] = useState<Incident | null>(initialIncident);
  const [loading, setLoading] = useState(!initialIncident || initialIncident.id !== incidentId);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [showResolveForm, setShowResolveForm] = useState(false);
  const [rootCause, setRootCause] = useState('');
  const [resolutionText, setResolutionText] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [resolvedAt, setResolvedAt] = useState(() => toLocalDateTimeInput());
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setActionError(null);
    setShowResolveForm(false);

    fetchIncident(incidentId)
      .then((data) => {
        if (active) {
          setIncident(data);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load incident.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [incidentId]);

  async function handleRunAnalysis() {
    if (!incident) return;
    setAnalyzing(true);
    setActionError(null);
    try {
      const {incident: updated} = await analyzeIncident(incident.id);
      setIncident(updated);
      onIncidentUpdated(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleStatusChange(nextStatus: IncidentStatus) {
    if (!incident || nextStatus === incident.status) return;
    setActionError(null);
    try {
      const updated = await updateIncidentStatus(incident.id, nextStatus);
      setIncident(updated);
      onIncidentUpdated(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  }

  async function handleResolveSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!incident) return;
    setResolving(true);
    setResolveError(null);
    try {
      const updated = await resolveIncident(incident.id, {
        rootCause,
        resolution: resolutionText,
        resolutionNotes,
        resolvedAt: new Date(resolvedAt).toISOString(),
      });
      setIncident(updated);
      setShowResolveForm(false);
      onIncidentUpdated(updated);
    } catch (err) {
      setResolveError(err instanceof Error ? err.message : 'Failed to save resolution.');
    } finally {
      setResolving(false);
    }
  }

  if (loading && !incident) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (loadError || !incident) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-800">
        <p>{loadError || 'Incident not found.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back</span>
        </button>
      </div>
    );
  }

  const analysis = incident.aiAnalysis;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to list</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onAskAgent(incident)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ask AI Agent</span>
            </button>

            <button
              type="button"
              disabled={analyzing}
              onClick={() => void handleRunAnalysis()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {analyzing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{analysis ? 'Re-run AI Analysis' : 'Run AI Analysis'}</span>
            </button>

            {incident.status !== 'resolved' && (
              <button
                type="button"
                onClick={() => setShowResolveForm((open) => !open)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Resolve Incident</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="font-mono font-semibold text-slate-700">
              {incident.incidentCode}
            </span>
            <span aria-hidden="true">·</span>
            <span>{incident.category}</span>
            <span aria-hidden="true">·</span>
            <span>{incident.technology}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Occurred {formatDateTime(incident.occurredAt)}
            </span>
          </div>

          <h2 className="mt-2 font-display text-2xl font-bold text-slate-900 [text-wrap:balance]">
            {incident.title}
          </h2>

          <div className="mt-4 flex flex-wrap items-center gap-6">
            <SeverityLabel severity={incident.severity} />
            <StatusLabel status={incident.status} />
            {incident.status !== 'resolved' && (
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="detail-status" className="text-slate-500">
                  Update status:
                </label>
                <select
                  id="detail-status"
                  value={incident.status}
                  onChange={(e) => void handleStatusChange(e.target.value as IncidentStatus)}
                  className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-300 rounded-md text-slate-800"
                >
                  <option value="open">Open</option>
                  <option value="investigating">Investigating</option>
                </select>
              </div>
            )}
          </div>

          {actionError && (
            <div
              role="alert"
              className="mt-4 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
            >
              {actionError}
            </div>
          )}

          <div className="mt-6 pt-5 border-t border-slate-100 space-y-4 text-sm">
            <div>
              <p className="text-xs font-semibold text-slate-500">Description</p>
              <p className="mt-1.5 text-slate-800 leading-relaxed whitespace-pre-wrap">
                {incident.description}
              </p>
            </div>

            {incident.errorMessage && (
              <div>
                <p className="text-xs font-semibold text-slate-500">Error Message</p>
                <p className="mt-1.5 font-mono text-xs text-red-800 bg-red-50/70 border border-red-200 rounded-lg px-3.5 py-2.5 break-words">
                  {incident.errorMessage}
                </p>
              </div>
            )}

            {incident.logs && (
              <div>
                <p className="text-xs font-semibold text-slate-500">Logs &amp; Stack Trace</p>
                <pre className="mt-1.5 font-mono text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3.5 overflow-x-auto leading-relaxed">
                  {incident.logs}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>

      {showResolveForm && (
        <section className="bg-white border border-emerald-300 rounded-xl p-6">
          <div className="pb-4 border-b border-slate-100">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Mark Incident as Resolved
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Verified root cause and resolution steps are persisted so the AI agent can retrieve
              them when similar incidents happen in the future.
            </p>
          </div>

          {resolveError && (
            <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {resolveError}
            </div>
          )}

          <form onSubmit={(e) => void handleResolveSubmit(e)} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="res-root-cause"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Actual Root Cause <span className="text-red-600">*</span>
              </label>
              <textarea
                id="res-root-cause"
                rows={3}
                required
                minLength={5}
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                placeholder="State the confirmed technical root cause..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div>
              <label
                htmlFor="res-applied"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Resolution Applied <span className="text-red-600">*</span>
              </label>
              <textarea
                id="res-applied"
                rows={3}
                required
                minLength={5}
                value={resolutionText}
                onChange={(e) => setResolutionText(e.target.value)}
                placeholder="Describe the exact fix, config change, or patch applied..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="res-notes"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Additional Notes
                </label>
                <input
                  id="res-notes"
                  type="text"
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Verification metrics, follow-up tickets..."
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div>
                <label
                  htmlFor="res-date"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Resolution Date &amp; Time
                </label>
                <input
                  id="res-date"
                  type="datetime-local"
                  required
                  value={resolvedAt}
                  onChange={(e) => setResolvedAt(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowResolveForm(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resolving}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {resolving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>Save Verified Resolution</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {incident.status === 'resolved' && incident.resolution && (
        <section className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-emerald-200/70">
            <div className="flex items-center gap-2 text-emerald-900">
              <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold">
                Confirmed Root Cause &amp; Verified Resolution
              </h3>
            </div>
            <span className="font-mono text-xs text-emerald-800 tabular-nums">
              Resolved {formatDateTime(incident.resolvedAt)}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            <div>
              <p className="text-xs font-semibold text-emerald-800">Actual Root Cause</p>
              <p className="mt-1.5 text-slate-800 leading-relaxed whitespace-pre-wrap">
                {incident.resolution.rootCause}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-emerald-800">Resolution Applied</p>
              <p className="mt-1.5 text-slate-800 leading-relaxed whitespace-pre-wrap">
                {incident.resolution.resolution}
              </p>
            </div>
          </div>

          {incident.resolution.resolutionNotes && (
            <div className="mt-4 pt-3 border-t border-emerald-200/70 text-xs text-slate-700">
              <span className="font-semibold text-emerald-800">Notes:</span>{' '}
              {incident.resolution.resolutionNotes}
            </div>
          )}
        </section>
      )}

      {!analysis ? (
        <section className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <Sparkles className="w-5 h-5 text-slate-500 mx-auto" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-900">
            No AI triage analysis generated yet
          </h3>
          <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
            Run multi-stage Gemini analysis to extract technical signals, match historical records
            in your database, and produce structured diagnostic steps.
          </p>
          <button
            type="button"
            disabled={analyzing}
            onClick={() => void handleRunAnalysis()}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {analyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Run AI Analysis</span>
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  AI Triage Analysis
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {analysis.extractedTechnicalDetails.normalizedSummary}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                {formatDateTime(analysis.analyzedAt)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <p className="font-medium text-slate-500">Error Signatures</p>
                <p className="mt-1 font-mono text-slate-800 leading-relaxed">
                  {analysis.extractedTechnicalDetails.errorSignatures.join(' · ') ||
                    'None detected'}
                </p>
              </div>
              <div>
                <p className="font-medium text-slate-500">Affected Components</p>
                <p className="mt-1 text-slate-700 leading-relaxed">
                  {analysis.extractedTechnicalDetails.affectedComponents.join(' · ') ||
                    'None detected'}
                </p>
              </div>
              <div>
                <p className="font-medium text-slate-500">Search Keywords</p>
                <p className="mt-1 text-slate-700 leading-relaxed">
                  {analysis.extractedTechnicalDetails.keywords.join(', ') || 'None'}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700">
                Possible Root Causes (AI Hypotheses — Unconfirmed)
              </p>
              <div className="mt-3 divide-y divide-slate-100">
                {analysis.possibleRootCauses.map((item, idx) => (
                  <div key={idx} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-sm font-medium text-slate-900">{item.cause}</p>
                      <span className="text-xs font-mono text-slate-500 shrink-0">
                        {item.likelihood} likelihood
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">{item.evidence}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">
                  Recommended Investigation Steps
                </p>
                <span className="text-xs text-amber-700 font-medium">Human review required</span>
              </div>
              <ol className="mt-3 space-y-3">
                {analysis.recommendedInvestigationSteps.map((item, idx) => (
                  <li key={idx} className="text-sm">
                    <p className="font-medium text-slate-900">
                      <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      {item.step}
                    </p>
                    <p className="mt-0.5 ml-6 text-xs text-slate-600 leading-relaxed">
                      {item.rationale}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700">
                Suggested Resolution (Requires Engineer Approval)
              </p>
              <p className="mt-1.5 text-sm text-slate-800 leading-relaxed">
                {analysis.suggestedResolution.summary}
              </p>
              {analysis.suggestedResolution.steps.length > 0 && (
                <ul className="mt-2.5 space-y-1.5 list-disc list-inside text-xs text-slate-700">
                  {analysis.suggestedResolution.steps.map((step, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {step}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 bg-slate-50 -mx-6 -mb-6 px-6 py-4 rounded-b-xl">
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-slate-800">Confidence &amp; Evidence Gaps</p>
                  <p className="text-slate-600 leading-relaxed">
                    {analysis.confidenceAndUncertainty}
                  </p>
                  {analysis.missingInformationQuestions.length > 0 && (
                    <div className="pt-1">
                      <p className="font-medium text-slate-700">
                        Additional information that would improve diagnosis:
                      </p>
                      <ul className="mt-1 list-disc list-inside text-slate-600 space-y-1">
                        {analysis.missingInformationQuestions.map((q, idx) => (
                          <li key={idx}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <History className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Retrieved Historical Incidents
                  </h3>
                  <p className="text-xs text-slate-500">
                    Verified records retrieved from database
                  </p>
                </div>
              </div>

              <p className="mt-4 text-xs text-slate-700 leading-relaxed">
                {analysis.historicalContextUsage}
              </p>

              {analysis.matchedHistoricalIncidents.length === 0 ? (
                <div className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
                  No matching historical incidents were found in your database yet. Once you
                  resolve incidents, future reports with similar technologies or error signatures
                  will surface their confirmed fixes here.
                </div>
              ) : (
                <div className="mt-4 divide-y divide-slate-200">
                  {analysis.matchedHistoricalIncidents.map((match) => (
                    <div key={match.incidentId} className="py-4 first:pt-1 last:pb-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenIncident(match.incidentId)}
                          className="text-left text-sm font-semibold text-slate-900 hover:text-blue-700 cursor-pointer"
                        >
                          <span className="font-mono text-xs text-slate-500 mr-2 tabular-nums">
                            {match.incidentCode}
                          </span>
                          {match.title}
                        </button>
                        <span className="font-mono text-xs font-medium text-slate-700 shrink-0 tabular-nums">
                          {match.score}% match
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <StatusLabel status={match.status} />
                        <span aria-hidden="true">·</span>
                        <span>{match.technology}</span>
                      </div>

                      <p className="mt-2 text-xs text-slate-600">
                        <span className="font-medium text-slate-700">Signals:</span>{' '}
                        {match.matchReasons.join(' · ')}
                      </p>

                      {match.rootCause && (
                        <div className="mt-2.5 text-xs">
                          <span className="font-semibold text-emerald-800">
                            Confirmed Root Cause:
                          </span>{' '}
                          <span className="text-slate-700">{match.rootCause}</span>
                        </div>
                      )}

                      {match.resolution && (
                        <div className="mt-1.5 text-xs">
                          <span className="font-semibold text-emerald-800">
                            Verified Resolution:
                          </span>{' '}
                          <span className="text-slate-700">{match.resolution}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {analysis.hindsightMemoriesUsed && analysis.hindsightMemoriesUsed.length > 0 && (
              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                  <Brain className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Hindsight Cloud Memories Recalled
                    </h3>
                    <p className="text-xs text-slate-500">
                      Long-term facts returned via client.recall()
                    </p>
                  </div>
                </div>
                <ul className="mt-3 divide-y divide-slate-100 text-xs text-slate-700">
                  {analysis.hindsightMemoriesUsed.map((mem) => (
                    <li key={mem.id} className="py-2.5 first:pt-1 last:pb-0 space-y-1">
                      <span className="font-mono text-slate-500">{mem.type}</span>
                      <p className="leading-relaxed">{mem.text}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
