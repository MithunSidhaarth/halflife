import clsx from 'clsx';
import { animate, motion, useInView, useScroll, useTransform } from 'framer-motion';
import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Magnetic, Reveal, Spotlight } from '../hero/fx';
import { LIFE_S, LOCK_S, noise, Story } from './story';

const Scene = lazy(() => import('./Scene'));
const REPO = 'https://github.com/MithunSidhaarth/lastcall';
const PLAIN = 'EVACUATE · ZONE 4 · NOW';

function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function Home() {
  return (
    <div className="overflow-x-clip bg-ink">
      <Hero />
      <Dallas />
      <Quorum />
      <Window />
      <Frame />
      <Ember />
      <Streetlights />
      <Enter />
      <Honest />
      <Footer />
    </div>
  );
}

/* =====================================================================
   HERO
   ===================================================================== */

function Hero() {
  const story = useMemo(() => new Story(), []);
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(true);
  const [mount3d, setMount3d] = useState(false);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.02 });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => { story.tick((now - last) / 1000); last = now; raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [visible, story]);
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !webglOK()) return;
    const id = setTimeout(() => setMount3d(true), 50);
    return () => clearTimeout(id);
  }, []);

  useSyncExternalStore(story.subscribe, story.version);
  const phase = story.phase;
  const atk = story.lastAttack;

  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const sceneY = useTransform(scrollYProgress, [0, 1], ['0%', '18%']);
  const sceneO = useTransform(scrollYProgress, [0, 0.9], [1, 0.2]);
  const copyY = useTransform(scrollYProgress, [0, 1], ['0%', '-25%']);

  return (
    <section ref={ref} className="relative h-[100svh] min-h-[660px] w-full overflow-hidden">
      <motion.div style={{ y: sceneY, opacity: sceneO }} className="absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_60%_40%,rgba(255,159,67,0.10),transparent_70%)]" />
        {mount3d && visible && (
          <GLBoundary>
            <Suspense fallback={null}>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.8 }} className="absolute inset-0">
                <Scene story={story} />
              </motion.div>
            </Suspense>
          </GLBoundary>
        )}
      </motion.div>

      {/* room-light edges: amber while the key lives, red flash on a rejected replay */}
      <div
        className="pointer-events-none absolute inset-0 transition-[box-shadow] duration-500"
        style={{
          boxShadow: atk && story.t - atk.at > 0.7
            ? 'inset 0 0 140px 12px rgba(255,59,59,0.28)'
            : phase === 'live'
              ? `inset 0 0 ${60 + story.life * 90}px ${story.life * 8}px rgba(255,159,67,${0.1 + story.life * 0.18})`
              : 'inset 0 0 0 0 transparent',
        }}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-ink via-ink/75 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-ink/80 to-transparent" />

      {/* masthead */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 mx-auto flex max-w-[1560px] items-start justify-between px-5 pt-5 md:px-10">
        <a href="/" className="pointer-events-auto flex items-center gap-2.5">
          <Logo />
          <span className="hidden font-display text-[17px] font-semibold tracking-[0.02em] sm:inline">HALF-LIFE</span>
        </a>
        <Notch story={story} />
        <nav className="pointer-events-auto hidden items-center gap-5 font-mono text-[11px] text-soft lg:flex">
          <a href="#idea" className="link-u hover:text-paper">the idea</a>
          <a href="#ember" className="link-u hover:text-paper">EMBER</a>
          <a href="#enter" className="link-u hover:text-paper">live demo</a>
          <a href={REPO} target="_blank" rel="noreferrer" className="link-u hover:text-paper">source ↗</a>
        </nav>
      </header>

      {/* command card, top-left under the masthead */}
      <CommandCard story={story} />

      {/* copy */}
      <motion.div style={{ y: copyY }} className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
        <div className="mx-auto grid max-w-[1560px] items-end gap-8 px-5 pb-10 md:px-10 md:pb-14 lg:grid-cols-[1.35fr_1fr]">
          <div>
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6 }} className="mb-4 font-mono text-[10px] uppercase tracking-[0.28em] text-amber">
              Secure, time-bound city commands
            </motion.div>
            <h1 className="font-display text-[clamp(3rem,8.4vw,8.4rem)] font-medium leading-[0.88] tracking-[-0.05em]">
              <Words text="Born late." delay={0.25} />
              <br />
              <Words text="Die on time." className="text-amber" delay={0.5} />
            </h1>
          </div>
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1, duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }} className="pointer-events-auto space-y-5">
            <p className="max-w-md text-[15px] leading-relaxed text-soft">
              A siren command whose key exists only inside its window. <span className="text-paper">Too early, the key hasn't been released. Too late, every honest node has erased it.</span> A recorded command is just noise tomorrow, and no single device, not even the hub, can fire one alone.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Magnetic>
                <button type="button" onClick={() => story.replay()} className="btn-primary">
                  <span className="relative z-10 flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-ink" />Replay the attack</span>
                </button>
              </Magnetic>
              <Magnetic><a href="/?hl=node" className="btn-ghost">Join as a streetlight</a></Magnetic>
              <Magnetic><a href="#enter" className="btn-ghost">Live demo ↓</a></Magnetic>
            </div>
            <div className="border-t border-line/70 pt-4 font-mono text-[10px] text-mute">
              Click the city to replay the captured command. Drag to look around.
            </div>
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}

function Notch({ story }: { story: Story }) {
  const p = story.phase;
  const atk = story.lastAttack;
  const tone = atk ? '#FF3B3B' : p === 'live' ? '#FF9F43' : p === 'locked' ? '#5CC8FF' : '#6B7380';
  return (
    <motion.div
      layout
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      onClick={() => story.replay()}
      role="button"
      aria-label="replay the captured command"
      className={clsx('notch pointer-events-auto absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-3 overflow-hidden whitespace-nowrap rounded-full bg-black font-mono text-[11px] ring-1', p === 'live' || atk ? 'px-4 py-2.5' : 'px-3.5 py-2')}
      style={{ ['--tw-ring-color' as string]: `${tone}55` }}
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tone, boxShadow: `0 0 10px ${tone}` }} />
      {atk ? (
        <span><span className="text-[#FF3B3B]">replay rejected</span> <span className="text-paper">{atk.verdict}</span></span>
      ) : p === 'locked' ? (
        <span className="text-soft">EVACUATE locked · key in <span className="tabular text-paper">{Math.max(0, LOCK_S - story.t).toFixed(1)}s</span></span>
      ) : p === 'live' ? (
        <span className="text-soft"><span className="text-amber">key k₄₂ live</span> · erased in <span className="tabular text-paper">{(story.life * LIFE_S).toFixed(1)}s</span></span>
      ) : (
        <span className="text-soft">key k₄₂ <span className="text-paper">erased</span> · command is noise now</span>
      )}
    </motion.div>
  );
}

function CommandCard({ story }: { story: Story }) {
  const p = story.phase;
  const bucket = Math.floor(story.t * 8);
  const shown = p === 'live' ? PLAIN : noise(12, bucket);
  return (
    <div className="pointer-events-none absolute left-5 top-20 z-10 hidden w-[300px] md:left-10 md:block">
      <div className="rounded-2xl border border-line/80 bg-ink/70 p-4 backdrop-blur-md">
        <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.2em] text-mute">
          <span>frame · broadcast · P7</span>
          <span className={p === 'live' ? 'text-amber' : p === 'locked' ? 'text-sky' : 'text-mute'}>{p === 'live' ? 'readable' : p === 'locked' ? 'sealed' : 'unreadable'}</span>
        </div>
        <div className={clsx('mt-2 h-10 font-mono text-[13px] leading-tight', p === 'live' ? 'text-paper' : 'text-soft/70')}>{shown}</div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full" style={{ width: `${(p === 'locked' ? 0 : story.life) * 100}%`, background: 'linear-gradient(90deg,#FF6B3D,#FF9F43)', boxShadow: '0 0 10px #FF9F43' }} />
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[9px] text-mute">
          <span>key life</span>
          <span className="tabular">{p === 'locked' ? 'not released' : p === 'live' ? `${(story.life * LIFE_S).toFixed(1)} s` : 'erased'}</span>
        </div>
      </div>
    </div>
  );
}

/* =====================================================================
   DALLAS
   ===================================================================== */

function Dallas() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '-20% 0px' });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const c = animate(0, 156, { duration: 2.2, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setN(Math.round(v)) });
    return () => c.stop();
  }, [inView]);
  return (
    <section className="relative mx-auto max-w-[1560px] px-5 py-28 md:px-10 md:py-40">
      <div ref={ref} className="grid gap-14 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div>
          <Reveal><div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber">The problem · Dallas, 7 April 2017</div></Reveal>
          <Reveal delay={0.05}>
            <h2 className="mt-4 font-display text-[clamp(2.2rem,4.6vw,4.2rem)] font-medium leading-[0.98] tracking-[-0.035em]">
              Just before midnight, every siren in Dallas goes off.
            </h2>
          </Reveal>
          <Reveal delay={0.1}>
            <div className="mt-8 flex items-end gap-4">
              <span className="font-display text-[clamp(5rem,12vw,10rem)] font-semibold leading-[0.8] tracking-[-0.06em] text-amber tabular">{n}</span>
              <span className="mb-2 max-w-[14rem] text-[14px] leading-snug text-soft">outdoor emergency sirens, triggered by a radio signal nobody authorised.</span>
            </div>
          </Reveal>
          <Reveal delay={0.15}>
            <p className="mt-8 max-w-lg text-[15px] leading-relaxed text-soft">
              Sirens, traffic signals and transit signs still act on whatever arrives. A recorded command works tomorrow as well as it worked
              today. In 2019, researchers showed LTE emergency alerts could be spoofed too.
            </p>
          </Reveal>
        </div>
        <SirenField lit={n} />
      </div>
    </section>
  );
}

function SirenField({ lit }: { lit: number }) {
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="mx-auto grid w-full max-w-[540px] grid-cols-[repeat(13,minmax(0,1fr))] gap-2.5 sm:gap-3.5" onPointerLeave={() => setHover(null)}>
      {Array.from({ length: 156 }, (_, i) => {
        const on = i < lit;
        const near = hover !== null && Math.abs((i % 13) - (hover % 13)) + Math.abs(Math.floor(i / 13) - Math.floor(hover / 13)) < 3;
        return (
          <span
            key={i}
            onPointerEnter={() => setHover(i)}
            className={clsx('aspect-square rounded-full transition-all duration-300', on ? 'bg-amber' : 'bg-line', near && 'scale-[1.6] bg-[#FF3B3B]')}
            style={{ boxShadow: on ? `0 0 ${near ? 18 : 10}px ${near ? '#FF3B3B' : '#FF9F43'}` : 'none', transitionDelay: on ? '0ms' : undefined }}
          />
        );
      })}
    </div>
  );
}

/* =====================================================================
   QUORUM: no single device can set off a city
   ===================================================================== */

const GUARDIANS = ['Asha', 'Ben', 'Chen', 'Dara', 'Eli'];
const K = 3;
const HOLD_MS = 700;

function Quorum() {
  const [ok, setOk] = useState<Set<number>>(new Set());
  const [forged, setForged] = useState(false);
  const [wail, setWail] = useState(false);
  const fired = ok.size >= K && !forged;
  useEffect(() => {
    if (!fired) return;
    setWail(true);
    const id = setTimeout(() => setWail(false), 3200);
    return () => clearTimeout(id);
  }, [fired]);
  const reset = () => { setOk(new Set()); setForged(false); setWail(false); };
  const approve = (i: number) => { setForged(false); setOk((s) => new Set(s).add(i)); };
  return (
    <section className={clsx('relative overflow-hidden border-y border-line transition-colors duration-500', wail ? 'bg-amber/[0.07]' : 'bg-panel/30')}>
      {wail && <div className="pointer-events-none absolute inset-0 animate-pulse shadow-[inset_0_0_160px_20px_rgba(255,159,67,0.35)]" />}
      <div className="relative mx-auto max-w-[1560px] px-5 py-28 md:px-10 md:py-36">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.25fr] lg:items-center">
          <div>
            <Reveal><div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber">Crowd quorum</div></Reveal>
            <Reveal delay={0.05}>
              <h2 className="mt-4 font-display text-[clamp(2.2rem,4.6vw,4.2rem)] font-medium leading-[0.98] tracking-[-0.035em]">
                No single device can set off a city. <span className="text-soft">Not even the hub.</span>
              </h2>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-soft">
                The hub splits the siren's release key into Shamir shares, deals one to each of five guardian phones, then erases the key itself.
                Three guardians hold to approve and the siren fires on every phone at once. A forged share fails. Fewer than three inside the
                10-second window and the command dies with its keys.
              </p>
            </Reveal>
            <Reveal delay={0.15}>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <div className={clsx('rounded-full px-4 py-2 font-mono text-[12px] ring-1', fired ? 'bg-amber text-ink ring-amber' : forged ? 'bg-[#FF3B3B]/15 text-[#FF6B6B] ring-[#FF3B3B]/50' : 'bg-ink text-soft ring-line')}>
                  {fired ? 'QUORUM · siren fires' : forged ? 'QUORUM FAIL · forged share' : `${ok.size} of ${K} approvals`}
                </div>
                <button type="button" onClick={() => setForged(true)} className="btn-ghost !py-2 text-[13px]">Inject a forged share</button>
                <button type="button" onClick={reset} className="font-mono text-[11px] text-mute underline-offset-4 hover:text-paper hover:underline">reset</button>
              </div>
            </Reveal>
          </div>
          <Reveal delay={0.1}>
            <div className="grid grid-cols-5 gap-2.5 sm:gap-4">
              {GUARDIANS.map((g, i) => (
                <GuardianPhone key={g} name={g} approved={ok.has(i)} wail={wail} onApprove={() => approve(i)} />
              ))}
            </div>
            <p className="mt-5 text-center font-mono text-[10px] text-mute">press and hold any three phones · the live version runs on real phones in the room</p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function GuardianPhone({ name, approved, wail, onApprove }: { name: string; approved: boolean; wail: boolean; onApprove: () => void }) {
  const [p, setP] = useState(0);
  const raf = useRef(0);
  const start = () => {
    if (approved) return;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / HOLD_MS);
      setP(k);
      if (k >= 1) { onApprove(); return; }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const stop = () => { cancelAnimationFrame(raf.current); if (!approved) setP(0); };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const fill = approved ? 1 : p;
  return (
    <motion.button
      type="button"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      animate={wail ? { x: [0, -3, 3, -2, 2, 0], rotate: [0, -1.5, 1.5, -1, 1, 0] } : { x: 0, rotate: 0 }}
      transition={wail ? { duration: 0.35, repeat: 8 } : { duration: 0.2 }}
      className={clsx(
        'relative flex aspect-[9/19] touch-none select-none flex-col items-center justify-between overflow-hidden rounded-[18px] border-2 p-2 sm:rounded-[26px] sm:p-3',
        wail ? 'border-amber bg-amber shadow-[0_0_50px_rgba(255,159,67,0.8)]' : approved ? 'border-sky/70 bg-ink' : 'border-line bg-ink hover:border-soft',
      )}
    >
      <span className={clsx('mt-0.5 h-1.5 w-8 rounded-full sm:w-10', wail ? 'bg-ink/40' : 'bg-line')} />
      <span className="relative grid aspect-square w-[78%] place-items-center">
        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
          <circle cx="50" cy="50" r="44" fill="none" stroke={wail ? '#0F1115' : '#2A303A'} strokeWidth="6" opacity={wail ? 0.25 : 1} />
          <circle cx="50" cy="50" r="44" fill="none" stroke={wail ? '#0F1115' : '#5CC8FF'} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${fill * 276} 276`} opacity={fill > 0 ? 1 : 0} />
        </svg>
        <span className={clsx('font-mono text-[9px] uppercase tracking-wider sm:text-[11px]', wail ? 'font-semibold text-ink' : approved ? 'text-sky' : 'text-soft')}>
          {wail ? 'SIREN' : approved ? 'share ✓' : 'hold'}
        </span>
      </span>
      <span className={clsx('truncate font-display text-[11px] font-medium sm:text-[14px]', wail ? 'text-ink' : 'text-paper')}>{name}</span>
    </motion.button>
  );
}

/* =====================================================================
   THE IDEA: drag through time
   ===================================================================== */

const T_MAX = 16;

function Window() {
  const [t, setT] = useState(6.2);
  const [drag, setDrag] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const phase = t < LOCK_S ? 'early' : t < LOCK_S + LIFE_S ? 'inside' : 'late';
  const life = phase === 'inside' ? 1 - (t - LOCK_S) / LIFE_S : phase === 'early' ? 1 : 0;
  const set = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    setT(Math.max(0, Math.min(T_MAX, ((clientX - r.left) / r.width) * T_MAX)));
  };
  // drift slowly when nobody's touching it
  useEffect(() => {
    if (drag) return;
    const iv = setInterval(() => setT((x) => (x + 0.05 > T_MAX ? 0 : x + 0.05)), 50);
    return () => clearInterval(iv);
  }, [drag]);
  const pct = (v: number) => `${(v / T_MAX) * 100}%`;
  return (
    <section id="idea" className="relative border-y border-line bg-panel/30">
      <div className="mx-auto max-w-[1560px] px-5 py-28 md:px-10 md:py-36">
        <Reveal><div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber">The idea</div></Reveal>
        <Reveal delay={0.05}>
          <h2 className="mt-4 max-w-4xl font-display text-[clamp(2.2rem,5vw,4.6rem)] font-medium leading-[0.96] tracking-[-0.04em]">
            A key that only exists <span className="text-amber">inside its window.</span>
          </h2>
        </Reveal>
        <Reveal delay={0.1}>
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-soft">
            Time stops being an if-statement and becomes a property of the cryptography. A scheduled alert is sealed under a key the hub hasn't
            released yet (TESLA-style delayed disclosure). Ten seconds after a message forms, every honest node erases its key. Drag through time.
          </p>
        </Reveal>

        <Reveal delay={0.15} className="mt-14 grid gap-8 lg:grid-cols-[1.5fr_1fr]">
          <div>
            <div
              ref={bar}
              className="relative h-28 cursor-ew-resize touch-none select-none rounded-2xl border border-line bg-ink"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag(true); set(e.clientX); }}
              onPointerMove={(e) => drag && set(e.clientX)}
              onPointerUp={() => setDrag(false)}
              onPointerCancel={() => setDrag(false)}
            >
              <div className="hatch absolute inset-y-0 left-0 rounded-l-2xl opacity-60" style={{ width: pct(LOCK_S) }} />
              <div className="absolute inset-y-0" style={{ left: pct(LOCK_S), width: pct(LIFE_S), background: 'linear-gradient(90deg, rgba(255,159,67,0.28), rgba(255,107,61,0.06))' }} />
              <div className="absolute inset-y-0 right-0 rounded-r-2xl bg-[repeating-linear-gradient(90deg,transparent_0_6px,rgba(255,255,255,0.025)_6px_7px)]" style={{ width: pct(T_MAX - LOCK_S - LIFE_S) }} />
              {[
                ['too early', 0, LOCK_S, 'text-sky'],
                ['readable', LOCK_S, LOCK_S + LIFE_S, 'text-amber'],
                ['too late', LOCK_S + LIFE_S, T_MAX, 'text-mute'],
              ].map(([l, a, b, c]) => (
                <span key={l as string} className={clsx('absolute top-3 font-mono text-[10px] uppercase tracking-[0.18em]', c as string)} style={{ left: `calc(${pct(a as number)} + 12px)`, width: `calc(${pct((b as number) - (a as number))} - 12px)` }}>
                  {l as string}
                </span>
              ))}
              <span className="absolute bottom-3 font-mono text-[9px] text-mute" style={{ left: `calc(${pct(LOCK_S)} + 8px)` }}>key released</span>
              <span className="absolute bottom-3 font-mono text-[9px] text-mute" style={{ left: `calc(${pct(LOCK_S + LIFE_S)} + 8px)` }}>key erased</span>
              <motion.div className="absolute inset-y-[-8px] w-0.5 bg-paper" style={{ left: pct(t) }}>
                <span className="absolute -top-1 left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-ink bg-paper shadow-[0_0_20px_rgba(242,238,230,0.6)]" />
                <span className="absolute -bottom-7 left-1/2 -translate-x-1/2 font-mono text-[11px] tabular text-paper">t={t.toFixed(1)}s</span>
              </motion.div>
            </div>
          </div>
          <Spotlight className="rounded-2xl border border-line bg-ink p-6">
            <div className="font-mono text-[9px] uppercase tracking-[0.2em] text-mute">what a phone sees</div>
            <div className={clsx('mt-3 min-h-[3.2rem] font-mono text-lg leading-snug', phase === 'inside' ? 'text-paper' : 'text-soft/60')}>
              {phase === 'inside' ? PLAIN : noise(10, Math.floor(t * 6))}
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full transition-[width] duration-75" style={{ width: `${(phase === 'early' ? 0 : life) * 100}%`, background: 'linear-gradient(90deg,#FF6B3D,#FF9F43)' }} />
            </div>
            <div className={clsx('mt-4 inline-flex rounded-md px-2 py-1 font-mono text-[10px] uppercase tracking-[0.15em]', phase === 'inside' ? 'bg-amber text-ink' : phase === 'early' ? 'border border-sky/50 text-sky' : 'border border-line text-mute')}>
              {phase === 'inside' ? 'key live · siren may fire' : phase === 'early' ? 'no key yet · cannot fire early' : 'key erased · replay is noise'}
            </div>
          </Spotlight>
        </Reveal>
      </div>
    </section>
  );
}

/* =====================================================================
   ONE FRAME
   ===================================================================== */

const FIELDS = [
  { k: 'device', w: 1, d: 'Who sent it. Each device has its own key, so a forged frame names its sender and fails.' },
  { k: 'session', w: 1, d: 'Which run of the link this frame belongs to.' },
  { k: 'seq', w: 1, d: 'One sliding window catches duplicates on the link and blocks replays in the cipher, with the same number.', hot: true },
  { k: 'epoch', w: 1.2, d: 'Birth time, authenticated. No retry or attacker can refresh the 10-second life.', hot: true },
  { k: 'prio', w: 0.8, d: 'Priority 0–7. The Lastcall scheduler sends the most important message that can still make it.' },
  { k: 'sched_at', w: 1.2, d: 'Scheduled time. It decides which key seals the frame, so it cannot be opened early.', hot: true },
  { k: 'ciphertext', w: 3, d: 'EMBER-2 encrypts the command. Unreadable outside its window.' },
  { k: 'tag', w: 1.2, d: '8 bytes. Checked before anything is decrypted. Flip one bit in flight and the frame is dropped.', hot: true },
];

function Frame() {
  const [sel, setSel] = useState(3);
  return (
    <section className="mx-auto max-w-[1560px] px-5 py-28 md:px-10 md:py-36">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:items-end">
        <div>
          <Reveal><div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber">One frame</div></Reveal>
          <Reveal delay={0.05}>
            <h2 className="mt-4 font-display text-[clamp(2.2rem,4.6vw,4.2rem)] font-medium leading-[0.98] tracking-[-0.035em]">
              Eight fields. Four problems. <span className="text-soft">No add-ons.</span>
            </h2>
          </Reveal>
        </div>
        <Reveal delay={0.1}><p className="max-w-xl text-[15px] leading-relaxed text-soft lg:justify-self-end">The link, the scheduler, the healing network and the cipher all read the same bytes. Tap a field.</p></Reveal>
      </div>
      <Reveal delay={0.1} className="mt-12">
        <div className="flex overflow-hidden rounded-2xl border border-line">
          {FIELDS.map((f, i) => (
            <button
              key={f.k}
              type="button"
              onClick={() => setSel(i)}
              onPointerEnter={() => setSel(i)}
              className={clsx('relative flex h-24 flex-col justify-between border-r border-line px-2 py-3 text-left transition-colors last:border-r-0 sm:px-3 md:h-28', sel === i ? 'bg-amber text-ink' : f.k === 'ciphertext' ? 'bg-card text-soft hover:bg-line' : 'bg-panel text-soft hover:bg-card')}
              style={{ flex: f.w }}
            >
              <span className="truncate font-mono text-[9px] uppercase tracking-[0.12em] sm:text-[10px]">{f.k}</span>
              <span className={clsx('truncate font-mono text-[10px]', sel === i ? 'text-ink/70' : 'text-mute')}>{f.k === 'ciphertext' ? noise(6, i + 3) : f.hot ? '●' : ''}</span>
            </button>
          ))}
        </div>
        <motion.div key={sel} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-5 flex items-baseline gap-4">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-amber">{FIELDS[sel].k}</span>
          <span className="text-[16px] leading-relaxed text-paper">{FIELDS[sel].d}</span>
        </motion.div>
      </Reveal>
    </section>
  );
}

/* =====================================================================
   EMBER
   ===================================================================== */

const ATTACKS = [
  { a: 'Replay a siren command', v0: 'accepted, the room flashes red', v2: 'DUPLICATE inside the window, KEY ERASED after it' },
  { a: 'Flip a byte in flight', v0: 'no tag, so the change goes through', v2: 'tag check fails, frame dropped' },
  { a: 'Rogue phone on the network', v0: 'one shared key: it speaks for everyone', v2: 'its key is cut; it goes black' },
];

function Ember() {
  const [v2, setV2] = useState(true);
  return (
    <section id="ember" className="relative overflow-hidden border-y border-line bg-panel/30">
      <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full bg-amber/10 blur-[120px]" />
      <div className="relative mx-auto max-w-[1560px] px-5 py-28 md:px-10 md:py-36">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <Reveal><div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber">EMBER · our own cipher</div></Reveal>
            <Reveal delay={0.05}>
              <h2 className="mt-4 font-display text-[clamp(2.2rem,4.6vw,4.2rem)] font-medium leading-[0.98] tracking-[-0.035em]">
                Built to be broken once, <span className="text-amber">then to hold.</span>
              </h2>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-soft">
                An original ARX design: add, rotate, XOR. No tables, no multiplies, easy on a microcontroller. EMBER-0 is weak on purpose, for the rival
                team to break. EMBER-2 fixes every weakness they find.
              </p>
            </Reveal>
            <Reveal delay={0.15}>
              <div className="mt-10 grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-line bg-line">
                <Stat v="2.2" u="µs" k="to seal a packet, plain JS" />
                <Stat v="8" u="B" k="crypto overhead per packet" />
                <Stat v="10" u="s" k="then the key is erased" />
              </div>
            </Reveal>
          </div>
          <Reveal delay={0.1}>
            <div className="mb-5 inline-flex rounded-full border border-line bg-ink p-1 font-mono text-[12px]">
              {[false, true].map((on) => (
                <button key={String(on)} type="button" onClick={() => setV2(on)} className={clsx('relative rounded-full px-5 py-2 transition-colors', v2 === on ? 'text-ink' : 'text-soft hover:text-paper')}>
                  {v2 === on && <motion.span layoutId="emberpill" className="absolute inset-0 rounded-full" style={{ background: on ? '#FF9F43' : '#FF3B3B' }} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                  <span className="relative">{on ? 'EMBER-2' : 'EMBER-0'}</span>
                </button>
              ))}
            </div>
            <div className="space-y-3">
              {ATTACKS.map((x, i) => (
                <Spotlight key={x.a} className="rounded-2xl border border-line bg-ink p-5">
                  <div className="flex items-center gap-4">
                    <span className="font-mono text-[10px] text-mute">0{i + 1}</span>
                    <span className="font-display text-xl font-medium">{x.a}</span>
                    <motion.span
                      key={String(v2)}
                      initial={{ scale: 0.6, opacity: 0, rotate: -6 }}
                      animate={{ scale: 1, opacity: 1, rotate: 0 }}
                      transition={{ delay: i * 0.08, type: 'spring', stiffness: 500, damping: 22 }}
                      className={clsx('ml-auto rounded-md px-2.5 py-1 font-mono text-[11px] font-medium tracking-[0.12em]', v2 ? 'bg-ok/15 text-ok ring-1 ring-ok/40' : 'bg-[#FF3B3B]/15 text-[#FF6B6B] ring-1 ring-[#FF3B3B]/40')}
                    >
                      {v2 ? 'HOLDS' : 'BROKEN'}
                    </motion.span>
                  </div>
                  <div className="mt-2 pl-8 font-mono text-[11px] text-soft">{v2 ? x.v2 : x.v0}</div>
                </Spotlight>
              ))}
            </div>
            <p className="mt-4 font-mono text-[10px] text-mute">Educational design. It needs independent review before anyone trusts it with a real siren.</p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function Stat({ v, u, k }: { v: string; u: string; k: string }) {
  return (
    <div className="bg-ink p-5">
      <div className="font-display text-4xl font-medium tracking-tight text-paper">{v}<span className="ml-1 text-lg text-amber">{u}</span></div>
      <div className="mt-1 font-mono text-[10px] leading-snug text-mute">{k}</div>
    </div>
  );
}

/* =====================================================================
   STREETLIGHTS: the audience is the network
   ===================================================================== */

const ROWS = 6;
const COLS = 18;

function Streetlights() {
  const [dark, setDark] = useState<Set<number>>(new Set());
  const [pulse, setPulse] = useState<{ r: number; c: number; id: number } | null>(null);
  const toggle = (r: number) => setDark((s) => { const n = new Set(s); if (n.has(r)) n.delete(r); else n.add(r); return n; });
  return (
    <section className="mx-auto max-w-[1560px] px-5 py-28 md:px-10 md:py-36">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.3fr] lg:items-center">
        <div>
          <Reveal><div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber">Resilience, with the audience</div></Reveal>
          <Reveal delay={0.05}>
            <h2 className="mt-4 font-display text-[clamp(2.2rem,4.6vw,4.2rem)] font-medium leading-[0.98] tracking-[-0.035em]">
              Your phones are the <span className="text-amber">streetlights.</span>
            </h2>
          </Reveal>
          <Reveal delay={0.1}>
            <ol className="mt-8 space-y-4 text-[15px] text-soft">
              <li><span className="mr-3 font-mono text-[11px] text-amber">01 JOIN</span>Scan the hub's code. Your phone becomes a streetlight node and glows.</li>
              <li><span className="mr-3 font-mono text-[11px] text-amber">02 BREAK</span>“Rows 2 and 4, airplane mode.” Whole rows go dark for real.</li>
              <li><span className="mr-3 font-mono text-[11px] text-amber">03 HEAL</span>The hub's chart shows delivery dip and climb back.</li>
            </ol>
          </Reveal>
          <Reveal delay={0.15}><a href="/?hl=node" className="btn-primary mt-8"><span className="relative z-10">Join with this phone</span></a></Reveal>
        </div>
        <Reveal delay={0.1}>
          <div className="rounded-3xl border border-line bg-panel/50 p-5 sm:p-7">
            <div className="mb-4 flex items-center justify-between font-mono text-[10px] text-mute">
              <span>tap a row label to switch it to airplane mode · tap a light to send</span>
              <span className="hidden sm:inline">illustration</span>
            </div>
            <div className="space-y-2.5">
              {Array.from({ length: ROWS }, (_, r) => (
                <div key={r} className="flex items-center gap-3">
                  <button type="button" onClick={() => toggle(r)} className={clsx('w-14 shrink-0 rounded-md px-1.5 py-1 text-left font-mono text-[10px] transition-colors', dark.has(r) ? 'bg-line text-mute' : 'text-soft hover:bg-card')}>
                    row {r + 1}{dark.has(r) ? ' ✈' : ''}
                  </button>
                  <div className="grid max-w-[560px] flex-1 gap-2" style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0,1fr))` }}>
                    {Array.from({ length: COLS }, (_, c) => {
                      const off = dark.has(r);
                      const d = pulse ? Math.hypot(pulse.r - r, (pulse.c - c) / 1.6) : 99;
                      return (
                        <button
                          key={`${c}-${pulse?.id ?? 0}`}
                          type="button"
                          aria-label={`light ${r + 1}-${c + 1}`}
                          onClick={() => !off && setPulse({ r, c, id: Date.now() })}
                          className={clsx('aspect-square rounded-full', off ? 'bg-line/60' : 'bg-amber/80 shadow-[0_0_8px_rgba(255,159,67,0.6)]', !off && pulse && 'wave-dot')}
                          style={!off && pulse ? { animationDelay: `${d * 70}ms` } : undefined}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* =====================================================================
   ENTER: the live demo
   ===================================================================== */

const DOORS = [
  { href: '/?hl=hub', k: 'Big screen', t: 'Hub', d: 'Join code, key disclosure, the wave, delivery and heal charts, judge console.' },
  { href: '/?hl=city', k: 'Big screen · 3D', t: 'City command', d: 'The same hub as a living 3D city. Run one or the other in a room, not both.' },
  { href: '/?hl=node', k: 'Your phone', t: 'Be a streetlight', d: 'Join the network, glow, go dark in airplane mode, come back and heal.' },
  { href: '/?hl=arena', k: 'Big screen · rivals', t: 'Attack arena', d: 'Replay, tamper and rogue-phone attacks, live, against EMBER-0 and EMBER-2.' },
];

function Enter() {
  return (
    <section id="enter" className="border-t border-line bg-panel/30">
      <div className="mx-auto max-w-[1560px] px-5 py-28 md:px-10 md:py-36">
        <Reveal><div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber">Live demo</div></Reveal>
        <Reveal delay={0.05}>
          <h2 className="mt-4 font-display text-[clamp(2.2rem,4.6vw,4.2rem)] font-medium leading-[0.98] tracking-[-0.035em]">Pick a screen.</h2>
        </Reveal>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {DOORS.map((d, i) => (
            <Reveal key={d.t} delay={i * 0.06}>
              <motion.a href={d.href} whileHover={{ y: -6 }} transition={{ type: 'spring', stiffness: 400, damping: 26 }} className="group block h-full">
                <Spotlight className="flex h-full min-h-[240px] flex-col rounded-3xl border border-line bg-ink p-6 transition-colors group-hover:border-amber/60">
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-mute">{d.k}</span>
                  <span className="mt-auto font-display text-3xl font-medium tracking-tight">{d.t}</span>
                  <span className="mt-2 text-[13px] leading-relaxed text-soft">{d.d}</span>
                  <span className="mt-5 flex items-center gap-2 font-mono text-[11px] text-amber">
                    open <span className="transition-transform duration-300 group-hover:translate-x-1.5">→</span>
                  </span>
                </Spotlight>
              </motion.a>
            </Reveal>
          ))}
        </div>
        <Reveal delay={0.1}>
          <a href="/lastcall" className="group mt-4 flex items-center justify-between rounded-3xl border border-line bg-ink px-6 py-5 transition-colors hover:border-sky/50">
            <span>
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-mute">The scheduler underneath</span>
              <span className="mt-1 block font-display text-xl font-medium">Lastcall · five sponsor tests, the FIFO duel, 1M fuzzed events</span>
            </span>
            <span className="font-mono text-[11px] text-sky transition-transform duration-300 group-hover:translate-x-1.5">open →</span>
          </a>
        </Reveal>
      </div>
    </section>
  );
}

/* =====================================================================
   HONEST
   ===================================================================== */

const LIMITS = [
  ['The mesh', 'Hops between phones are logical and routed through the hub. Every failure you see, airplane mode and dropped frames, is real.'],
  ['Erasure', 'Erasing a key stops honest nodes from acting late. It can’t stop an insider who copied a key before it was erased.'],
  ['Clocks', 'Phones disagree about time. The hub sends time beacons and we allow 1 s of skew.'],
  ['The cipher', 'EMBER is a one-night educational design. It needs independent review before anyone trusts it with a real siren.'],
];

function Honest() {
  return (
    <section className="mx-auto max-w-[1560px] px-5 py-28 md:px-10">
      <Reveal><div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber">What we claim, and what we don’t</div></Reveal>
      <div className="mt-10 grid gap-px overflow-hidden rounded-3xl border border-line bg-line md:grid-cols-4">
        {LIMITS.map(([k, d], i) => (
          <Reveal key={k} delay={i * 0.05} className="h-full">
            <div className="h-full bg-ink p-6 transition-colors hover:bg-panel">
              <div className="font-display text-lg font-medium">{k}</div>
              <p className="mt-2 text-[13px] leading-relaxed text-soft">{d}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="mx-auto max-w-[1560px] px-5 pb-10 md:px-10">
      <Reveal className="overflow-hidden">
        <div className="select-none whitespace-nowrap font-display text-[clamp(3.5rem,15vw,15rem)] font-semibold leading-[0.82] tracking-[-0.06em] text-transparent transition-colors duration-700 [-webkit-text-stroke:1px_#2A303A] hover:text-amber/90">
          HALF-LIFE
        </div>
      </Reveal>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6 font-mono text-[11px] text-mute">
        <span>Born late. Die on time.</span>
        <span className="flex gap-5">
          <a href="/lastcall" className="link-u hover:text-paper">lastcall</a>
          <a href={REPO} target="_blank" rel="noreferrer" className="link-u hover:text-paper">source ↗</a>
        </span>
      </div>
    </footer>
  );
}

/* =====================================================================
   bits
   ===================================================================== */

function Words({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const words = text.split(' ');
  return (
    <span className={clsx('inline-block', className)}>
      {words.map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <motion.span className="inline-block" initial={{ y: '105%', rotate: 4 }} animate={{ y: '0%', rotate: 0 }} transition={{ delay: delay + i * 0.09, duration: 0.95, ease: [0.16, 1, 0.3, 1] }}>
            {w}{i < words.length - 1 ? ' ' : ''}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#171B22" stroke="#2A303A" />
      <circle cx="16" cy="16" r="9" fill="none" stroke="#2A303A" strokeWidth="2.5" />
      <path d="M16 7 A9 9 0 0 1 25 16" fill="none" stroke="#FF9F43" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="16" cy="16" r="2.4" fill="#FF9F43" />
    </svg>
  );
}

class GLBoundary extends Component<{ children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() { return { err: true }; }
  render() { return this.state.err ? null : this.props.children; }
}
