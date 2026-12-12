// The hero's looping story. A visual telling of the HALF-LIFE rule, not the protocol
// itself (that lives in the core): a command is unreadable before its key is disclosed,
// readable for 10 s, then the key is erased and every replay fails.

export type Phase = 'locked' | 'live' | 'erased';
export type Attack = { at: number; verdict: 'NO KEY YET' | 'DUPLICATE' | 'KEY ERASED' };

export const LOCK_S = 3.2;
export const LIFE_S = 10;
export const LOOP_S = LOCK_S + LIFE_S + 5;

export class Story {
  t = 0;
  attacks: Attack[] = [];
  private autoFired = false;
  private subs = new Set<() => void>();
  private ver = 0;

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  version = () => this.ver;
  private emit() { this.ver++; this.subs.forEach((f) => f()); }

  get phase(): Phase {
    return this.t < LOCK_S ? 'locked' : this.t < LOCK_S + LIFE_S ? 'live' : 'erased';
  }
  /** 1 → 0 over the key's life; 1 while locked (not yet born), 0 once erased. */
  get life() {
    const p = this.phase;
    return p === 'locked' ? 1 : p === 'live' ? 1 - (this.t - LOCK_S) / LIFE_S : 0;
  }
  /** Seconds since the key was disclosed (drives the light wave). */
  get sinceRelease() { return this.t - LOCK_S; }
  get lastAttack() { const a = this.attacks[this.attacks.length - 1]; return a && this.t - a.at < 2.6 && this.t >= a.at ? a : null; }

  /** A rival replays the captured EVACUATE frame. */
  replay() {
    const p = this.phase;
    this.attacks.push({ at: this.t, verdict: p === 'locked' ? 'NO KEY YET' : p === 'live' ? 'DUPLICATE' : 'KEY ERASED' });
    if (this.attacks.length > 12) this.attacks.shift();
    this.emit();
  }

  tick(dtRaw: number) {
    const dt = Math.min(dtRaw, 0.1);
    const before = this.t;
    this.t += dt;
    if (!this.autoFired && this.t > LOCK_S + LIFE_S + 1.6) { this.autoFired = true; this.replay(); }
    if (this.t >= LOOP_S) { this.t = 0; this.autoFired = false; this.attacks = []; }
    if (Math.floor(this.t * 8) !== Math.floor(before * 8)) this.emit();
  }
}

const HEX = '0123456789abcdef';
/** Scrambled bytes for a locked/erased command, stable per tick bucket. */
export function noise(n: number, seed: number) {
  let s = (seed * 9301 + 49297) % 233280;
  let out = '';
  for (let i = 0; i < n; i++) {
    s = (s * 9301 + 49297) % 233280;
    out += HEX[s % 16];
    s = (s * 9301 + 49297) % 233280;
    out += HEX[s % 16];
    if (i < n - 1) out += ' ';
  }
  return out;
}
