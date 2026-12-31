import { Ban, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import type { V2JobState } from '../../api/types-v2';
import { Badge, type BadgeTone } from '../ui/Badge';

const STATE_META: Record<V2JobState, { label: string; tone: BadgeTone; spin?: boolean; icon: typeof Clock }> = {
  queued: { label: 'Queued', tone: 'neutral', icon: Clock },
  running: { label: 'Running', tone: 'indigo', spin: true, icon: Loader2 },
  cancelling: { label: 'Cancelling', tone: 'amber', spin: true, icon: Loader2 },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: Ban },
  succeeded: { label: 'Succeeded', tone: 'teal', icon: CheckCircle2 },
  failed: { label: 'Failed', tone: 'rose', icon: XCircle },
};

export function JobStatusBadge({ state }: { state: V2JobState }) {
  const meta = STATE_META[state];
  const Icon = meta.icon;
  return (
    <Badge tone={meta.tone}>
      <Icon className={`h-3 w-3 ${meta.spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      {meta.label}
    </Badge>
  );
}
