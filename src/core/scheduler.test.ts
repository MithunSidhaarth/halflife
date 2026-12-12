import { describe, expect, it } from 'vitest';
import { scenarios, duel } from './scenarios';
import { simulate } from './sim';
import { Scheduler } from './scheduler';
import { fuzz } from './fuzz';

describe('sponsor demo tests', () => {
  for (const sc of scenarios) {
    it(`${sc.n} ${sc.title}`, () => {
      const checks = sc.verify(simulate(sc.build()));
      for (const c of checks) expect(c.ok, `${c.label}: ${c.detail}`).toBe(true);
    });
  }
});

describe('rules', () => {
  it('a retry never extends the lifetime', () => {
    const s = new Scheduler();
    s.enqueue({ id: 'a', label: 'a', priority: 5, kind: 'unicast', formedAt: 0 }, 0);
    const m = s.dispatch(0)!;
    s.retry(m, 9000, 500);
    expect(s.snapshot()[0].deadline).toBe(10000);
    s.retry(s.dispatch(9500)!, 9600, 500); // 10100 > deadline
    expect(s.size).toBe(0);
    expect(s.log.at(-1)!.type).toBe('expire');
  });

  it('a clock jump cannot extend a lifetime', () => {
    const s = new Scheduler();
    s.enqueue({ id: 'a', label: 'a', priority: 5, kind: 'unicast', formedAt: 0 }, 0);
    expect(s.dispatch(60000)).toBeUndefined();
    expect(s.log.at(-1)!.type).toBe('expire');
  });

  it('nextWake reports when a locked broadcast opens', () => {
    const s = new Scheduler();
    s.enqueue({ id: 'b', label: 'b', priority: 7, kind: 'broadcast', formedAt: 0, scheduledAt: 4000 }, 0);
    expect(s.nextWake(100)).toBe(4000);
  });

  it('same-priority ties break on nearest deadline, then id', () => {
    const s = new Scheduler();
    s.enqueue({ id: 'late', label: '', priority: 3, kind: 'unicast', formedAt: 500 }, 500);
    s.enqueue({ id: 'soon', label: '', priority: 3, kind: 'unicast', formedAt: 0 }, 500);
    expect(s.dispatch(600)!.id).toBe('soon');
  });
});

describe('duel', () => {
  it('Lastcall delivers every critical message, FIFO does not', () => {
    const d = duel();
    expect(d.lastcallM.criticalDelivered).toBe(d.lastcallM.criticalTotal);
    expect(d.fifoM.criticalDelivered).toBeLessThan(d.fifoM.criticalTotal);
  });
});

describe('fuzz', () => {
  it('200k random events, zero invariant violations', () => {
    for (const seed of [1, 7, 42, 2026]) {
      const rep = fuzz(seed, 50_000);
      expect(rep.violations).toEqual([]);
    }
  });
});
