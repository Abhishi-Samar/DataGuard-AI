import { useDialogFocus } from '../lib/useDialogFocus';
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Database, FileSpreadsheet, UploadCloud, X } from 'lucide-react';
import { useImportPostgres, useUploadDataset } from '../api/queries';
import type { Dataset } from '../api/types';
import { formatBytes } from '../lib/format';
import { Button } from './ui/Button';
import { ErrorBanner } from './ui/ErrorBanner';

export function ImportModal({
  open,
  onClose,
  onSuccess,
  defaultSheet = '',
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: (dataset: Dataset) => void;
  defaultSheet?: string;
}) {
  const [tab, setTab] = useState<'file' | 'postgres'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [sheet, setSheet] = useState(defaultSheet);
  const [source, setSource] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadMutation = useUploadDataset();
  const postgresMutation = useImportPostgres();

  useEffect(() => {
    if (!open) return;
    setSheet(defaultSheet);
    uploadMutation.reset();
    postgresMutation.reset();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultSheet]);

  const dialogRef = useDialogFocus(open);
  if (!open) return null;

  const isXlsx = file ? /\.xlsx?$/i.test(file.name) : false;
  const activeError = tab === 'file' ? uploadMutation.error : postgresMutation.error;
  const pending = uploadMutation.isPending || postgresMutation.isPending;

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  };

  const submitFile = (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    uploadMutation.mutate(
      { file, sheet: sheet.trim() || undefined },
      {
        onSuccess: (dataset) => {
          setFile(null);
          setSheet('');
          onSuccess(dataset);
        },
      }
    );
  };

  const submitPostgres = (e: FormEvent) => {
    e.preventDefault();
    if (!source.trim()) return;
    postgresMutation.mutate(source.trim(), {
      onSuccess: (dataset) => {
        setSource('');
        onSuccess(dataset);
      },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) onClose();
      }}
    >
      <div className="animate-fade-in w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-navy-600 dark:bg-navy-800">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-navy-700">
          <div>
            <h2
              id="import-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              Import dataset
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Creates a private, versioned snapshot starting at v0.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            aria-label="Close import modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-navy-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div
            role="tablist"
            aria-label="Import source"
            className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-navy-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'file'}
              onClick={() => setTab('file')}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition ${
                tab === 'file'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-navy-750 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <UploadCloud className="h-3.5 w-3.5" />
              File upload
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'postgres'}
              onClick={() => setTab('postgres')}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition ${
                tab === 'postgres'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-navy-750 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              PostgreSQL source
            </button>
          </div>
        </div>

        <div className="p-6">
          {activeError && (
            <div className="mb-4">
              <ErrorBanner error={activeError} compact />
            </div>
          )}

          {tab === 'file' ? (
            <form onSubmit={submitFile} className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
                  dragging
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/10'
                    : file
                      ? 'border-teal-400 bg-teal-50/50 dark:border-teal-500/50 dark:bg-teal-500/10'
                      : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 dark:border-navy-600 dark:bg-navy-900/50 dark:hover:border-indigo-500/70'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.json,.parquet"
                  className="sr-only"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
                {file ? (
                  <>
                    <FileSpreadsheet className="mb-2 h-8 w-8 text-teal-600 dark:text-teal-400" />
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {file.name}
                    </p>
                    <p className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {formatBytes(file.size)} · Click to choose another file
                    </p>
                  </>
                ) : (
                  <>
                    <UploadCloud className="mb-2 h-8 w-8 text-indigo-500" />
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Drop your table here, or click to browse
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Supports CSV, XLSX, JSON records, and Parquet
                    </p>
                  </>
                )}
              </div>

              <div>
                <label
                  htmlFor="dg-sheet-name"
                  className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  XLSX Sheet Name{' '}
                  <span className="font-normal text-slate-400">
                    ({isXlsx ? 'defaults to first sheet if blank' : 'optional, XLSX only'})
                  </span>
                </label>
                <input
                  id="dg-sheet-name"
                  type="text"
                  maxLength={128}
                  value={sheet}
                  onChange={(e) => setSheet(e.target.value)}
                  placeholder="Leave blank to import the first sheet"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button variant="ghost" onClick={onClose} disabled={pending}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!file}
                  loading={uploadMutation.isPending}
                >
                  <UploadCloud className="h-4 w-4" />
                  Upload & profile
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={submitPostgres} className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-navy-600 dark:bg-navy-900/60 dark:text-slate-300">
                Only administrator-configured source identifiers registered in{' '}
                <code className="font-mono">DG_SOURCES</code> and scoped to your owner account are
                accepted.
              </div>
              <div>
                <label
                  htmlFor="dg-pg-source"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Configured Source Name
                </label>
                <input
                  id="dg-pg-source"
                  type="text"
                  maxLength={128}
                  required
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  placeholder="e.g. sales_orders_prod"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <Button variant="ghost" onClick={onClose} disabled={pending}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!source.trim()}
                  loading={postgresMutation.isPending}
                >
                  <Database className="h-4 w-4" />
                  Import source
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
