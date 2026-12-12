import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {C, F} from '../theme';
import {Backdrop, Capsule, Eyebrow, Lock, Words, rnd, tween, useF, CaptionLayer} from '../kit';
import {STORY} from '../config';

const KINDS = [
  ['TEMP', () => `${(12 + rnd('t') * 4).toFixed(1)}°C`],
  ['HUM', () => `${Math.round(78 + rnd('h') * 10)}%`],
  ['LVL', () => `${(4.6 + rnd('l') * 0.2).toFixed(2)}m`],
  ['BATT', () => `${Math.round(61 + rnd('b') * 5)}%`],
  ['RSSI', () => `-${Math.round(101 + rnd('r') * 9)}`],
] as const;

export const telemetryLabel = (i: number) => {
  const k = KINDS[i % KINDS.length][0];
  const v =
    k === 'TEMP' ? `${(12 + rnd(`t${i}`) * 4).toFixed(1)}°C` :
    k === 'HUM' ? `${Math.round(78 + rnd(`h${i}`) * 10)}%` :
    k === 'LVL' ? `${(4.6 + rnd(`l${i}`) * 0.2).toFixed(2)}m` :
    k === 'BATT' ? `${Math.round(61 + rnd(`b${i}`) * 5)}%` :
    `-${Math.round(101 + rnd(`r${i}`) * 9)}dB`;
  return [k, v] as const;
};

export const ALARM_IDX = STORY.alarmPosition - 1;
export const FW_IDX = STORY.queueSize - 1;

// 10–20 s. The queue: 40 readings, one alarm, one scheduled broadcast.
export const S2Queue: React.FC = () => {
  const f = useF();
  const cols = 7;
  const cw = 222;
  const ch = 58;
  const gx = 18;
  const gy = 20;
  const gridW = cols * cw + (cols - 1) * gx;
  const left = (1920 - gridW) / 2;
  const top = 250;

  const focus = tween(f, 120, 150); // dim everything but the alarm
  const countT = tween(f, 210, 262, 0, STORY.alarmPosition); // count up to 37

  return (
    <Backdrop>
      <div style={{position: 'absolute', left, top: 150, display: 'flex', justifyContent: 'space-between', width: gridW}}>
        <Eyebrow at={6}>Outbound queue · bridge-sensor-07</Eyebrow>
        <Eyebrow at={12} color={C.soft}>
          {STORY.queueSize} / 64 slots
        </Eyebrow>
      </div>
      {Array.from({length: STORY.queueSize}).map((_, i) => {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const x = left + c * (cw + gx);
        const y = top + r * (ch + gy);
        const t = tween(f, 4 + i * 1.1, 26 + i * 1.1);
        const isAlarm = i === ALARM_IDX;
        const isFw = i === FW_IDX;
        const counted = i < countT && f > 205;
        const dim = isAlarm ? 1 : 1 - focus * 0.72;
        const life0 = isAlarm ? 0.94 : isFw ? 1 : 0.35 + rnd(`life${i}`) * 0.6;
        const life = isFw ? 1 : life0 - f / 3000;
        const [k, v] = telemetryLabel(i);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              opacity: t * dim,
              transform: `translateY(${(1 - t) * 24}px) scale(${isAlarm ? 1 + focus * 0.08 : 1})`,
              filter: `blur(${(1 - t) * 6}px)`,
              zIndex: isAlarm ? 5 : 1,
            }}
          >
            <Capsule
              w={cw}
              h={ch}
              life={life}
              tone={isAlarm ? 'amber' : isFw ? 'blue' : 'grey'}
              glow={isAlarm ? focus : 0}
              label={isAlarm ? 'FLOOD ALARM' : isFw ? 'FW · ALL' : k}
              sub={isAlarm ? 'P7' : isFw ? '02:00' : v}
            />
            {isFw && (
              <div style={{position: 'absolute', right: -12, top: -14}}>
                <Lock open={0} size={26} />
              </div>
            )}
            {counted && !isAlarm && (
              <div style={{position: 'absolute', inset: 0, borderRadius: ch / 2, border: `1.5px solid ${C.soft}55`}} />
            )}
            {isAlarm && f > 205 && (
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: -64,
                  transform: 'translateX(-50%)',
                  fontFamily: F.mono,
                  fontSize: 30,
                  fontWeight: 600,
                  color: C.amber,
                  whiteSpace: 'nowrap',
                  background: C.ink,
                  padding: '2px 12px',
                  borderRadius: 8,
                  border: `1px solid ${C.amber}66`,
                }}
              >
                #{Math.max(1, Math.round(countT))}
              </div>
            )}
          </div>
        );
      })}

      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 120}}>
        <Words text="42 messages are waiting to go out." at={30} until={116} size={56} />
      </CaptionLayer>
      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 120}}>
        <Words text="One of them is a flood alarm." at={124} until={204} size={56} highlight={{flood: C.amber, alarm: C.amber}} />
      </CaptionLayer>
      <CaptionLayer style={{justifyContent: 'flex-end', paddingBottom: 120}}>
        <Words text="It is 37th in line." at={212} size={56} highlight={{'37th': C.amber}} />
      </CaptionLayer>
    </Backdrop>
  );
};
