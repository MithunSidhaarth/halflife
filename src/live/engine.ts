import { Scheduler, type Message, type MessageInput, type SchedEvent } from '../core/scheduler';
import { heartbeat, postDrops, postMessage, type DropRow } from './net';

/**
 * A real device: the Lastcall scheduler on a real clock, sending over the real
 * network. "Link up" is not simulated: it is navigator.onLine plus whether the
 * last request actually got through.
 */
export interface EngineState {
  now: number;
  queue: Message[];
  inflight: Message | null;
  online: boolean; // the OS says we have a network
  linkOk: boolean; // the last request got through
  sent: { id: string; label: string; priority: number; at: number; age: number; attempts: number }[];
  drops: SchedEvent[];
  sentCount: number;
  dropCount: number;
}

export interface EngineOptions {
  deviceId: string;
  name: string;
  capacity?: number;
  /** Extra connectivity gate, used by virtual devices to model a flaky link. */
  linkGate?: () => boolean;
  retryBackoffMs?: number;
}

const iso = (ms: number) => new Date(ms).toISOString();
const clock = () => performance.timeOrigin + performance.now(); // monotonic, epoch-aligned

export class DeviceEngine {
  readonly s: Scheduler;
  readonly opt: Required<Omit<EngineOptions, 'linkGate'>> & Pick<EngineOptions, 'linkGate'>;
  private seq = 0;
  private inflight: Message | null = null;
  private linkOk = true;
  private logCursor = 0;
  private dropOutbox: DropRow[] = [];
  private dropsSending = false;
  private sent: EngineState['sent'] = [];
  private drops: SchedEvent[] = [];
  private sentCount = 0;
  private dropCount = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private hbTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<() => void>();
  private meta = new Map<string, Message>();

  constructor(opt: EngineOptions) {
    this.opt = { capacity: 12, retryBackoffMs: 800, ...opt };
    this.s = new Scheduler({ capacity: this.opt.capacity });
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 100);
    this.hbTimer = setInterval(() => this.beat(), 2500);
    this.beat();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.hbTimer) clearInterval(this.hbTimer);
    this.timer = this.hbTimer = null;
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Form a message now. Returns its id. */
  form(m: Omit<MessageInput, 'id' | 'formedAt'> & { scheduledInMs?: number }) {
    const now = clock();
    const id = `${this.opt.deviceId.slice(-4)}-${(++this.seq).toString().padStart(4, '0')}`;
    this.s.enqueue({ ...m, id, formedAt: now, scheduledAt: m.scheduledInMs ? now + m.scheduledInMs : 0 }, now);
    const q = this.s.snapshot().find((x) => x.id === id);
    if (q) this.meta.set(id, q);
    this.absorb();
    this.emit();
    return id;
  }

  private online() {
    const os = typeof navigator === 'undefined' || navigator.onLine !== false;
    return os && (this.opt.linkGate ? this.opt.linkGate() : true);
  }

  private tick() {
    const now = clock();
    this.s.purgeExpired(now);
    this.absorb();

    if (!this.inflight && this.online()) {
      const m = this.s.dispatch(now);
      if (m) this.transmit(m, now);
      else this.flushDrops();
    }
    this.emit();
  }

  private transmit(m: Message, sentAt: number) {
    this.inflight = m;
    const gate = this.opt.linkGate;
    const send = gate && !gate() ? Promise.reject(new Error('link gate closed')) : postMessage({
      device_id: this.opt.deviceId,
      msg_id: m.id,
      priority: m.priority,
      kind: m.kind,
      dest: m.dest,
      label: m.label,
      formed_at: iso(m.formedAt),
      scheduled_at: m.scheduledAt ? iso(m.scheduledAt) : null,
      deadline: iso(m.deadline),
      attempts: m.attempts,
      sent_at: iso(sentAt),
    });
    send
      .then(() => {
        const now = clock();
        this.linkOk = true;
        this.s.deliver(m, now);
        this.sentCount++;
        this.sent = [{ id: m.id, label: m.label, priority: m.priority, at: now, age: now - m.formedAt, attempts: m.attempts }, ...this.sent].slice(0, 30);
      })
      .catch(() => {
        this.linkOk = false;
        // Same deadline. The scheduler drops it if the retry would land too late.
        this.s.retry(m, clock(), this.opt.retryBackoffMs);
      })
      .finally(() => {
        this.inflight = null;
        this.absorb();
        this.emit();
      });
  }

  private absorb() {
    const log = this.s.log;
    for (; this.logCursor < log.length; this.logCursor++) {
      const e = log[this.logCursor];
      if (e.type === 'expire' || e.type === 'evict' || e.type === 'reject') {
        this.dropCount++;
        this.drops = [e, ...this.drops].slice(0, 30);
        const m = this.meta.get(e.id);
        this.dropOutbox.push({
          device_id: this.opt.deviceId,
          msg_id: e.id,
          type: e.type,
          reason: e.reason.slice(0, 290),
          priority: m?.priority ?? 0,
          label: (m?.label ?? '').slice(0, 80),
          at: iso(e.t),
        });
      }
      if (e.type === 'deliver' || e.type === 'expire' || e.type === 'evict' || e.type === 'reject') this.meta.delete(e.id);
    }
    // Keep the scheduler's log from growing without bound on a long-running device.
    if (log.length > 5000) {
      log.splice(0, log.length - 1000);
      this.logCursor = log.length;
    }
  }

  /** Drop receipts go up only when the link is idle: they never compete with real messages. */
  private flushDrops() {
    if (this.dropsSending || this.dropOutbox.length === 0) return;
    const batch = this.dropOutbox.slice(0, 50);
    this.dropsSending = true;
    postDrops(batch)
      .then(() => { this.dropOutbox.splice(0, batch.length); this.linkOk = true; })
      .catch(() => { this.linkOk = false; })
      .finally(() => { this.dropsSending = false; });
  }

  private beat() {
    if (!this.online()) return;
    heartbeat({
      device_id: this.opt.deviceId,
      name: this.opt.name,
      queue_len: this.s.size,
      online: true,
      sent: this.sentCount,
      dropped: this.dropCount,
    }).catch(() => {});
  }

  state(): EngineState {
    return {
      now: clock(),
      queue: this.s.ranked(clock()).concat(this.s.snapshot().filter((m) => !this.s.ranked(clock()).some((r) => r.id === m.id))),
      inflight: this.inflight,
      online: this.online(),
      linkOk: this.linkOk,
      sent: this.sent,
      drops: this.drops,
      sentCount: this.sentCount,
      dropCount: this.dropCount,
    };
  }

  private emit() {
    for (const l of this.listeners) l();
  }
}

export function deviceId() {
  const k = 'lastcall.device';
  let id = localStorage.getItem(k);
  if (!id) {
    id = `dev-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(k, id);
  }
  return id;
}
