import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {C, F} from '../theme';
import {Backdrop, Eyebrow, Words, easeInOut, tween} from '../kit';
import {BRAND} from '../config';

export const Wordmark: React.FC<{at: number; size?: number}> = ({at, size = 200}) => {
  const f = useCurrentFrame();
  const letters = BRAND.name.split('');
  return (
    <div style={{display: 'flex', fontFamily: F.head, fontWeight: 600, fontSize: size, letterSpacing: '-0.045em', color: C.paper, lineHeight: 1}}>
      {letters.map((l, i) => {
        const t = tween(f, at + i * 2.2, at + i * 2.2 + 22);
        return (
          <span key={i} style={{display: 'inline-block', overflow: 'hidden', paddingBottom: size * 0.08}}>
            <span style={{display: 'inline-block', transform: `translateY(${(1 - t) * 110}%) rotate(${(1 - t) * 8}deg)`, opacity: t}}>{l}</span>
          </span>
        );
      })}
    </div>
  );
};

export const FuseLine: React.FC<{at: number; dur?: number; width: number}> = ({at, dur = 40, width}) => {
  const f = useCurrentFrame();
  const t = tween(f, at, at + dur, 0, 1, easeInOut);
  const fl = 0.7 + 0.3 * Math.sin(f * 1.9);
  return (
    <div style={{position: 'relative', width, height: 4}}>
      <div style={{position: 'absolute', left: 0, top: 1, width, height: 2, background: C.line}} />
      <div style={{position: 'absolute', left: 0, top: 0, width: width * t, height: 4, borderRadius: 2, background: `linear-gradient(90deg, ${C.amber}00, ${C.amber})`}} />
      {t > 0 && (
        <div
          style={{
            position: 'absolute',
            left: width * t - 5,
            top: -3,
            width: 10,
            height: 10,
            borderRadius: 5,
            background: '#FFF4E0',
            boxShadow: `0 0 ${18 * fl}px ${6 * fl}px ${C.amber}`,
          }}
        />
      )}
    </div>
  );
};

// 34–40 s. The name.
export const S4Title: React.FC = () => {
  return (
    <Backdrop>
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', flexDirection: 'column', gap: 34}}>
        <Eyebrow at={4} color={C.soft}>
          So we built
        </Eyebrow>
        <Wordmark at={12} />
        <FuseLine at={34} dur={48} width={860} />
        <Words text={BRAND.tagline} at={64} size={48} weight={500} color={C.soft} font={F.head} />
        <Eyebrow at={96} color={C.dim} style={{marginTop: 18}}>
          {BRAND.category} · {BRAND.track}
        </Eyebrow>
      </AbsoluteFill>
    </Backdrop>
  );
};
