import {useEffect, useRef, useState} from 'react';
import {History, Loader2, Plus, Send} from 'lucide-react';
import {
  createConversation,
  fetchConversations,
  fetchIncidents,
  sendConversationMessage,
} from '../api.ts';
import type {Conversation, Incident} from '../types.ts';
import {formatShortDate, StatusLabel} from './StatusIndicators.tsx';

interface AgentChatViewProps {
  initialIncidentContext: Incident | null;
  onOpenIncident: (incidentId: string) => void;
}

const SUGGESTED_PROMPTS = [
  'Have we encountered a similar issue before?',
  'What was the resolution for our past database or gateway errors?',
  'Why might this error be occurring and what should I investigate first?',
  'Are there any related incidents in our history?',
];

export function AgentChatView({
  initialIncidentContext,
  onOpenIncident,
}: AgentChatViewProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [attachedIncidentId, setAttachedIncidentId] = useState<string>(
    initialIncidentContext?.id ?? '',
  );
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [convList, incList] = await Promise.all([fetchConversations(), fetchIncidents()]);
        if (!active) return;
        setConversations(convList);
        setIncidents(incList);

        if (initialIncidentContext) {
          const matched = convList.find((c) => c.incidentId === initialIncidentContext.id);
          if (matched) {
            setActiveId(matched.id);
            setAttachedIncidentId(initialIncidentContext.id);
          } else {
            const created = await createConversation({
              title: `${initialIncidentContext.incidentCode}: ${initialIncidentContext.title}`.slice(
                0,
                60,
              ),
              incidentId: initialIncidentContext.id,
            });
            if (!active) return;
            setConversations((prev) => [created, ...prev]);
            setActiveId(created.id);
            setAttachedIncidentId(initialIncidentContext.id);
          }
        } else if (convList.length > 0) {
          setActiveId(convList[0].id);
          setAttachedIncidentId(convList[0].incidentId ?? '');
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load agent conversations.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [initialIncidentContext]);

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
  }, [activeConversation?.messages.length, sending]);

  async function handleNewConversation() {
    setError(null);
    try {
      const created = await createConversation({
        title: 'New Investigation',
        incidentId: attachedIncidentId || null,
      });
      setConversations((prev) => [created, ...prev]);
      setActiveId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create conversation.');
    }
  }

  async function handleSendPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    setDraft('');

    try {
      let targetId = activeId;
      if (!targetId) {
        const created = await createConversation({
          title: trimmed.length > 52 ? `${trimmed.slice(0, 49)}...` : trimmed,
          incidentId: attachedIncidentId || null,
        });
        setConversations((prev) => [created, ...prev]);
        setActiveId(created.id);
        targetId = created.id;
      }

      const {conversation: updated} = await sendConversationMessage(targetId, {
        content: trimmed,
        incidentId: attachedIncidentId || null,
      });

      setConversations((prev) => [
        updated,
        ...prev.filter((item) => item.id !== updated.id),
      ]);
      setActiveId(updated.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get AI agent response.');
      setDraft(trimmed);
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <div className="h-[calc(100vh-10rem)] bg-white border border-slate-200 rounded-xl animate-pulse" />
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-[calc(100vh-9.5rem)]">
      <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="p-3.5 border-b border-slate-200">
          <button
            type="button"
            onClick={() => void handleNewConversation()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Conversation</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {conversations.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">
              Start a conversation to search past incidents and analyze root causes.
            </p>
          ) : (
            conversations.map((conv) => {
              const isSelected = conv.id === activeId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setActiveId(conv.id);
                    setAttachedIncidentId(conv.incidentId ?? '');
                    setError(null);
                  }}
                  className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-900 truncate">{conv.title}</p>
                  <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                    {conv.messages.length} msgs · {formatShortDate(conv.updatedAt)}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </aside>

      <section className="lg:col-span-9 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden min-h-[32rem]">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-slate-900 truncate">
              {activeConversation?.title ?? 'AI Response Agent'}
            </h2>
            <p className="text-xs text-slate-500">
              Grounded in your workspace incident database
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="chat-incident-context" className="text-slate-500 whitespace-nowrap">
              Context:
            </label>
            <select
              id="chat-incident-context"
              value={attachedIncidentId}
              onChange={(e) => setAttachedIncidentId(e.target.value)}
              className="max-w-xs px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="">All Workspace History</option>
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.incidentCode} — {inc.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {(!activeConversation || activeConversation.messages.length === 0) && (
            <div className="max-w-2xl mx-auto py-8">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Ask IncidentIQ about past or active incidents
              </h3>
              <p className="mt-1.5 text-sm text-slate-600">
                Every prompt triggers a database search for similar historical incidents before
                generating a response with Gemini.
              </p>
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSendPrompt(prompt)}
                    className="text-left p-3 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeConversation?.messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-3xl rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.content}</div>
              </div>

              {msg.role === 'assistant' &&
                msg.referencedIncidents &&
                msg.referencedIncidents.length > 0 && (
                  <div className="mt-2.5 max-w-3xl w-full space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <History className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retrieved Historical Records Used</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {msg.referencedIncidents.map((ref) => (
                        <button
                          key={ref.incidentId}
                          type="button"
                          onClick={() => onOpenIncident(ref.incidentId)}
                          className="text-left p-3 bg-white border border-slate-200 hover:border-slate-300 rounded-lg transition-colors cursor-pointer"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-700">
                              {ref.incidentCode}
                            </span>
                            <span className="font-mono text-xs text-slate-500 tabular-nums">
                              {ref.score}% match
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-medium text-slate-900 line-clamp-1">
                            {ref.title}
                          </p>
                          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
                            <StatusLabel status={ref.status} />
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{ref.technology}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2.5 text-sm text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Searching incident history and synthesizing response...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <div className="p-4 border-t border-slate-200 bg-white">
          {error && (
            <p className="mb-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendPrompt(draft);
            }}
            className="flex items-center gap-3"
          >
            <input
              type="text"
              value={draft}
              disabled={sending}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about similar past incidents, root causes, or investigation steps..."
              aria-label="Ask IncidentIQ agent"
              className="flex-1 px-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={sending || draft.trim().length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
