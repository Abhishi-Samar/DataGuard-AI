import { useDialogFocus } from '../../lib/useDialogFocus';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { usePutV2Feedback, useV2Explanation } from '../../api/queries-v2';
import type { Issue } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { formatCell, formatNumber } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ErrorBanner } from '../ui/ErrorBanner';
import { Skeleton } from '../ui/Skeleton';
import { V2UnavailableNotice } from './V2UnavailableNotice';

export function ExplainabilityDrawer({
  datasetId,
  datasetVersion,
  issue,
  onClose,
  onApplyCandidate,
}: {
  datasetId: string;
  datasetVersion: number;
  issue: Issue | null;
  onClose: () => void;
  onApplyCandidate?: (issue: Issue, candidateIdx: number) => void;
}) {
  const toast = useToast();
  const explainQuery = useV2Explanation(datasetId, issue?.id, datasetVersion);
  const feedbackMutation = usePutV2Feedback(datasetId, issue?.id ?? '', datasetVersion);

  useEffect(() => {
    if (!issue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [issue, onClose]);

  const dialogRef = useDialogFocus(Boolean(issue));
  if (!issue) return null;

  const data = explainQuery.data;
  const isV2Missing = explainQuery.error instanceof ApiError && explainQuery.error.status === 404;

  const submitFeedback = (label: 'true_positive' | 'false_positive') => {
    feedbackMutation.mutate(
      {
        version: datasetVersion,
        feedback_version: data?.feedback?.feedback_version ?? 0,
        label,
      },
      {
        onSuccess: (fb) => {
          toast.push(
            'Feedback saved',
            'success',
            `Recorded as ${fb.label.replace('_', ' ')} (v${fb.feedback_version}). Does not modify data.`
          );
        },
        onError: (err) => {
          toast.push(
            'Feedback failed',
            'error',
            err instanceof Error ? err.message : undefined
          );
        },
      }
    );
  };

  const featureData = data
    ? Object.entries(data.features)
        .map(([feature, value]) => ({ feature, value }))
        .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
        .slice(0, 12)
    : [];

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="explain-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-fade-in flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-[var(--border-subtle)] bg-white shadow-2xl dark:bg-navy-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={issue.certainty === 'observed' ? 'rose' : 'amber'} dot>
                {issue.certainty === 'observed' ? 'Observed violation' : 'Suspected anomaly'}
              </Badge>
              <Badge tone="indigo">{issue.category}</Badge>
              <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                Row #{issue.row_id}
                {issue.column ? ` · ${issue.column}` : ''} · v{datasetVersion}
              </span>
            </div>
            <h2
              id="explain-drawer-title"
              className="mt-1.5 text-base font-semibold text-slate-900 dark:text-white"
            >
              Explainable Issue Evidence
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close explanation drawer"
            className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-navy-750 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-navy-700 dark:bg-navy-800/60">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Original value at v{datasetVersion}
            </p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 dark:text-white">
              {formatCell(issue.value)}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {issue.explanation}
            </p>
          </div>

          {explainQuery.isLoading && (
            <div className="space-y-3">
              <Skeleton className="h-24 rounded-xl" />
              <Skeleton className="h-44 rounded-xl" />
              <Skeleton className="h-32 rounded-xl" />
            </div>
          )}

          {isV2Missing && <V2UnavailableNotice feature="Issue Explanation & Feedback" />}

          {explainQuery.isError && !isV2Missing && (
            <ErrorBanner error={explainQuery.error} onRetry={() => void explainQuery.refetch()} />
          )}

          {data && (
            <>
              {/* Detector agreement bar */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-navy-700 dark:bg-navy-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Cpu className="h-4 w-4 text-indigo-500" />
                    Detector Agreement
                  </span>
                  <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {data.votes} / {data.evaluated} evaluated detectors flagged this row
                  </span>
                </div>
                <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-navy-700">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all"
                    style={{
                      width: `${data.evaluated > 0 ? Math.min(100, (data.votes / data.evaluated) * 100) : 0}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-300">
                  Agreement count reflects raw detector votes, not probability or factual confidence.
                </p>
              </div>

              {/* Uncertainty disclosures */}
              {data.uncertainty.length > 0 && (
                <div className="rounded-xl border border-amber-300/70 bg-amber-50/80 p-4 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    Uncertainty & Limitations
                  </div>
                  <ul className="ml-4 list-disc space-y-1">
                    {data.uncertainty.map((u, idx) => (
                      <li key={idx}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Individual detector votes table (includes abstentions & skipped) */}
              <div className="rounded-xl border border-slate-200 bg-white dark:border-navy-700 dark:bg-navy-800">
                <div className="border-b border-slate-100 px-4 py-3 dark:border-navy-700">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Per-Detector Evidence ({data.detectors.length})
                  </h3>
                </div>
                <div role="region" aria-label="Per-detector evidence" tabIndex={0} className="overflow-x-auto">
                  <table className="w-full min-w-[480px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-navy-900/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-2">Detector</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Vote</th>
                        <th className="px-3 py-2 text-right">Raw score</th>
                        <th className="px-4 py-2 text-right">Threshold</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-navy-700/60">
                      {data.detectors.map((det) => (
                        <tr key={det.name}>
                          <td className="px-4 py-2">
                            <p className="font-semibold text-slate-900 dark:text-white">{det.name}</p>
                            <p className="text-[10px] text-slate-600 dark:text-slate-300">{det.method}</p>
                          </td>
                          <td className="px-3 py-2">
                            <Badge tone={det.status === 'fitted' ? 'teal' : 'neutral'}>
                              {det.status}
                            </Badge>
                          </td>
                          <td className="px-3 py-2">
                            {det.flagged === true ? (
                              <Badge tone="rose">Flagged</Badge>
                            ) : det.flagged === false ? (
                              <Badge tone="neutral">Clear</Badge>
                            ) : (
                              <span className="text-slate-600 dark:text-slate-300">Abstained</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {det.score !== null && det.score !== undefined
                              ? formatNumber(det.score, 4)
                              : '—'}
                          </td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {det.threshold !== null && det.threshold !== undefined
                              ? formatNumber(det.threshold, 4)
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Feature contributions chart */}
              {featureData.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-navy-700 dark:bg-navy-800">
                  <h3 className="mb-1 text-xs font-semibold text-slate-900 dark:text-white">
                    Feature Contribution / Standardized Signals
                  </h3>
                  <p className="mb-3 text-[11px] text-slate-600 dark:text-slate-300">
                    Raw feature magnitudes returned by the backend (not probabilities).
                  </p>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={featureData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                        <XAxis type="number" tick={{ fill: 'var(--chart-text)', fontSize: 10 }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="feature" width={110} tick={{ fill: 'var(--chart-text)', fontSize: 10 }} axisLine={false} tickLine={false} />
                        <ReferenceLine x={0} stroke="var(--border-strong)" />
                        <Tooltip
                          formatter={(val: number) => formatNumber(val, 4)}
                          contentStyle={{
                            backgroundColor: 'var(--chart-tooltip-bg)',
                            color: 'var(--chart-tooltip-text)',
                            border: 'none',
                            borderRadius: '10px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="value" name="Value" radius={[0, 4, 4, 0]} maxBarSize={18}>
                          {featureData.map((entry) => (
                            <Cell
                              key={entry.feature}
                              fill={entry.value >= 0 ? '#6366f1' : '#e11d48'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Ranked option rationale */}
              {data.ranking.length > 0 && (
                <div className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <ShieldAlert className="h-4 w-4 text-indigo-500" />
                    Ranked Candidate Rationale
                  </h3>
                  {data.ranking.map((opt) => {
                    const cand = (issue.candidates ?? [])[opt.candidate];
                    return (
                      <div
                        key={opt.candidate}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-navy-700 dark:bg-navy-800"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            Option #{opt.candidate + 1}
                            {cand ? ` · ${cand.method} → ${formatCell(cand.value)}` : ''}
                          </span>
                          {cand && onApplyCandidate && !issue.rejected && (
                            <Button
                              size="xs"
                              variant="teal"
                              onClick={() => onApplyCandidate(issue, opt.candidate)}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Apply via v1 review
                            </Button>
                          )}
                        </div>
                        <p className="mt-1.5 text-slate-600 dark:text-slate-300">{opt.rationale}</p>
                        <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                          Uncertainty: {opt.uncertainty}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Owner Feedback (separate from v1 edit/reject decisions) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-navy-700 dark:bg-navy-800/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                      Detection Feedback (separate from edits)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      Recording feedback never edits cells, triggers retraining, or replaces your v1
                      accept/reject decision.
                    </p>
                  </div>
                  {data.feedback && (
                    <Badge tone={data.feedback.label === 'true_positive' ? 'teal' : 'amber'}>
                      {data.feedback.label.replace('_', ' ')} · v{data.feedback.feedback_version}
                    </Badge>
                  )}
                </div>
                {feedbackMutation.isError && (
                  <div className="mt-3">
                    <ErrorBanner error={feedbackMutation.error} compact />
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={data.feedback?.label === 'true_positive' ? 'teal' : 'secondary'}
                    loading={feedbackMutation.isPending && feedbackMutation.variables?.label === 'true_positive'}
                    onClick={() => submitFeedback('true_positive')}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    True positive
                  </Button>
                  <Button
                    size="sm"
                    variant={data.feedback?.label === 'false_positive' ? 'primary' : 'secondary'}
                    loading={feedbackMutation.isPending && feedbackMutation.variables?.label === 'false_positive'}
                    onClick={() => submitFeedback('false_positive')}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                    False positive
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
