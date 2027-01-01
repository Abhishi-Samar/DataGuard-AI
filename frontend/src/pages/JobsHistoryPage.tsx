import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, History, KeyRound, RotateCcw, Square } from 'lucide-react';
import {
  useCancelV2Job,
  useRetryV2Job,
  useV2Availability,
  useV2Jobs,
} from '../api/queries-v2';
import type { V2JobState } from '../api/types-v2';
import { useAuth } from '../context/AuthContext';
import { useDatasets } from '../api/queries';
import { formatTimestamp } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageSkeleton } from '../components/ui/Skeleton';
import { JobStatusBadge } from '../components/v2/JobStatusBadge';
import { V2UnavailableNotice } from '../components/v2/V2UnavailableNotice';

export function JobsHistoryPage() {
  const { isAuthenticated, openTokenGate } = useAuth();
  const availability = useV2Availability();
  const datasetsQuery = useDatasets();
  const [stateFilter, setStateFilter] = useState<V2JobState | ''>('');
  const [offset, setOffset] = useState(0);
  const jobsQuery = useV2Jobs({ offset, limit: 50, state: stateFilter || undefined });
  const cancelJob = useCancelV2Job();
  const retryJob = useRetryV2Job();

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <EmptyState
          icon={<KeyRound className="h-6 w-6" />}
          title="Connect your bearer token"
          description="Job history and dataset audit reports are owner-scoped."
          action={
            <Button variant="primary" onClick={openTokenGate}>
              <KeyRound className="h-4 w-4" />
              Enter bearer token
            </Button>
          }
        />
      </div>
    );
  }

  const datasets = datasetsQuery.data ?? [];

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Reports & Job History
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Monitor async v2 jobs and jump straight to any dataset&apos;s audit log and exportable HTML report.
        </p>
      </div>

      {availability === 'unavailable' ? (
        <V2UnavailableNotice feature="Asynchronous Job History" />
      ) : jobsQuery.isLoading || availability === 'checking' ? (
        <PageSkeleton />
      ) : jobsQuery.isError ? (
        <ErrorBanner error={jobsQuery.error} onRetry={() => void jobsQuery.refetch()} />
      ) : (
        <Card>
          <CardHeader
            title={`Background Jobs (${jobsQuery.data?.total ?? 0})`}
            action={
              <select
                value={stateFilter}
                onChange={(e) => { setOffset(0); setStateFilter(e.target.value as V2JobState | ''); }}
                aria-label="Filter job state"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
              >
                <option value="">All states</option>
                {(['queued', 'running', 'cancelling', 'succeeded', 'failed', 'cancelled'] as V2JobState[]).map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            }
          />
          {(jobsQuery.data?.items ?? []).length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No background jobs recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-navy-900 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Job</th>
                    <th className="px-3 py-2.5">Kind</th>
                    <th className="px-3 py-2.5">State</th>
                    <th className="px-3 py-2.5 text-right">Progress</th>
                    <th className="px-3 py-2.5">Created</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-navy-700/60">
                  {(jobsQuery.data?.items ?? []).map((job) => (
                    <tr key={job.id}>
                      <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-white">
                        {job.id} <span className="text-slate-600 dark:text-slate-300">v{job.version}</span>
                      </td>
                      <td className="px-3 py-2.5"><Badge tone="indigo">{job.kind}</Badge></td>
                      <td className="px-3 py-2.5"><JobStatusBadge state={job.state} /></td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{job.progress}%</td>
                      <td className="px-3 py-2.5 text-slate-500">{formatTimestamp(job.created_at)}</td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {(job.state === 'queued' || job.state === 'running') && (
                            <Button
                              size="xs"
                              variant="secondary"
                              onClick={() => cancelJob.mutate({ id: job.id, version: job.version })}
                            >
                              <Square className="h-3 w-3" /> Cancel
                            </Button>
                          )}
                          {(job.state === 'failed' || job.state === 'cancelled') && (
                            <Button
                              size="xs"
                              variant="primary"
                              onClick={() => retryJob.mutate({ id: job.id, version: job.version })}
                            >
                              <RotateCcw className="h-3 w-3" /> Retry
                            </Button>
                          )}
                          {job.derived && (
                            <Link
                              to={`/datasets/${job.derived.id}`}
                              className="inline-flex items-center gap-1 font-medium text-teal-600 hover:underline dark:text-teal-400"
                            >
                              Derived <ExternalLink className="h-3 w-3" />
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(offset > 0 || (jobsQuery.data?.total ?? 0) > 50) && (
            <div className="flex gap-2 p-3">
              <Button size="xs" disabled={!offset} onClick={() => setOffset(offset - 50)}>Newer jobs</Button>
              <Button size="xs" disabled={offset + 50 >= (jobsQuery.data?.total ?? 0)} onClick={() => setOffset(offset + 50)}>Older jobs</Button>
            </div>
          )}
        </Card>
      )}

      {/* Dataset Audit Logs & Reports quick links */}
      <Card>
        <CardHeader title="Dataset Audit Logs & Export Reports" />
        {datasets.length === 0 ? (
          <p className="p-5 text-xs text-slate-500">No datasets available.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-navy-700/70">
            {datasets.map((ds) => (
              <li key={ds.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-indigo-500" />
                  <span className="font-semibold text-slate-900 dark:text-white">{ds.name}</span>
                  <Badge tone="neutral">v{ds.version}</Badge>
                </div>
                <div className="flex items-center gap-3">
                  <Link to={`/datasets/${ds.id}/history`} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                    Audit History
                  </Link>
                  <Link to={`/datasets/${ds.id}/exports`} className="font-medium text-teal-600 hover:underline dark:text-teal-400">
                    Reports & Export
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
