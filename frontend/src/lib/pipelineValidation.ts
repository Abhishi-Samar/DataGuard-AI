import type { V2Definition, V2Step, V2StepOp } from '../api/types-v2';

export interface StepMeta {
  op: V2StepOp;
  label: string;
  group: 'Inspect' | 'Clean' | 'Transform' | 'Output';
  description: string;
  color: string;
}

export const PIPELINE_STEP_CATALOG: StepMeta[] = [
  { op: 'validate', label: 'Validate Types', group: 'Inspect', description: 'Check column presence and expected scalar types.', color: '#3b82f6' },
  { op: 'rules', label: 'Domain Rules', group: 'Inspect', description: 'Evaluate explicit min/max/list/before/product/map/unique rules.', color: '#6366f1' },
  { op: 'anomalies', label: 'Detect Anomalies', group: 'Inspect', description: 'Check Z, modified Z and IQR fences.', color: '#f59e0b' },
  { op: 'score', label: 'Quality Score', group: 'Inspect', description: 'Compute six-dimension observable quality score.', color: '#0d9488' },
  { op: 'normalize', label: 'Normalize Text', group: 'Clean', description: 'Trim whitespace or unify case across columns.', color: '#0ea5e9' },
  { op: 'convert', label: 'Convert Type', group: 'Clean', description: 'Coerce a column to text, number, date, or boolean.', color: '#06b6d4' },
  { op: 'fill', label: 'Fill Missing', group: 'Clean', description: 'Impute nulls via constant, median, mean, or mode.', color: '#14b8a6' },
  { op: 'duplicates', label: 'Duplicates', group: 'Clean', description: 'Flag or explicitly remove duplicate key rows.', color: '#8b5cf6' },
  { op: 'match', label: 'Fuzzy Match', group: 'Clean', description: 'Find near-duplicate entity strings above threshold.', color: '#a855f7' },
  { op: 'select', label: 'Select Columns', group: 'Transform', description: 'Keep only specified columns in the output.', color: '#64748b' },
  { op: 'filter', label: 'Filter Rows', group: 'Transform', description: 'Keep rows satisfying a safe typed predicate.', color: '#475569' },
  { op: 'rename', label: 'Rename Column', group: 'Transform', description: 'Rename one column cleanly.', color: '#334155' },
  { op: 'export', label: 'Export Format', group: 'Output', description: 'Specify final downstream CSV, JSON, or XLSX format (must be last).', color: '#0f766e' },
];

export function createDefaultStep(op: V2StepOp, id: string, defaultCol = 'column', after: string[] = []): V2Step {
  const base = { id, after };
  switch (op) {
    case 'validate':
      return { ...base, op, columns: [defaultCol], types: {} };
    case 'convert':
      return { ...base, op, column: defaultCol, to: 'text' };
    case 'normalize':
      return { ...base, op, columns: [defaultCol], method: 'strip' };
    case 'fill':
      return { ...base, op, column: defaultCol, method: 'median', value: null };
    case 'duplicates':
      return { ...base, op, keys: [defaultCol], remove: false };
    case 'match':
      return { ...base, op, column: defaultCol, threshold: 0.9 };
    case 'anomalies':
      return { ...base, op };
    case 'score':
      return { ...base, op };
    case 'rules':
      return { ...base, op, rules: [{ column: defaultCol, op: 'unique', value: null, other: null, factor: null }] };
    case 'select':
      return { ...base, op, columns: [defaultCol] };
    case 'filter':
      return { ...base, op, where: { column: defaultCol, operator: 'ne', value: null } };
    case 'rename':
      return { ...base, op, column: defaultCol, to: `${defaultCol}_renamed` };
    case 'export':
      return { ...base, op, format: 'csv' };
  }
}

export interface PipelineValidationError {
  stepId?: string;
  message: string;
}

/**
 * Mirrors Astra's backend Definition validator (backward-only deps, unique IDs,
 * export must be last, fill constant value check, 1–20 steps).
 */
export function validatePipelineDefinition(def: V2Definition): PipelineValidationError[] {
  const errors: PipelineValidationError[] = [];
  if (!def.name.trim()) {
    errors.push({ message: 'Pipeline name is required.' });
  }
  if (def.steps.length < 1 || def.steps.length > 20) {
    errors.push({ message: 'Pipeline must contain between 1 and 20 steps.' });
  }
  const seen = new Set<string>();
  def.steps.forEach((step, idx) => {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(step.id)) {
      errors.push({
        stepId: step.id,
        message: `Step #${idx + 1} ID "${step.id}" must use 1–64 letters, digits, "_" or "-".`,
      });
    }
    if (seen.has(step.id)) {
      errors.push({ stepId: step.id, message: `Duplicate step ID "${step.id}".` });
    }
    const deps = step.after ?? [];
    if (new Set(deps).size !== deps.length) {
      errors.push({ stepId: step.id, message: `Step "${step.id}" has repeated dependencies.` });
    }
    for (const dep of deps) {
      if (!seen.has(dep)) {
        errors.push({
          stepId: step.id,
          message: `Step "${step.id}" depends on "${dep}", which does not precede it (no cycles or forward references).`,
        });
      }
    }
    if (step.op === 'export' && idx !== def.steps.length - 1) {
      errors.push({ stepId: step.id, message: `Export step "${step.id}" must be the final step.` });
    }
    if (step.op === 'fill') {
      const hasValue = step.value !== null && step.value !== undefined && step.value !== '';
      if (step.method === 'constant' && !hasValue) {
        errors.push({ stepId: step.id, message: `Fill step "${step.id}" requires a constant value.` });
      }
      if (step.method !== 'constant' && hasValue) {
        errors.push({ stepId: step.id, message: `Fill step "${step.id}" (${step.method}) must not specify a constant value.` });
      }
    }
    if (step.op === 'rules' && (!step.rules || step.rules.length === 0)) {
      errors.push({ stepId: step.id, message: `Rules step "${step.id}" must include at least one rule.` });
    }
    if ((step.op === 'validate' || step.op === 'normalize' || step.op === 'select') && step.columns.length === 0) {
      errors.push({ stepId: step.id, message: `Step "${step.id}" needs at least one column.` });
    }
    if (step.op === 'duplicates' && step.keys.length === 0) {
      errors.push({ stepId: step.id, message: `Duplicates step "${step.id}" needs at least one key column.` });
    }
    const cols = 'columns' in step ? step.columns : 'keys' in step ? step.keys : [];
    if (cols.some(c => !c.trim()) || new Set(cols).size !== cols.length) {
      errors.push({stepId: step.id, message: 'Supply distinct, nonempty column names.'});
    }
    if (step.op === 'filter' && step.where.operator !== 'missing' && step.where.value == null) {
      errors.push({stepId: step.id, message: 'Provide a comparison value for the filter.'});
    }
    if (step.op === 'rules' && step.rules.some(rule =>
      !rule.column.trim() ||
      (['min','max'].includes(rule.op) && typeof rule.value !== 'number') ||
      (['before','equals_product','maps_to'].includes(rule.op) && !rule.other?.trim()) ||
      (rule.op === 'equals_product' && !rule.factor?.trim()) ||
      (rule.op === 'one_of' && (!Array.isArray(rule.value) || !rule.value.length)) ||
      (rule.op === 'maps_to' && (!rule.value || typeof rule.value !== 'object' || Array.isArray(rule.value) || !Object.keys(rule.value).length))
    )) errors.push({stepId: step.id, message: 'Complete the rule fields before saving.'});
    if (step.op === 'match' && (step.threshold < 0.5 || step.threshold > 1)) {
      errors.push({ stepId: step.id, message: `Match step "${step.id}" threshold must be between 0.5 and 1.0.` });
    }
    seen.add(step.id);
  });
  return errors;
}
