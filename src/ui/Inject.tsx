import clsx from 'clsx';
import { useState } from 'react';
import type { Arrival } from '../core/sim';
import { pc, s2 } from './lib';

/** Judge mode: add any message at the current instant and watch the scheduler deal with it. */
export function Inject({ t, count, onInject, onClear }: { t: number; count: number; onInject: (a: Arrival) => void; onClear: () => void }) {
  const [p, setP] = useState(7);
  const [kind, setKind] = useState<'unicast' | 'broadcast'>('unicast');
  const [lock, setLock] = useState(0);
  const [age, setAge] = useState(0);
  const at = Math.round(t / 50) * 50;

  const fire = () => {
    const id = `J-${String(count + 1).padStart(2, '0')}`;
    onInject({
      at,
      msg: {
        id,
        label: kind === 'broadcast' ? 'judge broadcast' : 'judge message',
        priority: p,
        kind,
        dest: 'gw',
        formedAt: at - age * 1000,
        scheduledAt: lock > 0 ? at + lock * 1000 : 0,
        size: 32,
      },
    });
  };

  const field = 'flex flex-col gap-1 font-mono text-[10px] uppercase tracking-[0.16em] text-mute';
  const sel = 'rounded-md border border-line bg-ink px-2 py-1.5 font-mono text-[12px] normal-case tracking-normal text-paper outline-none focus:border-soft';

  return (
    <div className="rounded-xl border border-dashed border-line p-5">
      <div className="mb-4 flex items-baseline justify-between">
        <div>
          <div className="font-display text-lg font-medium">Try to break it</div>
          <div className="text-[12px] text-soft">Drop any message into the queue at the current instant. The run replays from here with it included.</div>
        </div>
        {count > 0 && (
          <button type="button" onClick={onClear} className="font-mono text-[11px] text-soft underline-offset-4 hover:text-paper hover:underline">
            clear {count} injected
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <label className={field}>
          priority
          <div className="flex overflow-hidden rounded-md border border-line">
            {Array.from({ length: 8 }, (_, i) => (
              <button key={i} type="button" onClick={() => setP(i)} className={clsx('w-7 py-1.5 font-mono text-[12px] normal-case', p === i ? 'text-ink' : 'text-soft hover:text-paper')} style={p === i ? { background: pc(i) } : undefined}>
                {i}
              </button>
            ))}
          </div>
        </label>
        <label className={field}>
          type
          <select className={sel} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="unicast">unicast</option>
            <option value="broadcast">broadcast</option>
          </select>
        </label>
        <label className={field}>
          locked for
          <select className={sel} value={lock} onChange={(e) => setLock(Number(e.target.value))}>
            {[0, 1, 2, 3, 5, 8, 12].map((v) => <option key={v} value={v}>{v === 0 ? 'send now' : `${v} s`}</option>)}
          </select>
        </label>
        <label className={field}>
          formed
          <select className={sel} value={age} onChange={(e) => setAge(Number(e.target.value))}>
            {[0, 3, 6, 9, 11].map((v) => <option key={v} value={v}>{v === 0 ? 'just now' : `${v} s ago`}</option>)}
          </select>
        </label>
        <button type="button" onClick={fire} className="ml-auto rounded-md bg-paper px-4 py-2 text-[13px] font-medium text-ink transition hover:bg-amber">
          Inject at T+{s2(at)} s
        </button>
      </div>
    </div>
  );
}
