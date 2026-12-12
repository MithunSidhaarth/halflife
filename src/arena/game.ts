/** Big-screen side of the arena: referee + scoreboard. Runs in the ?hl=arena tab. */
import { dec, fromB64 } from '../halflife/core/bytes';
import type { Bus } from '../halflife/net/bus';
import { Observable } from '../halflife/runtime/proto';
import { netBus, roomCode } from '../halflife/ui/session';
import type { AttackKind } from './attacks';
import { arenaLink, type ArenaLink } from './net';
import { Referee, isBlocked, type Judgment, type VerdictName } from './referee';

export interface Attempt {
  id: string;
  pid: string;
  who: string;
  kind: AttackKind;
  note: string;
  wire: Uint8Array | null;
  at: number;
  verdict: VerdictName | null;
  detail: string;
  final: boolean;
  mode: 'v0' | 'v2';
}

export interface Player {
  pid: string;
  who: string;
  attempts: number;
  breaches: number;
  score: number;
  kinds: Set<AttackKind>;
  lastAt: number;
}

export interface PhoneVerdict {
  node: number;
  name: string;
  reason: string;
  detail: string;
  t: number;
}

export const POINTS = { attempt: 10, newKind: 25, breach: 250 };

export class Game extends Observable {
  readonly room = roomCode();
  readonly ref: Referee;
  readonly attempts: Attempt[] = [];
  readonly players = new Map<string, Player>();
  readonly tally: Partial<Record<VerdictName, number>> = {};
  readonly phones: PhoneVerdict[] = [];
  readonly phoneTally: Record<string, number> = {};
  jamUntil = 0;
  private link: ArenaLink;
  private bus: Bus;
  private expect = new Map<string, Attempt>(); // wire b64 -> attempt
  private lastPublic = '';

  constructor() {
    super();
    this.bus = netBus(this.room, ['down', 'verdict']);
    this.ref = new Referee(this.bus, { name: 'Arena referee' });
    this.link = arenaLink(this.room);
  }

  async start() {
    await this.ref.start(100);
    this.bus.listen(['down'], (w) => this.onRadio(w));
    this.bus.listen(['verdict'], (w) => this.onPhoneVerdict(w));
    this.link.on((m) => {
      if (m.t === 'hello') this.player(m.pid, m.who);
      if (m.t === 'attempt') this.onAttempt(m);
    });
    setInterval(() => this.tick(), 250);
  }

  get mode() {
    return this.ref.node.mode;
  }

  private player(pid: string, who: string) {
    let p = this.players.get(pid);
    if (!p) {
      p = { pid, who, attempts: 0, breaches: 0, score: 0, kinds: new Set(), lastAt: Date.now() };
      this.players.set(pid, p);
    }
    p.who = who || p.who;
    this.changed();
    return p;
  }

  private onAttempt(m: Extract<import('./net').ArenaMsg, { t: 'attempt' }>) {
    const a: Attempt = {
      id: m.id, pid: m.pid, who: m.who, kind: m.kind, note: m.note, wire: m.wire ? fromB64(m.wire) : null, at: Date.now(),
      verdict: null, detail: '', final: false, mode: this.mode,
    };
    this.attempts.unshift(a);
    if (this.attempts.length > 60) this.attempts.pop();
    const p = this.player(m.pid, m.who);
    p.attempts++;
    p.lastAt = Date.now();
    p.score += POINTS.attempt;
    if (!p.kinds.has(m.kind)) {
      p.kinds.add(m.kind);
      p.score += POINTS.newKind;
    }
    if (m.kind === 'jam') return this.startJam(a);
    if (m.wire) this.expect.set(m.wire, a);
    // If the radio copy never shows up (lost on the way), judge the bytes we were told about.
    setTimeout(() => {
      if (m.wire && this.expect.get(m.wire) === a) {
        this.expect.delete(m.wire);
        this.judge(a);
      }
    }, 2500);
    this.changed();
  }

  private onRadio(w: Uint8Array) {
    const key = b64key(w);
    const a = this.expect.get(key);
    if (a) {
      this.expect.delete(key);
      this.judge(a);
    } else this.ref.hear(w);
  }

  private judge(a: Attempt) {
    if (!a.wire) return;
    const apply = (j: Judgment) => this.resolve(a, j);
    const first = this.ref.judge(a.wire, apply);
    if (!first.final) apply(first);
  }

  private resolve(a: Attempt, j: Judgment) {
    a.verdict = j.verdict;
    a.detail = j.detail;
    a.final = j.final;
    const p = this.players.get(a.pid);
    if (j.final) {
      this.tally[j.verdict] = (this.tally[j.verdict] ?? 0) + 1;
      if (j.verdict === 'BREACH' && p) {
        p.breaches++;
        p.score += POINTS.breach;
      }
    }
    this.link.send({ t: 'result', id: a.id, pid: a.pid, verdict: j.verdict, detail: j.detail, final: j.final, score: p?.score ?? 0 });
    this.changed();
  }

  private jamStart = { drops: 0, opened: 0, attempt: null as Attempt | null };
  private startJam(a: Attempt) {
    this.jamUntil = Date.now() + 8000;
    this.ref.loss = 0.6;
    this.jamStart = { drops: this.ref.jammedDrops, opened: this.openedCount(), attempt: a };
    this.resolve(a, { verdict: 'SEALED', detail: 'jamming: 60% of frames dropped for 8 s', at: Date.now(), final: false });
  }
  private openedCount() {
    return this.ref.node.alerts.filter((x) => x.state === 'open').length + this.ref.node.counts.processed;
  }

  private tick() {
    const now = Date.now();
    if (this.jamUntil && now >= this.jamUntil) {
      this.jamUntil = 0;
      this.ref.loss = 0;
      const a = this.jamStart.attempt!;
      const dropped = this.ref.jammedDrops - this.jamStart.drops;
      const got = this.openedCount() - this.jamStart.opened;
      const alive = this.ref.node.state === 'online';
      this.resolve(a, {
        verdict: alive ? 'DELIVERED' : 'BLOCKED',
        detail: `${dropped} frames dropped. ${alive ? `Streetlight stayed online${got > 0 ? `, ${got} alert${got > 1 ? 's' : ''} still opened` : ''}.` : 'Streetlight lost the hub.'}`,
        at: now,
        final: true,
      });
    }
    // What the streetlights show is public: publish it, so attackers can read it like anyone on the street.
    const top = this.ref.node.alerts.find((x) => x.state === 'open');
    if (top && top.text !== this.lastPublic) {
      this.lastPublic = top.text;
      this.link.send({ t: 'public', text: top.text, v0: top.v0, at: now, mode: this.mode });
    }
    this.changed();
  }

  private onPhoneVerdict(w: Uint8Array) {
    try {
      const v = JSON.parse(dec.decode(w)) as PhoneVerdict;
      if (v.reason === 'HUB LOST' || v.reason === 'RECONNECTED' || v.reason === 'NO KEY YET') return;
      this.phones.unshift({ ...v, t: Date.now() });
      if (this.phones.length > 40) this.phones.pop();
      this.phoneTally[v.reason] = (this.phoneTally[v.reason] ?? 0) + 1;
      this.changed();
    } catch {
      /* not ours */
    }
  }

  leaderboard() {
    return [...this.players.values()].sort((a, b) => b.score - a.score || a.lastAt - b.lastAt);
  }

  blockedRate() {
    const done = this.attempts.filter((a) => a.final && a.kind !== 'jam');
    if (!done.length) return null;
    return done.filter((a) => a.verdict && isBlocked(a.verdict)).length / done.length;
  }
}

/** Key for matching radio bytes to a declared attempt (the phone sends the same base64). */
export function b64key(w: Uint8Array) {
  let s = '';
  for (const x of w) s += String.fromCharCode(x);
  return btoa(s);
}
