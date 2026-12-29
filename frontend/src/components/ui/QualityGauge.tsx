import { formatDelta, formatScore } from '../../lib/format';

export function QualityGauge({
  score,
  originalScore,
  size = 132,
}: {
  score: number;
  originalScore?: number;
  size?: number;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  const color =
    clamped >= 85
      ? '#0d9488' // teal
      : clamped >= 65
        ? '#6366f1' // indigo
        : clamped >= 45
          ? '#f59e0b' // amber
          : '#e11d48'; // rose

  const delta = originalScore !== undefined ? score - originalScore : 0;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-slate-200 dark:text-navy-700"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="tabular-nums text-[1.65rem] font-bold tracking-tight text-slate-900 dark:text-white">
          {formatScore(score)}
        </span>
        <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          / 100
        </span>
        {originalScore !== undefined && Math.abs(delta) >= 0.005 && (
          <span
            className={`mt-0.5 tabular-nums text-[11px] font-semibold ${
              delta > 0 ? 'text-teal-600 dark:text-teal-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatDelta(score, originalScore)} vs v0
          </span>
        )}
      </div>
    </div>
  );
}
