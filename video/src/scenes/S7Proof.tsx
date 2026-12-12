import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {C, F} from '../theme';
import {Backdrop, Eyebrow, Tick, Words, clamp, easeInOut, tween, useF, CaptionLayer} from '../kit';
import {PROOF} from '../config';

const INV = ['never early', 'never past deadline', 'never over capacity', 'never out of order'];

// 78–87 s. Proof, not claims.
export const S7Proof: React.FC = () => {
  const f = useF();
  const n = Math.round(interpolate(f, [16, 120], [0, PROOF.fuzzEvents], {...clamp, easing: easeInOut}));
  const done = f >= 120;
  return (
    <Backdrop>
      <div style={{position: 'absolute', left: 150, top: 250}}>
        <Eyebrow at={2}>Proof, not claims</Eyebrow>
        <div style={{fontFamily: F.mono, fontSize: 150, fontWeight: 600, color: C.paper, letterSpacing: '-0.04em', marginTop: 18, opacity: tween(f, 6, 18)}}>
          {n.toLocaleString('en-US')}
        </div>
        <div style={{fontFamily: F.head, fontSize: 40, color: C.soft, marginTop: 4, opacity: tween(f, 10, 24)}}>
          random events, checked against every rule.
        </div>
        <div style={{display: 'grid', gridTemplateColumns: 'repeat(2, max-content)', gap: 14, marginTop: 44}}>
          {INV.map((x, i) => {
            const t = tween(f, 120 + i * 6, 134 + i * 6);
            return (
              <div key={x} style={{display: 'flex', alignItems: 'center', gap: 10, padding: '12px 18px', borderRadius: 10, border: `1px solid ${done ? C.blue + '88' : C.line}`, background: done ? C.blue + '10' : 'transparent', fontFamily: F.mono, fontSize: 19, color: C.paper, opacity: tween(f, 20 + i * 4, 34 + i * 4)}}>
                <Tick size={20} t={t} />
                {x}
              </div>
            );
          })}
        </div>
        <div style={{fontFamily: F.mono, fontSize: 20, color: C.soft, marginTop: 28, opacity: tween(f, 130, 146)}}>
          <span style={{color: C.blue}}>{PROOF.violations} violations</span>{PROOF.seed ? ` · seed ${PROOF.seed}` : ''} · rerun it yourself
        </div>
      </div>

      <div style={{position: 'absolute', right: 150, top: 290, width: 520, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 16, padding: '28px 30px', opacity: tween(f, 30, 46), transform: `translateY(${(1 - tween(f, 30, 46)) * 20}px)`}}>
        <div style={{display: 'flex', justifyContent: 'space-between', fontFamily: F.mono, fontSize: 19, color: C.soft, marginBottom: 18}}>
          <span>SPONSOR DEMO TESTS</span>
          <span style={{color: f > 150 ? C.blue : C.soft}}>{Math.min(5, Math.max(0, Math.floor((f - 50) / 18)))} / 5</span>
        </div>
        {PROOF.sponsorTests.map((t, i) => {
          const on = tween(f, 50 + i * 18, 62 + i * 18);
          return (
            <div key={t} style={{display: 'flex', alignItems: 'center', gap: 14, padding: '14px 0', borderTop: `1px solid ${C.line}`, fontFamily: F.body, fontSize: 24, color: on > 0.5 ? C.paper : C.dim}}>
              <div style={{width: 30, height: 30, borderRadius: 8, border: `1.5px solid ${on > 0 ? C.blue : C.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                <Tick size={20} t={on} />
              </div>
              {t}
            </div>
          );
        })}
      </div>

      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 110}}>
        <Words text="Simple to state. Hard to get exactly right." at={168} size={52} highlight={{exactly: C.blue, right: C.blue}} />
      </CaptionLayer>
    </Backdrop>
  );
};
