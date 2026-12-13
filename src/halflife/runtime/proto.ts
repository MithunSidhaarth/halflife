/** Helpers shared by hub, node and lab: sealing frames, ECDH enrolment, payload codecs, epochs. */
import { concat, dec, enc, put16, u16 } from '../core/bytes';
import { hash, open, seal } from '../core/ember';
import { ad, decode, encode, F_RETX, F_V2, fromWire, nonce, toWire, type Frame, T } from '../core/frame';
import { EPOCH_MS } from '../core/chains';

export const LIFETIME_MS = 10_000;
export const HB_MS = 2000;
export const NODE_TIMEOUT_MS = 5000; // hub marks a node unreachable after this much silence
export const HUB_TIMEOUT_MS = 3500; // node marks the hub unreachable after ~3 missed beacons
export const ACK_TIMEOUT_MS = 700;
export const TX_SLOT_MS = 180;

export type Head = Omit<Frame, 'payload' | 'tag'>;

export function sealFrame(key: Uint8Array, h: Head, pt: Uint8Array): Frame {
  const { ct, tag } = seal(key, nonce(h), ad(h, pt.length), pt);
  return { ...h, flags: h.flags | F_V2, payload: ct, tag };
}

export function openFrame(key: Uint8Array, f: Frame): Uint8Array | null {
  return open(key, nonce(f), ad(f, f.payload.length), f.payload, f.tag);
}

export function wireOf(f: Frame): Uint8Array {
  return toWire(encode(f));
}

export function asRetransmit(wire: Uint8Array): Uint8Array {
  const f = parse(wire);
  if (typeof f === 'string') return wire;
  return wireOf({ ...f, flags: f.flags | F_RETX });
}

export function parse(wire: Uint8Array): Frame | string {
  const raw = fromWire(wire);
  if (!raw) return 'cobs';
  return decode(raw);
}

export const epochOf = (t: number, t0: number) => Math.floor((t - t0) / EPOCH_MS);
export const epochStart = (e: number, t0: number) => t0 + e * EPOCH_MS;

// ----- ECDH enrolment (standard P-256 for key agreement; the cipher is ours) -----

/** WebCrypto calls still running. Tests wait for 0 instead of guessing how many ticks ECDH takes under load. */
export const cryptoInflight = { n: 0 };
async function tracked<T>(p: () => Promise<T>): Promise<T> {
  cryptoInflight.n++;
  try {
    return await p();
  } finally {
    cryptoInflight.n--;
  }
}

export async function ecdhPair(): Promise<CryptoKeyPair> {
  return tracked(() => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']) as Promise<CryptoKeyPair>);
}
export async function rawPub(k: CryptoKeyPair): Promise<Uint8Array> {
  return tracked(async () => new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)));
}
export async function deriveKdev(mine: CryptoKeyPair, peerRaw: Uint8Array): Promise<Uint8Array> {
  return tracked(() => deriveKdevRaw(mine, peerRaw));
}
async function deriveKdevRaw(mine: CryptoKeyPair, peerRaw: Uint8Array): Promise<Uint8Array> {
  const peer = await crypto.subtle.importKey('raw', peerRaw.slice() as Uint8Array<ArrayBuffer>, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, mine.privateKey, 256));
  return hash(concat(bits, enc.encode('halflife/kdev')));
}
export const fingerprint = (pub: Uint8Array) => Array.from(hash(pub, 16).subarray(0, 3), (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();

// ----- DATA payloads: [kind][msgId:2][utf8 text] -----

export const K = {
  ALERT: 1,
  PING: 2,
  PONG: 3,
  TEXT: 4,
  REPAIR: 5,
  ZALERT: 6, // zone-scoped alert (broadcast or repair): [6][msgId u16][n u8][seat u16 * n][utf8 text]
} as const;
export type K = (typeof K)[keyof typeof K];

export function dataPt(kind: K, msgId: number, text: string): Uint8Array {
  const t = enc.encode(text).subarray(0, 200);
  const b = new Uint8Array(3 + t.length);
  b[0] = kind;
  put16(b, 1, msgId);
  b.set(t, 3);
  return b;
}
/** Zone alert: only nodes whose seat is listed act on it; everyone else still ACKs (delivery stays measurable). */
export function zonePt(msgId: number, zone: number[], text: string): Uint8Array {
  const seats = zone.slice(0, 255);
  const t = enc.encode(text).subarray(0, 200);
  const b = new Uint8Array(4 + seats.length * 2 + t.length);
  b[0] = K.ZALERT;
  put16(b, 1, msgId);
  b[3] = seats.length;
  seats.forEach((s, i) => put16(b, 4 + i * 2, s));
  b.set(t, 4 + seats.length * 2);
  return b;
}
export function readData(pt: Uint8Array): { kind: K; msgId: number; text: string; zone?: number[] } {
  if (pt[0] === K.ZALERT && pt.length >= 4) {
    const n = pt[3];
    const zone = Array.from({ length: n }, (_, i) => u16(pt, 4 + i * 2));
    return { kind: K.ZALERT, msgId: u16(pt, 1), text: dec.decode(pt.subarray(4 + n * 2)), zone };
  }
  return { kind: pt[0] as K, msgId: u16(pt, 1), text: dec.decode(pt.subarray(3)) };
}

// ----- security report codes -----
export const S = {
  DUPLICATE: 1,
  KEY_ERASED: 2,
  TAG_FAIL: 3,
  EXPIRED: 4,
  LATE: 5,
  NO_KEY: 6,
  DOWNGRADE: 7,
  HUB_LOST: 8,
  RECONNECTED: 9,
  QUORUM_FAIL: 10,
} as const;
export type S = (typeof S)[keyof typeof S];
export const S_NAME: Record<number, string> = {
  1: 'DUPLICATE', 2: 'KEY ERASED', 3: 'TAG FAIL', 4: 'EXPIRED', 5: 'LATE KEY', 6: 'NO KEY', 7: 'DOWNGRADE', 8: 'HUB LOST', 9: 'RECONNECTED', 10: 'QUORUM FAIL',
};

export const hex4 = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
export const now = () => Date.now();
export { T };

/** Tiny observable so React can subscribe with useSyncExternalStore. */
export class Observable {
  private ls = new Set<() => void>();
  version = 0;
  subscribe = (l: () => void) => {
    this.ls.add(l);
    return () => this.ls.delete(l);
  };
  getVersion = () => this.version;
  protected changed() {
    this.version++;
    for (const l of this.ls) l();
  }
}
