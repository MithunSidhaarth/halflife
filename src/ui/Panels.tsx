import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import { eligibility, type SchedEvent } from '../core/scheduler';
import { frameAt, type SimResult } from '../core/sim';
import type { Check } from '../core/scenarios';
import { pc, policyOf, rankFrame, s1, s2, stateAt } from './lib';

/* ---------------- Queue: the slots, in the order they would leave ---------------- */

export function QueuePanel({ result, t, selected, onSelect }: { result: SimResult; t: number; selected: string | null; onSelect: (id: string) => void }) {
  const f = frameAt(result, t);
  const { eligible, waiting } = rankFrame(f, policyOf(result));
  const cap = result.capacity;
  const used = f.queue.length;
  const empty = Math.max(0, Math.min(cap, 10) - used);

  return (
    <section className="flex flex-col">
      <Header label="Queue" right={<span className="tabular">{used}/{cap}</span>} />
      <div className="mb-3 flex gap-[3px]">
        {Array.from({ length: cap }, (_, i) => (
          <div key={i} className={clsx('h-1 flex-1 rounded-full transition-colors', i < used ? (used === cap ? 'bg-ember' : 'bg-paper/70') : 'bg-line')} />
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <AnimatePresence initial={false} mode="popLayout">
          {f.inflight && (
            <Slot key={f.inflight.id} id={f.inflight.id} result={result} t={t} tag="ON AIR" tagClass="text-ink bg-sky" selected={selected} onSelect={onSelect} />
          )}
          {eligible.map((m, i) => (
            <Slot key={m.id} id={m.id} result={result} t={t} tag={i === 0 && !f.inflight && f.linkUp ? 'NEXT' : `#${i + 1}`} tagClass={i === 0 ? 'text-ink bg-paper' : 'text-soft bg-line'} selected={selected} onSelect={onSelect} />
          ))}
          {waiting.map((m) => (
            <Slot
              key={m.id}
              id={m.id}
              result={result}
              t={t}
              tag={t < m.scheduledAt ? `LOCKED ${s1(m.scheduledAt - t)}s` : `RETRY ${s1(m.nextRetryAt - t)}s`}
              tagClass={t < m.scheduledAt ? 'text-sky border border-sky/50' : 'text-amber border border-amber/50'}
              selected={selected}
              onSelect={onSelect}
            />
          ))}
        </AnimatePresence>
        {Array.from({ length: empty }, (_, i) => (
          <div key={`e${i}`} className="h-9 rounded-md border border-dashed border-line/70" />
        ))}
      </div>
    </section>
  );
}

function Slot({ id, result, t, tag, tagClass, selected, onSelect }: { id: string; result: SimResult; t: number; tag: string; tagClass: string; selected: string | null; onSelect: (id: string) => void }) {
  const tr = result.tracks.find((x) => x.id === id)!;
  const left = Math.max(0, tr.deadline - t);
  const frac = left / 10_000;
  const color = pc(tr.input.priority);
  return (
    <motion.button
      layout
      type="button"
      onClick={() => onSelect(id)}
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, scale: 0.92, filter: 'blur(6px)', transition: { duration: 0.35 } }}
      transition={{ type: 'spring', stiffness: 500, damping: 40 }}
      className={clsx(
        'relative flex h-9 items-center gap-2.5 overflow-hidden rounded-md border bg-card px-2.5 text-left',
        selected === id ? 'border-paper/60' : 'border-line',
      )}
    >
      <div className="absolute inset-y-0 left-0 opacity-[0.13]" style={{ width: `${frac * 100}%`, background: color }} />
      <span className="relative h-5 w-1 rounded-full" style={{ background: color }} />
      <span className="relative font-mono text-[11px] text-paper">{id}</span>
      <span className="relative truncate text-[11px] text-soft">{tr.input.label}</span>
      <span className="relative ml-auto font-mono text-[10px] text-mute tabular">{s1(left)}s</span>
      <span className={clsx('relative rounded-[3px] px-1.5 py-px font-mono text-[9px] tracking-wider', tagClass)}>{tag}</span>
    </motion.button>
  );
}

/* ---------------- Why: the scheduler explaining itself ---------------- */

export function WhyPanel({ result, t, id }: { result: SimResult; t: number; id: string | null }) {
  const tr = id ? result.tracks.find((x) => x.id === id) : undefined;
  if (!tr) {
    return (
      <section>
        <Header label="Why?" />
        <p className="text-[13px] leading-relaxed text-soft">
          Click any message, on the timeline or in the queue, and the scheduler will tell you why it is where it is.
        </p>
      </section>
    );
  }
  const f = frameAt(result, t);
  const st = stateAt(tr, f, t);
  const m = f.queue.find((q) => q.id === tr.id);
  const { eligible } = rankFrame(f, policyOf(result));
  const rank = eligible.findIndex((x) => x.id === tr.id);
  const ahead = rank > 0 ? eligible[rank - 1] : undefined;
  const el = m ? eligibility(m, t) : undefined;
  const sched = tr.input.scheduledAt ?? 0;

  return (
    <section>
      <Header label="Why?" right={<span className="font-mono text-paper">{tr.id}</span>} />
      <div className="mb-3 flex items-baseline gap-2">
        <span className="font-display text-xl font-medium">{tr.input.label}</span>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 font-mono text-[11px]">
        <dt className="text-mute">priority</dt><dd>P{tr.input.priority} {tr.input.kind}{tr.input.kind === 'unicast' ? ` → ${tr.input.dest ?? 'gw'}` : ' → all'}</dd>
        <dt className="text-mute">formed</dt><dd className="tabular">T+{s2(tr.input.formedAt)}s</dd>
        <dt className="text-mute">deadline</dt><dd className="tabular">T+{s2(tr.deadline)}s <span className="text-mute">(formed + 10 s, fixed)</span></dd>
        {sched > 0 && (<><dt className="text-mute">scheduled</dt><dd className="tabular">T+{s2(sched)}s</dd></>)}
        <dt className="text-mute">attempts</dt><dd className="tabular">{tr.sends.filter((s) => s.start <= t).length}</dd>
      </dl>

      <div className="mt-4 space-y-1.5">
        <Gate ok={t < tr.deadline} label="alive" detail={t < tr.deadline ? `${s1(tr.deadline - t)} s of life left` : 'lifetime over'} />
        <Gate ok={t >= sched} label="schedule" detail={sched === 0 ? 'immediate' : t >= sched ? 'unlocked' : `locked for ${s1(sched - t)} s more`} />
        <Gate ok={!m || t >= m.nextRetryAt} label="retry" detail={m && t < m.nextRetryAt ? `backing off for ${s1(m.nextRetryAt - t)} s` : 'no back-off'} />
      </div>

      <div className="mt-4 rounded-md border border-line bg-ink/60 p-3 text-[12.5px] leading-relaxed text-soft">
        {verdict()}
      </div>
    </section>
  );

  function verdict() {
    if (!tr) return null;
    switch (st) {
      case 'pending': return <>Not formed yet. It arrives at T+{s2(tr.arrivedAt)} s.</>;
      case 'on-air': return <><b className="text-sky">On air now.</b> It ranked first among everything eligible when the radio was free.</>;
      case 'delivered': case 'expired': case 'evicted': case 'rejected':
        return <><b className={st === 'delivered' ? 'text-sky' : 'text-amber'}>{st[0].toUpperCase() + st.slice(1)} at T+{s2(tr.endAt!)} s.</b> {tr.reason}.</>;
      case 'locked': return <><b className="text-sky">Waiting on its schedule.</b> Priority does not matter until the lock opens: a scheduled broadcast is never sent early.</>;
      case 'backoff': return <><b className="text-amber">Backing off after a failed send.</b> The retry keeps the original deadline, so the back-off eats into its life.</>;
      default:
        if (!el?.eligible) return null;
        if (rank === 0) return f.linkUp ? <>Eligible and ranked <b className="text-paper">first</b>. It goes as soon as the radio is free.</> : <>Eligible and ranked <b className="text-paper">first</b>, but there is no signal. It goes the moment the link opens.</>;
        return <>Eligible, ranked <b className="text-paper">#{rank + 1}</b> of {eligible.length}. {ahead && <>Behind {ahead.id} because {why(ahead, m!)}.</>}</>;
    }
  }

  function why(a: NonNullable<typeof m>, b: NonNullable<typeof m>) {
    if (policyOf(result) === 'fifo') return 'it arrived earlier (FIFO looks at nothing else)';
    if (a.priority !== b.priority) return `P${a.priority} beats P${b.priority}`;
    if (a.deadline !== b.deadline) return `same priority and its deadline is sooner (T+${s2(a.deadline)} s vs T+${s2(b.deadline)} s)`;
    return 'same priority and deadline, so the lower id goes first';
  }
}

function Gate({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex items-center gap-2.5 font-mono text-[11px]">
      <span className={clsx('grid h-4 w-4 place-items-center rounded-[3px] text-[9px]', ok ? 'bg-ok/15 text-ok' : 'bg-amber/15 text-amber')}>{ok ? '✓' : '–'}</span>
      <span className="w-16 text-mute">{label}</span>
      <span className="text-soft">{detail}</span>
    </div>
  );
}

/* ---------------- Verdict: the sponsor's test, checked ---------------- */

export function Verdict({ checks, done, modified }: { checks: Check[]; done: boolean; modified?: boolean }) {
  const pass = checks.every((c) => c.ok);
  return (
    <section>
      <Header
        label={modified ? 'Result · your run' : 'Result'}
        right={
          modified ? (
            <span className="font-mono text-[10px] text-mute">checks are for the original scenario</span>
          ) : done ? (
            <motion.span initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={clsx('rounded-[3px] px-1.5 py-px font-mono text-[10px] tracking-wider', pass ? 'bg-ok text-ink' : 'bg-ember text-ink')}>
              {pass ? 'PASS' : 'FAIL'}
            </motion.span>
          ) : (
            <span className="font-mono text-[10px] text-mute">running</span>
          )
        }
      />
      <ul className="space-y-2.5">
        {checks.map((c, i) => (
          <motion.li
            key={c.label}
            initial={false}
            animate={{ opacity: done ? 1 : 0.35 }}
            transition={{ delay: done ? i * 0.12 : 0 }}
            className="flex gap-2.5"
          >
            <span className={clsx('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[3px] text-[9px]', !done ? 'bg-line text-mute' : c.ok ? 'bg-ok/15 text-ok' : 'bg-ember/20 text-ember')}>
              {done ? (c.ok ? '✓' : '×') : '·'}
            </span>
            <div>
              <div className="text-[13px] text-paper">{c.label}</div>
              {done && <div className="font-mono text-[10.5px] text-mute">{c.detail}</div>}
            </div>
          </motion.li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------- Log ---------------- */

const TYPE_STYLE: Record<string, string> = {
  enqueue: 'text-soft', dispatch: 'text-paper', deliver: 'text-sky', retry: 'text-amber',
  expire: 'text-amber', evict: 'text-ember', reject: 'text-ember',
};

export function EventLog({ log, t, onSelect }: { log: SchedEvent[]; t: number; onSelect: (id: string) => void }) {
  const shown = log.filter((e) => e.t <= t).slice(-9).reverse();
  return (
    <section>
      <Header label="Decision log" right={<span className="tabular">{log.filter((e) => e.t <= t).length} entries</span>} />
      <ol className="space-y-1 font-mono text-[11px]">
        <AnimatePresence initial={false}>
          {shown.map((e) => (
            <motion.li
              key={`${e.t}-${e.type}-${e.id}`}
              layout
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="grid cursor-pointer grid-cols-[3.2rem_4.5rem_3rem_1fr] gap-2 hover:bg-paper/[0.03]"
              onClick={() => onSelect(e.id)}
            >
              <span className="text-mute tabular">{s2(e.t)}</span>
              <span className={clsx('uppercase tracking-wider', TYPE_STYLE[e.type])}>{e.type}</span>
              <span className="text-paper">{e.id}</span>
              <span className="truncate text-soft" title={e.reason}>{e.reason}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}

export function Header({ label, right }: { label: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.2em] text-mute">
      <span>{label}</span>
      {right && <span className="normal-case tracking-normal">{right}</span>}
    </div>
  );
}
