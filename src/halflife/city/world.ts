/**
 * Shared, mutable view state between the 3D scene and the DOM overlay.
 * Everything here is derived from the live Hub every frame; nothing is scripted.
 */
import * as THREE from 'three';
import type { AlertRec, Hub, NodeRec } from '../runtime/hub';

export const S = 5; // world units between intersections
export const LAMP_H = 1.75;
export const LIT_DELAY = 280; // ms the ACK pulse takes to run down its last arc before the lamp ignites

export const C = {
  ink: '#0F1115',
  amber: '#FF9F43',
  ember: '#FF5A3D',
  sky: '#5CC8FF',
  warm: '#FFD9A6',
  ok: '#7EE2A8',
};

export interface Zone {
  min: [number, number];
  max: [number, number];
}

export interface World {
  pos: Map<number, THREE.Vector3>; // node id -> animated ground position
  gate: THREE.Vector3;
  labels: Map<string, HTMLDivElement>;
  draft: Zone | null; // zone being drawn / armed by the operator
  hover: number | null;
}

export function makeWorld(): World {
  return { pos: new Map(), gate: new THREE.Vector3(), labels: new Map(), draft: null, hover: null };
}

/** Grid geometry for the current hub layout (seat -> intersection). */
export function grid(hub: Hub) {
  const cols = hub.cols();
  const seats = [...hub.nodes.values()].map((n) => n.seat);
  const rows = Math.max(3, Math.ceil((Math.max(-1, ...seats) + 1) / cols));
  const ox = -((cols - 1) / 2) * S + S * 0.5; // shift right a bit to make room for the gateway plaza
  const oz = -((rows - 1) / 2) * S;
  return {
    cols,
    rows,
    ox,
    oz,
    at: (x: number, y: number) => new THREE.Vector3(ox + x * S, 0, oz + y * S),
    gate: new THREE.Vector3(ox - S * 1.15, 0, oz + Math.floor((rows - 1) / 2) * S),
  };
}

export function seatWorld(hub: Hub, seat: number) {
  const g = grid(hub);
  const p = hub.pos(seat);
  return g.at(p.x, p.y);
}

/** The command the city is living through right now: released and inside its 10 s life, else the next sealed one. */
export function activeAlert(hub: Hub, now: number): AlertRec | null {
  const list = [...hub.alerts.values()];
  const live = list.filter((a) => a.releasedAt && now < a.deadline + 1500).pop();
  if (live) return live;
  return (
    list
      .filter((a) => !a.releasedAt && now < a.deadline && (a.scheduledAt || (a.quorum && !a.quorum.failed)))
      .pop() ?? null
  );
}

/** A crowd-quorum command still waiting for its guardians. */
export function pendingQuorum(a: AlertRec | null) {
  return a?.quorum && !a.quorum.firedAt && !a.quorum.failed ? a.quorum : null;
}

export const inZone = (a: AlertRec | null, n: NodeRec) => !a?.zone || a.zone.includes(n.seat);

/** Route parent of a node (the neighbour one hop closer to the gateway), or 'gate' for hop 1. */
export function parentOf(hub: Hub, n: NodeRec, bySeat: Map<number, NodeRec>): NodeRec | 'gate' | null {
  if (n.status !== 'online' || n.hop >= 255) return null;
  if (n.hop === 1) return 'gate';
  const c = hub.cols();
  const { x, y } = hub.pos(n.seat);
  let best: NodeRec | null = null;
  let bestD = 9;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= c || ny < 0) continue;
      const m = bySeat.get(ny * c + nx);
      if (!m || m.status !== 'online' || m.hop !== n.hop - 1) continue;
      const d = Math.abs(dx) + Math.abs(dy); // prefer straight streets over diagonals
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
  return best;
}

/** Bounding box around a set of seats, padded to the middle of the surrounding blocks. */
export function zoneOfSeats(hub: Hub, seats: number[]): Zone | null {
  if (!seats.length) return null;
  const ps = seats.map((s) => seatWorld(hub, s));
  const xs = ps.map((p) => p.x);
  const zs = ps.map((p) => p.z);
  const pad = S * 0.5;
  return { min: [Math.min(...xs) - pad, Math.min(...zs) - pad], max: [Math.max(...xs) + pad, Math.max(...zs) + pad] };
}

export function seatsInZone(hub: Hub, z: Zone): number[] {
  const out: number[] = [];
  for (const n of hub.nodes.values()) {
    if (n.status === 'evicted') continue;
    const p = seatWorld(hub, n.seat);
    if (p.x >= z.min[0] && p.x <= z.max[0] && p.z >= z.min[1] && p.z <= z.max[1]) out.push(n.seat);
  }
  return out.sort((a, b) => a - b);
}
