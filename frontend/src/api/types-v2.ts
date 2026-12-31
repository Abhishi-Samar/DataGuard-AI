import type { components } from './generated-v2';

export type V2Ref = components['schemas']['Ref'];
export type V2Pair = components['schemas']['Pair'];
export type V2Link = components['schemas']['Link'];
export type V2GroupSpec = components['schemas']['GroupSpec'];
export type V2Group = components['schemas']['Group'];
export type V2GroupEdit = components['schemas']['GroupEdit'];
export type V2SuggestedKey = components['schemas']['SuggestedKey'];
export type V2Mapping = components['schemas']['Mapping'];
export type V2Edge = components['schemas']['Edge'];
export type V2GroupReport = components['schemas']['GroupReport'];

export type V2Predicate = components['schemas']['Predicate'];
export type V2Step = components['schemas']['Definition']['steps'][number];
export type V2StepOp = V2Step['op'];
export type V2Definition = components['schemas']['Definition'];
export type V2Pipeline = components['schemas']['Pipeline'];
export type V2PipelineEdit = components['schemas']['PipelineEdit'];
export type V2Copy = components['schemas']['Copy'];
export type V2Run = components['schemas']['Run'];
export type V2ScheduleSpec = components['schemas']['ScheduleSpec'];
export type V2Schedule = components['schemas']['Schedule'];
export type V2Approval = components['schemas']['Approval'];
export type V2StepResult = components['schemas']['StepResult'];
export type V2PipelineReport = components['schemas']['PipelineReport'];

export type V2FeedbackIn = components['schemas']['FeedbackIn'];
export type V2Feedback = components['schemas']['Feedback'];
export type V2DetectorEvidence = components['schemas']['DetectorEvidence'];
export type V2Option = components['schemas']['Option'];
export type V2Explanation = components['schemas']['Explanation'];

export type V2Plan = components['schemas']['Plan'];
export type V2Explore = components['schemas']['Explore'];
export type V2Chart = components['schemas']['Chart'];
export type V2Answer = components['schemas']['Answer'];
export type V2Record = components['schemas']['Record'];
export type V2Log = components['schemas']['Log'];
export type V2JobState = components['schemas']['Job']['state'];
export type V2JobKind = components['schemas']['Job']['kind'];
export type V2Job = components['schemas']['Job'];

export type V2DatasetSummary = components['schemas']['Dataset'];

export interface V2Page<T> {
  items: T[];
  offset: number;
  limit: number;
  total: number;
}

export const TERMINAL_JOB_STATES: ReadonlySet<V2JobState> = new Set([
  'succeeded',
  'failed',
  'cancelled',
]);

export const ACTIVE_JOB_STATES: ReadonlySet<V2JobState> = new Set([
  'queued',
  'running',
  'cancelling',
]);
