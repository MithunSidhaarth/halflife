/**
 * A HALF-LIFE node: a phone (or a virtual node in the hub tab) acting as a
 * streetlight. PS1 client, PS2 uplink queue, PS3 mesh member, PS4 key holder.
 */
import { Scheduler, type Message } from '../../core/scheduler';
import { concat, enc, hex, put16, put32, u16, u32 } from '../core/bytes';
import { v0Xor } from '../core/ember';
import { ForwardChain, ReverseVerifier, messageKey, quorumKey } from '../core/chains';
import { combine } from '../core/shamir';
import { BROADCAST, F_QUORUM, F_V2, type Frame } from '../core/frame';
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
  /** Crowd-quorum command: k of n guardians must approve before anyone can open it. */
  quorum?: { k: number; n: number };
  /** Hub-clock instant when every phone sounds its siren together. */
  fireAt?: number;
}

export interface GuardianReq {
  alertSeq: number;
  x: number;
  k: number;
  n: number;
  share: Uint8Array;
  text: string;
  formedAt: number;
  deadline: number;
  approved: boolean;
  autoAt?: number;
}

export interface QuorumState {
  k: number;
  n: number;
  m: number;
  fireAt?: number;
  Q?: Uint8Array;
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
  private later: { at: number; wire: Uint8Array }[] = [];
  private off: () => void = () => {};
  private joining = false;
  /** When true the node stops talking (virtual "pull the plug"). */
  muted = false;
  readonly guardian = new Map<number, GuardianReq>(); // by alert seq
  readonly quorum = new Map<number, QuorumState>(); // by alert seq
  /** Virtual lights approve quorum requests by themselves after a human-ish pause. */
  autoApprove = false;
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
    // second copies of approvals, timed on this node's clock (not a wall-clock timer)
    while (this.later.length && this.later[0].at <= local) this.send(this.later.shift()!.wire);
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
      const hn0 = this.hubNow();
      for (const [seq, g] of this.guardian) {
        if (hn0 > g.deadline + 3000) this.guardian.delete(seq);
        else if (this.autoApprove && !g.approved && g.autoAt && hn0 >= g.autoAt) this.approve(seq);
      }
      for (const [seq] of this.quorum) if (!this.guardian.has(seq) && ![...this.sealed.values()].some((l) => l[0].f.seq === seq) && this.quorum.get(seq)!.fireAt! + 15000 < hn0) this.quorum.delete(seq);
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

  /** Guardian: release this phone's share of the quorum secret to the hub. */
  approve(alertSeq: number) {
    const g = this.guardian.get(alertSeq);
    if (!g || g.approved || !this.kdev || this.state !== 'online') return false;
    if (this.hubNow() >= g.deadline) return false;
    g.approved = true;
    const p = new Uint8Array(19);
    put16(p, 0, alertSeq);
    p[2] = g.x;
    p.set(g.share, 3);
    const h = this.head(T.APPROVE, 7);
    const wire = wireOf(this.seal(h, p));
    this.send(wire);
    // approvals matter: send it twice, the hub ignores the copy
    this.later.push({ at: this.clock() + 400, wire: asRetransmit(wire) });
    this.changed();
    return true;
  }

  pendingApproval(): GuardianReq | null {
    const hn = this.hubNow();
    for (const g of this.guardian.values()) if (hn < g.deadline && !this.quorum.get(g.alertSeq)?.Q) return g;
    return null;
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
      case T.SHARE: {
        if (!this.kdev || this.dedup(f)) return;
        const pt = openFrame(this.kdev, f);
        if (!pt) return this.security(S.TAG_FAIL, 'forged quorum share');
        this.markSeen(f);
        const alertSeq = u16(pt, 0);
        const formed = this.hub.t0 + f.epoch * 1000 + f.ms;
        if (!this.guardian.has(alertSeq))
          this.guardian.set(alertSeq, {
            alertSeq, x: pt[2], k: pt[3], n: pt[4], share: pt.slice(5, 21), text: new TextDecoder().decode(pt.subarray(21)),
            formedAt: formed, deadline: formed + LIFETIME_MS, approved: false, autoAt: this.hubNow() + 700 + Math.random() * 2600,
          });
        this.ack(f, 0);
        this.changed();
        return;
      }
      case T.QUORUM: {
        const p = f.payload;
        if (p.length < 7) return;
        const alertSeq = u16(p, 0);
        const k = p[2];
        const n = p[3];
        const m = p[4];
        const delta = u16(p, 5);
        const formed = this.hub.t0 + f.epoch * 1000 + f.ms;
        const prev = this.quorum.get(alertSeq);
        const st: QuorumState = { k, n, m: Math.max(m, prev?.m ?? 0), fireAt: delta ? formed + delta : prev?.fireAt, Q: prev?.Q };
        if (m >= k && !st.Q && 7 + m * 17 <= p.length) {
          const shares = Array.from({ length: m }, (_, i) => ({ x: p[7 + i * 17], y: p.slice(8 + i * 17, 24 + i * 17) }));
          st.Q = combine(shares.slice(0, k));
        }
        this.quorum.set(alertSeq, st);
        this.trySealed();
        this.changed();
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
      const isQ = (s0.f.flags & F_QUORUM) !== 0;
      const q = isQ ? this.quorum.get(s0.f.seq) : undefined;
      if (isQ && !q?.Q) {
        // still waiting for the crowd; dies with its keys like everything else
        if (this.hubNow() - (this.hub.t0 + s0.f.epoch * 1000 + s0.f.ms) > LIFETIME_MS) {
          this.sealed.delete(k);
          this.dropPreview(s0.f);
          this.counts.expired++;
          this.security(S.EXPIRED, `quorum never reached for seq ${s0.f.seq}`, false);
        }
        continue;
      }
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
        if (isQ) {
          const ok = this.openBroadcast(s.f, s.wire, F, R, formed, this.clock(), q!.Q, q!.fireAt);
          if (!ok) {
            // wrong shares (forged quorum frame): keep the command sealed, forget the bad Q
            q!.Q = undefined;
            this.sealed.set(k, list);
          }
          break;
        }
        this.openBroadcast(s.f, s.wire, F, R, formed, this.clock());
      }
    }
  }

  private openBroadcast(f: Frame, wire: Uint8Array, F: Uint8Array, R: Uint8Array, formed: number, local: number, Q?: Uint8Array, fireAt?: number): boolean {
    const pt = openFrame(Q ? quorumKey(F, R, Q) : messageKey(F, R), f);
    if (!pt) {
      this.counts.tagFail++;
      if (Q) {
        this.security(S.QUORUM_FAIL, `shares for seq ${f.seq} rebuild the wrong key`);
        return false;
      }
      this.dropPreview(f);
      this.security(S.TAG_FAIL, `broadcast seq ${f.seq} failed its tag`);
      return false;
    }
    if (this.hubNow() - formed > LIFETIME_MS) {
      this.counts.expired++;
      this.dropPreview(f);
      this.security(S.EXPIRED, `formed ${((this.hubNow() - formed) / 1000).toFixed(1)} s ago`);
      return true;
    }
    this.markSeen(f);
    const d = readData(pt);
    this.ack(f, d.msgId);
    this.counts.processed++;
    this.show(d.msgId, d.text, f, formed, local, 'broadcast', wire, false, d.zone, Q ? fireAt : undefined);
    return true;
  }

  private preview(f: Frame, formed: number, local: number, r: number) {
    this.alerts.unshift({
      msgId: -f.seq, text: '', prio: f.prio, formedAt: formed, deadline: formed + LIFETIME_MS, receivedAt: local, openedAt: null,
      releaseAt: this.hub!.t0 + r * 1000, state: 'sealed', cipherHex: hex(f.payload), via: 'broadcast', v0: false, hop: this.hop, inZone: true,
      quorum: f.flags & F_QUORUM ? { k: 0, n: 0 } : undefined,
    });
    this.trim();
    this.changed();
  }

  private dropPreview(f: Frame) {
    const i = this.alerts.findIndex((a) => a.msgId === -f.seq);
    if (i >= 0) this.alerts.splice(i, 1);
  }

  private show(msgId: number, text: string, f: Frame, formed: number, local: number, via: Alert['via'], _wire: Uint8Array, v0: boolean, zone?: number[], fireAt?: number) {
    const sealedIdx = this.alerts.findIndex((a) => a.msgId === -f.seq);
    const replayed = this.seenMsg.has(msgId);
    if (!v0 && replayed) return; // app-level dedup of repair copies
    this.seenMsg.add(msgId);
    const a: Alert = {
      msgId, text, prio: f.prio, formedAt: formed, deadline: formed + LIFETIME_MS, receivedAt: local, openedAt: local,
      releaseAt: this.hub!.t0 + (f.epoch + f.rel) * 1000, state: 'open', cipherHex: hex(f.payload), via, v0, hop: this.hop, replayed: v0 && replayed,
      zone, inZone: !zone || zone.includes(this.seat),
      quorum: f.flags & F_QUORUM ? { k: this.quorum.get(f.seq)?.k ?? 0, n: this.quorum.get(f.seq)?.n ?? 0 } : undefined,
      // siren sync: quorum commands carry the hub's fire instant; others fire 400 ms after their key release
      fireAt: fireAt ?? this.hub!.t0 + (f.epoch + f.rel) * 1000 + 400,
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
