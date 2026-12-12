/**
 * EMBER: an original lightweight ARX permutation and the two ciphers built on it.
 *
 * State: 8 x 32-bit words (256 bits). One round = two parallel ARX quarter-rounds on
 * the halves (a,b,c,d) and (e,f,g,h), a diagonal swap that trades words 1<->5 and
 * 3<->7 so the halves mix, then a round constant into word 0.
 *
 * - EMBER-0 ("v0", deliberately weak, shipped to attackers): 3 rounds, no round
 *   constants, a keystream that outputs the whole permutation state, nonce = seq,
 *   no tag. Broken live by replay, bit-flip and known-plaintext key recovery.
 * - EMBER-2 ("v2"): duplex AEAD. Rate 128 bits, capacity 128 bits, 12 rounds to
 *   init and finalize, 6 between blocks, key re-mixed into the capacity on both
 *   ends, 64-bit tag. The duplex construction is borrowed (ASCON-style); the
 *   permutation, constants and parameters are ours.
 * - EMBER-H: a sponge hash on the same permutation, used for the key chains.
 *
 * Educational design. Not production cryptography.
 */

/** Rotations picked by a search for full avalanche in 2 rounds (0.47 at 2 rounds, 0.50 at 3). Not ChaCha's 16/12/8/7. */
export const ROT: readonly [number, number, number, number] = [7, 11, 13, 3];

/** Round constants: golden-ratio multiples folded with a rotating salt, so no two rounds share a constant. */
export const RC = Uint32Array.from({ length: 16 }, (_, i) => (Math.imul(0x9e3779b9, i + 1) ^ (0xc2b2ae35 >>> i)) >>> 0);

const rotl = (x: number, n: number) => ((x << n) | (x >>> (32 - n))) >>> 0;
const rotr = (x: number, n: number) => ((x >>> n) | (x << (32 - n))) >>> 0;

function qr(s: Uint32Array, a: number, b: number, c: number, d: number, r: readonly number[]) {
  s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], r[0]);
  s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], r[1]);
  s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], r[2]);
  s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], r[3]);
}

function qrInv(s: Uint32Array, a: number, b: number, c: number, d: number, r: readonly number[]) {
  s[b] = rotr(s[b], r[3]) ^ s[c]; s[c] = (s[c] - s[d]) >>> 0;
  s[d] = rotr(s[d], r[2]) ^ s[a]; s[a] = (s[a] - s[b]) >>> 0;
  s[b] = rotr(s[b], r[1]) ^ s[c]; s[c] = (s[c] - s[d]) >>> 0;
  s[d] = rotr(s[d], r[0]) ^ s[a]; s[a] = (s[a] - s[b]) >>> 0;
}

function swap(s: Uint32Array) {
  let t = s[1]; s[1] = s[5]; s[5] = t;
  t = s[3]; s[3] = s[7]; s[7] = t;
}

/** The EMBER permutation. `constants=false` is the v0 flaw (slide/symmetry-friendly). */
export function permute(s: Uint32Array, rounds: number, constants = true, rot: readonly number[] = ROT) {
  const off = 16 - rounds;
  for (let i = 0; i < rounds; i++) {
    qr(s, 0, 1, 2, 3, rot);
    qr(s, 4, 5, 6, 7, rot);
    swap(s);
    if (constants) s[0] = (s[0] ^ RC[(off + i) & 15]) >>> 0;
  }
}

/** Exact inverse. Anyone can run it: the permutation is public. That is what kills v0. */
export function permuteInv(s: Uint32Array, rounds: number, constants = true, rot: readonly number[] = ROT) {
  const off = 16 - rounds;
  for (let i = rounds - 1; i >= 0; i--) {
    if (constants) s[0] = (s[0] ^ RC[(off + i) & 15]) >>> 0;
    swap(s);
    qrInv(s, 4, 5, 6, 7, rot);
    qrInv(s, 0, 1, 2, 3, rot);
  }
}

// ---------- word/byte views (little-endian) ----------

export function toWords(b: Uint8Array, n = b.length >> 2): Uint32Array {
  const w = new Uint32Array(n);
  for (let i = 0; i < n; i++) w[i] = (b[4 * i] | (b[4 * i + 1] << 8) | (b[4 * i + 2] << 16) | (b[4 * i + 3] << 24)) >>> 0;
  return w;
}

export function toBytes(w: Uint32Array, from = 0, n = w.length - from): Uint8Array {
  const b = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = w[from + i];
    b[4 * i] = x & 0xff; b[4 * i + 1] = (x >>> 8) & 0xff; b[4 * i + 2] = (x >>> 16) & 0xff; b[4 * i + 3] = (x >>> 24) & 0xff;
  }
  return b;
}

function rateBytes(s: Uint32Array) {
  return toBytes(s, 0, 4);
}
function setRate(s: Uint32Array, b: Uint8Array) {
  const w = toWords(b, 4);
  s[0] = w[0]; s[1] = w[1]; s[2] = w[2]; s[3] = w[3];
}

// ---------- EMBER-2: duplex AEAD ----------

export const KEY_BYTES = 16;
export const NONCE_BYTES = 12;
export const TAG_BYTES = 8;
const IV2 = 0x454d4232; // "EMB2"
const R_INIT = 12;
const R_BLOCK = 6;

function init2(key: Uint8Array, nonce: Uint8Array): { s: Uint32Array; k: Uint32Array } {
  const k = toWords(key, 4);
  const n = toWords(nonce, 3);
  const s = Uint32Array.of(IV2, n[0], n[1], n[2], k[0], k[1], k[2], k[3]);
  permute(s, R_INIT);
  for (let i = 0; i < 4; i++) s[4 + i] ^= k[i];
  return { s, k };
}

function absorbAD(s: Uint32Array, ad: Uint8Array) {
  if (ad.length) {
    const padded = pad(ad);
    for (let o = 0; o < padded.length; o += 16) {
      const r = rateBytes(s);
      for (let i = 0; i < 16; i++) r[i] ^= padded[o + i];
      setRate(s, r);
      permute(s, R_BLOCK);
    }
  }
  s[7] ^= 1; // domain separation: AD done
}

function finalize2(s: Uint32Array, k: Uint32Array): Uint8Array {
  for (let i = 0; i < 4; i++) s[4 + i] ^= k[i];
  permute(s, R_INIT);
  return toBytes(Uint32Array.of((s[6] ^ k[2]) >>> 0, (s[7] ^ k[3]) >>> 0));
}

function pad(b: Uint8Array): Uint8Array {
  const out = new Uint8Array((Math.floor(b.length / 16) + 1) * 16);
  out.set(b);
  out[b.length] = 0x80;
  return out;
}

export function seal(key: Uint8Array, nonce: Uint8Array, ad: Uint8Array, pt: Uint8Array): { ct: Uint8Array; tag: Uint8Array } {
  const { s, k } = init2(key, nonce);
  absorbAD(s, ad);
  const ct = new Uint8Array(pt.length);
  const full = pt.length - (pt.length % 16);
  for (let o = 0; o < full; o += 16) {
    const r = rateBytes(s);
    for (let i = 0; i < 16; i++) r[i] ^= pt[o + i];
    ct.set(r, o);
    setRate(s, r);
    permute(s, R_BLOCK);
  }
  const r = rateBytes(s);
  const last = pt.length - full;
  for (let i = 0; i < last; i++) r[i] ^= pt[full + i];
  r[last] ^= 0x80;
  ct.set(r.subarray(0, last), full);
  setRate(s, r);
  return { ct, tag: finalize2(s, k) };
}

export function open(key: Uint8Array, nonce: Uint8Array, ad: Uint8Array, ct: Uint8Array, tag: Uint8Array): Uint8Array | null {
  const { s, k } = init2(key, nonce);
  absorbAD(s, ad);
  const pt = new Uint8Array(ct.length);
  const full = ct.length - (ct.length % 16);
  for (let o = 0; o < full; o += 16) {
    const r = rateBytes(s);
    for (let i = 0; i < 16; i++) pt[o + i] = r[i] ^ ct[o + i];
    setRate(s, ct.subarray(o, o + 16));
    permute(s, R_BLOCK);
  }
  const r = rateBytes(s);
  const last = ct.length - full;
  for (let i = 0; i < last; i++) {
    pt[full + i] = r[i] ^ ct[full + i];
    r[i] = ct[full + i];
  }
  r[last] ^= 0x80;
  setRate(s, r);
  const want = finalize2(s, k);
  let d = 0;
  for (let i = 0; i < TAG_BYTES; i++) d |= want[i] ^ tag[i];
  return d === 0 ? pt : null;
}

// ---------- EMBER-0: the weak v0 stream cipher ----------

const IV0 = 0x454d4230; // "EMB0"
export const V0_ROUNDS = 3;

/** v0 keystream block j for (key, seq): the full 32-byte state after 3 unkeyed-constant rounds. */
export function v0Block(key: Uint8Array, seq: number, j: number): Uint8Array {
  const k = toWords(key, 4);
  const s = Uint32Array.of(k[0], k[1], k[2], k[3], seq >>> 0, IV0, 0, j >>> 0);
  permute(s, V0_ROUNDS, false);
  return toBytes(s);
}

export function v0Xor(key: Uint8Array, seq: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  for (let o = 0; o < data.length; o += 32) {
    const ks = v0Block(key, seq, o >> 5);
    for (let i = 0; i < 32 && o + i < data.length; i++) out[o + i] = data[o + i] ^ ks[i];
  }
  return out;
}

/**
 * The v0 break: 32 bytes of known plaintext give one full keystream block, which is
 * the whole permutation output. Run the public permutation backwards and the key
 * falls out of words 0..3. Returns null when the inverted state doesn't have v0's
 * fixed words (seq, IV, 0, block index), i.e. the attack failed.
 */
export function v0RecoverKey(ct: Uint8Array, knownPt: Uint8Array, seq: number): Uint8Array | null {
  if (ct.length < 32 || knownPt.length < 32) return null;
  const ks = new Uint8Array(32);
  for (let i = 0; i < 32; i++) ks[i] = ct[i] ^ knownPt[i];
  const s = toWords(ks, 8);
  permuteInv(s, V0_ROUNDS, false);
  if (s[4] !== seq >>> 0 || s[5] !== IV0 || s[6] !== 0 || s[7] !== 0) return null;
  return toBytes(s, 0, 4);
}

// ---------- EMBER-H: sponge hash ----------

const IVH = 0x454d4248; // "EMBH"

export function hash(msg: Uint8Array, outLen = 16): Uint8Array {
  const s = Uint32Array.of(IVH, outLen, 0, 0, 0, 0, 0, 0);
  permute(s, R_INIT);
  const padded = pad(msg);
  for (let o = 0; o < padded.length; o += 16) {
    const r = rateBytes(s);
    for (let i = 0; i < 16; i++) r[i] ^= padded[o + i];
    setRate(s, r);
    permute(s, R_INIT);
  }
  const out = new Uint8Array(outLen);
  for (let o = 0; o < outLen; o += 16) {
    out.set(rateBytes(s).subarray(0, Math.min(16, outLen - o)), o);
    if (o + 16 < outLen) permute(s, R_INIT);
  }
  return out;
}

// ---------- analysis helpers (used by the lab bench and the tests) ----------

/** Average fraction of output bits flipped by a 1-bit input change, over `trials` random states. */
export function avalanche(rounds: number, constants: boolean, trials = 64, rot: readonly number[] = ROT): number {
  let flipped = 0;
  let total = 0;
  const a = new Uint32Array(8);
  for (let t = 0; t < trials; t++) {
    crypto.getRandomValues(a);
    const base = a.slice();
    permute(base, rounds, constants, rot);
    for (let bit = 0; bit < 256; bit += 7) {
      const b = a.slice();
      b[bit >> 5] ^= 1 << (bit & 31);
      permute(b, rounds, constants, rot);
      for (let i = 0; i < 8; i++) flipped += popcount(base[i] ^ b[i]);
      total += 256;
    }
  }
  return flipped / total;
}

/** 32x32 matrix: P(output word-byte j flips | input byte i flipped), at word-byte granularity. */
export function diffusionMatrix(rounds: number, constants: boolean, trials = 24): number[][] {
  const m = Array.from({ length: 32 }, () => new Array(32).fill(0));
  const a = new Uint32Array(8);
  for (let t = 0; t < trials; t++) {
    crypto.getRandomValues(a);
    const base = a.slice();
    permute(base, rounds, constants);
    const bb = toBytes(base);
    for (let i = 0; i < 32; i++) {
      const b = a.slice();
      b[i >> 2] ^= 1 << ((i & 3) * 8 + (t & 7));
      permute(b, rounds, constants);
      const ob = toBytes(b);
      for (let j = 0; j < 32; j++) m[i][j] += popcount((ob[j] ^ bb[j]) & 0xff) / 8;
    }
  }
  return m.map((row) => row.map((x) => x / trials));
}

export function popcount(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
