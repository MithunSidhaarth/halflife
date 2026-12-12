import clsx from 'clsx';
import type { SimResult, Track } from '../core/sim';
import { frameAt } from '../core/sim';
import { pc, s1, stateAt } from './lib';

interface Props {
  result: SimResult;
  t: number;
  selected?: string | null;
  onSelect?: (id: string) => void;
  dense?: boolean;
}

/**
 * Every message is a fuse. It is lit when it is formed and burns for exactly
 * 10 seconds. Whatever is left of it when it goes on air is the margin we had.
 */
export function Timeline({ result, t, selected, onSelect, dense }: Props) {
  const D = result.spec.durationMs;
  const x = (ms: number) => `${(Math.max(0, Math.min(D, ms)) / D) * 100}%`;
  const w = (a: number, b: number) => `${(Math.max(0, Math.min(D, b) - Math.max(0, a)) / D) * 100}%`;
  const rowH = dense ? 17 : 30;
  const f = frameAt(result, t);
  const ticks = Array.from({ length: Math.floor(D / 1000) + 1 }, (_, i) => i * 1000);

  return (
    <div className="relative select-none">
      {/* time axis */}
      <div className="flex">
        <div className={clsx('shrink-0', dense ? 'w-28' : 'w-52')} />
        <div className="relative h-6 flex-1 font-mono text-[10px] text-mute">
          {ticks.map((ms) => (
            <span key={ms} className="absolute top-1 -translate-x-1/2 tabular" style={{ left: x(ms) }}>
              {ms / 1000}s
            </span>
          ))}
        </div>
      </div>

      {/* signal row */}
      <div className="flex items-center border-y border-line/70">
        <div className={clsx('shrink-0 py-1.5 pr-3 font-mono text-[10px] uppercase tracking-[0.18em] text-soft', dense ? 'w-28' : 'w-52')}>
          signal
        </div>
        <div className="relative h-7 flex-1">
          {result.spec.linkUp.map(([a, b]) => (
            <div key={a} className="signal-band absolute inset-y-1 overflow-hidden whitespace-nowrap rounded-[3px]" style={{ left: x(a), width: w(a, b) }}>
              <span className="absolute left-1.5 top-1/2 -translate-y-1/2 font-mono text-[9px] text-sky/80">LINK UP</span>
            </div>
          ))}
          {result.spec.linkUp.length === 0 && (
            <span className="absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[9px] text-mute">no signal for the whole run</span>
          )}
        </div>
      </div>

      {/* message rows */}
      <div className="relative">
        {/* grid */}
        <div className="pointer-events-none absolute inset-0 flex">
          <div className={clsx('shrink-0', dense ? 'w-28' : 'w-52')} />
          <div className="relative flex-1">
            {ticks.map((ms) => (
              <div key={ms} className="absolute inset-y-0 w-px bg-line/35" style={{ left: x(ms) }} />
            ))}
          </div>
        </div>

        {result.tracks.map((tr) => (
          <Row
            key={tr.id}
            tr={tr}
            t={t}
            state={stateAt(tr, f, t)}
            x={x}
            w={w}
            h={rowH}
            dense={dense}
            selected={selected === tr.id}
            onSelect={onSelect}
            nextRetryAt={f.queue.find((m) => m.id === tr.id)?.nextRetryAt ?? 0}
          />
        ))}

        {/* the present */}
        <div className="pointer-events-none absolute inset-y-0 flex w-full">
          <div className={clsx('shrink-0', dense ? 'w-28' : 'w-52')} />
          <div className="relative flex-1">
            <div className="absolute -top-[38px] bottom-0 w-px bg-paper/80" style={{ left: x(t) }}>
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-sm bg-paper px-1 font-mono text-[9px] font-medium text-ink tabular">
                {s1(t)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({
  tr, t, state, x, w, h, dense, selected, onSelect, nextRetryAt,
}: {
  tr: Track;
  t: number;
  state: ReturnType<typeof stateAt>;
  x: (ms: number) => string;
  w: (a: number, b: number) => string;
  h: number;
  dense?: boolean;
  selected: boolean;
  onSelect?: (id: string) => void;
  nextRetryAt: number;
}) {
  const m = tr.input;
  const color = pc(m.priority);
  const visible = t >= tr.arrivedAt;
  const end = tr.endAt ?? Infinity;
  const burnTo = Math.min(t, end, tr.deadline);
  const alive = visible && t < end && t < tr.deadline;
  const sched = m.scheduledAt ?? 0;
  const dead = state === 'expired' || state === 'evicted' || state === 'rejected';

  return (
    <button
      type="button"
      onClick={() => onSelect?.(tr.id)}
      className={clsx(
        'group relative flex w-full items-center text-left transition-colors',
        selected ? 'bg-paper/[0.06]' : 'hover:bg-paper/[0.03]',
      )}
      style={{ height: h }}
    >
      <div className={clsx('flex shrink-0 items-center gap-2 pr-3', dense ? 'w-28' : 'w-52')}>
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color, opacity: visible ? 1 : 0.3 }} />
        <span className={clsx('font-mono text-[11px] tabular', visible ? 'text-paper' : 'text-mute')}>{tr.id}</span>
        {!dense && (
          <span className={clsx('truncate text-[11px]', visible ? 'text-soft' : 'text-mute/60', dead && 'line-through decoration-mute')}>
            {m.label}
          </span>
        )}
        {!dense && <span className="ml-auto font-mono text-[10px] text-mute">P{m.priority}</span>}
      </div>

      <div className="relative h-full flex-1">
        {/* the whole 10 s lifetime, as a faint guide */}
        <div
          className="absolute top-1/2 h-px -translate-y-1/2 bg-line"
          style={{ left: x(m.formedAt), width: w(m.formedAt, tr.deadline) }}
        />
        <div className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-mute/60" style={{ left: x(tr.deadline) }} />

        {visible && (
          <>
            {/* burnt part: ash */}
            <div
              className="absolute top-1/2 -translate-y-1/2 rounded-l-full bg-paper/[0.07]"
              style={{ left: x(Math.max(m.formedAt, 0)), width: w(m.formedAt, burnTo), height: dense ? 4 : 6 }}
            />
            {/* unburnt fuse */}
            {alive && (
              <div
                className="absolute top-1/2 -translate-y-1/2 rounded-r-full"
                style={{
                  left: x(t),
                  width: w(t, tr.deadline),
                  height: dense ? 4 : 6,
                  background: `linear-gradient(90deg, ${color}, ${color}55)`,
                  boxShadow: m.priority >= 6 ? `0 0 12px ${color}55` : undefined,
                }}
              />
            )}
            {/* locked region for scheduled broadcasts */}
            {sched > 0 && (
              <div
                className="hatch absolute top-1/2 -translate-y-1/2 rounded-sm border border-sky/40"
                style={{ left: x(tr.arrivedAt), width: w(tr.arrivedAt, sched), height: dense ? 10 : 14 }}
              />
            )}
            {sched > 0 && (
              <LockGlyph open={t >= sched} left={x(sched)} />
            )}
            {/* retry back-off */}
            {state === 'backoff' && nextRetryAt > t && (
              <div
                className="absolute top-1/2 -translate-y-1/2 border-t border-dashed border-amber/70"
                style={{ left: x(t), width: w(t, nextRetryAt) }}
              />
            )}
            {/* every time it went on air */}
            {tr.sends.map((s, i) => {
              if (s.start > t) return null;
              const failed = !!s.failed;
              const stop = Math.min(s.end, t);
              return (
                <div
                  key={i}
                  className={clsx('absolute top-1/2 -translate-y-1/2 rounded-[3px]', failed && t >= s.end ? 'border border-amber/80 bg-amber/15' : 'bg-sky')}
                  style={{ left: x(s.start), width: w(s.start, stop), height: dense ? 10 : 14 }}
                />
              );
            })}
            {/* ember at the burning tip */}
            {alive && state !== 'on-air' && (
              <div
                className="ember absolute top-1/2 rounded-full"
                style={{
                  left: x(t),
                  width: dense ? 6 : 8,
                  height: dense ? 6 : 8,
                  background: '#FFE3BF',
                  boxShadow: `0 0 10px 2px ${color}`,
                }}
              />
            )}
            {/* outcome */}
            {tr.endAt !== null && t >= tr.endAt && <Outcome kind={tr.outcome} left={x(tr.endAt)} />}
          </>
        )}
      </div>
    </button>
  );
}

function LockGlyph({ open, left }: { open: boolean; left: string }) {
  return (
    <svg
      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
      style={{ left }}
      width="12" height="14" viewBox="0 0 12 14" fill="none"
    >
      <path
        d={open ? 'M3 6V4a3 3 0 0 1 5.8-1' : 'M3 6V4a3 3 0 0 1 6 0v2'}
        stroke="#5CC8FF" strokeWidth="1.4" strokeLinecap="round"
      />
      <rect x="1" y="6" width="10" height="7" rx="1.5" fill={open ? 'transparent' : '#5CC8FF'} stroke="#5CC8FF" strokeWidth="1.2" />
    </svg>
  );
}

function Outcome({ kind, left }: { kind: string; left: string }) {
  const map: Record<string, { c: string; t: string }> = {
    delivered: { c: 'text-sky', t: 'SENT' },
    expired: { c: 'text-amber', t: 'EXPIRED' },
    evicted: { c: 'text-ember', t: 'EVICTED' },
    rejected: { c: 'text-ember', t: 'REJECTED' },
  };
  const o = map[kind];
  if (!o) return null;
  return (
    <span className={clsx('absolute top-1/2 ml-2 -translate-y-1/2 font-mono text-[9px] tracking-wider', o.c)} style={{ left }}>
      {kind === 'delivered' ? '●' : '×'} {o.t}
    </span>
  );
}
