/** Wiring: which bus each role uses, room codes, and the virtual fleet that lives in the hub tab. */
import { useEffect, useReducer } from 'react';
import { Conditioner, MemoryBus, MultiBus, TabBus, type Bus, type Dir } from '../net/bus';
import { SupabaseBus, announceRoomSupabase, watchLobbySupabase } from '../net/supabase';
import { Hub } from '../runtime/hub';
import { HLNode } from '../runtime/node';
import type { Observable } from '../runtime/proto';

export const params = new URLSearchParams(location.search);
export const isLocal = params.get('net') === 'local';

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export function roomCode(): string {
  // Normalise typed codes ("pkwa ", "pk-wa") so a phone and a hub always agree.
  const fromUrl = (params.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (fromUrl) return fromUrl;
  let r = localStorage.getItem('hl-room');
  if (!r) {
    r = Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
    localStorage.setItem('hl-room', r);
  }
  return r;
}

/** Hubs announce their room; phones watch, so a wrong room code can be fixed in one tap. */
export function announceRoom(room: string): () => void {
  if (!isLocal) return announceRoomSupabase(room);
  const bc = new BroadcastChannel('hl-lobby');
  const ping = () => bc.postMessage({ room });
  ping();
  const id = setInterval(ping, 3000);
  return () => {
    clearInterval(id);
    bc.close();
  };
}

export function watchLobby(cb: (room: string) => void): () => void {
  if (!isLocal) return watchLobbySupabase(cb);
  const bc = new BroadcastChannel('hl-lobby');
  bc.onmessage = (e) => typeof e.data?.room === 'string' && cb(e.data.room);
  return () => bc.close();
}

export function joinUrl(room: string) {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('hl', 'node');
  u.searchParams.set('room', room);
  if (isLocal) u.searchParams.set('net', 'local');
  return u.toString();
}

export function netBus(room: string, subscribe: Dir[]): Bus & { state?: string } {
  return isLocal ? new TabBus(room) : new SupabaseBus(room, subscribe);
}

/** Virtual streetlights: the same node code, on an in-memory bus inside the hub tab. */
export class Fleet {
  readonly nodes: HLNode[] = [];
  private n = 0;
  /** Virtual guardians approve quorum requests by themselves (0.7-3.3 s, like people). */
  autoApprove = true;
  setAuto(v: boolean) {
    this.autoApprove = v;
    for (const x of this.nodes) x.autoApprove = v;
  }
  readonly bus: MemoryBus;
  constructor(bus: MemoryBus) {
    this.bus = bus;
  }
  async add(count: number) {
    for (let i = 0; i < count; i++) {
      this.n++;
      const node = new HLNode(this.bus, { name: `Light ${String(this.n).padStart(2, '0')}`, virtual: true });
      node.autoApprove = this.autoApprove;
      await node.start(100);
      this.nodes.push(node);
    }
  }
  kill(id: number) {
    const n = this.nodes.find((x) => x.id === id);
    if (n) n.muted = true;
  }
  revive(id: number) {
    const n = this.nodes.find((x) => x.id === id);
    if (n) n.muted = false;
  }
  reviveAll() {
    for (const n of this.nodes) n.muted = false;
  }
  byId(id: number) {
    return this.nodes.find((x) => x.id === id);
  }
}

export interface HubSession {
  hub: Hub;
  fleet: Fleet;
  link: Conditioner;
  net: Bus & { state?: string };
  room: string;
}

let hubSession: HubSession | null = null;
export async function startHub(): Promise<HubSession> {
  if (hubSession) return hubSession;
  const room = roomCode();
  const mem = new MemoryBus();
  const net = netBus(room, ['up']);
  const link = new Conditioner(new MultiBus([net, mem]));
  const hub = new Hub(link);
  const fleet = new Fleet(mem);
  hubSession = { hub, fleet, link, net, room };
  await hub.start(50);
  announceRoom(room);
  return hubSession;
}

/** Re-render at most `fps` times a second while the observable changes. */
export function useLive(o: Observable | null | undefined, fps = 12) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!o) return;
    let last = -1;
    const id = setInterval(() => {
      if (o.version !== last) {
        last = o.version;
        force();
      }
    }, 1000 / fps);
    return () => clearInterval(id);
  }, [o, fps]);
}

export function useNow(fps = 30) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const id = setInterval(force, 1000 / fps);
    return () => clearInterval(id);
  }, [fps]);
  return Date.now();
}

export const PRIO_COLOR = (p: number) => (p >= 6 ? '#FF5A3D' : p >= 4 ? '#FF9F43' : p >= 2 ? '#5CC8FF' : '#8B95A3');
