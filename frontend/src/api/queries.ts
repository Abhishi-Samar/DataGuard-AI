import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, ApiError } from './client';
import { useAuth } from '../context/AuthContext';
import type { Changes, Configure, Dataset, Question, ReadinessRequest, Task } from './types';

function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) {
    if ([400, 401, 404, 409, 413, 415, 422, 429].includes(error.status)) {
      return false;
    }
  }
  return failureCount < 1;
}

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => apiClient.health(signal),
    retry: false,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
}

export function useDatasets() {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['datasets', sessionEpoch],
    queryFn: ({ signal }) => apiClient.listDatasets(token!, signal),
    enabled: Boolean(token),
    retry: shouldRetry,
    staleTime: 10_000,
  });
}

export function useDataset(datasetId: string | undefined) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['dataset', sessionEpoch, datasetId],
    queryFn: ({ signal }) => apiClient.getDataset(token!, datasetId!, signal),
    enabled: Boolean(token && datasetId),
    retry: shouldRetry,
    staleTime: 5_000,
  });
}

export function useAnalysis(datasetId: string | undefined, version: number | undefined) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['analysis', sessionEpoch, datasetId, version],
    queryFn: ({ signal }) => apiClient.getAnalysis(token!, datasetId!, signal),
    enabled: Boolean(token && datasetId && version !== undefined),
    retry: shouldRetry,
    staleTime: 10_000,
  });
}

export function useRows(
  datasetId: string | undefined,
  version: number | undefined,
  params: {
    offset: number;
    limit: number;
    q?: string;
    sort?: string | null;
    desc?: boolean;
    column?: string | null;
    original?: boolean;
  }
) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['rows', sessionEpoch, datasetId, version, params],
    queryFn: ({ signal }) => apiClient.getRows(token!, datasetId!, params, signal),
    enabled: Boolean(token && datasetId && version !== undefined),
    retry: shouldRetry,
    placeholderData: (prev) => (prev && prev.version === version ? prev : undefined),
  });
}

export function useIssues(
  datasetId: string | undefined,
  version: number | undefined,
  params: {
    offset: number;
    limit: number;
    category?: string | null;
    severity?: string | null;
    row_id?: number | null;
    include_rejected?: boolean;
  }
) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['issues', sessionEpoch, datasetId, version, params],
    queryFn: ({ signal }) => apiClient.getIssues(token!, datasetId!, params, signal),
    enabled: Boolean(token && datasetId && version !== undefined),
    retry: shouldRetry,
  });
}

export function useHistory(datasetId: string | undefined, version: number | undefined) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['history', sessionEpoch, datasetId, version],
    queryFn: ({ signal }) => apiClient.getHistory(token!, datasetId!, signal),
    enabled: Boolean(token && datasetId && version !== undefined),
    retry: shouldRetry,
  });
}

export function useReadiness(
  datasetId: string | undefined,
  version: number | undefined,
  request: ReadinessRequest | null
) {
  const { token, sessionEpoch } = useAuth();
  return useQuery({
    queryKey: ['readiness', sessionEpoch, datasetId, version, request?.task, request?.target],
    queryFn: ({ signal }) => apiClient.getReadiness(token!, datasetId!, request!, signal),
    enabled: Boolean(token && datasetId && version !== undefined && request?.target),
    retry: shouldRetry,
    staleTime: 30_000,
  });
}

export function useInvalidateDataset() {
  const qc = useQueryClient();
  const { sessionEpoch } = useAuth();
  return (id: string, nextDataset?: Dataset) => {
    if (nextDataset) {
      qc.setQueryData(['dataset', sessionEpoch, id], nextDataset);
    }
    void qc.invalidateQueries({ queryKey: ['datasets', sessionEpoch] });
    void qc.invalidateQueries({ queryKey: ['dataset', sessionEpoch, id] });
    void qc.invalidateQueries({ queryKey: ['analysis', sessionEpoch, id] });
    void qc.invalidateQueries({ queryKey: ['rows', sessionEpoch, id] });
    void qc.invalidateQueries({ queryKey: ['issues', sessionEpoch, id] });
    void qc.invalidateQueries({ queryKey: ['history', sessionEpoch, id] });
    void qc.invalidateQueries({ queryKey: ['readiness', sessionEpoch, id] });
  };
}

export function useUploadDataset() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, sheet }: { file: File; sheet?: string }) =>
      apiClient.uploadDataset(token!, file, sheet),
    onSuccess: (dataset) => {
      qc.setQueryData(['dataset', sessionEpoch, dataset.id], dataset);
      void qc.invalidateQueries({ queryKey: ['datasets', sessionEpoch] });
    },
  });
}

export function useImportPostgres() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (source: string) => apiClient.importPostgres(token!, source),
    onSuccess: (dataset) => {
      qc.setQueryData(['dataset', sessionEpoch, dataset.id], dataset);
      void qc.invalidateQueries({ queryKey: ['datasets', sessionEpoch] });
    },
  });
}

export function useDeleteDataset() {
  const { token, sessionEpoch } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      apiClient.deleteDataset(token!, id, version),
    onSuccess: (_, { id }) => {
      qc.removeQueries({ queryKey: ['v2', sessionEpoch] });
      qc.removeQueries({ queryKey: ['dataset', sessionEpoch, id] });
      qc.removeQueries({ queryKey: ['analysis', sessionEpoch, id] });
      qc.removeQueries({ queryKey: ['rows', sessionEpoch, id] });
      qc.removeQueries({ queryKey: ['issues', sessionEpoch, id] });
      qc.removeQueries({ queryKey: ['history', sessionEpoch, id] });
      qc.removeQueries({ queryKey: ['readiness', sessionEpoch, id] });
      void qc.invalidateQueries({ queryKey: ['datasets', sessionEpoch] });
    },
  });
}

export function useApplyChanges(datasetId: string) {
  const { token } = useAuth();
  const invalidate = useInvalidateDataset();
  return useMutation({
    mutationFn: (body: Changes) => apiClient.applyChanges(token!, datasetId, body),
    onSuccess: (next) => invalidate(datasetId, next),
  });
}

export function useConfigureSettings(datasetId: string) {
  const { token } = useAuth();
  const invalidate = useInvalidateDataset();
  return useMutation({
    mutationFn: (body: Configure) => apiClient.configureSettings(token!, datasetId, body),
    onSuccess: (next) => invalidate(datasetId, next),
  });
}

export function useMoveHistory(datasetId: string) {
  const { token } = useAuth();
  const invalidate = useInvalidateDataset();
  return useMutation({
    mutationFn: ({
      operation,
      version,
    }: {
      operation: 'undo' | 'redo' | 'restore';
      version: number;
    }) => apiClient.moveHistory(token!, datasetId, operation, version),
    onSuccess: (next) => invalidate(datasetId, next),
  });
}

export function useAskAssistant(datasetId: string) {
  const { token } = useAuth();
  return useMutation({
    mutationFn: (body: Question) => apiClient.askAssistant(token!, datasetId, body),
  });
}

export function useExportDownload(datasetId: string) {
  const { token } = useAuth();
  return useMutation({
    mutationFn: (params: {
      format: 'csv' | 'xlsx' | 'json' | 'report' | 'issues' | 'history';
      original?: boolean;
      target?: string | null;
      task?: Task;
      fallbackFilename: string;
    }) =>
      apiClient.downloadExport(
        token!,
        datasetId,
        {
          format: params.format,
          original: params.original,
          target: params.target,
          task: params.task,
        },
        params.fallbackFilename
      ),
  });
}
