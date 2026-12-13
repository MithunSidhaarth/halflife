import React from 'react';
import {AbsoluteFill, Composition, Sequence} from 'remotion';
import {Scene} from './kit';
import {C} from './theme';
import {S1Cold} from './scenes/S1Cold';
import {S2Queue} from './scenes/S2Queue';
import {S3Fifo} from './scenes/S3Fifo';
import {S4Title} from './scenes/S4Title';
import {S5Rules, RULE_DUR} from './scenes/S5Rules';
import {S6Duel} from './scenes/S6Duel';
import {S7Proof} from './scenes/S7Proof';
import {S8Close} from './scenes/S8Close';
import {Short, SHORT_FRAMES} from './Short';
import {HL30, HL_FRAMES, INSERT_LONG} from './hl/HL30';

export const SCENES: [React.FC, number][] = [
  [S1Cold, 300],
  [S2Queue, 300],
  [S3Fifo, 420],
  [S4Title, 170],
  [S5Rules, RULE_DUR * 4],
  [S6Duel, 480],
  [S7Proof, 260],
  [S8Close, 210],
];
const TOTAL = SCENES.reduce((a, [, d]) => a + d, 0);

const Explainer: React.FC = () => {
  let at = 0;
  return (
    <AbsoluteFill style={{background: C.ink}}>
      {SCENES.map(([S, d], i) => {
        const from = at;
        at += d;
        return (
          <Sequence key={i} from={from} durationInFrames={d}>
            <Scene dur={d} inF={i === 0 ? 20 : 12} outF={i === SCENES.length - 1 ? 1 : 12}>
              <S />
            </Scene>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

export const Root: React.FC = () => (
  <>
    <Composition id="Explainer" component={Explainer} durationInFrames={TOTAL} fps={30} width={1920} height={1080} />
    <Composition id="Short30" component={Short} durationInFrames={SHORT_FRAMES} fps={30} width={1920} height={1080} />
    <Composition id="HalfLife30" component={HL30} durationInFrames={HL_FRAMES} fps={30} width={1920} height={1080} defaultProps={{long: false}} />
    <Composition id="HalfLife38" component={HL30} durationInFrames={HL_FRAMES + INSERT_LONG} fps={30} width={1920} height={1080} defaultProps={{long: true}} />
  </>
);
