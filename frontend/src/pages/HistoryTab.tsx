import { useState } from 'react';
import { Clock, RotateCcw } from 'lucide-react';
import { useDatasetContext } from './DatasetLayout';
import { useHistory, useMoveHistory } from '../api/queries';
import { useToast } from '../context/ToastContext';
import { formatCell, formatTimestamp } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Skeleton } from '../components/ui/Skeleton';

export function HistoryTab() {
  const { dataset } = useDatasetContext();
  const toast = useToast();
  const historyQuery = useHistory(dataset.id, dataset.version);
  const moveMutation = useMoveHistory(dataset.id);
  const [confirmRestore, setConfirmRestore] = useState(false);

  const handleRestore = () => {
    moveMutation.mutate(
      { operation: 'restore', version: dataset.version },
      {
        onSuccess: (next) => {
          toast.push('Original restored', 'success', `Created revision v${next.version}.`);
          setConfirmRestore(false);
        },
        onError: (err) => {
          toast.push('Restore failed', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  if (historyQuery.isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
    );
  }

  if (historyQuery.isError) {
    return <ErrorBanner error={historyQuery.error} onRetry={() => void historyQuery.refetch()} />;
  }

  const events = [...(historyQuery.data ?? [])].sort((a, b) => b.version - a.version);

  return (
    <div className="animate-fade-in space-y-4">
      <Card>
        <CardHeader
          title={`Immutable Audit Log (${events.length})`}
          description="Every mutation appends an owner-scoped event atomically with its version bump."
          action={
            <Button
              size="sm"
              variant="secondary"
              disabled={dataset.version === 0}
              onClick={() => setConfirmRestore(true)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore original (v0)
            </Button>
          }
        />

        {events.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Clock className="h-6 w-6" />}
              title="No revision events yet"
              description="This dataset is still at its initial untouched snapshot (v0)."
            />
          </div>
        ) : (
          <ol className="divide-y divide-slate-100 dark:divide-navy-700/70">
            {events.map((ev) => (
              <li key={ev.version} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Badge tone={ev.version === dataset.version ? 'teal' : 'indigo'}>
                      <span className="font-mono">v{ev.version}</span>
                    </Badge>
                    <span className="text-sm font-semibold capitalize text-slate-900 dark:text-white">
                      {ev.operation}
                    </span>
                    {ev.version === dataset.version && <Badge tone="neutral">Current</Badge>}
                  </div>
                  <time className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    {formatTimestamp(ev.at)}
                  </time>
                </div>

                {ev.changes.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {ev.changes.slice(0, 12).map((change, i) => (
                      <div
                        key={i}
                        className="flex flex-wrap gap-2 rounded-lg bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-700 dark:bg-navy-900/60 dark:text-slate-300"
                      >
                        {Object.entries(change).map(([k, v]) => (
                          <span key={k}>
                            <span className="text-slate-400">{k}:</span> {formatCell(v)}
                          </span>
                        ))}
                      </div>
                    ))}
                    {ev.changes.length > 12 && (
                      <p className="text-[11px] text-slate-400">
                        + {ev.changes.length - 12} more changes in this revision
                      </p>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </Card>

      <ConfirmDialog
        open={confirmRestore}
        title="Restore original v0 snapshot?"
        description="A new revision matching the untouched source snapshot will be appended while preserving the full audit log."
        confirmLabel="Restore original"
        loading={moveMutation.isPending}
        onCancel={() => setConfirmRestore(false)}
        onConfirm={handleRestore}
      />
    </div>
  );
}
