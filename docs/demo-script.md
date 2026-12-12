# Lastcall 3-minute live demo script

Live doc: https://claude.ai/artifact/1tKKNN3gnYTC4vVHyV16Ro · Deck: https://claude.ai/artifact/SEXLE3Tk9BPBrZR3Wbhyzi

One speaker drives the app, the other talks. Times are cumulative. Lines in quotes are what to say; everything else is what to click. Product name appears as **Lastcall**: swap it everywhere if you rename.

## Before you go on

- App open full screen, story mode reset, clock at 0. Deck open on slide 1 in another tab.
- Run Test 4 and Test 5 once privately so nothing loads for the first time on stage.
- Fill the app URL and team name on deck slide 13.
- Fallback: if the app freezes, switch to the deck (slides 6 to 9 cover the same ground) or play the video.

## 0:00 to 0:20 · The hook (deck slides 1 and 2)

"A flood sensor under a bridge gets three seconds of signal. In its queue: heartbeats, a firmware chunk, a city-wide sync that can't leave before 14:00:05, and one flood alarm. Send in arrival order and the alarm dies in the queue. Lastcall makes sure it doesn't."

## 0:20 to 0:40 · The rules (deck slides 3 and 4)

"The sponsor's spec has hard rules: priority, a 10-second life from formation that retries can't reset, scheduled broadcasts that must never go early, unicast and broadcast, and a capacity limit. Our design in one line: rules decide what may leave, ranking decides what leaves first."

## 0:40 to 1:50 · The five sponsor tests (switch to the app)

1. **Test 1, Priority.** Click it. "Mixed priorities go in, they leave high to low. Ties go to the nearest deadline."
2. **Test 2, Scheduled broadcast.** Click it, point at the lock. "Locked until its time. Watch: it leaves on that exact tick, not one before."
3. **Test 3, Expiry.** Click it. "Each message is a fuse burning toward 10 seconds. When it burns out, it's removed unsent, and the log says why."
4. **Test 4, Priority vs schedule.** Slow down here. "A priority-7 broadcast scheduled for later, and low-priority messages ready now. Priority doesn't let it jump its schedule, and it doesn't block the queue either. The low ones use the link, the broadcast goes the moment it unlocks."
5. **Test 5, Capacity.** Click it. "Queue full. We purge the dead first, then evict the weakest, or reject the newcomer if it's the weakest. Every eviction has a logged reason."

## 1:50 to 2:20 · The duel

Open the FIFO vs Lastcall duel and press play.

"Same messages, same signal windows, same clock. Left is arrival order, right is Lastcall. FIFO delivered none of the three critical messages; the flood alarm expired unsent. Lastcall delivered all three, the alarm 1.25 seconds after it formed, with the same ten frames." Point at the counters as you say it.

## 2:20 to 2:40 · Why panel and proof

Click any sent message to open the Why panel. "Every decision comes with a reason: its rank, its deadline, the rule that applied."

Open the proof drawer. "Four invariants checked on every tick: never late, never early, retries never extend life, never over capacity. All five sponsor scenarios pass, and the core survives a fuzz run of a million random events with zero violations."

If a judge is curious, hand them the "try to break it" injector: "Throw any traffic you like at it. The invariants are checked live."

## 2:40 to 3:00 · Close (deck slide 13)

"One pure core, driving the app, the tests and the fuzzer. Next stop is a C port, a real radio and an ESP32. Lastcall: nothing important dies in the queue."

Leave slide 13 up for questions.

## Likely judge questions

- **Why not just earliest-deadline-first?** Priority is a sponsor rule, so it ranks first. Deadline breaks ties, which is where EDF helps.
- **Can low priority starve?** There's an optional aging toggle. It's off for Test 1 so priority order is pure.
- **What happens on a failed send?** Only the next retry time moves, clamped to the deadline. The 10-second life never resets.
- **Will it fit on a device?** The core has no timers or I/O, so a fixed-memory C port with no malloc is our next step.
- **How big is the fuzz run?** One million random events in the app’s proof drawer, 200,000 on every repo test run. Zero violations.
- **Is it deterministic?** Yes. The clock is injected, so any run can be replayed tick by tick.
