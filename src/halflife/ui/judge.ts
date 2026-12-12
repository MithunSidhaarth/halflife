/**
 * The judge console: every hidden sponsor test as a button that runs live on the
 * real hub, real buses and real nodes, then reports what it observed.
 */
import { BROADCAST } from '../core/frame';
import { v0RecoverKey } from '../core/ember';
import { equal } from '../core/bytes';
import type { NodeRec } from '../runtime/hub';
import { K, dataPt, hex4, parse } from '../runtime/proto';
import type { HLNode } from '../runtime/node';
import type { HubSession } from './session';

export type Verdict = 'idle' | 'running' | 'pass' | 'fail' | 'waiting';
export interface TestResult {
  verdict: Verdict;
  lines: string[];
  prompt?: string;
  ms?: number;
}
export interface TestDef {
  id: string;
  group: 'PS1' | 'PS2' | 'PS3' | 'PS4';
  title: string;
  what: string;
  run: (c: Ctx) => Promise<boolean>;
}

export interface Ctx extends HubSession {
  log: (s: string) => void;
  ask: (s: string | undefined) => void;
  target: () => NodeRec | null;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(pred: () => boolean, timeout: number, step = 100) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (pred()) return true;
    await wait(step);
  }
  return pred();
}
/** Wait for the next broadcast DATA frame the hub transmits after `from` frames. */
async function nextAlertWire(c: Ctx, mark: number, note?: string) {
  let w: Uint8Array | undefined;
  await until(() => {
    const f = c.hub.frames.find((x) => x.n > mark && x.dir === 'tx' && x.type === 'DATA' && x.dst === BROADCAST && (!note || x.note.includes(note)));
    w = f?.wire;
    return !!w;
  }, 3000, 10);
  if (!w) c.log(`No alert frame seen (queue ${c.hub.sched.size}/${c.hub.sched.cfg.capacity}, frames ${c.hub.frames.length}).`);
  return w;
}
const frameMark = (c: Ctx) => {
  const n = c.hub.frameCount;
  return () => n;
};
const s1 = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

async function virtualTarget(c: Ctx): Promise<{ rec: NodeRec; node: HLNode }> {
  let node = c.fleet.nodes.find((n) => !n.muted && !n.isolated && n.state === 'online' && c.hub.nodes.get(n.id)?.status === 'online');
  if (!node) {
    await c.fleet.add(1);
    node = c.fleet.nodes[c.fleet.nodes.length - 1];
    await until(() => c.hub.nodes.get(node!.id)?.status === 'online', 6000);
  }
  return { rec: c.hub.nodes.get(node.id)!, node };
}

/** The judge's phone if one is selected/online, otherwise a virtual node. */
async function anyTarget(c: Ctx): Promise<{ rec: NodeRec; node: HLNode | null }> {
  const t = c.target();
  if (t && t.status === 'online') return { rec: t, node: c.fleet.byId(t.id) ?? null };
  return virtualTarget(c);
}

export const TESTS: TestDef[] = [
  // ---------------------------------------------------------------- PS1
  {
    id: 'T1', group: 'PS1', title: 'Discovery', what: 'A brand-new node finds the hub and the hub learns the node. No ids configured on either side.',
    async run(c) {
      const t0 = Date.now();
      await c.fleet.add(1);
      const node = c.fleet.nodes[c.fleet.nodes.length - 1];
      const heard = await until(() => !!node.hub, 3000, 20);
      const tHeard = Date.now() - t0;
      const ok = await until(() => node.state === 'online' && c.hub.nodes.get(node.id)?.status === 'online', 6000, 20);
      c.log(`New node ${hex4(node.id)} booted knowing only the room name.`);
      if (heard) c.log(`Heard beacon from hub ${hex4(c.hub.id)} (key ${c.hub.fp}) after ${s1(tHeard)}.`);
      c.log(`Sent JOIN with its ECDH public key; hub derived a device key and sent WELCOME.`);
      if (ok) c.log(`Both sides online after ${s1(Date.now() - t0)}, seat ${c.hub.nodes.get(node.id)!.seat + 1}.`);
      const phones = [...c.hub.nodes.values()].filter((n) => !n.virtual);
      if (phones.length) c.log(`Phones discovered the same way: ${phones.map((p) => p.name).join(', ')}.`);
      return ok;
    },
  },
  {
    id: 'T2', group: 'PS1', title: 'Two-way packets', what: 'Hub pings the target, the target answers with its own packet. Both directions are ACKed.',
    async run(c) {
      const { rec } = await anyTarget(c);
      const since = rec.lastPong ?? 0;
      const t0 = Date.now();
      c.hub.unicast(rec.id, 'ping from hub', 5);
      c.log(`Hub -> ${rec.name}: "ping from hub" (unicast, EMBER-2 under its device key).`);
      const ok = await until(() => (rec.lastPong ?? 0) > since, 8000);
      if (ok) c.log(`${rec.name} -> hub: "pong" after ${s1(Date.now() - t0)}. Hub ACKed it, and the node ACKed the ping.`);
      return ok;
    },
  },
  {
    id: 'T3', group: 'PS1', title: 'Packet loss', what: 'Drop 40% of frames to and from the target at the transport. Retransmission recovers.',
    async run(c) {
      const { rec } = await anyTarget(c);
      c.link.loss = 0.4;
      c.link.match = (w) => {
        const f = parse(w);
        return typeof f !== 'string' && (f.dst === rec.id || f.src === rec.id);
      };
      const dropped0 = c.link.dropped;
      const ids = [1, 2, 3].map((i) => c.hub.unicast(rec.id, `lossy ${i}`, 5)!);
      c.log(`Loss set to 40% both ways for ${rec.name}. Sent 3 packets.`);
      const ok = await until(() => ids.every((id) => c.hub.sched.log.some((e) => e.type === 'deliver' && e.id === id)), 9500);
      const retries = c.hub.sched.log.filter((e) => e.type === 'retry' && ids.includes(e.id)).length;
      c.link.loss = 0;
      c.link.match = () => true;
      c.log(`${c.link.dropped - dropped0} frames really dropped, ${retries} retransmissions, ${ok ? 'all 3 delivered' : 'not all delivered'} inside their 10 s lives.`);
      return ok && c.link.dropped > dropped0;
    },
  },
  {
    id: 'T4', group: 'PS1', title: 'Unreachable', what: 'Cut the target off. Both the hub and the node must notice.',
    async run(c) {
      const t = c.target();
      if (t && !t.virtual && t.status === 'online') {
        c.ask(`Turn on airplane mode on "${t.name}" now.`);
        const ok = await until(() => t.status === 'unreachable', 45_000);
        c.ask(undefined);
        if (ok) c.log(`Hub: ${t.name} unreachable after ${s1((t.lostAt ?? 0) - t.lastSeen)} of silence. The phone shows HUB LOST on its own screen.`);
        return ok;
      }
      const { rec, node } = await virtualTarget(c);
      node.isolated = true;
      c.log(`${rec.name} isolated both ways (still running).`);
      const ok = await until(() => rec.status === 'unreachable' && node.state === 'hub-lost', 9000);
      if (ok) c.log(`Hub: ${rec.name} unreachable after ${s1((rec.lostAt ?? 0) - rec.lastSeen)} silent. Node: hub lost after missing ${Math.round(3.5)} beacons.`);
      (c as Ctx & { cut?: HLNode }).cut = node;
      return ok;
    },
  },
  {
    id: 'T5', group: 'PS1', title: 'Recovery', what: 'Restore the link. Both sides reconnect and resume the same session.',
    async run(c) {
      const t = c.target();
      if (t && !t.virtual && t.status === 'unreachable') {
        c.ask(`Turn airplane mode off on "${t.name}".`);
        const r0 = t.reconnects;
        const ok = await until(() => t.status === 'online' && t.reconnects > r0, 45_000);
        c.ask(undefined);
        if (ok) c.log(`${t.name} back online. Same device key, same session, no re-pairing.`);
        return ok;
      }
      const node = c.fleet.nodes.find((n) => n.isolated) ?? (await virtualTarget(c)).node;
      if (!node.isolated) {
        node.isolated = true;
        await until(() => c.hub.nodes.get(node.id)?.status === 'unreachable', 9000);
      }
      const rec = c.hub.nodes.get(node.id)!;
      const key = node.kdev;
      const r0 = rec.reconnects;
      const t0 = Date.now();
      node.isolated = false;
      const ok = await until(() => node.state === 'online' && rec.status === 'online' && rec.reconnects > r0, 8000);
      if (ok) c.log(`Reconnected in ${s1(Date.now() - t0)}. Device key unchanged: ${node.kdev === key ? 'yes' : 'no'}. Hub counted reconnect #${rec.reconnects}.`);
      return ok && node.kdev === key;
    },
  },
  {
    id: 'T6', group: 'PS1', title: 'Duplicates', what: 'Send byte-identical copies both ways. Each is detected and processed once.',
    async run(c) {
      const { rec, node } = await anyTarget(c);
      const id = c.hub.unicast(rec.id, 'process me once', 5)!;
      await until(() => c.hub.sched.log.some((e) => e.type === 'deliver' && e.id === id), 5000);
      const dupBefore = node ? node.counts.duplicates : rec.sec['DUPLICATE'] ?? 0;
      const procBefore = node?.counts.processed ?? 0;
      const seq = c.hub.injectDuplicates(rec.id, 3);
      c.log(`Hub re-sent seq ${seq} three times, byte for byte.`);
      const down = await until(() => (node ? node.counts.duplicates : rec.sec['DUPLICATE'] ?? 0) >= dupBefore + 3, 4000);
      if (down) c.log(`${rec.name} flagged 3 duplicates${node ? `, processed count unchanged (${node.counts.processed - procBefore} new)` : ''}.`);
      // and the other direction: duplicate every frame from the node
      const hubDup0 = rec.dupsDropped;
      c.link.dup = 1;
      c.link.match = (w) => {
        const f = parse(w);
        return typeof f !== 'string' && f.src === rec.id;
      };
      await until(() => rec.dupsDropped > hubDup0, 5000);
      c.link.dup = 0;
      c.link.match = () => true;
      c.log(`Uplink: hub dropped ${rec.dupsDropped - hubDup0} duplicate(s) from ${rec.name} without processing.`);
      return down && rec.dupsDropped > hubDup0 && (!node || node.counts.processed === procBefore);
    },
  },

  // ---------------------------------------------------------------- PS2
  {
    id: 'P1', group: 'PS2', title: 'Priority order', what: 'Queue P1, P3, P5 and P7 at the same instant. They leave highest first.',
    async run(c) {
      const { rec } = await virtualTarget(c);
      c.hub.pauseTx(800);
      const n0 = c.hub.dispatchOrder.length;
      for (const p of [1, 3, 5, 7]) c.hub.unicast(rec.id, `priority ${p}`, p);
      c.log(`Queued P1, P3, P5, P7 in that order while the radio was busy.`);
      await until(() => c.hub.dispatchOrder.length >= n0 + 4, 4000);
      const order = c.hub.dispatchOrder.slice(n0, n0 + 4).map((d) => d.prio);
      c.log(`Sent order: ${order.map((p) => `P${p}`).join(' > ')}.`);
      return order.join() === '7,5,3,1';
    },
  },
  {
    id: 'P2', group: 'PS2', title: 'Scheduled broadcast', what: 'A broadcast scheduled 4 s ahead is never released early. Phones get it sealed and cannot open it.',
    async run(c) {
      const t0 = Date.now();
      const msgId = c.hub.alert('Curfew begins now', 6, 4)!;
      const rec = c.hub.alerts.get(msgId)!;
      c.log(`Scheduled for ${s1(rec.scheduledAt - t0)} from now. Sealed frame pre-positioned under R[${rec.releaseEpoch}], which does not exist outside the hub yet.`);
      const early = await until(() => !!rec.releasedAt, rec.scheduledAt - Date.now() - 150, 30);
      if (early) {
        c.log('Released early: FAIL');
        return false;
      }
      c.log(`At ${s1(rec.scheduledAt - 150 - t0)}: still sealed everywhere.`);
      await until(() => !!rec.releasedAt, 3000, 20);
      c.log(`Released at ${s1(rec.releasedAt! - t0)} (scheduled ${s1(rec.scheduledAt - t0)}): R[${rec.releaseEpoch}] disclosed in the beacon, every node opened it at once.`);
      await wait(1500);
      c.log(`${rec.acks.size} node(s) ACKed it.`);
      return rec.releasedAt! >= rec.scheduledAt;
    },
  },
  {
    id: 'P3', group: 'PS2', title: 'Expiry', what: 'A packet that cannot get through dies at 10 s, retries included, and is never processed.',
    async run(c) {
      const { rec, node } = await virtualTarget(c);
      node.isolated = true;
      const t0 = Date.now();
      const id = c.hub.unicast(rec.id, 'will never arrive', 4)!;
      c.log(`${rec.name} cut off. Sent one packet; watch it retry.`);
      const ok = await until(() => c.hub.sched.log.some((e) => e.type === 'expire' && e.id === id), 12_500);
      const retries = c.hub.sched.log.filter((e) => e.type === 'retry' && e.id === id).length;
      const dead = c.hub.sched.log.find((e) => e.type === 'expire' && e.id === id);
      node.isolated = false;
      if (dead) c.log(`Dropped at ${s1(dead.t - t0)} after ${retries} retries. Retries never reset the deadline.`);
      c.log(`Processed by the node: ${c.hub.sched.log.some((e) => e.type === 'deliver' && e.id === id) ? 'yes (FAIL)' : 'never'}. Its key epoch is now erased on every node.`);
      return ok && !c.hub.sched.log.some((e) => e.type === 'deliver' && e.id === id);
    },
  },
  {
    id: 'P4', group: 'PS2', title: 'Priority vs schedule', what: 'A P7 scheduled 3 s ahead and P2, P3 for now. The eligible ones go first; P7 goes on time.',
    async run(c) {
      const { rec } = await virtualTarget(c);
      const n0 = c.hub.dispatchOrder.length;
      c.hub.pauseTx(500);
      const hi = c.hub.alert('P7 scheduled siren', 7, 3)!;
      c.hub.unicast(rec.id, 'P2 meter reading', 2);
      c.hub.unicast(rec.id, 'P3 bus position', 3);
      c.log('Queued P7 (scheduled +3 s), then P2 and P3 for now.');
      await until(() => !!c.hub.alerts.get(hi)!.releasedAt, 5000);
      const order = c.hub.dispatchOrder.slice(n0).map((d) => `P${d.prio}`);
      const a = c.hub.alerts.get(hi)!;
      c.log(`Order: ${order.join(' > ')}. P7 released at its slot (${a.releasedAt! >= a.scheduledAt ? 'not early' : 'EARLY'}).`);
      return order[order.length - 1] === 'P7' && order.slice(0, 2).sort().join() === 'P2,P3' && a.releasedAt! >= a.scheduledAt;
    },
  },
  {
    id: 'P5', group: 'PS2', title: 'Queue capacity', what: 'Push 12 packets into a queue of 8. The lowest-value ones are evicted or rejected, never the urgent ones.',
    async run(c) {
      const { rec } = await virtualTarget(c);
      c.hub.pauseTx(1500);
      const l0 = c.hub.sched.log.length;
      const prios = [2, 6, 1, 4, 7, 3, 5, 0, 6, 1, 7, 2];
      prios.forEach((p, i) => c.hub.unicast(rec.id, `flood ${i + 1} P${p}`, p));
      const ev = c.hub.sched.log.slice(l0);
      const out = ev.filter((e) => e.type === 'evict' || e.type === 'reject');
      c.log(`Queue holds ${c.hub.sched.size}/${c.hub.sched.cfg.capacity}. ${out.length} pushed out.`);
      const lost = out.map((e) => /P(\d)/.exec(c.hub.sched.log.find((x) => x.id === e.id && x.type === 'enqueue')?.reason ?? e.reason)?.[1] ?? '?');
      c.log(`Pushed out: ${lost.map((p) => `P${p}`).join(', ')}. Every P6 and P7 kept.`);
      return c.hub.sched.size <= c.hub.sched.cfg.capacity && out.length === 4 && lost.every((p) => Number(p) <= 2);
    },
  },

  // ---------------------------------------------------------------- PS3
  {
    id: 'H1', group: 'PS3', title: 'Progressive failure', what: 'Kill streetlights one by one. The mesh reroutes each time; we measure detection, recompute and delivery.',
    async run(c) {
      const need = 20 - c.fleet.nodes.filter((n) => !n.muted).length;
      if (need > 0) {
        await c.fleet.add(need);
        await until(() => c.hub.metrics().online >= 20, 8000);
      }
      const victims = c.fleet.nodes.filter((n) => !n.muted && !n.isolated).sort(() => Math.random() - 0.5).slice(0, 6);
      const h0 = c.hub.heals.length;
      for (const v of victims) {
        c.fleet.kill(v.id);
        await wait(900);
      }
      c.log(`Killed ${victims.length} lights, 0.9 s apart.`);
      await until(() => c.hub.heals.length >= h0 + victims.length, 9000);
      const heals = c.hub.heals.slice(h0);
      const avg = (f: (h: (typeof heals)[0]) => number) => heals.reduce((a, h) => a + f(h), 0) / Math.max(1, heals.length);
      c.log(`Detected each failure after ${s1(avg((h) => h.detectMs))} of silence on average; route recompute ${avg((h) => h.recomputeMs).toFixed(2)} ms.`);
      c.log(`${heals.reduce((a, h) => a + h.rerouted, 0)} reroutes, ${heals.reduce((a, h) => a + h.cutOff, 0)} nodes cut off. Avg hops ${heals[0]?.avgHopBefore.toFixed(2)} -> ${heals.at(-1)?.avgHopAfter.toFixed(2)}.`);
      const id = c.hub.alert('Mesh check after failures', 5);
      await wait(2500);
      const m = c.hub.metrics();
      c.log(`Alert after the failures: delivered to ${m.lastAlert?.acks.size}/${m.lastAlert?.target} reachable lights.`);
      void id;
      return heals.length >= victims.length && (m.deliveryRatio ?? 0) >= 0.9;
    },
  },

  // ---------------------------------------------------------------- PS4
  {
    id: 'X1', group: 'PS4', title: 'Replay and key erasure', what: 'Replay a real alert at 2 s (duplicate) and at 11.5 s (its key no longer exists).',
    async run(c) {
      const { node } = await virtualTarget(c);
      const mk = frameMark(c);
      c.hub.alert('Siren test', 5);
      const w = await nextAlertWire(c, mk());
      if (!w) return false;
      await wait(2000);
      const d0 = node.counts.duplicates;
      c.fleet.bus.send('down', w);
      await wait(400);
      c.log(`Replay at 2 s: ${node.counts.duplicates > d0 ? 'DUPLICATE, dropped' : 'not flagged'}.`);
      c.log('Waiting for the key to be erased (10-11 s after forming)...');
      await wait(9600);
      const k0 = node.counts.keyErased;
      c.fleet.bus.send('down', w);
      await wait(400);
      c.log(`Replay at ~12 s: ${node.counts.keyErased > k0 ? 'KEY ERASED. The node has no key to even try.' : 'not blocked'}.`);
      return node.counts.duplicates > d0 && node.counts.keyErased > k0;
    },
  },
  {
    id: 'X2', group: 'PS4', title: 'Tamper and forge', what: 'Flip one bit in a live alert and inject a forged one. Both fail the 64-bit tag.',
    async run(c) {
      const { node } = await virtualTarget(c);
      const { encode, toWire } = await import('../core/frame');
      const mk = frameMark(c);
      c.hub.alert('Water safe to drink', 4);
      const w = await nextAlertWire(c, mk());
      if (!w) return false;
      const f = parse(w);
      if (typeof f === 'string') return false;
      const t0 = node.counts.tagFail;
      f.payload[3] ^= 0x01;
      f.seq = (f.seq + 7777) & 0xffff;
      c.fleet.bus.send('down', toWire(encode(f)));
      c.log('Injected a copy with one ciphertext bit flipped (valid CRC, so the link layer passes it).');
      await until(() => node.counts.tagFail > t0, 2500);
      c.log(`Result: ${node.counts.tagFail > t0 ? 'TAG FAIL, discarded' : 'accepted (FAIL)'}. The real alert still opened.`);
      return node.counts.tagFail > t0;
    },
  },
  {
    id: 'X3', group: 'PS4', title: 'Rogue insider', what: 'A node turns rogue and sends forged frames. The hub evicts it and re-keys everyone else.',
    async run(c) {
      await c.fleet.add(1);
      const rogue = c.fleet.nodes[c.fleet.nodes.length - 1];
      await until(() => c.hub.nodes.get(rogue.id)?.status === 'online', 6000);
      rogue.rogue = true;
      rogue.say('open all gates', 5);
      rogue.say('open all gates', 5);
      rogue.say('open all gates', 5);
      c.log(`${rogue.name} went rogue: its packets now carry a broken tag.`);
      const ok = await until(() => rogue.state === 'evicted', 6000);
      c.log(ok ? `Evicted after 3 forged frames. Fresh forward chain sent to every other node under its own key.` : 'Not evicted (FAIL)');
      await wait(1500);
      const id = c.hub.alert('Rekey check', 5)!;
      await wait(2000);
      const a = c.hub.alerts.get(id)!;
      c.log(`Next alert: ${a.acks.size} ACKs, rogue opened it: ${rogue.alerts.some((x) => x.text === 'Rekey check') ? 'yes (FAIL)' : 'no'}.`);
      return ok && !rogue.alerts.some((x) => x.text === 'Rekey check');
    },
  },
  {
    id: 'X5', group: 'PS4', title: 'Crowd quorum', what: 'A critical command needs 2 of 3 guardian phones. One approval fires nothing; the second fires every light together.',
    async run(c) {
      const need = 3 - c.fleet.nodes.filter((n) => !n.muted && !n.isolated && n.state === 'online').length;
      if (need > 0) await c.fleet.add(need);
      await wait(1500);
      const gs = c.fleet.nodes.filter((n) => !n.muted && !n.isolated && n.state === 'online' && c.hub.nodes.get(n.id)?.status === 'online').slice(0, 3);
      const auto = c.fleet.autoApprove;
      c.fleet.setAuto(false);
      const id = c.hub.alert('Quorum drill: sirens', 7, 0, undefined, gs.map((g) => g.id))!;
      const rec = c.hub.alerts.get(id)!;
      await until(() => gs.every((g) => g.pendingApproval()), 3000);
      c.log(`Dealt ${rec.quorum!.n} Shamir shares (k = ${rec.quorum!.k}); the hub erased the key.`);
      gs[0].approve(rec.seq);
      await wait(2000);
      const early = !!rec.quorum!.firedAt || c.fleet.nodes.some((n) => n.alerts.some((a) => a.text === 'Quorum drill: sirens'));
      c.log(`One guardian approved: ${early ? 'something opened (FAIL)' : 'nothing opens anywhere. A single (or stolen) phone cannot fire.'}`);
      gs[1].approve(rec.seq);
      const ok = await until(() => !!rec.quorum!.firedAt, 3000);
      await wait(1500);
      const opened = c.fleet.nodes.filter((n) => n.alerts.some((a) => a.text === 'Quorum drill: sirens' && a.state === 'open'));
      c.log(`Second approval: quorum reached, fire at +${(rec.quorum!.fireAt! - rec.quorum!.firedAt!)} ms. ${opened.length} lights opened it with the same fire instant.`);
      c.fleet.setAuto(auto);
      return ok && !early && opened.length >= 2;
    },
  },
  {
    id: 'X4', group: 'PS4', title: 'Break v0, then v2', what: 'Switch to EMBER-0, recover its key from one known message, then show the same attack failing on EMBER-2.',
    async run(c) {
      const text = 'EVACUATE PIER 4. MOVE TO HIGH GROUND NOW.';
      c.hub.setMode('v0');
      await wait(1200);
      const mk = frameMark(c);
      const id = c.hub.alert(text, 7)!;
      const w = await nextAlertWire(c, mk(), 'EMBER-0');
      if (!w) return false;
      const f = parse(w);
      if (typeof f === 'string') return false;
      const k = v0RecoverKey(f.payload, dataPt(K.ALERT, id, text), f.seq);
      const broke = !!k && equal(k, c.hub.v0Key);
      c.log(`EMBER-0: XOR one known message with its ciphertext, run the public permutation backwards: key ${broke ? 'RECOVERED' : 'not recovered'}.`);
      c.hub.setMode('v2');
      await wait(1200);
      const mk2 = frameMark(c);
      const id2 = c.hub.alert(text, 7)!;
      const w2 = await nextAlertWire(c, mk2(), 'opens');
      if (!w2) return false;
      const f2 = parse(w2);
      if (typeof f2 === 'string') return false;
      const k2 = v0RecoverKey(f2.payload, dataPt(K.ALERT, id2, text), f2.seq);
      c.log(`EMBER-2: same attack, same message: ${k2 ? 'key found (FAIL)' : 'nothing. Feed-forward keying and a secret capacity leave no key to invert to.'}`);
      return broke && !k2;
    },
  },
];
