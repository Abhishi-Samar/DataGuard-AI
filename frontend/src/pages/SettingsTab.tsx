import { useEffect, useState } from 'react';
import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useDatasetContext } from './DatasetLayout';
import { useConfigureSettings } from '../api/queries';
import type { Rule } from '../api/types';
import { useToast } from '../context/ToastContext';
import { DEFAULT_WEIGHTS, QUALITY_DIMENSIONS, RULE_OPS, type RuleOp } from '../lib/constants';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { PageSkeleton } from '../components/ui/Skeleton';

export function SettingsTab() {
  const { dataset, analysis, analysisLoading, analysisError, refreshAll } = useDatasetContext();
  const toast = useToast();
  const configureMutation = useConfigureSettings(dataset.id);

  const [weights, setWeights] = useState<Record<string, number>>({ ...DEFAULT_WEIGHTS });
  const [rules, setRules] = useState<Rule[]>([]);
  const [deep, setDeep] = useState(false);

  // New rule draft state
  const [draftCol, setDraftCol] = useState(dataset.columns[0] ?? '');
  const [draftOp, setDraftOp] = useState<RuleOp>('min');
  const [draftOther, setDraftOther] = useState(dataset.columns[1] ?? dataset.columns[0] ?? '');
  const [draftFactor, setDraftFactor] = useState(dataset.columns[0] ?? '');
  const [draftNumber, setDraftNumber] = useState('0');
  const [draftList, setDraftList] = useState('');
  const [draftMap, setDraftMap] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);

  useEffect(() => {
    if (!analysis) return;
    setWeights({ ...DEFAULT_WEIGHTS, ...analysis.settings.weights });
    setRules(analysis.settings.rules ?? []);
    setDeep(Boolean(analysis.settings.deep));
  }, [analysis]);

  if (analysisLoading) return <PageSkeleton />;
  if (analysisError || !analysis) {
    return (
      <ErrorBanner
        error={analysisError ?? new Error('Settings unavailable.')}
        onRetry={refreshAll}
      />
    );
  }

  const totalWeight = QUALITY_DIMENSIONS.reduce((sum, d) => sum + (weights[d.key] ?? 0), 0);
  const selectedOpMeta = RULE_OPS.find((r) => r.op === draftOp)!;

  const addRule = () => {
    setRuleError(null);
    if (!draftCol) {
      setRuleError('Choose a column.');
      return;
    }
    if (rules.length >= 20) {
      setRuleError('Maximum 20 rules allowed.');
      return;
    }

    let value: Rule['value'] = null;
    if (selectedOpMeta.needsValue === 'number') {
      const n = Number(draftNumber);
      if (!Number.isFinite(n)) {
        setRuleError('Enter a valid numeric limit.');
        return;
      }
      value = n;
    } else if (selectedOpMeta.needsValue === 'list') {
      const items = draftList
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (items.length === 0) {
        setRuleError('Enter at least one allowed string separated by commas.');
        return;
      }
      value = items;
    } else if (selectedOpMeta.needsValue === 'map') {
      const mapping: Record<string, string> = {};
      for (const line of draftMap.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const idx = trimmed.indexOf(':');
        if (idx === -1) {
          setRuleError('Use "key: value" format, one mapping per line.');
          return;
        }
        mapping[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
      }
      if (Object.keys(mapping).length === 0) {
        setRuleError('Supply at least one "key: value" mapping.');
        return;
      }
      value = mapping;
    }

    const rule: Rule = {
      column: draftCol,
      op: draftOp,
      value,
      other: selectedOpMeta.needsOther ? draftOther : null,
      factor: selectedOpMeta.needsFactor ? draftFactor : null,
    };

    setRules((prev) => [...prev, rule]);
    setDraftList('');
    setDraftMap('');
  };

  const handleSave = () => {
    if (totalWeight <= 0) {
      toast.push('Invalid weights', 'error', 'At least one quality dimension weight must be > 0.');
      return;
    }
    configureMutation.mutate(
      {
        version: dataset.version,
        settings: { weights, rules, deep },
      },
      {
        onSuccess: (next) => {
          toast.push('Settings saved', 'success', `Re-scored dataset at revision v${next.version}.`);
        },
        onError: (err) => {
          toast.push('Save failed', 'error', err instanceof Error ? err.message : undefined);
        },
      }
    );
  };

  return (
    <div className="animate-fade-in space-y-5">
      {configureMutation.isError && (
        <ErrorBanner error={configureMutation.error} onRetry={refreshAll} compact />
      )}

      {/* Weights */}
      <Card>
        <CardHeader
          title="Quality Dimension Weights"
          description="Relative weights normalized automatically during scoring."
          action={
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Sum: <strong className="text-slate-900 dark:text-white">{totalWeight}</strong>
              </span>
              <Button size="xs" variant="ghost" onClick={() => setWeights({ ...DEFAULT_WEIGHTS })}>
                <RotateCcw className="h-3 w-3" />
                Defaults
              </Button>
            </div>
          }
        />
        <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 lg:grid-cols-3">
          {QUALITY_DIMENSIONS.map((dim) => {
            const val = weights[dim.key] ?? 0;
            return (
              <div
                key={dim.key}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-navy-700 dark:bg-navy-900/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`w-${dim.key}`}
                    className="text-xs font-semibold text-slate-900 dark:text-white"
                  >
                    {dim.label}
                  </label>
                  <span className="font-mono tabular-nums text-xs font-bold text-indigo-600 dark:text-indigo-300">
                    {val}
                  </span>
                </div>
                <input
                  id={`w-${dim.key}`}
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={val}
                  onChange={(e) =>
                    setWeights((prev) => ({ ...prev, [dim.key]: Number(e.target.value) }))
                  }
                  className="mt-2.5 w-full accent-indigo-600"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {dim.description}
                </p>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Deep scan toggle */}
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Deep neural / multivariate anomaly pass
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Enables deeper detector passes where dataset size and numeric columns permit.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-100">
          <input
            type="checkbox"
            checked={deep}
            onChange={(e) => setDeep(e.target.checked)}
            className="h-4 w-4 accent-indigo-600"
          />
          {deep ? 'Enabled' : 'Standard'}
        </label>
      </Card>

      {/* Rules builder */}
      <Card>
        <CardHeader
          title={`Domain Rules (${rules.length}/20)`}
          description="Explicit deterministic checks evaluated as observed violations."
        />
        <div className="space-y-4 p-5">
          {rules.length > 0 && (
            <ul className="space-y-2">
              {rules.map((rule, idx) => (
                <li
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-navy-700 dark:bg-navy-900/60"
                >
                  <div className="font-mono text-slate-800 dark:text-slate-100">
                    <strong>{rule.column}</strong>{' '}
                    <span className="text-indigo-600 dark:text-indigo-400">{rule.op}</span>{' '}
                    {rule.other && <span>{rule.other} </span>}
                    {rule.factor && <span>× {rule.factor} </span>}
                    {rule.value !== null && rule.value !== undefined && (
                      <span className="text-slate-500">
                        {typeof rule.value === 'object' ? JSON.stringify(rule.value) : String(rule.value)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Remove rule"
                    onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}
                    className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/40 p-4 dark:border-navy-600 dark:bg-navy-900/30">
            <p className="mb-3 text-xs font-semibold text-slate-700 dark:text-slate-200">
              Add rule
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <select
                value={draftCol}
                onChange={(e) => setDraftCol(e.target.value)}
                aria-label="Rule column"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
              >
                {dataset.columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={draftOp}
                onChange={(e) => setDraftOp(e.target.value as RuleOp)}
                aria-label="Rule operator"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
              >
                {RULE_OPS.map((op) => (
                  <option key={op.op} value={op.op}>
                    {op.label} ({op.op})
                  </option>
                ))}
              </select>

              {selectedOpMeta.needsOther && (
                <select
                  value={draftOther}
                  onChange={(e) => setDraftOther(e.target.value)}
                  aria-label="Other column"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                >
                  {dataset.columns.map((c) => (
                    <option key={c} value={c}>
                      other: {c}
                    </option>
                  ))}
                </select>
              )}

              {selectedOpMeta.needsFactor && (
                <select
                  value={draftFactor}
                  onChange={(e) => setDraftFactor(e.target.value)}
                  aria-label="Factor column"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                >
                  {dataset.columns.map((c) => (
                    <option key={c} value={c}>
                      factor: {c}
                    </option>
                  ))}
                </select>
              )}

              {selectedOpMeta.needsValue === 'number' && (
                <input
                  type="number"
                  step="any"
                  value={draftNumber}
                  onChange={(e) => setDraftNumber(e.target.value)}
                  placeholder="Numeric limit"
                  aria-label="Numeric limit"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                />
              )}

              {selectedOpMeta.needsValue === 'list' && (
                <input
                  type="text"
                  value={draftList}
                  onChange={(e) => setDraftList(e.target.value)}
                  placeholder="paid, pending, refunded"
                  aria-label="Allowed values comma-separated"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 sm:col-span-2 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                />
              )}

              {selectedOpMeta.needsValue === 'map' && (
                <textarea
                  rows={2}
                  value={draftMap}
                  onChange={(e) => setDraftMap(e.target.value)}
                  placeholder={'Jaipur: Rajasthan\nUdaipur: Rajasthan'}
                  aria-label="Key value mapping"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-slate-900 sm:col-span-2 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                />
              )}
            </div>

            {ruleError && (
              <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{ruleError}</p>
            )}

            <div className="mt-3 flex items-center justify-between">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {selectedOpMeta.summary}
              </span>
              <Button size="sm" variant="secondary" onClick={addRule}>
                <Plus className="h-3.5 w-3.5" />
                Add rule
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button
          size="md"
          variant="primary"
          loading={configureMutation.isPending}
          onClick={handleSave}
        >
          <Save className="h-4 w-4" />
          Save settings & rescore
        </Button>
      </div>
    </div>
  );
}
