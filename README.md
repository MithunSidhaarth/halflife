# Lastcall

A message queue scheduler for devices that only get a few seconds of signal at a time.
Every message knows its deadline.

Track 1, *The Short Window*: Smart Message Queue Scheduler.

## The rules

1. **Fixed lifetime.** `deadline = formedAt + 10 s`, computed once. A failed send schedules a retry with the same deadline. A retry that would land past it is dropped.
2. **Eligibility.** A message can be sent only if `now < deadline`, `now >= scheduledAt` and `now >= nextRetryAt`. Scheduled broadcasts are never sent early, whatever their priority.
3. **Order.** Among eligible messages: priority (high first), then nearest deadline, then formation time, then id. Fully deterministic.
4. **Full queue.** Purge expired messages first. If still full, evict the lowest-priority message nearest its deadline, or reject the newcomer if it ranks lowest. Every drop is logged with a reason.

Unicast and broadcast are both supported. Time is an injected monotonic clock, never wall time, so a clock jump cannot extend a lifetime. `nextWake()` tells the device when the next message becomes eligible, so the radio can sleep until then.

## The five sponsor tests

Each one is a one-click view in the app and a test in `src/core/scheduler.test.ts`.

| # | Test | What the app shows |
|---|------|--------------------|
| 01 | Priority scheduling | 5 messages queued while offline leave P7 → P6 → P4 → P2 → P1 |
| 02 | Scheduled broadcast | A P7 broadcast locked until T+4 s waits on an idle link, then goes at exactly 4.00 s |
| 03 | Message expiry | A message cut off mid-frame three times keeps its deadline; everything is removed at formation + 10 s, unsent |
| 04 | Priority vs scheduled time | P1 telemetry uses the link while a P7 broadcast is locked; once unlocked, P7 jumps the line |
| 05 | Queue capacity | Capacity 8: an expired slot is reclaimed, a P6 evicts the lowest-value message, a P0 is rejected, each with a reason |

Beyond the tests:

- **FIFO vs Lastcall.** The same flood-sensor trace and the same three short signal windows through both schedulers. FIFO delivers 0 of 3 critical messages; Lastcall delivers all 3, the flood alarm 1.25 s after it formed.
- **Proof.** A seeded fuzzer runs up to 3 million random events in the browser and checks five invariants after every step: never early, never expired, never over capacity, never out of order, deadline never moved.
- **Why panel.** Click any message to see its eligibility checks, its rank and the reason it was or wasn't sent.

## Run it

```bash
npm i
npm run dev        # app on http://localhost:5173
npx vitest run     # 5 sponsor scenarios, rule tests, duel, 200k-event fuzz
npm run build
```

Deep links for recording: `?view=duel&t=8000&play=0` (views: `priority`, `broadcast`, `expiry`, `eligibility`, `capacity`, `duel`, `proof`).

Keys: space play/pause, `r` restart, `1`–`5` tests, `d` duel, `p` proof.

## Layout

```
src/core/scheduler.ts   the scheduler (pure, no I/O)
src/core/sim.ts         discrete-time device: scheduler + a radio that is sometimes up
src/core/scenarios.ts   the five sponsor tests and the duel trace, with their checks
src/core/fuzz.ts        seeded fuzzer and invariant oracle
src/ui/                 timeline, queue, Why panel, duel, proof
```

Stack: React, TypeScript, Vite, Tailwind, Framer Motion. Everything runs in the browser, with no backend.
