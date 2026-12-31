import { KeyRound, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import { API_BASE_URL } from '../api/client';
import { useHealth } from '../api/queries';
import { useV2Availability } from '../api/queries-v2';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

export function AppSettingsPage() {
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated, openTokenGate, clearToken } = useAuth();
  const health = useHealth();
  const v2 = useV2Availability();

  return (
    <div className="animate-fade-in max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Runtime connection status, appearance and session security.
        </p>
      </div>

      <Card className="space-y-4 p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">API Connectivity</h2>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Base URL</span>
          <code className="rounded bg-slate-100 px-2 py-1 font-mono dark:bg-navy-900">{API_BASE_URL}</code>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">v1 API (<code className="font-mono">/health</code>)</span>
          <Badge tone={health.data?.status === 'ok' ? 'teal' : 'rose'} dot>
            {health.data?.status === 'ok' ? 'Online' : 'Offline'}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">v2 API (<code className="font-mono">/api/v2</code>)</span>
          <Badge tone={v2 === 'available' ? 'teal' : v2 === 'unavailable' ? 'amber' : 'neutral'} dot>
            {v2 === 'available'
              ? 'Mounted'
              : v2 === 'unavailable'
                ? 'Not mounted (v1-only backend)'
                : v2}
          </Badge>
        </div>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Appearance</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Currently using {theme} mode with high-contrast accessible tokens.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={toggleTheme}>
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          Switch to {theme === 'dark' ? 'light' : 'dark'}
        </Button>
      </Card>

      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <ShieldCheck className="h-4 w-4 text-teal-500" />
          Session & Privacy
        </div>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          Your bearer token is stored strictly in browser memory and never written to{' '}
          <code className="font-mono">localStorage</code>, cookies, URLs, or Vite bundles. Signing
          out cancels active queries and clears all cached owner data immediately.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={() => openTokenGate('login')}>
            <KeyRound className="h-3.5 w-3.5" />
            {isAuthenticated ? 'Switch account' : 'Sign in'}
          </Button>
          {!isAuthenticated && (
            <Button variant="secondary" size="sm" onClick={() => openTokenGate('signup')}>
              Create account
            </Button>
          )}
          {isAuthenticated && (
            <Button variant="secondary" size="sm" onClick={clearToken}>
              <LogOut className="h-3.5 w-3.5" />
              Sign out & clear cache
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
