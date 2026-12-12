# Lastcall pitch deck and demo script

- Deck: https://claude.ai/artifact/SEXLE3Tk9BPBrZR3Wbhyzi
- Demo script doc: https://claude.ai/artifact/1tKKNN3gnYTC4vVHyV16Ro

Placeholders still to fill before presenting: [team name] on slide 14.

## Slide text

### 1. cover
Track 1 · PS2 · The Short Window
Lastcall
A message queue scheduler for links that are open for seconds, not minutes. Every message gets its last call, or a clean, logged goodbye.
msg #07 · ALARM · priority 7 · unicast → gateway
t − 2.4 s
Smart Message Queue Scheduler
01

> Notes: Open on the name and the one-line promise. Lastcall is a scheduler for the moments when a device can only talk for a few seconds. The bar at the bottom is how the app draws every message: a fuse that burns down to the message's 10-second deadline. Keep this slide under 10 seconds.

### 2. story
The story
A flood sensor gets three seconds of signal.
Under a bridge, the uplink opens for a moment, then drops. The queue holds an alarm, a pile of heartbeats, a firmware chunk and a city-wide sync that must not leave before 14:00:05.
HB · p1
HB · p1
HB · p1
FW chunk · p3
SYNC · broadcast · locked to 14:00:05
ALARM · p7
window open · 3.0 s
no signal
First-in-first-out spends the window on heartbeats. The alarm is still waiting when its 10-second life runs out.
Problem
02

> Notes: Tell it as a story. A river sensor, a link that opens for three seconds. Queue order is arrival order, so the heartbeats that arrived first go out first. The flood alarm, which arrived last, never makes it. That's the failure we built Lastcall to fix: in a short window, order is everything.

### 3. rules
The rules we built against
Six requirements, zero exceptions.
Requirement | The rule in the spec | How Lastcall enforces it
Priority | Every message has one; the scheduler must use it. | First key of the ranking, highest first.
Formation time | Age is measured from when the message was made. | Stamped once at creation, never rewritten.
10 s lifetime | Expired messages are removed, never processed. Retries don’t reset it. | Deadline = formed + 10 s, fixed. Purge runs before every pick.
Scheduled broadcast | Must not be processed before its time. | Locked until now ≥ scheduled time. Not even one tick early.
Unicast and broadcast | At least two message types. | Both, with destination or “all” on every message.
Capacity | Show what happens when the queue is full. | Purge, then evict the lowest-ranked, or reject the newcomer. Reason logged.
Source: sponsor problem statement, Track 1 PS2
03

> Notes: The public statement said “prioritize transmissions in short windows”. The sponsor's actual spec is a Smart Message Queue Scheduler with exactly these rules. We treated each one as a hard invariant, not a guideline. Point at the lifetime row: retries never reset the clock, which is the rule most teams will get wrong.

### 4. statement
The idea
Rank by what matters. Never break a rule to do it.
Rules decide what may leave. Ranking decides what leaves first.

> Notes: This is the whole design in one line. Two stages: a hard eligibility gate made of the sponsor's rules, then a ranking among whatever passes. Priority never overrides a rule. That's why a high-priority scheduled broadcast still waits for its time.

### 5. engine
The engine
Every tick, four steps. In this order.
01 · PURGE
Drop the dead
Anything with now ≥ deadline leaves the queue unsent, with a logged reason.
02 · GATE
Check the rules
Eligible only if alive, past its scheduled time and past its retry backoff.
03 · RANK
Order the living
Priority high to low, then nearest deadline, then oldest, then id.
04 · SEND
Send or retry
A failed send moves only the retry time. The deadline never moves.
eligible
(m) = now < m.formed + 10 s  ∧  now ≥ m.scheduledAt  ∧  now ≥ m.nextRetry
rank
(m) = ( −m.priority, m.deadline, m.formed, m.id )
Same core drives the app and the tests
05

> Notes: Walk the four steps left to right. Purge first, so nothing expired can ever be picked. Then the gate, which is three sponsor rules as one boolean. Only then ranking. The last card is the subtle one: a retry pushes the next attempt back, clamped to the deadline, but never extends the message's life. The two lines at the bottom are the entire policy, and they are deterministic: same inputs, same order, every time.

### 6. tests
Built to the sponsor’s demo
Five tests. Five buttons. One click each.
Test | What the judges asked for | What you see in Lastcall
01 | Priority scheduling | Mixed priorities go in; they leave high to low, ties by nearest deadline.
02 | Scheduled broadcast | A broadcast stays locked until its time, then leaves on that tick, not before.
03 | Message expiry | Fuses burn out at 10 s; the message is removed unsent and the log says why.
04 | Priority vs scheduled time | Low-priority messages go now; the high-priority broadcast waits for its time.
05 | Queue capacity | At the limit: purge, then evict the weakest or reject the newcomer, with a reason.
Each test runs on a deterministic clock, so it replays the same way every time
06

> Notes: This is the slide that maps to the judging sheet. The sponsor listed five demonstrations; the app has a button for each, named the same way. Each one runs on a simulated clock, so judges can replay it, pause it, and step it tick by tick. If time is short in the live demo, run Test 4 and Test 5: they show the most judgment.

### 7. test4
Test 04, up close
High priority doesn’t mean early.
[timeline diagram]
The gate runs before the ranking, so p7 can’t jump its schedule. Lower priorities use the idle link meanwhile. Nothing is wasted, nothing is early.
Illustrative run at 0.5 s per send slot
07

> Notes: Test 4 is where most schedulers get it wrong in one of two ways: either the high-priority broadcast leaves early because priority wins, or it blocks the whole queue while it waits. Lastcall does neither. Locked messages simply aren't candidates yet, so the link keeps working on what is eligible, and the broadcast goes the tick it unlocks.

### 8. duel
The duel
Same queue. Same windows. Two schedulers.
FIFO · arrival order
0 / 3
critical messages delivered
13.2 s
flood alarm expires unsent
Ten frames sent, all in arrival order. The alarm never gets one.
LASTCALL · gate, then rank
3 / 3
critical messages delivered
1.25 s
flood alarm, formed to sent
The same ten frames, spent on what matters. Mean critical latency: 1.9 s.
Same bandwidth, different choices. Both replay one 16-second trace side by side: 23 messages, three signal windows, 450 ms per frame.
Figures from the app’s default duel trace
08

> Notes: Switch to the app here if the demo is live. Both lanes get the identical 16-second trace: 23 messages, three short signal windows, 450 milliseconds per frame. Both send exactly ten frames, so bandwidth is equal; only the policy differs. FIFO delivers none of the three critical messages, and the flood alarm expires unsent at 13.2 seconds. Lastcall delivers all three, the alarm 1.25 seconds after it formed, with a mean critical latency of 1.9 seconds.

### 9. live
Not a simulation
Your phone is the sensor. Airplane mode is the window.
01 · PHONE
A real device
Open it in device mode: an SOS button, a water-rising alert, and a shake alarm read from the accelerometer.
02 · WINDOW
Real signal loss
Airplane mode on: messages queue and burn on the phone. Off: Lastcall picks what leaves first.
03 · NETWORK
Sent for real
Over the live network to a cloud receiver. A retried message is stored once per device, never twice.
04 · CITY HUB
The fleet, live
A radar of every device. Each row is re-checked: nothing sent after its deadline, no broadcast sent early.
Need scale? One click adds five virtual devices to the hub, running the same core.
Device mode on any phone · hub on the big screen
09

> Notes: This is where we hand a judge a phone. The phone runs the scheduler itself. Airplane mode is the short window, for real: switch it on, press SOS, shake the phone, trigger water rising, and the messages queue up and burn on screen. Switch it off and watch the hub: the SOS lands first. The hub re-checks every row it receives against the rules: nothing sent after its deadline, no broadcast sent before its time. Retries are stored once per device and message id, so a flaky network can’t double-count an alarm.

### 10. why
Explainable by default
Every decision comes with a reason you can read.
14:00:01.500  SEND   #07 ALARM p7
highest priority among 4 eligible
14:00:02.000  SEND   #02 HB p1
tie on p1, nearest deadline wins
14:00:02.500  HOLD   #11 SYNC p7    locked until 14:00:05.000
14:00:10.400  DROP   #01 HB p1
expired: formed 14:00:00.400 + 10 s
14:00:11.000  EVICT  #09 HB p1
queue full (32/32), lowest rank evicted for #15 p6
The Why panel answers the judge’s question, “why did that one go first?”, by clicking any message.
Example of the app’s decision log format
10

> Notes: A scheduler that can't explain itself is hard to trust and hard to debug in the field. Every send, hold, drop, eviction and rejection is written with the rule that caused it. In the app, click any message and the Why panel shows its rank, its deadline, and the exact reason it went when it did.

### 11. arch
Architecture
One pure core, from phone to city hub.
PHONE · DEVICE MODE
Sensors + scheduler
The TypeScript core runs on the phone with the real clock. No timers or I/O inside, so every run can be replayed.
RECEIVER
Supabase ingest
Idempotent: each device and message id is stored once, so retries never double-count.
CITY HUB
Live fleet view
Radar, per-device feed, live rule checks on every row, and virtual devices for scale.
PROOF
Five sponsor scenarios, invariant checks every tick, 1,000,000-event fuzz. React, Vite and Framer Motion on top.
Repo: github.com/MithunSidhaarth/lastcall
11

> Notes: The same core runs everywhere. On the phone it schedules real sensor messages against real signal loss. The receiver deduplicates by device and message id, so retries never double-count. The hub re-checks every row it receives against the sponsor’s rules: nothing sent after its deadline, no broadcast sent before its time. Underneath it all is the test suite and the million-event fuzz.

### 12. proof
Proof, not promises
Four invariants, checked on every tick.
NEVER LATE
No message is processed at or after formed + 10 s.
NEVER EARLY
No scheduled broadcast is processed before its time.
NO SECOND LIFE
A retry never moves a message’s deadline.
NEVER OVER
The queue never holds more than its capacity.
5 / 5
sponsor scenarios passing [confirm]
1M · 0
random events fuzzed · invariant violations
Try to break it: inject your own traffic in the app
12

> Notes: The sponsor's rules become four invariants. They're asserted after every single tick, in the scenario tests and in a fuzz run of one million random events with zero violations. If asked: the proof drawer in the app runs 1M events; the repo’s unit test runs 200k on every test run. Open the proof drawer in the app to show the live test results, and confirm the 5 of 5 before presenting.

### 13. next
What’s next
From phones in a hall to the riverbank.
01 · REAL LINK
Under a flaky radio
Put the scheduler above an ACK-and-retransmit link, so lost packets feed real retries.
02 · ON DEVICE
From phones to ESP32
Port the pure core to dependency-free C99, no malloc, and put it on a real field sensor.
03 · SMARTER WINDOWS
Predict the next window
Learn when the link tends to open, and hold low-value traffic for it to save power.
Anywhere a link is short or rare: flood and wildfire sensors, rail and mine telemetry, satellite IoT passes, disaster mesh.
Roadmap
13

> Notes: Keep this short. The core is built to sit under a real link layer and on real hardware; both are the obvious next steps. The third is where it gets interesting: if you can predict the window, you can plan what to send before it opens. Close by naming the places this matters.

### 14. close
Lastcall
Nothing important dies in the queue.
Live demo: lastcall-a9c.pages.dev/lastcall
Code: github.com/MithunSidhaarth/lastcall
Team: [team name]

> Notes: End on the line, then go straight to questions. Leave this slide up during Q and A so the links stay visible. Likely questions: why not earliest-deadline-first alone (priority is a sponsor rule, so it ranks first and deadline breaks ties); what about starvation (there's an optional aging toggle, off for Test 1 so priority order is pure); will it run on a microcontroller (the core has no timers or I/O, so a fixed-memory C port is the next step).
