# Lastcall

**A message queue scheduler for devices that only get a few seconds of signal at a time. Every message knows its deadline.**

Track 1 · PS2 *The Short Window* · Smart Message Queue Scheduler

> This repo also holds **HALF-LIFE** (the site's home page at [lastcall-a9c.pages.dev](https://lastcall-a9c.pages.dev)): time-windowed keys for city commands, the EMBER cipher and an attack arena. See [src/halflife/README.md](src/halflife/README.md) and [docs/halflife-pitch-deck.md](docs/halflife-pitch-deck.md).

**Live:** [lastcall-a9c.pages.dev/lastcall](https://lastcall-a9c.pages.dev/lastcall) · [city hub](https://lastcall-a9c.pages.dev/?mode=hub) · [open on a phone](https://lastcall-a9c.pages.dev/?mode=device)

![Lastcall: the five sponsor tests run live in the browser](docs/media/hero.jpg)

## The problem

A flood sensor under a bridge gets three seconds of uplink, then nothing for a while. Its queue holds a flood alarm, a pile of heartbeats and a city-wide broadcast that must not go out before its time. A plain first-in-first-out queue spends those three seconds on heartbeats. The alarm sits behind them and dies in the queue.

Lastcall picks, at every instant, the most important message that is allowed to go and can still make it. When it can't keep something, it drops it on purpose and logs why.

![Same trace, same window: FIFO vs Lastcall](docs/media/duel.gif)

## The result

Both schedulers replay the same 16-second flood-sensor trace: 23 messages, three short signal windows, 450 ms per frame, so both get exactly 10 frames of airtime. Only the policy differs.

|                        | FIFO                       | Lastcall                      |
|------------------------|----------------------------|-------------------------------|
| Critical messages sent | **0 / 3**                  | **3 / 3**                     |
| Flood alarm            | expired unsent at 13.20 s  | sent 1.25 s after it formed   |
| Mean critical latency  | n/a                        | 1.9 s                         |
| Frames sent            | 10                         | 10                            |

![FIFO vs Lastcall in the app](docs/media/duel.jpg)

## How it meets the sponsor spec

| Sponsor requirement | How Lastcall does it |
|---|---|
| Priority | Priorities 0 to 7. Among eligible messages the highest goes first. |
| Formation time | Stored on every message. It sets the deadline and breaks ties between equal priorities. |
| 10 s lifetime, retries don't reset it | `deadline = formedAt + 10 s`, computed once and never written again. A failed send retries with the same deadline. A retry that would land past it is dropped. |
| Scheduled broadcast, never early | Eligible only when `now >= scheduledAt`, whatever its priority. While it waits it doesn't block the link. |
| Unicast and broadcast | Both are supported. Unicast has a destination, broadcast goes to `*`. |
| Capacity handling | Expired messages are purged first. If the queue is still full, the lowest-priority message nearest its deadline is evicted, or the newcomer is rejected if it ranks lowest. Every drop is logged with a reason. |

The ranking is one total order: priority (high first), then nearest deadline, then formation time, then id. It is fully deterministic. Time comes from an injected monotonic clock, never the wall clock, so a clock jump can't stretch a lifetime. `nextWake()` tells the device when the next message becomes eligible, so the radio can sleep until then.

## The five sponsor demo tests

Each one is a one-click view in the app that checks its own result, and also a test in `src/core/scheduler.test.ts`.

| # | Test | What you see |
|---|------|--------------|
| 01 | Priority scheduling | 5 messages queued while offline leave P7 → P6 → P4 → P2 → P1, regardless of arrival order |
| 02 | Scheduled broadcast | A P7 broadcast locked until T+4 s waits on an idle link, then goes at exactly 4.00 s |
| 03 | Message expiry | A message cut off mid-frame three times keeps its deadline. Everything is removed at formation + 10 s, unsent |
| 04 | Priority vs scheduled time | P1 telemetry uses the link while a P7 broadcast is locked. Once it unlocks, P7 goes next |
| 05 | Queue capacity | Capacity 8: an expired slot is reclaimed, a P6 evicts the lowest-value message, and a P0 is rejected, each with a reason |

| Priority scheduling | Queue capacity |
|---|---|
| ![Test 01](docs/media/priority.jpg) | ![Test 05](docs/media/capacity.jpg) |
| **Scheduled broadcast** | **Priority vs scheduled time** |
| ![Test 02](docs/media/broadcast.jpg) | ![Test 04](docs/media/eligibility.jpg) |

**Try to break it.** Under every test, inject a message with any priority, type, lock or age at the current instant, and the run replays with it included. **Why panel.** Click any message to see its eligibility checks, its rank, and why it was or wasn't sent.

## Proof

A seeded fuzzer throws random arrivals, failed sends, clock jumps, capacities and both overflow policies at the scheduler. After every step, an independent checker verifies five invariants: never early, never expired, never over capacity, never out of order, and the deadline is never moved.

- In the app: 1,000,000 events, **0 violations**, about 1.3 s in the browser (seed 2026). Any seed replays the same run.
- On every `npx vitest run`: 200,000 events, 0 violations.

![The proof drawer](docs/media/proof.jpg)

## Live mode: real phones, real airplane mode

The simulator proves the rules. Live mode shows them on real devices, with a real network as the signal window.

1. On the laptop, open [`/?mode=hub`](https://lastcall-a9c.pages.dev/?mode=hub). This is the city hub. It shows every device, what arrived, and every receipt for a dropped message.
2. On each phone, open [`/?mode=device`](https://lastcall-a9c.pages.dev/?mode=device). The phone runs the same `Scheduler` on its monotonic clock (`performance.now()`) and sends to the hub over HTTPS.
3. Turn on airplane mode. The window closes. Messages keep forming and their fuses keep burning. Turn it off, and the phone sends the most important message that can still make it first. Anything that expired while offline is reported to the hub as a drop receipt once the link is idle.
4. No phones to hand? Click **+5 virtual devices** on the hub. They run the same code in the browser tab, with a link that drops for 3 to 10 s at a time.

A device's link state is `navigator.onLine` plus whether its last request succeeded. The hub stores devices, delivered messages and drop receipts in three Supabase tables through the publishable key, so there is no server of our own.

## Explainer video and pitch

- **30-second cut with voiceover**: [video/explainer-30s.mp4](video/explainer-30s.mp4)
- **Explainer video** (95 s, 1080p): [video/explainer.mp4](video/explainer.mp4). It's built in [Remotion](https://www.remotion.dev/) from the source in `video/`.
- **Pitch deck** (13 slides, with speaker notes): [docs/pitch-deck.md](docs/pitch-deck.md) · [live deck](https://claude.ai/artifact/SEXLE3Tk9BPBrZR3Wbhyzi)
- **3-minute demo script** and likely judge questions: [docs/demo-script.md](docs/demo-script.md)

## Architecture

```
            ┌──────────────────────── src/core (pure TypeScript, no I/O) ───────────────────────┐
 arrivals → │ scheduler.ts  enqueue · purge · rank · dispatch · retry · nextWake · event log    │
            │ sim.ts        discrete-time device: scheduler + a radio that is sometimes up      │
            │ scenarios.ts  the five sponsor tests and the duel trace, each with its checks     │
            │ fuzz.ts       seeded fuzzer + invariant checker                                   │
            └───────────────────────────────────────┬───────────────────────────────────────────┘
                                                    │ same code
                           ┌────────────────────────┴────────────────────────┐
                    src/ui, src/live (React)                          vitest
             timeline · queue · Why panel ·                 sponsor tests · rules ·
             duel · proof · injector                         duel · 200k-event fuzz
```

The core has no timers and no I/O, so the exact code the tests check is the code the app runs. A fixed-memory C port for a microcontroller is the next step.

## Run it

```bash
npm i
npm run dev        # app on http://localhost:5173
npx vitest run     # 12 tests: 5 sponsor scenarios, rules, duel, 200k-event fuzz, live engine
npm run build
```

Lastcall lives at `/lastcall` (the root is the HALF-LIFE home). Deep links for recording: `/lastcall?view=duel&t=8000&play=0`. The views are `priority`, `broadcast`, `expiry`, `eligibility`, `capacity`, `duel` and `proof`.

Keys: space to play or pause, `r` to restart, `1` to `5` for the tests, `d` for the duel, `p` for the proof.

Stack: React 19, TypeScript, Vite, Tailwind, Framer Motion. The simulator runs entirely in the browser and installs as a PWA. Live mode uses Supabase as the hub's receiver.

## Next

1. Put the scheduler above a flaky ACK-and-retransmit UART link, so lost packets drive real retries.
2. Port the core to fixed-memory C99 and run it on an ESP32 with a real clock.
3. Predict the next signal window and plan sends into it.
