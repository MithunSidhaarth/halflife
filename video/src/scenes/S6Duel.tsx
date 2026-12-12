import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {C, F} from '../theme';
import {Backdrop, Cross, Eyebrow, Tick, Words, clamp, tween} from '../kit';
import {BRAND, STORY} from '../config';
import {telemetryLabel} from './S2Queue';

type Blk = {a: number; b: number; label: string; tone: 'grey' | 'amber' | 'blue'; cut?: boolean};

const fifo: Blk[] = Array.from({length: 13}).map((_, i) => {
  const a = i * 240;
  return {a, b: Math.min(3000, a + 240), label: telemetryLabel(i)[0], tone: 'grey', cut: a + 240 > 3000};
});
const lc: Blk[] = [
  {a: 0, b: STORY.lastcallAlarmMs, label: 'ALARM', tone: 'amber'},
  {a: 180, b: 420, label: 'LVL ↑', tone: 'amber'},
  {a: 420, b: 660, label: 'GATE', tone: 'amber'},
  ...Array.from({length: 9}).map((_, i) => ({a: 660 + i * 240, b: 900 + i * 240, label: telemetryLabel(i + 3)[0], tone: 'grey' as const})),
];

const P0 = 40;
const P1 = 280;

const Lane: React.FC<{name: string; blocks: Blk[]; y: number; win: boolean; accent: string}> = ({name, blocks, y, win, accent}) => {
  const f = useCurrentFrame();
  const ms = interpolate(f, [P0, P1], [0, 3000], clamp);
  const x0 = 470;
  const W = 1100;
  const X = (m: number) => x0 + (m / 3000) * W;
  const alarmDone = win && ms >= STORY.lastcallAlarmMs;
  const ended = f >= P1;
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: y}}>
      <div style={{position: 'absolute', left: 150, top: 18, width: 300}}>
        <div style={{fontFamily: F.head, fontSize: 40, fontWeight: 600, color: win ? C.paper : C.soft, letterSpacing: '-0.02em'}}>{name}</div>
        <div style={{fontFamily: F.mono, fontSize: 17, color: C.dim, marginTop: 6}}>{win ? 'deadline-aware' : 'arrival order'}</div>
      </div>
      <div style={{position: 'absolute', left: x0, top: 0, width: W, height: 96, borderRadius: 14, background: C.panel, border: `1px solid ${C.line}`}} />
      {blocks.map((b, i) => {
        if (ms <= b.a) return null;
        const end = Math.min(ms, b.b);
        const col = b.tone === 'amber' ? C.amber : b.tone === 'blue' ? C.blue : '#3A414D';
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: X(b.a) + 2,
              top: 10,
              width: Math.max(0, X(end) - X(b.a) - 4),
              height: 76,
              borderRadius: 10,
              background: b.cut
                ? `repeating-linear-gradient(135deg, ${C.amber}33 0 6px, transparent 6px 12px)`
                : b.tone === 'grey'
                ? col
                : col + '55',
              border: b.tone !== 'grey' || b.cut ? `1.5px solid ${b.cut ? C.amber + '88' : col}` : undefined,
              boxShadow: b.tone === 'amber' ? `0 0 26px ${C.amber}77` : undefined,
              overflow: 'hidden',
              fontFamily: F.mono,
              fontSize: 14,
              fontWeight: 600,
              color: C.paper,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              whiteSpace: 'nowrap',
            }}
          >
            {X(end) - X(b.a) > 54 ? (b.cut ? 'CUT' : b.label) : ''}
          </div>
        );
      })}
      {win && ended && (
        <div style={{position: 'absolute', left: X(2820), top: 10, width: X(3000) - X(2820) - 2, height: 76, borderRadius: 10, border: `1.5px dashed ${C.line}`, opacity: tween(f, P1, P1 + 10)}} />
      )}
      {/* playhead */}
      <div style={{position: 'absolute', left: X(ms) - 1, top: -14, width: 2, height: 124, background: C.paper, opacity: ended ? 0 : 1}} />
      {/* stats */}
      <div style={{position: 'absolute', left: 1620, top: 4, fontFamily: F.mono, fontSize: 19, lineHeight: 1.75, color: C.soft, width: 300}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
          {win ? <Tick size={22} t={alarmDone ? tween(f, P0 + 15, P0 + 25) : 0} /> : <Cross size={22} t={ended ? tween(f, P1, P1 + 10) : 0} />}
          alarm{' '}
          <span style={{color: win ? C.blue : C.amber}}>{win ? (alarmDone ? `${STORY.alarmAfterFormingS} s` : '…') : ended ? 'never' : '…'}</span>
        </div>
        <div>critical <span style={{color: win ? C.blue : C.amber}}>{blocks.filter((b) => b.tone === 'amber' && ms >= b.b).length} / 3</span></div>
        <div>sent <span style={{color: C.paper}}>{blocks.filter((b) => ms >= b.b && !b.cut).length}</span></div>
      </div>
    </div>
  );
};

// 64–78 s. Same trace, same window, two schedulers.
export const S6Duel: React.FC = () => {
  const f = useCurrentFrame();
  const ms = interpolate(f, [P0, P1], [0, 3000], clamp);
  return (
    <Backdrop>
      <div style={{position: 'absolute', left: 150, top: 120, right: 150, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end'}}>
        <div>
          <Eyebrow at={2}>Illustration · same queue · same 3 s window</Eyebrow>
          <div style={{fontFamily: F.head, fontSize: 48, fontWeight: 600, color: C.paper, marginTop: 10, opacity: tween(f, 6, 22), letterSpacing: '-0.02em'}}>Side by side.</div>
        </div>
        <div style={{fontFamily: F.mono, fontSize: 48, fontWeight: 600, color: C.paper, opacity: tween(f, 10, 24)}}>
          {String(Math.round(ms)).padStart(4, '0')}
          <span style={{fontSize: 22, color: C.soft}}> / 3000 ms</span>
        </div>
      </div>
      <div style={{opacity: tween(f, 8, 22)}}>
        <Lane name="FIFO" blocks={fifo} y={330} win={false} accent={C.soft} />
        <Lane name={BRAND.name} blocks={lc} y={520} win accent={C.amber} />
      </div>
      <div style={{position: 'absolute', left: 470, top: 640, fontFamily: F.mono, fontSize: 16, color: C.dim, opacity: tween(f, P1 + 6, P1 + 16)}}>
        <span style={{position: 'absolute', left: 0, whiteSpace: 'nowrap'}}>↑ alarm out first, {STORY.alarmAfterFormingS} s after it formed</span>
        <span style={{position: 'absolute', left: 900, whiteSpace: 'nowrap'}}>↑ won't start a frame it can't finish</span>
      </div>
      <AbsoluteFill style={{justifyContent: 'flex-end', paddingBottom: 120}}>
        <Words text="Same sensor. Same three seconds." at={P1 + 8} until={386} size={56} />
      </AbsoluteFill>
      <AbsoluteFill style={{justifyContent: 'flex-end', paddingBottom: 120}}>
        <Words text="The alarm gets out." at={392} size={60} weight={600} highlight={{alarm: C.amber}} />
      </AbsoluteFill>
    </Backdrop>
  );
};
