export interface DimensionMeta {
  key: 'completeness' | 'validity' | 'consistency' | 'uniqueness' | 'accuracy_proxy' | 'integrity';
  label: string;
  description: string;
  defaultWeight: number;
  color: string;
}

export const QUALITY_DIMENSIONS: DimensionMeta[] = [
  {
    key: 'completeness',
    label: 'Completeness',
    description: 'Share of cells with observed, non-blank values.',
    defaultWeight: 25,
    color: '#6366f1',
  },
  {
    key: 'validity',
    label: 'Validity',
    description: 'Conformance to inferred types and configured rules.',
    defaultWeight: 20,
    color: '#0d9488',
  },
  {
    key: 'consistency',
    label: 'Consistency',
    description: 'Uniform whitespace, casing and category labels.',
    defaultWeight: 15,
    color: '#3b82f6',
  },
  {
    key: 'uniqueness',
    label: 'Uniqueness',
    description: 'Absence of exact duplicate records across all fields.',
    defaultWeight: 15,
    color: '#8b5cf6',
  },
  {
    key: 'accuracy_proxy',
    label: 'Accuracy proxy',
    description: 'Arithmetic and cross-field consistency indicators.',
    defaultWeight: 10,
    color: '#f59e0b',
  },
  {
    key: 'integrity',
    label: 'Integrity',
    description: 'Identifiers, date chronology and explicit key mappings.',
    defaultWeight: 15,
    color: '#14b8a6',
  },
];

export const DEFAULT_WEIGHTS: Record<DimensionMeta['key'], number> = {
  completeness: 25,
  validity: 20,
  consistency: 15,
  uniqueness: 15,
  accuracy_proxy: 10,
  integrity: 15,
};

export type RuleOp =
  | 'min'
  | 'max'
  | 'one_of'
  | 'before'
  | 'equals_product'
  | 'maps_to'
  | 'unique';

export const RULE_OPS: Array<{
  op: RuleOp;
  label: string;
  summary: string;
  needsValue?: 'number' | 'list' | 'map';
  needsOther?: boolean;
  needsFactor?: boolean;
}> = [
  { op: 'min', label: 'Minimum value', summary: 'Numeric column must be ≥ value', needsValue: 'number' },
  { op: 'max', label: 'Maximum value', summary: 'Numeric column must be ≤ value', needsValue: 'number' },
  { op: 'one_of', label: 'Allowed list', summary: 'Value must belong to a list of strings', needsValue: 'list' },
  { op: 'before', label: 'Chronology (before)', summary: 'Date column must occur before another date column', needsOther: true },
  { op: 'equals_product', label: 'Equals product', summary: 'Column must equal other × factor', needsOther: true, needsFactor: true },
  { op: 'maps_to', label: 'Lookup mapping', summary: 'Column value must map to a target column value', needsOther: true, needsValue: 'map' },
  { op: 'unique', label: 'Unique constraint', summary: 'Column values must be unique across rows' },
];

export const EXPORT_FORMATS = [
  {
    format: 'csv' as const,
    label: 'CSV Table',
    mime: 'text/csv',
    ext: 'csv',
    description: 'Spreadsheet-safe tabular export of working or original records.',
    supportsOriginal: true,
    supportsReadiness: false,
  },
  {
    format: 'xlsx' as const,
    label: 'Excel Workbook',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ext: 'xlsx',
    description: 'Formatted XLSX workbook with sanitized text cells.',
    supportsOriginal: true,
    supportsReadiness: false,
  },
  {
    format: 'json' as const,
    label: 'JSON Records',
    mime: 'application/json',
    ext: 'json',
    description: 'Machine-readable records with preserved scalar types.',
    supportsOriginal: true,
    supportsReadiness: false,
  },
  {
    format: 'report' as const,
    label: 'HTML Quality Report',
    mime: 'text/html',
    ext: 'html',
    description: 'Self-contained summary report from this exact revision with optional ML readiness.',
    supportsOriginal: false,
    supportsReadiness: true,
  },
  {
    format: 'issues' as const,
    label: 'Issues Evidence JSON',
    mime: 'application/json',
    ext: 'json',
    description: 'All detected observations, suspicions, evidence and candidates.',
    supportsOriginal: false,
    supportsReadiness: false,
  },
  {
    format: 'history' as const,
    label: 'Audit History JSON',
    mime: 'application/json',
    ext: 'json',
    description: 'Immutable revision log covering edits, settings, merges and restores.',
    supportsOriginal: false,
    supportsReadiness: false,
  },
];

export const MAX_BATCH_ACTIONS = 100;
