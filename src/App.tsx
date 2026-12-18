/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useCallback, useEffect, useState} from 'react';
import {
  Brain,
  FilePlus2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  ShieldAlert,
  X,
} from 'lucide-react';
import {fetchDashboardStats, logoutAccount} from './api.ts';
import {AgentChatView} from './components/AgentChatView.tsx';
import {AuthView} from './components/AuthView.tsx';
import {DashboardView} from './components/DashboardView.tsx';
import {IncidentDetailView} from './components/IncidentDetailView.tsx';
import {IncidentHistoryView} from './components/IncidentHistoryView.tsx';
import {MemoryView} from './components/MemoryView.tsx';
import {ReportIncidentView} from './components/ReportIncidentView.tsx';
import type {DashboardStats, Incident, User} from './types.ts';

type ActiveView = 'dashboard' | 'report' | 'history' | 'detail' | 'memory' | 'chat';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('dashboard');
  const [previousView, setPreviousView] = useState<ActiveView>('dashboard');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
  const [chatIncidentContext, setChatIncidentContext] = useState<Incident | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    if (!user) return;
    setStatsLoading(true);
    setStatsError(null);
    try {
      const data = await fetchDashboardStats();
      setStats(data);
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Failed to load dashboard stats.');
    } finally {
      setStatsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void loadStats();
    }
  }, [user, loadStats]);

  function navigateTo(view: ActiveView) {
    if (view !== 'chat') {
      setChatIncidentContext(null);
    }
    setActiveView(view);
    setMobileNavOpen(false);
    if (view === 'dashboard') {
      void loadStats();
    }
  }

  function openIncident(incidentId: string, incident?: Incident) {
    setPreviousView(activeView === 'detail' ? previousView : activeView);
    setSelectedIncidentId(incidentId);
    setSelectedIncident(incident ?? null);
    setActiveView('detail');
    setMobileNavOpen(false);
  }

  async function handleSignOut() {
    await logoutAccount();
    setUser(null);
    setStats(null);
    setSelectedIncidentId(null);
    setSelectedIncident(null);
    setChatIncidentContext(null);
    setActiveView('dashboard');
  }

  if (!user) {
    return <AuthView onAuthenticated={setUser} />;
  }

  const pageTitles: Record<ActiveView, string> = {
    dashboard: 'Dashboard',
    report: 'Report Incident',
    history: 'Incident History',
    detail: selectedIncident?.incidentCode || 'Incident Details',
    memory: 'Hindsight Memory',
    chat: 'AI Response Agent',
  };

  const navItems: Array<{
    id: ActiveView;
    label: string;
    Icon: typeof LayoutDashboard;
  }> = [
    {id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard},
    {id: 'report', label: 'Report Incident', Icon: FilePlus2},
    {id: 'history', label: 'Incident History', Icon: History},
    {id: 'memory', label: 'Hindsight Memory', Icon: Brain},
    {id: 'chat', label: 'AI Response Agent', Icon: MessageSquare},
  ];

  const isNavActive = (id: ActiveView) =>
    activeView === id || (activeView === 'detail' && id === 'history');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="flex items-center gap-2.5 text-slate-900 cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
                IncidentIQ
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <nav className="p-3 space-y-1" aria-label="Main navigation">
            {navItems.map(({id, label, Icon}) => {
              const active = isNavActive(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateTo(id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 truncate">{user.name}</p>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">IncidentIQ</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {pageTitles[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeView !== 'report' && (
              <button
                type="button"
                onClick={() => navigateTo('report')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Report Incident</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {activeView === 'dashboard' && (
            <DashboardView
              stats={stats}
              loading={statsLoading}
              error={statsError}
              onRefresh={() => void loadStats()}
              onNavigateReport={() => navigateTo('report')}
              onNavigateHistory={() => navigateTo('history')}
              onOpenIncident={(id) => openIncident(id)}
            />
          )}

          {activeView === 'report' && (
            <ReportIncidentView
              onIncidentCreated={(created) => {
                void loadStats();
                setPreviousView('history');
                setSelectedIncidentId(created.id);
                setSelectedIncident(created);
                setActiveView('detail');
              }}
              onCancel={() => navigateTo('dashboard')}
            />
          )}

          {activeView === 'history' && (
            <IncidentHistoryView
              onOpenIncident={(id) => openIncident(id)}
              onNavigateReport={() => navigateTo('report')}
            />
          )}

          {activeView === 'detail' && selectedIncidentId && (
            <IncidentDetailView
              incidentId={selectedIncidentId}
              initialIncident={selectedIncident}
              onBack={() =>
                navigateTo(previousView === 'detail' ? 'history' : previousView)
              }
              onOpenIncident={(id) => openIncident(id)}
              onAskAgent={(incident) => {
                setChatIncidentContext(incident);
                setActiveView('chat');
              }}
              onIncidentUpdated={(updated) => {
                setSelectedIncident(updated);
                void loadStats();
              }}
            />
          )}

          {activeView === 'memory' && <MemoryView />}

          {activeView === 'chat' && (
            <AgentChatView
              initialIncidentContext={chatIncidentContext}
              onOpenIncident={(id) => openIncident(id)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
