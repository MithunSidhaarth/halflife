/**
 * The HALF-LIFE frame: one byte layout that carries PS1 (link), PS2 (scheduling
 * metadata) and PS4 (crypto) at once.
 *
 *  off size field
 *   0   1   ver(4) | type(4)
 *   1   1   flags: b0 v2 crypto, b1 retransmit (not authenticated), b2 broadcast
 *   2   2   src id
 *   4   2   dst id (0xFFFF = everyone)
 *   6   2   session (random per boot)
 *   8   2   seq      -> PS1 dedup key, PS4 nonce part, PS2 retry identity
 *  10   2   ack      (piggybacked ack seq)
 *  12   4   formation epoch (1 s hub epochs)
 *  16   2   formation ms within the epoch
 *  18   1   release delta (epochs after formation when the key is disclosed)
 *  19   1   priority (0-7)
 *  20   1   payload length
 *  21   n   payload (ciphertext)
 *  21+n 8   tag (EMBER-2) or zeros
 *  29+n 2   CRC-16 over everything before it
 *
 * Header (21 B) is the AEAD associated data, so nobody can change the formation
 * time, priority or seq without failing the tag. On the wire the frame is COBS
 * encoded and terminated with 0x00, exactly as on a UART.
 */
import { cobsDecode, cobsEncode, crc16, put16, put32, u16, u32 } from './bytes';
import { TAG_BYTES } from './ember';

export const VERSION = 1;
export const HEADER_BYTES = 21;
export const CRC_BYTES = 2;
export const OVERHEAD_BYTES = HEADER_BYTES + TAG_BYTES + CRC_BYTES;
export const BROADCAST = 0xffff;

export const T = {
  BEACON: 1,
  JOIN: 2,
  WELCOME: 3,
  DATA: 4,
  ACK: 5,
  HB: 6,
  REKEY: 7,
  EVICT: 8,
  SEC: 9,
  ROUTE: 10,
  SHARE: 11,
  APPROVE: 12,
  QUORUM: 13,
} as const;
export type T = (typeof T)[keyof typeof T];

export const TYPE_NAME: Record<number, string> = {
  1: 'BEACON', 2: 'JOIN', 3: 'WELCOME', 4: 'DATA', 5: 'ACK', 6: 'HB', 7: 'REKEY', 8: 'EVICT', 9: 'SEC', 10: 'ROUTE', 11: 'SHARE', 12: 'APPROVE', 13: 'QUORUM',
};

export const F_V2 = 1;
export const F_RETX = 2;
export const F_BCAST = 4;
/** The alert's key also needs the crowd-quorum secret Q. */
export const F_QUORUM = 8;

export interface Frame {
  type: T;
  flags: number;
  src: number;
  dst: number;
  sess: number;
  seq: number;
  ack: number;
  epoch: number;
  ms: number;
  rel: number;
  prio: number;
  payload: Uint8Array;
  tag: Uint8Array;
}

export function header(f: Omit<Frame, 'payload' | 'tag'> & { len: number }, forAD = false): Uint8Array {
  const h = new Uint8Array(HEADER_BYTES);
  h[0] = (VERSION << 4) | (f.type & 0x0f);
  h[1] = forAD ? f.flags & ~F_RETX : f.flags;
  put16(h, 2, f.src);
  put16(h, 4, f.dst);
  put16(h, 6, f.sess);
  put16(h, 8, f.seq);
  put16(h, 10, f.ack);
  put32(h, 12, f.epoch);
  put16(h, 16, f.ms);
  h[18] = f.rel & 0xff;
  h[19] = f.prio & 0xff;
  h[20] = f.len & 0xff;
  return h;
}

/** Associated data = header with the retransmit flag masked, so a retry is byte-identical to the original for the crypto. */
export function ad(f: Omit<Frame, 'payload' | 'tag'>, len: number): Uint8Array {
  return header({ ...f, len }, true);
}

/** 12-byte nonce, built from fields the header already carries: zero extra bytes on the wire. */
export function nonce(f: Pick<Frame, 'src' | 'sess' | 'seq' | 'epoch' | 'type'>): Uint8Array {
  const n = new Uint8Array(12);
  put16(n, 0, f.src);
  put16(n, 2, f.sess);
  put16(n, 4, f.seq);
  put32(n, 6, f.epoch);
  n[10] = f.type;
  n[11] = 0x48; // 'H'
  return n;
}

export function encode(f: Frame): Uint8Array {
  if (f.payload.length > 255) throw new Error('payload too long');
  const len = HEADER_BYTES + f.payload.length + TAG_BYTES + CRC_BYTES;
  const b = new Uint8Array(len);
  b.set(header({ ...f, len: f.payload.length }), 0);
  b.set(f.payload, HEADER_BYTES);
  b.set(f.tag.length ? f.tag.subarray(0, TAG_BYTES) : new Uint8Array(TAG_BYTES), HEADER_BYTES + f.payload.length);
  put16(b, len - 2, crc16(b.subarray(0, len - 2)));
  return b;
}

export type DecodeError = 'short' | 'crc' | 'version' | 'length';

export function decode(b: Uint8Array): Frame | DecodeError {
  if (b.length < HEADER_BYTES + TAG_BYTES + CRC_BYTES) return 'short';
  if (crc16(b.subarray(0, b.length - 2)) !== u16(b, b.length - 2)) return 'crc';
  if (b[0] >> 4 !== VERSION) return 'version';
  const len = b[20];
  if (HEADER_BYTES + len + TAG_BYTES + CRC_BYTES !== b.length) return 'length';
  return {
    type: (b[0] & 0x0f) as T,
    flags: b[1],
    src: u16(b, 2),
    dst: u16(b, 4),
    sess: u16(b, 6),
    seq: u16(b, 8),
    ack: u16(b, 10),
    epoch: u32(b, 12),
    ms: u16(b, 16),
    rel: b[18],
    prio: b[19],
    payload: b.slice(HEADER_BYTES, HEADER_BYTES + len),
    tag: b.slice(HEADER_BYTES + len, HEADER_BYTES + len + TAG_BYTES),
  };
}

/** Wire form: COBS + 0x00 delimiter. */
export function toWire(frame: Uint8Array): Uint8Array {
  const c = cobsEncode(frame);
  const out = new Uint8Array(c.length + 1);
  out.set(c);
  return out;
}

export function fromWire(w: Uint8Array): Uint8Array | null {
  const end = w.indexOf(0);
  return cobsDecode(end >= 0 ? w.subarray(0, end) : w);
}

/** Field boundaries for the UI byte strip. */
export function fieldMap(len: number): { name: string; from: number; to: number }[] {
  return [
    { name: 'ver|type', from: 0, to: 1 },
    { name: 'flags', from: 1, to: 2 },
    { name: 'src', from: 2, to: 4 },
    { name: 'dst', from: 4, to: 6 },
    { name: 'sess', from: 6, to: 8 },
    { name: 'seq', from: 8, to: 10 },
    { name: 'ack', from: 10, to: 12 },
    { name: 'epoch', from: 12, to: 16 },
    { name: 'ms', from: 16, to: 18 },
    { name: 'rel', from: 18, to: 19 },
    { name: 'prio', from: 19, to: 20 },
    { name: 'len', from: 20, to: 21 },
    { name: 'payload', from: 21, to: 21 + len },
    { name: 'tag', from: 21 + len, to: 29 + len },
    { name: 'crc', from: 29 + len, to: 31 + len },
  ];
}
