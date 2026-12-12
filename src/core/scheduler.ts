/**
 * Lastcall scheduler core.
 *
 * Pure, deterministic, allocation-light. Time is always passed in by the caller
 * (an injected monotonic clock in ms), never read from the wall clock, so the
 * same trace always produces the same event log.
 */

export type Kind = 'unicast' | 'broadcast';
export type Policy = 'lastcall' | 'fifo';
export type Overflow = 'evict-lowest' | 'reject-new';

export const LIFETIME_MS = 10_000;
export const MAX_PRIORITY = 7;

export interface MessageInput {
  id: string;
  label: string;
  priority: number; // 0 (lowest) .. 7 (highest)
  kind: Kind;
  dest?: string; // unicast destination; broadcast goes to '*'
  formedAt: number; // formation time, ms on the scheduler clock
  scheduledAt?: number; // 0/undefined = send as soon as possible
  size?: number; // bytes, used by the radio model
}

export interface Message extends Required<Omit<MessageInput, 'dest'>> {
  dest: string;
  deadline: number; // formedAt + lifetime, computed once, never changed
  attempts: number;
  nextRetryAt: number;
  seq: number; // arrival order, used only by the FIFO baseline
}

export type EventType =
  | 'enqueue'
  | 'reject'
  | 'evict'
  | 'expire'
  | 'dispatch'
  | 'deliver'
  | 'retry';

export interface SchedEvent {
  t: number;
  type: EventType;
  id: string;
  reason: string;
}

export interface Config {
  capacity: number;
  lifetimeMs: number;
  policy: Policy;
  overflow: Overflow;
  aging: boolean; // starvation guard: +1 effective priority per agingStepMs waited
  agingStepMs: number;
  agingCap: number;
}

export const defaultConfig: Config = {
  capacity: 16,
  lifetimeMs: LIFETIME_MS,
  policy: 'lastcall',
  overflow: 'evict-lowest',
  aging: false,
  agingStepMs: 2_000,
  agingCap: 2,
};

export interface Eligibility {
  alive: boolean; // now < deadline
  scheduleOk: boolean; // now >= scheduledAt
  retryOk: boolean; // now >= nextRetryAt
  eligible: boolean;
}

export function eligibility(m: Message, now: number): Eligibility {
  const alive = now < m.deadline;
  const scheduleOk = now >= m.scheduledAt;
  const retryOk = now >= m.nextRetryAt;
  return { alive, scheduleOk, retryOk, eligible: alive && scheduleOk && retryOk };
}

export class Scheduler {
  readonly cfg: Config;
  private q: Message[] = [];
  private seq = 0;
  readonly log: SchedEvent[] = [];

  constructor(cfg: Partial<Config> = {}) {
    this.cfg = { ...defaultConfig, ...cfg };
  }

  get size() {
    return this.q.length;
  }

  /** Read-only view of the queue (copies, safe to keep in snapshots). */
  snapshot(): Message[] {
    return this.q.map((m) => ({ ...m }));
  }

  effectivePriority(m: Message, now: number): number {
    if (!this.cfg.aging) return m.priority;
    const waited = Math.max(0, now - m.formedAt);
    const bonus = Math.min(this.cfg.agingCap, Math.floor(waited / this.cfg.agingStepMs));
    return Math.min(MAX_PRIORITY, m.priority + bonus);
  }

  /**
   * Total order among eligible messages. Negative => a goes first.
   * Lastcall: priority desc, deadline asc, formation asc, id asc.
   * FIFO: arrival order only.
   */
  compare(a: Message, b: Message, now: number): number {
    if (this.cfg.policy === 'fifo') return a.seq - b.seq;
    return (
      this.effectivePriority(b, now) - this.effectivePriority(a, now) ||
      a.deadline - b.deadline ||
      a.formedAt - b.formedAt ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  }

  /** Remove every message whose lifetime is over. Runs before every selection and insert. */
  purgeExpired(now: number): Message[] {
    const gone: Message[] = [];
    this.q = this.q.filter((m) => {
      if (now >= m.deadline) {
        gone.push(m);
        this.emit(now, 'expire', m.id, `lifetime over: formed ${fmt(m.formedAt)}, deadline ${fmt(m.deadline)}, ${m.attempts ? `${m.attempts} failed attempt(s), never delivered` : "never sent"}`);
        return false;
      }
      return true;
    });
    return gone;
  }

  enqueue(input: MessageInput, now: number): { ok: boolean; evicted?: Message } {
    this.purgeExpired(now);
    const m: Message = {
      label: input.label,
      id: input.id,
      priority: clampPriority(input.priority),
      kind: input.kind,
      dest: input.kind === 'broadcast' ? '*' : input.dest ?? 'gw',
      formedAt: input.formedAt,
      scheduledAt: input.scheduledAt ?? 0,
      size: input.size ?? 32,
      deadline: input.formedAt + this.cfg.lifetimeMs,
      attempts: 0,
      nextRetryAt: 0,
      seq: this.seq++,
    };

    if (now >= m.deadline) {
      this.emit(now, 'reject', m.id, `already expired on arrival (formed ${fmt(m.formedAt)})`);
      return { ok: false };
    }
    if (m.scheduledAt >= m.deadline) {
      this.emit(now, 'reject', m.id, `scheduled time ${fmt(m.scheduledAt)} is after its own deadline ${fmt(m.deadline)}: it could never be sent`);
      return { ok: false };
    }

    if (this.q.length < this.cfg.capacity) {
      this.q.push(m);
      this.emit(now, 'enqueue', m.id, enqueueReason(m));
      return { ok: true };
    }

    // Queue is full and nothing was expired.
    if (this.cfg.overflow === 'reject-new') {
      this.emit(now, 'reject', m.id, `queue full (${this.cfg.capacity}/${this.cfg.capacity}), policy is reject-new`);
      return { ok: false };
    }

    // Victim = lowest priority; among equals, the one nearest its deadline
    // (least likely to ever be sent). The newcomer competes too.
    let victim = m;
    for (const c of this.q) if (evictBefore(c, victim, now, this)) victim = c;

    if (victim === m) {
      this.emit(now, 'reject', m.id, `queue full and P${m.priority} ranks below everything queued`);
      return { ok: false };
    }
    this.q = this.q.filter((x) => x !== victim);
    this.emit(now, 'evict', victim.id, `queue full: P${victim.priority} with ${((victim.deadline - now) / 1000).toFixed(1)} s left was the lowest-value message, made room for ${m.id} (P${m.priority})`);
    this.q.push(m);
    this.emit(now, 'enqueue', m.id, enqueueReason(m) + `, replaced ${victim.id}`);
    return { ok: true, evicted: victim };
  }

  /** Eligible messages in the order they would be sent. */
  ranked(now: number): Message[] {
    return this.q.filter((m) => eligibility(m, now).eligible).sort((a, b) => this.compare(a, b, now));
  }

  /** Pick the next message to transmit and remove it from the queue. */
  dispatch(now: number): Message | undefined {
    this.purgeExpired(now);
    const [best] = this.ranked(now);
    if (!best) return undefined;
    this.q = this.q.filter((x) => x !== best);
    best.attempts += 1;
    const waiting = this.q.length;
    this.emit(now, 'dispatch', best.id, `P${best.priority} ${best.kind}, attempt ${best.attempts}, ${((best.deadline - now) / 1000).toFixed(1)} s of life left, chosen over ${waiting} queued`);
    return best;
  }

  deliver(m: Message, now: number) {
    this.emit(now, 'deliver', m.id, `delivered at age ${((now - m.formedAt) / 1000).toFixed(2)} s`);
  }

  /**
   * A transmission failed. The message goes back with a retry time, but its
   * deadline is untouched: retries never extend a lifetime.
   */
  retry(m: Message, now: number, backoffMs: number) {
    const nextRetryAt = now + backoffMs;
    if (nextRetryAt >= m.deadline || now >= m.deadline) {
      this.emit(now, 'expire', m.id, `transmission failed and a retry at ${fmt(nextRetryAt)} would be past the deadline ${fmt(m.deadline)}: dropped`);
      return;
    }
    m.nextRetryAt = nextRetryAt;
    this.q.push(m);
    this.emit(now, 'retry', m.id, `link dropped mid-frame, retry ${m.attempts + 1} at ${fmt(nextRetryAt)}; deadline stays ${fmt(m.deadline)}`);
  }

  /** When the next thing will happen, so a device can sleep until then. */
  nextWake(now: number): number | undefined {
    let t: number | undefined;
    for (const m of this.q) {
      const e = Math.max(m.scheduledAt, m.nextRetryAt);
      const cand = e > now ? Math.min(e, m.deadline) : m.deadline;
      if (e <= now) return now; // something is ready right now
      t = t === undefined ? cand : Math.min(t, cand);
    }
    return t;
  }

  private emit(t: number, type: EventType, id: string, reason: string) {
    this.log.push({ t, type, id, reason });
  }
}

function evictBefore(a: Message, b: Message, now: number, s: Scheduler) {
  const pa = s.effectivePriority(a, now);
  const pb = s.effectivePriority(b, now);
  if (pa !== pb) return pa < pb;
  if (a.deadline !== b.deadline) return a.deadline < b.deadline;
  return a.seq > b.seq;
}

function clampPriority(p: number) {
  return Math.max(0, Math.min(MAX_PRIORITY, Math.round(p)));
}

function enqueueReason(m: Message) {
  const sched = m.scheduledAt > 0 ? `, locked until ${fmt(m.scheduledAt)}` : '';
  return `P${m.priority} ${m.kind}${m.kind === 'unicast' ? ` to ${m.dest}` : ''}, deadline ${fmt(m.deadline)}${sched}`;
}

export function fmt(ms: number) {
  return `${ms < 0 ? '-' : ''}${(Math.abs(ms) / 1000).toFixed(2)}s`;
}
