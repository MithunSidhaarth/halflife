import { Scheduler, type Config, type Message, type MessageInput, type SchedEvent } from './scheduler';

/** Discrete-time simulation of a device: scheduler + a radio that is only sometimes up. */

export interface Arrival {
  at: number;
  msg: MessageInput;
}

export interface SimSpec {
  durationMs: number;
  arrivals: Arrival[];
  /** Half-open intervals [start, end) when the link is up. */
  linkUp: [number, number][];
  txMs: number; // airtime per frame
  retryBackoffMs: number;
  config?: Partial<Config>;
}

export interface Inflight {
  id: string;
  start: number;
  end: number;
  failed?: boolean;
}

export interface Frame {
  t: number;
  queue: Message[];
  inflight: Inflight | null;
  linkUp: boolean;
}

export type Outcome = 'delivered' | 'expired' | 'evicted' | 'rejected' | 'queued';

export interface Track {
  input: MessageInput;
  id: string;
  arrivedAt: number;
  deadline: number;
  outcome: Outcome;
  endAt: number | null;
  reason: string;
  sends: Inflight[]; // every on-air attempt, including failed ones
}

export interface SimResult {
  spec: SimSpec;
  frames: Frame[];
  log: SchedEvent[];
  tracks: Track[];
  capacity: number;
  maxQueue: number;
}

export const TICK = 50;

export function linkUpAt(spec: SimSpec, t: number) {
  return spec.linkUp.some(([a, b]) => t >= a && t < b);
}

export function simulate(spec: SimSpec): SimResult {
  const s = new Scheduler(spec.config);
  const arrivals = [...spec.arrivals].sort((a, b) => a.at - b.at);
  const tracks = new Map<string, Track>();
  const frames: Frame[] = [];
  let ai = 0;
  let inflight: (Inflight & { msg: Message }) | null = null;
  let maxQueue = 0;
  let logCursor = 0;

  const absorbLog = () => {
    for (; logCursor < s.log.length; logCursor++) {
      const e = s.log[logCursor];
      const tr = tracks.get(e.id);
      if (!tr) continue;
      if (e.type === 'expire') settle(tr, 'expired', e.t, e.reason);
      if (e.type === 'evict') settle(tr, 'evicted', e.t, e.reason);
      if (e.type === 'reject') settle(tr, 'rejected', e.t, e.reason);
      if (e.type === 'deliver') settle(tr, 'delivered', e.t, e.reason);
    }
  };

  for (let t = 0; t <= spec.durationMs; t += TICK) {
    const up = linkUpAt(spec, t);

    // 1. arrivals
    while (ai < arrivals.length && arrivals[ai].at <= t) {
      const { msg } = arrivals[ai++];
      tracks.set(msg.id, {
        input: msg,
        id: msg.id,
        arrivedAt: t,
        deadline: msg.formedAt + s.cfg.lifetimeMs,
        outcome: 'queued',
        endAt: null,
        reason: '',
        sends: [],
      });
      s.enqueue(msg, t);
    }

    // 2. radio: finish or fail the frame on air
    if (inflight) {
      if (!up) {
        const tr = tracks.get(inflight.id)!;
        const last = tr.sends[tr.sends.length - 1];
        last.end = t;
        last.failed = true;
        s.retry(inflight.msg, t, spec.retryBackoffMs);
        inflight = null;
      } else if (t >= inflight.end) {
        s.deliver(inflight.msg, t);
        inflight = null;
      }
    }

    // 3. expiry, then 4. pick the next frame
    s.purgeExpired(t);
    if (!inflight && up) {
      const m = s.dispatch(t);
      if (m) {
        inflight = { id: m.id, start: t, end: t + spec.txMs, msg: m };
        tracks.get(m.id)!.sends.push({ id: m.id, start: t, end: t + spec.txMs });
      }
    }

    absorbLog();
    maxQueue = Math.max(maxQueue, s.size);
    frames.push({
      t,
      queue: s.snapshot(),
      inflight: inflight ? { id: inflight.id, start: inflight.start, end: inflight.end } : null,
      linkUp: up,
    });
  }

  return {
    spec,
    frames,
    log: s.log,
    tracks: [...tracks.values()],
    capacity: s.cfg.capacity,
    maxQueue,
  };
}

function settle(tr: Track, o: Outcome, t: number, reason: string) {
  tr.outcome = o;
  tr.endAt = t;
  tr.reason = reason;
}

export function frameAt(r: SimResult, t: number): Frame {
  const i = Math.max(0, Math.min(r.frames.length - 1, Math.floor(t / TICK)));
  return r.frames[i];
}

export interface Metrics {
  delivered: number;
  criticalDelivered: number;
  criticalTotal: number;
  expired: number;
  dropped: number;
  meanCriticalLatency: number | null;
}

export const CRITICAL = 6;

export function metrics(r: SimResult, upTo = Infinity): Metrics {
  let delivered = 0, crit = 0, critTotal = 0, expired = 0, dropped = 0, lat = 0;
  for (const tr of r.tracks) {
    if (tr.arrivedAt > upTo) continue;
    const isCrit = tr.input.priority >= CRITICAL;
    if (isCrit) critTotal++;
    if (tr.endAt === null || tr.endAt > upTo) continue;
    if (tr.outcome === 'delivered') {
      delivered++;
      if (isCrit) {
        crit++;
        lat += tr.endAt - tr.input.formedAt;
      }
    }
    if (tr.outcome === 'expired') expired++;
    if (tr.outcome === 'evicted' || tr.outcome === 'rejected') dropped++;
  }
  return {
    delivered,
    criticalDelivered: crit,
    criticalTotal: critTotal,
    expired,
    dropped,
    meanCriticalLatency: crit ? lat / crit : null,
  };
}
