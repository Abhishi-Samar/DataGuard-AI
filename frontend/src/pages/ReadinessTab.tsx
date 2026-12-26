import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Info, Play, Sparkles } from 'lucide-react';
import { useDatasetContext } from './DatasetLayout';
import { useReadiness } from '../api/queries';
import type { ReadinessRequest, Task } from '../api/types';
import { formatNumber } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Skeleton } from '../components/ui/Skeleton';

export function ReadinessTab() {
  const { dataset, refreshAll } = useDatasetContext();
  const [target, setTarget] = useState(dataset.columns[dataset.columns.length - 1] ?? '');
  const [task, setTask] = useState<Task>('classification');
  const [submitted, setSubmitted] = useState<ReadinessRequest | null>(null);

  const readinessQuery = useReadiness(dataset.id, dataset.version, submitted);
  const data = readinessQuery.data;

  const metricKeys = data
    ? Array.from(
        new Set([
          ...Object.keys(data.baseline),
          ...Object.keys(data.original_baseline),
        ])
      ).filter((k) => !['train_rows', 'test_rows'].includes(k))
    : [];

  const comparisonData = metricKeys.map((key) => ({
    metric: key,
    working: Number((data?.baseline[key] ?? 0).toFixed(4)),
    original: Number((data?.original_baseline[key] ?? 0).toFixed(4)),
  }));

  const importanceData = data
    ? Object.entries(data.importance)
        .map(([feature, value]) => ({
          feature: feature.length > 26 ? `${feature.slice(0, 26)}…` : feature,
          value: Number(value.toFixed(4)),
        }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 14)
    : [];

  return (
    <div className="animate-fade-in space-y-5">
      <Card className="p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (target) setSubmitted({ task, target });
          }}
          className="flex flex-wrap items-end gap-4"
        >
          <div className="min-w-[200px] flex-1">
            <label
              htmlFor="dg-ml-target"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Target Column
            </label>
            <select
              id="dg-ml-target"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
            >
              {dataset.columns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[180px]">
            <label
              htmlFor="dg-ml-task"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Task Type
            </label>
            <select
              id="dg-ml-task"
              value={task}
              onChange={(e) => setTask(e.target.value as Task)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
            >
              <option value="classification">Classification</option>
              <option value="regression">Regression</option>
            </select>
          </div>

          <Button type="submit" variant="primary" disabled={!target} loading={readinessQuery.isFetching}>
            <Play className="h-4 w-4" />
            Evaluate readiness
          </Button>
        </form>
        <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
          Baselines use split-before-fit preprocessing on matched holdout rows. Anomaly model flag
          rates shown in Overview are in-sample counts, not precision or confidence scores.
        </p>
      </Card>

      {readinessQuery.isError && (
        <ErrorBanner error={readinessQuery.error} onRetry={refreshAll} />
      )}

      {!submitted && (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="Select a target column to run ML readiness diagnostics"
          description="DataGuard evaluates leakage risks, class/range balance, missingness and matched holdout baselines comparing your working revision against original v0."
        />
      )}

      {readinessQuery.isLoading && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Skeleton className="h-64 rounded-2xl" />
            <Skeleton className="h-64 rounded-2xl" />
          </div>
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      )}

      {data && (
        <>
          {/* Limitations always visible even when baseline is empty */}
          {data.limitations.length > 0 && (
            <div className="rounded-xl border border-amber-300/80 bg-amber-50/80 p-4 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
              <div className="mb-1.5 flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                Methodological Limitations & Caveats
              </div>
              <ul className="ml-5 list-disc space-y-1">
                {data.limitations.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Baseline split summary */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Matched Holdout Baseline vs Original"
                description={`Target: ${data.target} · Task: ${data.task} · Version v${data.version}`}
                action={
                  data.baseline.train_rows !== undefined ? (
                    <Badge tone="indigo">
                      {data.baseline.train_rows} train / {data.baseline.test_rows} test
                    </Badge>
                  ) : (
                    <Badge tone="neutral">Skipped</Badge>
                  )
                }
              />
              {comparisonData.length === 0 ? (
                <div className="flex h-60 flex-col items-center justify-center p-6 text-center">
                  <Info className="mb-2 h-7 w-7 text-slate-400" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    No baseline model fitted
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                    Review the findings and limitations above to see why this dataset was ineligible
                    for a reliable holdout baseline.
                  </p>
                </div>
              ) : (
                <div className="h-64 p-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={comparisonData} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                      <XAxis
                        dataKey="metric"
                        tick={{ fill: 'var(--chart-text)', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: 'var(--chart-text)', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--chart-tooltip-bg)',
                          color: 'var(--chart-tooltip-text)',
                          border: 'none',
                          borderRadius: '10px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="original" name="Original v0" fill="#94a3b8" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      <Bar dataKey="working" name={`Working v${data.version}`} fill="#0d9488" radius={[6, 6, 0, 0]} maxBarSize={36} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card>
              <CardHeader
                title="Feature Coefficient Magnitude"
                description="Top encoded features influencing the diagnostic linear baseline."
              />
              {importanceData.length === 0 ? (
                <div className="flex h-60 items-center justify-center p-6 text-xs text-slate-500 dark:text-slate-400">
                  No feature importance returned (baseline skipped).
                </div>
              ) : (
                <div className="h-64 p-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={importanceData}
                      layout="vertical"
                      margin={{ top: 4, right: 18, left: 20, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                      <XAxis
                        type="number"
                        tick={{ fill: 'var(--chart-text)', fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="feature"
                        width={130}
                        tick={{ fill: 'var(--chart-text)', fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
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
                      <Bar dataKey="value" name="|coef|" fill="#6366f1" radius={[0, 6, 6, 0]} maxBarSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          {/* Findings & Recommendations */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <CardHeader title="Diagnostic Findings" />
              {data.findings.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">No findings reported.</p>
              ) : (
                <ul className="space-y-2.5 p-5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {data.findings.map((f, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader title="Recommended Actions" />
              {data.recommendations.length === 0 ? (
                <p className="p-5 text-xs text-slate-500">No recommendations reported.</p>
              ) : (
                <ul className="space-y-2.5 p-5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {data.recommendations.map((r, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-500" />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
