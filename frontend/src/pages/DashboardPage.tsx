import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Columns3,
  Database,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Rows3,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDatasets, useDeleteDataset } from '../api/queries';
import type { Dataset } from '../api/types';
import { formatNumber, formatRelativeDate } from '../lib/format';
import { QUALITY_DIMENSIONS } from '../lib/constants';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageSkeleton } from '../components/ui/Skeleton';

export function DashboardPage({ onOpenImport }: { onOpenImport: () => void }) {
  const navigate = useNavigate();
  const { isAuthenticated, openTokenGate } = useAuth();
  const toast = useToast();
  const datasetsQuery = useDatasets();
  const deleteMutation = useDeleteDataset();

  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Dataset | null>(null);

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <EmptyState
          icon={<KeyRound className="h-6 w-6" />}
          title="Sign in to view your datasets"
          description="Datasets are strictly owner-scoped. Sign in or create a free account to upload, profile and review your tables."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" size="md" onClick={() => openTokenGate('login')}>
                <KeyRound className="h-4 w-4" />
                Sign in
              </Button>
              <Button variant="secondary" size="md" onClick={() => openTokenGate('signup')}>
                Create account
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  if (datasetsQuery.isLoading) {
    return <PageSkeleton />;
  }

  if (datasetsQuery.isError) {
    return (
      <ErrorBanner
        error={datasetsQuery.error}
        onRetry={() => void datasetsQuery.refetch()}
        onSignIn={() => openTokenGate('login')}
      />
    );
  }

  const datasets = datasetsQuery.data ?? [];
  const filtered = datasets.filter((ds) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      ds.name.toLowerCase().includes(q) ||
      (ds.sheet ?? '').toLowerCase().includes(q) ||
      ds.columns.some((c) => c.toLowerCase().includes(q))
    );
  });

  const totalRows = datasets.reduce((sum, d) => sum + d.rows, 0);
  const totalCols = datasets.reduce((sum, d) => sum + d.columns.length, 0);
  const totalRevisions = datasets.reduce((sum, d) => sum + d.version, 0);

  const confirmDelete = () => {
    if (!deleteTarget) return;
    deleteMutation.mutate(
      { id: deleteTarget.id, version: deleteTarget.version },
      {
        onSuccess: () => {
          toast.push('Dataset deleted', 'success', `${deleteTarget.name} permanently removed.`);
          setDeleteTarget(null);
        },
        onError: (err) => {
          toast.push('Delete failed', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Dataset Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Owner-scoped versioned tables, quality dimensions and revision history.
          </p>
        </div>
        <Button variant="primary" onClick={onOpenImport}>
          <Plus className="h-4 w-4" />
          Import dataset
        </Button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Active datasets', value: formatNumber(datasets.length, 0), icon: Database, accent: 'text-indigo-600 dark:text-indigo-400' },
          { label: 'Total records', value: formatNumber(totalRows, 0), icon: Rows3, accent: 'text-teal-600 dark:text-teal-400' },
          { label: 'Profiled columns', value: formatNumber(totalCols, 0), icon: Columns3, accent: 'text-blue-600 dark:text-blue-400' },
          { label: 'Saved revisions', value: formatNumber(totalRevisions, 0), icon: FileSpreadsheet, accent: 'text-violet-600 dark:text-violet-400' },
        ].map(({ label, value, icon: Icon, accent }) => (
          <Card key={label} className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
              <Icon className={`h-4 w-4 ${accent}`} aria-hidden="true" />
            </div>
            <p className="mt-2 tabular-nums text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {value}
            </p>
          </Card>
        ))}
      </div>

      {/* Dataset list */}
      <Card>
        <CardHeader
          title={`Your datasets (${filtered.length})`}
          description="Select any table to inspect its profile, review evidence or compare revisions."
          action={
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter tables or columns…"
                aria-label="Filter datasets"
                className="w-56 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
              />
            </div>
          }
        />

        {datasets.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<UploadCloud className="h-6 w-6" />}
              title="No datasets yet"
              description="Import a CSV, XLSX sheet, JSON records file, Parquet table or administrator-configured PostgreSQL source to begin profiling."
              action={
                <Button variant="primary" onClick={onOpenImport}>
                  <UploadCloud className="h-4 w-4" />
                  Import your first dataset
                </Button>
              }
            />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No datasets match &ldquo;{search}&rdquo;.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-navy-700 dark:text-slate-400">
                  <th className="px-5 py-3">Dataset</th>
                  <th className="px-4 py-3">Revision</th>
                  <th className="px-4 py-3 text-right">Rows</th>
                  <th className="px-4 py-3 text-right">Columns</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-700/70">
                {filtered.map((ds) => (
                  <tr
                    key={ds.id}
                    className="group transition-colors hover:bg-slate-50/80 dark:hover:bg-navy-750/60"
                  >
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/datasets/${ds.id}`}
                        className="flex items-center gap-3 font-medium text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-300"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                          <FileSpreadsheet className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{ds.name}</p>
                          <p className="truncate text-xs font-normal text-slate-500 dark:text-slate-400">
                            {ds.sheet ? `Sheet: ${ds.sheet}` : ds.columns.slice(0, 4).join(', ')}
                            {!ds.sheet && ds.columns.length > 4 ? ` +${ds.columns.length - 4}` : ''}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={ds.version > 0 ? 'indigo' : 'neutral'}>
                        <span className="font-mono">v{ds.version}</span>
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-slate-700 dark:text-slate-200">
                      {formatNumber(ds.rows, 0)}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums text-slate-700 dark:text-slate-200">
                      {ds.columns.length}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                      {formatRelativeDate(ds.created_at)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => navigate(`/datasets/${ds.id}`)}
                        >
                          Open
                          <ArrowUpRight className="h-3 w-3" />
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          aria-label={`Delete ${ds.name}`}
                          onClick={() => setDeleteTarget(ds)}
                          className="text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Default six-dimension reference */}
      <Card>
        <CardHeader
          title="Quality scoring methodology"
          description="Default weights across six observable dimensions. Customize per dataset in Rules & Weights."
        />
        <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {QUALITY_DIMENSIONS.map((dim) => (
            <div
              key={dim.key}
              className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 dark:border-navy-700 dark:bg-navy-900/50"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: dim.color }}
                    aria-hidden="true"
                  />
                  {dim.label}
                </span>
                <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {dim.defaultWeight}%
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{dim.description}</p>
            </div>
          ))}
        </div>
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name}"?`}
        description={`This permanently removes revision v${deleteTarget?.version ?? 0}, its original source snapshot and its audit events. This action cannot be undone.`}
        confirmLabel="Permanently delete"
        destructive
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
