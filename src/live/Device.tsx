import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { DeviceEngine, deviceId, type EngineState } from './engine';
import { pc, s1 } from '../ui/lib';

const NAMES = ['bridge-3', 'canal-7', 'pump-2', 'gate-11', 'weir-5', 'culvert-9'];

function useEngine() {
  const ref = useRef<DeviceEngine | null>(null);
  if (!ref.current) {
    const id = deviceId();
    const name = localStorage.getItem('lastcall.name') ?? NAMES[parseInt(id.slice(-2), 36) % NAMES.length];
    ref.current = new DeviceEngine({ deviceId: id, name });
  }
  const engine = ref.current;
  const [st, setSt] = useState<EngineState>(() => engine.state());
  useEffect(() => {
    engine.start();
    const iv = setInterval(() => setSt(engine.state()), 100);
    return () => { clearInterval(iv); engine.stop(); };
  }, [engine]);
  return { engine, st };
}

export default function Device() {
  const { engine, st } = useEngine();
  const [sensors, setSensors] = useState(false);
  const lastImpact = useRef(0);
  const motion$ = useRef({ rms: 0, peak: 0 });

  // Real sensors: accelerometer telemetry every 2 s, and impact detection.
  useEffect(() => {
    if (!sensors) return;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const mag = Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0);
      motion$.current.rms = motion$.current.rms * 0.9 + mag * 0.1;
      motion$.current.peak = Math.max(motion$.current.peak, mag);
      const now = Date.now();
      if (mag > 25 && now - lastImpact.current > 3000) {
        lastImpact.current = now;
        engine.form({ label: `IMPACT ${mag.toFixed(1)} m/s²`, priority: 7, kind: 'broadcast', size: 48 });
      }
    };
    window.addEventListener('devicemotion', onMotion);
    const iv = setInterval(() => {
      const { rms, peak } = motion$.current;
      motion$.current.peak = 0;
      engine.form({ label: rms ? `vibration ${rms.toFixed(2)} pk ${peak.toFixed(1)}` : 'heartbeat', priority: 1, kind: 'unicast', dest: 'hub', size: 24 });
    }, 2000);
    return () => { window.removeEventListener('devicemotion', onMotion); clearInterval(iv); };
  }, [sensors, engine]);

  const enableSensors = async () => {
    const DM = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
    if (DM?.requestPermission) {
      try { await DM.requestPermission(); } catch { /* desktop or denied: telemetry still runs */ }
    }
    setSensors((s) => !s);
  };

  const status = !st.online ? 'offline' : st.linkOk ? 'open' : 'flaky';
  const actions = [
    { label: 'SOS', sub: 'P7 · broadcast', p: 7, go: () => engine.form({ label: 'SOS, person on bridge', priority: 7, kind: 'broadcast', size: 32 }) },
    { label: 'Water rising', sub: 'P6 · to hub', p: 6, go: () => engine.form({ label: `water level ${(4 + Math.random()).toFixed(2)} m`, priority: 6, kind: 'unicast', dest: 'hub' }) },
    { label: 'Close valve', sub: 'P5 · to pump-2', p: 5, go: () => engine.form({ label: 'valve close command', priority: 5, kind: 'unicast', dest: 'pump-2' }) },
    { label: 'Status in 5 s', sub: 'P3 · scheduled broadcast', p: 3, go: () => engine.form({ label: 'status to all nodes', priority: 3, kind: 'broadcast', scheduledInMs: 5000 }) },
    { label: 'Telemetry ×10', sub: 'P1 · burst', p: 1, go: () => { for (let i = 0; i < 10; i++) engine.form({ label: `reading ${i + 1}`, priority: 1 + (i % 2), kind: 'unicast', dest: 'hub', size: 24 }); } },
  ];

  const tone = status === 'open' ? '#5CC8FF' : status === 'flaky' ? '#FF9F43' : '#FF6B3D';
  return (
    <div className="relative mx-auto min-h-screen max-w-xl px-4 pb-16 pt-4">
      {/* edge glow follows the radio, like a phone's notification light */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0 transition-[box-shadow] duration-700"
        style={{ boxShadow: `inset 0 0 ${status === 'offline' ? 40 : 90}px ${status === 'offline' ? 0 : 6}px ${tone}${status === 'offline' ? '30' : '40'}` }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-80 opacity-60 blur-3xl transition-colors duration-700" style={{ background: `radial-gradient(50% 60% at 50% 0%, ${tone}33, transparent 70%)` }} />

      <header className="relative z-10 flex items-center justify-between">
        <a href="/" className="font-display text-lg font-semibold tracking-tight">lastcall</a>
        <span className="font-mono text-[11px] text-soft">{engine.opt.name} · {engine.opt.deviceId}</span>
      </header>

      {/* dynamic-island status pill */}
      <div className="relative z-10 mt-4 flex justify-center">
        <motion.div
          layout
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          className={clsx('notch flex items-center gap-3 rounded-full bg-black font-mono text-[12px] ring-1', status === 'open' ? 'px-5 py-3 ring-sky/40' : 'px-4 py-2.5 ring-white/10')}
        >
          <span className="relative h-2.5 w-2.5 rounded-full" style={{ background: tone, boxShadow: `0 0 12px ${tone}` }}>
            {status === 'open' && <span className="absolute inset-0 animate-ping rounded-full" style={{ background: tone }} />}
          </span>
          <span style={{ color: tone }}>{status === 'open' ? 'window open' : status === 'flaky' ? 'link failing' : 'no signal'}</span>
          <span className="text-soft"><span className="tabular text-paper">{st.queue.length}</span> queued</span>
          {st.inflight && <span className="hidden text-soft min-[380px]:inline">sending <span className="text-paper">{st.inflight.id}</span></span>}
        </motion.div>
      </div>

      <motion.div
        layout
        className="relative z-10 mt-5 overflow-hidden rounded-3xl border p-6 backdrop-blur transition-colors duration-500"
        style={{ borderColor: `${tone}55`, background: `linear-gradient(160deg, ${tone}14, rgba(23,27,34,0.7) 60%)` }}
      >
        <div className="font-mono text-[10px] uppercase tracking-[0.25em]" style={{ color: tone }}>radio</div>
        <div className="mt-1 font-display text-[2.6rem] font-medium leading-none tracking-[-0.03em]">
          {status === 'open' ? 'Link open' : status === 'flaky' ? 'Retrying' : 'No signal'}
        </div>
        <p className="mt-3 text-[13px] leading-relaxed text-soft">
          {status === 'offline'
            ? 'The phone is offline. Messages wait in the queue and keep burning. Turn the network back on and watch what goes first.'
            : status === 'flaky'
              ? 'Link failing, retrying. Retries never relight a fuse.'
              : 'Real requests to the city hub. Turn on airplane mode to close the window.'}
        </p>
        <div className="mt-5 grid grid-cols-3 divide-x divide-line/70 border-t border-line/70 pt-4 font-mono">
          <Stat k="queued" v={`${st.queue.length}/${engine.opt.capacity}`} />
          <Stat k="delivered" v={String(st.sentCount)} accent="#5CC8FF" />
          <Stat k="dropped" v={String(st.dropCount)} accent={st.dropCount ? '#FF9F43' : undefined} />
        </div>
      </motion.div>

      <div className="relative z-10 mt-5 grid grid-cols-2 gap-2.5">
        {actions.map((a) => (
          <ActionButton key={a.label} label={a.label} sub={a.sub} p={a.p} onClick={a.go} />
        ))}
        <button
          type="button"
          onClick={enableSensors}
          className={clsx('tile rounded-2xl border px-4 py-3.5 text-left', sensors ? 'border-ok/50 bg-ok/10' : 'border-line bg-panel/80')}
        >
          <div className="flex items-center gap-2 font-display text-lg font-medium">
            {sensors && <span className="h-2 w-2 animate-pulse rounded-full bg-ok" />}
            {sensors ? 'Sensors on' : 'Use sensors'}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-mute">{sensors ? 'P1 every 2 s · shake = P7 impact' : 'accelerometer telemetry'}</div>
        </button>
      </div>

      <Section title="Queue" right="in the order it will leave">
        <AnimatePresence initial={false} mode="popLayout">
          {st.inflight && <Row key={st.inflight.id} id={st.inflight.id} label={st.inflight.label} p={st.inflight.priority} left={st.inflight.deadline - st.now} tag="SENDING" tagClass="bg-sky text-ink" />}
          {st.queue.map((m, i) => {
            const locked = st.now < m.scheduledAt;
            const backoff = st.now < m.nextRetryAt;
            return (
              <Row
                key={m.id}
                id={m.id}
                label={m.label}
                p={m.priority}
                left={m.deadline - st.now}
                tag={locked ? `LOCKED ${s1(m.scheduledAt - st.now)}s` : backoff ? `RETRY ${s1(m.nextRetryAt - st.now)}s` : `#${i + 1}`}
                tagClass={locked ? 'border border-sky/50 text-sky' : backoff ? 'border border-amber/50 text-amber' : 'bg-line text-soft'}
              />
            );
          })}
        </AnimatePresence>
        {!st.inflight && st.queue.length === 0 && <Empty text="Empty. Tap a button above or turn on sensors." />}
      </Section>

      <Section title="Delivered" right="age when it reached the hub">
        {st.sent.slice(0, 8).map((m) => (
          <div key={m.id} className="flex items-center gap-2 py-1 font-mono text-[11px]">
            <span className="h-2 w-2 rounded-full" style={{ background: pc(m.priority) }} />
            <span className="text-paper">{m.id}</span>
            <span className="truncate text-soft">{m.label}</span>
            <span className="ml-auto text-sky tabular">{s1(m.age)} s</span>
            {m.attempts > 1 && <span className="text-amber">×{m.attempts}</span>}
          </div>
        ))}
        {st.sent.length === 0 && <Empty text="Nothing delivered yet." />}
      </Section>

      <Section title="Dropped" right="reported to the hub when the link is idle">
        {st.drops.slice(0, 8).map((e) => (
          <div key={e.id + e.t} className="py-1 font-mono text-[11px]">
            <span className="uppercase text-amber">{e.type}</span> <span className="text-paper">{e.id}</span>
            <div className="text-mute">{e.reason}</div>
          </div>
        ))}
        {st.drops.length === 0 && <Empty text="Nothing dropped." />}
      </Section>

      <a href="/?mode=hub" className="btn-ghost relative z-10 mx-auto mt-10 flex w-fit">Open the city hub ↗</a>
    </div>
  );
}

function Row({ id, label, p, left, tag, tagClass }: { id: string; label: string; p: number; left: number; tag: string; tagClass: string }) {
  const frac = Math.max(0, Math.min(1, left / 10_000));
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, filter: 'blur(4px)' }}
      transition={{ type: 'spring', stiffness: 500, damping: 40 }}
      className="relative mb-1.5 flex h-11 items-center gap-2.5 overflow-hidden rounded-xl border border-line bg-card/90 px-3"
    >
      <div className="absolute inset-y-0 left-0 transition-[width] duration-100 ease-linear" style={{ width: `${frac * 100}%`, background: `linear-gradient(90deg, ${pc(p)}10, ${pc(p)}30)` }} />
      <div className="absolute bottom-0 left-0 h-[2px] transition-[width] duration-100 ease-linear" style={{ width: `${frac * 100}%`, background: pc(p), boxShadow: `0 0 8px ${pc(p)}` }} />
      {frac > 0 && <div className="ember-dot absolute bottom-[-2px] h-[6px] w-[6px] -translate-x-1/2 rounded-full bg-[#FFE3BF]" style={{ left: `${frac * 100}%` }} />}
      <span className="relative font-mono text-[10px] text-mute">P{p}</span>
      <span className="relative truncate text-[13px] text-paper">{label}</span>
      <span className="relative ml-auto font-mono text-[11px] text-soft tabular">{s1(Math.max(0, left))}s</span>
      <span className={clsx('relative rounded px-1.5 py-px font-mono text-[9px] tracking-wider', tagClass)}>{tag}</span>
      <span className="sr-only">{id}</span>
    </motion.div>
  );
}

function Section({ title, right, children }: { title: string; right?: string; children: React.ReactNode }) {
  return (
    <section className="relative z-10 mt-8">
      <div className="mb-2 flex items-baseline justify-between font-mono text-[10px] uppercase tracking-[0.2em] text-mute">
        <span>{title}</span>
        {right && <span className="normal-case tracking-normal">{right}</span>}
      </div>
      {children}
    </section>
  );
}

function Stat({ k, v, accent }: { k: string; v: string; accent?: string }) {
  return (
    <div className="px-3 first:pl-0">
      <div className="text-[9px] uppercase tracking-[0.18em] text-mute">{k}</div>
      <motion.div key={v} initial={{ y: 6, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }} className="text-2xl tabular" style={{ color: accent ?? '#F2EEE6' }}>{v}</motion.div>
    </div>
  );
}

const Empty = ({ text }: { text: string }) => <div className="rounded-lg border border-dashed border-line px-3 py-3 text-[12px] text-mute">{text}</div>;

/** Action tile with a ripple burst on tap, so every press feels like it fired. */
function ActionButton({ label, sub, p, onClick }: { label: string; sub: string; p: number; onClick: () => void }) {
  const [bursts, setBursts] = useState<{ id: number; x: number; y: number }[]>([]);
  const sos = p === 7;
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const b = { id: Date.now() + Math.random(), x: e.clientX - r.left, y: e.clientY - r.top };
        setBursts((xs) => [...xs, b]);
        setTimeout(() => setBursts((xs) => xs.filter((x) => x.id !== b.id)), 650);
      }}
      onClick={onClick}
      className={clsx(
        'tile relative overflow-hidden rounded-2xl border px-4 py-3.5 text-left',
        sos ? 'col-span-2 border-amber/60 bg-gradient-to-br from-amber/25 to-ember/10 py-5 shadow-[0_18px_50px_-20px_rgba(255,159,67,0.7)]' : 'border-line bg-panel/80',
      )}
    >
      {bursts.map((b) => (
        <span key={b.id} className="ripple" style={{ left: b.x, top: b.y, background: pc(p) }} />
      ))}
      <div className="relative flex items-center gap-2">
        <span className="h-2 w-2 rounded-full" style={{ background: pc(p), boxShadow: `0 0 10px ${pc(p)}` }} />
        <span className={clsx('font-display font-medium', sos ? 'text-2xl text-amber' : 'text-lg')}>{label}</span>
        {sos && <span className="ml-auto font-mono text-[10px] text-amber/80">critical · goes first</span>}
      </div>
      <div className="relative mt-0.5 font-mono text-[10px] text-mute">{sub}</div>
    </button>
  );
}
