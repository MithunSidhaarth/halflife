import { AnimatePresence, motion } from 'framer-motion';
import QRCode from 'qrcode';
import { useEffect, useMemo, useState } from 'react';
import { fieldMap } from '../core/frame';
import { fromWire } from '../core/frame';
import { KEEP_EPOCHS } from '../core/chains';
import { hex4 } from '../runtime/proto';
import { City } from './City';
import { TESTS, type TestResult } from './judge';
import { PRIO_COLOR, joinUrl, startHub, useLive, useNow, isLocal, type HubSession } from './session';

const PRESETS: { text: string; prio: number; delay: number; tag: string; quorum?: boolean }[] = [
  { text: 'EVACUATE PIER 4. MOVE TO HIGH GROUND.', prio: 7, delay: 0, tag: 'P7 · crowd quorum', quorum: true },
  { text: 'Flood watch on the river front.', prio: 6, delay: 0, tag: 'P6 now' },
  { text: 'Curfew begins. Stay indoors.', prio: 6, delay: 5, tag: 'P6 in 5 s' },
  { text: 'Water main burst on 5th St.', prio: 4, delay: 0, tag: 'P4 now' },
  { text: 'Bus 21 running 4 min late.', prio: 1, delay: 0, tag: 'P1 now' },
];

export default function HubPage() {
  const [s, setS] = useState<HubSession | null>(null);
  useEffect(() => {
    document.title = 'HALF-LIFE · City hub';
    void startHub().then(setS);
  }, []);
  if (!s) return <div className="grid h-screen place-items-center bg-ink font-mono text-sm text-soft">starting hub · building 7,200-key reverse chain…</div>;
  return <Hub s={s} />;
}

function Hub({ s }: { s: HubSession }) {
  const { hub } = s;
  useLive(hub, 12);
  const [selected, setSelected] = useState<number | null>(null);
  const [judge, setJudge] = useState(false);
  const m = hub.metrics();
  const url = joinUrl(s.room);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'j') setJudge((v) => !v);
      if (e.key === '1') hub.alert(PRESETS[0].text, 7, 0, undefined, true);
      if (e.key === '2') hub.alert(PRESETS[2].text, 6, 5);
      if (e.key === '3') hub.alert('Siren test. No action needed.', 7);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [hub]);

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-ink text-paper">
      <TopBar s={s} onJudge={() => setJudge((v) => !v)} />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_420px] gap-0">
        <div className="relative flex min-h-0 flex-col border-r border-line">
          <div className="relative min-h-0 flex-1">
            <City hub={hub} fleet={s.fleet} selected={selected} onSelect={setSelected} />
            <CityHud s={s} />
            <JoinCard url={url} room={s.room} big={m.total === 0} />
            <Selected s={s} id={selected} onClose={() => setSelected(null)} />
          </div>
          <KeyRibbon s={s} />
        </div>
        <aside className="flex min-h-0 flex-col overflow-y-auto">
          <Composer s={s} />
          <Queue s={s} />
          <Resilience s={s} />
          <Wire s={s} />
        </aside>
      </div>
      <AnimatePresence>{judge && <Judge s={s} target={selected} onClose={() => setJudge(false)} />}</AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

function TopBar({ s, onJudge }: { s: HubSession; onJudge: () => void }) {
  const { hub } = s;
  const now = useNow(20);
  const frac = ((now - hub.t0) % 1000) / 1000;
  const v2 = hub.mode === 'v2';
  return (
    <header className="flex h-16 shrink-0 items-center gap-6 border-b border-line px-6">
      <div className="flex items-baseline gap-3">
        <span className="font-display text-[22px] font-bold tracking-tight">
          HALF<span className="text-amber">—</span>LIFE
        </span>
        <span className="hidden text-[13px] text-soft xl:inline">Commands born late, dying on time.</span>
      </div>
      <div className="ml-auto flex items-center gap-5 font-mono text-[12px] text-soft">
        <div className="flex items-center gap-2">
          <span className="relative h-2 w-16 overflow-hidden rounded-full bg-line">
            <span className="absolute inset-y-0 left-0 bg-sky" style={{ width: `${frac * 100}%` }} />
          </span>
          <span className="tabular text-paper">epoch {hub.epoch}</span>
        </div>
        <span className="hidden lg:inline">
          hub <span className="text-paper">{hex4(hub.id)}</span> · key <span className="text-paper">{hub.fp}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${isLocal ? 'bg-sky' : (s.net as { state?: string }).state === 'live' ? 'bg-ok' : 'bg-amber'}`} />
          {isLocal ? 'local tabs' : `realtime ${(s.net as { state?: string }).state ?? ''}`}
        </span>
        <div className="flex rounded-full bg-panel p-1 ring-1 ring-line">
          {(['v0', 'v2'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => hub.setMode(mode)}
              className={`rounded-full px-3 py-1 font-mono text-[12px] transition ${hub.mode === mode ? (mode === 'v2' ? 'bg-amber text-ink' : 'bg-[#FF3B5C] text-ink') : 'text-soft hover:text-paper'}`}
            >
              {mode === 'v0' ? 'EMBER-0' : 'EMBER-2'}
            </button>
          ))}
        </div>
        <button onClick={onJudge} className="rounded-full bg-paper px-4 py-1.5 font-display text-[13px] font-semibold text-ink transition hover:bg-amber">
          Judge console <span className="ml-1 font-mono text-[11px] opacity-50">J</span>
        </button>
      </div>
      {!v2 && <div className="pointer-events-none absolute inset-x-0 top-16 z-20 h-px bg-[#FF3B5C] shadow-[0_0_24px_4px_rgba(255,59,92,0.6)]" />}
    </header>
  );
}

function CityHud({ s }: { s: HubSession }) {
  const m = s.hub.metrics();
  const live = m.lastAlert && Date.now() < m.lastAlert.deadline + 600 ? m.lastAlert : null;
  return (
    <div className="pointer-events-none absolute left-6 top-5 flex flex-col gap-2">
      <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-mute">The room is the city</div>
      <div className="flex items-end gap-6">
        <Stat big={m.online} label="lights on" />
        <Stat big={m.phones} label="real phones" />
        <Stat big={m.unreachable} label="dark" tone={m.unreachable ? 'warn' : undefined} />
        {m.evicted > 0 && <Stat big={m.evicted} label="evicted" tone="bad" />}
      </div>
      <QuorumHud s={s} />
      <AnimatePresence>
        {live && (
          <motion.div
            key={live.msgId}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-2 max-w-[520px] rounded-xl bg-ink/70 px-4 py-3 ring-1 ring-line backdrop-blur"
          >
            <div className="flex items-center gap-2 font-mono text-[11px] text-soft">
              <span className="rounded px-1.5 py-0.5 text-ink" style={{ background: live.mode === 'v0' ? '#FF3B5C' : PRIO_COLOR(live.prio) }}>
                P{live.prio}
              </span>
              {live.mode === 'v0' ? 'EMBER-0' : `opened with R[${live.releaseEpoch}]`} · {live.acks.size}/{live.target} ACK
            </div>
            <div className="mt-1 font-display text-[22px] font-semibold leading-tight">{live.text}</div>
            <Fuse from={live.formedAt} to={live.deadline} color={live.mode === 'v0' ? '#FF3B5C' : PRIO_COLOR(live.prio)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function QuorumHud({ s }: { s: HubSession }) {
  const now = useNow(20);
  const rec = [...s.hub.alerts.values()].filter((a) => a.quorum && now < a.deadline + 2500).pop();
  if (!rec?.quorum) return null;
  const q = rec.quorum;
  const fired = !!q.firedAt;
  const dead = !fired && now >= rec.deadline;
  return (
    <motion.div
      key={rec.msgId}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className={`mt-2 w-[520px] rounded-xl px-4 py-3 ring-1 backdrop-blur ${fired ? 'bg-[#FF5A3D]/15 ring-[#FF5A3D]/60' : dead ? 'bg-ink/70 ring-line' : 'bg-[#071520]/80 ring-sky/50'}`}
    >
      <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em]">
        <span className={fired ? 'text-[#FF8A6E]' : dead ? 'text-mute' : 'text-sky'}>
          {fired ? 'quorum reached · sirens firing' : dead ? 'no quorum · command died, keys erased' : `crowd quorum · ${q.k} of ${q.n} needed`}
        </span>
        <span className="ml-auto tabular text-soft">{dead ? '' : fired ? '' : `${Math.max(0, (rec.deadline - now) / 1000).toFixed(1)} s`}</span>
      </div>
      <div className="mt-1.5 font-display text-[20px] font-semibold leading-tight">{rec.text}</div>
      <div className="mt-3 flex gap-1.5">
        {q.guardians.map((g) => {
          const ok = q.approvals.has(g.id);
          return (
            <div key={g.id} className={`flex-1 rounded-lg px-2 py-1.5 ring-1 transition ${ok ? 'bg-sky/20 ring-sky' : 'bg-card ring-line'}`}>
              <div className="truncate text-[11.5px] font-medium">{g.name}</div>
              <div className="font-mono text-[10px] text-soft">{ok ? `✓ ${(q.approvals.get(g.id)! / 1000).toFixed(1)} s` : 'holding…'}</div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 font-mono text-[10px] text-mute">Shamir {q.k}-of-{q.n} over GF(256) · hub erased the key after dealing · shares die with the 10 s window</div>
    </motion.div>
  );
}

function Stat({ big, label, tone }: { big: number | string; label: string; tone?: 'warn' | 'bad' }) {
  return (
    <div>
      <div className={`font-display text-[34px] font-semibold leading-none tabular ${tone === 'bad' ? 'text-[#FF3B5C]' : tone === 'warn' ? 'text-amber' : ''}`}>{big}</div>
      <div className="mt-1 text-[11px] text-soft">{label}</div>
    </div>
  );
}

function Fuse({ from, to, color }: { from: number; to: number; color: string }) {
  const now = useNow(30);
  const left = Math.max(0, Math.min(1, (to - now) / (to - from)));
  return (
    <div className="mt-2 flex items-center gap-2">
      <div className="relative h-1 flex-1 overflow-hidden rounded-full bg-line">
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${left * 100}%`, background: color, boxShadow: `0 0 12px ${color}` }} />
      </div>
      <span className="w-12 text-right font-mono text-[11px] tabular text-soft">{((to - now) / 1000).toFixed(1)} s</span>
    </div>
  );
}

function JoinCard({ url, room, big }: { url: string; room: string; big: boolean }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    void QRCode.toString(url, { type: 'svg', margin: 0, color: { dark: '#F2EEE6', light: '#00000000' }, errorCorrectionLevel: 'M' }).then(setSvg);
  }, [url]);
  return (
    <motion.div
      layout
      transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      className={`absolute z-10 rounded-2xl bg-panel/85 ring-1 ring-line backdrop-blur ${big ? 'right-1/2 top-1/2 translate-x-1/2 -translate-y-1/2 p-8' : 'bottom-4 right-4 p-3'}`}
    >
      <div className={`flex ${big ? 'flex-col items-center gap-5' : 'items-center gap-3'}`}>
        <div className={big ? 'h-64 w-64' : 'h-[92px] w-[92px]'} dangerouslySetInnerHTML={{ __html: svg }} />
        <div className={big ? 'text-center' : ''}>
          <div className={`font-display font-semibold ${big ? 'text-[26px]' : 'text-[14px]'}`}>Become a streetlight</div>
          <div className={`font-mono text-soft ${big ? 'mt-1 text-[13px]' : 'text-[11px]'}`}>
            room <span className="text-amber">{room}</span>
          </div>
          {big && <div className="mt-2 max-w-[340px] break-all font-mono text-[11px] text-mute">{url}</div>}
        </div>
      </div>
    </motion.div>
  );
}

function Selected({ s, id, onClose }: { s: HubSession; id: number | null; onClose: () => void }) {
  const n = id ? s.hub.nodes.get(id) : null;
  if (!n) return null;
  const v = s.fleet.byId(n.id);
  return (
    <div className="absolute left-6 bottom-4 z-10 w-[300px] rounded-xl bg-panel/90 p-4 ring-1 ring-line backdrop-blur">
      <div className="flex items-center justify-between">
        <div className="font-display text-[16px] font-semibold">{n.name}</div>
        <button onClick={onClose} className="text-soft hover:text-paper">×</button>
      </div>
      <div className="mt-1 font-mono text-[11px] leading-5 text-soft">
        id {hex4(n.id)} · {n.virtual ? 'virtual' : 'real phone'} · {n.status}
        <br />
        hop {n.hop === 255 ? '—' : n.hop} · seat {n.seat + 1} · seen {((Date.now() - n.lastSeen) / 1000).toFixed(1)} s ago
        <br />
        dupes dropped {n.dupsDropped} · reconnects {n.reconnects}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn onClick={() => s.hub.unicast(n.id, 'ping from hub', 5)}>Ping</Btn>
        {v && <Btn onClick={() => (v.muted ? s.fleet.revive(n.id) : s.fleet.kill(n.id))}>{v.muted ? 'Revive' : 'Kill'}</Btn>}
        <Btn onClick={() => s.hub.evict(n.id, 'evicted by operator')}>Evict</Btn>
      </div>
      <div className="mt-2 text-[11px] text-mute">Selected nodes are the target for the judge console.</div>
    </div>
  );
}

function Btn({ children, onClick, tone }: { children: React.ReactNode; onClick: () => void; tone?: 'amber' | 'red' }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-[12px] font-medium ring-1 transition active:scale-95 ${
        tone === 'amber' ? 'bg-amber text-ink ring-amber hover:bg-paper' : tone === 'red' ? 'bg-[#FF3B5C]/10 text-[#FF8296] ring-[#FF3B5C]/40 hover:bg-[#FF3B5C]/20' : 'bg-card text-paper ring-line hover:ring-soft'
      }`}
    >
      {children}
    </button>
  );
}

function Card({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-b border-line px-5 py-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-mono text-[11px] uppercase tracking-[0.16em] text-soft">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------

function Composer({ s }: { s: HubSession }) {
  const [text, setText] = useState('');
  const [prio, setPrio] = useState(5);
  const [delay, setDelay] = useState(0);
  return (
    <Card title="Broadcast to the city">
      <div className="grid grid-cols-2 gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.text}
            onClick={() => s.hub.alert(p.text, p.prio, p.delay, undefined, !!p.quorum)}
            className={`group rounded-xl px-3 py-2.5 text-left ring-1 transition active:scale-[0.98] ${p.quorum ? 'col-span-2 bg-[#FF5A3D]/10 ring-[#FF5A3D]/40 hover:ring-[#FF5A3D]' : 'bg-card ring-line hover:ring-soft'}`}
          >
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-soft">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: PRIO_COLOR(p.prio) }} />
              {p.tag}
            </div>
            <div className="mt-1 line-clamp-2 text-[12.5px] leading-snug">{p.text}</div>
          </button>
        ))}
      </div>
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) s.hub.alert(text.trim(), prio, delay);
          setText('');
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type an alert…"
          className="min-w-0 flex-1 rounded-lg bg-card px-3 py-2 text-[13px] outline-none ring-1 ring-line placeholder:text-mute focus:ring-amber"
        />
        <select value={prio} onChange={(e) => setPrio(+e.target.value)} className="rounded-lg bg-card px-2 py-2 font-mono text-[12px] ring-1 ring-line">
          {[7, 6, 5, 4, 3, 2, 1, 0].map((p) => (
            <option key={p} value={p}>P{p}</option>
          ))}
        </select>
        <select value={delay} onChange={(e) => setDelay(+e.target.value)} className="rounded-lg bg-card px-2 py-2 font-mono text-[12px] ring-1 ring-line">
          {[0, 3, 5, 8].map((d) => (
            <option key={d} value={d}>{d ? `+${d}s` : 'now'}</option>
          ))}
        </select>
        <button className="rounded-lg bg-amber px-3 py-2 text-[13px] font-semibold text-ink">Send</button>
      </form>
    </Card>
  );
}

function Queue({ s }: { s: HubSession }) {
  const now = useNow(20);
  const q = s.hub.sched.ranked(now);
  const all = s.hub.sched.snapshot().sort((a, b) => s.hub.sched.compare(a, b, now));
  const held = all.filter((m) => !q.includes(m));
  const order = s.hub.dispatchOrder.slice(-7);
  return (
    <Card title="Queue · PS2 scheduler" right={<span className="font-mono text-[11px] text-soft tabular">{s.hub.sched.size}/{s.hub.sched.cfg.capacity}</span>}>
      <div className="flex min-h-[44px] flex-col gap-1.5">
        {[...q, ...held].slice(0, 7).map((m) => {
          const locked = m.scheduledAt > now;
          const life = Math.max(0, (m.deadline - now) / 10_000);
          return (
            <motion.div layout key={m.id} className="relative overflow-hidden rounded-lg bg-card px-3 py-2 ring-1 ring-line">
              {locked && <div className="hatch absolute inset-0 opacity-50" />}
              <div className="relative flex items-center gap-2 text-[12px]">
                <span className="rounded px-1.5 font-mono text-[10px] text-ink" style={{ background: PRIO_COLOR(m.priority) }}>P{m.priority}</span>
                <span className="min-w-0 flex-1 truncate">{m.label}</span>
                <span className="font-mono text-[10px] text-soft">
                  {locked ? `locked ${((m.scheduledAt - now) / 1000).toFixed(1)}s` : m.attempts ? `retry ${m.attempts}` : m.kind}
                </span>
              </div>
              <div className="relative mt-1.5 h-[3px] rounded-full bg-line">
                <div className="absolute inset-y-0 left-0 rounded-full bg-amber" style={{ width: `${life * 100}%` }} />
              </div>
            </motion.div>
          );
        })}
        {all.length === 0 && <div className="py-2 text-[12px] text-mute">Empty. Every packet here has 10 s to live from the moment it formed.</div>}
      </div>
      {order.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1 font-mono text-[10px] text-soft">
          sent:
          {order.map((d, i) => (
            <span key={i} className="rounded px-1.5 py-0.5 ring-1 ring-line" style={{ color: PRIO_COLOR(d.prio) }}>P{d.prio}</span>
          ))}
        </div>
      )}
    </Card>
  );
}

function Resilience({ s }: { s: HubSession }) {
  const m = s.hub.metrics();
  const heal = m.lastHeal;
  const blocked = Object.entries(s.hub.secTotals);
  return (
    <Card
      title="Resilience · PS3"
      right={
        <div className="flex gap-1.5">
          <Btn onClick={() => void s.fleet.add(8)}>+8 lights</Btn>
          <Btn onClick={() => s.fleet.reviveAll()}>Revive</Btn>
          <Btn onClick={() => s.fleet.setAuto(!s.fleet.autoApprove)}>{s.fleet.autoApprove ? 'Virtual guardians: auto' : 'Virtual guardians: off'}</Btn>
        </div>
      }
    >
      <div className="grid grid-cols-3 gap-3">
        <Metric label="delivered" value={m.deliveryRatio === null ? '—' : `${Math.round(m.deliveryRatio * 100)}%`} sub={m.lastAlert ? `${m.lastAlert.acks.size}/${m.lastAlert.target} ACKs` : 'no alert yet'} />
        <Metric label="median ACK" value={m.p50 === null ? '—' : `${Math.max(0, m.p50)} ms`} sub="after release" />
        <Metric label="avg hops" value={m.avgHop ? m.avgHop.toFixed(1) : '—'} sub={`max ${m.maxHop || '—'}`} />
        <Metric label="last heal" value={heal ? `${(heal.detectMs / 1000).toFixed(1)} s` : '—'} sub={heal ? `detect + ${heal.recomputeMs.toFixed(1)} ms reroute` : 'no failures yet'} />
        <Metric label="rerouted" value={heal ? `${heal.rerouted}` : '—'} sub={heal ? `${heal.cutOff} cut off` : ''} />
        <Metric label="attacks blocked" value={`${m.blocked}`} sub={blocked.length ? blocked.map(([k, v]) => `${k} ${v}`).join(' · ') : 'none yet'} />
      </div>
      <div className="mt-3 flex items-center gap-3 text-[12px] text-soft">
        <label className="flex flex-1 items-center gap-2">
          loss <input type="range" className="scrub" min={0} max={0.8} step={0.05} value={s.link.loss} onChange={(e) => (s.link.loss = +e.target.value)} />
          <span className="w-9 font-mono tabular">{Math.round(s.link.loss * 100)}%</span>
        </label>
        <label className="flex flex-1 items-center gap-2">
          dup <input type="range" className="scrub" min={0} max={1} step={0.1} value={s.link.dup} onChange={(e) => (s.link.dup = +e.target.value)} />
          <span className="w-9 font-mono tabular">{Math.round(s.link.dup * 100)}%</span>
        </label>
      </div>
    </Card>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <div className="font-display text-[22px] font-semibold leading-none tabular">{value}</div>
      <div className="mt-1 text-[11px] text-soft">{label}</div>
      {sub && <div className="truncate font-mono text-[10px] text-mute">{sub}</div>}
    </div>
  );
}

const FIELD_COLOR: Record<string, string> = {
  'ver|type': '#F2EEE6', flags: '#AEB6C2', src: '#5CC8FF', dst: '#5CC8FF', sess: '#7FA7C2', seq: '#FFD08A', ack: '#FFD08A', epoch: '#FF9F43', ms: '#FF9F43',
  rel: '#5CC8FF', prio: '#FF6B3D', len: '#AEB6C2', payload: '#6B7380', tag: '#7EE2A8', crc: '#C9A0FF',
};

function Wire({ s }: { s: HubSession }) {
  const frames = s.hub.frames.filter((f) => f.type !== 'ROUTE');
  const [pin, setPin] = useState(false);
  const f = useMemo(() => [...frames].reverse().find((x) => x.type === 'DATA') ?? frames[frames.length - 1], [frames.length, pin]); // eslint-disable-line
  const raw = f ? fromWire(f.wire) : null;
  const fields = raw ? fieldMap(raw[20]) : [];
  const events = s.hub.events.slice(-9).reverse();
  return (
    <Card title="On the wire · PS1 frame" right={<button onClick={() => setPin(!pin)} className="font-mono text-[10px] text-mute hover:text-soft">{f ? `${f.dir} ${f.type} seq ${f.seq}` : ''}</button>}>
      {raw && (
        <>
          <div className="flex flex-wrap gap-[3px] font-mono text-[10.5px] leading-none">
            {fields.map((fd) =>
              Array.from(raw.subarray(fd.from, Math.min(fd.to, fd.name === 'payload' ? fd.from + 12 : fd.to))).map((b, i) => (
                <span key={fd.name + i} style={{ color: FIELD_COLOR[fd.name] }} title={fd.name}>
                  {b.toString(16).padStart(2, '0')}
                </span>
              )).concat(fd.name === 'payload' && fd.to - fd.from > 12 ? [<span key="more" className="text-mute">…+{fd.to - fd.from - 12}</span>] : []),
            )}
            <span className="text-mute">00</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[9.5px] text-mute">
            {['src', 'seq', 'epoch', 'rel', 'prio', 'payload', 'tag', 'crc'].map((k) => (
              <span key={k} className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: FIELD_COLOR[k] }} />
                {k}
              </span>
            ))}
            <span>· COBS + 0x00 · {f.wire.length} B on the wire</span>
          </div>
        </>
      )}
      <div className="mt-3 flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {events.map((e) => (
            <motion.div
              key={e.t + e.text}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex gap-2 text-[11.5px] leading-snug"
            >
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: { info: '#AEB6C2', ok: '#7EE2A8', warn: '#FF9F43', bad: '#FF3B5C', key: '#5CC8FF' }[e.tone] }}
              />
              <span className="text-soft">{e.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------

function KeyRibbon({ s }: { s: HubSession }) {
  const { hub } = s;
  const now = useNow(30);
  const cur = (now - hub.t0) / 1000;
  const e = Math.floor(cur);
  const frac = cur - e;
  const past = 15;
  const future = 9;
  const cells = Array.from({ length: past + future + 1 }, (_, i) => e - past + i);
  const W = 100 / (past + future);
  const alerts = [...hub.alerts.values()].filter((a) => a.deadline > now - 6000);
  return (
    <div className="relative h-[118px] shrink-0 overflow-hidden border-t border-line px-6 py-3">
      <div className="mb-2 flex items-center gap-5 font-mono text-[10.5px] uppercase tracking-[0.14em] text-soft">
        <span>Key half-life</span>
        <span className="flex items-center gap-1.5 normal-case tracking-normal"><span className="h-2 w-3 rounded-sm bg-mute/40" />F erased</span>
        <span className="flex items-center gap-1.5 normal-case tracking-normal"><span className="h-2 w-3 rounded-sm bg-amber" />F held ({KEEP_EPOCHS - 1}–{KEEP_EPOCHS} s)</span>
        <span className="flex items-center gap-1.5 normal-case tracking-normal"><span className="hatch h-2 w-3 rounded-sm ring-1 ring-sky/50" />R still secret</span>
        <span className="ml-auto normal-case tracking-normal text-mute">a message formed in epoch e opens with F[e] + R[release] and dies when F[e] is erased</span>
      </div>
      <div className="relative h-[62px]">
        <div className="absolute inset-0" style={{ transform: `translateX(${-frac * W}%)` }}>
          {cells.map((c, i) => {
            const age = e - c;
            const erased = age >= KEEP_EPOCHS;
            const held = age >= 0 && !erased;
            const futureCell = c > e;
            const left = i * W;
            return (
              <div key={c} className="absolute top-0 h-full" style={{ left: `${left}%`, width: `${W}%` }}>
                <div className="mx-[1.5px] flex h-full flex-col gap-1">
                  <div
                    className={`h-6 rounded-[3px] ${futureCell ? 'hatch ring-1 ring-sky/40' : erased ? 'bg-mute/25' : ''}`}
                    style={held ? { background: `rgba(255,159,67,${0.95 - (age / KEEP_EPOCHS) * 0.75})`, boxShadow: age === 0 ? '0 0 16px rgba(255,159,67,0.6)' : undefined } : undefined}
                  />
                  <div className={`text-center font-mono text-[9.5px] tabular ${c === e ? 'text-paper' : 'text-mute'}`}>{c}</div>
                </div>
              </div>
            );
          })}
          {alerts.map((a) => {
            const fe = Math.floor((a.formedAt - hub.t0) / 1000);
            const re = a.releaseEpoch || fe + 1;
            const i0 = fe - (e - past);
            const i1 = re - (e - past);
            const i2 = fe + KEEP_EPOCHS - (e - past);
            return (
              <div key={a.msgId}>
                <div className="absolute h-[3px] rounded-full" style={{ left: `${i0 * W}%`, width: `${Math.max(0.5, (i2 - i0) * W)}%`, top: 30, background: PRIO_COLOR(a.prio), opacity: 0.55 }} />
                <div className="absolute -translate-x-1/2 font-mono text-[9px] text-sky" style={{ left: `${(i1 + 0.5) * W}%`, top: 34 }}>▲</div>
              </div>
            );
          })}
        </div>
        <div className="pointer-events-none absolute inset-y-0 w-px bg-paper/70" style={{ left: `${past * W}%` }} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

function Judge({ s, target, onClose }: { s: HubSession; target: number | null; onClose: () => void }) {
  const [res, setRes] = useState<Record<string, TestResult>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string | undefined>();
  const groups = ['PS1', 'PS2', 'PS3', 'PS4'] as const;
  const names = { PS1: 'PS1 · Link protocol', PS2: 'PS2 · Message scheduler', PS3: 'PS3 · Self-healing mesh', PS4: 'PS4 · Cipher under attack' };
  const tgt = target ? s.hub.nodes.get(target) : [...s.hub.nodes.values()].find((n) => !n.virtual && n.status !== 'evicted') ?? null;

  async function run(id: string) {
    const t = TESTS.find((x) => x.id === id)!;
    setBusy(id);
    const lines: string[] = [];
    const t0 = Date.now();
    setRes((r) => ({ ...r, [id]: { verdict: 'running', lines: [] } }));
    let ok = false;
    try {
      ok = await t.run({
        ...s,
        log: (l) => {
          lines.push(l);
          setRes((r) => ({ ...r, [id]: { verdict: 'running', lines: [...lines] } }));
        },
        ask: setPrompt,
        target: () => tgt ?? null,
      });
    } catch (e) {
      lines.push(`error: ${(e as Error).message}`);
    }
    setPrompt(undefined);
    setRes((r) => ({ ...r, [id]: { verdict: ok ? 'pass' : 'fail', lines: [...lines], ms: Date.now() - t0 } }));
    setBusy(null);
  }

  async function runAll(group: (typeof groups)[number]) {
    for (const t of TESTS.filter((x) => x.group === group)) await run(t.id);
  }

  return (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', stiffness: 160, damping: 26 }}
      className="absolute inset-x-0 bottom-0 z-30 flex h-[64vh] flex-col border-t border-line bg-ink/95 backdrop-blur-xl"
    >
      <div className="flex items-center gap-4 border-b border-line px-6 py-3">
        <h2 className="font-display text-[18px] font-semibold">Judge console</h2>
        <span className="text-[12px] text-soft">
          Every sponsor test runs live on this hub and its real network. Target: <span className="text-paper">{tgt ? tgt.name : 'a virtual light'}</span>
          {!target && ' (click a light to choose)'}
        </span>
        <span className="ml-auto font-mono text-[12px] text-soft">
          {Object.values(res).filter((r) => r.verdict === 'pass').length}/{TESTS.length} passed
        </span>
        <button onClick={onClose} className="rounded-full px-3 py-1 text-soft ring-1 ring-line hover:text-paper">Close</button>
      </div>
      {prompt && <div className="bg-amber px-6 py-3 font-display text-[18px] font-semibold text-ink">{prompt}</div>}
      <div className="grid min-h-0 flex-1 grid-cols-4 gap-0 overflow-hidden">
        {groups.map((g) => (
          <div key={g} className="flex min-h-0 flex-col border-r border-line last:border-r-0">
            <div className="flex items-center justify-between px-4 py-2.5">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-soft">{names[g]}</span>
              <button disabled={!!busy} onClick={() => void runAll(g)} className="font-mono text-[11px] text-amber disabled:opacity-40">run all</button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-4">
              {TESTS.filter((t) => t.group === g).map((t) => {
                const r = res[t.id];
                return (
                  <div key={t.id} className={`rounded-xl p-3 ring-1 transition ${r?.verdict === 'pass' ? 'bg-ok/5 ring-ok/40' : r?.verdict === 'fail' ? 'bg-[#FF3B5C]/5 ring-[#FF3B5C]/40' : 'bg-panel ring-line'}`}>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-mute">{t.id}</span>
                      <span className="text-[13px] font-semibold">{t.title}</span>
                      <span className="ml-auto">
                        {r?.verdict === 'pass' && <span className="rounded bg-ok px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink">PASS</span>}
                        {r?.verdict === 'fail' && <span className="rounded bg-[#FF3B5C] px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink">FAIL</span>}
                        {r?.verdict === 'running' && <span className="ember-dot inline-block h-2 w-2 rounded-full bg-amber" />}
                        {!r && (
                          <button disabled={!!busy} onClick={() => void run(t.id)} className="rounded-full bg-card px-2.5 py-0.5 text-[11px] ring-1 ring-line hover:ring-soft disabled:opacity-40">
                            Run
                          </button>
                        )}
                        {r && r.verdict !== 'running' && (
                          <button disabled={!!busy} onClick={() => void run(t.id)} className="ml-1.5 text-[11px] text-mute hover:text-soft disabled:opacity-40">↻</button>
                        )}
                      </span>
                    </div>
                    <div className="mt-1 text-[11.5px] leading-snug text-soft">{t.what}</div>
                    {r && r.lines.length > 0 && (
                      <div className="mt-2 space-y-1 border-t border-line pt-2 font-mono text-[10.5px] leading-snug text-paper/80">
                        {r.lines.map((l, i) => (
                          <div key={i}>› {l}</div>
                        ))}
                        {r.ms && <div className="text-mute">{(r.ms / 1000).toFixed(1)} s</div>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
}
