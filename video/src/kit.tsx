import React, {createContext, useContext} from 'react';
import {
  AbsoluteFill,
  Easing,
  continueRender,
  delayRender,
  interpolate,
  random,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {C, F} from './theme';

export const ease = Easing.bezier(0.16, 1, 0.3, 1); // expo-out feel
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);

export const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
export const tween = (f: number, a: number, b: number, from = 0, to = 1, e = ease) =>
  interpolate(f, [a, b], [from, to], {...clamp, easing: e});

/* ---------- time remap (for the short cut) ---------- */
export const TimeCtx = createContext<{rate: number; offset: number; short: boolean; map?: [number[], number[]]}>({rate: 1, offset: 0, short: false});
export const useF = () => {
  const f = useCurrentFrame();
  const c = useContext(TimeCtx);
  if (c.map) return interpolate(f, c.map[0], c.map[1], {extrapolateLeft: 'clamp', extrapolateRight: 'extend'});
  return c.offset + f * c.rate;
};
export const CaptionLayer: React.FC<{style?: React.CSSProperties; children: React.ReactNode}> = ({style, children}) => {
  const c = useContext(TimeCtx);
  if (c.short) return null;
  return <AbsoluteFill style={style}>{children}</AbsoluteFill>;
};

/* ---------- fonts ---------- */
const handle = typeof window !== 'undefined' ? delayRender('fonts') : 0;
if (typeof window !== 'undefined') {
  const faces = [500, 600, 700].map(
    (w) =>
      new FontFace('Space Grotesk', `url(${staticFile(`space-grotesk-latin-${w}-normal.woff2`)})`, {
        weight: String(w),
      })
  );
  Promise.all(faces.map((f) => f.load()))
    .then((loaded) => {
      loaded.forEach((f) => document.fonts.add(f));
      return Promise.all([
        document.fonts.load('500 20px Inter'),
        document.fonts.load('600 20px Inter'),
        document.fonts.load('400 20px "JetBrains Mono"'),
        document.fonts.load('600 20px "JetBrains Mono"'),
      ]);
    })
    .then(() => continueRender(handle))
    .catch(() => continueRender(handle));
}

/* ---------- backdrop: ink, faint grid, vignette, grain ---------- */
export const Backdrop: React.FC<{grid?: boolean; children?: React.ReactNode}> = ({grid = true, children}) => {
  const frame = useF();
  return (
    <AbsoluteFill style={{background: C.ink, overflow: 'hidden'}}>
      {grid && (
        <AbsoluteFill
          style={{
            backgroundImage: `linear-gradient(${C.line}33 1px, transparent 1px), linear-gradient(90deg, ${C.line}33 1px, transparent 1px)`,
            backgroundSize: '80px 80px',
            backgroundPosition: 'center center',
            maskImage: 'radial-gradient(ellipse 70% 60% at 50% 50%, black 30%, transparent 100%)',
          }}
        />
      )}
      {children}
      <AbsoluteFill
        style={{
          background: 'radial-gradient(ellipse 85% 75% at 50% 50%, transparent 55%, rgba(0,0,0,0.55) 100%)',
          pointerEvents: 'none',
        }}
      />
      <Grain seed={Math.floor(frame) % 6} />
    </AbsoluteFill>
  );
};

const Grain: React.FC<{seed: number}> = ({seed}) => (
  <AbsoluteFill style={{opacity: 0.06, mixBlendMode: 'overlay', pointerEvents: 'none'}}>
    <svg width="100%" height="100%">
      <filter id={`g${seed}`}>
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed} stitchTiles="stitch" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#g${seed})`} />
    </svg>
  </AbsoluteFill>
);

/* ---------- scene envelope: soft fade + slight focus pull ---------- */
export const Scene: React.FC<{dur: number; children: React.ReactNode; inF?: number; outF?: number}> = ({
  dur,
  children,
  inF = 12,
  outF = 12,
}) => {
  const f = useF();
  const o = Math.min(tween(f, 0, inF), 1 - tween(f, dur - outF, dur, 0, 1, easeInOut));
  const blur = (1 - o) * 10;
  const sc = interpolate(f, [0, dur], [1.0, 1.025]);
  return (
    <AbsoluteFill style={{opacity: o, filter: blur > 0.2 ? `blur(${blur}px)` : undefined, transform: `scale(${sc})`}}>
      {children}
    </AbsoluteFill>
  );
};

/* ---------- kinetic words: rise + unblur, staggered ---------- */
export const Words: React.FC<{
  text: string;
  at: number;
  until?: number;
  size?: number;
  weight?: number;
  color?: string;
  font?: string;
  stagger?: number;
  align?: 'left' | 'center';
  highlight?: Record<string, string>;
  style?: React.CSSProperties;
}> = ({text, at, until, size = 64, weight = 500, color = C.paper, font = F.head, stagger = 2.5, align = 'center', highlight = {}, style}) => {
  const f = useF();
  const words = text.split(' ');
  const out = until ? tween(f, until - 10, until, 0, 1, easeInOut) : 0;
  return (
    <div
      style={{
        fontFamily: font,
        fontSize: size,
        fontWeight: weight,
        color,
        letterSpacing: size > 50 ? '-0.025em' : '-0.01em',
        lineHeight: 1.08,
        textAlign: align,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: align === 'center' ? 'center' : 'flex-start',
        gap: `0 ${size * 0.26}px`,
        opacity: 1 - out,
        filter: out > 0 ? `blur(${out * 8}px)` : undefined,
        ...style,
      }}
    >
      {words.map((w, i) => {
        const t = tween(f, at + i * stagger, at + i * stagger + 18);
        const key = w.replace(/[.,]/g, '');
        return (
          <span key={i} style={{display: 'inline-block', overflow: 'hidden', paddingBottom: size * 0.12}}>
            <span
              style={{
                display: 'inline-block',
                transform: `translateY(${(1 - t) * 105}%)`,
                opacity: t,
                filter: `blur(${(1 - t) * 6}px)`,
                color: highlight[key] ?? color,
              }}
            >
              {w}
            </span>
          </span>
        );
      })}
    </div>
  );
};

/* ---------- small mono label ---------- */
export const Eyebrow: React.FC<{children: React.ReactNode; color?: string; at?: number; style?: React.CSSProperties}> = ({
  children,
  color = C.soft,
  at = 0,
  style,
}) => {
  const f = useF();
  const t = tween(f, at, at + 16);
  return (
    <div
      style={{
        fontFamily: F.mono,
        fontSize: 20,
        letterSpacing: '0.14em',
        textTransform: 'uppercase',
        color,
        opacity: t,
        transform: `translateY(${(1 - t) * 10}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/* ---------- fuse capsule ---------- */
export const Capsule: React.FC<{
  w: number;
  h?: number;
  life: number; // 1 → 0 remaining
  label?: string;
  sub?: string;
  tone?: 'amber' | 'blue' | 'grey';
  dead?: boolean;
  glow?: number;
  style?: React.CSSProperties;
}> = ({w, h = 64, life, label, sub, tone = 'grey', dead, glow = 0, style}) => {
  const frame = useF();
  const col = tone === 'amber' ? C.amber : tone === 'blue' ? C.blue : C.soft;
  const fillCol = tone === 'grey' ? '#2C333E' : col;
  const L = Math.max(0, Math.min(1, life));
  const flicker = 0.75 + 0.25 * Math.sin(frame * 1.7) * Math.sin(frame * 0.63);
  return (
    <div
      style={{
        position: 'relative',
        width: w,
        height: h,
        borderRadius: h / 2,
        background: C.panel,
        border: `1.5px solid ${dead ? C.line : tone === 'grey' ? C.line : col + '88'}`,
        overflow: 'hidden',
        boxShadow: glow > 0 ? `0 0 ${40 * glow}px ${col}${Math.round(glow * 80).toString(16).padStart(2, '0')}` : undefined,
        ...style,
      }}
    >
      {/* burning fill */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: `${L * 100}%`,
          background: dead
            ? 'transparent'
            : `linear-gradient(90deg, ${fillCol}${tone === 'grey' ? 'cc' : '40'} 0%, ${fillCol}${tone === 'grey' ? 'ff' : '70'} 100%)`,
        }}
      />
      {/* ember tip */}
      {!dead && L > 0.002 && L < 0.999 && (
        <div
          style={{
            position: 'absolute',
            left: `calc(${L * 100}% - 3px)`,
            top: 0,
            bottom: 0,
            width: tone === 'grey' ? 2 : 6,
            background: tone === 'grey' ? C.amber : '#FFF4E0',
            boxShadow: tone === 'grey' ? `0 0 ${8 * flicker}px ${1 * flicker}px ${C.amber}` : `0 0 ${14 * flicker}px ${4 * flicker}px ${tone === 'blue' ? C.blue : C.amber}`,
            opacity: tone === 'grey' ? 0.55 : 0.9,
          }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: `0 ${h * 0.42}px`,
          fontFamily: F.mono,
          fontSize: h * 0.3,
          fontWeight: 600,
          letterSpacing: '0.04em',
          color: dead ? C.dim : C.paper,
          textDecoration: dead ? 'line-through' : undefined,
          whiteSpace: 'nowrap',
        }}
      >
        <span>{label}</span>
        {sub && <span style={{color: dead ? C.dim : C.soft, fontWeight: 400}}>{sub}</span>}
      </div>
    </div>
  );
};

/* ---------- padlock ---------- */
export const Lock: React.FC<{open: number; size?: number; color?: string}> = ({open, size = 48, color = C.blue}) => (
  <svg width={size} height={size * 1.15} viewBox="0 0 40 46" style={{overflow: 'visible'}}>
    <g transform={`translate(0 ${-open * 7}) `}>
      <path
        d="M11 20 V13 a9 9 0 0 1 18 0 V20"
        fill="none"
        stroke={color}
        strokeWidth={3.5}
        strokeLinecap="round"
        transform={open > 0 ? `rotate(${open * -28} 11 20)` : undefined}
      />
    </g>
    <rect x={5} y={20} width={30} height={23} rx={5} fill={color + '22'} stroke={color} strokeWidth={3} />
    <circle cx={20} cy={30} r={3} fill={color} />
    <rect x={18.8} y={31} width={2.4} height={6} rx={1.2} fill={color} />
  </svg>
);

/* ---------- signal bars ---------- */
export const Bars: React.FC<{level: number; size?: number; color?: string}> = ({level, size = 60, color = C.paper}) => (
  <div style={{display: 'flex', alignItems: 'flex-end', gap: size * 0.1, height: size}}>
    {[0, 1, 2, 3].map((i) => (
      <div
        key={i}
        style={{
          width: size * 0.16,
          height: size * (0.3 + i * 0.233),
          borderRadius: 3,
          background: level > i ? color : C.line,
          boxShadow: level > i ? `0 0 12px ${color}66` : undefined,
        }}
      />
    ))}
  </div>
);

/* deterministic helpers */
export const rnd = (seed: string | number) => random(seed);

export const useW = () => useVideoConfig().width;

export const Tick: React.FC<{size?: number; color?: string; t?: number}> = ({size = 28, color = C.blue, t = 1}) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path
      d="M4 12.5 L9.5 18 L20 6.5"
      fill="none"
      stroke={color}
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={30}
      strokeDashoffset={30 * (1 - t)}
    />
  </svg>
);

export const Cross: React.FC<{size?: number; color?: string; t?: number}> = ({size = 28, color = C.amber, t = 1}) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path d="M6 6 L18 18 M18 6 L6 18" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeDasharray={34} strokeDashoffset={34 * (1 - t)} />
  </svg>
);
