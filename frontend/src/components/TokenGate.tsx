import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useAuth, type AuthModalMode } from '../context/AuthContext';
import { API_BASE_URL, ApiError, apiClient } from '../api/client';
import { Button } from './ui/Button';
import { BrandMark } from './Layout';

export function TokenGateModal() {
  const { tokenGateOpen, authMode, closeTokenGate, setSession, setToken } = useAuth();
  const [mode, setMode] = useState<AuthModalMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!tokenGateOpen) return;
    setMode(authMode);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    window.setTimeout(() => firstInputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTokenGate();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tokenGateOpen, authMode, closeTokenGate]);

  if (!tokenGateOpen) return null;

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    setError(null);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await apiClient.login({ email: email.trim(), password });
      setSession(session.token, session.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Enter your full name.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await apiClient.signup({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      setSession(session.token, session.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToken = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = apiToken.trim();
    if (!cleaned) {
      setError('Enter your personal API token.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const me = await apiClient.me(cleaned);
      setToken(cleaned, me);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        // Backward compatibility with servers without /auth/me
        try {
          await apiClient.listDatasets(cleaned);
          setToken(cleaned, null);
          return;
        } catch (fallbackErr) {
          setError(fallbackErr instanceof Error ? fallbackErr.message : 'Token rejected.');
          return;
        }
      }
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Token rejected by the server (401).'
          : err instanceof Error
            ? err.message
            : 'Unable to verify token.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeTokenGate();
      }}
    >
      <div className="animate-fade-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-navy-600 dark:bg-navy-800">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandMark />
            <div>
              <h2
                id="auth-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-white"
              >
                {mode === 'signup'
                  ? 'Create your DataGuard account'
                  : mode === 'token'
                    ? 'Connect personal API token'
                    : 'Sign in to DataGuard AI'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                API: <span className="font-mono">{API_BASE_URL}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeTokenGate}
            aria-label="Close sign in dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-navy-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode switcher */}
        {mode !== 'token' && (
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mt-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-navy-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-navy-750 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => switchMode('signup')}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-navy-750 dark:text-white'
                  : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Sign up
            </button>
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="dg-login-email" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email
              </label>
              <input
                ref={firstInputRef}
                id="dg-login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="dg-login-password" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Password
              </label>
              <div className="relative">
                <input
                  id="dg-login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-10 pl-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                {error}
              </div>
            )}

            <Button type="submit" variant="primary" className="w-full" loading={submitting}>
              <LogIn className="h-4 w-4" />
              Sign in
            </Button>
          </form>
        )}

        {mode === 'signup' && (
          <form onSubmit={handleSignup} className="mt-4 space-y-3">
            <div>
              <label htmlFor="dg-signup-name" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full name
              </label>
              <input
                ref={firstInputRef}
                id="dg-signup-name"
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Anita Sharma"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="dg-signup-email" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email
              </label>
              <input
                id="dg-signup-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="dg-signup-password" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Password (min 8 characters)
              </label>
              <div className="relative">
                <input
                  id="dg-signup-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pr-10 pl-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="dg-signup-confirm" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Confirm password
              </label>
              <input
                id="dg-signup-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
              />
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                {error}
              </div>
            )}

            <Button type="submit" variant="primary" className="w-full" loading={submitting}>
              <UserPlus className="h-4 w-4" />
              Create account
            </Button>
          </form>
        )}

        {mode === 'token' && (
          <form onSubmit={handleToken} className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="dg-bearer-input" className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Personal API Token
              </label>
              <div className="relative">
                <input
                  ref={firstInputRef}
                  id="dg-bearer-input"
                  type={showPassword ? 'text' : 'password'}
                  value={apiToken}
                  onChange={(e) => setApiToken(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Paste your opaque owner token"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-10 pl-3.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-navy-600 dark:bg-navy-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide token' : 'Show token'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                {error}
              </div>
            )}

            <Button type="submit" variant="primary" className="w-full" loading={submitting}>
              <KeyRound className="h-4 w-4" />
              Verify token
            </Button>
          </form>
        )}

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-teal-200/80 bg-teal-50/70 p-2.5 text-[11px] text-teal-900 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
          <p>
            Passwords are hashed server-side with <code className="font-mono">scrypt</code>. Session
            tokens stay strictly in browser memory and are revoked on sign-out.
          </p>
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3" /> Private owner workspace
          </span>
          {mode === 'token' ? (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="cursor-pointer font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Use email & password instead
            </button>
          ) : (
            <button
              type="button"
              onClick={() => switchMode('token')}
              className="cursor-pointer font-medium text-slate-500 hover:text-indigo-600 hover:underline dark:hover:text-indigo-400"
            >
              Use API token
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
