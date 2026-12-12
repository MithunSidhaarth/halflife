// A tiny self-running Lastcall loop for the hero. It is a visual story, not the
// real scheduler (that lives in src/core): the same rules, drawn big.

export type Msg = { id: string; label: string; pri: number; locked?: boolean };

export const MSGS: Msg[] = [
  { id: 'F-99', label: 'flood alarm', pri: 0 },
  { id: 'W-12', label: 'water level', pri: 1 },
  { id: 'W-13', label: 'water level', pri: 1 },
  { id: 'B-02', label: 'broadcast', pri: 2, locked: true },
  { id: 'T-07', label: 'telemetry', pri: 3 },
  { id: 'T-08', label: 'telemetry', pri: 3 },
];

type MState = { life: number; status: 'queued' | 'sent' | 'expired'; back: number };

export type HeroEvent = { kind: 'sent' | 'expired'; idx: number; at: number };

const CLOSED_S = 4.6;
const OPEN_S = 3;
const SEND_EVERY = 0.62;

export class HeroBus {
  state = {
    open: false,
    windowLeft: 0, // seconds left in the current window
    nextIn: 2.2, // seconds until the next window
    flood: 0,
    msgs: MSGS.map((_, i): MState => ({ life: [0.62, 0.8, 0.9, 0.7, 0.45, 0.98][i], status: 'queued', back: 0 })),
    order: [] as number[],
    sends: [] as number[],
    sent: 0,
    expired: 0,
    last: null as HeroEvent | null,
  };
  private sendClock = 0;
  private t = 0;
  private subs = new Set<() => void>();
  private ver = 0;

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  version = () => this.ver;
  private emit() { this.ver++; this.subs.forEach((f) => f()); }

  /** Open a signal window right now (clicks, taps, the button). */
  open() {
    const s = this.state;
    if (s.open) { s.windowLeft = Math.max(s.windowLeft, 1.5); return; }
    s.open = true;
    s.windowLeft = OPEN_S;
    this.sendClock = SEND_EVERY * 0.6;
    this.emit();
  }

  tick(dtRaw: number) {
    const dt = Math.min(dtRaw, 0.1);
    const s = this.state;
    this.t += dt;
    s.flood = 0.5 - 0.5 * Math.cos((this.t / 40) * Math.PI * 2);
    let changed = false;

    s.msgs.forEach((m, i) => {
      if (m.status === 'queued') {
        m.life -= dt / 10;
        if (m.life <= 0) {
          m.life = 0; m.status = 'expired'; m.back = 1.6;
          s.expired++; s.last = { kind: 'expired', idx: i, at: this.t }; changed = true;
        }
      } else {
        m.back -= dt;
        if (m.back <= 0) { m.status = 'queued'; m.life = 0.75 + Math.random() * 0.25; changed = true; }
      }
    });
    s.order = s.msgs
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => m.status === 'queued')
      .sort((a, b) => MSGS[a.i].pri - MSGS[b.i].pri || a.m.life - b.m.life)
      .map(({ i }) => i);

    if (s.open) {
      s.windowLeft -= dt;
      this.sendClock += dt;
      if (this.sendClock >= SEND_EVERY && s.order.length) {
        this.sendClock = 0;
        const i = s.order[0];
        const m = s.msgs[i];
        m.status = 'sent'; m.back = 2.4;
        s.sends.push(i); s.sent++;
        s.last = { kind: 'sent', idx: i, at: this.t };
        changed = true;
      }
      if (s.windowLeft <= 0) { s.open = false; s.nextIn = CLOSED_S; changed = true; }
    } else {
      s.nextIn -= dt;
      if (s.nextIn <= 0) this.open();
    }
    // DOM overlay refreshes on events plus ~6 times a second for the timers.
    if (changed || Math.floor(this.t * 6) !== Math.floor((this.t - dt) * 6)) this.emit();
  }
}
