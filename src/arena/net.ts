/**
 * The arena's own side channel (who attacked, what the referee said, what the
 * streetlights display). Attack frames themselves never go through here: they go
 * onto the real city radio (`down`), exactly where the hub's traffic goes.
 */
import { createClient, type RealtimeChannel } from '@supabase/supabase-js';
import { isLocal } from '../halflife/ui/session';
import type { AttackKind } from './attacks';
import type { VerdictName } from './referee';

// Same project and publishable key as net/supabase.ts (meant to ship in client code).
const SB_URL = 'https://sfelvbaruuhxkqlapygq.supabase.co';
const KEY = 'sb_publishable_5yKozyfQrkyJbhr7MRx0qA_eO5HM_Xj';

export type ArenaMsg =
  | { t: 'hello'; who: string; pid: string }
  | { t: 'attempt'; id: string; pid: string; who: string; kind: AttackKind; note: string; wire: string | null; at: number }
  | { t: 'result'; id: string; pid: string; verdict: VerdictName; detail: string; final: boolean; score: number }
  | { t: 'public'; text: string; v0: boolean; at: number; mode: 'v0' | 'v2' }
  | { t: 'ping' };

export interface ArenaLink {
  send(m: ArenaMsg): void;
  on(h: (m: ArenaMsg) => void): () => void;
  close(): void;
}

class LocalLink implements ArenaLink {
  private ch: BroadcastChannel;
  private hs = new Set<(m: ArenaMsg) => void>();
  constructor(room: string) {
    this.ch = new BroadcastChannel(`halflife-arena:${room}`);
    this.ch.onmessage = (e: MessageEvent<ArenaMsg>) => this.hs.forEach((h) => h(e.data));
  }
  send(m: ArenaMsg) {
    this.ch.postMessage(m);
  }
  on(h: (m: ArenaMsg) => void) {
    this.hs.add(h);
    return () => this.hs.delete(h);
  }
  close() {
    this.ch.close();
  }
}

class RealtimeLink implements ArenaLink {
  private ch: RealtimeChannel;
  private hs = new Set<(m: ArenaMsg) => void>();
  private live = false;
  private queue: ArenaMsg[] = [];
  constructor(room: string) {
    const sb = createClient(SB_URL, KEY, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { params: { eventsPerSecond: 20 } } });
    this.ch = sb.channel(`hl-${room}-arena`, { config: { broadcast: { self: false, ack: false } } });
    this.ch.on('broadcast', { event: 'm' }, ({ payload }) => this.hs.forEach((h) => h(payload as ArenaMsg)));
    this.ch.subscribe((s) => {
      this.live = s === 'SUBSCRIBED';
      if (this.live) for (const m of this.queue.splice(0)) this.send(m);
    });
  }
  send(m: ArenaMsg) {
    if (!this.live) {
      this.queue.push(m);
      return;
    }
    void this.ch.send({ type: 'broadcast', event: 'm', payload: m });
  }
  on(h: (m: ArenaMsg) => void) {
    this.hs.add(h);
    return () => this.hs.delete(h);
  }
  close() {
    void this.ch.unsubscribe();
  }
}

export const arenaLink = (room: string): ArenaLink => (isLocal ? new LocalLink(room) : new RealtimeLink(room));

export function attackUrl(room: string) {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('hl', 'attack');
  u.searchParams.set('room', room);
  if (isLocal) u.searchParams.set('net', 'local');
  return u.toString();
}

export const pid = () => {
  let p = sessionStorage.getItem('hl-pid');
  if (!p) {
    p = Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem('hl-pid', p);
  }
  return p;
};
