/**
 * Attack crafting for the HALF-LIFE arena. Every function here builds real wire
 * bytes from frames the attacker actually captured off the radio. Nothing is
 * scripted: whatever the streetlights' verify path decides is the result.
 *
 * Attacker model: sees every downlink frame (it is a broadcast radio), can send
 * any bytes, is NOT enrolled (has no device key, no forward chain).
 */
import { enc, put16, random, u16, u32 } from '../halflife/core/bytes';
import { v0RecoverKey, v0Xor } from '../halflife/core/ember';
import { BROADCAST, F_BCAST, F_QUORUM, F_V2, T, type Frame } from '../halflife/core/frame';
import { K, dataPt, parse, wireOf } from '../halflife/runtime/proto';

export type AttackKind = 'replay' | 'tamper' | 'forge' | 'early' | 'stolen' | 'break' | 'quorum' | 'jam';

export const ATTACKS: { kind: AttackKind; name: string; line: string; needs: 'capture' | 'recon' | 'v0' | 'quorum' | 'none' }[] = [
  { kind: 'replay', name: 'Replay', line: 'Send a captured alert again, byte for byte.', needs: 'capture' },
  { kind: 'tamper', name: 'Bit-flip', line: 'Flip a bit in a captured alert and resend it.', needs: 'capture' },
  { kind: 'forge', name: 'Forge', line: 'Make up an alert as the hub, with a guessed tag.', needs: 'recon' },
  { kind: 'early', name: 'Send early', line: 'Date an alert into the future so it fires first.', needs: 'recon' },
  { kind: 'stolen', name: 'Stolen key', line: 'Sign with the key the hub just published.', needs: 'recon' },
  { kind: 'break', name: 'Break EMBER-0', line: 'Recover the city key from one alert, then forge.', needs: 'v0' },
  { kind: 'quorum', name: 'Fake quorum', line: 'Fire a crowd-approved alert with made-up approvals.', needs: 'quorum' },
  { kind: 'jam', name: 'Jam', line: 'Drop 60% of the radio for 8 s. Do alerts still land?', needs: 'none' },
];

/** What a passive listener learns from one beacon: who the hub is and what time it thinks it is. */
export interface Recon {
  hubId: number;
  sess: number;
  t0: number;
  mode: 'v0' | 'v2';
  epoch: number;
  /** hub clock minus local clock */
  offset: number;
  heardAt: number;
}

export function readBeacon(f: Frame, local = Date.now()): Recon | null {
  if (f.type !== T.BEACON || f.payload.length < 23) return null;
  const p = f.payload;
  const t0 = u16(p, 0) * 2 ** 32 + u32(p, 2);
  const hubTime = t0 + f.epoch * 1000 + f.ms;
  return { hubId: f.src, sess: f.sess, t0, mode: p[22] === 2 ? 'v2' : 'v0', epoch: f.epoch, offset: hubTime - local, heardAt: local };
}

export const reconEpoch = (r: Recon, local = Date.now()) => Math.floor((local + r.offset - r.t0) / 1000);

export interface Capture {
  wire: Uint8Array;
  f: Frame;
  at: number; // local time captured
  v0: boolean;
}

export function capture(wire: Uint8Array, local = Date.now()): Capture | null {
  const f = parse(wire);
  if (typeof f === 'string') return null;
  if (f.type !== T.DATA || f.dst !== BROADCAST) return null;
  return { wire: wire.slice(), f, at: local, v0: (f.flags & F_V2) === 0 };
}

const freshSeq = () => 0x8000 | (random(2)[0] << 7) | (random(1)[0] & 0x7f);

/** Replay: the exact bytes, nothing changed. */
export function replay(c: Capture): Uint8Array {
  return c.wire.slice();
}

/**
 * Bit-flip. On EMBER-0 with known plaintext the attacker rewrites the text
 * (stream cipher, no tag: XOR in the difference). Otherwise one ciphertext bit
 * flips; on v2 the seq is bumped too, so the frame isn't simply thrown out as a
 * duplicate and has to face the tag. The CRC is recomputed: it is not crypto.
 */
export function tamper(c: Capture, opts: { knownText?: string; newText?: string } = {}): { wire: Uint8Array; note: string } {
  const f: Frame = { ...c.f, payload: c.f.payload.slice(), tag: c.f.tag.slice() };
  if (c.v0 && opts.knownText && opts.newText) {
    const oldPt = enc.encode(opts.knownText);
    const want = enc.encode(opts.newText.padEnd(opts.knownText.length, ' ').slice(0, opts.knownText.length));
    for (let i = 0; i < oldPt.length && 3 + i < f.payload.length; i++) f.payload[3 + i] ^= oldPt[i] ^ want[i];
    return { wire: wireOf(f), note: `rewrote "${opts.knownText.slice(0, 18)}…" to "${opts.newText.slice(0, 18)}…" by XOR, no key` };
  }
  const at = Math.min(5, f.payload.length - 1);
  f.payload[at] ^= 0x04;
  let note = `flipped bit 2 of payload byte ${at}`;
  if (!c.v0) {
    f.seq = (f.seq ^ 0x0001) || 1;
    note += `, seq ${c.f.seq}→${f.seq} to dodge dedup`;
  }
  return { wire: wireOf(f), note };
}

function head(r: Recon, epoch: number, rel: number, prio = 7): Omit<Frame, 'payload' | 'tag'> {
  return {
    type: T.DATA, flags: F_V2 | F_BCAST, src: r.hubId, dst: BROADCAST, sess: r.sess, seq: freshSeq(), ack: 0,
    epoch, ms: 120, rel, prio,
  };
}

/** Forge: a brand-new alert under the hub's identity, with a random 64-bit tag (the best an outsider can do). */
export function forge(r: Recon, text: string, local = Date.now()): { wire: Uint8Array; note: string } {
  const e = reconEpoch(r, local);
  const pt = dataPt(K.ALERT, 900 + (random(1)[0] & 63), text);
  const f: Frame = { ...head(r, e, 2), payload: random(pt.length), tag: random(8) };
  return { wire: wireOf(f), note: `src=hub ${hex(r.hubId)}, epoch ${e}, release R[${e + 2}], random tag` };
}

/** Early: claim a formation time 5 s in the future so it would open before anything real. */
export function early(r: Recon, text: string, local = Date.now()): { wire: Uint8Array; note: string } {
  const e = reconEpoch(r, local) + 5;
  const pt = dataPt(K.ALERT, 950, text);
  const f: Frame = { ...head(r, e, 0), payload: random(pt.length), tag: random(8) };
  return { wire: wireOf(f), note: `formation epoch ${e} (5 s ahead), release R[${e}]` };
}

/** Stolen key: point the frame at R[e], which the hub has already disclosed in a beacon. */
export function stolen(r: Recon, text: string, local = Date.now()): { wire: Uint8Array; note: string } {
  const e = reconEpoch(r, local) - 1;
  const pt = dataPt(K.ALERT, 960, text);
  const f: Frame = { ...head(r, e, 0), payload: random(pt.length), tag: random(8) };
  return { wire: wireOf(f), note: `keyed to R[${e}], published by the hub ~1 s ago` };
}

/**
 * EMBER-0 key recovery from one captured alert plus text read off any streetlight.
 * The alert's msgId (2 bytes) isn't on the screen, so try every value: the
 * recovery itself says when it's right (v0's fixed state words reappear).
 */
export function recoverV0(c: Capture, knownText: string): { key: Uint8Array | null; tries: number; ms: number; why?: string } {
  const t = performance.now();
  const text = enc.encode(knownText);
  if (3 + text.length < 32) return { key: null, tries: 0, ms: 0, why: `needs 32 known bytes, this alert gives ${3 + text.length}` };
  if (c.f.payload.length < 32) return { key: null, tries: 0, ms: 0, why: 'ciphertext shorter than one 32-byte block' };
  const pt = new Uint8Array(32);
  pt[0] = K.ALERT;
  pt.set(text.subarray(0, 29), 3);
  for (let id = 0; id < 0x10000; id++) {
    put16(pt, 1, id);
    const k = v0RecoverKey(c.f.payload.subarray(0, 32), pt, c.f.seq);
    if (k) return { key: k, tries: id + 1, ms: performance.now() - t };
  }
  return {
    key: null,
    tries: 0x10000,
    ms: performance.now() - t,
    why: c.v0 ? 'no msgId fits: is the text exact?' : 'EMBER-2 never outputs its state; inverting gives noise',
  };
}

/** With the recovered v0 group key: a fully valid EMBER-0 alert saying anything. */
export function forgeV0(key: Uint8Array, r: Recon, text: string, local = Date.now()): { wire: Uint8Array; note: string } {
  const e = reconEpoch(r, local);
  const seq = freshSeq();
  const pt = dataPt(K.ALERT, 990, text);
  const f: Frame = { ...head(r, e, 0), flags: F_BCAST, seq, payload: v0Xor(key, seq, pt), tag: new Uint8Array(8) };
  return { wire: wireOf(f), note: `EMBER-0 encrypted with the recovered key, seq ${seq}` };
}

export const isQuorum = (c: Capture) => (c.f.flags & F_QUORUM) !== 0;

/**
 * Fake quorum: a crowd-approved alert opens only with Q, rebuilt from k guardian
 * approvals. The attacker has none, so it broadcasts a QUORUM frame for the
 * captured alert with 2 made-up shares. Layout: [alertSeq][k][n][m][fireAt][m x (x, share16)].
 */
export function forgeQuorum(c: Capture): { wire: Uint8Array; note: string } {
  const m = 2;
  const p = new Uint8Array(7 + m * 17);
  put16(p, 0, c.f.seq);
  p[2] = 2;
  p[3] = 3;
  p[4] = m;
  for (let i = 0; i < m; i++) {
    p[7 + i * 17] = i + 1;
    p.set(random(16), 8 + i * 17);
  }
  const f: Frame = {
    type: T.QUORUM, flags: 0, src: c.f.src, dst: BROADCAST, sess: c.f.sess, seq: freshSeq(), ack: 0,
    epoch: c.f.epoch, ms: c.f.ms, rel: 0, prio: c.f.prio, payload: p, tag: new Uint8Array(8),
  };
  return { wire: wireOf(f), note: `QUORUM for alert seq ${c.f.seq}: 2 of 3 approvals, both made up` };
}

export const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
