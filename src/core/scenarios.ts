import type { MessageInput } from './scheduler';
import { simulate, metrics, type SimResult, type SimSpec } from './sim';

export interface Check {
  label: string;
  ok: boolean;
  detail: string;
}

export interface Scenario {
  key: string;
  n: string; // "01".."05", "VS"
  title: string;
  spec: string; // sponsor wording, short
  brief: string; // what you are about to watch
  build: () => SimSpec;
  verify: (r: SimResult) => Check[];
}

const uni = (id: string, label: string, priority: number, formedAt: number, extra: Partial<MessageInput> = {}): MessageInput => ({
  id, label, priority, kind: 'unicast', dest: 'gw', formedAt, size: 32, ...extra,
});
const bc = (id: string, label: string, priority: number, formedAt: number, scheduledAt: number): MessageInput => ({
  id, label, priority, kind: 'broadcast', formedAt, scheduledAt, size: 64,
});

const deliveredOrder = (r: SimResult) =>
  r.log.filter((e) => e.type === 'deliver').map((e) => e.id);
const firstDispatch = (r: SimResult, id: string) => r.log.find((e) => e.type === 'dispatch' && e.id === id)?.t;
const track = (r: SimResult, id: string) => r.tracks.find((t) => t.id === id)!;

export const scenarios: Scenario[] = [
  {
    key: 'priority',
    n: '01',
    title: 'Priority scheduling',
    spec: 'Insert messages with different priorities and show the order they are processed in.',
    brief: 'Five messages arrive while the link is down. When it opens, they leave highest priority first, regardless of arrival order.',
    build: () => ({
      durationMs: 6000,
      txMs: 600,
      retryBackoffMs: 500,
      linkUp: [[1000, 6000]],
      arrivals: [
        uni('T-01', 'battery 81%', 1, 100),
        uni('A-07', 'water level 4.2 m', 6, 250),
        uni('T-02', 'temp 19.4 °C', 2, 400),
        uni('F-99', 'FLOOD ALARM', 7, 550),
        uni('S-03', 'pump status', 4, 700),
      ].map((msg) => ({ at: msg.formedAt, msg })),
    }),
    verify: (r) => {
      const got = deliveredOrder(r);
      const want = ['F-99', 'A-07', 'S-03', 'T-02', 'T-01'];
      return [
        { label: 'Sent order is P7 → P6 → P4 → P2 → P1', ok: got.join() === want.join(), detail: got.join(' → ') },
        { label: 'Arrival order was ignored', ok: got[0] !== 'T-01', detail: 'T-01 arrived first and left last' },
      ];
    },
  },
  {
    key: 'broadcast',
    n: '02',
    title: 'Scheduled broadcast',
    spec: 'A broadcast with a future scheduled time is not processed before that time.',
    brief: 'A P7 broadcast is locked until T+4.00 s. The link is idle the whole time, and it still waits.',
    build: () => ({
      durationMs: 7000,
      txMs: 400,
      retryBackoffMs: 500,
      linkUp: [[0, 7000]],
      arrivals: [
        { at: 0, msg: bc('B-01', 'sync clocks, all nodes', 7, 0, 4000) },
        { at: 300, msg: uni('T-10', 'temp 18.9 °C', 2, 300) },
        { at: 2500, msg: uni('T-11', 'humidity 71%', 2, 2500) },
      ],
    }),
    verify: (r) => {
      const t = firstDispatch(r, 'B-01');
      const lowsFirst = (firstDispatch(r, 'T-10') ?? 1e9) < (t ?? 0);
      return [
        { label: 'Broadcast not sent before T+4.00 s', ok: t !== undefined && t >= 4000, detail: t === undefined ? 'never sent' : `first on air at T+${(t / 1000).toFixed(2)} s` },
        { label: 'Sent as soon as the lock opened', ok: t !== undefined && t - 4000 <= 50, detail: t === undefined ? '' : `${t - 4000} ms after unlock` },
        { label: 'Lower-priority traffic was not blocked by it', ok: lowsFirst, detail: 'T-10 went out while B-01 was locked' },
      ];
    },
  },
  {
    key: 'expiry',
    n: '03',
    title: 'Message expiry',
    spec: 'Messages older than 10 s are removed without being processed. Retries never reset the lifetime.',
    brief: 'The link flaps and keeps cutting R-05 mid-frame. Each retry keeps its original deadline. Then the link dies and everything burns out at exactly 10 s.',
    build: () => ({
      durationMs: 14000,
      txMs: 700,
      retryBackoffMs: 900,
      linkUp: [[200, 500], [1600, 1900], [3000, 3300]],
      arrivals: [
        { at: 0, msg: uni('R-05', 'valve command', 5, 0) },
        { at: 1000, msg: uni('T-20', 'temp 20.1 °C', 1, 1000) },
        { at: 2000, msg: uni('T-21', 'temp 20.3 °C', 1, 2000) },
      ],
    }),
    verify: (r) => {
      const R = track(r, 'R-05');
      const all = ['R-05', 'T-20', 'T-21'].map((id) => track(r, id));
      return [
        { label: 'R-05 retried but kept its deadline', ok: R.sends.length >= 2 && R.endAt === 10000, detail: `${R.sends.length} attempts, removed at T+${((R.endAt ?? 0) / 1000).toFixed(2)} s (formed T+0.00 s)` },
        { label: 'Every message removed at formation + 10 s', ok: all.every((t) => t.outcome === 'expired' && t.endAt === t.input.formedAt + 10000), detail: all.map((t) => `${t.id} @ ${((t.endAt ?? 0) / 1000).toFixed(1)} s`).join(', ') },
        { label: 'Nothing expired was ever sent', ok: !r.log.some((e) => e.type === 'deliver'), detail: '0 deliveries' },
      ];
    },
  },
  {
    key: 'eligibility',
    n: '04',
    title: 'Priority vs scheduled time',
    spec: 'A high-priority scheduled message and lower-priority immediate messages: show how eligibility is handled.',
    brief: 'A P7 firmware broadcast is locked until T+3.00 s. P1 telemetry keeps arriving. Before the lock opens, telemetry flows. The moment it opens, P7 jumps the line.',
    build: () => ({
      durationMs: 6000,
      txMs: 500,
      retryBackoffMs: 500,
      linkUp: [[0, 6000]],
      arrivals: [
        { at: 0, msg: bc('B-77', 'firmware window opens', 7, 0, 3000) },
        ...[0, 400, 900, 1500, 2100, 2600, 2900, 3000].map((at, i) => ({
          at,
          msg: uni(`T-3${i}`, `telemetry #${i + 1}`, 1, at),
        })),
      ],
    }),
    verify: (r) => {
      const tB = firstDispatch(r, 'B-77') ?? -1;
      const before = r.log.filter((e) => e.type === 'dispatch' && e.t < 3000 && e.id.startsWith('T-')).length;
      const queuedAtUnlock = r.log.filter((e) => e.type === 'dispatch' && e.id.startsWith('T-') && e.t >= 3000);
      const firstAfter = r.log.find((e) => e.type === 'dispatch' && e.t >= 3000);
      return [
        { label: 'P7 waited while it was not yet eligible', ok: tB >= 3000, detail: `B-77 on air at T+${(tB / 1000).toFixed(2)} s` },
        { label: 'Ready P1 messages used the link meanwhile', ok: before >= 4, detail: `${before} telemetry frames sent before the lock opened` },
        { label: 'Once eligible, P7 beat the waiting P1s', ok: firstAfter?.id === 'B-77' && queuedAtUnlock.length > 0, detail: `${queuedAtUnlock.length} P1 frames still waiting went after it` },
      ];
    },
  },
  {
    key: 'capacity',
    n: '05',
    title: 'Queue capacity',
    spec: 'Fill the queue to capacity and show how additional messages are handled.',
    brief: 'Capacity is 8 and the link is down. Three more arrive when the queue is full. Each gets a different, logged outcome.',
    build: () => {
      const fill = [3, 2, 5, 1, 4, 2, 3, 6].map((p, i) => ({
        at: 200 + i * 150,
        msg: uni(`Q-${i + 1}`, `reading ${i + 1}`, p, i === 3 ? -8200 : 200 + i * 150),
      }));
      return {
        durationMs: 5000,
        txMs: 600,
        retryBackoffMs: 500,
        linkUp: [],
        config: { capacity: 8 },
        arrivals: [
          ...fill,
          { at: 2000, msg: uni('X-1', 'gas leak', 7, 2000) },
          { at: 2600, msg: uni('X-2', 'door sensor', 6, 2600) },
          { at: 3200, msg: uni('X-3', 'debug ping', 0, 3200) },
        ],
      };
    },
    verify: (r) => {
      const x1 = track(r, 'X-1'), x2 = track(r, 'X-2'), x3 = track(r, 'X-3');
      const evicted = r.tracks.filter((t) => t.outcome === 'evicted');
      const allReasoned = r.tracks.every((t) => t.outcome === 'queued' || t.reason.length > 0);
      return [
        { label: 'Never above capacity', ok: r.maxQueue <= r.capacity, detail: `peak ${r.maxQueue}/${r.capacity}` },
        { label: 'Expired Q-4 purged first to make room for X-1', ok: track(r, 'Q-4').outcome === 'expired' && x1.outcome === 'queued', detail: 'stale slot reclaimed, nothing useful lost' },
        { label: 'X-2 (P6) evicted the lowest-value message', ok: x2.outcome === 'queued' && evicted.length === 1, detail: evicted.map((t) => `${t.id} P${t.input.priority} evicted`).join(', ') },
        { label: 'X-3 (P0) rejected: ranks below everything', ok: x3.outcome === 'rejected', detail: x3.reason },
        { label: 'Every drop has a logged reason', ok: allReasoned, detail: `${r.log.filter((e) => e.type !== 'enqueue').length} logged decisions` },
      ];
    },
  },
];

/* ------------------------------------------------------------------ */
/* The duel: one bridge sensor, one short window, two schedulers.      */
/* ------------------------------------------------------------------ */

export function bridgeTrace(): SimSpec {
  const arrivals: { at: number; msg: MessageInput }[] = [];
  // Backlog of telemetry built up while the sensor had no signal.
  for (let i = 0; i < 14; i++) {
    const at = i * 250;
    arrivals.push({ at, msg: uni(`T-${String(i + 1).padStart(2, '0')}`, `telemetry ${i + 1}`, 1 + (i % 2), at) });
  }
  arrivals.push({ at: 3200, msg: uni('F-99', 'FLOOD ALARM, bridge 3', 7, 3200) });
  arrivals.push({ at: 3600, msg: uni('A-12', 'water level 4.6 m', 6, 3600) });
  arrivals.push({ at: 3900, msg: bc('B-02', 'firmware notice, all nodes', 3, 3900, 9000) });
  for (let i = 0; i < 6; i++) {
    const at = 4200 + i * 600;
    arrivals.push({ at, msg: uni(`T-${15 + i}`, `telemetry ${15 + i}`, 1, at) });
  }
  arrivals.push({ at: 6500, msg: uni('A-13', 'water level 4.9 m', 6, 6500) });
  return {
    durationMs: 16000,
    txMs: 450,
    retryBackoffMs: 600,
    // The signal comes and goes: three short windows.
    linkUp: [[4000, 6200], [9200, 10400], [13800, 16000]],
    arrivals,
    config: { capacity: 24 },
  };
}

export function duel() {
  const base = bridgeTrace();
  const fifo = simulate({ ...base, config: { ...base.config, policy: 'fifo' } });
  const lastcall = simulate({ ...base, config: { ...base.config, policy: 'lastcall' } });
  return { fifo, lastcall, fifoM: metrics(fifo), lastcallM: metrics(lastcall) };
}
