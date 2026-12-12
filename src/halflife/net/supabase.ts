import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import { b64, fromB64 } from '../core/bytes';
import type { Bus, Dir, Handler } from './bus';

/** Same receiver project the Lastcall live mode uses. The publishable key is meant to ship in client code. */
const URL = 'https://sfelvbaruuhxkqlapygq.supabase.co';
const KEY = 'sb_publishable_5yKozyfQrkyJbhr7MRx0qA_eO5HM_Xj';

let client: ReturnType<typeof createClient> | null = null;
const sb = () => (client ??= createClient(URL, KEY, { realtime: { params: { eventsPerSecond: 50 } } }));

export type LinkState = 'connecting' | 'live' | 'down';

/**
 * Supabase Realtime broadcast as the radio. Two topics per room:
 *  - down: hub -> nodes (nodes and the lab subscribe)
 *  - up:   nodes -> hub (only the hub and the lab subscribe; nodes post over HTTP
 *          without joining, so 40 phones don't each receive 40 heartbeats)
 */
export class SupabaseBus implements Bus {
  readonly name = 'supabase';
  private chans = new Map<Dir, RealtimeChannel>();
  private hs = new Set<{ dirs: Dir[]; h: Handler }>();
  private sendOnly = new Map<Dir, RealtimeChannel>();
  state: LinkState = 'connecting';
  onState?: (s: LinkState) => void;

  readonly room: string;
  constructor(room: string, subscribe: Dir[]) {
    this.room = room;
    for (const dir of subscribe) this.join(dir);
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', () => this.set('down'));
      window.addEventListener('online', () => this.rejoin());
    }
  }

  private topic(dir: Dir) {
    return `hl-${this.room}-${dir}`;
  }

  private set(s: LinkState) {
    if (this.state !== s) {
      this.state = s;
      this.onState?.(s);
    }
  }

  private join(dir: Dir) {
    const ch = sb().channel(this.topic(dir), { config: { broadcast: { self: false, ack: false } } });
    ch.on('broadcast', { event: 'f' }, ({ payload }) => {
      const w = fromB64((payload as { w: string }).w);
      for (const l of [...this.hs]) if (l.dirs.includes(dir)) l.h(w, dir);
    });
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') this.set('live');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') this.set('down');
    });
    this.chans.set(dir, ch);
  }

  private rejoin() {
    for (const [dir, ch] of this.chans) {
      void sb().removeChannel(ch);
      this.join(dir);
    }
  }

  send(dir: Dir, wire: Uint8Array) {
    const payload = { w: b64(wire) };
    const joined = this.chans.get(dir);
    if (joined && this.state === 'live') {
      void joined.send({ type: 'broadcast', event: 'f', payload });
      return;
    }
    let ch = this.sendOnly.get(dir);
    if (!ch) {
      ch = sb().channel(this.topic(dir));
      this.sendOnly.set(dir, ch);
    }
    ch.httpSend('f', payload).catch(() => {
      /* a lost frame is the protocol's problem: ACK/retry handles it */
    });
  }

  listen(dirs: Dir[], h: Handler) {
    const l = { dirs, h };
    this.hs.add(l);
    return () => this.hs.delete(l);
  }

  close() {
    for (const ch of [...this.chans.values(), ...this.sendOnly.values()]) void sb().removeChannel(ch);
    this.hs.clear();
  }
}
