import { beforeEach, describe, expect, test } from 'vitest';
import { vi } from "vitest";
vi.setConfig({ testTimeout: 60_000 });
import { Conditioner, MemoryBus } from '../net/bus';
import { Hub } from './hub';
import { HLNode } from './node';
import { cryptoInflight, K, dataPt, parse } from './proto';
import { v0RecoverKey } from '../core/ember';
import { equal } from '../core/bytes';
import { T } from '../core/frame';

let t = 1_700_000_000_500;
const clock = () => t;
let bus: MemoryBus;
let link: Conditioner;
let hub: Hub;
let a: HLNode;
let b: HLNode;

const settle = async () => {
  // Wait for real WebCrypto (ECDH) to finish: under CPU load it takes more than a few ticks.
  for (let i = 0; i < 3 || (cryptoInflight.n > 0 && i < 5000); i++) await new Promise((r) => setTimeout(r, 0));
};
async function run(ms: number) {
  for (let i = 0; i < ms; i += 50) {
    t += 50;
    hub.tick();
    a.tick();
    b.tick();
    await settle();
  }
}
const lastAlertWire = () => [...hub.frames].reverse().find((f) => f.type === 'DATA' && f.dst === 0xffff)!.wire;

beforeEach(async () => {
  bus = new MemoryBus();
  link = new Conditioner(bus);
  hub = new Hub(link, clock);
  await hub.start(0);
  a = new HLNode(bus, { clock, name: 'Judge phone' });
  b = new HLNode(bus, { clock, name: 'Seat 2' });
  await a.start(0);
  await b.start(0);
  await run(3000);
});

describe('PS1: link protocol', () => {
  test('T1 discovery: both sides find each other with no configured ids', () => {
    expect(a.state).toBe('online');
    expect(a.hub?.id).toBe(hub.id);
    expect(hub.nodes.get(a.id)?.status).toBe('online');
  });
  test('T2 bidirectional: ping down, pong up, both ACKed', async () => {
    hub.unicast(a.id, 'are you there?');
    await run(1500);
    expect(a.lastUnicast?.text).toBe('are you there?');
    expect(hub.nodes.get(a.id)?.lastPong).toBeDefined();
  });
  test('T3 loss: 35% frame loss each way, retransmission still delivers', async () => {
    let seed = 7;
    const rnd = vi.spyOn(Math, 'random').mockImplementation(() => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31));
    link.loss = 0.35;
    const ids = [1, 2, 3, 4].map((i) => hub.unicast(a.id, `p${i}`)!);
    await run(9000);
    link.loss = 0;
    rnd.mockRestore();
    const delivered = hub.sched.log.filter((e) => e.type === 'deliver' && ids.includes(e.id));
    const retries = hub.sched.log.filter((e) => e.type === 'retry' && ids.includes(e.id));
    expect(delivered.length).toBe(4);
    expect(retries.length).toBeGreaterThan(0);
    expect(link.dropped).toBeGreaterThan(0);
  });
  test('T4/T5 unreachability on both sides, then recovery without re-pairing', async () => {
    link.cut = true;
    await run(6000);
    expect(hub.nodes.get(a.id)?.status).toBe('unreachable');
    expect(a.state).toBe('hub-lost');
    const kdev = a.kdev;
    link.cut = false;
    await run(3000);
    expect(a.state).toBe('online');
    expect(hub.nodes.get(a.id)?.status).toBe('online');
    expect(a.kdev).toBe(kdev);
    expect(hub.nodes.get(a.id)?.reconnects).toBe(1);
  });
  test('T6 duplicates: three byte-identical copies are not processed', async () => {
    hub.unicast(a.id, 'once');
    await run(1000);
    const processed = a.counts.processed;
    hub.injectDuplicates(a.id, 3);
    await run(500);
    expect(a.counts.duplicates).toBe(3);
    expect(a.counts.processed).toBe(processed);
  });
});

describe('PS2 + PS4: keys that live exactly as long as the message', () => {
  test('broadcast alert reaches every node and is ACKed', async () => {
    hub.alert('EVACUATE PIER 4', 7);
    await run(2000);
    for (const n of [a, b]) expect(n.alerts.find((x) => x.text === 'EVACUATE PIER 4')?.state).toBe('open');
    expect(hub.metrics().lastAlert?.acks.size).toBe(2);
  });
  test('scheduled broadcast is pre-positioned sealed and cannot open early', async () => {
    const at = t;
    hub.alert('CURFEW', 6, 4);
    await run(1000);
    expect(a.alerts[0].state).toBe('sealed');
    await run(2000);
    expect(a.alerts[0].state).toBe('sealed');
    await run(2500);
    const open = a.alerts.find((x) => x.text === 'CURFEW')!;
    expect(open.state).toBe('open');
    expect(open.openedAt! - at).toBeGreaterThanOrEqual(4000);
  });
  test('replay at ~2 s is a DUPLICATE, at ~12 s the key is ERASED', async () => {
    hub.alert('SIREN TEST', 5);
    await run(1500);
    const w = lastAlertWire();
    bus.send('down', w);
    await run(200);
    expect(a.counts.duplicates).toBe(1);
    await run(10_500);
    bus.send('down', w);
    await run(200);
    expect(a.counts.keyErased).toBe(1);
  });
  test('a tampered broadcast fails its tag and the real one still opens', async () => {
    hub.alert('ALL CLEAR', 5);
    await run(60);
    const w = lastAlertWire();
    const f = parse(w);
    if (typeof f === 'string') throw new Error(f);
    const { encode, toWire } = await import('../core/frame');
    f.payload[0] ^= 1;
    f.seq = (f.seq + 1000) & 0xffff;
    bus.send('down', toWire(encode(f)));
    await run(1500);
    expect(a.counts.tagFail).toBeGreaterThanOrEqual(1);
    expect(a.alerts.find((x) => x.text === 'ALL CLEAR')?.state).toBe('open');
  });
  test('EMBER-0 accepts replays and leaks its key to one known plaintext', async () => {
    hub.setMode('v0');
    await run(1200);
    const text = 'EVACUATE PIER 4. MOVE TO HIGH GROUND NOW.';
    hub.alert(text, 7);
    await run(500);
    const before = a.counts.processed;
    const w = lastAlertWire();
    bus.send('down', w);
    await run(300);
    expect(a.counts.processed).toBe(before + 1);
    const f = parse(w);
    if (typeof f === 'string') throw new Error(f);
    const msgId = [...hub.alerts.values()].pop()!.msgId;
    const key = v0RecoverKey(f.payload, dataPt(K.ALERT, msgId, text), f.seq);
    expect(key && equal(key, hub.v0Key)).toBe(true);
  });
  test('unicast to a dead link expires at 10 s and is never processed', async () => {
    link.cut = true;
    const id = hub.unicast(a.id, 'too late')!;
    await run(11_000);
    expect(hub.sched.log.some((e) => e.type === 'expire' && e.id === id)).toBe(true);
    expect(hub.sched.log.some((e) => e.type === 'deliver' && e.id === id)).toBe(false);
  });
});

describe('PS3 + PS4: healing from failure and from capture', () => {
  test('rogue insider is evicted, everyone else is re-keyed, it goes dark', async () => {
    b.rogue = true;
    b.say('x', 5);
    b.say('y', 5);
    b.say('z', 5);
    await run(3000);
    expect(hub.nodes.get(b.id)?.status).toBe('evicted');
    expect(b.state).toBe('evicted');
    await run(1500);
    hub.alert('AFTER REKEY', 7);
    await run(2000);
    expect(a.alerts.find((x) => x.text === 'AFTER REKEY')?.state).toBe('open');
    expect(b.alerts.find((x) => x.text === 'AFTER REKEY')).toBeUndefined();
  });
  test('a dead node triggers a reroute with a measured heal', async () => {
    b.muted = true;
    await run(6000);
    expect(hub.nodes.get(b.id)?.status).toBe('unreachable');
    expect(hub.heals.length).toBeGreaterThan(0);
    expect(hub.heals.at(-1)!.detectMs).toBeGreaterThanOrEqual(5000);
  });
  test('frames on the wire are real bytes with the documented layout', () => {
    const beacon = hub.frames.find((f) => f.type === 'BEACON')!;
    const f = parse(beacon.wire);
    if (typeof f === 'string') throw new Error(f);
    expect(f.type).toBe(T.BEACON);
    expect(beacon.wire[beacon.wire.length - 1]).toBe(0);
  });
});

describe('City command center: zone-scoped commands', () => {
  test('a zone alert opens everywhere, only seats in the zone act, everyone ACKs', async () => {
    const id = hub.alert('EVACUATE ZONE A', 7, 0, [a.seat])!;
    await run(2500);
    const ina = a.alerts.find((x) => x.text === 'EVACUATE ZONE A')!;
    const inb = b.alerts.find((x) => x.text === 'EVACUATE ZONE A')!;
    expect(ina.state).toBe('open');
    expect(ina.inZone).toBe(true);
    expect(inb.inZone).toBe(false);
    expect(hub.alerts.get(id)!.zone).toEqual([a.seat]);
    expect(hub.alerts.get(id)!.acks.size).toBe(2);
  });
  test('a scheduled zone alert stays sealed until its release key is disclosed', async () => {
    hub.alert('SHELTER ZONE B', 6, 3, [b.seat]);
    await run(600);
    expect(b.alerts.find((x) => x.state === 'sealed')).toBeDefined();
    expect(b.alerts.find((x) => x.text === 'SHELTER ZONE B')).toBeUndefined();
    await run(3500);
    const got = b.alerts.find((x) => x.text === 'SHELTER ZONE B')!;
    expect(got.state).toBe('open');
    expect(got.inZone).toBe(true);
  });
});

describe('crowd quorum release', () => {
  let c: HLNode;
  const runAll = async (ms: number) => {
    for (let i = 0; i < ms; i += 50) {
      t += 50;
      hub.tick();
      a.tick();
      b.tick();
      c.tick();
      await settle();
    }
  };
  beforeEach(async () => {
    c = new HLNode(bus, { clock, name: 'Seat 3' });
    await c.start(0);
    await runAll(2500);
  });
  test('one guardian cannot fire; k of n can; everyone opens together', async () => {
    const id = hub.alert('EVACUATE NOW', 7, 0, undefined, [a.id, b.id, c.id])!;
    await runAll(600);
    const rec = hub.alerts.get(id)!;
    expect(rec.quorum?.k).toBe(2);
    expect(a.pendingApproval()?.text).toBe('EVACUATE NOW');
    a.approve(rec.seq);
    await runAll(2000);
    expect(rec.quorum!.firedAt).toBeUndefined();
    for (const n of [a, b, c]) expect(n.alerts.find((x) => x.text === 'EVACUATE NOW')).toBeUndefined();
    b.approve(rec.seq);
    await runAll(1500);
    expect(rec.quorum!.firedAt).toBeDefined();
    for (const n of [a, b, c]) {
      const al = n.alerts.find((x) => x.text === 'EVACUATE NOW')!;
      expect(al.state).toBe('open');
      expect(al.fireAt).toBe(rec.quorum!.fireAt);
    }
  });
  test('dead guardian re-forms quorum within detection window; fresh guardians can fire', async () => {
    // 4 nodes: a, b, c (from beforeEach) + d. Guardians = [a, b, c], k=2.
    // Mute a + b simultaneously -> 0 reachable guardians left < k-0=2.
    // c and d are still online (eligible >= 2) -> hub re-forms with c+d, fires when both approve.
    const d = new HLNode(bus, { clock, name: 'Seat 4' });
    await d.start(0);
    const runAll4 = async (ms: number) => {
      for (let i = 0; i < ms; i += 50) {
        t += 50;
        hub.tick(); a.tick(); b.tick(); c.tick(); d.tick();
        await settle();
      }
    };
    await runAll4(2000); // let d join

    const id = hub.alert('EVACUATE NOW', 7, 0, undefined, [a.id, b.id, c.id])!;
    await runAll4(600);
    const rec = hub.alerts.get(id)!;
    expect(rec.quorum?.k).toBe(2);

    // drop both a and b
    a.muted = true;
    b.muted = true;
    // NODE_TIMEOUT_MS = 5 s; run 6 s to trigger detection
    await runAll4(6000);

    // old quorum must be failed
    expect(rec.quorum!.failed).toBe(true);

    // a fresh quorum alert must exist
    const reformed = [...hub.alerts.values()].find((r) => r.text === 'EVACUATE NOW' && r !== rec);
    expect(reformed).toBeDefined();
    // incident event must name the lost guardians with their seat locations
    expect(hub.events.some((e) => e.tone === 'bad' && e.text.includes('INCIDENT') && e.text.includes('seat'))).toBe(true);
    expect(hub.events.some((e) => e.text.includes('re-forming quorum'))).toBe(true);

    // wait for shares to be dealt to new guardians
    await runAll4(800);
    const freshRec = reformed!;
    expect(freshRec.quorum).toBeDefined();

    // find c's and d's pending approvals and fire both
    const cPending = c.pendingApproval();
    const dPending = d.pendingApproval();
    if (cPending) c.approve(freshRec.seq);
    if (dPending) d.approve(freshRec.seq);
    await runAll4(2000);

    // quorum must have fired
    expect(freshRec.quorum!.firedAt).toBeDefined();
  });
  test('without quorum the command dies with its keys', async () => {
    const id = hub.alert('OPEN FLOODGATES', 7, 0, undefined, [a.id, b.id, c.id])!;
    await runAll(600);
    a.approve(hub.alerts.get(id)!.seq);
    await runAll(11_000);
    expect(hub.alerts.get(id)!.quorum!.failed).toBe(true);
    expect(c.alerts.find((x) => x.text === 'OPEN FLOODGATES')).toBeUndefined();
  });
  test('a forged quorum (made-up shares) rebuilds the wrong key: QUORUM FAIL, stays sealed', async () => {
    const id = hub.alert('ALL SIRENS', 7, 0, undefined, [a.id, b.id, c.id])!;
    await runAll(1200);
    const rec = hub.alerts.get(id)!;
    const { encode, toWire } = await import('../core/frame');
    const { put16 } = await import('../core/bytes');
    const p = new Uint8Array(7 + 2 * 17);
    put16(p, 0, rec.seq);
    p[2] = 2; p[3] = 3; p[4] = 2;
    p[7] = 1; crypto.getRandomValues(p.subarray(8, 24));
    p[24] = 2; crypto.getRandomValues(p.subarray(25, 41));
    const fe = Math.floor((rec.formedAt - hub.t0) / 1000);
    bus.send('down', toWire(encode({ type: T.QUORUM, flags: 0, src: hub.id, dst: 0xffff, sess: hub.sess, seq: 4242, ack: 0, epoch: fe, ms: rec.formedAt - hub.t0 - fe * 1000, rel: 0, prio: 7, payload: p, tag: new Uint8Array(8) })));
    await runAll(300);
    expect(c.sec.some((e) => e.name === 'QUORUM FAIL')).toBe(true);
    expect(c.alerts.find((x) => x.text === 'ALL SIRENS')).toBeUndefined();
    // the real guardians can still fire it afterwards
    a.approve(rec.seq);
    b.approve(rec.seq);
    await runAll(1500);
    expect(c.alerts.find((x) => x.text === 'ALL SIRENS')?.state).toBe('open');
  });
});
