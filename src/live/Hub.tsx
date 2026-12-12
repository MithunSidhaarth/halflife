import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { fetchFleet, type DeviceRow, type DropRow, type MessageRow } from './net';
import { DeviceEngine } from './engine';
import { pc } from '../ui/lib';
import { Spotlight } from '../hero/fx';

const t = (s: string) => new Date(s).getTime();
const ONLINE_MS = 8000;

/** Virtual devices: the same engine as a phone, in this tab, sending real requests through a flaky link. */
function spawnVirtual(n: number, start: number) {
  const out: DeviceEngine[] = [];
  for (let i = 0; i < n; i++) {
    let up = Math.random() < 0.5;
    let flipAt = Date.now() + 1000 + Math.random() * 4000;
    const gate = () => {
      if (Date.now() > flipAt) {
        up = !up;
        flipAt = Date.now() + (up ? 1500 + Math.random() * 3000 : 3000 + Math.random() * 7000);
      }
      return up;
    };
    const id = `sim-${Math.random().toString(36).slice(2, 6)}`;
    const e = new DeviceEngine({ deviceId: id, name: `node-${String(start + i + 1).padStart(2, '0')}`, linkGate: gate, capacity: 10 });
    e.start();
    const traffic = setInterval(() => {
      const r = Math.random();
      if (r < 0.03) e.form({ label: 'IMPACT detected', priority: 7, kind: 'broadcast' });
      else if (r < 0.1) e.form({ label: `water level ${(3.5 + Math.random() * 1.5).toFixed(2)} m`, priority: 6, kind: 'unicast', dest: 'hub' });
      else if (r < 0.14) e.form({ label: 'status to all nodes', priority: 3, kind: 'broadcast', scheduledInMs: 3000 + Math.random() * 4000 });
      else e.form({ label: `telemetry ${(18 + Math.random() * 4).toFixed(1)} °C`, priority: 1 + Math.floor(Math.random() * 2), kind: 'unicast', dest: 'hub', size: 24 });
    }, 700 + Math.random() * 900);
    const stop = e.stop.bind(e);
    e.stop = () => { clearInterval(traffic); stop(); };
    out.push(e);
  }
  return out;
}

export default function Hub() {
  const [data, setData] = useState<{ devices: DeviceRow[]; messages: MessageRow[]; drops: DropRow[]; phones: MessageRow[]; urgent: MessageRow[] } | null>(null);
  const [feed, setFeed] = useState<'phones' | 'urgent' | 'all'>('phones');
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const virtual = useRef<DeviceEngine[]>([]);
  const [vCount, setVCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const pull = () => fetchFleet().then((d) => { if (alive) { setData(d); setErr(null); setNow(Date.now()); } }).catch((e) => alive && setErr(String(e)));
    pull();
    const iv = setInterval(pull, 1000);
    return () => { alive = false; clearInterval(iv); virtual.current.forEach((e) => e.stop()); };
  }, []);

  const addVirtual = (n: number) => {
    virtual.current.push(...spawnVirtual(n, virtual.current.length));
    setVCount(virtual.current.length);
  };
  const stopVirtual = () => {
    virtual.current.forEach((e) => e.stop());
    virtual.current = [];
    setVCount(0);
  };

  const devices = data?.devices ?? [];
  const online = devices.filter((d) => d.last_seen && now - t(d.last_seen) < ONLINE_MS);
  const msgs = data?.messages ?? [];
  const crit = msgs.filter((m) => m.priority >= 6);
  const ages = crit.map((m) => t(m.sent_at) - t(m.formed_at)).sort((a, b) => a - b);
  const median = ages.length ? ages[Math.floor(ages.length / 2)] : null;
  const late = msgs.filter((m) => t(m.sent_at) >= t(m.deadline)).length;
  const early = msgs.filter((m) => m.scheduled_at && t(m.sent_at) < t(m.scheduled_at)).length;
  const totalSent = devices.reduce((a, d) => a + d.sent, 0);
  const totalDropped = devices.reduce((a, d) => a + d.dropped, 0);

  return (
    <div className="mx-auto max-w-[1480px] px-5 pb-20 pt-6 md:px-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <a href="/" className="font-display text-xl font-semibold tracking-tight">lastcall</a>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span className="notch flex items-center gap-2 rounded-full bg-black px-3.5 py-2 ring-1 ring-white/10">
            <span className={clsx('h-2 w-2 rounded-full', err ? 'bg-ember' : 'bg-ok shadow-[0_0_10px_#7EE2A8]')} />
            {err ? <span className="text-ember">receiver unreachable</span> : <span className="text-soft">live · polling every 1 s</span>}
          </span>
        </div>
      </header>

      <section className="relative mt-6 grid items-center gap-8 overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-panel to-ink p-6 md:grid-cols-[1.1fr_1fr] md:p-10">
        <div className="relative z-10">
          <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-amber">city hub · live</div>
          <h1 className="mt-3 font-display text-[clamp(2.2rem,5vw,4.4rem)] font-medium leading-[0.95] tracking-[-0.04em]">
            Every device.<br /><span className="text-soft">One deadline each.</span>
          </h1>
          <p className="mt-4 max-w-md text-[14px] leading-relaxed text-soft">
            Phones and virtual nodes run the scheduler on their own clocks. What reaches this hub, and what they gave up on, shows up here as it happens.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <button type="button" onClick={() => addVirtual(5)} className="btn-primary"><span className="relative z-10">+5 virtual devices</span></button>
            <a href="/?mode=device" target="_blank" rel="noreferrer" className="btn-ghost">Open a device ↗</a>
            {vCount > 0 && <button type="button" onClick={stopVirtual} className="btn-ghost">Stop {vCount}</button>}
          </div>
        </div>
        <Radar devices={devices} now={now} />
      </section>

      <section className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-6">
        <Kpi k="devices online" v={`${online.length}`} sub={`${devices.length} seen`} />
        <Kpi k="delivered" v={totalSent.toLocaleString()} sub="all devices" />
        <Kpi k="dropped on device" v={totalDropped.toLocaleString()} sub="with reasons" />
        <Kpi k="critical, median age" v={median === null ? '—' : `${(median / 1000).toFixed(2)} s`} sub={`P6+ · last ${crit.length}`} tone="amber" />
        <Kpi k="sent after deadline" v={String(late)} sub={`of last ${msgs.length}`} tone={late ? 'bad' : 'ok'} />
        <Kpi k="broadcast sent early" v={String(early)} sub={`of last ${msgs.length}`} tone={early ? 'bad' : 'ok'} />
      </section>

      <section className="mt-8">
        <Title text="Fleet" right="phones and virtual nodes, each with its own queue" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <AnimatePresence initial={false}>
            {devices.slice(0, 24).map((d) => {
              const on = !!d.last_seen && now - t(d.last_seen) < ONLINE_MS;
              return (
                <motion.div key={d.device_id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} whileHover={{ y: -3 }} className={clsx('rounded-xl border p-3 transition-colors', on ? 'border-sky/30 bg-panel shadow-[0_10px_30px_-18px_#5CC8FF]' : 'border-line bg-panel/50')}>
                  <div className="flex items-center gap-2">
                    <span className={clsx('relative h-2 w-2 rounded-full', on ? 'bg-sky' : 'bg-mute')}>{on && <span className="absolute inset-0 animate-ping rounded-full bg-sky/60" />}</span>
                    <span className="truncate font-display text-[15px] font-medium">{d.name}</span>
                    {d.device_id.startsWith('sim-') ? <span className="ml-auto font-mono text-[9px] text-mute">virtual</span> : <span className="ml-auto font-mono text-[9px] text-amber">phone</span>}
                  </div>
                  <div className="mt-2 grid grid-cols-3 font-mono text-[10px] text-soft">
                    <span>q {d.queue_len}</span><span className="text-sky">✓ {d.sent}</span><span className="text-amber">× {d.dropped}</span>
                  </div>
                  <div className="mt-1 font-mono text-[9px] text-mute">{on ? 'online' : d.last_seen ? `silent ${Math.round((now - t(d.last_seen)) / 1000)} s` : ''}</div>
                </motion.div>
              );
            })}
          </AnimatePresence>
          {devices.length === 0 && <div className="col-span-full rounded-lg border border-dashed border-line p-6 text-[13px] text-soft">No devices yet. Open the device page on a phone, or add virtual devices.</div>}
        </div>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Spotlight className="min-w-0 rounded-2xl border border-line bg-panel p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-mute">Arrivals · what actually reached the hub</span>
            <div className="flex overflow-hidden rounded-md border border-line font-mono text-[11px]">
              {([['phones', `phones (${data?.phones.length ?? 0})`], ['urgent', 'P5+'], ['all', 'everything']] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setFeed(k)} className={clsx('px-2.5 py-1', feed === k ? 'bg-paper text-ink' : 'text-soft hover:text-paper')}>{l}</button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-[2.5rem_6rem_1fr_4.5rem_3rem] gap-x-3 border-b border-line pb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-mute">
            <span>pri</span><span>device</span><span>message</span><span className="text-right">age sent</span><span className="text-right">tries</span>
          </div>
          <ol className="max-h-[560px] overflow-hidden">
            <AnimatePresence initial={false}>
              {(feed === 'phones' ? data?.phones ?? [] : feed === 'urgent' ? data?.urgent ?? [] : msgs).slice(0, 40).map((m) => {
                const age = t(m.sent_at) - t(m.formed_at);
                const name = devices.find((d) => d.device_id === m.device_id)?.name ?? m.device_id;
                return (
                  <motion.li key={m.device_id + m.msg_id} layout initial={{ opacity: 0, backgroundColor: 'rgba(255,159,67,0.15)' }} animate={{ opacity: 1, backgroundColor: 'rgba(0,0,0,0)' }} transition={{ duration: 0.8 }} className="grid grid-cols-[2.5rem_6rem_1fr_4.5rem_3rem] items-center gap-x-3 border-b border-line/50 py-1.5 font-mono text-[11px]">
                    <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: pc(m.priority) }} />P{m.priority}</span>
                    <span className="truncate text-soft">{name}</span>
                    <span className={clsx('truncate', m.priority >= 6 ? 'text-amber' : 'text-paper')}>{m.label}{m.kind === 'broadcast' && <span className="text-sky"> · all</span>}</span>
                    <span className="text-right tabular text-paper">{(age / 1000).toFixed(2)} s</span>
                    <span className={clsx('text-right', m.attempts > 1 ? 'text-amber' : 'text-mute')}>{m.attempts}</span>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ol>
          {feed === 'phones' && (data?.phones.length ?? 0) === 0 && (
            <div className="mt-3 rounded-lg border border-dashed border-line p-4 text-[12px] text-soft">
              No phone messages yet. Open this site with <span className="font-mono text-paper">?mode=device</span> on a phone and tap a button.
            </div>
          )}
        </Spotlight>

        <Spotlight className="min-w-0 rounded-2xl border border-line bg-panel p-5">
          <Title text="Drop receipts" right="what devices gave up on, and why" />
          <ol className="max-h-[560px] space-y-2 overflow-hidden">
            <AnimatePresence initial={false}>
              {(data?.drops ?? []).slice(0, 20).map((d) => {
                const name = devices.find((x) => x.device_id === d.device_id)?.name ?? d.device_id;
                return (
                  <motion.li key={d.device_id + d.msg_id} layout initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} className="border-b border-line/50 pb-2 font-mono text-[11px]">
                    <div className="flex gap-2">
                      <span className={clsx('uppercase', d.type === 'expire' ? 'text-amber' : 'text-ember')}>{d.type}</span>
                      <span className="text-paper">P{d.priority} {d.label}</span>
                      <span className="ml-auto text-mute">{name}</span>
                    </div>
                    <div className="mt-0.5 text-mute">{d.reason}</div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ol>
        </Spotlight>
      </div>

      <p className="mt-10 max-w-3xl text-[12px] leading-relaxed text-mute">
        Every row here is a real write to a Postgres receiver. Each device runs the Lastcall scheduler on its own clock and its own queue. Phones go
        offline for real (airplane mode). Virtual nodes run the same code in this tab with a link that drops for 3 to 10 s at a time. Ingest is
        idempotent on (device, message id), so a retry after a lost acknowledgement never double-counts. “Sent after deadline” and “broadcast sent early” are
        checked by the hub from the rows themselves.
      </p>
    </div>
  );
}

function Kpi({ k, v, sub, tone }: { k: string; v: string; sub?: string; tone?: 'ok' | 'bad' | 'amber' }) {
  return (
    <div className="bg-panel p-4 transition-colors hover:bg-card">
      <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-mute">{k}</div>
      <div className={clsx('mt-1 font-display text-3xl font-medium tabular', tone === 'ok' ? 'text-ok' : tone === 'bad' ? 'text-ember' : tone === 'amber' ? 'text-amber' : 'text-paper')}>{v}</div>
      {sub && <div className="font-mono text-[10px] text-mute">{sub}</div>}
    </div>
  );
}

function Title({ text, right }: { text: string; right?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between font-mono text-[10px] uppercase tracking-[0.2em] text-mute">
      <span>{text}</span>
      {right && <span className="normal-case tracking-normal">{right}</span>}
    </div>
  );
}

/** Devices around the hub. A line lights up for each device heard from in the last 8 s. */
function Radar({ devices, now }: { devices: DeviceRow[]; now: number }) {
  const list = devices.slice(0, 24);
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[420px]">
      <svg viewBox="-110 -110 220 220" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id="rg"><stop offset="0" stopColor="#5CC8FF" stopOpacity="0.18" /><stop offset="1" stopColor="#5CC8FF" stopOpacity="0" /></radialGradient>
          <linearGradient id="sweep" x1="0" x2="1"><stop offset="0" stopColor="#5CC8FF" stopOpacity="0" /><stop offset="1" stopColor="#5CC8FF" stopOpacity="0.35" /></linearGradient>
        </defs>
        <circle r="100" fill="url(#rg)" />
        {[35, 65, 95].map((r) => <circle key={r} r={r} fill="none" stroke="#2A303A" strokeDasharray="2 4" />)}
        <g className="radar-sweep"><path d="M0 0 L100 0 A100 100 0 0 0 70.7 -70.7 Z" fill="url(#sweep)" /></g>
        {list.map((d, i) => {
          const on = !!d.last_seen && now - t(d.last_seen) < ONLINE_MS;
          const ang = (i / Math.max(list.length, 1)) * Math.PI * 2 - Math.PI / 2;
          const r = 55 + (i % 3) * 18;
          const x = Math.cos(ang) * r, y = Math.sin(ang) * r;
          return (
            <g key={d.device_id}>
              <line x1="0" y1="0" x2={x} y2={y} stroke={on ? '#5CC8FF' : '#2A303A'} strokeOpacity={on ? 0.55 : 0.6} strokeDasharray={on ? '3 3' : '1 4'} className={on ? 'flow' : ''} />
              <circle cx={x} cy={y} r={on ? 4 : 3} fill={on ? '#5CC8FF' : '#6B7380'} />
              {on && <circle cx={x} cy={y} r="4" fill="none" stroke="#5CC8FF" className="ping-ring" />}
              <text x={x} y={y + 12} textAnchor="middle" fontSize="6" fill="#AEB6C2" fontFamily="JetBrains Mono, monospace">{d.name}</text>
            </g>
          );
        })}
        <circle r="9" fill="#0F1115" stroke="#FF9F43" />
        <circle r="3.5" fill="#FF9F43" className="ember-dot" />
      </svg>
      {list.length === 0 && <div className="absolute inset-x-0 bottom-2 text-center font-mono text-[10px] text-mute">waiting for the first device</div>}
    </div>
  );
}
