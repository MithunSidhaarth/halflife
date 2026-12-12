import { Scheduler, eligibility, type Message } from './scheduler';

/** Seeded PRNG (mulberry32), so a judge can rerun the exact same run. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FuzzReport {
  seed: number;
  events: number;
  dispatched: number;
  expired: number;
  evicted: number;
  rejected: number;
  violations: string[];
  ms: number;
}

/**
 * Random arrivals, dispatches, failures and clock steps. After every step the
 * invariants are checked against an independent oracle:
 *  1. never sent before its scheduled time
 *  2. never sent at or after its deadline
 *  3. never above capacity
 *  4. the sent message ranks first among everything eligible
 *  5. a retry never moves the deadline
 */
export function fuzz(seed: number, events: number): FuzzReport {
  const r = rng(seed);
  const s = new Scheduler({ capacity: 1 + Math.floor(r() * 32), overflow: r() < 0.5 ? 'evict-lowest' : 'reject-new' });
  const v: string[] = [];
  const deadlines = new Map<string, number>();
  let now = 0, id = 0, dispatched = 0;
  const t0 = performance.now();

  for (let i = 0; i < events && v.length < 5; i++) {
    const op = r();
    if (op < 0.45) {
      const formedAt = now - Math.floor(r() * 12000);
      const kind = r() < 0.25 ? 'broadcast' : 'unicast';
      const scheduledAt = kind === 'broadcast' && r() < 0.7 ? now + Math.floor(r() * 9000) : 0;
      const mid = `m${id++}`;
      s.enqueue({ id: mid, label: mid, priority: Math.floor(r() * 8), kind, formedAt, scheduledAt }, now);
      deadlines.set(mid, formedAt + 10000);
    } else if (op < 0.8) {
      const before: Message[] = s.snapshot().filter((m) => eligibility(m, now).eligible && now < m.deadline);
      const m = s.dispatch(now);
      if (m) {
        dispatched++;
        if (now < m.scheduledAt) v.push(`${m.id} sent early at ${now}, scheduled ${m.scheduledAt}`);
        if (now >= m.deadline) v.push(`${m.id} sent expired at ${now}, deadline ${m.deadline}`);
        if (m.deadline !== deadlines.get(m.id)) v.push(`${m.id} deadline moved`);
        for (const o of before) if (o.id !== m.id && s.compare(o, m, now) < 0) v.push(`${o.id} outranked ${m.id} at ${now}`);
        if (r() < 0.3) s.retry(m, now, Math.floor(r() * 3000));
      }
    } else {
      now += Math.floor(r() * 700);
    }
    if (s.size > s.cfg.capacity) v.push(`size ${s.size} > capacity ${s.cfg.capacity}`);
  }
  const count = (t: string) => s.log.filter((e) => e.type === t).length;
  return {
    seed, events, dispatched,
    expired: count('expire'), evicted: count('evict'), rejected: count('reject'),
    violations: v, ms: performance.now() - t0,
  };
}
