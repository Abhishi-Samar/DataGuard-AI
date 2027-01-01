import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Table2 } from 'lucide-react';
import type { V2Chart, V2Record } from '../../api/types-v2';
import { formatCell, formatNumber } from '../../lib/format';
import { Button } from '../ui/Button';

/**
 * Strict, safe structured chart renderer.
 * Renders ONLY allow-listed Recharts types (bar, line, scatter, histogram) bound exclusively
 * to server-returned keys inside Record.values. Zero untrusted HTML, eval, or external URLs.
 */
export function StructuredChart({
  chart,
  records,
  caption,
}: {
  chart: V2Chart;
  records: V2Record[];
  caption?: string;
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');

  const data = records
    .map((r) => {
      const raw = r.values[chart.y];
      const yVal =
        typeof raw === 'number'
          ? raw
          : typeof raw === 'string' && raw.trim() !== ''
            ? Number(raw)
            : Number.NaN;
      return {
        xLabel: formatCell(r.values[chart.x]),
        xVal: r.values[chart.x],
        yVal,
      };
    })
    .filter((d) => Number.isFinite(d.yVal));

  if (data.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500 dark:border-navy-600 dark:text-slate-400">
        No numeric observations available to render the {chart.type} chart for{' '}
        <code className="font-mono">{chart.y}</code>.
      </p>
    );
  }

  const tooltipStyle = {
    backgroundColor: 'var(--chart-tooltip-bg)',
    color: 'var(--chart-tooltip-text)',
    border: 'none',
    borderRadius: '10px',
    fontSize: '12px',
  };

  return (
    <figure className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-navy-700 dark:bg-navy-900/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          {caption ?? `${chart.y} by ${chart.x}`} ({chart.type})
        </figcaption>
        <div className="flex items-center gap-1">
          <Button
            size="xs"
            variant={view === 'chart' ? 'primary' : 'ghost'}
            onClick={() => setView('chart')}
            aria-pressed={view === 'chart'}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Chart
          </Button>
          <Button
            size="xs"
            variant={view === 'table' ? 'primary' : 'ghost'}
            onClick={() => setView('table')}
            aria-pressed={view === 'table'}
          >
            <Table2 className="h-3.5 w-3.5" />
            Data table
          </Button>
        </div>
      </div>

      {view === 'table' ? (
        <div role="region" aria-label="Chart data table" tabIndex={0} className="max-h-64 overflow-auto rounded-xl border border-slate-100 dark:border-navy-700">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-navy-800">
              <tr>
                <th className="px-3 py-2 font-mono font-semibold text-slate-600 dark:text-slate-300">
                  {chart.x}
                </th>
                <th className="px-3 py-2 text-right font-mono font-semibold text-slate-600 dark:text-slate-300">
                  {chart.y}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-700/60">
              {data.map((row, idx) => (
                <tr key={idx}>
                  <td className="px-3 py-1.5 font-mono text-slate-700 dark:text-slate-200">
                    {row.xLabel}
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatNumber(row.yVal, 4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chart.type === 'line' ? (
              <LineChart data={data} margin={{ top: 8, right: 16, left: -8, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="xLabel" tick={{ fill: 'var(--chart-text)', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'var(--chart-text)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="yVal" name={chart.y} stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            ) : chart.type === 'scatter' ? (
              <ScatterChart margin={{ top: 8, right: 16, left: -8, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis
                  type="number"
                  dataKey="xVal"
                  name={chart.x}
                  tick={{ fill: 'var(--chart-text)', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="number"
                  dataKey="yVal"
                  name={chart.y}
                  tick={{ fill: 'var(--chart-text)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} cursor={{ strokeDasharray: '3 3' }} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Scatter name={`${chart.x} vs ${chart.y}`} data={data.filter((d) => typeof d.xVal === 'number')} fill="#0d9488" />
              </ScatterChart>
            ) : (
              <BarChart data={data} margin={{ top: 8, right: 16, left: -8, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis
                  dataKey="xLabel"
                  tick={{ fill: 'var(--chart-text)', fontSize: 10 }}
                  angle={data.length > 6 ? -20 : 0}
                  textAnchor={data.length > 6 ? 'end' : 'middle'}
                  height={data.length > 6 ? 48 : 28}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fill: 'var(--chart-text)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar
                  dataKey="yVal"
                  name={chart.y}
                  fill={chart.type === 'histogram' ? '#6366f1' : '#0d9488'}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={42}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}
