import { Scheduler, eligibility, type Message, type Policy } from '../core/scheduler';
import type { Frame, SimResult, Track } from '../core/sim';

export const PRIORITY_COLOR = [
  '#4B5260', '#5D6574', '#727B8B', '#8E98A8', '#B7C0CC', '#E4DFD5', '#FFC27D', '#FF9F43',
];
export const pc = (p: number) => PRIORITY_COLOR[Math.max(0, Math.min(7, p))];

export const s2 = (ms: number) => (ms / 1000).toFixed(2);
export const s1 = (ms: number) => (ms / 1000).toFixed(1);

export type LiveState = 'pending' | 'queued' | 'locked' | 'backoff' | 'on-air' | 'delivered' | 'expired' | 'evicted' | 'rejected';

export function stateAt(tr: Track, f: Frame, t: number): LiveState {
  if (t < tr.arrivedAt) return 'pending';
  if (tr.endAt !== null && t >= tr.endAt) return tr.outcome as LiveState;
  if (f.inflight?.id === tr.id) return 'on-air';
  const m = f.queue.find((q) => q.id === tr.id);
  if (!m) return 'queued';
  if (t < m.scheduledAt) return 'locked';
  if (t < m.nextRetryAt) return 'backoff';
  return 'queued';
}

/** Rank the queue the way the scheduler would right now: eligible first in send order, then waiting. */
export function rankFrame(f: Frame, policy: Policy, aging = false) {
  const s = new Scheduler({ policy, aging });
  const t = f.t;
  const el = f.queue.filter((m) => eligibility(m, t).eligible).sort((a, b) => s.compare(a, b, t));
  const wait = f.queue
    .filter((m) => !eligibility(m, t).eligible)
    .sort((a, b) => Math.max(a.scheduledAt, a.nextRetryAt) - Math.max(b.scheduledAt, b.nextRetryAt));
  return { eligible: el, waiting: wait };
}

export function findMsg(f: Frame, id: string): Message | undefined {
  return f.queue.find((m) => m.id === id);
}

export function policyOf(r: SimResult): Policy {
  return r.spec.config?.policy ?? 'lastcall';
}
