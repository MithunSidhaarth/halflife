import React from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {Scene, TimeCtx, clamp} from '../kit';
import {C, F} from '../theme';
import {HL} from './config';
import {HL_LINES, HL_TEMPO, HL_VO_OFFSET, HL_WORDS} from './vo';
import {H1Dallas, H2Trust, H3Title, H4Window, H5Break, H5Ember, H6Phones, H7Close, H8Checklist} from './scenes';

export const INSERT_AT = 723; // after "…seals every packet."
export const INSERT = 255; // break (120) + checklist (135)
export const HL_FRAMES = 900 + INSERT;
export const HL_HAS_VO = true; // public/hl-vo.mp3 is the uploaded take, sped up 1.1x
const T = (s: number) => (s / HL_TEMPO + HL_VO_OFFSET) * 30; // VO seconds → frame

// [component, frames, time map: [real local frames], [source frames]]
const CUTS: [React.FC, number, [number[], number[]]][] = [
  [H1Dallas, 216, [[0, 216], [0, 141]]],
  [H2Trust, 90, [[0, 90], [0, 96]]],
  [H3Title, 59, [[0, 59], [0, 85]]],
  [H4Window, 266, [[0, 30, 64, 126, 152, 266], [0, 20, 46, 72, 224, 276]]],
  [H5Ember, 94, [[0, 94], [0, 122]]],
  [H5Break, 120, [[0, 120], [0, 120]]],
  [H8Checklist, 135, [[0, 135], [0, 110]]],
  [H6Phones, 70, [[0, 70], [10, 100]]],
  [H7Close, 105, [[0, 105], [0, 110]]],
];

const Subs: React.FC = () => {
  const rf = useCurrentFrame();
  if (rf >= INSERT_AT && rf < INSERT_AT + INSERT) return null; // inserted scenes carry their own text
  const f = rf >= INSERT_AT + INSERT ? rf - INSERT : rf;
  if (f >= 795) return null; // end card carries the last line
  const t = (f / 30 - HL_VO_OFFSET) * HL_TEMPO;
  let li = 0;
  HL_LINES.forEach((s, i) => {
    if (t >= HL_WORDS[s][1] - 0.05) li = i;
  });
  const a = HL_LINES[li];
  const b = li + 1 < HL_LINES.length ? HL_LINES[li + 1] : HL_WORDS.length;
  const end = HL_WORDS[b - 1][2];
  const fade = interpolate(t, [end + 0.25, end + 0.45], [1, 0], clamp);
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 90}}>
      <div style={{display: 'flex', gap: '0 14px', flexWrap: 'wrap', justifyContent: 'center', maxWidth: 1400, fontFamily: F.head, fontSize: 50, fontWeight: 500, letterSpacing: '-0.015em', opacity: fade}}>
        {HL_WORDS.slice(a, b).map(([w, s], i) => {
          const on = interpolate(t, [s - 0.04, s + 0.12], [0, 1], clamp);
          const hot = /156|HALF-LIFE|key|erased|duplicate|EMBER|lights|early|late/.test(w);
          return (
            <span key={i} style={{color: hot ? C.amber : C.paper, opacity: 0.18 + on * 0.82, transform: `translateY(${(1 - on) * 6}px)`, display: 'inline-block', textShadow: '0 2px 24px rgba(0,0,0,0.7)'}}>
              {w.replace('HALF-LIFE', HL.name)}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export const HL30: React.FC = () => {
  let at = 0;
  return (
    <AbsoluteFill style={{background: C.ink}}>
      {CUTS.map(([S, d, map], i) => {
        const from = at;
        at += d;
        return (
          <Sequence key={i} from={from} durationInFrames={d}>
            <Scene dur={d} inF={i === 0 ? 12 : 6} outF={i === CUTS.length - 1 ? 1 : 6}>
              <TimeCtx.Provider value={{rate: 1, offset: 0, short: true, map}}>
                <S />
              </TimeCtx.Provider>
            </Scene>
          </Sequence>
        );
      })}
      <Subs />
      {HL_HAS_VO && (
        <>
          <Sequence from={9} durationInFrames={INSERT_AT - 9}>
            <Audio src={staticFile('hl-vo.mp3')} />
          </Sequence>
          <Sequence from={INSERT_AT + INSERT}>
            <Audio src={staticFile('hl-vo.mp3')} startFrom={INSERT_AT - 9} />
          </Sequence>
        </>
      )}
      <Audio
        src={staticFile('bed.m4a')}
        volume={(f) => interpolate(f, [0, 20, INSERT_AT - 10, INSERT_AT + 10, INSERT_AT + INSERT - 10, INSERT_AT + INSERT + 10, HL_FRAMES - 40, HL_FRAMES], [0, 0.5, 0.5, 0.9, 0.9, 0.5, 0.5, 0], clamp)}
      />
    </AbsoluteFill>
  );
};
export {T};
