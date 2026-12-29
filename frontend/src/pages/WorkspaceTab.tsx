import { useMemo, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  GitCompare,
  Pencil,
  Search,
  X,
} from 'lucide-react';
import { useDatasetContext } from './DatasetLayout';
import { useApplyChanges, useIssues, useRows } from '../api/queries';
import type { Issue, Row } from '../api/types';
import { useToast } from '../context/ToastContext';
import { formatCell, formatNumber, isCellNull, parseScalarInput } from '../lib/format';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Skeleton } from '../components/ui/Skeleton';

const PAGE_SIZE = 25;

export function WorkspaceTab() {
  const { dataset, refreshAll } = useDatasetContext();
  const toast = useToast();

  const [offset, setOffset] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDesc, setSortDesc] = useState(false);
  const [filterCol, setFilterCol] = useState<string>('');
  const [showOriginal, setShowOriginal] = useState(false);
  const [editing, setEditing] = useState<{
    rowId: number;
    column: string;
    draft: string;
  } | null>(null);

  const rowsQuery = useRows(dataset.id, dataset.version, {
    offset,
    limit: PAGE_SIZE,
    q: search || undefined,
    sort: sortCol,
    desc: sortDesc,
    column: filterCol || undefined,
    original: showOriginal,
  });

  // Fetch issues for highlighting cells on this dataset revision (bounded up to 500).
  const issuesQuery = useIssues(dataset.id, dataset.version, {
    offset: 0,
    limit: 500,
    include_rejected: false,
  });

  const applyMutation = useApplyChanges(dataset.id);

  const issueLookup = useMemo(() => {
    const map = new Map<string, Issue>();
    for (const issue of issuesQuery.data?.items ?? []) {
      const key = `${issue.row_id}::${issue.column ?? '__row__'}`;
      if (!map.has(key)) map.set(key, issue);
    }
    return map;
  }, [issuesQuery.data]);

  const toggleSort = (col: string) => {
    setOffset(0);
    if (sortCol !== col) {
      setSortCol(col);
      setSortDesc(false);
    } else if (!sortDesc) {
      setSortDesc(true);
    } else {
      setSortCol(null);
      setSortDesc(false);
    }
  };

  const commitEdit = () => {
    if (!editing) return;
    const parsed = parseScalarInput(editing.draft);
    applyMutation.mutate(
      {
        version: dataset.version,
        actions: [
          {
            op: 'edit',
            candidate: 0,
            row_id: editing.rowId,
            column: editing.column,
            value: parsed,
          },
        ],
      },
      {
        onSuccess: (next) => {
          toast.push(
            'Cell updated',
            'success',
            `Row #${editing.rowId} · ${editing.column} saved in v${next.version}.`
          );
          setEditing(null);
        },
        onError: (err) => {
          toast.push('Edit failed', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  const columns = useMemo<ColumnDef<Row>[]>(() => {
    const idCol: ColumnDef<Row> = {
      id: '__row_id__',
      header: () => <span className="font-mono text-[11px]">#ID</span>,
      cell: ({ row }) => {
        const rowIssue = issueLookup.get(`${row.original.row_id}::__row__`);
        return (
          <div className="flex items-center gap-1.5 font-mono text-xs text-slate-500 dark:text-slate-400">
            <span>{row.original.row_id}</span>
            {rowIssue && (
              <span
                title={rowIssue.explanation}
                className="h-2 w-2 rounded-full bg-violet-500"
              />
            )}
          </div>
        );
      },
    };

    const dataCols: ColumnDef<Row>[] = dataset.columns.map((col) => ({
      id: col,
      header: () => (
        <button
          type="button"
          onClick={() => toggleSort(col)}
          className="inline-flex cursor-pointer items-center gap-1 text-left font-semibold text-slate-700 hover:text-indigo-600 dark:text-slate-200 dark:hover:text-indigo-300"
        >
          <span className="truncate max-w-[160px]">{col}</span>
          {sortCol === col ? (
            sortDesc ? (
              <ArrowDown className="h-3 w-3 shrink-0 text-indigo-500" />
            ) : (
              <ArrowUp className="h-3 w-3 shrink-0 text-indigo-500" />
            )
          ) : (
            <ArrowUpDown className="h-3 w-3 shrink-0 opacity-40" />
          )}
        </button>
      ),
      cell: ({ row }) => {
        const rid = row.original.row_id;
        const currentVal = row.original.values[col];
        const originalVal = row.original.original[col];
        const changed = currentVal !== originalVal && String(currentVal) !== String(originalVal);
        const issue = issueLookup.get(`${rid}::${col}`);
        const isEditing = editing?.rowId === rid && editing?.column === col;

        if (isEditing) {
          return (
            <div className="flex items-center gap-1">
              <input
                type="text"
                autoFocus
                value={editing.draft}
                onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitEdit();
                  if (e.key === 'Escape') setEditing(null);
                }}
                placeholder="blank = null"
                aria-label={`Edit row ${rid} column ${col}`}
                className="w-32 rounded-md border border-indigo-500 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:outline-none dark:bg-navy-900 dark:text-white"
              />
              <button
                type="button"
                onClick={commitEdit}
                disabled={applyMutation.isPending}
                aria-label="Save cell edit"
                className="rounded p-1 text-teal-600 hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-500/15"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Cancel cell edit"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        }

        const displayVal = showOriginal ? originalVal : currentVal;
        const isNull = isCellNull(displayVal);
        const highlight = issue
          ? issue.certainty === 'observed'
            ? 'bg-rose-50/90 ring-1 ring-inset ring-rose-300/70 dark:bg-rose-500/10 dark:ring-rose-500/40'
            : 'bg-amber-50/90 ring-1 ring-inset ring-amber-300/70 dark:bg-amber-500/10 dark:ring-amber-500/40'
          : '';

        return (
          <div
            title={
              issue
                ? `[${issue.certainty}] ${issue.category}: ${issue.explanation}`
                : changed
                  ? `Original: ${formatCell(originalVal)}`
                  : undefined
            }
            className={`group/cell flex min-w-[100px] items-center justify-between gap-1.5 rounded-md px-2 py-1 ${highlight}`}
          >
            <div className="min-w-0">
              <span
                className={`block truncate font-mono text-xs ${
                  isNull
                    ? 'italic text-slate-400 dark:text-slate-500'
                    : 'text-slate-800 dark:text-slate-100'
                }`}
              >
                {formatCell(displayVal)}
              </span>
              {changed && !showOriginal && (
                <span className="block truncate font-mono text-[10px] text-teal-700 line-through opacity-75 dark:text-teal-400">
                  {formatCell(originalVal)}
                </span>
              )}
            </div>
            {!showOriginal && (
              <button
                type="button"
                onClick={() =>
                  setEditing({
                    rowId: rid,
                    column: col,
                    draft: currentVal === null || currentVal === undefined ? '' : String(currentVal),
                  })
                }
                aria-label={`Edit row ${rid} ${col}`}
                className="shrink-0 rounded p-0.5 text-slate-400 opacity-0 transition hover:bg-slate-200/70 hover:text-indigo-600 focus:opacity-100 group-hover/cell:opacity-100 dark:hover:bg-navy-600 dark:hover:text-indigo-300"
              >
                <Pencil className="h-3 w-3" />
              </button>
            )}
          </div>
        );
      },
    }));

    return [idCol, ...dataCols];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset.columns, issueLookup, sortCol, sortDesc, showOriginal, editing, applyMutation.isPending]);

  const table = useReactTable({
    data: rowsQuery.data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
  });

  const total = rowsQuery.data?.total ?? 0;
  const startRow = total === 0 ? 0 : offset + 1;
  const endRow = Math.min(offset + PAGE_SIZE, total);

  return (
    <div className="animate-fade-in space-y-4">
      {/* Toolbar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setOffset(0);
              setSearch(searchInput.trim());
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (!e.target.value) {
                    setOffset(0);
                    setSearch('');
                  }
                }}
                placeholder="Search rows…"
                aria-label="Search rows"
                className="w-56 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
              />
            </div>
            <select
              value={filterCol}
              onChange={(e) => {
                setOffset(0);
                setFilterCol(e.target.value);
              }}
              aria-label="Filter column"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
            >
              <option value="">All columns</option>
              {dataset.columns.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <Button type="submit" size="sm" variant="secondary">
              Search
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOriginal((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                showOriginal
                  ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-500/50 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-navy-600 dark:bg-navy-800 dark:text-slate-300'
              }`}
            >
              <GitCompare className="h-3.5 w-3.5" />
              {showOriginal ? 'Viewing original v0' : 'Compare original'}
            </button>
            <div className="hidden items-center gap-1.5 text-[11px] sm:flex">
              <Badge tone="rose" dot>Observed</Badge>
              <Badge tone="amber" dot>Suspected</Badge>
            </div>
          </div>
        </div>
      </Card>

      {applyMutation.isError && (
        <ErrorBanner error={applyMutation.error} onRetry={refreshAll} compact />
      )}
      {rowsQuery.isError && (
        <ErrorBanner error={rowsQuery.error} onRetry={() => void rowsQuery.refetch()} />
      )}

      {/* Grid */}
      <Card className="overflow-hidden">
        {rowsQuery.isLoading ? (
          <div className="space-y-2 p-5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                {table.getHeaderGroups().map((hg) => (
                  <tr
                    key={hg.id}
                    className="border-b border-slate-200 bg-slate-50/90 dark:border-navy-700 dark:bg-navy-900/80"
                  >
                    {hg.headers.map((header) => (
                      <th
                        key={header.id}
                        className="whitespace-nowrap px-3 py-2.5 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-navy-700/60">
                {table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No rows match the current filter.
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.original.row_id}
                      className="transition-colors hover:bg-slate-50/60 dark:hover:bg-navy-750/40"
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-2 py-1.5 align-middle">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-navy-700 dark:text-slate-400">
          <span className="tabular-nums">
            Showing <strong className="text-slate-900 dark:text-white">{startRow}–{endRow}</strong> of{' '}
            <strong className="text-slate-900 dark:text-white">{formatNumber(total, 0)}</strong> rows
            {!showOriginal && ' · Hover any cell to edit inline (blank or null clears value)'}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="xs"
              variant="secondary"
              disabled={offset === 0 || rowsQuery.isFetching}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </Button>
            <Button
              size="xs"
              variant="secondary"
              disabled={offset + PAGE_SIZE >= total || rowsQuery.isFetching}
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
