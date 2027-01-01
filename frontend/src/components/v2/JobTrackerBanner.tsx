import { useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Square } from 'lucide-react';
import { ACTIVE_JOB_STATES, type V2Job } from '../../api/types-v2';
import { formatTimestamp } from '../../lib/format';
import { Button } from '../ui/Button';
import { JobStatusBadge } from './JobStatusBadge';

export function JobTrackerBanner({
  job,
  onCancel,
  onRetry,
  cancelling = false,
  retrying = false,
}: {
  job: V2Job;
  onCancel?: () => void;
  onRetry?: () => void;
  cancelling?: boolean;
  retrying?: boolean;
}) {
  const [logsOpen, setLogsOpen] = useState(false);
  const isActive = ACTIVE_JOB_STATES.has(job.state);
  const canCancel = (job.state === 'queued' || job.state === 'running') && Boolean(onCancel);
  const canRetry = (job.state === 'failed' || job.state === 'cancelled') && Boolean(onRetry);

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-[var(--border-subtle)] bg-white p-4 shadow-xs dark:bg-navy-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <JobStatusBadge state={job.state} />
          <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
            Job {job.id} · v{job.version}
          </span>
          <span className="tabular-nums text-xs font-semibold text-slate-900 dark:text-white">
            {job.progress}%
          </span>
          {job.retry_of && (
            <span className="text-[11px] text-slate-600 dark:text-slate-300">
              Retry of <code className="font-mono">{job.retry_of}</code>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {job.logs.length > 0 && (
            <Button size="xs" variant="ghost" onClick={() => setLogsOpen((o) => !o)}>
              Logs ({job.logs.length})
              {logsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>
          )}
          {canCancel && (
            <Button size="xs" variant="secondary" loading={cancelling} onClick={onCancel}>
              <Square className="h-3 w-3" />
              Cancel
            </Button>
          )}
          {canRetry && (
            <Button size="xs" variant="primary" loading={retrying} onClick={onRetry}>
              <RotateCcw className="h-3 w-3" />
              Retry
            </Button>
          )}
        </div>
      </div>

      {/* Real backend-reported progress bar */}
      <div
        className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-navy-700"
        role="progressbar"
        aria-label="Job progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={job.progress}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            job.state === 'failed'
              ? 'bg-rose-500'
              : job.state === 'succeeded'
                ? 'bg-teal-500'
                : job.state === 'cancelled'
                  ? 'bg-slate-400'
                  : 'bg-indigo-600'
          }`}
          style={{ width: `${Math.max(0, Math.min(100, job.progress))}%` }}
        />
      </div>

      {job.error && (
        <p className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          {job.error}
        </p>
      )}

      {isActive && (
        <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-300">
          Polling backend every 2.5 seconds until completion. Progress reflects server-reported state only.
        </p>
      )}

      {logsOpen && job.logs.length > 0 && (
        <ol className="mt-3 max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300">
          {job.logs.map((entry, idx) => (
            <li key={idx} className="flex flex-wrap gap-2">
              <span className="shrink-0 text-slate-600 dark:text-slate-300">{formatTimestamp(entry.at)}</span>
              {entry.step !== null && entry.step !== undefined && (
                <span className="text-indigo-600 dark:text-indigo-400">[step {entry.step}]</span>
              )}
              <span>{entry.event}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
