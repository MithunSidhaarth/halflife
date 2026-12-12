import React from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {Scene, TimeCtx, clamp} from './kit';
import {C, F} from './theme';
import {BRAND} from './config';
import {VO_LINES, VO_OFFSET, VO_WORDS} from './vo';
import {S1Cold} from './scenes/S1Cold';
import {S2Queue} from './scenes/S2Queue';
import {S3Fifo} from './scenes/S3Fifo';
import {S4Title} from './scenes/S4Title';
import {RuleCap, RuleLock, RuleRank} from './scenes/S5Rules';
import {S6Duel} from './scenes/S6Duel';
import {S7Proof} from './scenes/S7Proof';
import {S8Close} from './scenes/S8Close';

export const SHORT_FRAMES = 900;
export const HAS_VO = false; // flip once public/vo.mp3 is downloaded

// [component, frames on screen, source start frame, playback rate]
const CUTS: [React.FC, number, number, number][] = [
  [S1Cold, 117, 0, 2.0],
  [S2Queue, 93, 110, 2.0],
  [S3Fifo, 123, 30, 3.0],
  [S4Title, 84, 0, 1.4],
  [RuleRank, 44, 20, 3.2],
  [RuleLock, 76, 10, 2.0],
  [RuleCap, 51, 20, 3.0],
  [S6Duel, 90, 30, 3.0],
  [S7Proof, 108, 0, 1.6],
  [S8Close, 114, 28, 1.6],
];

const Subtitles: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / 30 - VO_OFFSET;
  if (f >= 786) return null; // the end card carries the last line
  let li = 0;
  VO_LINES.forEach((s, i) => {
    if (t >= VO_WORDS[s][1] - 0.05) li = i;
  });
  const a = VO_LINES[li];
  const b = li + 1 < VO_LINES.length ? VO_LINES[li + 1] : VO_WORDS.length;
  const lineEnd = VO_WORDS[b - 1][2];
  const fadeOut = interpolate(t, [lineEnd + 0.25, lineEnd + 0.45], [1, 0], clamp);
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 96}}>
      <div style={{display: 'flex', gap: '0 14px', flexWrap: 'wrap', justifyContent: 'center', maxWidth: 1400, fontFamily: F.head, fontSize: 50, fontWeight: 500, letterSpacing: '-0.015em', opacity: fadeOut}}>
        {VO_WORDS.slice(a, b).map(([w, s], i) => {
          const on = interpolate(t, [s - 0.04, s + 0.12], [0, 1], clamp);
          const hot = /alarm|dies|37th|deadline|Lastcall|Zero/.test(w);
          return (
            <span key={i} style={{color: hot ? C.amber : C.paper, opacity: 0.18 + on * 0.82, transform: `translateY(${(1 - on) * 6}px)`, display: 'inline-block', textShadow: '0 2px 24px rgba(0,0,0,0.6)'}}>
              {w === 'Lastcall' || w === 'Lastcall.' ? w.replace('Lastcall', BRAND.name) : w}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const Short: React.FC = () => {
  let at = 0;
  return (
    <AbsoluteFill style={{background: C.ink}}>
      {CUTS.map(([S, d, off, rate], i) => {
        const from = at;
        at += d;
        return (
          <Sequence key={i} from={from} durationInFrames={d}>
            <Scene dur={d} inF={i === 0 ? 12 : 6} outF={i === CUTS.length - 1 ? 1 : 6}>
              <TimeCtx.Provider value={{rate, offset: off, short: true}}>
                <S />
              </TimeCtx.Provider>
            </Scene>
          </Sequence>
        );
      })}
      <Subtitles />
      {HAS_VO && (
        <Sequence from={Math.round(VO_OFFSET * 30)}>
          <Audio src={staticFile('vo.mp3')} />
        </Sequence>
      )}
      <Audio src={staticFile('bed.m4a')} volume={(f) => interpolate(f, [0, 20, 860, 900], [0, 0.55, 0.55, 0], clamp)} />
    </AbsoluteFill>
  );
};
