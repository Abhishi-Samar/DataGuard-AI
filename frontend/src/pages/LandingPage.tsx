import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  FileSearch,
  GitBranch,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Table2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useHealth } from '../api/queries';
import { BrandMark } from '../components/Layout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';

const FEATURES = [
  {
    icon: FileSearch,
    title: 'Deep Profiling & EDA',
    description:
      'Inferred column roles, missingness, moments, quartiles, histograms and numeric correlation heatmaps.',
  },
  {
    icon: Wrench,
    title: 'Evidence-First Review',
    description:
      'Separates observed violations from model suspicions. Approve, edit, reject or explicitly merge in atomic batches.',
  },
  {
    icon: GitBranch,
    title: 'Immutable Version History',
    description:
      'Original bytes stay untouched. Every edit creates a revision with undo, redo, restore and owner-scoped audit logs.',
  },
  {
    icon: Sparkles,
    title: 'Honest ML Readiness',
    description:
      'Matched split-before-fit baselines comparing working vs original tables, with leakage warnings and skipped model reasons.',
  },
  {
    icon: Table2,
    title: 'Interactive Workspace',
    description:
      'Search, sort and page with stable 1-based row IDs, inline scalar/null edits and side-by-side original comparison.',
  },
  {
    icon: Bot,
    title: 'Local-First Assistant',
    description:
      'Summarizes issues and findings locally by default. Remote Groq calls require explicit per-request consent.',
  },
];

export function LandingPage() {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated, openTokenGate } = useAuth();
  const health = useHealth();
  const healthy = health.data?.status === 'ok';

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top nav */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-white/80 backdrop-blur-md dark:bg-navy-950/80">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              DataGuard <span className="text-indigo-600 dark:text-indigo-400">AI</span>
            </span>
          </Link>

          <div className="flex items-center gap-2.5">
            <Badge tone={healthy ? 'teal' : 'neutral'} dot className="hidden sm:inline-flex">
              {healthy ? 'API Online' : health.isLoading ? 'Checking API' : 'API Standby'}
            </Badge>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-slate-600 transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => (isAuthenticated ? navigate('/dashboard') : openTokenGate('login'))}
            >
              {isAuthenticated ? 'Dashboard' : 'Sign in'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => (isAuthenticated ? navigate('/dashboard') : openTokenGate('signup'))}
            >
              {isAuthenticated ? (
                <>
                  Open workspace <ArrowRight className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  <KeyRound className="h-3.5 w-3.5" />
                  Sign up
                </>
              )}
            </Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="bg-grid-pattern relative overflow-hidden border-b border-[var(--border-subtle)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 left-1/2 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-indigo-500/15 blur-3xl dark:bg-indigo-500/20"
        />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <Badge tone="indigo" dot className="mb-5">
                Versioned Tabular Quality · OpenAPI v1
              </Badge>
              <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08] dark:text-white">
                Audit, repair and verify tabular data{' '}
                <span className="bg-gradient-to-r from-indigo-600 to-teal-500 bg-clip-text text-transparent dark:from-indigo-400 dark:to-teal-300">
                  before a model ever sees it.
                </span>
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
                DataGuard AI combines deterministic domain checks, statistical profiling and
                explainable anomaly detectors in a private, version-checked workspace. Every edit
                is reversible and requires explicit human approval.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button
                  size="lg"
                  variant="primary"
                  onClick={() => navigate('/dashboard')}
                >
                  Launch dashboard
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Button size="lg" variant="secondary" onClick={() => openTokenGate('signup')}>
                  <KeyRound className="h-4 w-4" />
                  {isAuthenticated ? 'Switch account' : 'Create free account'}
                </Button>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                  CSV, XLSX, JSON, Parquet & PostgreSQL
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  In-memory Bearer auth
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                  Zero silent mutations
                </span>
              </div>
            </div>

            {/* Architecture summary card (no simulated production metrics) */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-slate-200 bg-white/95 p-6 shadow-xl shadow-slate-900/5 backdrop-blur dark:border-navy-600 dark:bg-navy-800/95 dark:shadow-none">
                <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-navy-700">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Review Pipeline
                  </span>
                  <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-300">
                    /api/v1/datasets
                  </span>
                </div>

                <ol className="space-y-3.5">
                  {[
                    {
                      step: '01',
                      title: 'Ingest immutable snapshot',
                      detail: 'Assigns stable 1-based row IDs and preserves raw source bytes at v0.',
                    },
                    {
                      step: '02',
                      title: 'Profile & score six dimensions',
                      detail: 'Completeness, validity, consistency, uniqueness, accuracy proxy and integrity.',
                    },
                    {
                      step: '03',
                      title: 'Separate observations from suspicions',
                      detail: 'Only you approve deterministic fixes, estimates or explicit duplicate merges.',
                    },
                    {
                      step: '04',
                      title: 'Evaluate ML readiness & export',
                      detail: 'Split-before-fit baselines, audited revisions and spreadsheet-safe exports.',
                    },
                  ].map((item) => (
                    <li
                      key={item.step}
                      className="flex items-start gap-3.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-navy-700 dark:bg-navy-900/60"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 font-mono text-[11px] font-semibold text-white">
                        {item.step}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {item.detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Built for accountable data engineering
          </h2>
          <p className="mt-2 text-sm text-slate-600 sm:text-base dark:text-slate-400">
            Every displayed score, chart and export comes directly from your versioned backend
            revision — never fabricated placeholders.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md dark:border-navy-700 dark:bg-navy-800 dark:hover:border-indigo-500/50"
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white dark:bg-indigo-500/15 dark:text-indigo-300">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--border-subtle)] bg-white/50 dark:bg-navy-950/60">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6 lg:px-8 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <BrandMark size="sm" />
            <span>DataGuard AI · Versioned Data Quality & ML Readiness</span>
          </div>
          <p>Scores estimate observable proxies and never guarantee factual accuracy.</p>
        </div>
      </footer>
    </div>
  );
}
