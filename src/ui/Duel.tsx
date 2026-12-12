import clsx from 'clsx';
import { motion } from 'framer-motion';
import { metrics, type SimResult } from '../core/sim';
import { Timeline } from './Timeline';
import { s2 } from './lib';

export function Duel({ fifo, lastcall, t, selected, onSelect }: { fifo: SimResult; lastcall: SimResult; t: number; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <div className="grid min-w-0 gap-6">
      <Lane name="FIFO" sub="first in, first out. Respects expiry and schedules, ignores priority." result={fifo} t={t} selected={selected} onSelect={onSelect} />
      <Lane name="Lastcall" sub="priority, then nearest deadline. Same trace, same windows, same radio." result={lastcall} t={t} selected={selected} onSelect={onSelect} hero />
    </div>
  );
}

function Lane({ name, sub, result, t, hero, selected, onSelect }: { name: string; sub: string; result: SimResult; t: number; hero?: boolean; selected: string | null; onSelect: (id: string) => void }) {
  const m = metrics(result, t);
  const alarm = result.tracks.find((x) => x.id === 'F-99')!;
  const alarmDone = alarm.endAt !== null && t >= alarm.endAt;
  const critLost = result.tracks.some((x) => x.input.priority >= 6 && x.outcome !== 'delivered' && x.endAt !== null && t >= x.endAt);
  return (
    <div className={clsx('rounded-xl border p-5', hero ? 'border-amber/30 bg-panel' : 'border-line bg-panel/60')}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className={clsx('font-display text-2xl font-semibold tracking-tight', hero ? 'text-amber' : 'text-paper')}>{name}</div>
          <div className="text-[12px] text-soft">{sub}</div>
        </div>
        <div className="flex gap-6">
          <Stat label="critical sent" value={`${m.criticalDelivered}/${m.criticalTotal}`} tone={critLost ? 'bad' : m.criticalTotal > 0 && m.criticalDelivered === m.criticalTotal ? 'ok' : 'neutral'} />
          <Stat label="sent" value={String(m.delivered)} />
          <Stat label="expired unsent" value={String(m.expired)} />
          <div className="min-w-[11rem]">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">flood alarm</div>
            <motion.div key={String(alarmDone)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={clsx('font-mono text-[13px]', !alarmDone ? 'text-soft' : alarm.outcome === 'delivered' ? 'text-sky' : 'text-ember')}>
              {t < alarm.arrivedAt ? 'not raised yet' : !alarmDone ? 'waiting…' : alarm.outcome === 'delivered' ? `sent, ${s2(alarm.endAt! - alarm.input.formedAt)} s after it formed` : `expired unsent at ${s2(alarm.endAt!)} s`}
            </motion.div>
          </div>
        </div>
      </div>
      <div className="overflow-x-auto"><div className="min-w-[760px]">
        <Timeline result={result} t={t} dense selected={selected} onSelect={onSelect} />
      </div></div>
    </div>
  );
}

function Stat({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: 'ok' | 'bad' | 'neutral' }) {
  return (
    <div>
      <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">{label}</div>
      <div className={clsx('font-display text-2xl font-medium tabular', tone === 'ok' ? 'text-ok' : tone === 'bad' ? 'text-ember' : 'text-paper')}>{value}</div>
    </div>
  );
}
