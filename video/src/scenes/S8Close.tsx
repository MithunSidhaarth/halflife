import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {C, F} from '../theme';
import {Backdrop, Eyebrow, Words, tween} from '../kit';
import {BRAND} from '../config';
import {FuseLine, Wordmark} from './S4Title';

// 87–94 s
export const S8Close: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <Backdrop>
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', flexDirection: 'column', gap: 30}}>
        <Words text={BRAND.closer} at={6} size={46} weight={500} color={C.soft} />
        <div style={{height: 20}} />
        <Wordmark at={34} size={170} />
        <FuseLine at={54} dur={60} width={720} />
        <Words text={BRAND.tagline} at={70} size={40} weight={500} color={C.paper} />
        <Eyebrow at={100} color={C.dim} style={{marginTop: 10}}>
          {BRAND.track}
          {BRAND.url ? ` · ${BRAND.url}` : ''}
        </Eyebrow>
      </AbsoluteFill>
      <AbsoluteFill style={{background: C.ink, opacity: tween(f, 190, 210)}} />
    </Backdrop>
  );
};
