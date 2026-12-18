/**
 * The HALF-LIFE hub (PS1 coordinator, PS2 scheduler, PS3 route controller, PS4 key authority).
 *
 * Everything it sends is a real frame on a real bus. It never draws a result it
 * didn't observe: liveness comes from heartbeats, delivery from ACKs, attacks from
 * the nodes' own security reports.
 */
import { Scheduler, type Message, type SchedEvent } from '../../core/scheduler';
import { concat, put16, put32, random, u16 } from '../core/bytes';
import { v0Xor } from '../core/ember';
import { ForwardSource, ReverseChain, messageKey, quorumKey } from '../core/chains';
import { split } from '../core/shamir';
import { BROADCAST, F_BCAST, F_QUORUM, F_V2, TYPE_NAME, type Frame } from '../core/frame';
import type { Bus } from '../net/bus';
import {
  ACK_TIMEOUT_MS, HB_MS, K, LIFETIME_MS, NODE_TIMEOUT_MS, Observable, S, S_NAME, T, TX_SLOT_MS,
  asRetransmit, dataPt, deriveKdev, ecdhPair, epochOf, epochStart, fingerprint, hex4, openFrame, parse, rawPub,
  readData, sealFrame, wireOf, zonePt, type Head,
} from './proto';

export type Mode = 'v0' | 'v2';
export type NodeStatus = 'joining' | 'online' | 'unreachable' | 'evicted';

export interface NodeRec {
  id: number;
  sess: number;
  name: string;
  kdev: Uint8Array | null;
  seat: number;
  status: NodeStatus;
  joinedAt: number;
  lastSeen: number;
  hop: number; // 255 = no route
  virtual: boolean;
  authFails: number[];
  seen: Map<number, number>; // seq -> expiry
  welcome?: Uint8Array;
  lostAt?: number;
  reconnects: number;
  dupsDropped: number; // duplicates the hub dropped from this node
  sec: Record<string, number>; // what this node blocked
  lastPong?: number;
}

export interface FrameLog {
  n: number; // monotonic counter, survives the ring buffer
  t: number;
  dir: 'tx' | 'rx';
  type: string;
  wire: Uint8Array;
  raw: Uint8Array | null;
  src: number;
  dst: number;
  seq: number;
  note: string;
}

export interface HubEvent {
  t: number;
  tone: 'info' | 'ok' | 'warn' | 'bad' | 'key';
  text: string;
}

export interface AlertRec {
  msgId: number;
  text: string;
  prio: number;
  formedAt: number;
  deadline: number;
  scheduledAt: number;
  releaseEpoch: number;
  seq: number;
  mode: Mode;
  sentAt?: number;
  releasedAt?: number;
  acks: Map<number, number>; // node -> ms after release
  target: number; // nodes expected (online + routed) at release
  repairs: number;
  zone?: number[]; // seats that must act; undefined = whole city
  quorum?: QuorumRec;
}

export interface QuorumRec {
  k: number;
  n: number;
  guardians: { id: number; x: number; name: string }[];
  shares: Map<number, Uint8Array>; // x -> share, as approvals arrive
  approvals: Map<number, number>; // node id -> ms after the request
  dealtAt: number;
  firedAt?: number;
  fireAt?: number;
  failed?: boolean;
}

export interface Heal {
  t: number;
  node: number;
  detectMs: number;
  recomputeMs: number;
  rerouted: number;
  cutOff: number;
  avgHopBefore: number;
  avgHopAfter: number;
}

interface Meta {
  kind: K;
  dest: number; // BROADCAST or node id
  text: string;
  msgId: number;
  wire?: Uint8Array;
  seq?: number;
  pre?: boolean; // pre-positioned sealed broadcast
}

interface Inflight {
  m: Message;
  node: number;
  sentAt: number;
}

interface Ctrl {
  wire: Uint8Array;
  node: number;
  nextAt: number;
  until: number;
  label: string;
}

const COLS_MIN = 4;

export class Hub extends Observable {
  readonly id = 1 + Math.floor(Math.random() * 0xfffd);
  readonly sess = Math.floor(Math.random() * 0xffff);
  readonly t0: number;
  mode: Mode = 'v2';
  ready = false;
  pub: Uint8Array = new Uint8Array(0);
  fp = '';

  readonly nodes = new Map<number, NodeRec>();
  readonly sched: Scheduler;
  readonly alerts = new Map<number, AlertRec>();
  readonly frames: FrameLog[] = [];
  readonly events: HubEvent[] = [];
  readonly heals: Heal[] = [];
  readonly secTotals: Record<string, number> = {};
  readonly dispatchOrder: { t: number; id: string; label: string; prio: number }[] = [];

  private keys!: CryptoKeyPair;
  private rc: ReverseChain;
  private fsrc: ForwardSource[];
  private gk0 = random(16); // v0 group key (the weak protocol's single shared key)
  private seq = 1;
  private msgId = 1;
  private meta = new Map<string, Meta>();
  private inflight = new Map<number, Inflight>(); // by seq
  private ctrl = new Map<number, Ctrl>(); // by seq
  private nextTxAt = 0;
  private txPausedUntil = 0;
  private lastBeacon = -1;
  private lastRoutes = 0;
  private logCursor = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private off: () => void = () => {};
  epoch = 0;
  frameCount = 0;

  readonly bus: Bus;
  readonly clock: () => number;
  constructor(bus: Bus, clock: () => number = Date.now, capacity = 8) {
    super();
    this.bus = bus;
    this.clock = clock;
    const t = clock();
    this.t0 = t - (t % 1000) - 1000; // epoch 1 starts on the next whole second
    this.rc = new ReverseChain(random(16), 7200);
    this.fsrc = [new ForwardSource(random(16), 0)];
    this.sched = new Scheduler({ capacity, overflow: 'evict-lowest' });
  }

  async start(intervalMs = 50) {
    this.keys = await ecdhPair();
    this.pub = await rawPub(this.keys);
    this.fp = fingerprint(this.pub);
    this.ready = true;
    this.off = this.bus.listen(['up'], (w) => void this.onUp(w));
    this.event('info', `Hub ${hex4(this.id)} up. Key fingerprint ${this.fp}. Reverse chain of 7,200 keys ready, anchor committed.`);
    if (intervalMs > 0) this.timer = setInterval(() => this.tick(), intervalMs);
    this.tick();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.off();
  }

  // ------------------------------------------------------------------ time

  now() {
    return this.clock();
  }
  epochAt(t: number) {
    return epochOf(t, this.t0);
  }

  private F(e: number): Uint8Array {
    let src = this.fsrc[0];
    for (const s of this.fsrc) if (s.seedEpoch <= e) src = s;
    return src.at(e)!;
  }

  /** R keys the world has seen (disclosed) vs still secret, for the key ribbon. */
  disclosedUpTo() {
    return this.lastBeacon;
  }

  // ------------------------------------------------------------------ main loop

  tick() {
    if (!this.ready) return;
    const now = this.now();
    const e = this.epochAt(now);
    this.epoch = e;
    if (e > this.lastBeacon) this.beacon(e, now);

    this.liveness(now);

    // ACK timeouts for unicast -> back to the scheduler with backoff (deadline untouched).
    for (const [seq, inf] of this.inflight) {
      if (now - inf.sentAt > ACK_TIMEOUT_MS) {
        this.inflight.delete(seq);
        this.sched.retry(inf.m, now, 150 * inf.m.attempts);
      }
    }

    // One transmission per slot: the radio is the scarce resource.
    if (now >= this.nextTxAt && now >= this.txPausedUntil) {
      const m = this.sched.dispatch(now);
      if (m) {
        this.transmit(m, now);
        this.nextTxAt = now + TX_SLOT_MS;
      }
    }

    for (const rec of this.alerts.values()) {
      const r = rec as AlertRec & { resendQ?: number };
      if (r.resendQ && now >= r.resendQ) {
        r.resendQ = undefined;
        this.publishQuorum(rec, now);
      }
      if (rec.quorum && !rec.quorum.firedAt && !rec.quorum.failed && now >= rec.deadline) {
        rec.quorum.failed = true;
        this.event('warn', `"${rec.text}" died: only ${rec.quorum.shares.size} of ${rec.quorum.k} approvals in 10 s. Its keys are gone.`);
      }
    }
    this.repair(now);
    this.control(now);
    if (now - this.lastRoutes > 5000) this.sendRoutes();
    this.pullSchedLog();
    this.changed();
  }

  private pullSchedLog() {
    const log = this.sched.log;
    for (; this.logCursor < log.length; this.logCursor++) {
      const ev = log[this.logCursor];
      const meta = this.meta.get(ev.id);
      const label = meta ? meta.text : ev.id;
      if (ev.type === 'dispatch') {
        const m = this.lastDispatched;
        this.dispatchOrder.push({ t: ev.t, id: ev.id, label, prio: m?.priority ?? 0 });
        if (this.dispatchOrder.length > 40) this.dispatchOrder.shift();
      }
      if (ev.type === 'expire') this.event('warn', `Queue: "${label}" expired. ${ev.reason}`);
      if (ev.type === 'evict') this.event('warn', `Queue full: "${label}" evicted. ${ev.reason}`);
      if (ev.type === 'reject') this.event('warn', `Queue: "${label}" rejected. ${ev.reason}`);
    }
  }
  private lastDispatched: Message | null = null;

  /** Scheduler events for the UI (copy of the tail). */
  schedTail(n = 30): SchedEvent[] {
    return this.sched.log.slice(-n);
  }

  // ------------------------------------------------------------------ beacons, routes

  private beacon(e: number, now: number) {
    this.lastBeacon = e;
    const p = new Uint8Array(6 + 16 + 1 + this.pub.length);
    put16(p, 0, Math.floor(this.t0 / 2 ** 32));
    put32(p, 2, this.t0 >>> 0);
    p.set(this.rc.at(e), 6);
    p[22] = this.mode === 'v2' ? 2 : 0;
    p.set(this.pub, 23);
    const h = this.head(T.BEACON, BROADCAST, now, 0, 0);
    this.tx({ ...h, epoch: e, ms: now - epochStart(e, this.t0), payload: p, tag: new Uint8Array(8) }, 'R[' + e + '] disclosed');
  }

  /** Grid layout: seat -> (col,row). Gateway sits left of column 0. */
  cols() {
    const seats = Math.max(1, ...[...this.nodes.values()].map((n) => n.seat + 1));
    return Math.max(COLS_MIN, Math.ceil(Math.sqrt(seats * 1.8)));
  }
  pos(seat: number) {
    const c = this.cols();
    return { x: seat % c, y: Math.floor(seat / c) };
  }

  /** BFS over live nodes (8-neighbour grid). Returns hop per node id. */
  computeRoutes(): Map<number, number> {
    const live = [...this.nodes.values()].filter((n) => n.status === 'online');
    const bySeat = new Map(live.map((n) => [n.seat, n]));
    const c = this.cols();
    const hop = new Map<number, number>();
    const q: NodeRec[] = [];
    for (const n of live)
      if (n.seat % c === 0) {
        hop.set(n.id, 1);
        q.push(n);
      }
    while (q.length) {
      const n = q.shift()!;
      const { x, y } = this.pos(n.seat);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= c || ny < 0) continue;
          const m = bySeat.get(ny * c + nx);
          if (m && !hop.has(m.id)) {
            hop.set(m.id, hop.get(n.id)! + 1);
            q.push(m);
          }
        }
    }
    return hop;
  }

  /** Recompute routes; returns how many nodes changed path. */
  reroute(): { rerouted: number; cutOff: number; ms: number; before: number; after: number } {
    const t = performance.now();
    const before = new Map([...this.nodes.values()].map((n) => [n.id, n.hop]));
    const hop = this.computeRoutes();
    let rerouted = 0;
    let cutOff = 0;
    for (const n of this.nodes.values()) {
      const h = n.status === 'online' ? hop.get(n.id) ?? 255 : 255;
      if (n.status === 'online' && before.get(n.id) !== h) {
        rerouted++;
        if (h === 255) cutOff++;
      }
      n.hop = h;
    }
    const ms = performance.now() - t;
    const avg = (m: Iterable<number>) => {
      const v = [...m].filter((x) => x < 255);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    };
    this.sendRoutes();
    return { rerouted, cutOff, ms, before: avg(before.values()), after: avg([...this.nodes.values()].filter((n) => n.status === 'online').map((n) => n.hop)) };
  }

  private sendRoutes() {
    this.lastRoutes = this.now();
    const list = [...this.nodes.values()].filter((n) => n.status !== 'evicted');
    for (let i = 0; i < list.length || i === 0; i += 80) {
      const chunk = list.slice(i, i + 80);
      const p = new Uint8Array(chunk.length * 3);
      chunk.forEach((n, j) => {
        put16(p, j * 3, n.id);
        p[j * 3 + 2] = n.status === 'online' ? n.hop : 255;
      });
      const h = this.head(T.ROUTE, BROADCAST, this.now(), 0, 0);
      this.tx({ ...h, payload: p, tag: new Uint8Array(8) }, `${chunk.length} routes`, true);
      if (!list.length) break;
    }
  }

  // ------------------------------------------------------------------ liveness (PS1 T4/T5, PS3)

  private liveness(now: number) {
    let changed = false;
    for (const n of this.nodes.values()) {
      for (const [s, exp] of n.seen) if (exp < now) n.seen.delete(s);
      if (n.status === 'online' && now - n.lastSeen > NODE_TIMEOUT_MS) {
        n.status = 'unreachable';
        n.lostAt = now;
        const r = this.reroute();
        changed = true;
        const heal: Heal = {
          t: now, node: n.id, detectMs: now - n.lastSeen, recomputeMs: r.ms, rerouted: r.rerouted, cutOff: r.cutOff,
          avgHopBefore: r.before, avgHopAfter: r.after,
        };
        this.heals.push(heal);
        if (this.heals.length > 60) this.heals.shift();
        this.event('bad', `${n.name} unreachable: silent ${(heal.detectMs / 1000).toFixed(1)} s. Re-routed ${r.rerouted} node(s) in ${r.ms.toFixed(1)} ms${r.cutOff ? `, ${r.cutOff} cut off` : ''}.`);

        // quorum re-form: if a dropped guardian makes k unreachable, re-deal with current online nodes
        for (const rec of this.alerts.values()) {
          const q = rec.quorum;
          if (!q || q.firedAt || q.failed) continue;
          if (!q.guardians.some((g) => g.id === n.id)) continue;
          const reachable = q.guardians.filter((g) => {
            const gn = this.nodes.get(g.id);
            return gn && gn.status === 'online' && !q.shares.has(g.x);
          }).length;
          if (reachable >= q.k - q.shares.size) continue;
          q.failed = true;
          // report every lost guardian with their seat location
          const lostGuardians = q.guardians
            .map((g) => ({ g, nd: this.nodes.get(g.id) }))
            .filter(({ nd }) => !nd || nd.status !== 'online')
            .map(({ g, nd }) => `${g.name} (seat ${(nd?.seat ?? -1) + 1})`);
          this.event('bad', `INCIDENT: "${rec.text}" quorum broken — ${lostGuardians.length} guardian(s) went silent: ${lostGuardians.join(', ')}. Something may be wrong at their location(s).`);
          const eligible = [...this.nodes.values()].filter((nd) => nd.status === 'online' && nd.kdev);
          if (eligible.length >= 2) {
            this.event('warn', `"${rec.text}" re-forming quorum with ${eligible.length} remaining online node(s).`);
            this.alert(rec.text, rec.prio, 0, rec.zone, eligible.map((nd) => nd.id));
          } else {
            this.event('warn', `"${rec.text}" quorum cannot re-form: too few nodes online. Command will not fire.`);
          }
        }
      }
    }
    if (changed) this.changed();
  }

  private touch(n: NodeRec, now: number) {
    n.lastSeen = now;
    if (n.status === 'unreachable') {
      n.status = 'online';
      n.reconnects++;
      const away = n.lostAt ? ((now - n.lostAt) / 1000).toFixed(1) : '?';
      this.reroute();
      this.event('ok', `${n.name} is back after ${away} s. Session resumed, no re-pairing.`);
    }
  }

  // ------------------------------------------------------------------ public API (composer, judge console)

  /** Broadcast an alert to the city. `delayS` > 0 makes it a scheduled broadcast. */
  /**
   * `quorum`: true = crowd-quorum release (k of n guardian phones must approve), or an explicit list of guardian ids.
   * The hub deals Shamir shares of the release secret Q and erases Q: it cannot fire the command alone.
   */
  alert(text: string, prio: number, delayS = 0, zone?: number[], quorum: boolean | number[] = false) {
    const now = this.now();
    const msgId = this.msgId++;
    const id = `A${msgId}`;
    let scheduledAt = 0;
    // Scheduled times snap to the next epoch boundary: that is the instant R[release] is disclosed.
    if (delayS > 0) scheduledAt = epochStart(Math.ceil((now + delayS * 1000 - this.t0) / 1000), this.t0);
    const meta: Meta = { kind: K.ALERT, dest: BROADCAST, text, msgId };
    this.meta.set(id, meta);
    const res = this.sched.enqueue({ id, label: text, priority: prio, kind: 'broadcast', formedAt: now, scheduledAt, size: text.length }, now);
    if (!res.ok) return null;
    const rec: AlertRec = {
      msgId, text, prio, formedAt: now, deadline: now + LIFETIME_MS, scheduledAt, releaseEpoch: 0, seq: 0, mode: this.mode,
      acks: new Map(), target: 0, repairs: 0, zone: zone?.length ? zone.slice(0, 255) : undefined,
    };
    if (quorum && this.mode === 'v2') {
      // explicit IDs bypass the hop check (caller takes responsibility); auto-pick requires routing
      const pool = Array.isArray(quorum)
        ? [...this.nodes.values()].filter((n) => n.status === 'online' && n.kdev && (quorum as number[]).includes(n.id))
        : [...this.nodes.values()].filter((n) => n.status === 'online' && n.kdev && n.hop < 255);
      const chosen = Array.isArray(quorum)
        ? pool
        : [...pool.filter((n) => !n.virtual), ...pool.filter((n) => n.virtual).sort(() => Math.random() - 0.5)].slice(0, 5);
      if (chosen.length >= 2) {
        const n = chosen.length;
        const k = n >= 5 ? 3 : 2;
        rec.quorum = { k, n, guardians: chosen.map((g, i) => ({ id: g.id, x: i + 1, name: g.name })), shares: new Map(), approvals: new Map(), dealtAt: 0 };
      }
    }
    this.alerts.set(msgId, rec);
    // Scheduled + v2: pre-position the sealed frame now. Nodes hold it and cannot open it until R[release] is disclosed.
    if (scheduledAt > 0 && this.mode === 'v2') {
      const e = this.epochAt(now);
      const r = this.epochAt(scheduledAt);
      const f = this.alertFrame(rec, e, r - e, now);
      meta.pre = true;
      meta.seq = f.seq;
      rec.seq = f.seq;
      rec.releaseEpoch = r;
      rec.sentAt = now;
      this.tx(f, `pre-positioned, sealed until R[${r}]`);
      this.event('key', `"${text}" pre-positioned to every node, sealed under R[${r}]. Nobody can open it for ${((scheduledAt - now) / 1000).toFixed(1)} s.`);
    }
    this.changed();
    return msgId;
  }

  /** Unicast to one node (PS1 T2/T3, PS2 unicast). */
  unicast(node: number, text: string, prio = 4, kind: K = K.PING) {
    const now = this.now();
    const msgId = this.msgId++;
    const id = `U${msgId}`;
    this.meta.set(id, { kind, dest: node, text, msgId });
    const res = this.sched.enqueue({ id, label: text, priority: prio, kind: 'unicast', dest: hex4(node), formedAt: now }, now);
    this.changed();
    return res.ok ? id : null;
  }

  pauseTx(ms: number) {
    this.txPausedUntil = this.now() + ms;
  }

  setMode(m: Mode) {
    this.mode = m;
    this.event(m === 'v2' ? 'ok' : 'bad', m === 'v2' ? 'Switched to EMBER-2 / HALF-LIFE keys: AEAD, dedup window, key erasure, timed release.' : 'Switched to EMBER-0: 3 rounds, no tag, nonce = seq, one shared key. Break me.');
    this.beacon(this.epochAt(this.now()), this.now());
    this.changed();
  }

  /** PS1 T6: send the exact bytes of the last frame to this node again, n times. */
  injectDuplicates(node: number, n = 3): number {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const f = this.frames[i];
      if (f.dir === 'tx' && f.dst === node && f.type === 'DATA') {
        for (let k = 0; k < n; k++) this.bus.send('down', f.wire);
        this.event('warn', `Injected ${n} byte-identical copies of seq ${f.seq} to ${this.nodes.get(node)?.name}.`);
        return f.seq;
      }
    }
    return -1;
  }

  evict(node: number, why: string) {
    const n = this.nodes.get(node);
    if (!n || n.status === 'evicted') return;
    n.status = 'evicted';
    n.hop = 255;
    if (n.kdev) {
      const h = this.head(T.EVICT, node, this.now(), 0, 7);
      const f = sealFrame(n.kdev, h, new TextEncoder().encode(why));
      this.tx(f, 'evict');
    }
    this.event('bad', `${n.name} evicted: ${why}. Re-keying everyone else.`);
    this.rekey();
    this.reroute();
  }

  /** New forward chain from the next epoch, delivered to each remaining node under its own device key. */
  rekey() {
    const now = this.now();
    const e = this.epochAt(now) + 1;
    const seed = random(16);
    this.fsrc.push(new ForwardSource(seed, e));
    let sent = 0;
    for (const n of this.nodes.values()) {
      if (n.status === 'evicted' || !n.kdev) continue;
      const p = new Uint8Array(20);
      put32(p, 0, e);
      p.set(seed, 4);
      const h = this.head(T.REKEY, n.id, now, 0, 7);
      const f = sealFrame(n.kdev, h, p);
      const wire = wireOf(f);
      this.ctrl.set(f.seq, { wire, node: n.id, nextAt: now + 600, until: now + 8000, label: 'rekey' });
      this.tx(f, `rekey from epoch ${e}`);
      sent++;
    }
    this.event('key', `Re-key: fresh forward chain from epoch ${e}, sent to ${sent} node(s) under their own keys.`);
  }

  // ------------------------------------------------------------------ transmit

  private head(type: T, dst: number, now: number, rel: number, prio: number): Head {
    const e = this.epochAt(now);
    const seq = this.seq;
    this.seq = (this.seq + 1) & 0xffff || 1;
    return {
      type, flags: (dst === BROADCAST ? F_BCAST : 0) | (this.mode === 'v2' ? F_V2 : 0), src: this.id, dst, sess: this.sess, seq, ack: 0,
      epoch: e, ms: now - epochStart(e, this.t0), rel, prio,
    };
  }

  private alertFrame(rec: AlertRec, formEpoch: number, rel: number, now: number): Frame {
    const h = this.head(T.DATA, BROADCAST, now, rel, rec.prio);
    const fe = this.epochAt(rec.formedAt);
    const hh: Head = { ...h, epoch: fe, ms: rec.formedAt - epochStart(fe, this.t0) };
    void formEpoch;
    const pt = rec.zone ? zonePt(rec.msgId, rec.zone, rec.text) : dataPt(K.ALERT, rec.msgId, rec.text);
    if (rec.mode === 'v0') {
      return { ...hh, flags: hh.flags & ~F_V2, rel: 0, payload: v0Xor(this.gk0, hh.seq, pt), tag: new Uint8Array(8) };
    }
    if (rec.quorum) {
      const Q = random(16);
      const key = quorumKey(this.F(fe), this.rc.at(fe + rel), Q);
      const f = sealFrame(key, { ...hh, flags: hh.flags | F_QUORUM }, pt);
      this.deal(rec, f.seq, Q, now);
      Q.fill(0); // the dealer forgets Q: only k guardians together can rebuild it
      return f;
    }
    const key = messageKey(this.F(fe), this.rc.at(fe + rel));
    return sealFrame(key, hh, pt);
  }

  /** Send each guardian its share of Q, under its own device key. */
  private deal(rec: AlertRec, alertSeq: number, Q: Uint8Array, now: number) {
    const q = rec.quorum!;
    const shares = split(Q, q.k, q.n);
    q.dealtAt = now;
    const fe = this.epochAt(rec.formedAt);
    const text = new TextEncoder().encode(rec.text).subarray(0, 160);
    for (const g of q.guardians) {
      const node = this.nodes.get(g.id);
      if (!node?.kdev) continue;
      const sh = shares[g.x - 1];
      const p = new Uint8Array(2 + 1 + 1 + 1 + 16 + text.length);
      put16(p, 0, alertSeq);
      p[2] = g.x;
      p[3] = q.k;
      p[4] = q.n;
      p.set(sh.y, 5);
      p.set(text, 21);
      const h = this.head(T.SHARE, g.id, now, 0, rec.prio);
      const f = sealFrame(node.kdev, { ...h, epoch: fe, ms: rec.formedAt - epochStart(fe, this.t0) }, p);
      const wire = wireOf(f);
      this.ctrl.set(f.seq, { wire, node: g.id, nextAt: now + 700, until: rec.deadline, label: 'share' });
      this.tx(f, `share ${g.x}/${q.n} to ${g.name}`);
      sh.y.fill(0);
    }
    this.event('key', `Crowd quorum: "${rec.text}" needs ${q.k} of ${q.n} guardians (${q.guardians.map((g) => g.name).join(', ')}). Hub erased Q: it cannot fire this alone.`);
  }

  /** Publish the shares collected so far. Once k are out, every node can rebuild Q and open the command. */
  private publishQuorum(rec: AlertRec, now: number) {
    const q = rec.quorum!;
    const list = [...q.shares.entries()];
    const p = new Uint8Array(2 + 3 + 2 + list.length * 17);
    put16(p, 0, rec.seq);
    p[2] = q.k;
    p[3] = q.n;
    p[4] = list.length;
    put16(p, 5, q.fireAt ? q.fireAt - rec.formedAt : 0);
    list.forEach(([x, y], i) => {
      p[7 + i * 17] = x;
      p.set(y, 8 + i * 17);
    });
    const fe = this.epochAt(rec.formedAt);
    const h = this.head(T.QUORUM, BROADCAST, now, 0, rec.prio);
    this.tx({ ...h, epoch: fe, ms: rec.formedAt - epochStart(fe, this.t0), payload: p, tag: new Uint8Array(8) }, `quorum ${list.length}/${q.k}`);
  }

  private transmit(m: Message, now: number) {
    this.lastDispatched = m;
    const meta = this.meta.get(m.id);
    if (!meta) return;
    if (meta.kind === K.ALERT) {
      const rec = this.alerts.get(meta.msgId)!;
      rec.target = [...this.nodes.values()].filter((n) => n.status === 'online' && n.hop < 255).length;
      if (meta.pre) {
        rec.releasedAt = now;
        this.event('key', `"${rec.text}" released on schedule: R[${rec.releaseEpoch}] is public now, every node opens it at once.`);
      } else {
        const fe = this.epochAt(rec.formedAt);
        const rel = rec.mode === 'v2' ? Math.max(1, this.epochAt(now) - fe + 1) : 0;
        const f = this.alertFrame(rec, fe, rel, now);
        rec.seq = f.seq;
        rec.releaseEpoch = fe + rel;
        rec.sentAt = now;
        rec.releasedAt = rec.quorum ? undefined : rec.mode === 'v2' ? epochStart(fe + rel, this.t0) : now;
        this.tx(f, rec.quorum ? `alert, sealed until ${rec.quorum.k} of ${rec.quorum.n} approve` : rec.mode === 'v2' ? `alert, opens at R[${fe + rel}]` : 'alert, EMBER-0');
      }
      this.sched.deliver(m, now);
      return;
    }
    // unicast
    const node = this.nodes.get(meta.dest);
    if (!node?.kdev || node.status === 'evicted') {
      this.sched.retry(m, now, 500);
      return;
    }
    if (meta.wire) {
      this.bus.send('down', asRetransmit(meta.wire));
      this.logFrame('tx', meta.wire, `retry ${m.attempts}`);
      this.inflight.set(meta.seq!, { m, node: node.id, sentAt: now });
      return;
    }
    const h = this.head(T.DATA, node.id, now, 0, m.priority);
    const f = sealFrame(node.kdev, { ...h, epoch: this.epochAt(m.formedAt), ms: m.formedAt - epochStart(this.epochAt(m.formedAt), this.t0) }, dataPt(meta.kind, meta.msgId, meta.text));
    meta.wire = wireOf(f);
    meta.seq = f.seq;
    this.bus.send('down', meta.wire);
    this.logFrame('tx', meta.wire, `${meta.kind === K.PING ? 'ping' : 'unicast'} to ${node.name}`);
    this.inflight.set(f.seq, { m, node: node.id, sentAt: now });
  }

  /** Stragglers that missed a broadcast get a unicast copy under their own key (TESLA forbids re-sending after release). */
  private repair(now: number) {
    let budget = 10;
    for (const rec of this.alerts.values()) {
      if (rec.mode !== 'v2' || !rec.releasedAt || now > rec.deadline - 300) continue;
      if (now - rec.releasedAt < 1500) continue;
      if ((rec as AlertRec & { nextRepair?: number }).nextRepair && now < (rec as AlertRec & { nextRepair?: number }).nextRepair!) continue;
      (rec as AlertRec & { nextRepair?: number }).nextRepair = now + 1500;
      for (const n of this.nodes.values()) {
        if (budget <= 0) return;
        if (n.status !== 'online' || n.hop === 255 || !n.kdev || rec.acks.has(n.id)) continue;
        const h = this.head(T.DATA, n.id, now, 0, rec.prio);
        const fe = this.epochAt(rec.formedAt);
        const f = sealFrame(n.kdev, { ...h, epoch: fe, ms: rec.formedAt - epochStart(fe, this.t0) }, rec.zone ? zonePt(rec.msgId, rec.zone, rec.text) : dataPt(K.REPAIR, rec.msgId, rec.text));
        this.tx(f, `repair "${rec.text}" for ${n.name}`);
        rec.repairs++;
        budget--;
      }
    }
  }

  private control(now: number) {
    for (const [seq, c] of this.ctrl) {
      if (now > c.until) {
        this.ctrl.delete(seq);
        continue;
      }
      if (now >= c.nextAt) {
        c.nextAt = now + 900;
        this.bus.send('down', asRetransmit(c.wire));
        this.logFrame('tx', c.wire, `${c.label} retry`);
      }
    }
  }

  private tx(f: Frame, note: string, quiet = false) {
    const w = wireOf(f);
    this.bus.send('down', w);
    if (!quiet || this.frames.length < 3) this.logFrame('tx', w, note);
  }

  private logFrame(dir: 'tx' | 'rx', wire: Uint8Array, note: string) {
    const f = parse(wire);
    const raw = typeof f === 'string' ? null : wire;
    this.frames.push({
      n: ++this.frameCount, t: this.now(), dir, wire, raw, note,
      type: typeof f === 'string' ? `BAD(${f})` : TYPE_NAME[f.type] ?? '?',
      src: typeof f === 'string' ? 0 : f.src, dst: typeof f === 'string' ? 0 : f.dst, seq: typeof f === 'string' ? 0 : f.seq,
    });
    if (this.frames.length > 80) this.frames.shift();
  }

  // ------------------------------------------------------------------ receive

  private async onUp(wire: Uint8Array) {
    const now = this.now();
    const f = parse(wire);
    if (typeof f === 'string') {
      this.logFrame('rx', wire, `dropped: ${f}`);
      return;
    }
    if (f.type === T.JOIN) return this.onJoin(f, wire, now);
    if (f.dst !== this.id) return;
    const n = this.nodes.get(f.src);
    if (!n || !n.kdev || n.sess !== f.sess) return;
    if (n.status === 'evicted') return;

    // PS1 duplicate detection = PS4 replay window. Bounded to the 10 s lifetime: older frames are dead anyway.
    if (n.seen.has(f.seq)) {
      n.dupsDropped++;
      this.logFrame('rx', wire, `duplicate seq ${f.seq} from ${n.name}, not processed`);
      if (f.type === T.DATA) this.ack(n, f.seq, 0, now);
      this.changed();
      return;
    }
    const pt = openFrame(n.kdev, f);
    if (!pt) {
      n.authFails = n.authFails.filter((t) => now - t < 10_000);
      n.authFails.push(now);
      this.secTotals['TAG FAIL'] = (this.secTotals['TAG FAIL'] ?? 0) + 1;
      this.logFrame('rx', wire, `TAG FAIL claiming ${n.name}`);
      this.event('bad', `Forged or tampered frame claiming to be ${n.name} (${n.authFails.length}/3).`);
      if (n.authFails.length >= 3) this.evict(n.id, '3 forged frames in 10 s');
      this.changed();
      return;
    }
    n.seen.set(f.seq, now + LIFETIME_MS + 1000);
    this.touch(n, now);

    switch (f.type) {
      case T.HB:
        break;
      case T.ACK: {
        const inf = this.inflight.get(f.ack);
        if (inf && inf.node === n.id) {
          this.inflight.delete(f.ack);
          this.sched.deliver(inf.m, now);
          const meta = this.meta.get(inf.m.id);
          this.event('ok', `${n.name} ACKed "${meta?.text}" (attempt ${inf.m.attempts}, ${((now - inf.m.formedAt) / 1000).toFixed(2)} s after forming).`);
        }
        if (this.ctrl.has(f.ack)) this.ctrl.delete(f.ack);
        if (pt.length >= 2) {
          const rec = this.alerts.get(u16(pt, 0));
          if (rec && !rec.acks.has(n.id)) rec.acks.set(n.id, now - (rec.releasedAt ?? now));
        }
        this.logFrame('rx', wire, `ACK ${f.ack} from ${n.name}`);
        break;
      }
      case T.DATA: {
        const d = readData(pt);
        this.ack(n, f.seq, d.msgId, now);
        if (d.kind === K.PONG) {
          n.lastPong = now;
          this.event('ok', `PONG from ${n.name}: "${d.text}". Both directions work.`);
        } else this.event('info', `${n.name} says: "${d.text}" (P${f.prio}).`);
        this.logFrame('rx', wire, `${d.kind === K.PONG ? 'PONG' : 'message'} from ${n.name}`);
        break;
      }
      case T.APPROVE: {
        const alertSeq = u16(pt, 0);
        const x = pt[2];
        const rec = [...this.alerts.values()].find((a) => a.seq === alertSeq && a.quorum);
        const q = rec?.quorum;
        const g = q?.guardians.find((gg) => gg.id === n.id);
        this.ack(n, f.seq, 0, now);
        if (!rec || !q || !g || g.x !== x) {
          this.event('bad', `${n.name} sent an approval it was never dealt. Ignored.`);
          break;
        }
        if (now >= rec.deadline) {
          this.event('warn', `${n.name} approved "${rec.text}" too late: the command already died.`);
          break;
        }
        if (q.shares.has(x)) break;
        q.shares.set(x, pt.slice(3, 19));
        q.approvals.set(n.id, now - q.dealtAt);
        if (q.shares.size >= q.k && !q.firedAt) {
          q.firedAt = now;
          // everyone fires together at the same hub-clock instant, and not before R[release] is public
          q.fireAt = Math.max(now + 700, epochStart(rec.releaseEpoch, this.t0) + 150);
          rec.releasedAt = q.fireAt;
          this.event('ok', `Quorum reached: ${q.shares.size} of ${q.n} approved "${rec.text}". Every light fires at +${q.fireAt - now} ms.`);
          (rec as AlertRec & { resendQ?: number }).resendQ = now + 350;
        } else if (!q.firedAt) this.event('info', `${n.name} approved "${rec.text}" (${q.shares.size}/${q.k}).`);
        this.publishQuorum(rec, now);
        break;
      }
      case T.SEC: {
        const code = pt[0];
        const name = S_NAME[code] ?? '?';
        const detail = new TextDecoder().decode(pt.subarray(1));
        n.sec[name] = (n.sec[name] ?? 0) + 1;
        if (code !== S.HUB_LOST && code !== S.RECONNECTED) this.secTotals[name] = (this.secTotals[name] ?? 0) + 1;
        const tone = code === S.RECONNECTED ? 'ok' : code === S.HUB_LOST ? 'warn' : 'key';
        this.event(tone, `${n.name}: ${name}${detail ? ` (${detail})` : ''}`);
        this.logFrame('rx', wire, `SEC ${name} from ${n.name}`);
        break;
      }
    }
    this.changed();
  }

  private ack(n: NodeRec, seq: number, msgId: number, now: number) {
    const h = this.head(T.ACK, n.id, now, 0, 7);
    const p = new Uint8Array(2);
    put16(p, 0, msgId);
    const f = sealFrame(n.kdev!, { ...h, ack: seq }, p);
    this.bus.send('down', wireOf(f));
  }

  private async onJoin(f: Frame, wire: Uint8Array, now: number) {
    if (f.dst !== this.id && f.dst !== BROADCAST) return;
    const existing = this.nodes.get(f.src);
    if (existing && existing.sess === f.sess) {
      if (existing.welcome && existing.status !== 'evicted') this.bus.send('down', asRetransmit(existing.welcome));
      return;
    }
    if (f.payload.length < 65) return;
    const peer = f.payload.subarray(0, 65);
    const name = new TextDecoder().decode(f.payload.subarray(65, 65 + 24)) || hex4(f.src);
    const virtual = (f.flags & 0x80) !== 0;
    const seat = existing ? existing.seat : this.nextSeat();
    const rec: NodeRec = {
      id: f.src, sess: f.sess, name, kdev: null, seat, status: 'joining', joinedAt: now, lastSeen: now, hop: 255, virtual,
      authFails: [], seen: new Map(), reconnects: 0, dupsDropped: 0, sec: {},
    };
    this.nodes.set(f.src, rec);
    this.logFrame('rx', wire, `JOIN from ${name}`);
    rec.kdev = await deriveKdev(this.keys, peer);
    // WELCOME: forward key for this epoch, current R as anchor, v0 group key, seat.
    const t = this.now();
    const e = this.epochAt(t);
    const anchorE = Math.max(0, this.lastBeacon);
    const p = concat(u32be(e), this.F(e), u32be(anchorE), this.rc.at(anchorE), this.gk0, u16be(seat));
    const h = this.head(T.WELCOME, rec.id, t, 0, 7);
    const wf = sealFrame(rec.kdev, h, p);
    rec.welcome = wireOf(wf);
    rec.status = 'online';
    this.bus.send('down', rec.welcome);
    this.logFrame('tx', rec.welcome, `WELCOME ${name}: keys under its own ECDH key`);
    this.event('ok', `${name} discovered the hub from a beacon and joined (seat ${seat + 1}). No IDs were configured on either side.`);
    this.reroute();
    this.changed();
  }

  private nextSeat() {
    const taken = new Set([...this.nodes.values()].filter((n) => n.status !== 'evicted' || true).map((n) => n.seat));
    let s = 0;
    while (taken.has(s)) s++;
    return s;
  }

  event(tone: HubEvent['tone'], text: string) {
    this.events.push({ t: this.now(), tone, text });
    if (this.events.length > 120) this.events.shift();
  }

  // ------------------------------------------------------------------ metrics

  metrics() {
    const all = [...this.nodes.values()];
    const online = all.filter((n) => n.status === 'online');
    const routed = online.filter((n) => n.hop < 255);
    const lastAlert = [...this.alerts.values()].filter((a) => a.releasedAt).pop();
    const delivered = lastAlert ? lastAlert.acks.size : 0;
    const ratio = lastAlert && lastAlert.target ? Math.min(1, delivered / lastAlert.target) : null;
    const lat = lastAlert ? [...lastAlert.acks.values()].sort((a, b) => a - b) : [];
    return {
      total: all.filter((n) => n.status !== 'evicted').length,
      online: online.length,
      routed: routed.length,
      unreachable: all.filter((n) => n.status === 'unreachable').length,
      evicted: all.filter((n) => n.status === 'evicted').length,
      phones: all.filter((n) => !n.virtual && n.status !== 'evicted').length,
      avgHop: routed.length ? routed.reduce((a, n) => a + n.hop, 0) / routed.length : 0,
      maxHop: routed.reduce((a, n) => Math.max(a, n.hop), 0),
      lastAlert,
      deliveryRatio: ratio,
      p50: lat.length ? lat[Math.floor(lat.length / 2)] : null,
      lastHeal: this.heals[this.heals.length - 1] ?? null,
      blocked: Object.entries(this.secTotals).reduce((a, [, v]) => a + v, 0),
    };
  }

  /** Expose the hub's own message key derivation for the lab's "insider" checks (tests only). */
  keyFor(formEpoch: number, rel: number) {
    return messageKey(this.F(formEpoch), this.rc.at(formEpoch + rel));
  }
  get v0Key() {
    return this.gk0;
  }
  get hbMs() {
    return HB_MS;
  }
}

function u32be(v: number) {
  const b = new Uint8Array(4);
  put32(b, 0, v);
  return b;
}
function u16be(v: number) {
  const b = new Uint8Array(2);
  put16(b, 0, v);
  return b;
}
