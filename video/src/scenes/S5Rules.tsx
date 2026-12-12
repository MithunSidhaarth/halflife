import React, {useContext} from 'react';
import {AbsoluteFill, Sequence, interpolate, useCurrentFrame} from 'remotion';
import {C, F} from '../theme';
import {Backdrop, Capsule, Cross, Eyebrow, Lock, Scene, Words, clamp, easeInOut, rnd, tween, useF, CaptionLayer, TimeCtx} from '../kit';

export const RULE_DUR = 180;

const Side: React.FC<{n: number; title: string; body: string; spec: string}> = ({n, title, body, spec}) => {
  const f = useF();
  return (
    <div style={{position: 'absolute', left: 150, top: 360, width: 600}}>
      <Eyebrow at={2}>
        {useContext(TimeCtx).short ? 'Rule' : `Rule ${String(n).padStart(2, '0')} / 04`}
      </Eyebrow>
      <div style={{marginTop: 22}}>
        <Words text={title} at={6} size={72} weight={600} align="left" />
      </div>
      <div style={{marginTop: 26}}>
        <Words text={body} at={16} size={30} weight={400} font={F.body} color={C.soft} align="left" stagger={1} style={{lineHeight: 1.35}} />
      </div>
      <div
        style={{
          marginTop: 36,
          fontFamily: F.mono,
          fontSize: 19,
          color: C.paper,
          background: C.panel,
          border: `1px solid ${C.line}`,
          borderRadius: 10,
          padding: '14px 18px',
          opacity: tween(f, 30, 46),
          transform: `translateY(${(1 - tween(f, 30, 46)) * 12}px)`,
        }}
      >
        {spec}
      </div>
    </div>
  );
};

/* ---------------- 01 FUSE ---------------- */
const Fuse: React.FC = () => {
  const f = useF();
  const x0 = 880;
  const pps = 64; // px per second
  const now = interpolate(f, [24, 160], [0, 10.6], clamp);
  const X = (t: number) => x0 + t * pps;
  const y = 560;
  const retries = [3, 6.5];
  const expired = now >= 10;
  const ghost = tween(f, 24 + (3 / 10.6) * 136, 24 + (3 / 10.6) * 136 + 14);
  return (
    <>
      <Side
        n={1}
        title="The fuse"
        body="Every message is born with 10 seconds to live. A retry moves the next attempt. It never buys more time."
        spec="deadline = formed + 10 s   // set once, never reset"
      />
      {/* axis */}
      <div style={{position: 'absolute', left: x0, top: y + 110, width: 14 * pps, height: 1, background: C.line}} />
      {Array.from({length: 15}).map((_, i) => (
        <div key={i} style={{position: 'absolute', left: X(i) - 20, top: y + 122, width: 40, textAlign: 'center', fontFamily: F.mono, fontSize: 16, color: i === 10 ? C.amber : C.dim}}>
          {i}s
        </div>
      ))}
      {/* deadline wall */}
      <div style={{position: 'absolute', left: X(10) - 1, top: y - 90, width: 2, height: 210, background: C.amber, boxShadow: `0 0 14px ${C.amber}` , opacity: tween(f, 10, 24)}} />
      <div style={{position: 'absolute', left: X(10) + 12, top: y - 92, fontFamily: F.mono, fontSize: 17, color: C.amber, opacity: tween(f, 10, 24)}}>deadline · fixed</div>

      {/* naive reset ghost */}
      <div
        style={{
          position: 'absolute',
          left: X(3),
          top: y + 54,
          width: 10 * pps * ghost,
          height: 30,
          borderRadius: 15,
          border: `1.5px dashed ${C.dim}`,
          opacity: ghost * 0.9,
        }}
      />
      <div style={{position: 'absolute', left: X(3), top: y + 160, display: 'flex', alignItems: 'center', gap: 8, opacity: tween(f, 80, 96), fontFamily: F.mono, fontSize: 17, color: C.dim}}>
        <Cross size={22} t={tween(f, 80, 96)} /> naive retry resets the clock
      </div>

      {/* the message bar: burnt part + live part */}
      <div style={{position: 'absolute', left: X(0), top: y, width: 10 * pps, height: 40, borderRadius: 20, background: C.panel, border: `1.5px solid ${C.amber}66`, overflow: 'hidden', opacity: tween(f, 6, 20)}}>
        <div style={{position: 'absolute', left: Math.min(10, now) * pps, right: 0, top: 0, bottom: 0, background: expired ? 'transparent' : `linear-gradient(90deg, ${C.amber}cc, ${C.amber}55)`}} />
      </div>
      {/* playhead */}
      <div style={{position: 'absolute', left: X(now) - 1, top: y - 40, width: 2, height: 128, background: C.paper, opacity: tween(f, 20, 28)}} />
      <div style={{position: 'absolute', left: X(now) - 60, top: y - 72, width: 120, textAlign: 'center', fontFamily: F.mono, fontSize: 20, fontWeight: 600, color: C.paper, opacity: tween(f, 20, 28)}}>
        {now.toFixed(1)}s
      </div>
      {retries.map((r, i) => {
        const on = now >= r;
        const t = tween(f, 24 + (r / 10.6) * 136, 24 + (r / 10.6) * 136 + 10);
        return (
          <div key={i} style={{position: 'absolute', left: X(r) - 7, top: y + 13, opacity: on ? 1 : 0}}>
            <div style={{width: 14, height: 14, borderRadius: 7, background: C.ink, border: `2px solid ${C.paper}`, transform: `scale(${0.5 + t * 0.5})`}} />
            <div style={{position: 'absolute', top: -50, left: -40, width: 100, textAlign: 'center', fontFamily: F.mono, fontSize: 16, color: C.soft}}>retry {i + 1}</div>
          </div>
        );
      })}
      <div style={{position: 'absolute', left: X(10) + 12, top: y + 6, fontFamily: F.mono, fontSize: 18, color: C.amber, opacity: expired ? tween(f, 152, 164) : 0}}>
        expired · logged
      </div>
    </>
  );
};

/* ---------------- 02 LOCK ---------------- */
const fmt = (ms: number) => {
  const base = 1 * 3600000 + 59 * 60000 + 57000 + ms;
  const h = Math.floor(base / 3600000);
  const m = Math.floor((base % 3600000) / 60000);
  const sec = (base % 60000) / 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${sec.toFixed(3).padStart(6, '0')}`;
};
const LockRule: React.FC = () => {
  const f = useF();
  const ms = interpolate(f, [20, 116], [0, 3000], clamp);
  const at2 = f >= 116;
  const open = tween(f, 116, 130);
  const go = tween(f, 132, 160, 0, 1, easeInOut);
  const polls = [44, 68, 92, 108];
  const pollMs = (pf: number) => interpolate(pf, [20, 116], [0, 3000], clamp);
  const cx = 900;
  return (
    <>
      <Side
        n={2}
        title="The lock"
        body="A scheduled broadcast stays locked until its time. Asked early, the answer is always no."
        spec="eligible ⇔ now ≥ scheduled_at && now < deadline"
      />
      <div style={{position: 'absolute', left: cx, top: 330, fontFamily: F.mono, fontSize: 84, fontWeight: 600, color: at2 ? C.blue : C.paper, letterSpacing: '-0.02em', opacity: tween(f, 4, 16)}}>
        {fmt(ms)}
      </div>
      <div style={{position: 'absolute', left: cx, top: 480, display: 'flex', alignItems: 'center', gap: 24, transform: `translateX(${go * 700}px)`, opacity: 1 - go * 0.9}}>
        <Lock open={open} size={56} />
        <Capsule w={600} h={72} life={1} tone="blue" glow={open * 0.8} label="FIRMWARE NOTICE → ALL" sub="at 02:00:00" />
      </div>
      <div style={{position: 'absolute', left: cx, top: 620, width: 860, fontFamily: F.mono, fontSize: 20, lineHeight: 1.9}}>
        {polls.map((p, i) => (
          <div key={i} style={{opacity: tween(f, p, p + 8), color: C.dim}}>
            {fmt(pollMs(p))}  pick() → broadcast <span style={{color: C.amber}}>not eligible</span> · too early
          </div>
        ))}
        <div style={{opacity: tween(f, 120, 128), color: C.paper}}>
          {fmt(3000)}  pick() → broadcast <span style={{color: C.blue}}>sent to all nodes</span>
        </div>
      </div>
    </>
  );
};

/* ---------------- 03 RANK ---------------- */
type M = {id: number; p: number; dl: number; label: string};
const MS: Record<string, M> = {
  A: {id: 12, p: 3, dl: 4.1, label: 'LVL'},
  B: {id: 9, p: 7, dl: 6.0, label: 'FLOOD ALARM'},
  C: {id: 15, p: 3, dl: 2.7, label: 'HUM'},
  D: {id: 4, p: 1, dl: 8.2, label: 'TEMP'},
  E: {id: 11, p: 3, dl: 2.7, label: 'BATT'},
};
const ORDERS = [
  ['A', 'D', 'C', 'B', 'E'],
  ['B', 'A', 'C', 'E', 'D'],
  ['B', 'C', 'E', 'A', 'D'],
  ['B', 'E', 'C', 'A', 'D'],
];
const STEPS = [30, 74, 118];
const KEYS = ['priority ↓', 'deadline ↑', 'id ↑'];
const Rank: React.FC = () => {
  const f = useF();
  const rowH = 82;
  const top = 380;
  const left = 880;
  const pos = (k: string) => {
    let y = ORDERS[0].indexOf(k);
    STEPS.forEach((s, i) => {
      const t = tween(f, s, s + 24, 0, 1, easeInOut);
      y = y + (ORDERS[i + 1].indexOf(k) - ORDERS[i].indexOf(k)) * t;
    });
    return y;
  };
  const activeKey = STEPS.reduce((a, s, i) => (f >= s ? i : a), -1);
  return (
    <>
      <Side
        n={3}
        title="The ranking"
        body="Among messages that are allowed to go: highest priority first, then the nearest deadline, then the oldest, then the id. No ties, no randomness."
        spec="key = (−priority, deadline, formed_at, id)"
      />
      <div style={{position: 'absolute', left, top: 290, display: 'flex', gap: 14}}>
        {KEYS.map((k, i) => (
          <div
            key={k}
            style={{
              fontFamily: F.mono,
              fontSize: 19,
              padding: '8px 14px',
              borderRadius: 8,
              border: `1px solid ${i === activeKey ? C.blue : C.line}`,
              color: i === activeKey ? C.blue : i < activeKey ? C.soft : C.dim,
              background: i === activeKey ? C.blue + '14' : 'transparent',
              opacity: tween(f, 6 + i * 3, 18 + i * 3),
            }}
          >
            {i + 1}. {k}
          </div>
        ))}
      </div>
      {Object.entries(MS).map(([k, m]) => {
        const y = top + pos(k) * rowH;
        const first = k === 'B';
        return (
          <div key={k} style={{position: 'absolute', left, top: y, display: 'flex', alignItems: 'center', gap: 18, opacity: tween(f, 4, 18)}}>
            <Capsule w={420} h={60} life={1 - m.dl / 12} tone={first ? 'amber' : 'grey'} glow={first ? tween(f, 30, 54) * 0.6 : 0} label={m.label} sub={`P${m.p}`} />
            <div style={{fontFamily: F.mono, fontSize: 18, color: C.soft, width: 280}}>
              deadline {m.dl.toFixed(1)}s · id {m.id}
            </div>
          </div>
        );
      })}
      {/* scheduled high-priority: waits outside */}
      <div style={{position: 'absolute', left: left + 760, top: top + 10, width: 260, opacity: tween(f, 40, 56)}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
          <Lock open={0} size={26} />
          <Capsule w={200} h={52} life={1} tone="blue" label="FW" sub="P7" />
        </div>
        <div style={{fontFamily: F.mono, fontSize: 16, color: C.soft, marginTop: 14, lineHeight: 1.5}}>
          P7 but scheduled.
          <br />
          Not eligible yet,
          <br />
          so P1 goes before it.
        </div>
      </div>
    </>
  );
};

/* ---------------- 04 CAPACITY ---------------- */
const SLOTS = [
  {p: 6, dl: 7.1},
  {p: 5, dl: 5.2},
  {p: 3, dl: 9.0},
  {p: 3, dl: 4.4},
  {p: 2, dl: 6.3},
  {p: 1, dl: 8.8},
  {p: 1, dl: 3.9},
  {p: 0, dl: 1.2}, // evicted: lowest priority, nearest deadline
];
const Capacity: React.FC = () => {
  const f = useF();
  const left = 880;
  const top = 420;
  const sw = 110;
  const gap = 12;
  const drop = tween(f, 24, 48);
  const full = f > 44 && f < 90;
  const boom = tween(f, 86, 120);
  const slideIn = tween(f, 112, 140, 0, 1, easeInOut);
  const victim = SLOTS.length - 1;
  return (
    <>
      <Side
        n={4}
        title="The overflow"
        body="When the queue is full, expired messages go first. Then the lowest-ranked one makes room, or the newcomer is refused if it ranks lowest. Every drop is logged with its reason."
        spec="full → purge expired → evict lowest | reject"
      />
      <div style={{position: 'absolute', left, top: top - 56, fontFamily: F.mono, fontSize: 18, color: full ? C.amber : C.soft, opacity: tween(f, 4, 14)}}>
        queue {f > 120 ? '8/8 · admitted' : '8/8 · full'}
      </div>
      {SLOTS.map((m, i) => {
        const x = left + i * (sw + gap);
        if (i === victim && boom > 0) {
          return (
            <div key={i}>
              {Array.from({length: 18}).map((_, j) => {
                const ang = rnd(`a${j}`) * Math.PI * 2;
                const d = 40 + rnd(`d${j}`) * 140;
                const fx = x + (j % 6) * (sw / 6) + Math.cos(ang) * d * boom;
                const fy = top + Math.floor(j / 6) * 18 + Math.sin(ang) * d * boom + boom * boom * 80;
                return (
                  <div key={j} style={{position: 'absolute', left: fx, top: fy, width: sw / 6, height: 18, background: j % 3 === 0 ? C.amber : '#3A414D', opacity: 1 - boom, transform: `rotate(${rnd(`r${j}`) * 360 * boom}deg)`, borderRadius: 2}} />
                );
              })}
            </div>
          );
        }
        return (
          <div key={i} style={{position: 'absolute', left: x, top, opacity: tween(f, i * 2, i * 2 + 12)}}>
            <div style={{width: sw, height: 56, borderRadius: 12, background: C.panel, border: `1.5px solid ${i === victim && f > 60 ? C.amber : C.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', fontFamily: F.mono}}>
              <div style={{fontSize: 20, fontWeight: 600, color: C.paper}}>P{m.p}</div>
            </div>
            <div style={{fontFamily: F.mono, fontSize: 15, color: C.dim, textAlign: 'center', marginTop: 8}}>{m.dl.toFixed(1)}s</div>
          </div>
        );
      })}
      {/* newcomer */}
      <div
        style={{
          position: 'absolute',
          left: left + victim * (sw + gap),
          top: interpolate(drop, [0, 1], [top - 220, top - 120]) + slideIn * 120,
          opacity: drop,
        }}
      >
        <div style={{width: sw, height: 56, borderRadius: 12, background: C.blue + '22', border: `1.5px solid ${C.blue}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: F.mono, fontSize: 20, fontWeight: 600, color: C.paper}}>
          P5
        </div>
        <div style={{fontFamily: F.mono, fontSize: 15, color: C.blue, textAlign: 'center', marginTop: 8, opacity: 1 - slideIn}}>new</div>
      </div>
      {/* log */}
      <div style={{position: 'absolute', left, top: 610, width: 960, background: C.ink2, border: `1px solid ${C.line}`, borderRadius: 12, padding: '18px 22px', fontFamily: F.mono, fontSize: 19, lineHeight: 1.8, color: C.soft, opacity: tween(f, 40, 52)}}>
        {[
          [52, <>enqueue 0x40 p5 → <span style={{color: C.amber}}>queue full</span></>],
          [66, <>purge expired → none</>],
          [82, <>evict 0x1F p0 dl 1.2s · <span style={{color: C.amber}}>reason: capacity, lowest rank</span></>],
          [126, <>admit 0x40 p5 · <span style={{color: C.blue}}>ok</span></>],
        ].map(([at, line], i) => (
          <div key={i} style={{opacity: tween(f, at as number, (at as number) + 8)}}>
            <span style={{color: C.dim}}>{String(i + 1).padStart(2, '0')}  </span>
            {line as React.ReactNode}
          </div>
        ))}
      </div>
    </>
  );
};

// 40–64 s
const RULES = [Fuse, LockRule, Rank, Capacity];
export const S5Rules: React.FC = () => {
  const F_ = useF();
  const ctx = useContext(TimeCtx);
  const idx = Math.min(RULES.length - 1, Math.max(0, Math.floor(F_ / RULE_DUR)));
  const R = RULES[idx];
  return (
    <Backdrop>
      <TimeCtx.Provider key={idx} value={{...ctx, offset: ctx.offset - idx * RULE_DUR}}>
        <Scene dur={RULE_DUR} inF={10} outF={10}>
          <AbsoluteFill>
            <R />
          </AbsoluteFill>
        </Scene>
      </TimeCtx.Provider>
    </Backdrop>
  );
};

// standalone rule scenes for the short cut
const solo = (R: React.FC): React.FC => () => (
  <Backdrop>
    <R />
  </Backdrop>
);
export const RuleFuse = solo(Fuse);
export const RuleLock = solo(LockRule);
export const RuleRank = solo(Rank);
export const RuleCap = solo(Capacity);
