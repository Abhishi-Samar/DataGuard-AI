import type { ReactNode } from 'react';
import { cn } from '../../lib/format';

export type BadgeTone = 'neutral' | 'indigo' | 'teal' | 'amber' | 'rose' | 'blue' | 'violet';

const TONES: Record<BadgeTone, string> = {
  neutral:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-navy-750 dark:text-slate-300 dark:border-navy-600',
  indigo:
    'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
  teal:
    'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30',
  amber:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  rose:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  blue:
    'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  violet:
    'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
  dot,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        TONES[tone],
        className
      )}
    >
      {dot && (
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            tone === 'teal' && 'bg-teal-500',
            tone === 'amber' && 'bg-amber-500',
            tone === 'rose' && 'bg-rose-500',
            tone === 'indigo' && 'bg-indigo-500',
            tone === 'blue' && 'bg-blue-500',
            tone === 'violet' && 'bg-violet-500',
            tone === 'neutral' && 'bg-slate-400'
          )}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
