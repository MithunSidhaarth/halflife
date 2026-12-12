/**
 * ?hl=city — the HALF-LIFE city command center for the big screen.
 * This tab IS the hub: phones that scan the QR join it, virtual lights fill the rest of the city.
 */
import { AnimatePresence, motion } from 'framer-motion';
import QRCode from 'qrcode';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { KEEP_EPOCHS } from '../core/chains';
import { hex4 } from '../runtime/proto';
import type { AlertRec, Hub, HubEvent } from '../runtime/hub';
import { joinUrl, params, startHub, useLive, useNow, isLocal, type HubSession } from '../ui/session';
import { addVirtual, HOP_LATENCY_MS } from './fleet';
import { C, activeAlert, inZone, makeWorld, pendingQuorum, seatsInZone, type World, type Zone } from './world';

const Scene = lazy(() => import('./Scene'));
let fleetOnce: Promise<void> | null = null; // StrictMode runs effects twice; build the fleet once

const COMMANDS = [
  { key: 'EVACUATE', prio: 7, line: 'Leave now via the nearest lit street.', tone: C.ember },
  { key: 'SHELTER', prio: 6, line: 'Shelter in place. Stay indoors.', tone: C.amber },
  { key: 'FLOOD', prio: 5, line: 'Flood warning. Move to high ground.', tone: C.amber },
  { key: 'ALL CLEAR', prio: 3, line: 'All clear. Resume normal movement.', tone: C.sky },
] as const;
const WHEN = [0, 3, 6] as const;

export default function CityPage() {
  const [s, setS] = useState<HubSession | null>(null);
  useEffect(() => {
    document.title = 'HALF-LIFE · City command';
    void startHub().then((sess) => {
      setS(sess);
      (window as unknown as { __city: HubSession }).__city = sess;
      fleetOnce ??= addVirtual(sess, Number(params.get('virt') ?? 30));
    });
  }, []);
  if (!s)
    return (
      <div className="grid h-screen place-items-center bg-ink">
        <p className="font-mono text-sm tracking-wide text-soft">starting hub · building 7,200-key reverse chain…</p>
      </div>
    );
  return <Command s={s} />;
}

function Command({ s }: { s: HubSession }) {
  const { hub } = s;
  useLive(hub, 12);
  const world = useMemo<World>(() => makeWorld(), []);
  const [drawing, setDrawing] = useState(false);
  const [armed, setArmed] = useState<{ zone: Zone; seats: number[]; name: string } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [cmd, setCmd] = useState(0);
  const [when, setWhen] = useState<(typeof WHEN)[number]>(0);
  const [zoneN, setZoneN] = useState(0);
  const [quorum, setQuorum] = useState(false);
  const [auto, setAuto] = useState(s.fleet.autoApprove);

  const ids = [...hub.nodes.keys()];

  const onZone = useCallback(
    (z: Zone | null, done: boolean) => {
      world.draft = z;
      if (!done || !z) return;
      setDrawing(false);
      const big = z.max[0] - z.min[0] > 1.5 && z.max[1] - z.min[1] > 1.5;
      const seats = big ? seatsInZone(hub, z) : [];
      if (!seats.length) {
        world.draft = null;
        setArmed(null);
        return;
      }
      setZoneN((n) => n + 1);
      setArmed({ zone: z, seats, name: `ZONE ${String.fromCharCode(65 + (zoneN % 26))}` });
    },
    [hub, world, zoneN],
  );

  const issue = useCallback(() => {
    const c = COMMANDS[cmd];
    const where = armed ? armed.name : 'CITYWIDE';
    hub.alert(`${c.key} · ${where}. ${c.line}`, c.prio, quorum ? 0 : when, armed?.seats, quorum);
    world.draft = null;
    setArmed(null);
  }, [armed, cmd, hub, when, world, quorum]);

  const clearZone = () => {
    world.draft = null;
    setArmed(null);
    setDrawing(false);
  };

  const blackout = () => {
    if (!armed) return;
    for (const n of hub.nodes.values()) if (armed.seats.includes(n.seat) && n.virtual) s.fleet.kill(n.id);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'z' || e.key === 'Z') setDrawing((d) => !d);
      if (e.key === 'Escape') clearZone();
      if (e.key === 'Enter') issue();
      if (['1', '2', '3', '4'].includes(e.key)) setCmd(Number(e.key) - 1);
      if (e.key === 'r' || e.key === 'R') s.fleet.reviveAll();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  return (
    <div className="relative h-screen w-screen select-none overflow-hidden bg-ink text-paper">
      <div className={`absolute inset-0 ${drawing ? 'cursor-crosshair' : ''}`}>
        <Suspense fallback={null}>
          <Scene hub={hub} world={world} ids={ids} drawing={drawing} selected={selected} onSelect={setSelected} onZone={onZone} />
        </Suspense>
      </div>
      <Labels hub={hub} world={world} selected={selected} />

      {/* edge shading so the HUD reads on a washed-out projector */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-ink/90 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-ink/95 to-transparent" />

      <Brand s={s} />
      <Stats s={s} />
      <Composer
        cmd={cmd} setCmd={setCmd} when={when} setWhen={setWhen} drawing={drawing} setDrawing={setDrawing}
        armed={armed} clearZone={clearZone} issue={issue} blackout={blackout} revive={() => s.fleet.reviveAll()}
        quorum={quorum} setQuorum={setQuorum}
        auto={auto} setAuto={(v) => { s.fleet.setAuto(v); setAuto(v); }}
      />
      <Live hub={hub} />
      <Ticker hub={hub} />
      <AnimatePresence>{selected != null && hub.nodes.has(selected) && <Inspector s={s} id={selected} onClose={() => setSelected(null)} />}</AnimatePresence>
      <AnimatePresence>
        {drawing && (
          <motion.div
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2 rounded-full border border-amber/50 bg-ink/80 px-5 py-2 font-mono text-[13px] tracking-wide text-amber backdrop-blur"
          >
            DRAG ACROSS THE CITY TO DRAW A ZONE · ESC TO CANCEL
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ chrome */

function Brand({ s }: { s: HubSession }) {
  const { hub } = s;
  const now = useNow(20);
  const frac = ((now - hub.t0) % 1000) / 1000;
  const v2 = hub.mode === 'v2';
  return (
    <div className="pointer-events-none absolute left-8 top-7">
      <div className="flex items-baseline gap-4">
        <h1 className="font-display text-[34px] font-semibold leading-none tracking-[-0.02em]">
          HALF<span className="text-amber">—</span>LIFE
        </h1>
        <span className="font-mono text-[12px] uppercase tracking-[0.25em] text-soft">City command</span>
      </div>
      <div className="mt-3 flex items-center gap-3 font-mono text-[12px] text-soft">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-sky" />
        </span>
        <span>
          HUB {hex4(hub.id)} · {hub.fp} · ROOM <span className="text-paper">{s.room}</span> · {isLocal ? 'local tabs' : 'realtime'}
        </span>
        <span className={v2 ? 'text-ok' : 'text-ember'}>{v2 ? 'EMBER-2' : 'EMBER-0 (weak)'}</span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <span className="font-mono text-[12px] text-mute">EPOCH</span>
        <span className="font-display text-[22px] tabular-nums leading-none">{hub.epochAt(now)}</span>
        <div className="h-[3px] w-28 overflow-hidden rounded-full bg-line">
          <div className="h-full bg-sky" style={{ width: `${frac * 100}%` }} />
        </div>
      </div>
    </div>
  );
}

function Stats({ s }: { s: HubSession }) {
  const { hub } = s;
  const m = hub.metrics();
  const [qr, setQr] = useState('');
  const url = joinUrl(s.room);
  useEffect(() => {
    void QRCode.toDataURL(url, { margin: 0, scale: 6, color: { dark: '#0F1115', light: '#F2EEE6' } }).then(setQr);
  }, [url]);
  const heal = m.lastHeal;
  const cells: [string, string | number, string?][] = [
    ['Lights online', m.online, C.warm],
    ['Phones', m.phones, C.sky],
    ['Dark', m.unreachable + m.evicted, m.unreachable + m.evicted ? C.ember : undefined],
    ['Avg hops', m.avgHop ? m.avgHop.toFixed(1) : '–'],
  ];
  return (
    <div className="absolute right-8 top-7 flex items-start gap-6">
      <div className="pointer-events-none grid grid-cols-4 gap-x-7 gap-y-1 text-right">
        {cells.map(([k, v, c]) => (
          <div key={k}>
            <div className="font-display text-[30px] font-medium tabular-nums leading-none" style={{ color: c }}>{v}</div>
            <div className="mt-1.5 font-mono text-[10.5px] uppercase tracking-[0.18em] text-mute">{k}</div>
          </div>
        ))}
        {heal && (
          <div className="col-span-4 mt-3 font-mono text-[11.5px] text-soft">
            last heal: dark after <span className="text-paper">{(heal.detectMs / 1000).toFixed(1)} s</span> silence · routes recomputed in{' '}
            <span className="text-paper">{heal.recomputeMs.toFixed(2)} ms</span> · {heal.rerouted} rerouted
            {heal.cutOff ? <span className="text-ember"> · {heal.cutOff} cut off</span> : null}
          </div>
        )}
      </div>
      <a href={url} target="_blank" rel="noreferrer" className="group flex flex-col items-center gap-2 rounded-2xl border border-line bg-panel/80 p-3 backdrop-blur transition hover:border-sky/60">
        {qr ? <img src={qr} alt="Join as a streetlight" className="h-[104px] w-[104px] rounded-md" /> : <div className="h-[104px] w-[104px]" />}
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-soft group-hover:text-sky">Scan · be a light</span>
      </a>
    </div>
  );
}

/* ------------------------------------------------------------------ composer */

function Composer(p: {
  cmd: number; setCmd: (i: number) => void; when: (typeof WHEN)[number]; setWhen: (w: (typeof WHEN)[number]) => void;
  drawing: boolean; setDrawing: (d: boolean) => void; armed: { seats: number[]; name: string } | null;
  clearZone: () => void; issue: () => void; blackout: () => void; revive: () => void;
  quorum: boolean; setQuorum: (v: boolean) => void; auto: boolean; setAuto: (v: boolean) => void;
}) {
  const c = COMMANDS[p.cmd];
  return (
    <div className="absolute bottom-20 left-8 w-[400px] rounded-3xl border border-line bg-panel/85 p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl">
      <div className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.22em] text-mute">Command</div>
      <div className="grid grid-cols-4 gap-1.5">
        {COMMANDS.map((x, i) => (
          <button
            key={x.key}
            onClick={() => p.setCmd(i)}
            className={`rounded-xl border px-2 py-2.5 font-display text-[12.5px] font-semibold tracking-wide transition ${
              i === p.cmd ? 'border-transparent text-ink' : 'border-line text-soft hover:border-soft/50 hover:text-paper'
            }`}
            style={i === p.cmd ? { background: x.tone } : undefined}
          >
            {x.key}
          </button>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-mute">Where</div>
        {p.armed && (
          <button onClick={p.clearZone} className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-mute hover:text-paper">
            clear
          </button>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <button
          onClick={() => p.setDrawing(!p.drawing)}
          className={`rounded-xl border px-3 py-2.5 text-left text-[13px] transition ${
            p.drawing || p.armed ? 'border-amber/70 bg-amber/10 text-amber' : 'border-line text-soft hover:text-paper'
          }`}
        >
          <div className="font-display font-semibold">{p.armed ? p.armed.name : p.drawing ? 'Drawing…' : 'Draw zone'}</div>
          <div className="font-mono text-[10.5px] opacity-70">{p.armed ? `${p.armed.seats.length} lights inside` : 'drag on the map · Z'}</div>
        </button>
        <button
          onClick={p.clearZone}
          className={`rounded-xl border px-3 py-2.5 text-left text-[13px] transition ${!p.armed && !p.drawing ? 'border-sky/60 bg-sky/10 text-sky' : 'border-line text-soft hover:text-paper'}`}
        >
          <div className="font-display font-semibold">Citywide</div>
          <div className="font-mono text-[10.5px] opacity-70">every light acts</div>
        </button>
      </div>

      <div className="mt-4 font-mono text-[10.5px] uppercase tracking-[0.22em] text-mute">Release</div>
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {WHEN.map((w) => (
          <button
            key={w}
            onClick={() => {
              p.setWhen(w);
              p.setQuorum(false);
            }}
            className={`rounded-xl border py-2 font-mono text-[12px] transition ${!p.quorum && w === p.when ? 'border-paper/70 text-paper' : 'border-line text-mute hover:text-paper'}`}
          >
            {w === 0 ? 'now' : `+${w} s`}
          </button>
        ))}
        <button
          onClick={() => p.setQuorum(!p.quorum)}
          title="k of n guardian phones must approve; the hub erased its own key"
          className={`rounded-xl border py-2 font-mono text-[12px] transition ${p.quorum ? 'border-sky/70 bg-sky/10 text-sky' : 'border-line text-mute hover:text-paper'}`}
        >
          quorum
        </button>
      </div>
      {p.quorum && (
        <div className="mt-2 flex items-center justify-between font-mono text-[10.5px] text-soft">
          <span>sealed until k of n guardian phones approve</span>
          <button onClick={() => p.setAuto(!p.auto)} className={p.auto ? 'text-sky' : 'text-mute hover:text-paper'}>
            virtual guardians {p.auto ? 'auto' : 'wait'}
          </button>
        </div>
      )}

      <button
        onClick={p.issue}
        className="group relative mt-5 w-full overflow-hidden rounded-2xl px-5 py-4 text-left text-ink transition active:scale-[0.99]"
        style={{ background: c.tone }}
      >
        <span className="absolute inset-0 -translate-x-full bg-white/25 transition-transform duration-500 group-hover:translate-x-0" />
        <span className="relative flex items-center justify-between">
          <span>
            <span className="block font-display text-[19px] font-bold tracking-wide">ISSUE {c.key}</span>
            <span className="block font-mono text-[11px] opacity-75">
              {p.armed ? `${p.armed.name} · ${p.armed.seats.length} lights` : 'citywide'} · P{c.prio} · {p.quorum ? 'crowd quorum' : p.when ? `opens in ${p.when} s` : 'now'} · dies at 10 s
            </span>
          </span>
          <span className="font-mono text-[12px] opacity-70">↵</span>
        </span>
      </button>

      <div className="mt-3 flex gap-3 font-mono text-[10.5px] uppercase tracking-[0.16em]">
        <button disabled={!p.armed} onClick={p.blackout} className="text-mute transition enabled:hover:text-ember disabled:opacity-40">
          ⏻ blackout zone
        </button>
        <button onClick={p.revive} className="text-mute transition hover:text-ok">
          ↺ restore power · R
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ live commands + event feed */

function Live({ hub }: { hub: Hub }) {
  const now = useNow(30);
  const list = [...hub.alerts.values()].filter((a) => now < a.deadline + 6000).slice(-3).reverse();
  const ev = hub.events.slice(-6).reverse();
  return (
    <div className="absolute bottom-20 right-8 flex w-[440px] flex-col gap-3">
      <AnimatePresence initial={false}>
        {list.map((a) => (
          <motion.div
            key={a.msgId}
            layout
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 30 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
          >
            <CommandCard hub={hub} a={a} now={now} />
          </motion.div>
        ))}
      </AnimatePresence>
      <div className="rounded-3xl border border-line bg-panel/70 p-4 backdrop-blur-xl">
        <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.22em] text-mute">Hub log</div>
        <ul className="space-y-1.5">
          {ev.map((e, i) => (
            <li key={`${e.t}-${i}`} className="flex gap-3 text-[12.5px] leading-snug" style={{ opacity: 1 - i * 0.12 }}>
              <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: TONE[e.tone] }} />
              <span className="text-soft">{e.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const TONE: Record<HubEvent['tone'], string> = { info: '#6B7380', ok: C.ok, warn: C.amber, bad: C.ember, key: C.sky };

function CommandCard({ hub, a, now }: { hub: Hub; a: AlertRec; now: number }) {
  const life = Math.max(0, Math.min(1, (a.deadline - now) / 10_000));
  const dead = now >= a.deadline;
  const sealed = !a.releasedAt || now < a.releasedAt;
  const [title, ...rest] = a.text.split('. ');
  const nodes = [...hub.nodes.values()].filter((n) => n.status !== 'evicted');
  const zoneNodes = nodes.filter((n) => inZone(a, n));
  const zoneAck = zoneNodes.filter((n) => a.acks.has(n.id)).length;
  const lat = [...a.acks.values()].sort((x, y) => x - y);
  const p50 = lat.length ? lat[Math.floor(lat.length / 2)] : null;
  const max = lat.length ? lat[lat.length - 1] : null;
  const q = a.quorum;
  const status = q?.failed
    ? `QUORUM FAILED · ${q.approvals.size} OF ${q.k}`
    : dead
      ? 'KEY ERASED · EXPIRED'
      : q && !q.firedAt
        ? `AWAITING ${q.k} OF ${q.n}`
        : sealed
          ? q ? 'FIRING' : `SEALED UNTIL R[${a.releaseEpoch || '…'}]`
          : 'RELEASED';
  const color = dead ? '#6B7380' : sealed ? C.sky : a.prio >= 7 ? C.ember : C.amber;
  return (
    <div className={`overflow-hidden rounded-3xl border bg-panel/85 backdrop-blur-xl transition-colors ${dead ? 'border-line' : 'border-line/80'}`}>
      <div className="h-[3px] w-full bg-line">
        <div className="h-full" style={{ width: `${life * 100}%`, background: color, boxShadow: dead ? undefined : `0 0 14px ${color}` }} />
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className={dead ? 'opacity-45' : ''}>
            <div className="font-display text-[17px] font-semibold leading-tight">{title}</div>
            <div className="mt-0.5 text-[12px] text-soft">{rest.join('. ')}</div>
          </div>
          <div className="shrink-0 text-right font-mono text-[10.5px] tracking-[0.14em]" style={{ color }}>
            {status}
            {sealed && !dead && a.scheduledAt ? (
              <div className="mt-1 font-display text-[22px] tabular-nums tracking-normal text-paper">{Math.max(0, (a.scheduledAt - now) / 1000).toFixed(1)}s</div>
            ) : null}
          </div>
        </div>
        {q && (
          <div className="mt-3">
            <div className="flex gap-1">
              {Array.from({ length: q.k }, (_, i) => (
                <div key={i} className="h-1.5 flex-1 rounded-full transition-colors" style={{ background: i < q.approvals.size ? C.amber : '#2A303A', boxShadow: i < q.approvals.size ? `0 0 10px ${C.amber}` : undefined }} />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px]">
              {q.guardians.map((g) => {
                const ok = q.approvals.get(g.id);
                return (
                  <span key={g.id} className={ok != null ? 'text-amber' : 'text-mute'}>
                    {ok != null ? '●' : '○'} {g.name}
                    {ok != null ? ` ${(ok / 1000).toFixed(1)} s` : ''}
                  </span>
                );
              })}
            </div>
          </div>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[11px] text-mute">
          <div>
            <div className="font-display text-[18px] tabular-nums text-paper">
              {zoneAck}<span className="text-mute">/{zoneNodes.length}</span>
            </div>
            {a.zone ? 'in zone acked' : 'acked'}
          </div>
          <div>
            <div className="font-display text-[18px] tabular-nums text-paper">{p50 != null ? `${p50}` : '–'}<span className="text-[12px] text-mute"> ms</span></div>
            p50 after release
          </div>
          <div>
            <div className="font-display text-[18px] tabular-nums text-paper">{max != null ? `${max}` : '–'}<span className="text-[12px] text-mute"> ms</span></div>
            slowest ({a.repairs} repair{a.repairs === 1 ? '' : 's'})
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ bottom ticker: the two key chains */

function Ticker({ hub }: { hub: Hub }) {
  const now = useNow(10);
  const e = hub.epochAt(now);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center">
      <div className="flex items-center gap-6 rounded-full border border-line bg-ink/70 px-6 py-2.5 font-mono text-[12.5px] backdrop-blur">
        <span className="text-sky">
          R[{e}] <span className="text-soft">disclosed in beacon</span>
        </span>
        <span className="text-line">│</span>
        <span className="text-amber">
          F[{Math.max(0, e - KEEP_EPOCHS)}] <span className="text-soft">erased on every light</span>
        </span>
        <span className="text-line">│</span>
        <span className="text-soft">
          a command is born at its release key, dies with its forward key · <span className="text-paper">10 s</span>
        </span>
        <span className="text-line">│</span>
        <span className="text-mute">virtual lights: {HOP_LATENCY_MS} ms per relay hop</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ labels projected from the 3D scene */

function Labels({ hub, world, selected }: { hub: Hub; world: World; selected: number | null }) {
  const now = Date.now();
  const e = hub.epochAt(now);
  const a = activeAlert(hub, now);
  const reg = (key: string) => (el: HTMLDivElement | null) => {
    if (el) world.labels.set(key, el);
    else world.labels.delete(key);
  };
  const lastHeal = hub.heals[hub.heals.length - 1];
  const showHeal = lastHeal && now - lastHeal.t < 5000;
  const base = 'pointer-events-none absolute left-0 top-0 whitespace-nowrap will-change-transform';
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div ref={reg('gate')} className={base}>
        <div className="-translate-x-1/2 -translate-y-full text-center">
          <div className="font-display text-[13px] font-semibold tracking-[0.2em] text-paper">GATEWAY</div>
          <div className="font-mono text-[10.5px] text-sky">beacon R[{e}]</div>
        </div>
      </div>
      <div ref={reg('F')} className={base}>
        <div className="-translate-x-full -translate-y-1/2 pr-2 text-right font-mono text-[10.5px] leading-tight text-amber">
          F · forward keys
          <br />
          <span className="text-soft">held 10 s, then erased</span>
        </div>
      </div>
      <div ref={reg('R')} className={base}>
        <div className="-translate-y-1/2 pl-2 font-mono text-[10.5px] leading-tight text-sky">
          R · release keys
          <br />
          <span className="text-soft">one disclosed per second</span>
        </div>
      </div>
      {a && !a.releasedAt && a.releaseEpoch > e && (
        <div ref={reg(`rel:${a.releaseEpoch}`)} className={base}>
          <div className="-translate-y-1/2 pl-3 font-mono text-[11px] font-medium text-amber">◂ {a.text.split(' · ')[0]} opens at R[{a.releaseEpoch}]</div>
        </div>
      )}
      {[...hub.nodes.values()].map((n) => {
        const sel = n.id === selected;
        const q = pendingQuorum(a);
        const guardian = q?.guardians.some((g) => g.id === n.id);
        if (n.virtual && !sel && !guardian) return null;
        const ack = a?.acks.get(n.id);
        return (
          <div key={n.id} ref={reg(`n:${n.id}`)} className={base}>
            <div className="-translate-x-1/2 -translate-y-full text-center">
              <div
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] backdrop-blur ${
                  n.status === 'online' ? 'border-sky/40 bg-ink/70 text-paper' : 'border-ember/50 bg-ink/70 text-ember'
                }`}
              >
                {n.virtual ? '' : <span className="text-sky">◉ PHONE · </span>}
                {n.name}
                {n.status !== 'online' ? ` · ${n.status.toUpperCase()}` : ''}
                {guardian ? <span className={q!.approvals.has(n.id) ? 'text-amber' : 'text-sky'}> · {q!.approvals.has(n.id) ? 'APPROVED' : n.virtual ? 'GUARDIAN' : 'GUARDIAN · hold to approve'}</span> : null}
                {ack != null && a && Date.now() < a.deadline ? <span className="text-amber"> · {ack} ms</span> : null}
              </div>
            </div>
          </div>
        );
      })}
      {showHeal && (
        <div ref={reg(`heal:${lastHeal.node}:${lastHeal.t}`)} className={base}>
          <div className="-translate-x-1/2 -translate-y-full text-center">
            <div className="rounded-xl border border-ember/50 bg-ink/80 px-3 py-1.5 font-mono text-[11px] text-ember backdrop-blur">
              DARK · {(lastHeal.detectMs / 1000).toFixed(1)} s silent
              <div className="text-sky">mesh healed in {lastHeal.recomputeMs.toFixed(2)} ms · {lastHeal.rerouted} rerouted</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ inspector */

function Inspector({ s, id, onClose }: { s: HubSession; id: number; onClose: () => void }) {
  const { hub } = s;
  const n = hub.nodes.get(id)!;
  const v = s.fleet.byId(id);
  const now = useNow(10);
  const rows: [string, string][] = [
    ['kind', n.virtual ? 'virtual light' : 'phone'],
    ['status', n.status],
    ['seat', String(n.seat + 1)],
    ['hops to gateway', n.hop >= 255 ? 'no route' : String(n.hop)],
    ['last heard', `${((now - n.lastSeen) / 1000).toFixed(1)} s ago`],
    ['reconnects', String(n.reconnects)],
    ['blocked', Object.entries(n.sec).map(([k, c]) => `${k} ×${c}`).join(', ') || '–'],
  ];
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      className="absolute left-1/2 top-28 w-[360px] -translate-x-1/2 rounded-3xl border border-line bg-panel/90 p-5 backdrop-blur-xl"
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="font-display text-[20px] font-semibold">{n.name}</div>
          <div className="font-mono text-[11px] text-mute">id {hex4(n.id)} · session {hex4(n.sess)}</div>
        </div>
        <button onClick={onClose} className="font-mono text-[12px] text-mute hover:text-paper">✕</button>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-y-1 font-mono text-[12px]">
        {rows.map(([k, val]) => (
          <div key={k} className="contents">
            <dt className="text-mute">{k}</dt>
            <dd className="text-right text-paper">{val}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button onClick={() => hub.unicast(id, 'are you there?')} className="rounded-xl border border-sky/50 py-2 font-mono text-[12px] text-sky hover:bg-sky/10">
          ping (ACK + pong)
        </button>
        {v ? (
          v.muted ? (
            <button onClick={() => s.fleet.revive(id)} className="rounded-xl border border-ok/50 py-2 font-mono text-[12px] text-ok hover:bg-ok/10">
              restore power
            </button>
          ) : (
            <button onClick={() => s.fleet.kill(id)} className="rounded-xl border border-ember/50 py-2 font-mono text-[12px] text-ember hover:bg-ember/10">
              cut power
            </button>
          )
        ) : (
          <button onClick={() => hub.evict(id, 'operator revoked')} className="rounded-xl border border-ember/50 py-2 font-mono text-[12px] text-ember hover:bg-ember/10">
            revoke + rekey
          </button>
        )}
      </div>
      {v && <p className="mt-3 text-[11.5px] leading-snug text-mute">Cutting power silences this light for real. The hub notices after 5 s without a heartbeat and re-routes everyone behind it.</p>}
    </motion.div>
  );
}
