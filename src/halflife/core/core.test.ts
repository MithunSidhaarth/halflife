import { describe, expect, test } from 'vitest';
import { cobsDecode, cobsEncode, enc, equal, random } from './bytes';
import { avalanche, hash, open, permute, permuteInv, seal, v0RecoverKey, v0Xor } from './ember';
import { ForwardChain, ReverseChain, ReverseVerifier, KEEP_EPOCHS } from './chains';
import { BROADCAST, T, decode, encode, fromWire, toWire, F_V2 } from './frame';

describe('EMBER permutation', () => {
  test('inverse undoes the permutation (with and without constants)', () => {
    for (const c of [true, false])
      for (const r of [3, 6, 12]) {
        const s = new Uint32Array(8);
        crypto.getRandomValues(s);
        const t = s.slice();
        permute(t, r, c);
        expect(equal(new Uint8Array(t.buffer), new Uint8Array(s.buffer))).toBe(false);
        permuteInv(t, r, c);
        expect(Array.from(t)).toEqual(Array.from(s));
      }
  });
  test('full avalanche by round 3', () => {
    const a = avalanche(3, true, 32);
    expect(a).toBeGreaterThan(0.48);
    expect(a).toBeLessThan(0.52);
  });
});

describe('EMBER-2 AEAD', () => {
  const key = random(16);
  const n = random(12);
  const ad = enc.encode('header');
  test('round trip for every length 0..70', () => {
    for (let len = 0; len <= 70; len++) {
      const pt = random(len);
      const { ct, tag } = seal(key, n, ad, pt);
      expect(ct.length).toBe(len);
      const back = open(key, n, ad, ct, tag);
      expect(back && equal(back, pt)).toBe(true);
    }
  });
  test('any single bit flip in ciphertext, tag or AD fails', () => {
    const pt = enc.encode('EVACUATE PIER 4 NOW');
    const { ct, tag } = seal(key, n, ad, pt);
    for (let i = 0; i < ct.length * 8; i++) {
      const c2 = ct.slice();
      c2[i >> 3] ^= 1 << (i & 7);
      expect(open(key, n, ad, c2, tag)).toBeNull();
    }
    for (let i = 0; i < 64; i++) {
      const t2 = tag.slice();
      t2[i >> 3] ^= 1 << (i & 7);
      expect(open(key, n, ad, ct, t2)).toBeNull();
    }
    const ad2 = ad.slice();
    ad2[0] ^= 1;
    expect(open(key, n, ad2, ct, tag)).toBeNull();
    expect(open(random(16), n, ad, ct, tag)).toBeNull();
  });
  test('same plaintext under different nonces gives unrelated ciphertext', () => {
    const pt = enc.encode('TEST TEST TEST TEST');
    const a = seal(key, n, ad, pt).ct;
    const n2 = n.slice();
    n2[0] ^= 1;
    const b = seal(key, n2, ad, pt).ct;
    let same = 0;
    for (let i = 0; i < a.length; i++) if (a[i] === b[i]) same++;
    expect(same).toBeLessThan(5);
  });
});

describe('EMBER-0 is broken on purpose', () => {
  const key = random(16);
  const pt = enc.encode('EVACUATE PIER 4. MOVE TO HIGH GROUND NOW.');
  test('32 bytes of known plaintext recover the key', () => {
    const ct = v0Xor(key, 77, pt);
    const k = v0RecoverKey(ct, pt, 77);
    expect(k && equal(k, key)).toBe(true);
  });
  test('bit flips pass straight through (no tag)', () => {
    const ct = v0Xor(key, 5, enc.encode('TEST'));
    const flip = enc.encode('TEST').map((x, i) => x ^ enc.encode('EVAC')[i]);
    const forged = ct.map((x, i) => x ^ flip[i]);
    expect(new TextDecoder().decode(v0Xor(key, 5, forged))).toBe('EVAC');
  });
  test('the same attack on EMBER-2 yields nothing', () => {
    const { ct } = seal(key, random(12), new Uint8Array(0), pt);
    expect(v0RecoverKey(ct, pt, 77)).toBeNull();
  });
});

describe('key chains', () => {
  test('reverse chain: disclosures verify, forgeries and skips beyond range do not', () => {
    const rc = new ReverseChain(random(16), 200);
    const v = new ReverseVerifier(rc.anchor);
    expect(v.accept(1, rc.at(1))).toBe(true);
    expect(v.accept(5, rc.at(5))).toBe(true); // skipped 2..4, filled in
    expect(v.get(3) && equal(v.get(3)!, rc.at(3))).toBe(true);
    expect(v.accept(6, random(16))).toBe(false);
    expect(v.latest).toBe(5);
  });
  test('forward chain erases after KEEP_EPOCHS', () => {
    const fc = new ForwardChain(random(16), 100);
    fc.advance(100 + KEEP_EPOCHS - 1);
    expect(fc.has(100)).toBe(true);
    fc.advance(100 + KEEP_EPOCHS);
    expect(fc.has(100)).toBe(false);
    expect(fc.has(101)).toBe(true);
  });
  test('hash is deterministic and length-separated', () => {
    expect(equal(hash(enc.encode('a')), hash(enc.encode('a')))).toBe(true);
    expect(equal(hash(enc.encode('a')), hash(enc.encode('a\x80')))).toBe(false);
  });
});

describe('frames', () => {
  test('encode, COBS wire, decode round trip; CRC catches line noise', () => {
    const f = { type: T.DATA, flags: F_V2, src: 0x1234, dst: BROADCAST, sess: 9, seq: 513, ack: 0, epoch: 70000, ms: 999, rel: 3, prio: 7, payload: random(40), tag: random(8) };
    const raw = encode(f);
    const wire = toWire(raw);
    expect(wire.indexOf(0)).toBe(wire.length - 1);
    const back = decode(fromWire(wire)!);
    expect(back).toMatchObject({ ...f, payload: f.payload, tag: f.tag });
    raw[25] ^= 4;
    expect(decode(raw)).toBe('crc');
  });
  test('COBS handles runs of zeros and 254+ byte blocks', () => {
    for (const len of [0, 1, 253, 254, 255, 600]) {
      const b = new Uint8Array(len).map((_, i) => (i % 7 === 0 ? 0 : i & 0xff));
      expect(Array.from(cobsDecode(cobsEncode(b))!)).toEqual(Array.from(b));
    }
  });
});

import { combine, split } from './shamir';
describe('Shamir GF(256)', () => {
  test('any k of n recover the secret; k-1 do not', () => {
    const s = random(16);
    const sh = split(s, 3, 5);
    expect(equal(combine([sh[0], sh[2], sh[4]]), s)).toBe(true);
    expect(equal(combine([sh[3], sh[1], sh[0]]), s)).toBe(true);
    expect(equal(combine([sh[0], sh[1]]), s)).toBe(false);
  });
});
