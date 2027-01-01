import { useDialogFocus } from '../lib/useDialogFocus';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL, ApiError, apiClient } from '../api/client';
import { Button } from './ui/Button';

export function TokenGateModal() {
  const { tokenGateOpen, closeTokenGate, setToken, token } = useAuth();
  const [value, setValue] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!tokenGateOpen) return;
    setValue(token ?? '');
    setError(null);
    window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTokenGate();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tokenGateOpen, closeTokenGate, token]);

  const dialogRef = useDialogFocus(tokenGateOpen);
  if (!tokenGateOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = value.trim();
    if (!cleaned) {
      setError('Enter your personal bearer token.');
      return;
    }
    setChecking(true);
    setError(null);
    try {
      // Verify token against owner-scoped dataset list without persisting anywhere.
      await apiClient.listDatasets(cleaned);
      setToken(cleaned);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError('Token rejected by the server (401). Check your personal credential.');
      } else if (err instanceof ApiError && err.status === 0) {
        // Still allow saving token in memory if backend is currently offline so user can retry later.
        setError(`${err.detail} You can also store it in memory and retry once online.`);
        setChecking(false);
        return;
      } else {
        setError(err instanceof Error ? err.message : 'Unable to verify token.');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="token-gate-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeTokenGate();
      }}
    >
      <div className="animate-fade-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-navy-600 dark:bg-navy-800">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="token-gate-title"
                className="text-base font-semibold text-slate-900 dark:text-white"
              >
                Connect personal token
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                API: <span className="font-mono">{API_BASE_URL}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeTokenGate}
            aria-label="Close token dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-navy-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="dg-bearer-input"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Personal Bearer Token
            </label>
            <div className="relative">
              <input
                ref={inputRef}
                id="dg-bearer-input"
                type={show ? 'text' : 'password'}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste your opaque owner token"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-10 pl-3.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                aria-label={show ? 'Hide token' : 'Show token'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-teal-200/80 bg-teal-50/70 p-3 text-xs text-teal-900 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
            <p>
              Kept strictly in browser memory for this session. Never written to{' '}
              <code className="font-mono">localStorage</code>, cookies, or build bundles.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {error?.includes('Network error') && value.trim() ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setToken(value.trim())}
              >
                Use in memory anyway
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <Lock className="h-3 w-3" /> Owner-isolated
              </span>
            )}
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={closeTokenGate}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={checking}>
                Verify & connect
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
