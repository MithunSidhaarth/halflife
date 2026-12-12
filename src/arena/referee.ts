/**
 * The referee: a real HLNode (the same class every phone runs) enrolled with the
 * live hub. Every downlink frame goes through its verify path; the referee only
 * watches what that code decided and names it. It never decides anything itself.
 */
import { hex as toHex } from '../halflife/core/bytes';
import { BROADCAST, F_V2, T } from '../halflife/core/frame';
import type { Bus, Dir, Handler } from '../halflife/net/bus';
import { HLNode, type SecEvent } from '../halflife/runtime/node';
import { Observable, parse } from '../halflife/runtime/proto';

export type VerdictName =
  | 'DUPLICATE' | 'KEY ERASED' | 'NO KEY' | 'LATE KEY' | 'TAG FAIL' | 'EXPIRED' | 'DOWNGRADE'
  | 'QUORUM FAIL' | 'MALFORMED' | 'NOT HUB' | 'SEALED' | 'BREACH' | 'DELIVERED' | 'BLOCKED';

export const WHY: Record<VerdictName, string> = {
  DUPLICATE: 'Same (src, session, seq) was processed in the last 10 s. Once, never twice.',
  'KEY ERASED': 'Its forward key was erased 10 s after the alert formed. Nothing left can open it.',
  'NO KEY': 'Dated into the future. That epoch’s key does not exist yet, so it cannot fire early.',
  'LATE KEY': 'Keyed to a release key the hub already published. A public key proves nothing (TESLA rule).',
  'TAG FAIL': 'The 64-bit EMBER-2 tag does not match. One changed bit is enough.',
  EXPIRED: 'Its signed birth time is over 10 s old. Retries cannot extend a life.',
  DOWNGRADE: 'An EMBER-0 frame while the city runs EMBER-2. Refused outright.',
  'QUORUM FAIL': 'Made-up approvals rebuild the wrong key. The alert stays sealed; real guardians can still fire it.',
  MALFORMED: 'Broken framing or checksum. Dropped at the link layer.',
  'NOT HUB': 'Not from the hub this streetlight enrolled with. Ignored.',
  SEALED: 'Held sealed until the hub discloses its release key.',
  BREACH: 'Accepted and shown to the city. EMBER-0 has no tag, no replay window, no expiry.',
  DELIVERED: 'Alerts kept landing through the jam: ACK, retry and repair did their job.',
  BLOCKED: 'Nothing got through.',
};

export const isBlocked = (v: VerdictName) => v !== 'BREACH' && v !== 'SEALED';

const SEC_TO_VERDICT: Record<string, VerdictName> = {
  DUPLICATE: 'DUPLICATE', 'KEY ERASED': 'KEY ERASED', 'NO KEY': 'NO KEY', 'LATE KEY': 'LATE KEY',
  'TAG FAIL': 'TAG FAIL', 'QUORUM FAIL': 'QUORUM FAIL', EXPIRED: 'EXPIRED', DOWNGRADE: 'DOWNGRADE',
};

export interface Judgment {
  verdict: VerdictName;
  detail: string;
  at: number;
  final: boolean;
}

/** A bus that hands the node's downlink to us instead of subscribing for itself. */
class Tap implements Bus {
  readonly name = 'tap';
  h: Handler | null = null;
  private net: Bus;
  constructor(net: Bus) {
    this.net = net;
  }
  send(dir: Dir, wire: Uint8Array) {
    this.net.send(dir, wire);
  }
  listen(_dirs: Dir[], h: Handler) {
    this.h = h;
    return () => {
      this.h = null;
    };
  }
  close() {}
}

interface Pending {
  key: string;
  seq: number;
  payloadHex: string;
  since: number;
  at: number;
  quorum?: boolean;
  done: (j: Judgment) => void;
}

export class Referee extends Observable {
  readonly node: HLNode;
  private tap: Tap;
  private events: SecEvent[] = [];
  private pending: Pending[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private clock: () => number;
  /** Local link loss for the jam attack (0..1). Applied before the node hears anything. */
  loss = 0;
  jammedDrops = 0;

  constructor(net: Bus, opts: { name?: string; clock?: () => number } = {}) {
    super();
    this.clock = opts.clock ?? Date.now;
    this.tap = new Tap(net);
    this.node = new HLNode(this.tap, { name: opts.name ?? 'Arena referee', virtual: true, clock: this.clock });
    this.node.onSecurity = (ev) => this.events.push(ev);
  }

  async start(intervalMs = 100) {
    await this.node.start(intervalMs);
    if (intervalMs > 0) this.timer = setInterval(() => this.settle(), intervalMs);
  }
  stop() {
    this.node.stop();
    if (this.timer) clearInterval(this.timer);
  }

  /** Feed ordinary traffic (hub frames) through the node. */
  hear(wire: Uint8Array) {
    if (this.loss > 0 && Math.random() < this.loss) {
      this.jammedDrops++;
      return;
    }
    this.tap.h?.(wire, 'down');
  }

  /**
   * Feed an attacker's frame and report what the real verify path decided.
   * Sealed frames resolve later (when the release key is disclosed) through `onFinal`.
   */
  judge(wire: Uint8Array, onFinal: (j: Judgment) => void): Judgment {
    const now = this.clock();
    const f = parse(wire);
    if (typeof f === 'string') return this.out({ verdict: 'MALFORMED', detail: `decoder said: ${f}`, at: now, final: true }, onFinal);
    const n = this.node;
    if (!n.hub || (f.dst !== BROADCAST && f.dst !== n.id)) return this.out({ verdict: 'NOT HUB', detail: 'not addressed to this city', at: now, final: true }, onFinal);
    if (f.src !== n.hub.id || f.sess !== n.hub.sess) return this.out({ verdict: 'NOT HUB', detail: `src ${f.src.toString(16)} is not the enrolled hub`, at: now, final: true }, onFinal);

    const isQ = f.type === T.QUORUM && f.payload.length >= 2;
    const target = isQ ? (f.payload[0] << 8) | f.payload[1] : f.seq;
    const key = `${f.src}:${f.sess}:${target}`;
    const before = this.events.length;
    const topBefore = n.alerts[0];
    const sealedBefore = n.sealed.get(key)?.length ?? 0;
    this.tap.h?.(wire, 'down'); // synchronous: the node's verify path runs right here
    const ev = this.events.slice(before).find((e) => SEC_TO_VERDICT[e.name]);
    if (ev) return this.out({ verdict: SEC_TO_VERDICT[ev.name], detail: ev.detail, at: now, final: true }, onFinal);
    const a = n.alerts[0];
    if (a && a !== topBefore && a.state === 'open') {
      return this.out({ verdict: 'BREACH', detail: `streetlights now show: "${a.text}"`, at: now, final: true }, onFinal);
    }
    if (isQ) {
      if (!n.sealed.has(key)) return this.out({ verdict: 'DUPLICATE', detail: `crowd alert ${target} is not waiting for approvals (already fired or gone); fake shares ignored`, at: now, final: true }, onFinal);
      this.pending.push({ key, seq: target, payloadHex: '', since: before, at: now - 15_000, done: onFinal, quorum: true });
      return { verdict: 'SEALED', detail: `shares wait for R[${f.epoch + f.rel}]`, at: now, final: false };
    }
    const sealedAfter = n.sealed.get(key)?.length ?? 0;
    if (sealedAfter > sealedBefore) {
      this.pending.push({ key, seq: f.seq, payloadHex: toHex(f.payload), since: before, at: now, done: onFinal });
      return { verdict: 'SEALED', detail: `held until R[${f.epoch + f.rel}] is disclosed`, at: now, final: false };
    }
    if ((f.flags & F_V2) === 0 && n.mode === 'v2') return this.out({ verdict: 'DOWNGRADE', detail: 'EMBER-0 while the city runs EMBER-2', at: now, final: true }, onFinal);
    return this.out({ verdict: 'DUPLICATE', detail: 'dropped: already held or processed', at: now, final: true }, onFinal);
  }

  private out(j: Judgment, cb: (j: Judgment) => void) {
    cb(j);
    this.changed();
    return j;
  }

  /** Resolve sealed attacker frames once the node has opened or rejected them. */
  settle() {
    const n = this.node;
    const now = this.clock();
    this.pending = this.pending.filter((p) => {
      const ev = this.events.slice(p.since).find((e) => SEC_TO_VERDICT[e.name] && e.detail.includes(`seq ${p.seq} `));
      if (ev) {
        p.done({ verdict: SEC_TO_VERDICT[ev.name], detail: ev.detail, at: now, final: true });
        return false;
      }
      if (n.sealed.has(p.key)) return true;
      if (p.quorum) {
        const opened = n.alerts.some((a) => a.state === 'open' && a.msgId > 0 && a.receivedAt >= p.at);
        p.done(
          opened
            ? { verdict: 'DUPLICATE', detail: 'real guardians had already approved; the fake shares were never used', at: now, final: true }
            : { verdict: 'EXPIRED', detail: 'the alert never opened and died with its keys', at: now, final: true },
        );
        return false;
      }
      {
        const opened = n.alerts.find((a) => a.state === 'open' && a.cipherHex === p.payloadHex);
        if (opened) p.done({ verdict: 'BREACH', detail: `streetlights now show: "${opened.text}"`, at: now, final: true });
        else p.done({ verdict: 'DUPLICATE', detail: 'the genuine copy opened first; this one was discarded', at: now, final: true });
      }
      return false;
    });
    if (this.events.length > 400) {
      const cut = this.events.length - 200;
      this.events.splice(0, cut);
      for (const p of this.pending) p.since = Math.max(0, p.since - cut);
    }
    this.changed();
  }
}
