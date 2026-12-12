import { motion, useMotionValue, useSpring } from 'framer-motion';
import { useEffect, useRef, type ReactNode } from 'react';

const fine = () => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

/** Pulls its child toward the cursor a little, springs back on leave. */
export function Magnetic({ children, strength = 0.3 }: { children: ReactNode; strength?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(useMotionValue(0), { stiffness: 300, damping: 20, mass: 0.5 });
  const y = useSpring(useMotionValue(0), { stiffness: 300, damping: 20, mass: 0.5 });
  return (
    <motion.div
      ref={ref}
      style={{ x, y }}
      className="inline-block"
      onPointerMove={(e) => {
        if (!fine() || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * strength);
        y.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}
    >
      {children}
    </motion.div>
  );
}

/** Fades and lifts content in as it scrolls into view. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 28, filter: 'blur(6px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '-8% 0px' }}
      transition={{ delay, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** A soft ember cursor that swells over anything clickable. Desktop only. */
export function Cursor() {
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 500, damping: 40, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 500, damping: 40, mass: 0.4 });
  const scale = useSpring(1, { stiffness: 400, damping: 28 });
  useEffect(() => {
    if (!fine()) return;
    const move = (e: PointerEvent) => {
      x.set(e.clientX); y.set(e.clientY);
      const el = e.target as HTMLElement;
      scale.set(el.closest('a,button,[role=button],input,canvas') ? 2.4 : 1);
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [x, y, scale]);
  if (!fine()) return null;
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[90] h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber mix-blend-difference"
      style={{ x: sx, y: sy, scale }}
    />
  );
}

/** Spotlight that follows the pointer inside a card. */
export function Spotlight({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className={`spot ${className ?? ''}`}
      onPointerMove={(e) => {
        const r = ref.current!.getBoundingClientRect();
        ref.current!.style.setProperty('--mx', `${e.clientX - r.left}px`);
        ref.current!.style.setProperty('--my', `${e.clientY - r.top}px`);
      }}
    >
      {children}
    </div>
  );
}

const TAPE = ['every message knows its deadline', 'priority first', 'formation time breaks ties', '10 s lifetime · retries never relight', 'scheduled broadcasts never go early', 'unicast + broadcast', 'full queue? it tells you what it dropped and why', '1M fuzzed events · 0 violations'];

/** Slow tape of the rules, between the hero and the lab. */
export function Marquee() {
  const row = [...TAPE, ...TAPE];
  return (
    <div className="-mx-5 overflow-hidden border-y border-line bg-panel/40 py-3 md:-mx-10" aria-hidden>
      <div className="marquee flex w-max gap-10 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.18em] text-soft">
        {row.map((t, i) => (
          <span key={i} className="flex items-center gap-10">
            {t}
            <span className="h-1 w-6 rounded-full bg-amber/70" />
          </span>
        ))}
      </div>
    </div>
  );
}
