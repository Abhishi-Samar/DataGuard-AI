import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Hash, Type } from 'lucide-react';
import { useDatasetContext } from './DatasetLayout';
import type { ColumnProfile } from '../api/types';
import { formatNumber } from '../lib/format';
import { Badge, type BadgeTone } from '../components/ui/Badge';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageSkeleton } from '../components/ui/Skeleton';

const KIND_TONES: Record<ColumnProfile['kind'], BadgeTone> = {
  number: 'indigo',
  date: 'blue',
  category: 'teal',
  text: 'neutral',
  identifier: 'violet',
  empty: 'rose',
};

function corrColor(val: number): string {
  const clamped = Math.max(-1, Math.min(1, val));
  const abs = Math.abs(clamped);
  if (clamped >= 0) {
    return `rgba(79, 70, 229, ${0.12 + abs * 0.78})`; // indigo
  }
  return `rgba(225, 29, 72, ${0.12 + abs * 0.78})`; // rose
}

export function ProfileTab() {
  const { dataset, analysis, analysisLoading, analysisError, refreshAll } = useDatasetContext();
  const [selectedName, setSelectedName] = useState<string | null>(null);

  if (analysisLoading) return <PageSkeleton />;
  if (analysisError || !analysis) {
    return (
      <ErrorBanner
        error={analysisError ?? new Error('Profile unavailable.')}
        onRetry={refreshAll}
      />
    );
  }

  const profile = analysis.profile;
  const activeCol =
    profile.find((p) => p.name === selectedName) ?? profile[0] ?? null;

  const histogramData = (activeCol?.histogram ?? []).map((bin) => ({
    range: `${formatNumber(bin.left, 1)}–${formatNumber(bin.right, 1)}`,
    count: bin.count,
  }));

  const topData = Object.entries(activeCol?.top ?? {}).map(([label, count]) => ({
    label: label.length > 22 ? `${label.slice(0, 22)}…` : label,
    fullLabel: label,
    count,
  }));

  const corrCols = Object.keys(analysis.correlations);

  return (
    <div className="animate-fade-in space-y-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Column inventory */}
        <Card className="lg:col-span-4">
          <CardHeader
            title={`Columns (${profile.length})`}
            description={`Computed on ${formatNumber(dataset.rows, 0)} active rows.`}
          />
          <ul className="max-h-[540px] divide-y divide-slate-100 overflow-y-auto dark:divide-navy-700/70">
            {profile.map((col) => {
              const selected = activeCol?.name === col.name;
              const missingPct = dataset.rows > 0 ? (col.missing / dataset.rows) * 100 : 0;
              return (
                <li key={col.name}>
                  <button
                    type="button"
                    onClick={() => setSelectedName(col.name)}
                    className={`w-full cursor-pointer px-4 py-3 text-left transition ${
                      selected
                        ? 'bg-indigo-50/80 dark:bg-indigo-500/15'
                        : 'hover:bg-slate-50 dark:hover:bg-navy-750/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {col.name}
                      </span>
                      <Badge tone={KIND_TONES[col.kind]}>{col.kind}</Badge>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="tabular-nums">{col.distinct} distinct</span>
                      <span
                        className={`tabular-nums ${
                          col.missing > 0 ? 'font-medium text-amber-600 dark:text-amber-400' : ''
                        }`}
                      >
                        {col.missing} missing ({missingPct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-navy-700">
                      <div
                        className="h-full rounded-full bg-teal-500 transition-all"
                        style={{ width: `${Math.max(0, 100 - missingPct)}%` }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        {/* Active column detail */}
        <div className="space-y-4 lg:col-span-8">
          {activeCol ? (
            <>
              <Card>
                <CardHeader
                  title={
                    <span className="flex items-center gap-2 font-mono">
                      {activeCol.kind === 'number' ? (
                        <Hash className="h-4 w-4 text-indigo-500" />
                      ) : (
                        <Type className="h-4 w-4 text-teal-500" />
                      )}
                      {activeCol.name}
                    </span>
                  }
                  description={`Inferred role: ${activeCol.kind} · Sample: all ${formatNumber(dataset.rows, 0)} working rows`}
                  action={<Badge tone={KIND_TONES[activeCol.kind]}>{activeCol.kind}</Badge>}
                />

                {Object.keys(activeCol.stats).length > 0 ? (
                  <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 md:grid-cols-5">
                    {Object.entries(activeCol.stats).map(([k, v]) => (
                      <div
                        key={k}
                        className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-navy-700 dark:bg-navy-900/50"
                      >
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {k}
                        </p>
                        <p className="mt-1 truncate font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                          {formatNumber(v, 3)}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-navy-700 dark:bg-navy-900/50">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Observed
                      </p>
                      <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                        {formatNumber(dataset.rows - activeCol.missing, 0)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-navy-700 dark:bg-navy-900/50">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Missing
                      </p>
                      <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                        {formatNumber(activeCol.missing, 0)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-navy-700 dark:bg-navy-900/50">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Distinct
                      </p>
                      <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                        {formatNumber(activeCol.distinct, 0)}
                      </p>
                    </div>
                  </div>
                )}
              </Card>

              {histogramData.length > 0 && (
                <Card>
                  <CardHeader
                    title="Numeric Distribution (Histogram)"
                    description={`Observed numeric values across ${formatNumber(dataset.rows, 0)} rows.`}
                  />
                  <div className="h-64 p-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={histogramData} margin={{ top: 6, right: 12, left: -12, bottom: 16 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                        <XAxis
                          dataKey="range"
                          tick={{ fill: 'var(--chart-text)', fontSize: 10 }}
                          angle={-22}
                          textAnchor="end"
                          height={46}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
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
                        <Bar dataKey="count" name="Rows" fill="#6366f1" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              )}

              {topData.length > 0 && (
                <Card>
                  <CardHeader
                    title="Most Frequent Values"
                    description={`Top ${topData.length} observed entries for ${activeCol.name}.`}
                  />
                  <div className="h-64 p-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={topData}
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
                          dataKey="label"
                          width={120}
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
                        <Bar dataKey="count" name="Count" fill="#0d9488" radius={[0, 6, 6, 0]} maxBarSize={22} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Correlation heatmap */}
      {corrCols.length >= 2 && (
        <Card>
          <CardHeader
            title="Numeric Correlation Matrix (Pearson r)"
            description="Indigo indicates positive correlation; rose indicates negative correlation."
          />
          <div className="overflow-x-auto p-5">
            <table className="border-separate border-spacing-1 text-center text-xs">
              <thead>
                <tr>
                  <th className="p-2" />
                  {corrCols.map((c) => (
                    <th
                      key={c}
                      className="max-w-[100px] truncate p-2 font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {corrCols.map((rowCol) => (
                  <tr key={rowCol}>
                    <th className="pr-3 text-right font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {rowCol}
                    </th>
                    {corrCols.map((colCol) => {
                      const val = analysis.correlations[rowCol]?.[colCol] ?? 0;
                      const strong = Math.abs(val) > 0.55;
                      return (
                        <td
                          key={colCol}
                          style={{ backgroundColor: corrColor(val) }}
                          title={`${rowCol} vs ${colCol}: ${val.toFixed(3)}`}
                          className={`h-11 w-16 rounded-lg font-mono tabular-nums text-[11px] font-semibold ${
                            strong ? 'text-white' : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {val.toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
