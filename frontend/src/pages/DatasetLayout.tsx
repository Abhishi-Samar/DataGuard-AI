import { useState } from 'react';
import { NavLink, Outlet, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bot,
  Download,
  FileSpreadsheet,
  History,
  KeyRound,
  Redo2,
  RotateCcw,
  Settings2,
  Sparkles,
  Table2,
  Trash2,
  Undo2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  useAnalysis,
  useDataset,
  useDeleteDataset,
  useInvalidateDataset,
  useMoveHistory,
} from '../api/queries';
import type { Analysis, Dataset } from '../api/types';
import { formatNumber, formatTimestamp } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageSkeleton } from '../components/ui/Skeleton';

export interface DatasetOutletContext {
  dataset: Dataset;
  analysis: Analysis | undefined;
  analysisLoading: boolean;
  analysisError: unknown;
  refreshAll: () => void;
  openImportSheet: (sheet?: string) => void;
}

export function useDatasetContext() {
  return useOutletContext<DatasetOutletContext>();
}

export function DatasetLayout({
  onOpenImport,
}: {
  onOpenImport: (sheet?: string) => void;
}) {
  const { datasetId } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, openTokenGate } = useAuth();
  const toast = useToast();
  const invalidate = useInvalidateDataset();

  const datasetQuery = useDataset(datasetId);
  const dataset = datasetQuery.data;
  const analysisQuery = useAnalysis(datasetId, dataset?.version);
  const moveMutation = useMoveHistory(datasetId ?? '');
  const deleteMutation = useDeleteDataset();

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <EmptyState
          icon={<KeyRound className="h-6 w-6" />}
          title="Sign in to view dataset"
          description="Sign in or create an account to access your owner-scoped dataset."
          action={
            <Button variant="primary" onClick={() => openTokenGate('login')}>
              <KeyRound className="h-4 w-4" />
              Sign in
            </Button>
          }
        />
      </div>
    );
  }

  if (datasetQuery.isLoading) return <PageSkeleton />;

  if (datasetQuery.isError || !dataset) {
    return (
      <ErrorBanner
        error={datasetQuery.error ?? new Error('Dataset not found.')}
        onRetry={() => void datasetQuery.refetch()}
        onSignIn={() => openTokenGate('login')}
      />
    );
  }

  const refreshAll = () => invalidate(dataset.id);

  const handleHistoryMove = (operation: 'undo' | 'redo' | 'restore') => {
    moveMutation.mutate(
      { operation, version: dataset.version },
      {
        onSuccess: (next) => {
          toast.push(
            operation === 'undo'
              ? 'Reverted last change'
              : operation === 'redo'
                ? 'Reapplied change'
                : 'Restored original snapshot',
            'success',
            `Now at revision v${next.version}.`
          );
          if (operation === 'restore') setConfirmRestore(false);
        },
        onError: (err) => {
          toast.push(
            `${operation} failed`,
            'error',
            err instanceof Error ? err.message : undefined
          );
        },
      }
    );
  };

  const handleDelete = () => {
    deleteMutation.mutate(
      { id: dataset.id, version: dataset.version },
      {
        onSuccess: () => {
          toast.push('Dataset deleted', 'success', `${dataset.name} was permanently removed.`);
          setConfirmDelete(false);
          navigate('/dashboard');
        },
        onError: (err) => {
          toast.push('Delete failed', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  const tabs = [
    { to: `/datasets/${dataset.id}`, label: 'Overview', icon: BarChart3, end: true },
    { to: `/datasets/${dataset.id}/workspace`, label: 'Workspace', icon: Table2 },
    { to: `/datasets/${dataset.id}/profile`, label: 'Profile', icon: Activity },
    {
      to: `/datasets/${dataset.id}/review`,
      label: analysisQuery.data
        ? `Review (${analysisQuery.data.issue_count})`
        : 'Review',
      icon: Wrench,
    },
    { to: `/datasets/${dataset.id}/readiness`, label: 'ML Readiness', icon: Sparkles },
    { to: `/datasets/${dataset.id}/assistant`, label: 'Assistant', icon: Bot },
    { to: `/datasets/${dataset.id}/history`, label: 'History', icon: History },
    { to: `/datasets/${dataset.id}/settings`, label: 'Rules', icon: Settings2 },
    { to: `/datasets/${dataset.id}/exports`, label: 'Export', icon: Download },
  ];

  const context: DatasetOutletContext = {
    dataset,
    analysis: analysisQuery.data,
    analysisLoading: analysisQuery.isLoading,
    analysisError: analysisQuery.error,
    refreshAll,
    openImportSheet: onOpenImport,
  };

  return (
    <div className="space-y-5">
      {/* Dataset header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-white p-5 dark:bg-navy-800">
        <div className="flex min-w-0 items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-500 text-white shadow-sm shadow-indigo-500/20">
            <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {dataset.name}
              </h1>
              <Badge tone="indigo">
                <span className="font-mono">v{dataset.version}</span>
              </Badge>
              {dataset.sheet && <Badge tone="neutral">Sheet: {dataset.sheet}</Badge>}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">{formatNumber(dataset.rows, 0)} rows</span>
              <span>·</span>
              <span className="tabular-nums">{dataset.columns.length} columns</span>
              <span>·</span>
              <span>Created {formatTimestamp(dataset.created_at)}</span>
            </p>
            {dataset.sheets.length > 1 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-400">Workbook sheets:</span>
                {dataset.sheets.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onOpenImport(s)}
                    className={`rounded-md border px-2 py-0.5 font-medium transition ${
                      s === dataset.sheet
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'border-slate-200 text-slate-600 hover:border-indigo-300 dark:border-navy-600 dark:text-slate-300'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={!dataset.can_undo || moveMutation.isPending}
            loading={moveMutation.isPending && moveMutation.variables?.operation === 'undo'}
            onClick={() => handleHistoryMove('undo')}
            title="Undo last revision"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!dataset.can_redo || moveMutation.isPending}
            loading={moveMutation.isPending && moveMutation.variables?.operation === 'redo'}
            onClick={() => handleHistoryMove('redo')}
            title="Redo revision"
          >
            <Redo2 className="h-3.5 w-3.5" />
            Redo
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={dataset.version === 0 || moveMutation.isPending}
            onClick={() => setConfirmRestore(true)}
            title="Restore original snapshot"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restore
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setConfirmDelete(true)}
            aria-label="Delete dataset"
            className="text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {moveMutation.isError && (
        <ErrorBanner error={moveMutation.error} onRetry={refreshAll} compact />
      )}

      {/* Sub-navigation tabs */}
      <div className="-mx-1 overflow-x-auto pb-1">
        <nav aria-label="Dataset sections" className="inline-flex min-w-full gap-1 rounded-xl border border-[var(--border-subtle)] bg-slate-100/70 p-1 dark:bg-navy-900">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-navy-750 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`
              }
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
      </div>

      <Outlet context={context} />

      <ConfirmDialog
        open={confirmRestore}
        title="Restore original snapshot?"
        description="This creates a new revision matching the untouched v0 snapshot. Previous revisions remain preserved in the audit log."
        confirmLabel="Restore to original"
        loading={moveMutation.isPending && moveMutation.variables?.operation === 'restore'}
        onCancel={() => setConfirmRestore(false)}
        onConfirm={() => handleHistoryMove('restore')}
      />

      <ConfirmDialog
        open={confirmDelete}
        title={`Permanently delete "${dataset.name}"?`}
        description={`Deletes revision v${dataset.version}, immutable source bytes and all audit events for this dataset. This cannot be undone.`}
        confirmLabel="Delete dataset"
        destructive
        loading={deleteMutation.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
