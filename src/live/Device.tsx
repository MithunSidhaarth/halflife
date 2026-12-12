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

  return (
    <div className="mx-auto min-h-screen max-w-xl px-4 pb-16 pt-5">
      <header className="flex items-center justify-between">
        <a href="/" className="font-display text-lg font-semibold tracking-tight">lastcall</a>
        <span className="font-mono text-[11px] text-soft">{engine.opt.name} · {engine.opt.deviceId}</span>
      </header>

      <motion.div
        layout
        className={clsx(
          'mt-5 rounded-2xl border p-5 transition-colors',
          status === 'open' ? 'border-sky/40 bg-sky/[0.07]' : status === 'flaky' ? 'border-amber/40 bg-amber/[0.07]' : 'border-ember/40 bg-ember/[0.07]',
        )}
      >
        <div className="flex items-center gap-3">
          <span className={clsx('relative h-3 w-3 rounded-full', status === 'open' ? 'bg-sky' : status === 'flaky' ? 'bg-amber' : 'bg-ember')}>
            {status === 'open' && <span className="absolute inset-0 animate-ping rounded-full bg-sky/60" />}
          </span>
          <span className="font-display text-2xl font-medium">
            {status === 'open' ? 'Link open' : status === 'flaky' ? 'Link failing, retrying' : 'No signal'}
          </span>
        </div>
        <p className="mt-2 text-[13px] leading-relaxed text-soft">
          {status === 'offline'
            ? 'The phone is offline. Messages wait in the queue and keep burning. Turn the network back on and watch what goes first.'
            : 'Real requests to the city hub. Turn on airplane mode to close the window.'}
        </p>
        <div className="mt-4 grid grid-cols-3 gap-3 font-mono">
          <Stat k="queued" v={`${st.queue.length}/${engine.opt.capacity}`} />
          <Stat k="delivered" v={String(st.sentCount)} />
          <Stat k="dropped" v={String(st.dropCount)} />
        </div>
      </motion.div>

      <div className="mt-5 grid grid-cols-2 gap-2">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={a.go}
            className={clsx('rounded-xl border border-line bg-panel px-4 py-3 text-left transition active:scale-[0.98]', a.p === 7 && 'col-span-2 border-amber/50 bg-amber/10')}
          >
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full" style={{ background: pc(a.p) }} />
              <span className={clsx('font-display text-lg font-medium', a.p === 7 && 'text-amber')}>{a.label}</span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-mute">{a.sub}</div>
          </button>
        ))}
        <button type="button" onClick={enableSensors} className={clsx('rounded-xl border px-4 py-3 text-left transition', sensors ? 'border-ok/50 bg-ok/10' : 'border-line bg-panel')}>
          <div className="font-display text-lg font-medium">{sensors ? 'Sensors on' : 'Use sensors'}</div>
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

      <a href="/?mode=hub" className="mt-8 block text-center font-mono text-[11px] text-soft underline underline-offset-4">open the city hub ↗</a>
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
      className="relative mb-1 flex h-10 items-center gap-2.5 overflow-hidden rounded-lg border border-line bg-card px-3"
    >
      <div className="absolute inset-y-0 left-0" style={{ width: `${frac * 100}%`, background: `${pc(p)}22` }} />
      <div className="absolute bottom-0 left-0 h-[2px]" style={{ width: `${frac * 100}%`, background: pc(p) }} />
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
    <section className="mt-7">
      <div className="mb-2 flex items-baseline justify-between font-mono text-[10px] uppercase tracking-[0.2em] text-mute">
        <span>{title}</span>
        {right && <span className="normal-case tracking-normal">{right}</span>}
      </div>
      {children}
    </section>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-[9px] uppercase tracking-[0.18em] text-mute">{k}</div>
      <div className="text-xl text-paper tabular">{v}</div>
    </div>
  );
}

const Empty = ({ text }: { text: string }) => <div className="rounded-lg border border-dashed border-line px-3 py-3 text-[12px] text-mute">{text}</div>;
