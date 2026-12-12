import clsx from 'clsx';
import { AnimatePresence, motion, useScroll, useTransform } from 'framer-motion';
import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { HeroBus, MSGS } from './bus';
import { Magnetic } from './fx';

const Scene = lazy(() => import('./Scene'));
const REPO = 'https://github.com/MithunSidhaarth/lastcall';

function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function Hero() {
  const bus = useMemo(() => new HeroBus(), []);
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(true);
  const [mount3d, setMount3d] = useState(false);
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Run the story loop only while the hero is on screen.
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.02 });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => { bus.tick((now - last) / 1000); last = now; raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [visible, bus]);
  useEffect(() => {
    if (reduced || !webglOK()) return;
    const id = setTimeout(() => setMount3d(true), 60);
    return () => clearTimeout(id);
  }, [reduced]);

  useSyncExternalStore(bus.subscribe, bus.version);
  const s = bus.state;

  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const canvasY = useTransform(scrollYProgress, [0, 1], ['0%', '22%']);
  const canvasO = useTransform(scrollYProgress, [0, 0.85], [1, 0.15]);
  const copyY = useTransform(scrollYProgress, [0, 1], ['0%', '-30%']);

  return (
    <section ref={ref} className="relative -mx-5 h-[100svh] min-h-[640px] overflow-hidden md:-mx-10">
      {/* 3D */}
      <motion.div style={{ y: canvasY, opacity: canvasO }} className="absolute inset-0">
        <div className="hero-fallback absolute inset-0" />
        {mount3d && visible && (
          <GLBoundary>
            <Suspense fallback={null}>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.6 }} className="absolute inset-0">
                <Scene bus={bus} />
              </motion.div>
            </Suspense>
          </GLBoundary>
        )}
      </motion.div>

      {/* Edge glow while the window is open */}
      <div className={clsx('edge-glow pointer-events-none absolute inset-0 transition-opacity duration-500', s.open ? 'opacity-100' : 'opacity-0')} />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-ink to-transparent" />

      {/* Masthead */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between px-5 pt-5 md:px-10">
        <a href="/" className="pointer-events-auto flex items-center gap-2.5">
          <Mark />
          <span className="hidden font-display text-[19px] font-semibold tracking-tight sm:inline">lastcall</span>
        </a>
        <Notch bus={bus} />
        <nav className="pointer-events-auto hidden items-center gap-5 font-mono text-[11px] text-soft md:flex">
          <a href="#lab" className="link-u hover:text-paper">the lab</a>
          <a href="#rules" className="link-u hover:text-paper">how it decides</a>
          <a href={REPO} className="link-u hover:text-paper" target="_blank" rel="noreferrer">source ↗</a>
        </nav>
      </header>

      {/* Copy */}
      <motion.div style={{ y: copyY }} className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-5 pb-10 md:px-10 md:pb-14">
        <div className="grid items-end gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.6 }}
              className="mb-4 font-mono text-[10px] uppercase tracking-[0.25em] text-amber"
            >
              Track 1 · The Short Window · smart message queue scheduler
            </motion.div>
            <h1 className="font-display text-[clamp(2.5rem,7.2vw,6.6rem)] font-medium leading-[0.92] tracking-[-0.045em]">
              <Words text="Three seconds" className="text-amber" delay={0.25} />
              <br />
              <Words text="of signal." delay={0.45} />
              <br />
              <Words text="What goes first?" className="text-soft" delay={0.65} />
            </h1>
          </div>
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.0, duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
            className="pointer-events-auto space-y-5"
          >
            <p className="max-w-md text-[15px] leading-relaxed text-soft">
              Every message is born with a <span className="text-paper">10-second fuse</span>. Retries don't relight it. When the
              signal flickers back, the most important message that can still make it goes first.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Magnetic>
                <button type="button" onClick={() => bus.open()} className="btn-primary">
                  <span className="relative z-10 flex items-center gap-2">
                    <span className={clsx('h-1.5 w-1.5 rounded-full', s.open ? 'bg-ink' : 'animate-pulse bg-ink')} />
                    {s.open ? 'Window open…' : 'Open a window'}
                  </span>
                </button>
              </Magnetic>
              <Magnetic>
                <a href="/?mode=device" className="btn-ghost">Run it on your phone</a>
              </Magnetic>
              <Magnetic>
                <a href="/?mode=hub" className="btn-ghost">Live fleet ↗</a>
              </Magnetic>
            </div>
            <Ticker bus={bus} />
          </motion.div>
        </div>
      </motion.div>

      <a href="#lab" className="scroll-cue absolute bottom-4 left-1/2 z-10 hidden -translate-x-1/2 font-mono text-[10px] uppercase tracking-[0.3em] text-mute md:block">
        scroll
      </a>
    </section>
  );
}

/* ---------- the notch: a status pill that morphs with the radio ---------- */

function Notch({ bus }: { bus: HeroBus }) {
  const s = bus.state;
  const last = s.last && s.last.kind === 'sent' ? MSGS[s.last.idx] : null;
  return (
    <motion.div
      layout
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      className={clsx(
        'notch pointer-events-auto absolute left-1/2 top-4 flex -translate-x-1/2 items-center overflow-hidden rounded-full bg-black font-mono text-[11px]',
        s.open ? 'gap-3 px-4 py-2.5 ring-1 ring-sky/40' : 'gap-2 px-3.5 py-2 ring-1 ring-white/10',
      )}
      onClick={() => bus.open()}
      role="button"
      aria-label="open a signal window"
    >
      <motion.span layout className={clsx('h-2 w-2 shrink-0 rounded-full', s.open ? 'bg-sky shadow-[0_0_10px_#5CC8FF]' : 'bg-amber ember-dot')} />
      {s.open ? (
          <motion.span key="open" initial={{ opacity: 0, filter: 'blur(4px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} className="flex items-center gap-3 whitespace-nowrap">
            <span className="text-sky">window open</span>
            <span className="tabular text-paper">{s.windowLeft.toFixed(1)}s</span>
            {last && (
              <span className="hidden text-soft sm:inline">
                sent <span className={last.pri === 0 ? 'text-amber' : 'text-paper'}>{last.id}</span> {last.label}
              </span>
            )}
          </motion.span>
        ) : (
          <motion.span key="closed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="whitespace-nowrap text-soft">
            no signal · <span className="tabular text-paper">{s.order.length}</span> queued
            <span className="hidden sm:inline"> · next window <span className="tabular">{Math.max(0, s.nextIn).toFixed(1)}s</span></span>
          </motion.span>
        )}
    </motion.div>
  );
}

function Ticker({ bus }: { bus: HeroBus }) {
  const s = bus.state;
  const e = s.last;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line/70 pt-4 font-mono text-[10px] text-mute">
      <span><span className="tabular text-sky">{s.sent}</span> sent</span>
      <span><span className="tabular text-soft">{s.expired}</span> expired (never critical)</span>
      <AnimatePresence mode="wait">
        {e && (
          <motion.span key={`${e.kind}${e.at}`} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="text-soft">
            {e.kind === 'sent' ? '↑ ' : '× '}
            {MSGS[e.idx].id} {MSGS[e.idx].label} {e.kind}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

function Words({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  return (
    <span className={clsx('inline-block', className)}>
      {text.split(' ').map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <motion.span
            className="inline-block"
            initial={{ y: '105%', rotate: 4 }}
            animate={{ y: '0%', rotate: 0 }}
            transition={{ delay: delay + i * 0.08, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          >
            {w}
            {i < text.split(' ').length - 1 ? ' ' : ''}
          </motion.span>
        </span>
      ))}
    </span>
  );
}

class GLBoundary extends Component<{ children: ReactNode }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() { return { err: true }; }
  render() { return this.state.err ? null : this.props.children; }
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
