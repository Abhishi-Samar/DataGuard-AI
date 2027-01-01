import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bot,
  Code2,
  Download,
  KeyRound,
  MessageSquare,
  Send,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { useDatasets } from '../api/queries';
import { apiV2 } from '../api/client-v2';
import {
  useCancelV2Job,
  useRetryV2Job,
  useSubmitV2Exploration,
  useV2Availability,
  useV2Groups,
  useV2Job,
  useV2JobRows,
} from '../api/queries-v2';
import type { V2Answer, V2Explore, V2Plan } from '../api/types-v2';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatCell, formatNumber } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageSkeleton } from '../components/ui/Skeleton';
import { JobTrackerBanner } from '../components/v2/JobTrackerBanner';
import { StructuredChart } from '../components/v2/StructuredChart';
import { V2UnavailableNotice } from '../components/v2/V2UnavailableNotice';

interface ThreadEntry {
  id: string;
  jobId: string;
  label: string;
  datasetName: string;
  datasetVersion: number;
  datasetId: string;
  groupName?: string;
}

const SUGGESTIONS = [
  'Which columns have missing values?',
  'Compare quality before and after cleaning.',
  'Which records violate quality rules?',
  'Identify correlations between numerical variables.',
];

const INTENTS: V2Plan['intent'][] = [
  'missing',
  'aggregate',
  'describe',
  'trend',
  'correlation',
  'violations',
  'quality',
  'orphans',
  'scatter',
  'histogram',
  'records',
];

function ExplorationResultCard({ entry }: { entry: ThreadEntry }) {
  const { token } = useAuth();
  const toast = useToast();
  const [jobId, setJobId] = useState(entry.jobId);
  const jobQuery = useV2Job(jobId);
  const cancelJob = useCancelV2Job();
  const retryJob = useRetryV2Job();
  const [showPlan, setShowPlan] = useState(false);
  const [offset, setOffset] = useState(0);

  const job = jobQuery.data;
  const answer =
    job?.state === 'succeeded' && job.result?.kind === 'exploration'
      ? (job.result as V2Answer)
      : null;

  const rowsQuery = useV2JobRows(
    jobId,
    Boolean(job?.state === 'succeeded' && job.total > 0),
    offset,
    25
  );

  const download = async (format: 'csv' | 'json') => {
    if (!token) return;
    try {
      const res = await apiV2.downloadJobResult(
        token,
        jobId,
        format,
        `exploration_${jobId}.${format}`
      );
      toast.push('Results downloaded', 'success', `${res.filename} (${formatBytes(res.bytes)})`);
    } catch (err) {
      toast.push('Download failed', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-3">
      {/* User turn */}
      <div className="flex justify-end gap-2.5">
        <div className="max-w-[85%] rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm text-white">
          <p>{entry.label}</p>
          <p className="mt-1 font-mono text-[10px] text-indigo-100/90">
            {entry.datasetName} (v{entry.datasetVersion})
            {entry.groupName ? ` · Group: ${entry.groupName}` : ''}
          </p>
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-700 dark:bg-navy-700 dark:text-slate-200">
          <User className="h-4 w-4" />
        </div>
      </div>

      {/* Assistant turn */}
      <div className="flex items-start gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
          <Bot className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-navy-700 dark:bg-navy-800">
          {jobQuery.isError && <ErrorBanner error={jobQuery.error} compact />}
          {rowsQuery.isError && <ErrorBanner error={rowsQuery.error} compact />}
          {job && job.state !== 'succeeded' && (
            <JobTrackerBanner
              job={job}
              cancelling={cancelJob.isPending}
              retrying={retryJob.isPending}
              onCancel={() => cancelJob.mutate({ id: job.id, version: job.version })}
              onRetry={() => retryJob.mutate({ id: job.id, version: job.version }, {
                onSuccess: next => { setOffset(0); setJobId(next.id); },
              })}
            />
          )}

          {answer && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <Badge tone="teal">{answer.plan.intent}</Badge>
                  <Badge tone="indigo">
                    {entry.datasetName} · v{entry.datasetVersion}
                  </Badge>
                  <span className="tabular-nums text-slate-600 dark:text-slate-300">
                    {formatNumber(answer.matched, 0)} matched
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="xs" variant="ghost" onClick={() => setShowPlan((s) => !s)}>
                    <Code2 className="h-3.5 w-3.5" />
                    {showPlan ? 'Hide plan' : 'Plan'}
                  </Button>
                  {job && job.total > 0 && (
                    <>
                      <Button size="xs" variant="ghost" onClick={() => void download('csv')}>
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => void download('json')}>
                        <Download className="h-3.5 w-3.5" />
                        JSON
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                {answer.explanation}
              </p>

              {answer.warnings.length > 0 && (
                <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  {answer.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}

              {showPlan && (
                <pre tabIndex={0} aria-label="Analytical query plan" className="overflow-x-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                  {JSON.stringify(answer.plan, null, 2)}
                </pre>
              )}

              {/* Strict safe dynamic chart from backend Chart spec */}
              {answer.chart && (rowsQuery.data?.items ?? []).length > 0 && (
                <StructuredChart
                  chart={answer.chart}
                  records={rowsQuery.data?.items ?? []}
                  caption={`${answer.chart.y} by ${answer.chart.x}${job && job.total > 25 ? " (current page)" : ""}`}
                />
              )}

              {/* Interactive result table */}
              {job && job.total === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-navy-600">
                  Zero records matched this query. No rows were synthesized.
                </p>
              ) : (rowsQuery.data?.items ?? []).length > 0 ? (
                <div role="region" aria-label="Analytical result table" tabIndex={0} className="overflow-x-auto rounded-xl border border-slate-200 dark:border-navy-700">
                  <table className="w-full min-w-[420px] text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 dark:bg-navy-900 dark:text-slate-400">
                      <tr>
                        {answer.columns.map((col) => (
                          <th key={col} className="px-3 py-2 font-mono font-semibold">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-navy-700/60">
                      {(rowsQuery.data?.items ?? []).map((rec, idx) => (
                        <tr key={idx}>
                          {answer.columns.map((col) => (
                            <td key={col} className="px-3 py-1.5 font-mono text-slate-800 dark:text-slate-200">
                              {formatCell(rec.values[col])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {job && job.total > 25 && (
                    <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 text-[11px] dark:border-navy-700">
                      <span>
                        {offset + 1}–{Math.min(offset + 25, job.total)} of {job.total}
                      </span>
                      <div className="flex gap-1.5">
                        <Button size="xs" variant="secondary" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - 25))}>
                          Prev
                        </Button>
                        <Button size="xs" variant="secondary" disabled={offset + 25 >= job.total} onClick={() => setOffset((o) => o + 25)}>
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function ExplorePage() {
  const { isAuthenticated, openTokenGate } = useAuth();
  const toast = useToast();
  const availability = useV2Availability();
  const datasetsQuery = useDatasets();
  const groupsQuery = useV2Groups(0, 25);
  const submitExploration = useSubmitV2Exploration();

  const datasets = useMemo(() => datasetsQuery.data ?? [], [datasetsQuery.data]);
  const groups = useMemo(() => groupsQuery.data?.items ?? [], [groupsQuery.data]);

  const [datasetId, setDatasetId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [mode, setMode] = useState<'question' | 'plan'>('question');
  const [question, setQuestion] = useState('');
  const [thread, setThread] = useState<ThreadEntry[]>([]);

  // Structured plan builder
  const [intent, setIntent] = useState<V2Plan['intent']>('aggregate');
  const [measure, setMeasure] = useState('');
  const [groupBy, setGroupBy] = useState('');
  const [aggregate, setAggregate] = useState<NonNullable<V2Plan['aggregate']>>('mean');
  const [top, setTop] = useState<number>(10);
  const [descending, setDescending] = useState(true);

  useEffect(() => {
    if (!datasetId && datasets.length > 0) {
      setDatasetId(datasets[0].id);
    }
  }, [datasets, datasetId]);

  const selectedDataset = datasets.find((d) => d.id === datasetId);
  const related = groups.filter((g) =>
    g.sources.some((s) => s.id === datasetId && s.version === selectedDataset?.version) &&
    g.relationships?.some((link) => link.child === datasetId)
  );
  const selectedGroup = related.find((g) => g.id === groupId);
  const outgoing = selectedGroup?.relationships?.filter(r => r.child === datasetId) ?? [];
  const parent = outgoing.length === 1 && outgoing[0].mode === 'exact'
    ? datasets.find(d => d.id === outgoing[0].parent) : undefined;
  const groupColumns = selectedGroup && intent === 'aggregate' ? parent?.columns : selectedDataset?.columns;
  const turns = thread.filter((entry) =>
    entry.datasetId === datasetId && entry.datasetVersion === selectedDataset?.version
  );

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <EmptyState
          icon={<KeyRound className="h-6 w-6" />}
          title="Connect your bearer token"
          description="Dataset exploration queries run locally against your owner-scoped dataset revisions."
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

  if (availability === 'unavailable') {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Analytics Assistant
        </h1>
        <V2UnavailableNotice feature="Natural Language Dataset Exploration" />
      </div>
    );
  }

  if (datasetsQuery.isLoading || availability === 'checking') {
    return <PageSkeleton />;
  }

  const sendPayload = (payload: V2Explore, label: string) => {
    if (!selectedDataset) return;
    submitExploration.mutate(payload, {
      onSuccess: (job) => {
        setThread((prev) => [
          ...prev.slice(-19),
          {
            id: job.id,
            jobId: job.id,
            label,
            datasetId: selectedDataset.id,
            datasetName: selectedDataset.name,
            datasetVersion: selectedDataset.version,
            groupName: selectedGroup?.name,
          },
        ]);
        setQuestion('');
      },
      onError: (err) => {
        toast.push('Query rejected', 'error', err instanceof Error ? err.message : undefined);
      },
    });
  };

  const handleQuestionSubmit = (e?: FormEvent, preset?: string) => {
    e?.preventDefault();
    const q = (preset ?? question).trim();
    if (!q || !selectedDataset) return;
    sendPayload(
      {
        source: { id: selectedDataset.id, version: selectedDataset.version },
        group: selectedGroup ? { id: selectedGroup.id, version: selectedGroup.version } : null,
        question: q,
        plan: null,
      },
      q
    );
  };

  const handlePlanSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDataset) return;
    const plan: V2Plan = {
      intent,
      measure: measure || null,
      group_by: groupBy || null,
      aggregate,
      filters: [],
      order_by: null,
      descending,
      top: top > 0 ? top : null,
    };
    const label = `Plan: ${intent}${measure ? `(${measure})` : ''}${groupBy ? ` by ${groupBy}` : ''}`;
    sendPayload(
      {
        source: { id: selectedDataset.id, version: selectedDataset.version },
        group: selectedGroup ? { id: selectedGroup.id, version: selectedGroup.version } : null,
        question: null,
        plan,
      },
      label
    );
  };

  return (
    <div className="animate-fade-in space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Analytics Assistant
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Explore tables using local deterministic questions or structured query plans. Zero
            external LLM transfers, untrusted HTML, or invented values.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={mode === 'question' ? 'primary' : 'secondary'}
            onClick={() => setMode('question')}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Ask question
          </Button>
          <Button
            size="sm"
            variant={mode === 'plan' ? 'primary' : 'secondary'}
            onClick={() => setMode('plan')}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Structured plan
          </Button>
        </div>
      </div>

      {/* Dataset & Group selector */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <label htmlFor="dg-exp-ds" className="font-medium text-slate-600 dark:text-slate-300">
              Dataset:
            </label>
            <select
              id="dg-exp-ds"
              value={datasetId}
              onChange={(e) => {
                setDatasetId(e.target.value);
                setGroupId('');
                setIntent('aggregate');
                setQuestion('');
                setMeasure('');
                setGroupBy('');
                submitExploration.reset();
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name} (v{ds.version})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="dg-exp-grp" className="font-medium text-slate-600 dark:text-slate-300">
              Confirmed group (orphans or parent aggregates):
            </label>
            <select
              id="dg-exp-grp"
              value={groupId}
              onChange={(e) => { setGroupId(e.target.value); setGroupBy(''); setIntent(e.target.value ? 'orphans' : 'aggregate'); }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
            >
              <option value="">None</option>
              {related.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} (v{g.version})
                </option>
              ))}
            </select>
          </div>
          <Badge tone="teal" dot>Local only · No external provider</Badge>
        </div>
      </Card>

      {submitExploration.isError && <ErrorBanner error={submitExploration.error} compact />}

      {/* Conversation Thread */}
      <Card>
        <CardHeader title={`Conversation (${turns.length})`} />
        <div className="space-y-5 p-5" style={{ minHeight: '280px' }}>
          {turns.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Bot className="mb-3 h-10 w-10 text-indigo-500" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Ask about {selectedDataset?.name ?? 'your dataset'}
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-600 dark:text-slate-300">
                Supported intents return typed tables, reproducible plans and safe structured charts.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {(selectedGroup ? ['Which dataset relationships contain orphan records?'] : SUGGESTIONS).map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={!selectedDataset}
                    onClick={() => handleQuestionSubmit(undefined, s)}
                    className="cursor-pointer rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-200"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((entry) => <ExplorationResultCard key={entry.id} entry={entry} />)
          )}
        </div>

        {/* Input Composer */}
        <div className="border-t border-slate-100 p-4 dark:border-navy-700">
          {mode === 'question' ? (
            <form onSubmit={handleQuestionSubmit} className="flex items-end gap-2">
              <textarea
                rows={2}
                maxLength={500}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question about missing values, averages, top rows, trends, correlations or orphans…"
                aria-label="Exploration question"
                className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-white"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={!selectedDataset || !question.trim()}
                loading={submitExploration.isPending}
              >
                <Send className="h-4 w-4" />
                Run
              </Button>
            </form>
          ) : (
            <form onSubmit={handlePlanSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <select
                value={intent}
                onChange={(e) => { setIntent(e.target.value as V2Plan['intent']); setMeasure(''); setGroupBy(''); }}
                aria-label="Plan intent"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
              >
                {INTENTS.filter(it => selectedGroup ? it === 'orphans' || (it === 'aggregate' && parent) : it !== 'orphans').map((it) => (
                  <option key={it} value={it}>{it}</option>
                ))}
              </select>
              <select
                value={measure}
                onChange={(e) => setMeasure(e.target.value)}
                aria-label="Measure column"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
              >
                <option value="">Measure (optional)</option>
                {(selectedDataset?.columns ?? []).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value)}
                aria-label="Group by column"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
              >
                <option value="">Group by (optional)</option>
                {(groupColumns ?? []).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={aggregate}
                onChange={(e) => setAggregate(e.target.value as NonNullable<V2Plan['aggregate']>)}
                aria-label="Aggregate function"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
              >
                {['mean', 'sum', 'min', 'max', 'count'].map((fn) => (
                  <option key={fn} value={fn}>{fn}</option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={top}
                  onChange={(e) => setTop(Number(e.target.value))}
                  aria-label="Top N rows"
                  className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 font-mono text-xs dark:border-navy-600 dark:bg-navy-900 dark:text-white"
                />
                <label className="inline-flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={descending}
                    onChange={(e) => setDescending(e.target.checked)}
                    className="accent-indigo-600"
                  />
                  Desc
                </label>
              </div>
              <Button type="submit" variant="primary" disabled={!selectedDataset} loading={submitExploration.isPending}>
                <Send className="h-3.5 w-3.5" />
                Execute plan
              </Button>
            </form>
          )}
        </div>
      </Card>
    </div>
  );
}
