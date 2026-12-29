import { useState } from 'react';
import { Download, FileCode2, FileSpreadsheet, FileText, History, ShieldAlert } from 'lucide-react';
import { useDatasetContext } from './DatasetLayout';
import { useExportDownload } from '../api/queries';
import type { Task } from '../api/types';
import { useToast } from '../context/ToastContext';
import { EXPORT_FORMATS } from '../lib/constants';
import { formatBytes } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorBanner } from '../components/ui/ErrorBanner';

const FORMAT_ICONS = {
  csv: FileSpreadsheet,
  xlsx: FileSpreadsheet,
  json: FileCode2,
  report: FileText,
  issues: ShieldAlert,
  history: History,
};

export function ExportsTab() {
  const { dataset } = useDatasetContext();
  const toast = useToast();
  const exportMutation = useExportDownload(dataset.id);

  const [original, setOriginal] = useState(false);
  const [target, setTarget] = useState('');
  const [task, setTask] = useState<Task>('classification');

  const safeBase = dataset.name.replace(/[^a-z0-9._-]+/gi, '_').replace(/\.[^.]+$/, '') || 'dataset';

  const triggerDownload = (format: (typeof EXPORT_FORMATS)[number]) => {
    const suffix = format.supportsOriginal && original ? '_original_v0' : `_v${dataset.version}`;
    const fallbackFilename = `${safeBase}_${format.format}${suffix}.${format.ext}`;
    exportMutation.mutate(
      {
        format: format.format,
        original: format.supportsOriginal ? original : false,
        target: format.supportsReadiness && target ? target : undefined,
        task: format.supportsReadiness && target ? task : undefined,
        fallbackFilename,
      },
      {
        onSuccess: ({ filename, bytes }) => {
          toast.push('Export downloaded', 'success', `${filename} (${formatBytes(bytes)})`);
        },
        onError: (err) => {
          toast.push('Export failed', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  return (
    <div className="animate-fade-in space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-4">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-800 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100">
              <input
                type="checkbox"
                checked={original}
                onChange={(e) => setOriginal(e.target.checked)}
                className="accent-indigo-600"
              />
              Export untouched original (v0) for table formats
            </label>

            <div>
              <label
                htmlFor="dg-report-target"
                className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                Optional ML Readiness Target (for HTML report)
              </label>
              <div className="flex gap-2">
                <select
                  id="dg-report-target"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                >
                  <option value="">Omit readiness</option>
                  {dataset.columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {target && (
                  <select
                    value={task}
                    onChange={(e) => setTask(e.target.value as Task)}
                    aria-label="Report ML task"
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                  >
                    <option value="classification">classification</option>
                    <option value="regression">regression</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          <Badge tone="indigo">Revision v{dataset.version}</Badge>
        </div>
      </Card>

      {exportMutation.isError && <ErrorBanner error={exportMutation.error} compact />}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {EXPORT_FORMATS.map((fmt) => {
          const Icon = FORMAT_ICONS[fmt.format];
          const loading =
            exportMutation.isPending && exportMutation.variables?.format === fmt.format;
          return (
            <Card key={fmt.format} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <Badge tone="neutral">.{fmt.ext}</Badge>
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">
                  {fmt.label}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {fmt.description}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="mt-5 w-full"
                loading={loading}
                onClick={() => triggerDownload(fmt)}
              >
                <Download className="h-3.5 w-3.5" />
                Download {fmt.supportsOriginal && original ? 'original v0' : `v${dataset.version}`}
              </Button>
            </Card>
          );
        })}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        All downloads use authenticated <code className="font-mono">fetch</code> with your in-memory
        bearer token and temporary object URLs. Text values are spreadsheet-safe.
      </p>
    </div>
  );
}
