import type { components } from './generated';

export type Cell = string | number | boolean | null;
export type Task = components['schemas']['ReadinessRequest']['task'];

export type Health = components['schemas']['Health'];
export type Dataset = components['schemas']['Dataset'];
export type Row = components['schemas']['Row'];
export type Rows = components['schemas']['Rows'];
export type ColumnProfile = components['schemas']['Column'];
export type Quality = components['schemas']['Quality'];
export type ModelSummary = components['schemas']['Model'];
export type Rule = components['schemas']['Rule'];
export type Settings = components['schemas']['Settings'];
export type Analysis = components['schemas']['Analysis'];
export type Candidate = components['schemas']['Candidate'];
export type Issue = components['schemas']['Issue'];
export type Issues = components['schemas']['Issues'];
export type Action = components['schemas']['Action'];
export type Changes = components['schemas']['Changes'];
export type Configure = components['schemas']['Configure'];
export type Revision = components['schemas']['Revision'];
export type AuditEvent = components['schemas']['Event'];
export type ReadinessRequest = components['schemas']['ReadinessRequest'];
export type Readiness = components['schemas']['Readiness'];
export type Question = components['schemas']['Question'];
export type Answer = components['schemas']['Answer'];
export type ImportSource = components['schemas']['Import'];
export type SignupRequest = components['schemas']['SignupRequest'];
export type LoginRequest = components['schemas']['LoginRequest'];
export type AuthUser = components['schemas']['AuthUser'];
export type AuthSession = components['schemas']['AuthSession'];

export type ExportFormat = 'csv' | 'xlsx' | 'json' | 'report' | 'issues' | 'history';
