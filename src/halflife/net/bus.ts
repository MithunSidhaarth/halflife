/**
 * Transports. A bus has two directions: `down` (hub -> everyone) and `up`
 * (nodes -> hub). Every frame on a bus is the exact wire bytes (COBS + 0x00),
 * so what the hub draws in its byte strip is what crossed the network.
 */
/** 'verdict' is a public telemetry topic: nodes announce what they rejected (no secrets), for the arena. */
export type Dir = 'down' | 'up' | 'verdict';
export type Handler = (wire: Uint8Array, dir: Dir) => void;

export interface Bus {
  readonly name: string;
  send(dir: Dir, wire: Uint8Array): void;
  /** Listen to one or both directions. Returns an unsubscribe function. */
  listen(dirs: Dir[], h: Handler): () => void;
  close(): void;
}

/** In-process bus (virtual nodes inside the hub tab, tests). Async delivery like a real network. */
export class MemoryBus implements Bus {
  readonly name = 'memory';
  private hs = new Set<{ dirs: Dir[]; h: Handler }>();
  private latencyMs: number;
  constructor(latencyMs = 0) {
    this.latencyMs = latencyMs;
  }
  send(dir: Dir, wire: Uint8Array) {
    const copy = wire.slice();
    const deliver = () => {
      for (const l of [...this.hs]) if (l.dirs.includes(dir)) l.h(copy, dir);
    };
    if (this.latencyMs > 0) setTimeout(deliver, this.latencyMs);
    else queueMicrotask(deliver);
  }
  listen(dirs: Dir[], h: Handler) {
    const l = { dirs, h };
    this.hs.add(l);
    return () => this.hs.delete(l);
  }
  close() {
    this.hs.clear();
  }
}

/** Same-browser multi-tab bus for rehearsals without a network (?net=local). */
export class TabBus implements Bus {
  readonly name = 'tabs';
  private ch: BroadcastChannel;
  private hs = new Set<{ dirs: Dir[]; h: Handler }>();
  constructor(room: string) {
    this.ch = new BroadcastChannel(`halflife:${room}`);
    this.ch.onmessage = (e: MessageEvent<{ dir: Dir; w: Uint8Array }>) => {
      for (const l of [...this.hs]) if (l.dirs.includes(e.data.dir)) l.h(new Uint8Array(e.data.w), e.data.dir);
    };
  }
  send(dir: Dir, wire: Uint8Array) {
    this.ch.postMessage({ dir, w: wire });
  }
  listen(dirs: Dir[], h: Handler) {
    const l = { dirs, h };
    this.hs.add(l);
    return () => this.hs.delete(l);
  }
  close() {
    this.ch.close();
  }
}

/** Fan a role's traffic over several buses (hub: real phones on Supabase + virtual nodes in memory). */
export class MultiBus implements Bus {
  readonly name: string;
  readonly buses: Bus[];
  constructor(buses: Bus[]) {
    this.buses = buses;
    this.name = buses.map((b) => b.name).join('+');
  }
  send(dir: Dir, wire: Uint8Array) {
    for (const b of this.buses) b.send(dir, wire);
  }
  listen(dirs: Dir[], h: Handler) {
    const offs = this.buses.map((b) => b.listen(dirs, h));
    return () => offs.forEach((o) => o());
  }
  close() {
    this.buses.forEach((b) => b.close());
  }
}

/**
 * Link conditioner: real frame loss and duplication at the transport boundary,
 * not a drawing. `match` picks which frames it applies to (e.g. one judge phone).
 */
export class Conditioner implements Bus {
  readonly name: string;
  loss = 0; // 0..1
  dup = 0; // 0..1
  /** Fully cut (unplugged). */
  cut = false;
  match: (wire: Uint8Array, dir: Dir) => boolean = () => true;
  dropped = 0;
  duplicated = 0;
  private inner: Bus;
  constructor(inner: Bus) {
    this.inner = inner;
    this.name = inner.name;
  }
  private fate(wire: Uint8Array, dir: Dir): number {
    if (!this.match(wire, dir)) return 1;
    if (this.cut) return 0;
    if (Math.random() < this.loss) return 0;
    if (Math.random() < this.dup) return 2;
    return 1;
  }
  send(dir: Dir, wire: Uint8Array) {
    const n = this.fate(wire, dir);
    if (n === 0) this.dropped++;
    if (n === 2) this.duplicated++;
    for (let i = 0; i < n; i++) this.inner.send(dir, wire);
  }
  listen(dirs: Dir[], h: Handler) {
    return this.inner.listen(dirs, (w, d) => {
      const n = this.fate(w, d);
      if (n === 0) this.dropped++;
      if (n === 2) this.duplicated++;
      for (let i = 0; i < n; i++) h(w, d);
    });
  }
  close() {
    this.inner.close();
  }
}
