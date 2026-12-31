import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useParams } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bot,
  ChevronRight,
  Download,
  GitFork,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Settings,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  Table2,
  Workflow,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useDatasets, useHealth } from '../api/queries';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';

export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'h-7 w-7 rounded-lg' : 'h-8 w-8 rounded-xl';
  return (
    <div
      className={`flex ${dim} items-center justify-center bg-gradient-to-br from-indigo-500 to-teal-500 text-white shadow-sm shadow-indigo-500/30`}
    >
      <ShieldCheck className={size === 'sm' ? 'h-4 w-4' : 'h-4.5 w-4.5'} aria-hidden="true" />
    </div>
  );
}

export function AppShell({
  children,
  onOpenImport,
}: {
  children: ReactNode;
  onOpenImport: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated, user, openTokenGate, clearToken } = useAuth();
  const { datasetId } = useParams();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const healthQuery = useHealth();
  const datasetsQuery = useDatasets();
  const datasets = datasetsQuery.data ?? [];

  const apiHealthy = healthQuery.data?.status === 'ok';
  const apiPending = healthQuery.isLoading;

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `group flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-indigo-500/15 text-white shadow-inner ring-1 ring-indigo-500/30'
        : 'text-slate-300/80 hover:bg-white/5 hover:text-white'
    }`;

  const datasetNavItems = datasetId
    ? [
        { to: `/datasets/${datasetId}`, label: 'Overview', icon: BarChart3, end: true },
        { to: `/datasets/${datasetId}/workspace`, label: 'Workspace', icon: Table2 },
        { to: `/datasets/${datasetId}/profile`, label: 'Profile & EDA', icon: Activity },
        { to: `/datasets/${datasetId}/review`, label: 'Issue Review', icon: Wrench },
        { to: `/datasets/${datasetId}/readiness`, label: 'ML Readiness', icon: Sparkles },
        { to: `/datasets/${datasetId}/assistant`, label: 'Assistant', icon: Bot },
        { to: `/datasets/${datasetId}/history`, label: 'Audit History', icon: History },
        { to: `/datasets/${datasetId}/settings`, label: 'Rules & Weights', icon: Settings2 },
        { to: `/datasets/${datasetId}/exports`, label: 'Reports & Export', icon: Download },
      ]
    : [];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)] text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
        <Link to="/" className="flex items-center gap-2.5" onClick={() => setSidebarOpen(false)}>
          <BrandMark />
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight text-white">DataGuard AI</p>
            <p className="text-[10px] font-medium uppercase tracking-widest text-indigo-300/80">
              Enterprise v1
            </p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
            Platform
          </p>
          <NavLink
            to="/dashboard"
            className={navClass}
            onClick={() => setSidebarOpen(false)}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0 text-indigo-400" />
            <span>Dashboard</span>
          </NavLink>
          <NavLink
            to="/relationships"
            className={navClass}
            onClick={() => setSidebarOpen(false)}
          >
            <GitFork className="h-4 w-4 shrink-0 text-teal-400" />
            <span>Relationships</span>
          </NavLink>
          <NavLink
            to="/pipelines"
            className={navClass}
            onClick={() => setSidebarOpen(false)}
          >
            <Workflow className="h-4 w-4 shrink-0 text-blue-400" />
            <span>Pipelines</span>
          </NavLink>
          <NavLink
            to="/assistant"
            className={navClass}
            onClick={() => setSidebarOpen(false)}
          >
            <Bot className="h-4 w-4 shrink-0 text-violet-400" />
            <span>Analytics Assistant</span>
          </NavLink>
          <NavLink
            to="/history"
            className={navClass}
            onClick={() => setSidebarOpen(false)}
          >
            <History className="h-4 w-4 shrink-0 text-slate-400" />
            <span>Reports & History</span>
          </NavLink>
          <NavLink
            to="/settings"
            className={navClass}
            onClick={() => setSidebarOpen(false)}
          >
            <Settings className="h-4 w-4 shrink-0 text-slate-400" />
            <span>Settings</span>
          </NavLink>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              if (!isAuthenticated) openTokenGate();
              else onOpenImport();
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-300/80 transition-colors hover:bg-white/5 hover:text-white"
          >
            <Plus className="h-4 w-4 shrink-0 text-teal-400" />
            <span>Import dataset</span>
          </button>
        </div>

        {datasetId && (
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Active Dataset
            </p>
            {datasetNavItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={navClass}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon className="h-4 w-4 shrink-0 opacity-80" />
                <span className="truncate">{label}</span>
              </NavLink>
            ))}
          </div>
        )}

        {isAuthenticated && datasets.length > 0 && (
          <div className="space-y-1">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Recent Tables ({datasets.length})
            </p>
            <div className="space-y-0.5">
              {datasets.slice(0, 6).map((ds) => {
                const active = ds.id === datasetId;
                return (
                  <Link
                    key={ds.id}
                    to={`/datasets/${ds.id}`}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-xs transition ${
                      active
                        ? 'bg-white/10 font-medium text-white'
                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                    }`}
                  >
                    <span className="truncate">{ds.name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">
                      v{ds.version}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                apiHealthy
                  ? 'bg-teal-400 shadow-[0_0_8px_rgba(45,212,191,0.8)]'
                  : apiPending
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-500'
              }`}
              aria-hidden="true"
            />
            <span className="font-medium text-slate-200">
              {apiHealthy ? 'API Online' : apiPending ? 'Checking API' : 'API Offline'}
            </span>
          </div>
          <span className="font-mono text-[10px] text-slate-400">v1</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-indigo-600 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-white/10 lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 max-w-[82vw] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-white/85 px-3 backdrop-blur-md sm:gap-3 sm:px-6 dark:bg-navy-900/85">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="shrink-0 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-navy-750"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex min-w-0 items-center gap-1.5 overflow-hidden text-xs text-slate-500 dark:text-slate-400">
              <Link
                to="/dashboard"
                className={`shrink-0 font-medium hover:text-slate-900 dark:hover:text-white ${
                  datasetId ? 'hidden sm:inline' : ''
                }`}
              >
                DataGuard
              </Link>
              {location.pathname !== '/dashboard' && (
                <>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 opacity-60 ${datasetId ? 'hidden sm:inline' : ''}`}
                  />
                  <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                    {datasetId
                      ? datasets.find((d) => d.id === datasetId)?.name || 'Dataset'
                      : location.pathname.startsWith('/relationships')
                        ? 'Relationships'
                        : location.pathname.startsWith('/pipelines')
                          ? 'Pipelines'
                          : location.pathname.startsWith('/assistant')
                            ? 'Analytics Assistant'
                            : location.pathname.startsWith('/history')
                              ? 'Reports & History'
                              : location.pathname.startsWith('/settings')
                                ? 'Settings'
                                : 'Workspace'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-slate-600 transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {isAuthenticated ? (
              <div className="flex shrink-0 items-center gap-1.5">
                <Badge tone="teal" dot className="hidden md:inline-flex">
                  {user?.name || 'Signed in'}
                </Badge>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openTokenGate('login')}
                  aria-label="Switch account"
                  className="shrink-0"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Account</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={clearToken}
                  aria-label="Sign out"
                  title="Sign out"
                  className="shrink-0 px-2"
                >
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => openTokenGate('login')}
                  className="hidden shrink-0 sm:inline-flex"
                >
                  Sign in
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => openTokenGate('signup')}
                  className="shrink-0"
                >
                  <span>Sign up</span>
                </Button>
              </div>
            )}
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
