import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {C, F} from '../theme';
import {Backdrop, Bars, Capsule, Eyebrow, Words, clamp, ease, rnd, tween, useF, CaptionLayer} from '../kit';
import {ALARM_IDX, FW_IDX, telemetryLabel} from './S2Queue';
import {STORY} from '../config';

const WIN_A = 36;
const WIN_B = 246; // 210 frames on screen = 3.00 s of radio time
const STEP = 17;

// 20–34 s. FIFO burns the window on stale readings; the alarm expires unsent.
export const S3Fifo: React.FC = () => {
  const f = useF();
  const raw = Math.max(0, (Math.min(f, WIN_B) - WIN_A) / STEP);
  const k = Math.floor(raw);
  const p = k + ease(Math.min(1, (raw - k) * 2.2));
  const sent = Math.min(STORY.queueSize, Math.floor(raw + 0.55));
  const winOpen = f >= WIN_A && f < WIN_B;
  const winMs = interpolate(f, [WIN_A, WIN_B], [0, STORY.windowMs], clamp);

  const gateX = 1560;
  const pitch = 218;
  const rowY = 500;
  const rowOut = tween(f, 262, 286);
  const close = tween(f, 276, 306);

  // close-up fuse: from 0.22 left to 0 at f=372
  const alarmLife = interpolate(f, [286, 372], [0.22, 0], clamp);
  const dead = f >= 372;
  const stamp = tween(f, 374, 390);

  return (
    <Backdrop>
      {/* header */}
      <div style={{position: 'absolute', left: 210, top: 120, right: 210, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', opacity: 1 - rowOut}}>
        <div>
          <Eyebrow at={4}>Baseline · plain FIFO</Eyebrow>
          <div style={{fontFamily: F.head, fontSize: 40, fontWeight: 600, color: C.paper, marginTop: 10, opacity: tween(f, 8, 24)}}>First in, first out.</div>
        </div>
        <div style={{display: 'flex', alignItems: 'center', gap: 22}}>
          <div style={{fontFamily: F.mono, fontSize: 44, fontWeight: 600, color: winOpen ? C.paper : C.dim}}>
            {(Math.max(0, STORY.windowMs - winMs) / 1000).toFixed(2)}
            <span style={{fontSize: 22, color: C.soft}}> s left</span>
          </div>
          <Bars level={winOpen ? 4 : 0} size={44} color={C.blue} />
        </div>
      </div>

      {/* window bar */}
      <div style={{position: 'absolute', left: 210, right: 210, top: 260, height: 8, borderRadius: 4, background: C.line, opacity: 1 - rowOut}}>
        <div style={{width: `${(winMs / STORY.windowMs) * 100}%`, height: '100%', borderRadius: 4, background: C.blue, boxShadow: `0 0 16px ${C.blue}88`}} />
        <div style={{position: 'absolute', top: 18, left: 0, fontFamily: F.mono, fontSize: 18, color: C.soft}}>radio window 3.00 s</div>
        <div style={{position: 'absolute', top: 18, right: 0, fontFamily: F.mono, fontSize: 18, color: C.amber, opacity: tween(f, WIN_B, WIN_B + 8)}}>WINDOW CLOSED</div>
      </div>

      {/* the row */}
      <div style={{position: 'absolute', inset: 0, opacity: 1 - rowOut}}>
        {/* gate */}
        <div style={{position: 'absolute', left: gateX + 10, top: rowY - 70, width: 2, height: 200, background: `linear-gradient(${C.blue}00, ${winOpen ? C.blue : C.line}, ${C.blue}00)`}} />
        <div style={{position: 'absolute', left: gateX + 40, top: rowY + 6, fontFamily: F.mono, fontSize: 18, color: C.soft, lineHeight: 1.5}}>
          RADIO
          <br />
          <span style={{color: C.paper, fontSize: 28, fontWeight: 600}}>{sent}</span> sent
        </div>
        {Array.from({length: 16}).map((_, i) => {
          const u = i - p;
          if (u < -1.2) return null;
          const x = gateX - pitch * (u + 1);
          const leaving = u < 0 ? -u : 0;
          const [kk, v] = telemetryLabel(i);
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: x,
                top: rowY - leaving * 40,
                opacity: (1 - leaving) * tween(f, i * 1.5, i * 1.5 + 14),
                transform: `scale(${1 - leaving * 0.25})`,
                filter: leaving > 0 ? `blur(${leaving * 4}px)` : undefined,
              }}
            >
              <Capsule w={200} h={56} life={0.25 + rnd(`life${i}`) * 0.4 - f / 3000} tone={leaving > 0.05 ? 'blue' : 'grey'} label={kk} sub={v} />
              {leaving > 0.05 && (
                <div style={{position: 'absolute', left: 20, top: -30, fontFamily: F.mono, fontSize: 16, color: C.soft, whiteSpace: 'nowrap'}}>stale · 8 s old</div>
              )}
            </div>
          );
        })}
        {/* fade the tail */}
        <div style={{position: 'absolute', left: 0, top: rowY - 80, width: 420, height: 220, background: `linear-gradient(90deg, ${C.ink}, ${C.ink}00)`}} />
      </div>

      {/* minimap of all 42 */}
      <div style={{position: 'absolute', left: 210, right: 210, top: 720, opacity: 1 - rowOut}}>
        <div style={{display: 'flex', gap: 6}}>
          {Array.from({length: STORY.queueSize}).map((_, i) => {
            const isA = i === ALARM_IDX;
            const isF = i === FW_IDX;
            const done = i < sent;
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: isA ? 34 : 22,
                  marginTop: isA ? -6 : 0,
                  borderRadius: 4,
                  background: done ? C.blue : isA ? C.amber : isF ? C.blue + '44' : C.line,
                  boxShadow: isA ? `0 0 14px ${C.amber}88` : undefined,
                  opacity: tween(f, 10 + i * 0.5, 22 + i * 0.5),
                }}
              />
            );
          })}
        </div>
        <div style={{display: 'flex', justifyContent: 'space-between', marginTop: 14, fontFamily: F.mono, fontSize: 18, color: C.soft}}>
          <span>front of queue</span>
          <span style={{color: C.amber, marginRight: `${((STORY.queueSize - STORY.alarmPosition) / STORY.queueSize) * 100 - 3}%`}}>▲ alarm #37</span>
        </div>
      </div>

      {/* close-up: the alarm burns out */}
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', opacity: close}}>
        <div style={{transform: `scale(${0.92 + close * 0.08}) translateX(${dead ? Math.sin(f * 2.1) * (1 - stamp) * 6 : 0}px)`, position: 'relative'}}>
          <Eyebrow color={C.soft} style={{marginBottom: 22}}>
            msg 0x24 · priority 7 · formed {(10 - alarmLife * 10).toFixed(2)} s ago
          </Eyebrow>
          <Capsule w={1000} h={104} life={alarmLife} tone="amber" dead={dead} glow={dead ? 0 : 0.7} label="FLOOD ALARM · LEVEL 4.82 m" sub={dead ? '0.00 s' : `${(alarmLife * 10).toFixed(2)} s`} />
          <div
            style={{
              position: 'absolute',
              right: -30,
              top: 40,
              transform: `rotate(-6deg) scale(${1.6 - stamp * 0.6})`,
              opacity: stamp,
              border: `3px solid ${C.amber}`,
              color: C.amber,
              fontFamily: F.mono,
              fontWeight: 700,
              fontSize: 30,
              letterSpacing: '0.12em',
              padding: '10px 18px',
              borderRadius: 8,
              background: C.ink + 'dd',
            }}
          >
            EXPIRED · NEVER SENT
          </div>
        </div>
      </AbsoluteFill>

      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 120}}>
        <Words text="A plain queue sends in arrival order." at={44} until={140} size={54} />
      </CaptionLayer>
      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 120}}>
        <Words text="The whole window goes to stale readings." at={148} until={262} size={54} highlight={{stale: C.soft}} />
      </CaptionLayer>
      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 150}}>
        <Words text="The alarm dies in the queue." at={300} size={64} weight={600} highlight={{alarm: C.amber, dies: C.amber}} />
      </CaptionLayer>
    </Backdrop>
  );
};
