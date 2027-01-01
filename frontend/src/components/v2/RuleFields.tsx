import type { V2Step } from '../../api/types-v2';
import { Button } from '../ui/Button';

type Rules = Extract<V2Step, { op: 'rules' }>['rules'];
type Rule = Rules[number];
const input = 'w-full rounded-lg border border-slate-300 p-2 dark:bg-navy-900 dark:border-navy-600';

function mapping(text: string) {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)
      && Object.values(value).every(v => typeof v === 'string')) {
      return value as Record<string, string>;
    }
  } catch {
    return null;
  }
  return null;
}

export function RuleFields({ rules, onChange }: { rules: Rules; onChange: (next: Rules) => void }) {
  return <>
    {rules.map((rule, i) => {
      const set = (patch: Partial<Rule>) =>
        onChange(rules.map((r, j) => i === j ? { ...r, ...patch } : r));
      return <fieldset key={i} className="space-y-2 rounded-lg border border-slate-300 p-2 dark:border-navy-600">
        <legend>Rule {i + 1}</legend>
        <input aria-label="Rule column" className={input} value={rule.column}
          onChange={e => set({ column: e.target.value })} />
        <select aria-label="Rule operation" value={rule.op} className={input}
          onChange={e => set({ op: e.target.value as Rule['op'], other: null, factor: null, value: null })}>
          {['unique','min','max','before','one_of','equals_product','maps_to'].map(op =>
            <option key={op} value={op}>{op.replaceAll('_', ' ')}</option>)}
        </select>
        {['before','equals_product','maps_to'].includes(rule.op) &&
          <input className={input} aria-label="Second column" placeholder="Second column" value={rule.other ?? ''}
            onChange={e => set({other: e.target.value})} />}
        {rule.op === 'equals_product' && <input className={input} aria-label="Second factor" placeholder="Second factor"
          value={rule.factor ?? ''} onChange={e => set({factor: e.target.value})} />}
        {['min','max'].includes(rule.op) && <input className={input} aria-label="Numeric limit" type="number" step="any"
          value={typeof rule.value === 'number' ? rule.value : ''}
          onChange={e => set({value:e.target.value ? e.target.valueAsNumber : null})} />}
        {rule.op === 'one_of' && <input className={input} aria-label="Allowed values" placeholder="Allowed values, separated by commas"
          value={Array.isArray(rule.value) ? rule.value.join(',') : ''}
          onChange={e => set({value:e.target.value ? e.target.value.split(',').map(v => v.trim()) : []})} />}
        {rule.op === 'maps_to' && <label className="block">Mapping as JSON with string values
          <textarea className={input} defaultValue={JSON.stringify(rule.value ?? {})}
            onChange={e => set({value:mapping(e.target.value)})} />
        </label>}
        {rules.length > 1 && <Button size="xs" onClick={() => onChange(rules.filter((_,j) => i !== j))}>Remove rule</Button>}
      </fieldset>;
    })}
    <Button size="xs" disabled={rules.length >= 20} onClick={() =>
      onChange([...rules, {op:'unique', column:''}])}>Add rule</Button>
  </>;
}
