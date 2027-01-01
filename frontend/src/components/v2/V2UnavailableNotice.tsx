import { Info } from 'lucide-react';

export function V2UnavailableNotice({ feature }: { feature: string }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-2xl border border-amber-300/70 bg-amber-50/80 p-5 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
    >
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <div className="space-y-1">
        <p className="font-semibold">v2 backend routes are not mounted yet ({feature})</p>
        <p className="text-xs leading-relaxed opacity-90">
          Your connected backend returned <code className="font-mono">404</code> on{' '}
          <code className="font-mono">/api/v2</code>. All DataGuard v1 dataset profiling, review,
          ML readiness, assistant and export features remain fully usable. Once Astra mounts the
          approved 2.0.0 runtime routes, this workspace activates automatically with zero frontend
          changes.
        </p>
      </div>
    </div>
  );
}
