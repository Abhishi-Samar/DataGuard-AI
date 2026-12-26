import { AlertCircle, KeyRound, RefreshCw, ShieldAlert } from 'lucide-react';
import { ApiError } from '../../api/client';
import { Button } from './Button';

function labelForStatus(status?: number): { title: string; hint: string } {
  switch (status) {
    case 401:
      return {
        title: 'Authentication required (401)',
        hint: 'Provide a valid personal bearer token to access your datasets.',
      };
    case 404:
      return {
        title: 'Not found (404)',
        hint: 'This dataset or resource does not exist or belongs to another owner.',
      };
    case 409:
      return {
        title: 'Version conflict (409)',
        hint: 'A newer revision exists (e.g., from another tab). Refresh to review the latest state before reapplying.',
      };
    case 413:
      return {
        title: 'File too large (413)',
        hint: 'The upload exceeded the server byte budget (DG_MAX_BYTES).',
      };
    case 415:
      return {
        title: 'Unsupported media type (415)',
        hint: 'Upload a valid CSV, XLSX, JSON records, or Parquet file.',
      };
    case 422:
      return {
        title: 'Validation error (422)',
        hint: 'Check the submitted fields and try again.',
      };
    case 429:
      return {
        title: 'Rate limit exceeded (429)',
        hint: 'Too many requests sent recently. Wait a moment and retry.',
      };
    case 503:
      return {
        title: 'Service unavailable (503)',
        hint: 'The API or configured dependency (e.g. Groq or PostgreSQL) is currently unavailable.',
      };
    case 0:
      return {
        title: 'Cannot reach API server',
        hint: 'Verify the DataGuard backend is running at the configured VITE_API_BASE_URL.',
      };
    default:
      return {
        title: status ? `Request failed (${status})` : 'Unexpected error',
        hint: 'The server returned an error response.',
      };
  }
}

export function ErrorBanner({
  error,
  onRetry,
  onSignIn,
  compact = false,
}: {
  error: unknown;
  onRetry?: () => void;
  onSignIn?: () => void;
  compact?: boolean;
}) {
  const apiErr = error instanceof ApiError ? error : null;
  const status = apiErr?.status;
  const detail =
    apiErr?.detail ?? (error instanceof Error ? error.message : 'An unexpected error occurred.');
  const meta = labelForStatus(status);
  const Icon = status === 409 ? ShieldAlert : status === 401 ? KeyRound : AlertCircle;

  const isWarning = status === 409 || status === 429;
  const palette = isWarning
    ? 'border-amber-300 bg-amber-50/90 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100'
    : 'border-rose-300 bg-rose-50/90 text-rose-950 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-100';

  return (
    <div
      role="alert"
      className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border ${palette} ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 opacity-85" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{meta.title}</p>
          <p className="mt-0.5 text-xs opacity-90">{detail}</p>
          {!compact && <p className="mt-1 text-xs opacity-75">{meta.hint}</p>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {status === 401 && onSignIn && (
          <Button size="sm" variant="primary" onClick={onSignIn}>
            <KeyRound className="h-3.5 w-3.5" />
            Enter token
          </Button>
        )}
        {onRetry && (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            {status === 409 ? 'Reload latest' : 'Retry'}
          </Button>
        )}
      </div>
    </div>
  );
}
