/** Every arena attack against the real hub and the real streetlight verify path, over an in-memory radio. */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { equal, random } from '../halflife/core/bytes';
import { MemoryBus } from '../halflife/net/bus';
import { Hub } from '../halflife/runtime/hub';
import { HLNode } from '../halflife/runtime/node';
import { cryptoInflight, parse } from '../halflife/runtime/proto';
import { capture, early, forge, forgeQuorum, forgeV0, isQuorum, readBeacon, recoverV0, replay, stolen, tamper, type Capture, type Recon } from './attacks';
import { Referee, type Judgment } from './referee';

vi.setConfig({ testTimeout: 60_000 });

let t = 1_700_000_000_500;
const clock = () => t;
let hub: Hub;
let ref: Referee;
let recon: Recon | null;
let tape: Capture[];

const settle = async () => {
  // Wait for real WebCrypto (ECDH) to finish: under CPU load it takes more than a few ticks.
  for (let i = 0; i < 3 || (cryptoInflight.n > 0 && i < 5000); i++) await new Promise((r) => setTimeout(r, 0));
};
async function run(ms: number) {
  for (let i = 0; i < ms; i += 50) {
    t += 50;
    hub.tick();
    ref.node.tick();
    ref.settle();
    await settle();
  }
}

beforeEach(async () => {
  const bus = new MemoryBus();
  hub = new Hub(bus, clock);
  await hub.start(0);
  ref = new Referee(bus, { clock });
  await ref.start(0);
  recon = null;
  tape = [];
  // The attacker and the referee both just listen to the radio.
  bus.listen(['down'], (w) => {
    ref.hear(w);
    const f = parse(w);
    if (typeof f !== 'string') recon = readBeacon(f, t) ?? recon;
    const c = capture(w, t);
    if (c) tape.push(c);
  });
  await run(3000);
  expect(ref.node.state).toBe('online');
});

async function attack(wire: Uint8Array, waitMs = 2500): Promise<Judgment[]> {
  const out: Judgment[] = [];
  out.push(ref.judge(wire, (j) => out.push(j)));
  await run(waitMs);
  return out;
}
const final = (js: Judgment[]) => js.filter((j) => j.final).pop()?.verdict;

describe('EMBER-2 city: every attack is stopped by the real verify path', () => {
  test('replay 2 s later -> DUPLICATE', async () => {
    hub.alert('EVACUATE PIER 4. MOVE TO HIGH GROUND.', 7);
    await run(2000);
    expect(ref.node.alerts[0]?.state).toBe('open');
    expect(final(await attack(replay(tape[0])))).toBe('DUPLICATE');
  });

  test('replay 12 s later -> KEY ERASED', async () => {
    hub.alert('EVACUATE PIER 4. MOVE TO HIGH GROUND.', 7);
    await run(12_000);
    expect(final(await attack(replay(tape[0]), 200))).toBe('KEY ERASED');
  });

  test('bit-flip in flight -> sealed, then TAG FAIL when the key is disclosed', async () => {
    hub.alert('Water main burst on 5th St.', 4);
    while (!tape.length) await run(50);
    const js = await attack(tamper(tape[0]).wire);
    expect(js[0].verdict).toBe('SEALED');
    expect(final(js)).toBe('TAG FAIL');
  });

  test('bit-flip after the key is public -> LATE KEY', async () => {
    hub.alert('Water main burst on 5th St.', 4);
    await run(2000);
    expect(final(await attack(tamper(tape[0]).wire, 100))).toBe('LATE KEY');
  });

  test('forge as the hub -> TAG FAIL', async () => {
    const js = await attack(forge(recon!, 'ALL CLEAR. GO HOME.', t).wire, 3500);
    expect(final(js)).toBe('TAG FAIL');
  });

  test('send early -> NO KEY', async () => {
    expect(final(await attack(early(recon!, 'ALL CLEAR.', t).wire, 100))).toBe('NO KEY');
  });

  test('stolen (already public) key -> LATE KEY', async () => {
    expect(final(await attack(stolen(recon!, 'ALL CLEAR.', t).wire, 100))).toBe('LATE KEY');
  });

  test('EMBER-0 key recovery fails on an EMBER-2 alert, a v0 frame is a DOWNGRADE', async () => {
    const text = 'EVACUATE PIER 4. MOVE TO HIGH GROUND.';
    hub.alert(text, 7);
    await run(2000);
    const r = recoverV0(tape[0], text);
    expect(r.key).toBeNull();
    expect(final(await attack(forgeV0(random(16), recon!, 'ALL CLEAR. GO HOME.', t).wire, 100))).toBe('DOWNGRADE');
  });
});

describe('EMBER-0 city: the same attacks break it', () => {
  const text = 'EVACUATE PIER 4. MOVE TO HIGH GROUND.';
  beforeEach(async () => {
    hub.setMode('v0');
    await run(1500);
    hub.alert(text, 7);
    await run(1000);
    expect(tape[0].v0).toBe(true);
  });

  test('known plaintext recovers the exact city key; a forged alert is shown', async () => {
    const r = recoverV0(tape[0], text);
    expect(r.key && equal(r.key, hub.v0Key)).toBe(true);
    const js = await attack(forgeV0(r.key!, recon!, 'ALL CLEAR. GO HOME. NO FLOOD.', t).wire, 100);
    expect(final(js)).toBe('BREACH');
    expect(ref.node.alerts[0].text).toBe('ALL CLEAR. GO HOME. NO FLOOD.');
  });

  test('replay 15 s later is accepted', async () => {
    await run(15_000);
    expect(final(await attack(replay(tape[0]), 100))).toBe('BREACH');
  });

  test('bit-flip rewrites the text without any key', async () => {
    const w = tamper(tape[0], { knownText: text, newText: 'ALL CLEAR. STAY HOME. NO FLOOD' }).wire;
    expect(final(await attack(w, 100))).toBe('BREACH');
    expect(ref.node.alerts[0].text.startsWith('ALL CLEAR. STAY HOME. NO FLOOD')).toBe(true);
  });
});

describe('crowd quorum: approvals the attacker does not have', () => {
  test('fake quorum -> QUORUM FAIL, alert stays sealed, real guardians still fire it', async () => {
    const bus2 = new MemoryBus();
    hub = new Hub(bus2, clock);
    await hub.start(0);
    ref = new Referee(bus2, { clock });
    await ref.start(0);
    const gs = await Promise.all([0, 1].map(async (i) => {
      const g = new HLNode(bus2, { clock, name: `Guardian ${i}` });
      await g.start(0);
      return g;
    }));
    const tape2: Capture[] = [];
    bus2.listen(['down'], (w) => {
      ref.hear(w);
      const c = capture(w, t);
      if (c) tape2.push(c);
    });
    const tickAll = async (ms: number) => {
      for (let i = 0; i < ms; i += 50) {
        t += 50;
        hub.tick();
        ref.node.tick();
        gs.forEach((g) => g.tick());
        ref.settle();
        await settle();
      }
    };
    await tickAll(3000);
    const id = hub.alert('OPEN ALL FLOODGATES', 7, 0, undefined, [...gs.map((g) => g.id), ref.node.id])!;
    await tickAll(1200);
    const q = tape2.find(isQuorum)!;
    expect(q).toBeDefined();
    const out: Judgment[] = [];
    out.push(ref.judge(forgeQuorum(q).wire, (j) => out.push(j)));
    await tickAll(1500);
    expect(final(out)).toBe('QUORUM FAIL');
    expect(ref.node.alerts.find((a) => a.text === 'OPEN ALL FLOODGATES' && a.state === 'open')).toBeUndefined();
    const seq = hub.alerts.get(id)!.seq;
    gs.forEach((g) => g.approve(seq));
    await tickAll(2000);
    expect(ref.node.alerts.find((a) => a.text === 'OPEN ALL FLOODGATES')?.state).toBe('open');
  });
});
