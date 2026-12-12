# Lastcall 3-minute live demo script

Live doc: https://claude.ai/artifact/1tKKNN3gnYTC4vVHyV16Ro · Deck: https://claude.ai/artifact/SEXLE3Tk9BPBrZR3Wbhyzi

Two people: the **driver** runs the hub and deck on the big screen, the **speaker** talks and hands a judge a phone. Times are cumulative. Lines in quotes are what to say. Product name appears as **Lastcall**: swap it everywhere if you rename.

## Before you go on

- Big screen: the city hub at `https://lastcall-a9c.pages.dev/lastcall?mode=hub`, deck in another tab on slide 1.
- Two phones on `https://lastcall-a9c.pages.dev/lastcall?mode=device`, charged, screen lock off, with mobile data or Wi-Fi on. One is for the judge, one is yours as a backup.
- Do one full airplane-mode cycle on each phone privately so the first send on stage isn't the first send ever.
- Fill the team name on deck slide 14.
- Fallback if the venue network dies: click **+5 virtual devices** on the hub, then switch to the in-app duel and the five sponsor test buttons (deck slides 6 to 8 cover the same ground).

## 0:00 to 0:20 · The hook (deck slides 1 and 2)

"A flood sensor under a bridge gets three seconds of signal. In its queue: heartbeats, a firmware chunk, a city-wide sync that can't leave early, and one flood alarm. Send in arrival order and the alarm dies in the queue. Lastcall makes sure it doesn't."

## 0:20 to 0:35 · The rules (deck slides 3 and 4)

"The sponsor's spec has hard rules: priority, a 10-second life from formation that retries can't reset, scheduled broadcasts that never go early, unicast and broadcast, and a capacity limit. Rules decide what may leave. Ranking decides what leaves first."

## 0:35 to 1:35 · A judge holds the sensor (live, deck slide 9 as backdrop)

1. Hand a judge the phone. "This phone is now a field sensor. It runs the scheduler itself."
2. "Please switch on airplane mode. That's the river sensor losing signal, for real."
3. "Now press SOS, tap water rising, and give the phone a shake." Point at the phone: "Every message is queued on the device, each one a fuse burning toward its 10-second deadline."
4. "Switch airplane mode off. That's the window opening." Point at the hub: "The SOS lands first, then the rest by priority. The radar lights up on the city hub."
5. Point at the hub's checks: "The hub re-checks every row it receives against the rules: nothing sent after its deadline, no broadcast sent before its time. And if the network retries, the message is stored once, not twice."
6. If there's time, have them do it again but wait past 10 seconds: "That telemetry reading burned out. It never reached the server, and the phone logs why."
7. Click **+5 virtual devices**. "Same core, five more sensors. This is the city's view of the fleet."

## 1:35 to 2:10 · The sponsor tests and the duel

- "Every rule in the spec has a one-click test." Click **Test 4**: "A priority-7 broadcast scheduled for later, low-priority messages ready now. Priority doesn't let it jump its schedule, and it doesn't block the queue. It goes the tick it unlocks." Click **Test 5**: "Queue full: purge the dead, then evict the weakest or reject the newcomer, with a logged reason."
- Open the duel. "Same messages, same signal windows, same ten frames. FIFO gets none of the three critical messages out, and the flood alarm expires unsent. Lastcall gets all three, the alarm 1.25 seconds after it formed."

## 2:10 to 2:40 · Why panel and proof

Click any sent message to open the Why panel. "Every decision comes with a reason: its rank, its deadline, the rule that applied."

Open the proof drawer. "Four invariants checked on every tick: never late, never early, retries never extend life, never over capacity. All five sponsor scenarios pass, and the core survives a million random events with zero violations."

If a judge is curious, hand them the "try to break it" injector: "Throw any traffic you like at it. The invariants are checked live."

## 2:40 to 3:00 · Close (deck slide 14)

"One pure core: scheduling on the phone, stored once in the cloud, re-checked and watched by the city hub. Next stop is a C port on a real field sensor. Lastcall: nothing important dies in the queue."

Leave slide 14 up for questions, and let the judge keep the phone.

## Likely judge questions

- **Is the phone really offline, or faking it?** Really offline. Airplane mode cuts the radio; the queue and the deadlines live on the phone.
- **Why trust the phone's clock?** Today the hub re-checks each row's reported send time against its deadline and schedule and shows any violation. Checking arrival time on the server, independent of the phone's clock, is a next step.
- **What if the network sends something twice?** Ingest is idempotent on device and message id: a retry is stored once.
- **Why not just earliest-deadline-first?** Priority is a sponsor rule, so it ranks first. Deadline breaks ties, which is where EDF helps.
- **Can low priority starve?** There's an optional aging toggle. It's off for Test 1 so priority order is pure.
- **What happens on a failed send?** Only the next retry time moves, clamped to the deadline. The 10-second life never resets.
- **How big is the fuzz run?** One million random events in the app's proof drawer, 200,000 on every repo test run. Zero violations.
- **Will it run on a microcontroller?** The core has no timers or I/O, so a fixed-memory C port with no malloc is our next step.
