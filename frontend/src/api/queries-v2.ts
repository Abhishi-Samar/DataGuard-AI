import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from './client';
import { apiV2 } from './client-v2';
import { useAuth } from '../context/AuthContext';
import {
  ACTIVE_JOB_STATES,
  type V2Approval,
  type V2Copy,
  type V2Definition,
  type V2Explore,
  type V2FeedbackIn,
  type V2GroupEdit,
  type V2GroupSpec,
  type V2Job,
  type V2JobState,
  type V2PipelineEdit,
  type V2Run,
  type V2ScheduleSpec,
} from './types-v2';

function shouldRetryV2(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) {
    if ([400, 401, 404, 409, 413, 415, 422, 429].includes(error.status)) return false;
  }
  return failureCount < 1;
}

export function useV2Availability() {
  const { token, sessionEpoch } = useAuth();
  const q = useQuery({
    queryKey: ['v2', sessionEpoch, 'availability'],
    queryFn: async ({ signal }) => {
      try {
        await apiV2.listGroups(token!, 0, 1, signal);
        return 'available' as const;
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          return 'unavailable' as const;
        }
        throw err;
      }
    },
    enabled: Boolean(token),
    retry: false,
    staleTime: 60_000,
  });

  if (!token) return 'unauthenticated' as const;
  if (q.isLoading) return 'checking' as const;
  if (q.data === 'available') return 'available' as const;
  if (q.data === 'unavailable') return 'unavailable' as const;
  return 'error' as const;
}

// ---------- Feature 1: Groups ----------
export function useV2Groups(offset = 0, limit = 25) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'groups', offset, limit],
    queryFn: ({ signal }) => apiV2.listGroups(token!, offset, limit, signal),
    enabled: Boolean(token),
    retry: shouldRetryV2,
  });
}

export function useV2Group(id: string | undefined) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'group', id],
    queryFn: ({ signal }) => apiV2.getGroup(token!, id!, signal),
    enabled: Boolean(token && id),
    retry: shouldRetryV2,
  });
}

export function useCreateV2Group() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: V2GroupSpec) => apiV2.createGroup(token!, body),
    onSuccess: (group) => {
      qc.setQueryData(['v2', sessionEpoch, 'group', group.id], group);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'groups'] });
    },
  });
}

export function useUpdateV2Group() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: V2GroupEdit }) =>
      apiV2.updateGroup(token!, id, body),
    onSuccess: (group) => {
      qc.setQueryData(['v2', sessionEpoch, 'group', group.id], group);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'groups'] });
    },
  });
}

export function useDeleteV2Group() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiV2.deleteGroup(token!, id, version),
    onSuccess: (_, { id }) => {
      qc.removeQueries({ queryKey: ['v2', sessionEpoch, 'group', id] });
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'groups'] });
    },
  });
}

export function useAnalyzeV2Group() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiV2.analyzeGroup(token!, id, version),
    onSuccess: (job) => {
      qc.setQueryData(['v2', sessionEpoch, 'job', job.id], job);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'jobs'] });
    },
  });
}

// ---------- Feature 2: Pipelines, Templates, Schedules ----------
export function useV2Templates() {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'templates'],
    queryFn: ({ signal }) => apiV2.listTemplates(token!, signal),
    enabled: Boolean(token),
    retry: shouldRetryV2,
    staleTime: 60_000,
  });
}

export function useV2Pipelines(offset = 0, limit = 25) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'pipelines', offset, limit],
    queryFn: ({ signal }) => apiV2.listPipelines(token!, offset, limit, signal),
    enabled: Boolean(token),
    retry: shouldRetryV2,
  });
}

export function useV2Pipeline(id: string | undefined, version?: number) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'pipeline', id, version ?? 'latest'],
    queryFn: ({ signal }) => apiV2.getPipeline(token!, id!, version, signal),
    enabled: Boolean(token && id),
    retry: shouldRetryV2,
  });
}

export function useCreateV2Pipeline() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: V2Definition) => apiV2.createPipeline(token!, body),
    onSuccess: (p) => {
      qc.setQueryData(['v2', sessionEpoch, 'pipeline', p.id, 'latest'], p);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'pipelines'] });
    },
  });
}

export function useUpdateV2Pipeline() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: V2PipelineEdit }) =>
      apiV2.updatePipeline(token!, id, body),
    onSuccess: (p) => {
      qc.setQueryData(['v2', sessionEpoch, 'pipeline', p.id, 'latest'], p);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'pipelines'] });
    },
  });
}

export function useDuplicateV2Pipeline() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: V2Copy }) =>
      apiV2.duplicatePipeline(token!, id, body),
    onSuccess: (p) => {
      qc.setQueryData(['v2', sessionEpoch, 'pipeline', p.id, 'latest'], p);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'pipelines'] });
    },
  });
}

export function useDeleteV2Pipeline() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiV2.deletePipeline(token!, id, version),
    onSuccess: (_, { id }) => {
      qc.removeQueries({ queryKey: ['v2', sessionEpoch, 'pipeline', id] });
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'pipelines'] });
    },
  });
}

export function usePreviewV2Pipeline() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: V2Run }) =>
      apiV2.previewPipeline(token!, id, body),
    onSuccess: (job) => {
      qc.setQueryData(['v2', sessionEpoch, 'job', job.id], job);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'jobs'] });
    },
  });
}

export function useV2Schedules(offset = 0, limit = 25) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'schedules', offset, limit],
    queryFn: ({ signal }) => apiV2.listSchedules(token!, offset, limit, signal),
    enabled: Boolean(token),
    retry: shouldRetryV2,
  });
}

export function useCreateV2Schedule() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: V2ScheduleSpec }) =>
      apiV2.createSchedule(token!, id, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'schedules'] }),
  });
}

export function useDeleteV2Schedule() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiV2.deleteSchedule(token!, id, version),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'schedules'] }),
  });
}

// ---------- Feature 3: Explainability & Feedback ----------
export function useV2Explanation(
  datasetId: string | undefined,
  issueId: string | undefined,
  version: number | undefined
) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'explanation', datasetId, issueId, version],
    queryFn: ({ signal }) => apiV2.getExplanation(token!, datasetId!, issueId!, version!, signal),
    enabled: Boolean(token && datasetId && issueId && version !== undefined),
    retry: shouldRetryV2,
    staleTime: 15_000,
  });
}

export function usePutV2Feedback(datasetId: string, issueId: string, version: number) {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: V2FeedbackIn) => apiV2.putFeedback(token!, datasetId, issueId, body),
    onSuccess: (feedback) => {
      qc.setQueryData(
        ['v2', sessionEpoch, 'explanation', datasetId, issueId, version],
        (prev: Record<string, unknown> | undefined) =>
          prev ? { ...prev, feedback } : prev
      );
      void qc.invalidateQueries({
        queryKey: ['v2', sessionEpoch, 'explanation', datasetId, issueId, version],
      });
    },
  });
}

// ---------- Feature 4: Explorations ----------
export function useSubmitV2Exploration() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: V2Explore) => apiV2.submitExploration(token!, body),
    onSuccess: (job) => {
      qc.setQueryData(['v2', sessionEpoch, 'job', job.id], job);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'jobs'] });
    },
  });
}

// ---------- Shared Async Jobs with Polling ----------
export function useV2Jobs(params: {
  offset?: number;
  limit?: number;
  pipeline_id?: string | null;
  state?: V2JobState | null;
}) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'jobs', params],
    queryFn: ({ signal }) => apiV2.listJobs(token!, params, signal),
    enabled: Boolean(token),
    retry: shouldRetryV2,
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? [];
      return items.some((j) => ACTIVE_JOB_STATES.has(j.state)) ? 3000 : false;
    },
  });
}

export function useV2Job(jobId: string | undefined | null) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'job', jobId],
    queryFn: ({ signal }) => apiV2.getJob(token!, jobId!, signal),
    enabled: Boolean(token && jobId),
    retry: shouldRetryV2,
    refetchInterval: (query) => {
      const job = query.state.data as V2Job | undefined;
      if (query.state.status === 'error') return false;
      if (!job) return 2500;
      return ACTIVE_JOB_STATES.has(job.state) ? 2500 : false;
    },
  });
}

export function useV2JobRows(jobId: string | undefined | null, enabled: boolean, offset = 0, limit = 25) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['v2', sessionEpoch, 'job-rows', jobId, offset, limit],
    queryFn: ({ signal }) => apiV2.getJobRows(token!, jobId!, offset, limit, signal),
    enabled: Boolean(token && jobId && enabled),
    retry: shouldRetryV2,
  });
}

export function useCancelV2Job() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiV2.cancelJob(token!, id, version),
    onSuccess: (job) => {
      qc.setQueryData(['v2', sessionEpoch, 'job', job.id], job);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'jobs'] });
    },
  });
}

export function useRetryV2Job() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiV2.retryJob(token!, id, version),
    onSuccess: (job) => {
      qc.setQueryData(['v2', sessionEpoch, 'job', job.id], job);
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'jobs'] });
    },
  });
}

export function useApproveV2Job() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: V2Approval }) =>
      apiV2.approveJob(token!, id, body),
    onSuccess: (derived) => {
      qc.setQueryData(['dataset', sessionEpoch, derived.id], derived);
      void qc.invalidateQueries({ queryKey: ['datasets', sessionEpoch] });
      void qc.invalidateQueries({ queryKey: ['v2', sessionEpoch, 'jobs'] });
    },
  });
}
