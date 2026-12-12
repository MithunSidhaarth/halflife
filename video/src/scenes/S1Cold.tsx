import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {C, F} from '../theme';
import {Backdrop, Bars, Eyebrow, Words, clamp, rnd, tween, useF, CaptionLayer} from '../kit';

// 0–10 s. A river at night. A sensor on a bridge. The signal flickers, then opens for 3 s.
export const S1Cold: React.FC = () => {
  const f = useF();
  const W = 1920;
  const deckY = 560;

  // signal: noise, then a clean 3-second window starting at f=150
  const winStart = 150;
  const winEnd = winStart + 90;
  const noise = rnd(Math.floor(f / 4)) > 0.82 ? 1 : 0;
  const inWin = f >= winStart && f < winEnd;
  const level = inWin ? 4 : f < winStart ? noise : rnd(Math.floor(f / 5) + 99) > 0.9 ? 1 : 0;
  const winT = interpolate(f, [winStart, winEnd], [3, 0], clamp);

  const push = interpolate(f, [0, 300], [1.0, 1.1]);
  const led = Math.floor(f / 18) % 2 === 0;

  return (
    <Backdrop grid={false}>
      <AbsoluteFill style={{transform: `scale(${push})`, transformOrigin: '50% 52%'}}>
        {/* sky glow */}
        <AbsoluteFill style={{background: `radial-gradient(ellipse 60% 40% at 50% 30%, #1A2230 0%, ${C.ink} 70%)`}} />
        {/* rain */}
        <svg width={W} height={1080} style={{position: 'absolute', opacity: 0.35}}>
          {Array.from({length: 140}).map((_, i) => {
            const x0 = rnd(`rx${i}`) * (W + 300);
            const sp = 28 + rnd(`rs${i}`) * 20;
            const y = ((rnd(`ry${i}`) * 1200 + f * sp) % 1200) - 100;
            const x = x0 - y * 0.22;
            const len = 18 + rnd(`rl${i}`) * 26;
            return <line key={i} x1={x} y1={y} x2={x - len * 0.22} y2={y + len} stroke={C.soft} strokeWidth={1} strokeOpacity={0.25 + rnd(`ro${i}`) * 0.3} />;
          })}
        </svg>
        {/* water */}
        <svg width={W} height={1080} style={{position: 'absolute'}}>
          {Array.from({length: 22}).map((_, i) => {
            const y = 640 + i * i * 0.9 + i * 8;
            const amp = 2 + i * 0.45;
            const ph = f * (0.05 + i * 0.004) + i;
            let d = `M -20 ${y}`;
            for (let x = -20; x <= W + 20; x += 40) d += ` L ${x} ${y + Math.sin(x * 0.006 + ph) * amp + Math.sin(x * 0.017 - ph * 1.3) * amp * 0.4}`;
            return <path key={i} d={d} fill="none" stroke={i % 5 === 0 ? C.blue : C.soft} strokeOpacity={0.05 + i * 0.008} strokeWidth={1.2} />;
          })}
        </svg>
        {/* bridge */}
        <svg width={W} height={1080} style={{position: 'absolute'}}>
          <rect x={0} y={deckY} width={W} height={18} fill="#1B2028" />
          <rect x={0} y={deckY} width={W} height={2} fill={C.line} />
          {[260, 760, 1260, 1760].map((x) => (
            <rect key={x} x={x - 14} y={deckY + 18} width={28} height={300} fill="#151920" />
          ))}
          {Array.from({length: 49}).map((_, i) => (
            <rect key={i} x={i * 40} y={deckY - 34} width={3} height={34} fill="#1B2028" />
          ))}
          <rect x={0} y={deckY - 36} width={W} height={3} fill="#1B2028" />
        </svg>
        {/* sensor */}
        <div style={{position: 'absolute', left: 1010 - 26, top: deckY - 96, width: 52, height: 62}}>
          <div style={{position: 'absolute', left: 24, top: -46, width: 3, height: 50, background: C.soft, opacity: 0.6}} />
          <div style={{width: 52, height: 62, borderRadius: 8, background: C.panel, border: `1.5px solid ${C.line}`}} />
          <div
            style={{
              position: 'absolute',
              left: 20,
              top: 12,
              width: 12,
              height: 12,
              borderRadius: 6,
              background: led ? C.amber : '#3A2A1A',
              boxShadow: led ? `0 0 18px 4px ${C.amber}aa` : undefined,
            }}
          />
        </div>
        {/* water level marker */}
        <div style={{position: 'absolute', left: 1080, top: deckY + 40, fontFamily: F.mono, fontSize: 18, color: C.amber, opacity: tween(f, 60, 80)}}>
          ▲ LEVEL 4.82 m · RISING
        </div>
      </AbsoluteFill>

      {/* signal HUD */}
      <div style={{position: 'absolute', right: 120, top: 110, display: 'flex', alignItems: 'center', gap: 28}}>
        <div style={{textAlign: 'right'}}>
          <Eyebrow at={20} color={inWin ? C.blue : C.dim}>
            {inWin ? 'Signal window open' : f < winStart ? 'Searching for signal' : 'Signal lost'}
          </Eyebrow>
          <div style={{fontFamily: F.mono, fontSize: 64, fontWeight: 600, color: inWin ? C.paper : C.dim, opacity: tween(f, 20, 36), marginTop: 6}}>
            {inWin ? winT.toFixed(2) : f < winStart ? '-.--' : '0.00'}
            <span style={{fontSize: 28, color: C.soft}}> s</span>
          </div>
        </div>
        <Bars level={level} color={inWin ? C.blue : C.paper} />
      </div>

      {/* captions */}
      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 130}}>
        <Words text="A flood sensor on a river bridge." at={24} until={140} size={60} />
      </CaptionLayer>
      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 130}}>
        <Words text="It gets 3 seconds of signal." at={150} until={226} size={60} highlight={{'3': C.blue, seconds: C.blue}} />
      </CaptionLayer>
      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 130}}>
        <Words text="What does it send first?" at={232} size={72} weight={600} />
      </CaptionLayer>
    </Backdrop>
  );
};
