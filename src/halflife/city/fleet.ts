/**
 * Virtual streetlights for the command center. Same HLNode code as a phone, but each
 * one hears the hub through a HopBus that holds every downlink frame for 80 ms per
 * relay hop on its current route. So a command really reaches a light 4 hops out
 * later than one next to the gateway, and the ACKs the hub collects (which the map
 * draws) carry that delay. Phones are unaffected: they're on the real network.
 */
import type { Bus, Dir, Handler } from '../net/bus';
import { HLNode } from '../runtime/node';
import type { HubSession } from '../ui/session';

export const HOP_LATENCY_MS = 80;

class HopBus implements Bus {
  readonly name = 'hop';
  hop: () => number = () => 1;
  private inner: Bus;
  private lastAt = 0;
  constructor(inner: Bus) {
    this.inner = inner;
  }
  send(dir: Dir, wire: Uint8Array) {
    this.inner.send(dir, wire);
  }
  listen(dirs: Dir[], h: Handler) {
    return this.inner.listen(dirs, (w, d) => {
      if (d !== 'down') return h(w, d);
      const hop = this.hop();
      const delay = (hop >= 255 || hop < 1 ? 1 : hop) * HOP_LATENCY_MS;
      // Keep frame order (a beacon must never overtake the frame it unlocks).
      const at = Math.max(this.lastAt, performance.now() + delay);
      this.lastAt = at;
      setTimeout(() => h(w, d), at - performance.now());
    });
  }
  close() {}
}

let added = 0;
export async function addVirtual(s: HubSession, count: number) {
  for (let i = 0; i < count; i++) {
    added++;
    const bus = new HopBus(s.fleet.bus);
    const node = new HLNode(bus, { name: `Light ${String(added).padStart(2, '0')}`, virtual: true });
    bus.hop = () => node.hop;
    node.autoApprove = s.fleet.autoApprove;
    await node.start(100);
    s.fleet.nodes.push(node);
  }
}
