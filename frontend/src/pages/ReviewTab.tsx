import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitMerge,
  Layers,
  Pencil,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  Trash2,
} from 'lucide-react';
import { ExplainabilityDrawer } from '../components/v2/ExplainabilityDrawer';
import { useDatasetContext } from './DatasetLayout';
import { useApplyChanges, useIssues } from '../api/queries';
import type { Action, Issue } from '../api/types';
import { useToast } from '../context/ToastContext';
import { MAX_BATCH_ACTIONS } from '../lib/constants';
import { formatCell, formatNumber, parseScalarInput } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Skeleton } from '../components/ui/Skeleton';

const PAGE_SIZE = 25;

export function ReviewTab() {
  const { dataset, analysis, refreshAll } = useDatasetContext();
  const toast = useToast();

  const [offset, setOffset] = useState(0);
  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [certaintyFilter, setCertaintyFilter] = useState<'all' | 'observed' | 'suspected'>('all');
  const [includeRejected, setIncludeRejected] = useState(false);

  // Staged atomic batch queue (up to 100 actions per POST /changes)
  const [staged, setStaged] = useState<Array<{ key: string; label: string; action: Action }>>([]);
  const [customEdit, setCustomEdit] = useState<{ issue: Issue; draft: string } | null>(null);
  const [explainIssue, setExplainIssue] = useState<Issue | null>(null);

  const issuesQuery = useIssues(dataset.id, dataset.version, {
    offset,
    limit: PAGE_SIZE,
    category: category || undefined,
    severity: severity || undefined,
    include_rejected: includeRejected,
  });

  const applyMutation = useApplyChanges(dataset.id);

  const visibleItems = useMemo(() => {
    const items = issuesQuery.data?.items ?? [];
    if (certaintyFilter === 'all') return items;
    return items.filter((item) => item.certainty === certaintyFilter);
  }, [issuesQuery.data, certaintyFilter]);

  const categories = Object.keys(analysis?.categories ?? {});
  const total = issuesQuery.data?.total ?? 0;

  const commitActions = (actions: Action[], summary: string) => {
    applyMutation.mutate(
      { version: dataset.version, actions },
      {
        onSuccess: (next) => {
          toast.push(summary, 'success', `Dataset advanced to revision v${next.version}.`);
          setStaged([]);
          setCustomEdit(null);
        },
        onError: (err) => {
          toast.push('Action failed', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  const stageAction = (key: string, label: string, action: Action) => {
    setStaged((prev) => {
      const existing = prev.filter((item) => item.key !== key);
      if (existing.length >= MAX_BATCH_ACTIONS) {
        toast.push('Batch limit reached', 'warning', `Maximum ${MAX_BATCH_ACTIONS} actions per commit.`);
        return prev;
      }
      return [...existing, { key, label, action }];
    });
  };

  return (
    <div className="animate-fade-in space-y-4">
      {/* Filter bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={certaintyFilter}
              onChange={(e) => setCertaintyFilter(e.target.value as 'all' | 'observed' | 'suspected')}
              aria-label="Filter certainty"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
            >
              <option value="all">Observed & suspected</option>
              <option value="observed">Observed only</option>
              <option value="suspected">Suspected only</option>
            </select>

            <select
              value={severity}
              onChange={(e) => {
                setOffset(0);
                setSeverity(e.target.value);
              }}
              aria-label="Filter severity"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
            >
              <option value="">All severities</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>

            <select
              value={category}
              onChange={(e) => {
                setOffset(0);
                setCategory(e.target.value);
              }}
              aria-label="Filter category"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
            >
              <option value="">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeRejected}
                onChange={(e) => {
                  setOffset(0);
                  setIncludeRejected(e.target.checked);
                }}
                className="accent-indigo-600"
              />
              Show rejected
            </label>
          </div>

          <span className="tabular-nums text-xs text-slate-600 dark:text-slate-300">
            {certaintyFilter === 'all'
              ? `${formatNumber(total, 0)} matching finding${total === 1 ? '' : 's'}`
              : `${formatNumber(visibleItems.length, 0)} shown (${formatNumber(total, 0)} on page query)`}
          </span>
        </div>
      </Card>

      {/* Atomic batch bar */}
      {staged.length > 0 && (
        <div className="sticky top-20 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-400/50 bg-indigo-600 px-4 py-3 text-white shadow-lg">
          <div className="flex items-center gap-2.5 text-xs font-medium">
            <Layers className="h-4 w-4" />
            <span>
              <strong>{staged.length}</strong> action{staged.length === 1 ? '' : 's'} queued for
              atomic commit on <code className="font-mono">v{dataset.version}</code>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="xs"
              variant="ghost"
              className="text-indigo-100 hover:bg-indigo-500 hover:text-white"
              onClick={() => setStaged([])}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </Button>
            <Button
              size="xs"
              variant="secondary"
              loading={applyMutation.isPending}
              onClick={() =>
                commitActions(
                  staged.map((s) => s.action),
                  `Applied ${staged.length} queued decision${staged.length === 1 ? '' : 's'}`
                )
              }
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
              Commit batch
            </Button>
          </div>
        </div>
      )}

      {applyMutation.isError && (
        <ErrorBanner error={applyMutation.error} onRetry={refreshAll} compact />
      )}
      {issuesQuery.isError && (
        <ErrorBanner error={issuesQuery.error} onRetry={() => void issuesQuery.refetch()} />
      )}

      {/* Issues list */}
      {issuesQuery.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6 text-teal-500" />}
          title="No findings match your filters"
          description="Try widening severity, category or certainty filters — or celebrate a clean revision."
        />
      ) : (
        <div className="space-y-3">
          {visibleItems.map((issue) => {
            const stagedItem = staged.find((s) => s.key === issue.id);
            const isEditingThis = customEdit?.issue.id === issue.id;

            return (
              <Card
                key={issue.id}
                className={`p-5 transition ${
                  stagedItem ? 'ring-2 ring-indigo-500/60' : ''
                } ${issue.rejected ? 'opacity-65' : ''}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={issue.certainty === 'observed' ? 'rose' : 'amber'}
                        dot
                      >
                        {issue.certainty === 'observed' ? 'Observed' : 'Suspected'}
                      </Badge>
                      <Badge
                        tone={
                          issue.severity === 'high'
                            ? 'rose'
                            : issue.severity === 'medium'
                              ? 'amber'
                              : 'neutral'
                        }
                      >
                        {issue.severity}
                      </Badge>
                      <Badge tone="indigo">{issue.category}</Badge>
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                        Row #{issue.row_id}
                        {issue.column ? ` · ${issue.column}` : ''}
                        {issue.related_row ? ` ↔ Row #${issue.related_row}` : ''}
                      </span>
                      {issue.rejected && <Badge tone="neutral">Rejected</Badge>}
                      {stagedItem && <Badge tone="teal">Queued: {stagedItem.label}</Badge>}
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {issue.explanation}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-right dark:border-navy-600 dark:bg-navy-900">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Current value
                    </p>
                    <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                      {formatCell(issue.value)}
                    </p>
                  </div>
                </div>

                {/* Evidence badges */}
                {Object.keys(issue.evidence).length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-[11px] dark:bg-navy-900/60">
                    <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      <ShieldAlert className="h-3 w-3" /> Evidence
                    </span>
                    {Object.entries(issue.evidence).map(([k, v]) => (
                      <span
                        key={k}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-slate-700 dark:border-navy-600 dark:bg-navy-800 dark:text-slate-200"
                      >
                        {k}: {formatCell(v)}
                      </span>
                    ))}
                  </div>
                )}

                {/* Ranked candidates */}
                {(issue.candidates ?? []).length > 0 && !issue.rejected && (
                  <div className="mt-4 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Proposed options (requires explicit confirmation)
                    </p>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {(issue.candidates ?? []).map((cand, idx) => {
                        const isMerge = cand.kind === 'merge';
                        const action: Action = isMerge
                          ? { op: 'merge', issue_id: issue.id, candidate: 0 }
                          : { op: 'accept', issue_id: issue.id, candidate: idx };
                        return (
                          <div
                            key={`${issue.id}-cand-${idx}`}
                            className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-navy-600 dark:bg-navy-900/40"
                          >
                            <div>
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                                  {isMerge ? (
                                    <GitMerge className="h-3.5 w-3.5 text-violet-500" />
                                  ) : (
                                    <Sparkles className="h-3.5 w-3.5 text-teal-500" />
                                  )}
                                  {cand.method}
                                </span>
                                <Badge
                                  tone={
                                    cand.kind === 'deterministic'
                                      ? 'teal'
                                      : cand.kind === 'merge'
                                        ? 'violet'
                                        : 'amber'
                                  }
                                >
                                  {cand.kind}
                                </Badge>
                              </div>
                              {!isMerge && (
                                <p className="mt-1 font-mono text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                                  → {formatCell(cand.value)}
                                </p>
                              )}
                              <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                                {cand.explanation}
                              </p>
                              {Object.keys(cand.metrics ?? {}).length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-2 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                                  {Object.entries(cand.metrics ?? {}).map(([mk, mv]) => (
                                    <span key={mk}>
                                      {mk}: {formatNumber(mv, 3)}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="xs"
                                variant="secondary"
                                onClick={() =>
                                  stageAction(
                                    issue.id,
                                    isMerge ? `Merge #${issue.row_id}` : cand.method,
                                    action
                                  )
                                }
                              >
                                Queue
                              </Button>
                              <Button
                                size="xs"
                                variant="teal"
                                disabled={applyMutation.isPending}
                                onClick={() =>
                                  commitActions(
                                    [action],
                                    isMerge ? 'Records merged' : `Applied ${cand.method}`
                                  )
                                }
                              >
                                {isMerge ? 'Merge now' : 'Apply'}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Inline custom edit */}
                {isEditingThis && issue.column && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                    <input
                      type="text"
                      value={customEdit.draft}
                      onChange={(e) => setCustomEdit({ issue, draft: e.target.value })}
                      placeholder="New value (blank or null clears)"
                      className="flex-1 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:outline-none dark:border-indigo-500/40 dark:bg-navy-900 dark:text-white"
                    />
                    <Button
                      size="xs"
                      variant="primary"
                      loading={applyMutation.isPending}
                      onClick={() =>
                        commitActions(
                          [
                            {
                              op: 'edit',
                              candidate: 0,
                              row_id: issue.row_id,
                              column: issue.column!,
                              value: parseScalarInput(customEdit.draft),
                            },
                          ],
                          `Updated row #${issue.row_id}`
                        )
                      }
                    >
                      Save edit
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setCustomEdit(null)}>
                      Cancel
                    </Button>
                  </div>
                )}

                {/* Action footer */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-navy-700/70">
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => setExplainIssue(issue)}
                  >
                    <ShieldAlert className="h-3.5 w-3.5 text-indigo-500" />
                    Explain & feedback
                  </Button>
                  {!issue.rejected && (
                    <div className="flex flex-wrap items-center gap-2">
                      {issue.column && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() =>
                            setCustomEdit({
                              issue,
                              draft:
                                issue.value === null || issue.value === undefined
                                  ? ''
                                  : String(issue.value),
                            })
                          }
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Custom edit
                        </Button>
                      )}
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() =>
                          stageAction(issue.id, `Reject #${issue.row_id}`, {
                            op: 'reject',
                            issue_id: issue.id,
                            candidate: 0,
                          })
                        }
                      >
                        Queue reject
                      </Button>
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={applyMutation.isPending}
                        onClick={() =>
                          commitActions(
                            [{ op: 'reject', issue_id: issue.id, candidate: 0 }],
                            'Finding marked rejected'
                          )
                        }
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                        Reject (keep row)
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between pt-1 text-xs text-slate-600 dark:text-slate-300">
          <span className="tabular-nums">
            Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="xs"
              variant="secondary"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </Button>
            <Button
              size="xs"
              variant="secondary"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      <ExplainabilityDrawer
        datasetId={dataset.id}
        datasetVersion={dataset.version}
        issue={explainIssue}
        onClose={() => setExplainIssue(null)}
        onApplyCandidate={(iss, idx) => {
          const cand = (iss.candidates ?? [])[idx];
          if (!cand) return;
          const action: Action =
            cand.kind === 'merge'
              ? { op: 'merge', issue_id: iss.id, candidate: 0 }
              : { op: 'accept', issue_id: iss.id, candidate: idx };
          commitActions([action], cand.kind === 'merge' ? 'Records merged' : `Applied ${cand.method}`);
          setExplainIssue(null);
        }}
      />
    </div>
  );
}
