import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { duel, scenarios } from './core/scenarios';
import { simulate, type Arrival } from './core/sim';
import { Inject } from './ui/Inject';
import { Timeline } from './ui/Timeline';
import { EventLog, QueuePanel, Verdict, WhyPanel } from './ui/Panels';
import { Duel } from './ui/Duel';
import { Proof } from './ui/Proof';
import { Rules } from './ui/Rules';
import { s2 } from './ui/lib';

type View = string; // scenario key | 'duel' | 'proof'

const REPO = 'https://github.com/MithunSidhaarth/lastcall';
// Deep links for recording: ?view=duel&t=8000&play=0
const params = new URLSearchParams(window.location.search);
const START_T = Number(params.get('t') ?? 0);
const AUTOPLAY = params.get('play') !== '0';

export default function App() {
  const [view, setView] = useState<View>(() => params.get('view') ?? 'priority');
  const [selected, setSelected] = useState<string | null>(() => (params.get('view') === 'duel' ? 'F-99' : null));
  const sc = scenarios.find((s) => s.key === view);

  const [extra, setExtra] = useState<Arrival[]>([]);
  const run = useMemo(() => {
    if (!sc) return null;
    const spec = sc.build();
    return simulate({ ...spec, arrivals: [...spec.arrivals, ...extra] });
  }, [sc, extra]);
  const duelRun = useMemo(() => duel(), []);
  const checks = useMemo(() => (sc && run ? sc.verify(run) : []), [sc, run]);
  const duration = view === 'duel' ? duelRun.lastcall.spec.durationMs : run?.spec.durationMs ?? 0;

  const { t, playing, setPlaying, seek, speed, setSpeed } = usePlayback(duration);

  const go = (v: View) => {
    setView(v);
    setSelected(v === 'duel' ? 'F-99' : null);
    setExtra([]);
    seek(0, true);
  };

  // keyboard: space play/pause, R restart, 1-5 tests, D duel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p); }
      if (e.key === 'r') seek(0, true);
      const n = Number(e.key);
      if (n >= 1 && n <= 5) go(scenarios[n - 1].key);
      if (e.key === 'd') go('duel');
      if (e.key === 'p') go('proof');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="mx-auto max-w-[1480px] px-5 pb-24 md:px-10">
      {/* ---------- masthead ---------- */}
      <header className="flex items-center justify-between border-b border-line py-5">
        <div className="flex items-center gap-3">
          <Mark />
          <span className="font-display text-[19px] font-semibold tracking-tight">lastcall</span>
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.2em] text-mute md:inline">smart message queue scheduler</span>
        </div>
        <nav className="flex items-center gap-5 font-mono text-[11px] text-soft">
          <a href="#rules" className="hover:text-paper">how it decides</a>
          <a href={REPO} className="hover:text-paper" target="_blank" rel="noreferrer">source ↗</a>
        </nav>
      </header>

      <section className="grid gap-8 py-12 md:grid-cols-[1.3fr_1fr] md:py-16">
        <h1 className="font-display text-[clamp(2.2rem,4.6vw,4rem)] font-medium leading-[0.98] tracking-[-0.035em]">
          A bridge sensor gets <span className="text-amber">three seconds</span> of signal.
          <br />
          <span className="text-soft">What should it say first?</span>
        </h1>
        <div className="self-end space-y-4 text-[15px] leading-relaxed text-soft">
          <p>
            Every message in Lastcall is born with a <span className="text-paper">10-second fuse</span>. Retries don't relight it.
            Scheduled broadcasts stay locked until their time. When the window opens, the most important message that can still
            make it goes first, and when the queue is full, the scheduler tells you exactly what it dropped and why.
          </p>
          <p className="font-mono text-[11px] text-mute">Track 1 · The Short Window · all five sponsor tests run live below</p>
        </div>
      </section>

      {/* ---------- scenario rail ---------- */}
      <div className="sticky top-0 z-20 -mx-5 border-y border-line bg-ink/85 px-5 backdrop-blur md:-mx-10 md:px-10">
        <div className="flex gap-1 overflow-x-auto py-2">
          {scenarios.map((s) => (
            <Tab key={s.key} active={view === s.key} onClick={() => go(s.key)} n={s.n} label={s.title} />
          ))}
          <span className="mx-2 w-px self-stretch bg-line" />
          <Tab active={view === 'duel'} onClick={() => go('duel')} n="VS" label="FIFO vs Lastcall" accent />
          <Tab active={view === 'proof'} onClick={() => go('proof')} n="∀" label="Proof" />
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.main
          key={view}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
          className="pt-8"
        >
          {view === 'proof' ? (
            <Proof />
          ) : (
            <>
              <div className="mb-6 grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
                <div>
                  <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-amber">
                    {sc ? `sponsor test ${sc.n}` : 'the duel'}
                  </div>
                  <h2 className="font-display text-3xl font-medium tracking-tight md:text-4xl">
                    {sc ? sc.title : 'Same flood. Same three windows. Two schedulers.'}
                  </h2>
                  <p className="mt-2 max-w-3xl text-[14px] leading-relaxed text-soft">
                    {sc
                      ? sc.brief
                      : 'The sensor has been offline and built up a backlog of telemetry. Then the river rises: a flood alarm and two water-level readings join the queue. The signal comes back three times, briefly. Watch what each scheduler spends those windows on.'}
                  </p>
                  {sc && <p className="mt-2 max-w-3xl font-mono text-[11px] text-mute">spec: “{sc.spec}”</p>}
                </div>
                <Transport t={t} duration={duration} playing={playing} setPlaying={setPlaying} seek={seek} speed={speed} setSpeed={setSpeed} />
              </div>

              {view === 'duel' ? (
                <Duel fifo={duelRun.fifo} lastcall={duelRun.lastcall} t={t} selected={selected} onSelect={setSelected} />
              ) : (
                run && (
                  <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                    <div className="min-w-0 space-y-6">
                      <div className="rounded-xl border border-line bg-panel p-5">
                        <div className="overflow-x-auto"><div className="min-w-[760px]">
                          <Timeline result={run} t={t} selected={selected} onSelect={setSelected} />
                        </div></div>
                        <Legend />
                      </div>
                      <Inject
                        t={t}
                        count={extra.length}
                        onInject={(a) => { setExtra((x) => [...x, a]); setSelected(a.msg.id); setPlaying(() => true); }}
                        onClear={() => { setExtra([]); setSelected(null); }}
                      />
                      <div className="grid gap-6 md:grid-cols-2 [&>*]:min-w-0">
                        <div className="rounded-xl border border-line bg-panel p-5">
                          <Verdict checks={checks} done={t >= duration} modified={extra.length > 0} />
                        </div>
                        <div className="rounded-xl border border-line bg-panel p-5">
                          <EventLog log={run.log} t={t} onSelect={setSelected} />
                        </div>
                      </div>
                    </div>
                    <aside className="space-y-6">
                      <div className="rounded-xl border border-line bg-panel p-5">
                        <QueuePanel result={run} t={t} selected={selected} onSelect={setSelected} />
                      </div>
                      <div className="rounded-xl border border-line bg-panel p-5">
                        <WhyPanel result={run} t={t} id={selected} />
                      </div>
                    </aside>
                  </div>
                )
              )}
            </>
          )}
        </motion.main>
      </AnimatePresence>

      <Rules />

      <footer className="mt-24 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6 font-mono text-[11px] text-mute">
        <span>lastcall · runs entirely in your browser, no server</span>
        <span>keys: space play · r restart · 1–5 tests · d duel · p proof</span>
      </footer>
    </div>
  );
}

/* ---------------- playback ---------------- */

function usePlayback(duration: number) {
  const [t, setT] = useState(START_T);
  const [playing, setPlaying] = useState(AUTOPLAY);
  const [speed, setSpeed] = useState(1);
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    last.current = null;
    const step = (now: number) => {
      if (last.current !== null) {
        const dt = (now - last.current) * speed;
        setT((prev) => {
          const nt = Math.min(duration, prev + dt);
          if (nt >= duration) setPlaying(false);
          return nt;
        });
      }
      last.current = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, duration]);

  const seek = (v: number, play = false) => {
    setT(v);
    if (play) setPlaying(true);
  };
  return { t, playing, setPlaying, seek, speed, setSpeed };
}

function Transport({ t, duration, playing, setPlaying, seek, speed, setSpeed }: {
  t: number; duration: number; playing: boolean; setPlaying: (f: (p: boolean) => boolean) => void;
  seek: (v: number, play?: boolean) => void; speed: number; setSpeed: (n: number) => void;
}) {
  const done = t >= duration;
  return (
    <div className="flex w-full flex-col gap-2 md:w-[360px]">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => (done ? seek(0, true) : setPlaying((p) => !p))}
          className="grid h-9 w-9 place-items-center rounded-full bg-paper text-ink transition hover:scale-105"
          aria-label={done ? 'replay' : playing ? 'pause' : 'play'}
        >
          {done ? '↺' : playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <div className="font-mono text-2xl font-medium tabular">
          T+{s2(t)}<span className="text-mute">s</span>
        </div>
        <div className="ml-auto flex overflow-hidden rounded-md border border-line font-mono text-[11px]">
          {[0.5, 1, 2].map((s) => (
            <button key={s} type="button" onClick={() => setSpeed(s)} className={clsx('px-2 py-1', speed === s ? 'bg-paper text-ink' : 'text-soft hover:text-paper')}>
              {s}×
            </button>
          ))}
        </div>
      </div>
      <input
        className="scrub"
        type="range"
        min={0}
        max={duration}
        step={10}
        value={t}
        onChange={(e) => { setPlaying(() => false); seek(Number(e.target.value)); }}
        aria-label="scrub time"
      />
    </div>
  );
}

function Tab({ active, onClick, n, label, accent }: { active: boolean; onClick: () => void; n: string; label: string; accent?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'relative flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-[13px] transition-colors',
        active ? 'text-paper' : 'text-soft hover:text-paper',
      )}
    >
      {active && <motion.span layoutId="tab" className="absolute inset-0 rounded-md bg-card ring-1 ring-line" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
      <span className={clsx('relative font-mono text-[10px]', accent ? 'text-amber' : 'text-mute')}>{n}</span>
      <span className="relative">{label}</span>
    </button>
  );
}

function Legend() {
  const item = 'flex items-center gap-2';
  return (
    <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-4 font-mono text-[10px] text-soft">
      <span className={item}><span className="h-1.5 w-8 rounded-r-full" style={{ background: 'linear-gradient(90deg,#FF9F43,#FF9F4355)' }} />fuse: life left</span>
      <span className={item}><span className="h-1.5 w-8 rounded-l-full bg-paper/10" />burnt</span>
      <span className={item}><span className="hatch h-3 w-8 rounded-sm border border-sky/40" />locked until scheduled time</span>
      <span className={item}><span className="h-3 w-5 rounded-[3px] bg-sky" />on air</span>
      <span className={item}><span className="h-3 w-5 rounded-[3px] border border-amber/80 bg-amber/15" />cut off mid-frame</span>
      <span className={item}><span className="h-2 w-px bg-mute" />deadline</span>
    </div>
  );
}

function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="7" fill="#171B22" stroke="#2A303A" />
      <rect x="6" y="14" width="20" height="4" rx="2" fill="#2A303A" />
      <rect x="6" y="14" width="11" height="4" rx="2" fill="#FF9F43" />
      <circle className="ember" cx="17" cy="16" r="3" fill="#FFE3BF" style={{ transformOrigin: '17px 16px', transformBox: 'fill-box' }} />
    </svg>
  );
}

const PlayIcon = () => (<svg width="12" height="12" viewBox="0 0 12 12"><path d="M3 1.5v9l7.5-4.5z" fill="currentColor" /></svg>);
const PauseIcon = () => (<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" fill="currentColor" /></svg>);
