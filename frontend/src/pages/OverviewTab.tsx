import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Copy,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { useDatasetContext } from './DatasetLayout';
import { QUALITY_DIMENSIONS } from '../lib/constants';
import { formatDelta, formatNumber, formatScore } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { QualityGauge } from '../components/ui/QualityGauge';
import { PageSkeleton } from '../components/ui/Skeleton';

export function OverviewTab() {
  const { dataset, analysis, analysisLoading, analysisError, refreshAll } = useDatasetContext();

  if (analysisLoading) return <PageSkeleton />;
  if (analysisError || !analysis) {
    return (
      <ErrorBanner
        error={analysisError ?? new Error('Analysis unavailable.')}
        onRetry={refreshAll}
      />
    );
  }

  const dimensionData = QUALITY_DIMENSIONS.map((dim) => ({
    name: dim.label,
    key: dim.key,
    current: Number((analysis.quality.dimensions[dim.key] ?? 0).toFixed(1)),
    original: Number((analysis.original_quality.dimensions[dim.key] ?? 0).toFixed(1)),
    weight: analysis.quality.weights[dim.key] ?? dim.defaultWeight,
    penalty: Number((analysis.quality.penalties[dim.key] ?? 0).toFixed(2)),
    color: dim.color,
  }));

  const categoryData = Object.entries(analysis.categories)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const scoreDelta = analysis.quality.score - analysis.original_quality.score;

  return (
    <div className="animate-fade-in space-y-5">
      {/* Warnings from backend */}
      {analysis.warnings.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <div className="space-y-1">
            {analysis.warnings.map((w, idx) => (
              <p key={idx}>{w}</p>
            ))}
          </div>
        </div>
      )}

      {/* Hero metrics row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="flex flex-col items-center justify-center p-6 text-center lg:col-span-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Observable Quality Score
          </p>
          <QualityGauge
            score={analysis.quality.score}
            originalScore={analysis.original_quality.score}
            size={148}
          />
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Original v0:{' '}
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
              {formatScore(analysis.original_quality.score)}
            </span>{' '}
            {Math.abs(scoreDelta) >= 0.005 && (
              <span
                className={
                  scoreDelta > 0
                    ? 'font-mono font-semibold text-teal-600 dark:text-teal-400'
                    : 'font-mono font-semibold text-rose-600 dark:text-rose-400'
                }
              >
                ({formatDelta(analysis.quality.score, analysis.original_quality.score)})
              </span>
            )}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
            Estimates observable proxies — not factual truth.
          </p>
        </Card>

        <div className="grid grid-cols-2 gap-4 lg:col-span-8">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Issues
              </span>
              <ShieldAlert className="h-4 w-4 text-rose-500" />
            </div>
            <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900 dark:text-white">
              {formatNumber(analysis.issue_count, 0)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone="rose">High: {analysis.severities.high ?? 0}</Badge>
              <Badge tone="amber">Med: {analysis.severities.medium ?? 0}</Badge>
              <Badge tone="neutral">Low: {analysis.severities.low ?? 0}</Badge>
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Missing Cells
              </span>
              <AlertTriangle className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900 dark:text-white">
              {formatNumber(analysis.missing, 0)}
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {dataset.rows * dataset.columns.length > 0
                ? `${((analysis.missing / (dataset.rows * dataset.columns.length)) * 100).toFixed(1)}% of ${formatNumber(dataset.rows * dataset.columns.length, 0)} cells`
                : 'No cells'}
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Exact Duplicates
              </span>
              <Copy className="h-4 w-4 text-violet-500" />
            </div>
            <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900 dark:text-white">
              {formatNumber(analysis.duplicates, 0)}
            </p>
            <Link
              to={`/datasets/${dataset.id}/review`}
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Review duplicates <ArrowRight className="h-3 w-3" />
            </Link>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Rejected Findings
              </span>
              <CheckCircle2 className="h-4 w-4 text-teal-500" />
            </div>
            <p className="mt-2 tabular-nums text-3xl font-bold text-slate-900 dark:text-white">
              {formatNumber(analysis.rejected_count, 0)}
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Preserved as reviewed decisions
            </p>
          </Card>
        </div>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Six Quality Dimensions vs Original"
            description="Current working revision compared against the untouched v0 snapshot."
            action={
              <Link
                to={`/datasets/${dataset.id}/settings`}
                className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Adjust weights
              </Link>
            }
          />
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dimensionData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: 'var(--chart-text)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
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
                <Bar dataKey="original" name="Original v0" fill="#94a3b8" radius={[6, 6, 0, 0]} maxBarSize={26} />
                <Bar dataKey="current" name={`Current v${dataset.version}`} fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Issues by Category"
            description="Distribution of active findings across detection checks."
            action={
              <Link
                to={`/datasets/${dataset.id}/review`}
                className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Open review
              </Link>
            }
          />
          {categoryData.length === 0 ? (
            <div className="flex h-72 flex-col items-center justify-center p-6 text-center">
              <CheckCircle2 className="mb-2 h-8 w-8 text-teal-500" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                No active issues detected
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                All observable checks passed on revision v{dataset.version}.
              </p>
            </div>
          ) : (
            <div className="h-72 p-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryData}
                  layout="vertical"
                  margin={{ top: 4, right: 18, left: 16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: 'var(--chart-text)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={90}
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
                  <Bar dataKey="count" name="Findings" radius={[0, 6, 6, 0]} maxBarSize={22}>
                    {categoryData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={['#6366f1', '#0d9488', '#f59e0b', '#3b82f6', '#8b5cf6', '#e11d48'][idx % 6]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Detectors & Anomaly Models */}
      <Card>
        <CardHeader
          title="Anomaly Detectors & Model Runs"
          description="In-sample flag counts are distinct from precision or error confidence."
          action={
            <Link
              to={`/datasets/${dataset.id}/readiness`}
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              ML Readiness →
            </Link>
          }
        />
        {analysis.models.length === 0 ? (
          <p className="p-5 text-xs text-slate-500 dark:text-slate-400">
            No detector telemetry returned for this dataset.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 p-5 md:grid-cols-2 xl:grid-cols-3">
            {analysis.models.map((model) => (
              <div
                key={model.name}
                className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 dark:border-navy-700 dark:bg-navy-900/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-indigo-500" aria-hidden="true" />
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {model.name}
                      </h4>
                    </div>
                    <Badge tone={model.status === 'fitted' ? 'teal' : 'neutral'} dot>
                      {model.status}
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {model.note}
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-xs dark:border-navy-700">
                  <span className="text-slate-500 dark:text-slate-400">
                    Flagged:{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {model.flagged}
                    </span>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(model.metrics)
                      .slice(0, 2)
                      .map(([k, v]) => (
                        <span key={k} className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {k}: {formatNumber(v, 3)}
                        </span>
                      ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Penalty breakdown table */}
      <Card>
        <CardHeader
          title="Dimension Weight & Penalty Breakdown"
          description="Weighted score equals 100 minus the sum of dimension penalties."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-navy-700 dark:text-slate-400">
                <th className="px-5 py-2.5">Dimension</th>
                <th className="px-4 py-2.5 text-right">Weight</th>
                <th className="px-4 py-2.5 text-right">Original</th>
                <th className="px-4 py-2.5 text-right">Current</th>
                <th className="px-5 py-2.5 text-right">Penalty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-700/70">
              {dimensionData.map((d) => (
                <tr key={d.key} className="hover:bg-slate-50/70 dark:hover:bg-navy-750/50">
                  <td className="px-5 py-2.5 font-medium text-slate-800 dark:text-slate-100">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.color }} />
                      {d.name}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {d.weight}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {d.original.toFixed(1)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                    {d.current.toFixed(1)}
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                    {d.penalty > 0 ? `-${d.penalty.toFixed(2)}` : '0.00'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
