import type {
  Analysis,
  Answer,
  AuditEvent,
  AuthSession,
  AuthUser,
  Changes,
  Configure,
  Dataset,
  ExportFormat,
  Health,
  Issues,
  LoginRequest,
  Question,
  Readiness,
  ReadinessRequest,
  Rows,
  SignupRequest,
  Task,
} from './types';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
).replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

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
      if (typeof data?.message === 'string') return data.message;
    } else {
      const text = await response.text();
      if (text) return text.slice(0, 300);
    }
  } catch {
    // Fall through to status text
  }
  return response.statusText || `HTTP ${response.status}`;
}

interface RequestOptions {
  method?: string;
  token?: string | null;
  body?: BodyInit | object | null;
  signal?: AbortSignal;
  isMultipart?: boolean;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', token, body, signal, isMultipart = false } = opts;
  const headers: Record<string, string> = {};

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  let payload: BodyInit | undefined;
  if (body instanceof FormData || isMultipart) {
    // Never set multipart Content-Type manually so browser appends boundary.
    payload = body as BodyInit;
  } else if (body !== undefined && body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: payload,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(0, `Network error contacting ${API_BASE_URL}. Confirm the backend is running and CORS allows this origin.`);
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(response.status, detail);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function buildQuery(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export const apiClient = {
  health(signal?: AbortSignal): Promise<Health> {
    return request<Health>('/health', { signal });
  },

  signup(body: SignupRequest): Promise<AuthSession> {
    return request<AuthSession>('/api/v1/auth/signup', { method: 'POST', body });
  },

  login(body: LoginRequest): Promise<AuthSession> {
    return request<AuthSession>('/api/v1/auth/login', { method: 'POST', body });
  },

  logout(token: string): Promise<void> {
    return request<void>('/api/v1/auth/logout', { method: 'POST', token });
  },

  me(token: string, signal?: AbortSignal): Promise<AuthUser> {
    return request<AuthUser>('/api/v1/auth/me', { token, signal });
  },

  listDatasets(token: string, signal?: AbortSignal): Promise<Dataset[]> {
    return request<Dataset[]>('/api/v1/datasets', { token, signal });
  },

  getDataset(token: string, id: string, signal?: AbortSignal): Promise<Dataset> {
    return request<Dataset>(`/api/v1/datasets/${encodeURIComponent(id)}`, { token, signal });
  },

  uploadDataset(token: string, file: File, sheet?: string): Promise<Dataset> {
    const form = new FormData();
    form.append('file', file);
    if (sheet && sheet.trim()) {
      form.append('sheet', sheet.trim());
    }
    return request<Dataset>('/api/v1/datasets', {
      method: 'POST',
      token,
      body: form,
      isMultipart: true,
    });
  },

  importPostgres(token: string, source: string): Promise<Dataset> {
    return request<Dataset>('/api/v1/datasets/postgres', {
      method: 'POST',
      token,
      body: { source },
    });
  },

  deleteDataset(token: string, id: string, version: number): Promise<void> {
    return request<void>(
      `/api/v1/datasets/${encodeURIComponent(id)}${buildQuery({ version })}`,
      { method: 'DELETE', token }
    );
  },

  getRows(
    token: string,
    id: string,
    params: {
      offset?: number;
      limit?: number;
      q?: string;
      sort?: string | null;
      desc?: boolean;
      column?: string | null;
      original?: boolean;
    },
    signal?: AbortSignal
  ): Promise<Rows> {
    return request<Rows>(
      `/api/v1/datasets/${encodeURIComponent(id)}/rows${buildQuery(params)}`,
      { token, signal }
    );
  },

  getAnalysis(token: string, id: string, signal?: AbortSignal): Promise<Analysis> {
    return request<Analysis>(`/api/v1/datasets/${encodeURIComponent(id)}/analysis`, {
      token,
      signal,
    });
  },

  getIssues(
    token: string,
    id: string,
    params: {
      offset?: number;
      limit?: number;
      category?: string | null;
      severity?: string | null;
      row_id?: number | null;
      include_rejected?: boolean;
    },
    signal?: AbortSignal
  ): Promise<Issues> {
    return request<Issues>(
      `/api/v1/datasets/${encodeURIComponent(id)}/issues${buildQuery(params)}`,
      { token, signal }
    );
  },

  configureSettings(token: string, id: string, body: Configure): Promise<Dataset> {
    return request<Dataset>(`/api/v1/datasets/${encodeURIComponent(id)}/settings`, {
      method: 'PUT',
      token,
      body,
    });
  },

  applyChanges(token: string, id: string, body: Changes): Promise<Dataset> {
    return request<Dataset>(`/api/v1/datasets/${encodeURIComponent(id)}/changes`, {
      method: 'POST',
      token,
      body,
    });
  },

  moveHistory(
    token: string,
    id: string,
    operation: 'undo' | 'redo' | 'restore',
    version: number
  ): Promise<Dataset> {
    return request<Dataset>(`/api/v1/datasets/${encodeURIComponent(id)}/history/${operation}`, {
      method: 'POST',
      token,
      body: { version },
    });
  },

  getHistory(token: string, id: string, signal?: AbortSignal): Promise<AuditEvent[]> {
    return request<AuditEvent[]>(`/api/v1/datasets/${encodeURIComponent(id)}/history`, {
      token,
      signal,
    });
  },

  getReadiness(
    token: string,
    id: string,
    body: ReadinessRequest,
    signal?: AbortSignal
  ): Promise<Readiness> {
    return request<Readiness>(`/api/v1/datasets/${encodeURIComponent(id)}/readiness`, {
      method: 'POST',
      token,
      body,
      signal,
    });
  },

  askAssistant(
    token: string,
    id: string,
    body: Question,
    signal?: AbortSignal
  ): Promise<Answer> {
    return request<Answer>(`/api/v1/datasets/${encodeURIComponent(id)}/assistant`, {
      method: 'POST',
      token,
      body,
      signal,
    });
  },

  async downloadExport(
    token: string,
    id: string,
    params: {
      format: ExportFormat;
      original?: boolean;
      target?: string | null;
      task?: Task;
    },
    fallbackFilename: string
  ): Promise<{ filename: string; bytes: number }> {
    const qs = buildQuery({
      format: params.format,
      original: params.original,
      target: params.target,
      task: params.target ? params.task : undefined,
    });
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/api/v1/datasets/${encodeURIComponent(id)}/export${qs}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      throw new ApiError(0, `Network error downloading export from ${API_BASE_URL}.`);
    }
    if (!response.ok) {
      const detail = await parseErrorDetail(response);
      throw new ApiError(response.status, detail);
    }
    const disposition = response.headers.get('content-disposition') || '';
    const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";\r\n]+)"?/i);
    const filename = match ? decodeURIComponent(match[1]) : fallbackFilename;
    const blob = await response.blob();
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
  },
};
