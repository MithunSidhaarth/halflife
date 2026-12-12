/**
 * The two key chains that make a message's lifetime a property of the keys.
 *
 * Forward chain F (group secret, given to each node at enrolment, encrypted under
 * its own device key): F[e+1] = H("F" | F[e]). Every node erases F[e] once epoch
 * e+11 starts, so a frame formed at epoch e can no longer be opened by an honest
 * node 10-11 s later. Erasure also gives forward secrecy: steal a phone later and
 * the old traffic stays sealed.
 *
 * Reverse chain R (TESLA-style, hub only): R[i] = H("R" | R[i+1]) from a random
 * R[N]. The hub publishes the anchor R[0] at enrolment and discloses R[e] in its
 * beacon at epoch e. Nobody, nodes included, can compute R[e] before that, so a
 * broadcast scheduled for epoch r literally cannot be opened early. A frame keyed
 * to R[r] that arrives after R[r] is public is rejected (the TESLA rule), so an
 * insider who learns R[r] cannot forge with it.
 *
 * Message key = H("K" | F[e] | R[e + rel]).
 */
import { concat, equal } from './bytes';
import { hash } from './ember';

const TAG_F = Uint8Array.of(0x46);
const TAG_R = Uint8Array.of(0x52);
const TAG_K = Uint8Array.of(0x4b);

export const EPOCH_MS = 1000;
export const KEEP_EPOCHS = 11; // F[e] survives epochs e..e+10, erased when e+11 starts

export const stepF = (f: Uint8Array) => hash(concat(TAG_F, f));
export const stepR = (r: Uint8Array) => hash(concat(TAG_R, r));
export const messageKey = (f: Uint8Array, r: Uint8Array) => hash(concat(TAG_K, f, r));
/** Crowd-quorum commands: also needs Q, which only k phones together can rebuild. */
export const quorumKey = (f: Uint8Array, r: Uint8Array, q: Uint8Array) => hash(concat(TAG_K, f, r, Uint8Array.of(0x51), q));

/** Hub side: the full reverse chain, precomputed (N hashes, ~ms). */
export class ReverseChain {
  readonly chain: Uint8Array[];
  readonly length: number;
  constructor(seed: Uint8Array, length = 7200) {
    this.length = length;
    this.chain = new Array(length + 1);
    this.chain[length] = seed;
    for (let i = length - 1; i >= 0; i--) this.chain[i] = stepR(this.chain[i + 1]);
  }
  get anchor() {
    return this.chain[0];
  }
  at(e: number) {
    return this.chain[Math.min(e, this.length)];
  }
}

/** Node side: verifies disclosures against the last verified value. */
export class ReverseVerifier {
  private known: Uint8Array;
  private knownEpoch: number;
  private disclosed = new Map<number, Uint8Array>();
  constructor(anchor: Uint8Array, anchorEpoch = 0) {
    this.known = anchor;
    this.knownEpoch = anchorEpoch;
    this.disclosed.set(anchorEpoch, anchor);
  }
  /** Highest epoch whose key is public. */
  get latest() {
    return this.knownEpoch;
  }
  /** Accept R[e] only if hashing it (e - known) times lands on the last verified value. */
  accept(e: number, r: Uint8Array): boolean {
    if (e <= this.knownEpoch) return this.disclosed.has(e) && equal(this.disclosed.get(e)!, r);
    if (e - this.knownEpoch > 120) return false;
    let x = r;
    const path: Uint8Array[] = [r];
    for (let i = e; i > this.knownEpoch; i--) {
      x = stepR(x);
      path.push(x);
    }
    if (!equal(x, this.known)) return false;
    // path[k] = R[e - k]
    for (let k = 0; k < path.length - 1; k++) this.disclosed.set(e - k, path[k]);
    this.known = r;
    this.knownEpoch = e;
    for (const k of this.disclosed.keys()) if (k < e - 30) this.disclosed.delete(k);
    return true;
  }
  get(e: number) {
    return this.disclosed.get(e);
  }
}

/** Node side: the forward chain with erasure. */
export class ForwardChain {
  private keys = new Map<number, Uint8Array>();
  private head: number;
  readonly erased: number[] = [];
  constructor(seed: Uint8Array, epoch: number) {
    this.keys.set(epoch, seed);
    this.head = epoch;
  }
  /** Ratchet up to `now` and erase everything older than KEEP_EPOCHS. Returns epochs erased this call. */
  advance(now: number): number[] {
    while (this.head < now) {
      const next = stepF(this.keys.get(this.head)!);
      this.head++;
      this.keys.set(this.head, next);
    }
    const gone: number[] = [];
    for (const [e, k] of this.keys) {
      if (e <= now - KEEP_EPOCHS) {
        k.fill(0); // best effort: JS can't promise the GC didn't copy it
        this.keys.delete(e);
        gone.push(e);
      }
    }
    return gone;
  }
  get(e: number) {
    return this.keys.get(e);
  }
  has(e: number) {
    return this.keys.has(e);
  }
  /** Revocation: zero and forget every key. */
  wipe() {
    for (const k of this.keys.values()) k.fill(0);
    this.keys.clear();
  }
  /** Oldest epoch still held. */
  get oldest() {
    return Math.min(...this.keys.keys());
  }
  get newest() {
    return this.head;
  }
  /** For the UI: which epochs are live. */
  held(): number[] {
    return [...this.keys.keys()].sort((a, b) => a - b);
  }
}

/** Hub side: generates F for any epoch from the current seed (hub never needs to erase to compute). */
export class ForwardSource {
  private cache = new Map<number, Uint8Array>();
  readonly seed: Uint8Array;
  readonly seedEpoch: number;
  constructor(seed: Uint8Array, seedEpoch: number) {
    this.seed = seed;
    this.seedEpoch = seedEpoch;
    this.cache.set(seedEpoch, seed);
  }
  at(e: number): Uint8Array | undefined {
    if (e < this.seedEpoch) return undefined;
    let best = this.seedEpoch;
    for (const k of this.cache.keys()) if (k <= e && k > best) best = k;
    let x = this.cache.get(best)!;
    for (let i = best; i < e; i++) {
      x = stepF(x);
      this.cache.set(i + 1, x);
    }
    for (const k of this.cache.keys()) if (k < e - 40 && k !== this.seedEpoch) this.cache.delete(k);
    return x;
  }
}
