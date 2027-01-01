import { API_BASE_URL, ApiError, downloadSignal } from './client';
import type {
  V2Approval,
  V2Copy,
  V2DatasetSummary,
  V2Definition,
  V2Explanation,
  V2Explore,
  V2Feedback,
  V2FeedbackIn,
  V2Group,
  V2GroupEdit,
  V2GroupSpec,
  V2Job,
  V2JobState,
  V2Page,
  V2Pipeline,
  V2PipelineEdit,
  V2Record,
  V2Run,
  V2Schedule,
  V2ScheduleSpec,
} from './types-v2';

// Prepend /api/v2 exactly once regardless of trailing slash or existing suffix.
const V2_PREFIX = `${API_BASE_URL.replace(/\/api\/v[12]\/?$/, '')}/api/v2`;

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await response.json();
      if (typeof data?.detail === 'string') return data.detail;
      if (Array.isArray(data?.detail)) {
        return data.detail
          .map((item: { loc?: Array<string | number>; msg?: string }) =>
            `${item.loc?.slice(1).join('.') || 'field'}: ${item.msg || 'invalid'}`
          )
          .join('; ');
      }
    } else {
      const text = await response.text();
      if (text) return text.slice(0, 300);
    }
  } catch {
    // Fall through
  }
  return response.statusText || `HTTP ${response.status}`;
}

interface V2RequestOptions {
  method?: string;
  token: string;
  body?: object | null;
  signal?: AbortSignal;
}

async function requestV2<T>(path: string, opts: V2RequestOptions): Promise<T> {
  const { method = 'GET', token, body, signal } = opts;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  let payload: string | undefined;
  if (body !== undefined && body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(`${V2_PREFIX}${path}`, {
      method,
      headers,
      body: payload,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, `Network error contacting ${V2_PREFIX}. Confirm the backend is running.`);
  }
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function buildQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

async function downloadV2(
  token: string,
  path: string,
  fallbackFilename: string,
  signal?: AbortSignal
): Promise<{ filename: string; bytes: number }> {
  let response: Response;
  signal = downloadSignal(signal);
  try {
    response = await fetch(`${V2_PREFIX}${path}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, `Network error downloading from ${V2_PREFIX}.`);
  }
  if (!response.ok) {
    throw new ApiError(response.status, await parseErrorDetail(response));
  }
  const cd = response.headers.get('content-disposition') || '';
  const match = cd.match(/filename\*?=(?:UTF-8''|")?([^";\r\n]+)"?/i);
  const filename = match ? decodeURIComponent(match[1]) : fallbackFilename;
  const blob = await response.blob();
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { filename, bytes: blob.size };
}

export const apiV2 = {
  // Feature 1: Relationship Groups
  listGroups(token: string, offset = 0, limit = 25, signal?: AbortSignal) {
    return requestV2<V2Page<V2Group>>(`/groups${buildQuery({ offset, limit })}`, { token, signal });
  },
  getGroup(token: string, id: string, signal?: AbortSignal) {
    return requestV2<V2Group>(`/groups/${encodeURIComponent(id)}`, { token, signal });
  },
  createGroup(token: string, body: V2GroupSpec) {
    return requestV2<V2Group>('/groups', { method: 'POST', token, body });
  },
  updateGroup(token: string, id: string, body: V2GroupEdit) {
    return requestV2<V2Group>(`/groups/${encodeURIComponent(id)}`, { method: 'PUT', token, body });
  },
  deleteGroup(token: string, id: string, version: number) {
    return requestV2<void>(`/groups/${encodeURIComponent(id)}${buildQuery({ version })}`, {
      method: 'DELETE',
      token,
    });
  },
  analyzeGroup(token: string, id: string, version: number) {
    return requestV2<V2Job>(`/groups/${encodeURIComponent(id)}/analyze`, {
      method: 'POST',
      token,
      body: { version },
    });
  },

  // Feature 2: Templates, Pipelines, Schedules
  listTemplates(token: string, signal?: AbortSignal) {
    return requestV2<V2Definition[]>('/templates', { token, signal });
  },
  listPipelines(token: string, offset = 0, limit = 25, signal?: AbortSignal) {
    return requestV2<V2Page<V2Pipeline>>(`/pipelines${buildQuery({ offset, limit })}`, {
      token,
      signal,
    });
  },
  getPipeline(token: string, id: string, version?: number, signal?: AbortSignal) {
    return requestV2<V2Pipeline>(
      `/pipelines/${encodeURIComponent(id)}${buildQuery({ version })}`,
      { token, signal }
    );
  },
  createPipeline(token: string, body: V2Definition) {
    return requestV2<V2Pipeline>('/pipelines', { method: 'POST', token, body });
  },
  updatePipeline(token: string, id: string, body: V2PipelineEdit) {
    return requestV2<V2Pipeline>(`/pipelines/${encodeURIComponent(id)}`, {
      method: 'PUT',
      token,
      body,
    });
  },
  duplicatePipeline(token: string, id: string, body: V2Copy) {
    return requestV2<V2Pipeline>(`/pipelines/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
      token,
      body,
    });
  },
  deletePipeline(token: string, id: string, version: number) {
    return requestV2<void>(`/pipelines/${encodeURIComponent(id)}${buildQuery({ version })}`, {
      method: 'DELETE',
      token,
    });
  },
  previewPipeline(token: string, id: string, body: V2Run) {
    return requestV2<V2Job>(`/pipelines/${encodeURIComponent(id)}/preview`, {
      method: 'POST',
      token,
      body,
    });
  },
  downloadRecipe(
    token: string,
    id: string,
    version: number,
    format: 'json' | 'python',
    fallbackFilename: string,
    signal?: AbortSignal
  ) {
    return downloadV2(
      token,
      `/pipelines/${encodeURIComponent(id)}/export${buildQuery({ version, format })}`,
      fallbackFilename,
      signal
    );
  },
  createSchedule(token: string, id: string, body: V2ScheduleSpec) {
    return requestV2<V2Schedule>(`/pipelines/${encodeURIComponent(id)}/schedules`, {
      method: 'POST',
      token,
      body,
    });
  },
  listSchedules(token: string, offset = 0, limit = 25, signal?: AbortSignal) {
    return requestV2<V2Page<V2Schedule>>(`/schedules${buildQuery({ offset, limit })}`, {
      token,
      signal,
    });
  },
  deleteSchedule(token: string, id: string, version: number) {
    return requestV2<void>(`/schedules/${encodeURIComponent(id)}${buildQuery({ version })}`, {
      method: 'DELETE',
      token,
    });
  },

  // Feature 3: Explainability & Feedback
  getExplanation(token: string, datasetId: string, issueId: string, version: number, signal?: AbortSignal) {
    return requestV2<V2Explanation>(
      `/datasets/${encodeURIComponent(datasetId)}/issues/${encodeURIComponent(issueId)}/explanation${buildQuery({ version })}`,
      { token, signal }
    );
  },
  putFeedback(token: string, datasetId: string, issueId: string, body: V2FeedbackIn) {
    return requestV2<V2Feedback>(
      `/datasets/${encodeURIComponent(datasetId)}/issues/${encodeURIComponent(issueId)}/feedback`,
      { method: 'PUT', token, body }
    );
  },

  // Feature 4: Natural Language Exploration
  submitExploration(token: string, body: V2Explore) {
    return requestV2<V2Job>('/explorations', { method: 'POST', token, body });
  },

  // Shared Async Jobs
  listJobs(
    token: string,
    params: { offset?: number; limit?: number; pipeline_id?: string | null; state?: V2JobState | null },
    signal?: AbortSignal
  ) {
    return requestV2<V2Page<V2Job>>(`/jobs${buildQuery(params)}`, { token, signal });
  },
  getJob(token: string, id: string, signal?: AbortSignal) {
    return requestV2<V2Job>(`/jobs/${encodeURIComponent(id)}`, { token, signal });
  },
  getJobRows(token: string, id: string, offset = 0, limit = 25, signal?: AbortSignal) {
    return requestV2<V2Page<V2Record>>(
      `/jobs/${encodeURIComponent(id)}/rows${buildQuery({ offset, limit })}`,
      { token, signal }
    );
  },
  cancelJob(token: string, id: string, version: number) {
    return requestV2<V2Job>(`/jobs/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      token,
      body: { version },
    });
  },
  retryJob(token: string, id: string, version: number) {
    return requestV2<V2Job>(`/jobs/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
      token,
      body: { version },
    });
  },
  approveJob(token: string, id: string, body: V2Approval) {
    return requestV2<V2DatasetSummary>(`/jobs/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      token,
      body,
    });
  },
  downloadJobResult(
    token: string,
    id: string,
    format: 'csv' | 'json',
    fallbackFilename: string,
    signal?: AbortSignal
  ) {
    return downloadV2(
      token,
      `/jobs/${encodeURIComponent(id)}/export${buildQuery({ format })}`,
      fallbackFilename,
      signal
    );
  },
};
