import { useState } from 'react';
import { useV2JobRows } from '../../api/queries-v2';
import { formatCell } from '../../lib/format';
import { ErrorBanner } from '../ui/ErrorBanner';
import { Button } from '../ui/Button';

export function PreviewEvidence({ jobId }: { jobId: string }) {
  const [offset, setOffset] = useState(0);
  const page = useV2JobRows(jobId, true, offset, 25);
  if (page.isError) return <ErrorBanner error={page.error} onRetry={() => void page.refetch()} />;
  if (!page.data) return <p role="status">Loading preview evidence…</p>;
  const { total, items } = page.data;
  if (!total) return <p>No change or finding was recorded.</p>;
  return (
    <section aria-label="Preview evidence" className="space-y-2 text-xs">
      <h3 className="font-semibold">Preview evidence ({total})</h3>
      <div role="region" aria-label="Proposed row changes" tabIndex={0} className="overflow-auto">
        <table className="w-full text-left">
          <thead><tr>{['Step', 'Finding', 'Source row', 'Field', 'Before', 'After', 'Related row'].map(h =>
            <th key={h} className="p-2">{h}</th>)}</tr></thead>
          <tbody>{items.map((r, i) => (
            <tr key={offset + i} className="border-t border-slate-200 dark:border-navy-600">
              {[r.values.step, r.values.kind, r.row_id, r.column, r.values.before, r.values.after, r.related_row].map((v, k) =>
                <td key={k} className="max-w-60 break-words p-2">{formatCell(v)}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      {total > 25 && <div className="flex gap-2">
        <Button size="xs" disabled={!offset} onClick={() => setOffset(offset - 25)}>Previous evidence</Button>
        <Button size="xs" disabled={offset + items.length >= total} onClick={() => setOffset(offset + 25)}>Next evidence</Button>
      </div>}
    </section>
  );
}
