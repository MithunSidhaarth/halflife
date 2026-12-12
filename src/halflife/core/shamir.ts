/**
 * Shamir secret sharing over GF(256) (AES field, x^8+x^4+x^3+x+1), byte-wise.
 * Used for crowd-quorum release: the key that opens a critical command is split
 * k-of-n across phones, and the dealer erases it.
 */
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x ^= (x << 1) ^ (x & 0x80 ? 0x11b : 0); // multiply by 3
    x &= 0xff;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a: number, b: number) => (a ? EXP[LOG[a] + 255 - LOG[b]] : 0);

export interface Share {
  x: number; // 1..255
  y: Uint8Array;
}

export function split(secret: Uint8Array, k: number, n: number): Share[] {
  if (k < 1 || k > n || n > 255) throw new Error('bad k/n');
  const coeffs = Array.from({ length: secret.length }, (_, i) => {
    const c = new Uint8Array(k);
    crypto.getRandomValues(c);
    c[0] = secret[i];
    return c;
  });
  return Array.from({ length: n }, (_, j) => {
    const x = j + 1;
    const y = new Uint8Array(secret.length);
    for (let i = 0; i < secret.length; i++) {
      let acc = 0;
      for (let d = k - 1; d >= 0; d--) acc = mul(acc, x) ^ coeffs[i][d];
      y[i] = acc;
    }
    return { x, y };
  });
}

/** Lagrange interpolation at 0. With fewer than k shares the result is uniformly random garbage. */
export function combine(shares: Share[]): Uint8Array {
  const len = shares[0].y.length;
  const out = new Uint8Array(len);
  for (let j = 0; j < shares.length; j++) {
    let l = 1;
    for (let m = 0; m < shares.length; m++) if (m !== j) l = mul(l, div(shares[m].x, shares[m].x ^ shares[j].x));
    for (let i = 0; i < len; i++) out[i] ^= mul(shares[j].y[i], l);
  }
  return out;
}
