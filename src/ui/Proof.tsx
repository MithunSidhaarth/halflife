import clsx from 'clsx';
import { motion } from 'framer-motion';
import { useState } from 'react';
import { fuzz, type FuzzReport } from '../core/fuzz';

const INVARIANTS = [
  ['never early', 'no message leaves before its scheduled time'],
  ['never expired', 'no message leaves at or after formation + 10 s'],
  ['never over capacity', 'queue length never exceeds the limit'],
  ['never out of order', 'what leaves outranks everything else eligible at that instant'],
  ['deadline is fixed', 'retries never move a deadline'],
];

export function Proof() {
  const [seed, setSeed] = useState(2026);
  const [n, setN] = useState(1_000_000);
  const [rep, setRep] = useState<FuzzReport | null>(null);
  const [busy, setBusy] = useState(false);

  const go = () => {
    setBusy(true);
    setRep(null);
    setTimeout(() => {
      setRep(fuzz(seed, n));
      setBusy(false);
    }, 30);
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
      <div>
        <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-amber">proof, not claims</div>
        <h2 className="font-display text-3xl font-medium tracking-tight md:text-4xl">Throw a million random events at it.</h2>
        <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-soft">
          Random arrivals with random ages, priorities and schedules. Random sends, random failed sends with random back-off,
          random clock jumps, random capacities and both overflow policies. After every single step an independent checker
          verifies five rules. Pick any seed: the same seed always replays the same run.
        </p>
        <ul className="mt-6 space-y-2.5">
          {INVARIANTS.map(([k, v]) => (
            <li key={k} className="flex gap-3">
              <span className={clsx('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[3px] text-[9px]', rep ? (rep.violations.length ? 'bg-ember/20 text-ember' : 'bg-ok/15 text-ok') : 'bg-line text-mute')}>
                {rep ? (rep.violations.length ? '×' : '✓') : '·'}
              </span>
              <span className="text-[13px]"><span className="text-paper">{k}</span> <span className="text-soft">· {v}</span></span>
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-xl border border-line bg-panel p-6">
        <div className="flex flex-wrap items-end gap-4">
          <label className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">
            seed
            <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) | 0)} className="mt-1 block w-28 rounded-md border border-line bg-ink px-2 py-1.5 text-[13px] normal-case tracking-normal text-paper outline-none focus:border-soft" />
          </label>
          <label className="font-mono text-[10px] uppercase tracking-[0.18em] text-mute">
            events
            <select value={n} onChange={(e) => setN(Number(e.target.value))} className="mt-1 block rounded-md border border-line bg-ink px-2 py-1.5 text-[13px] normal-case tracking-normal text-paper outline-none">
              {[100_000, 1_000_000, 3_000_000].map((v) => <option key={v} value={v}>{v.toLocaleString()}</option>)}
            </select>
          </label>
          <button type="button" onClick={go} disabled={busy} className="ml-auto rounded-md bg-paper px-4 py-2 text-[13px] font-medium text-ink transition hover:bg-amber disabled:opacity-50">
            {busy ? 'running…' : 'Run fuzz'}
          </button>
        </div>

        <div className="mt-8 min-h-[220px]">
          {busy && <div className="font-mono text-[12px] text-soft">checking every step…</div>}
          {rep && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <div className={clsx('font-display text-6xl font-medium tracking-tight tabular', rep.violations.length ? 'text-ember' : 'text-ok')}>
                {rep.violations.length} <span className="text-2xl text-soft">violations</span>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-4 font-mono text-[12px] sm:grid-cols-3">
                <Kv k="events" v={rep.events.toLocaleString()} />
                <Kv k="sent" v={rep.dispatched.toLocaleString()} />
                <Kv k="expired" v={rep.expired.toLocaleString()} />
                <Kv k="evicted" v={rep.evicted.toLocaleString()} />
                <Kv k="rejected" v={rep.rejected.toLocaleString()} />
                <Kv k="time" v={`${(rep.ms / 1000).toFixed(2)} s`} />
              </div>
              {rep.violations.map((v) => <div key={v} className="mt-2 font-mono text-[11px] text-ember">{v}</div>)}
              <div className="mt-6 font-mono text-[10px] text-mute">seed {rep.seed} · rerun it and you get exactly this</div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.18em] text-mute">{k}</div>
      <div className="text-paper tabular">{v}</div>
    </div>
  );
}
