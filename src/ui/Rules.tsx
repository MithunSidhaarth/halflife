const RULES = [
  {
    k: '01',
    t: 'A fuse, not a timer',
    d: 'Every message gets a deadline the moment it is formed: formation time + 10 s. It is computed once and never written again. A failed send schedules a retry, but the retry inherits the same deadline, and a retry that would land past it is dropped instead of queued.',
    code: 'deadline = formedAt + 10_000   // never reassigned',
  },
  {
    k: '02',
    t: 'Locked means locked',
    d: 'A scheduled broadcast is not eligible before its time, whatever its priority. While it waits, lower-priority messages that are ready use the link. The instant the lock opens, it competes on priority like everything else.',
    code: 'eligible = now < deadline && now >= scheduledAt && now >= nextRetryAt',
  },
  {
    k: '03',
    t: 'One total order',
    d: 'Among eligible messages: highest priority first, then the nearest deadline, then the oldest, then the id. No ties are left to chance, so the same input always produces the same output, byte for byte.',
    code: 'sort by  −priority, deadline, formedAt, id',
  },
  {
    k: '04',
    t: 'Full queue, explained',
    d: 'First, purge anything expired. If it is still full, the message least likely to ever matter goes: lowest priority, nearest its deadline. If the newcomer is that message, the newcomer is rejected. Every drop is logged with a reason a person can read.',
    code: 'victim = min(queue ∪ {new}) by priority, then deadline',
  },
];

export function Rules() {
  return (
    <section id="rules" className="mt-28 scroll-mt-20">
      <div className="mb-10 grid gap-6 md:grid-cols-[1fr_1.2fr] md:items-end">
        <h2 className="font-display text-[clamp(2rem,4vw,3.2rem)] font-medium leading-[1] tracking-[-0.03em]">
          Four rules.
          <br />
          <span className="text-soft">No exceptions.</span>
        </h2>
        <p className="max-w-xl text-[14px] leading-relaxed text-soft">
          The scheduler is a few hundred lines of pure TypeScript with an injected clock. It never reads the wall clock, so a
          time jump cannot stretch a lifetime, and it can tell the device when the next thing will happen so the radio can sleep
          until then.
        </p>
      </div>
      <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-2">
        {RULES.map((r) => (
          <article key={r.k} className="bg-panel p-7">
            <div className="font-mono text-[11px] text-amber">{r.k}</div>
            <h3 className="mt-3 font-display text-2xl font-medium tracking-tight">{r.t}</h3>
            <p className="mt-3 text-[14px] leading-relaxed text-soft">{r.d}</p>
            <code className="mt-5 block rounded-md border border-line bg-ink px-3 py-2 font-mono text-[11.5px] text-paper">{r.code}</code>
          </article>
        ))}
      </div>
    </section>
  );
}
