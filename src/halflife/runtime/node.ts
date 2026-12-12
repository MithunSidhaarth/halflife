/**
 * A HALF-LIFE node: a phone (or a virtual node in the hub tab) acting as a
 * streetlight. PS1 client, PS2 uplink queue, PS3 mesh member, PS4 key holder.
 */
import { Scheduler, type Message } from '../../core/scheduler';
import { concat, enc, hex, put16, put32, u16, u32 } from '../core/bytes';
import { v0Xor } from '../core/ember';
import { ForwardChain, ReverseVerifier, messageKey } from '../core/chains';
import { BROADCAST, F_V2, type Frame } from '../core/frame';
import type { Bus } from '../net/bus';
import {
  ACK_TIMEOUT_MS, HB_MS, HUB_TIMEOUT_MS, K, LIFETIME_MS, Observable, S, S_NAME, T, TX_SLOT_MS,
  asRetransmit, dataPt, deriveKdev, ecdhPair, epochOf, epochStart, fingerprint, hex4, openFrame, parse, rawPub,
  readData, sealFrame, wireOf, type Head,
} from './proto';

export type NodeState = 'searching' | 'joining' | 'online' | 'hub-lost' | 'evicted';

export interface Alert {
  msgId: number;
  text: string;
  prio: number;
  formedAt: number; // hub time
  deadline: number;
  receivedAt: number;
  openedAt: number | null;
  releaseAt: number;
  state: 'sealed' | 'open';
  cipherHex: string;
  via: 'broadcast' | 'repair' | 'unicast';
  v0: boolean;
  hop: number;
  replayed?: boolean;
  /** Zone-scoped alert: seats that must act. Undefined = whole city. */
  zone?: number[];
  /** False when this light is outside the alert's zone (it ACKs but stays calm). */
  inZone: boolean;
}

export interface SecEvent {
  t: number;
  code: S;
  name: string;
  detail: string;
}

interface Sealed {
  f: Frame;
  wire: Uint8Array;
  at: number;
}

interface Up {
  kind: K;
  text: string;
  msgId: number;
  wire?: Uint8Array;
  seq?: number;
}

export interface NodeOptions {
  name?: string;
  virtual?: boolean;
  clock?: () => number;
}

export class HLNode extends Observable {
  readonly id = 1 + Math.floor(Math.random() * 0xfffd);
  sess = Math.floor(Math.random() * 0xffff);
  readonly name: string;
  readonly virtual: boolean;
  state: NodeState = 'searching';

  hub: { id: number; sess: number; pub: Uint8Array; fp: string; t0: number } | null = null;
  mode: 'v0' | 'v2' = 'v2';
  hop = 255;
  seat = -1;
  offset = 0; // hub clock - local clock
  lastBeaconAt = 0;
  beaconEpoch = -1;
  joinedAt = 0;
  lostAt = 0;
  lostCount = 0;

  readonly alerts: Alert[] = [];
  readonly sealed = new Map<string, Sealed[]>(); // candidates per seq: a forged copy can't crowd out the real one
  readonly sec: SecEvent[] = [];
  readonly counts = { processed: 0, duplicates: 0, keyErased: 0, tagFail: 0, expired: 0, late: 0 };
  readonly erasures: { epoch: number; at: number }[] = [];
  readonly sched = new Scheduler({ capacity: 6 });

  private keys: CryptoKeyPair | null = null;
  private pub: Uint8Array | null = null;
  kdev: Uint8Array | null = null;
  private chains: ForwardChain[] = [];
  rver: ReverseVerifier | null = null;
  private gk0: Uint8Array | null = null;
  private seq = 1;
  private msgId = 1;
  private seen = new Map<string, number>(); // src:sess:seq -> expiry (hub time)
  private seenMsg = new Set<number>();
  private ups = new Map<string, Up>();
  private inflight = new Map<number, { m: Message; sentAt: number }>();
  private nextJoinAt = 0;
  private nextHbAt = 0;
  private nextTxAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private off: () => void = () => {};
  private joining = false;
  /** When true the node stops talking (virtual "pull the plug"). */
  muted = false;
  /** Cut off both ways but still running (judge test T4: both sides must notice). */
  isolated = false;
  /** Rogue mode (lab): uplinks carry a broken tag. */
  rogue = false;

  readonly bus: Bus;
  constructor(bus: Bus, opts: NodeOptions = {}) {
    super();
    this.bus = bus;
    this.name = (opts.name || `Light ${hex4(this.id)}`).slice(0, 24);
    this.virtual = !!opts.virtual;
    this.clock = opts.clock ?? Date.now;
  }
  private clock: () => number;

  async start(intervalMs = 50) {
    this.keys = await ecdhPair();
    this.pub = await rawPub(this.keys);
    this.off = this.bus.listen(['down'], (w) => void this.onDown(w));
    if (intervalMs > 0) this.timer = setInterval(() => this.tick(), intervalMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.off();
  }

  /** Estimated hub time. */
  hubNow() {
    return this.clock() + this.offset;
  }
  epoch() {
    return this.hub ? epochOf(this.hubNow(), this.hub.t0) : 0;
  }

  heldEpochs(): number[] {
    const s = new Set<number>();
    for (const c of this.chains) for (const e of c.held()) s.add(e);
    return [...s].sort((a, b) => a - b);
  }

  private F(e: number): Uint8Array | undefined {
    let found: Uint8Array | undefined;
    for (const c of this.chains) if (c.has(e)) found = c.get(e);
    return found;
  }

  // ------------------------------------------------------------------ loop

  tick() {
    const local = this.clock();
    if (this.muted) return;
    if (this.state === 'evicted') return;
    if (this.hub) {
      const e = this.epoch();
      for (const c of this.chains) for (const gone of c.advance(e)) this.erasures.push({ epoch: gone, at: local });
      while (this.erasures.length > 40) this.erasures.shift();
      // drop chains that are fully erased and superseded
      this.chains = this.chains.filter((c, i) => i === this.chains.length - 1 || c.held().length > 0);

      if (this.state === 'joining' && local >= this.nextJoinAt && !this.joining) void this.sendJoin();
      if (this.state === 'online' && local - this.lastBeaconAt > HUB_TIMEOUT_MS) {
        this.state = 'hub-lost';
        this.lostAt = local;
        this.lostCount++;
        this.security(S.HUB_LOST, `no beacon for ${((local - this.lastBeaconAt) / 1000).toFixed(1)} s`, false);
      }
      if (this.state === 'online' && local >= this.nextHbAt) this.heartbeat(local);
      this.uplinkLoop();
      this.trySealed();
      const hn = this.hubNow();
      for (const [k, exp] of this.seen) if (exp < hn) this.seen.delete(k);
    }
    this.changed();
  }

  // ------------------------------------------------------------------ uplink

  /** Send a message to the hub (PS1 bidirectional, PS2 on the node side). */
  say(text: string, prio = 5, kind: K = K.TEXT) {
    const now = this.hubNow();
    const msgId = this.msgId++;
    const id = `N${msgId}`;
    this.ups.set(id, { kind, text, msgId });
    this.sched.enqueue({ id, label: text, priority: prio, kind: 'unicast', dest: 'hub', formedAt: now }, now);
    this.changed();
  }

  private uplinkLoop() {
    const now = this.hubNow();
    for (const [seq, inf] of this.inflight)
      if (now - inf.sentAt > ACK_TIMEOUT_MS) {
        this.inflight.delete(seq);
        this.sched.retry(inf.m, now, 200 * inf.m.attempts);
      }
    if (this.state !== 'online' || !this.kdev || now < this.nextTxAt) return;
    const m = this.sched.dispatch(now);
    if (!m) return;
    this.nextTxAt = now + TX_SLOT_MS;
    const up = this.ups.get(m.id)!;
    if (up.wire) {
      this.send(asRetransmit(up.wire));
    } else {
      const h = this.head(T.DATA, m.priority);
      const fe = epochOf(m.formedAt, this.hub!.t0);
      const f = this.seal({ ...h, epoch: fe, ms: m.formedAt - epochStart(fe, this.hub!.t0) }, dataPt(up.kind, up.msgId, up.text));
      up.wire = wireOf(f);
      up.seq = f.seq;
      this.send(up.wire);
    }
    this.inflight.set(up.seq!, { m, sentAt: now });
  }

  private head(type: T, prio: number, ack = 0): Head {
    const hn = this.hubNow();
    const t0 = this.hub?.t0 ?? 0;
    const e = epochOf(hn, t0);
    const seq = this.seq;
    this.seq = (this.seq + 1) & 0xffff || 1;
    return {
      type, flags: F_V2 | (this.virtual ? 0x80 : 0), src: this.id, dst: this.hub?.id ?? BROADCAST, sess: this.sess, seq, ack,
      epoch: e, ms: Math.max(0, Math.min(999, hn - epochStart(e, t0))), rel: 0, prio,
    };
  }

  private seal(h: Head, pt: Uint8Array): Frame {
    const f = sealFrame(this.kdev!, h, pt);
    if (this.rogue) f.payload[0] ^= 0x20; // insider gone bad: flips a bit after sealing
    return f;
  }

  private send(w: Uint8Array) {
    if (!this.muted && !this.isolated) this.bus.send('up', w);
  }

  private heartbeat(local: number) {
    this.nextHbAt = local + HB_MS;
    const p = new Uint8Array(5);
    put32(p, 0, this.beaconEpoch);
    p[4] = this.hop;
    this.send(wireOf(this.seal(this.head(T.HB, 1), p)));
  }

  private ack(f: Frame, msgId: number) {
    const p = new Uint8Array(2);
    put16(p, 0, msgId);
    this.send(wireOf(this.seal(this.head(T.ACK, 7, f.seq), p)));
  }

  /** Public hook: every accept/reject decision this node makes about a security-relevant frame. */
  onSecurity?: (ev: SecEvent) => void;

  private security(code: S, detail: string, report = true) {
    const ev: SecEvent = { t: this.clock(), code, name: S_NAME[code], detail };
    this.sec.push(ev);
    this.onSecurity?.(ev);
    if (this.sec.length > 30) this.sec.shift();
    if (report && this.kdev && this.state === 'online') {
      const p = concat(Uint8Array.of(code), enc.encode(detail.slice(0, 60)));
      this.send(wireOf(this.seal(this.head(T.SEC, 6), p)));
    }
  }

  private async sendJoin() {
    if (!this.hub || !this.pub) return;
    this.joining = true;
    this.nextJoinAt = this.clock() + 1500;
    const h = this.head(T.JOIN, 7);
    const p = concat(this.pub, enc.encode(this.name));
    this.send(wireOf({ ...h, dst: this.hub.id, payload: p, tag: new Uint8Array(8) }));
    if (!this.kdev && this.keys) this.kdev = await deriveKdev(this.keys, this.hub.pub);
    this.joining = false;
  }

  // ------------------------------------------------------------------ downlink

  private async onDown(wire: Uint8Array) {
    if (this.muted || this.isolated || this.state === 'evicted') return;
    const f = parse(wire);
    if (typeof f === 'string') return;
    if (f.dst !== BROADCAST && f.dst !== this.id) return;
    const local = this.clock();

    if (f.type === T.BEACON) return this.onBeacon(f, local);
    if (!this.hub || f.src !== this.hub.id) return;

    switch (f.type) {
      case T.WELCOME:
        return this.onWelcome(f, local);
      case T.ROUTE:
        for (let i = 0; i + 3 <= f.payload.length; i += 3) if (u16(f.payload, i) === this.id) this.hop = f.payload[i + 2];
        return;
      case T.DATA:
        return this.onData(f, wire, local);
      case T.ACK: {
        if (!this.kdev) return;
        if (!openFrame(this.kdev, f)) return;
        const inf = this.inflight.get(f.ack);
        if (inf) {
          this.inflight.delete(f.ack);
          this.sched.deliver(inf.m, this.hubNow());
        }
        return;
      }
      case T.REKEY: {
        if (!this.kdev || this.dedup(f)) return;
        const pt = openFrame(this.kdev, f);
        if (!pt) return this.security(S.TAG_FAIL, 'forged re-key');
        this.markSeen(f);
        const e = u32(pt, 0);
        this.chains.push(new ForwardChain(pt.slice(4, 20), e));
        this.ack(f, 0);
        return;
      }
      case T.EVICT: {
        if (!this.kdev) return;
        const pt = openFrame(this.kdev, f);
        if (!pt) return this.security(S.TAG_FAIL, 'forged evict');
        this.state = 'evicted';
        for (const c of this.chains) c.wipe();
        this.chains = [];
        this.kdev = null;
        this.changed();
        return;
      }
    }
  }

  private onBeacon(f: Frame, local: number) {
    const p = f.payload;
    if (p.length < 23 + 65) return;
    const t0 = u16(p, 0) * 2 ** 32 + u32(p, 2);
    const r = p.slice(6, 22);
    const mode = p[22] === 2 ? 'v2' : 'v0';
    const pub = p.slice(23, 23 + 65);
    const hubTime = t0 + f.epoch * 1000 + f.ms;

    if (!this.hub || this.hub.sess !== f.sess || this.hub.id !== f.src) {
      // Discovery: the first beacon we hear tells us who the hub is. Nothing was configured.
      if (this.hub && this.state !== 'searching') this.resetSession();
      this.hub = { id: f.src, sess: f.sess, pub, fp: fingerprint(pub), t0 };
      this.offset = hubTime - local;
      this.state = 'joining';
      this.nextJoinAt = 0;
    }
    // Clock: the largest (hub - local) sample is the least delayed one. Let it relax slowly if the clock jumps.
    const sample = hubTime - local;
    this.offset = sample > this.offset || this.offset - sample > 2000 ? sample : this.offset - 0.5;
    if (this.rver && !this.rver.accept(f.epoch, r)) return; // forged beacon: R doesn't hash back to the anchor
    this.mode = mode;
    this.lastBeaconAt = local;
    this.beaconEpoch = f.epoch;
    if (this.state === 'hub-lost') {
      this.state = 'online';
      this.security(S.RECONNECTED, `hub back after ${((local - this.lostAt) / 1000).toFixed(1)} s`);
      this.nextHbAt = 0;
    }
    this.trySealed();
  }

  private resetSession() {
    this.kdev = null;
    this.chains = [];
    this.rver = null;
    this.sess = Math.floor(Math.random() * 0xffff);
    this.seen.clear();
    this.hop = 255;
  }

  private onWelcome(f: Frame, local: number) {
    if (!this.kdev || this.state === 'online') return;
    const pt = openFrame(this.kdev, f);
    if (!pt) return;
    const e = u32(pt, 0);
    this.chains = [new ForwardChain(pt.slice(4, 20), e)];
    this.rver = new ReverseVerifier(pt.slice(24, 40), u32(pt, 20));
    this.gk0 = pt.slice(40, 56);
    this.seat = u16(pt, 56);
    this.state = 'online';
    this.joinedAt = local;
    this.lastBeaconAt = local;
    this.nextHbAt = 0;
  }

  private key(f: Frame) {
    return `${f.src}:${f.sess}:${f.seq}`;
  }
  private dedup(f: Frame) {
    return this.seen.has(this.key(f));
  }
  private markSeen(f: Frame) {
    const formed = this.hub!.t0 + f.epoch * 1000 + f.ms;
    this.seen.set(this.key(f), formed + LIFETIME_MS + 1000);
  }

  private onData(f: Frame, wire: Uint8Array, local: number) {
    if (!this.hub || this.state === 'joining' || this.state === 'searching') return;
    const formed = this.hub.t0 + f.epoch * 1000 + f.ms;
    const isV2 = (f.flags & F_V2) !== 0;

    // 1. PS1 duplicate detection / PS4 replay window (only remembers 10 s: older frames die at step 3).
    if (isV2 && this.dedup(f)) {
      this.counts.duplicates++;
      this.security(S.DUPLICATE, `seq ${f.seq} already processed`);
      if (f.dst === this.id && this.kdev && openFrame(this.kdev, f)) this.ack(f, 0);
      return;
    }

    // Unicast (ping, repair): device key.
    if (f.dst === this.id) {
      if (!this.kdev) return;
      const pt = openFrame(this.kdev, f);
      if (!pt) {
        this.counts.tagFail++;
        return this.security(S.TAG_FAIL, `seq ${f.seq} failed its tag`);
      }
      if (this.hubNow() - formed > LIFETIME_MS) {
        this.counts.expired++;
        return this.security(S.EXPIRED, `formed ${((this.hubNow() - formed) / 1000).toFixed(1)} s ago`);
      }
      this.markSeen(f);
      const d = readData(pt);
      this.ack(f, d.msgId);
      this.counts.processed++;
      if (d.kind === K.PING) this.say(`pong: ${d.text}`, 6, K.PONG);
      if (d.kind === K.REPAIR || d.kind === K.ALERT || d.kind === K.ZALERT) this.show(d.msgId, d.text, f, formed, local, 'repair', wire, false, d.zone);
      else this.lastUnicast = { text: d.text, at: local, seq: f.seq };
      this.changed();
      return;
    }

    // Broadcast alert.
    if (!isV2) {
      if (this.mode === 'v2') {
        this.security(S.DOWNGRADE, 'EMBER-0 frame while the city runs EMBER-2');
        return;
      }
      if (!this.gk0) return;
      const pt = v0Xor(this.gk0, f.seq, f.payload);
      const d = readData(pt);
      // v0 has no window, no expiry, no tag: everything is "valid".
      this.counts.processed++;
      this.show(d.msgId, d.text, f, formed, local, 'broadcast', wire, true, d.zone);
      return;
    }

    // 2. Key still exists? (the forward key is erased 10-11 s after formation)
    const F = this.F(f.epoch);
    if (!F) {
      const oldest = Math.min(...this.heldEpochs());
      if (f.epoch < oldest) {
        this.counts.keyErased++;
        return this.security(S.KEY_ERASED, `F[${f.epoch}] erased ${((this.hubNow() - formed) / 1000).toFixed(1)} s after forming`);
      }
      return this.security(S.NO_KEY, `no key for epoch ${f.epoch}`, false);
    }
    // 3. TESLA rule: the release key must still be secret when the frame arrives,
    //    otherwise anyone who saw R[r] (every node did) could have forged it.
    const r = f.epoch + f.rel;
    if ((this.rver?.latest ?? -1) >= r) {
      this.counts.late++;
      return this.security(S.LATE, `R[${r}] was already public when this arrived`);
    }
    // 4. Sealed: hold it. Nobody, this phone included, can open it until R[r] is disclosed.
    const list = this.sealed.get(this.key(f));
    if (list) {
      if (list.length < 4) list.push({ f, wire, at: local });
    } else {
      this.sealed.set(this.key(f), [{ f, wire, at: local }]);
      this.preview(f, formed, local, r);
    }
  }

  lastUnicast: { text: string; at: number; seq: number } | null = null;

  private trySealed() {
    if (!this.rver || !this.hub) return;
    for (const [k, list] of this.sealed) {
      const s0 = list[0];
      const r = s0.f.epoch + s0.f.rel;
      if (this.rver.latest < r) continue;
      this.sealed.delete(k);
      for (const s of list) {
        if (this.dedup(s.f)) break;
        const F = this.F(s.f.epoch);
        const R = this.rver.get(s.f.epoch + s.f.rel);
        const formed = this.hub.t0 + s.f.epoch * 1000 + s.f.ms;
        if (!F || !R) {
          this.counts.keyErased++;
          this.security(S.KEY_ERASED, `key gone before release`);
          continue;
        }
        this.openBroadcast(s.f, s.wire, F, R, formed, this.clock());
      }
    }
  }

  private openBroadcast(f: Frame, wire: Uint8Array, F: Uint8Array, R: Uint8Array, formed: number, local: number) {
    const pt = openFrame(messageKey(F, R), f);
    if (!pt) {
      this.counts.tagFail++;
      this.dropPreview(f);
      return this.security(S.TAG_FAIL, `broadcast seq ${f.seq} failed its tag`);
    }
    if (this.hubNow() - formed > LIFETIME_MS) {
      this.counts.expired++;
      this.dropPreview(f);
      return this.security(S.EXPIRED, `formed ${((this.hubNow() - formed) / 1000).toFixed(1)} s ago`);
    }
    this.markSeen(f);
    const d = readData(pt);
    this.ack(f, d.msgId);
    this.counts.processed++;
    this.show(d.msgId, d.text, f, formed, local, 'broadcast', wire, false, d.zone);
  }

  private preview(f: Frame, formed: number, local: number, r: number) {
    this.alerts.unshift({
      msgId: -f.seq, text: '', prio: f.prio, formedAt: formed, deadline: formed + LIFETIME_MS, receivedAt: local, openedAt: null,
      releaseAt: this.hub!.t0 + r * 1000, state: 'sealed', cipherHex: hex(f.payload), via: 'broadcast', v0: false, hop: this.hop, inZone: true,
    });
    this.trim();
    this.changed();
  }

  private dropPreview(f: Frame) {
    const i = this.alerts.findIndex((a) => a.msgId === -f.seq);
    if (i >= 0) this.alerts.splice(i, 1);
  }

  private show(msgId: number, text: string, f: Frame, formed: number, local: number, via: Alert['via'], _wire: Uint8Array, v0: boolean, zone?: number[]) {
    const sealedIdx = this.alerts.findIndex((a) => a.msgId === -f.seq);
    const replayed = this.seenMsg.has(msgId);
    if (!v0 && replayed) return; // app-level dedup of repair copies
    this.seenMsg.add(msgId);
    const a: Alert = {
      msgId, text, prio: f.prio, formedAt: formed, deadline: formed + LIFETIME_MS, receivedAt: local, openedAt: local,
      releaseAt: this.hub!.t0 + (f.epoch + f.rel) * 1000, state: 'open', cipherHex: hex(f.payload), via, v0, hop: this.hop, replayed: v0 && replayed,
      zone, inZone: !zone || zone.includes(this.seat),
    };
    if (sealedIdx >= 0) this.alerts.splice(sealedIdx, 1, a);
    else this.alerts.unshift(a);
    this.trim();
    this.changed();
  }

  private trim() {
    while (this.alerts.length > 12) this.alerts.pop();
  }

  /** The alert to show full-screen right now. */
  current(): Alert | null {
    const hn = this.hubNow();
    return this.alerts.find((a) => (a.state === 'sealed' ? hn < a.deadline : hn < a.deadline + 1500) && (a.state === 'sealed' || a.openedAt !== null)) ?? null;
  }

  status() {
    return {
      state: this.state, hop: this.hop, epoch: this.epoch(), held: this.heldEpochs(), disclosed: this.rver?.latest ?? -1,
      hub: this.hub ? `${hex4(this.hub.id)} · ${this.hub.fp}` : null,
    };
  }
}
