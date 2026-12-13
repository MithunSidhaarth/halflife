import React from 'react';
import {AbsoluteFill, interpolate} from 'remotion';
import {C, F} from '../theme';
import {Backdrop, CaptionLayer, Cross, Eyebrow, Lock, Tick, Words, clamp, easeInOut, rnd, tween, useF} from '../kit';
import {HL} from './config';

/* ============ H1 · Dallas, 2017 ============ */
const DOTS = Array.from({length: HL.dallas.sirens}).map((_, i) => {
  // a rough city footprint: noisy ellipse, denser near the core
  const a = rnd(`a${i}`) * Math.PI * 2;
  const r = Math.pow(rnd(`r${i}`), 0.7);
  const x = 960 + Math.cos(a) * r * 640 * (1 + 0.15 * Math.sin(a * 3));
  const y = 540 + Math.sin(a) * r * 330 * (1 + 0.12 * Math.cos(a * 2));
  return {x, y};
});
export const H1Dallas: React.FC = () => {
  const f = useF();
  const src = {x: 180, y: 300};
  const wave = interpolate(f, [24, 110], [0, 1900], clamp);
  const lit = DOTS.filter((d) => Math.hypot(d.x - src.x, d.y - src.y) < wave).length;
  return (
    <Backdrop>
      <svg width={1920} height={1080} style={{position: 'absolute'}}>
        {/* radio wave */}
        {[0, 1, 2].map((k) => {
          const rr = wave - k * 90;
          return rr > 0 ? (
            <circle key={k} cx={src.x} cy={src.y} r={rr} fill="none" stroke={C.amber} strokeOpacity={Math.max(0, 0.28 - rr / 7000) * (1 - k * 0.3)} strokeWidth={1.5} />
          ) : null;
        })}
        {DOTS.map((d, i) => {
          const dist = Math.hypot(d.x - src.x, d.y - src.y);
          const on = wave > dist;
          const t = on ? Math.min(1, (wave - dist) / 120) : 0;
          const pulse = on ? 0.6 + 0.4 * Math.sin(f * 0.5 + i) : 0;
          return (
            <g key={i} opacity={tween(f, i * 0.12, i * 0.12 + 10)}>
              {on && <circle cx={d.x} cy={d.y} r={6 + t * 16 * pulse} fill={C.amber} opacity={0.12 * t} />}
              <circle cx={d.x} cy={d.y} r={3.2} fill={on ? C.amber : C.line} />
            </g>
          );
        })}
        <circle cx={src.x} cy={src.y} r={7} fill={C.paper} opacity={tween(f, 14, 22)} />
      </svg>
      <div style={{position: 'absolute', left: src.x + 18, top: src.y - 12, fontFamily: F.mono, fontSize: 18, color: C.paper, opacity: tween(f, 16, 26)}}>spoofed radio signal</div>
      <div style={{position: 'absolute', left: 120, top: 100}}>
        <Eyebrow at={2} color={C.soft}>
          {HL.dallas.date} · {HL.dallas.time} · Dallas, TX
        </Eyebrow>
      </div>
      <div style={{position: 'absolute', right: 120, top: 92, textAlign: 'right'}}>
        <Eyebrow at={6} color={lit ? C.amber : C.dim}>
          Sirens sounding
        </Eyebrow>
        <div style={{fontFamily: F.mono, fontSize: 72, fontWeight: 600, color: C.paper, marginTop: 6, opacity: tween(f, 8, 20)}}>
          {String(lit).padStart(3, '0')}
          <span style={{color: C.dim, fontSize: 34}}> / {HL.dallas.sirens}</span>
        </div>
      </div>
      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 120}}>
        <Words text="All 156 sirens. One replayed signal." at={40} size={56} />
      </CaptionLayer>
    </Backdrop>
  );
};

/* ============ H2 · devices trust whatever arrives ============ */
export const H2Trust: React.FC = () => {
  const f = useF();
  const pk = (at: number, label: string, y: number) => {
    const t = tween(f, at, at + 26, 0, 1, easeInOut);
    const x = interpolate(t, [0, 1], [140, 900]);
    const done = f > at + 26;
    return (
      <div style={{position: 'absolute', left: x, top: y, opacity: done ? 1 - tween(f, at + 26, at + 36) : tween(f, at, at + 6)}}>
        <div style={{fontFamily: F.mono, fontSize: 22, fontWeight: 600, color: C.paper, padding: '12px 20px', borderRadius: 30, border: `1.5px solid ${C.amber}88`, background: C.amber + '18', whiteSpace: 'nowrap'}}>{label}</div>
      </div>
    );
  };
  const acc = (at: number, y: number, label: string) => (
    <div style={{position: 'absolute', left: 1390, top: y, display: 'flex', gap: 12, alignItems: 'center', fontFamily: F.mono, fontSize: 22, color: C.amber, opacity: tween(f, at + 24, at + 32)}}>
      <Tick size={24} color={C.amber} t={tween(f, at + 24, at + 34)} /> {label}
    </div>
  );
  return (
    <Backdrop>
      <div style={{position: 'absolute', left: 1080, top: 330, width: 260, height: 260, borderRadius: 24, border: `1.5px solid ${C.line}`, background: C.panel, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, opacity: tween(f, 0, 12)}}>
        <svg width={70} height={70} viewBox="0 0 24 24" fill="none" stroke={C.soft} strokeWidth={1.4}>
          <path d="M12 3 v3 M5 8 a7 7 0 0 1 14 0 v6 l2 3 H3 l2-3 z M10 20 a2 2 0 0 0 4 0" />
        </svg>
        <div style={{fontFamily: F.mono, fontSize: 18, color: C.soft, letterSpacing: '0.1em'}}>SIREN CONTROLLER</div>
      </div>
      {pk(10, 'SIREN · ON', 380)}
      {pk(44, 'SIREN · ON   (replayed copy)', 500)}
      {acc(10, 382, 'accepted')}
      {acc(44, 502, 'accepted')}
      <div style={{position: 'absolute', left: 1080, top: 640, width: 560, fontFamily: F.mono, fontSize: 19, color: C.dim, lineHeight: 1.7, opacity: tween(f, 70, 84)}}>
        no expiry · no freshness · no key
      </div>
      <CaptionLayer style={{left: 140, top: 160}}>
        <Words text="City devices trust whatever arrives." at={4} size={58} align="left" />
      </CaptionLayer>
    </Backdrop>
  );
};

/* ============ H3 · title with a decay curve ============ */
export const HLWordmark: React.FC<{at: number; size?: number}> = ({at, size = 190}) => {
  const f = useF();
  return (
    <div style={{display: 'flex', fontFamily: F.head, fontWeight: 600, fontSize: size, letterSpacing: '-0.04em', color: C.paper, lineHeight: 1}}>
      {HL.name.split('').map((l, i) => {
        const t = tween(f, at + i * 2, at + i * 2 + 22);
        return (
          <span key={i} style={{display: 'inline-block', overflow: 'hidden', paddingBottom: size * 0.08}}>
            <span style={{display: 'inline-block', transform: `translateY(${(1 - t) * 110}%)`, opacity: t, color: l === '-' ? C.amber : C.paper}}>{l}</span>
          </span>
        );
      })}
    </div>
  );
};
export const Decay: React.FC<{at: number; w?: number; h?: number}> = ({at, w = 900, h = 120}) => {
  const f = useF();
  const t = tween(f, at, at + 50, 0, 1, easeInOut);
  const pts: string[] = [];
  const N = 80;
  for (let i = 0; i <= N * t; i++) {
    const x = (i / N) * w;
    pts.push(`${x},${4 + h * (1 - Math.pow(0.5, (i / N) * 5))}`);
  }
  const last = pts[pts.length - 1]?.split(',').map(Number) ?? [0, 0];
  const fl = 0.7 + 0.3 * Math.sin(f * 1.9);
  return (
    <svg width={w} height={h + 10} style={{overflow: 'visible'}}>
      <line x1={0} y1={h + 4} x2={w} y2={h + 4} stroke={C.line} />
      <polyline points={pts.join(' ')} fill="none" stroke={C.amber} strokeWidth={2.5} />
      {t > 0 && t < 1 && <circle cx={last[0]} cy={last[1]} r={5} fill="#FFF4E0" style={{filter: `drop-shadow(0 0 ${10 * fl}px ${C.amber})`}} />}
    </svg>
  );
};
export const H3Title: React.FC = () => (
  <Backdrop>
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', flexDirection: 'column', gap: 30}}>
      <HLWordmark at={6} />
      <Decay at={24} />
      <Words text={HL.tagline} at={50} size={44} color={C.soft} />
    </AbsoluteFill>
  </Backdrop>
);

/* ============ H4 · the key only exists inside its window ============ */
const HEX = '0123456789abcdef';
const scramble = (n: number, seed: number) => Array.from({length: n}).map((_, i) => HEX[Math.floor(rnd(`${seed}-${i}`) * 16)]).join('');
export const H4Window: React.FC = () => {
  const f = useF();
  const T0 = 20;
  const T1 = 260;
  const now = interpolate(f, [T0, T1], [0, 12], clamp); // seconds
  const x0 = 260;
  const pps = 116;
  const X = (s: number) => x0 + s * pps;
  const sched = 3;
  const born = now >= sched;
  const erased = now >= HL.windowS;
  const plain = 'EVACUATE · ZONE 3';
  const reveal = tween(f, T0 + (sched / 12) * (T1 - T0), T0 + (sched / 12) * (T1 - T0) + 14);
  const shown = born
    ? plain.split('').map((ch, i) => (i / plain.length < reveal ? ch : HEX[Math.floor(rnd(`${Math.floor(f / 2)}-${i}`) * 16)])).join('')
    : scramble(plain.length, Math.floor(f / 2));
  const events = [
    {t: 1.2, label: 'open early', res: 'NO KEY YET', bad: true},
    {t: 9, label: 'replay', res: 'DUPLICATE', bad: true},
    {t: 6, label: '1-bit tamper', res: 'TAG FAIL', bad: true},
    {t: 11.4, label: 'replay', res: 'KEY ERASED', bad: true},
  ];
  return (
    <Backdrop>
      <div style={{position: 'absolute', left: x0, top: 120}}>
        <Eyebrow at={2}>One siren command · its key's life</Eyebrow>
      </div>
      {/* message card */}
      <div style={{position: 'absolute', left: x0, top: 180, display: 'flex', alignItems: 'center', gap: 26, opacity: tween(f, 4, 16)}}>
        <Lock open={born && !erased ? tween(f, T0 + (sched / 12) * (T1 - T0), T0 + (sched / 12) * (T1 - T0) + 10) : 0} size={54} color={erased ? C.dim : born ? C.amber : C.blue} />
        <div
          style={{
            fontFamily: F.mono,
            fontSize: 64,
            fontWeight: 600,
            letterSpacing: '0.04em',
            color: erased ? C.dim : born ? C.amber : C.soft,
            textDecoration: erased ? 'line-through' : undefined,
            textShadow: born && !erased ? `0 0 30px ${C.amber}66` : undefined,
          }}
        >
          {shown}
        </div>
      </div>
      <div style={{position: 'absolute', left: x0 + 80, top: 270, fontFamily: F.mono, fontSize: 20, color: C.soft, opacity: tween(f, 8, 20)}}>
        key{' '}
        <span style={{color: erased ? C.amber : born ? C.paper : C.blue}}>
          {erased ? '00 00 00 00 00 00 00 00 · erased' : born ? `${scramble(16, 77).match(/../g)!.join(' ')} · disclosed` : '·· ·· ·· ·· ·· ·· ·· ·· · not born yet'}
        </span>
      </div>

      {/* timeline */}
      <div style={{position: 'absolute', left: X(0), top: 560, width: 12 * pps, height: 1, background: C.line}} />
      {/* window band */}
      <div style={{position: 'absolute', left: X(sched), top: 470, width: (HL.windowS - sched) * pps, height: 90, borderRadius: 12, background: C.amber + '14', border: `1px solid ${C.amber}55`, opacity: tween(f, 10, 22)}} />
      <div style={{position: 'absolute', left: X(sched) + 14, top: 480, fontFamily: F.mono, fontSize: 18, color: C.amber, opacity: tween(f, 12, 24)}}>key exists</div>
      {Array.from({length: 13}).map((_, i) => (
        <div key={i} style={{position: 'absolute', left: X(i) - 30, top: 574, width: 60, textAlign: 'center', fontFamily: F.mono, fontSize: 17, color: i === sched || i === HL.windowS ? C.amber : C.dim}}>
          {i}s
        </div>
      ))}
      {/* per-second disclosed keys */}
      {Array.from({length: 12}).map((_, i) => {
        const on = now >= i + 1;
        return <div key={i} style={{position: 'absolute', left: X(i) + 6, top: 620, width: pps - 12, height: 10, borderRadius: 5, background: on ? C.blue : C.line, opacity: on ? (i + 1 > HL.windowS ? 0.3 : 0.85) : 0.6}} />;
      })}
      <div style={{position: 'absolute', left: X(0), top: 644, fontFamily: F.mono, fontSize: 17, color: C.soft, opacity: tween(f, 16, 28)}}>hub discloses one key per second · nodes erase keys older than {HL.windowS} s</div>

      {/* attempts */}
      {events.map((e, i) => {
        const at = T0 + (e.t / 12) * (T1 - T0);
        const t = tween(f, at, at + 10);
        return (
          <div key={i} style={{position: 'absolute', left: X(e.t) - 90, top: 720, width: 180, textAlign: 'center', opacity: t, transform: `translateY(${(1 - t) * 12}px)`}}>
            <div style={{width: 2, height: 160 - 0, background: C.amber + '66', position: 'absolute', left: 89, top: -160}} />
            <div style={{fontFamily: F.mono, fontSize: 17, color: C.soft}}>{e.label}</div>
            <div style={{marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: F.mono, fontSize: 19, fontWeight: 600, color: C.amber, border: `1.5px solid ${C.amber}`, borderRadius: 8, padding: '6px 10px'}}>
              <Cross size={16} t={t} /> {e.res}
            </div>
          </div>
        );
      })}
      {/* playhead */}
      <div style={{position: 'absolute', left: X(now) - 1, top: 450, width: 2, height: 190, background: C.paper, opacity: f < T1 + 4 ? 1 : 0}} />
      <div style={{position: 'absolute', left: X(now) - 50, top: 420, width: 100, textAlign: 'center', fontFamily: F.mono, fontSize: 20, fontWeight: 600, color: C.paper, opacity: f < T1 + 4 ? 1 : 0}}>{now.toFixed(1)}s</div>
    </Backdrop>
  );
};

/* ============ H5 · EMBER ============ */
export const H5Ember: React.FC = () => {
  const f = useF();
  const N = 16;
  const cell = 26;
  const flipT = tween(f, 40, 90);
  const stats = [
    ['state', '256-bit'],
    ['key', '128-bit'],
    ['tag', '64-bit'],
    ['overhead', `${HL.overheadBytes} B`],
    ...(HL.usPerPacket ? [['speed', HL.usPerPacket]] : []),
    ...(HL.ramBytes ? [['memory', HL.ramBytes]] : []),
  ];
  return (
    <Backdrop>
      <div style={{position: 'absolute', left: 150, top: 250, width: 720}}>
        <Eyebrow at={2}>Our own lightweight AEAD</Eyebrow>
        <div style={{fontFamily: F.head, fontSize: 150, fontWeight: 600, color: C.paper, letterSpacing: '-0.04em', marginTop: 10, opacity: tween(f, 4, 18)}}>{HL.cipher}</div>
        <div style={{fontFamily: F.body, fontSize: 30, color: C.soft, marginTop: 6, opacity: tween(f, 10, 24)}}>Add · rotate · xor. Designed, measured, then attacked.</div>
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: '14px 40px', marginTop: 36}}>
          {stats.map(([k, v], i) => (
            <div key={k} style={{fontFamily: F.mono, fontSize: 24, opacity: tween(f, 20 + i * 5, 32 + i * 5)}}>
              <span style={{color: C.dim}}>{k} </span>
              <span style={{color: C.paper, fontWeight: 600}}>{v}</span>
            </div>
          ))}
        </div>
        {HL.vsAes && <div style={{fontFamily: F.mono, fontSize: 22, color: C.blue, marginTop: 26, opacity: tween(f, 60, 72)}}>{HL.vsAes}</div>}
      </div>
      {/* 256-bit state: one input bit flipped, avalanche */}
      <div style={{position: 'absolute', right: 170, top: 230, opacity: tween(f, 6, 20)}}>
        <div style={{display: 'grid', gridTemplateColumns: `repeat(${N}, ${cell}px)`, gap: 4}}>
          {Array.from({length: N * N}).map((_, i) => {
            const r = Math.floor(i / N);
            const c = i % N;
            const d = Math.hypot(r - 0, c - 0) / Math.hypot(N, N);
            const flips = rnd(`flip${i}`) > 0.5;
            const on = flips && flipT > d;
            const base = rnd(`b${i}`) > 0.5;
            return <div key={i} style={{width: cell, height: cell, borderRadius: 5, background: on ? C.amber : base ? '#2C333E' : C.panel, boxShadow: on ? `0 0 10px ${C.amber}66` : undefined, border: i === 0 ? `2px solid ${C.paper}` : undefined}} />;
          })}
        </div>
        <div style={{fontFamily: F.mono, fontSize: 18, color: C.soft, marginTop: 18, opacity: tween(f, 40, 52)}}>flip 1 input bit → about half the state flips</div>
      </div>
    </Backdrop>
  );
};

/* ============ H6 · phones are the streetlights ============ */
export const H6Phones: React.FC = () => {
  const f = useF();
  const cols = 20;
  const rows = 5;
  const pw = 62;
  const ph = 110;
  const gx = 22;
  const gy = 28;
  const W = cols * pw + (cols - 1) * gx;
  const left = (1920 - W) / 2;
  const top = 170;
  const wave = interpolate(f, [20, 90], [0, 1400], clamp);
  return (
    <Backdrop>
      {Array.from({length: cols * rows}).map((_, i) => {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const x = left + c * (pw + gx);
        const y = top + r * (ph + gy);
        const d = Math.hypot(x + pw / 2 - 960, y + ph / 2 - 500);
        const t = Math.max(0, Math.min(1, (wave - d) / 160));
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: pw,
              height: ph,
              borderRadius: 12,
              border: `1.5px solid ${t > 0 ? C.amber : C.line}`,
              background: t > 0 ? `rgba(255,159,67,${0.12 + t * 0.55})` : C.panel,
              boxShadow: t > 0 ? `0 0 ${30 * t}px ${C.amber}88` : undefined,
              opacity: tween(f, (r + c) * 0.4, (r + c) * 0.4 + 12),
            }}
          />
        );
      })}
      <div style={{position: 'absolute', left: 0, right: 0, top: 110, textAlign: 'center', fontFamily: F.mono, fontSize: 20, letterSpacing: '0.14em', color: C.amber, opacity: tween(f, 30, 40)}}>
        EVACUATE · ZONE 3 · key disclosed
      </div>
    </Backdrop>
  );
};

/* ============ H7 · close ============ */
export const H7Close: React.FC = () => (
  <Backdrop>
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', flexDirection: 'column', gap: 30}}>
      <HLWordmark at={4} size={170} />
      <Decay at={18} w={760} h={90} />
      <Words text={HL.tagline} at={36} size={40} color={C.paper} />
      <Eyebrow at={60} color={C.dim}>
        {HL.track}
      </Eyebrow>
      {HL.url && (
        <Eyebrow at={68} color={C.blue} style={{textTransform: 'none', letterSpacing: '0.04em', fontSize: 24}}>
          {HL.url}
        </Eyebrow>
      )}
    </AbsoluteFill>
  </Backdrop>
);

/* ============ H5b · built to be broken ============ */
const KP = 'SIREN:ZONE3:EVACUATE:0000000001'.padEnd(32, '.').slice(0, 32);
export const H5Break: React.FC = () => {
  const f = useF();
  const run = tween(f, 24, 70);
  const col = (x: number, title: string, sub: string, broken: boolean) => {
    const done = run >= 1;
    return (
      <div style={{position: 'absolute', left: x, top: 300, width: 760}}>
        <div style={{fontFamily: F.head, fontSize: 56, fontWeight: 600, color: broken ? C.amber : C.blue, letterSpacing: '-0.02em', opacity: tween(f, 4, 16)}}>{title}</div>
        <div style={{fontFamily: F.mono, fontSize: 19, color: C.soft, marginTop: 8, opacity: tween(f, 8, 20)}}>{sub}</div>
        <div style={{marginTop: 34, background: C.ink2, border: `1px solid ${C.line}`, borderRadius: 12, padding: '18px 22px', fontFamily: F.mono, fontSize: 19, lineHeight: 1.8, color: C.soft, opacity: tween(f, 12, 24)}}>
          <div><span style={{color: C.dim}}>known plaintext </span>{KP}</div>
          <div>
            <span style={{color: C.dim}}>recovered key   </span>
            {broken
              ? Array.from({length: 16}).map((_, i) => (i / 16 < run ? HEX[Math.floor(rnd(`k${i}`) * 16)] + HEX[Math.floor(rnd(`j${i}`) * 16)] : '··')).join(' ').slice(0, 47)
              : Array.from({length: 16}).map((_, i) => (i / 16 < run ? '??' : '··')).join(' ').slice(0, 47)}
          </div>
        </div>
        <div style={{marginTop: 26, display: 'inline-flex', alignItems: 'center', gap: 12, fontFamily: F.mono, fontSize: 26, fontWeight: 600, color: broken ? C.amber : C.blue, border: `2px solid ${broken ? C.amber : C.blue}`, borderRadius: 10, padding: '10px 18px', opacity: done ? tween(f, 70, 80) : 0, background: (broken ? C.amber : C.blue) + '14'}}>
          {broken ? <Cross size={26} /> : <Tick size={26} />}
          {broken ? 'KEY RECOVERED' : 'NOTHING RECOVERED'}
        </div>
      </div>
    );
  };
  return (
    <Backdrop>
      <div style={{position: 'absolute', left: 150, top: 140}}>
        <Eyebrow at={0}>The sponsor asked us to design a cipher and break it</Eyebrow>
      </div>
      {col(150, 'EMBER-0', '3 rounds · no tag · nonce = seq', true)}
      {col(1010, 'EMBER-2', 'keyed state · 64-bit tag · header nonce', false)}
      <div style={{position: 'absolute', left: 150, right: 150, bottom: 110, textAlign: 'center'}}>
        <Words text="We broke our own cipher. Then we fixed it." at={60} size={52} highlight={{broke: C.amber, fixed: C.blue}} />
      </div>
    </Backdrop>
  );
};

/* ============ H8 · hidden tests checklist ============ */
const ROWS: [string, string, string][] = [
  ['Scheduler', 'priority · never early · 10 s life · priority vs schedule · capacity', '5 / 5'],
  ['Link', 'discovery · framing · retransmit · unreachable · reconnect · duplicate', 'T1–T6'],
  ['Cipher', 'EMBER-0 broken by one known plaintext · EMBER-2 holds', 'broken + fixed'],
  ['Attacks', 'replay → DUPLICATE · late → KEY ERASED · tamper → TAG FAIL · rogue → evicted', '4 / 4'],
  ['Quorum', '3 of 5 guardian phones approve · Shamir over GF(256) · hub erases the key', '3 / 5'],
  ['Tests', '58 unit tests · 16 of 17 judge-console tests pass automatically', '+ T4 on a real phone'],
];
export const H8Checklist: React.FC = () => {
  const f = useF();
  return (
    <Backdrop>
      <div style={{position: 'absolute', left: 190, top: 210}}>
        <Eyebrow at={0}>Every hidden test, live on stage</Eyebrow>
      </div>
      <div style={{position: 'absolute', left: 190, right: 190, top: 290}}>
        {ROWS.map(([k, d, r], i) => {
          const t = tween(f, 8 + i * 9, 20 + i * 9);
          return (
            <div key={k} style={{display: 'flex', alignItems: 'center', gap: 28, padding: '18px 0', borderTop: `1px solid ${C.line}`, opacity: t, transform: `translateX(${(1 - t) * -20}px)`}}>
              <div style={{width: 40}}>
                <Tick size={34} t={tween(f, 14 + i * 9, 26 + i * 9)} />
              </div>
              <div style={{width: 230, fontFamily: F.head, fontSize: 38, fontWeight: 600, color: C.paper}}>{k}</div>
              <div style={{flex: 1, fontFamily: F.mono, fontSize: 21, color: C.soft}}>{d}</div>
              <div style={{fontFamily: F.mono, fontSize: 22, fontWeight: 600, color: C.blue, textAlign: 'right', whiteSpace: 'nowrap'}}>{r}</div>
            </div>
          );
        })}
      </div>
    </Backdrop>
  );
};
