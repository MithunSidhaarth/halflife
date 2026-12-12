# HALF-LIFE pitch deck

- Deck: https://claude.ai/artifact/5q7UTDCGTHnG8fyrtnawyD
- Demo script doc: https://claude.ai/artifact/B1y5oHDm42JrSyCzDCxrXZ

Placeholders still to fill from the build: anything in [__] or [confirm from build], [app URL], [device], [team name].

## Slide text

### 1. cover
Track 1 · PS2 namesake · one frame for PS1, PS2, PS3 and the cipher
HALF-LIFE
City commands that are born late and die on time. A message’s key exists only inside its window: too early, it can’t be opened; too late, the key is gone.
EVACUATE · broadcast · key k₄₂ · erased in
10 s → 0
Secure, time-bound city commands
01

> Notes: Open on the name and the promise. HALF-LIFE is a way to send city commands, sirens, signals, evacuation orders, where the key to read a message only exists inside the time window the message is valid. The bar is a key decaying. Keep this slide to ten seconds.

### 2. dallas
The problem
April 2017, just before midnight. Every siren in Dallas goes off.
156
outdoor emergency sirens, triggered by a radio signal nobody authorised
Sirens, traffic signals and transit signs still act on whatever arrives. A recorded command works tomorrow as well as it worked today.
Dallas, Texas, 7 April 2017
02

> Notes: This really happened. In April 2017 a radio signal set off all 156 outdoor sirens in Dallas in the middle of the night. The systems that run a city, sirens, signals, signs, mostly accept any well-formed command, whenever it arrives. That is the problem we went after: a command should only be valid inside its moment.

### 3. statement
The idea
A key that only exists inside its window.
Before its time, the key hasn’t been released. After ten seconds, every honest node has erased it.

> Notes: One sentence carries the whole project. If the key doesn’t exist yet, a scheduled command can’t fire early. If every honest node has erased it, a replay can’t fire late. Time stops being a rule we check and becomes a property of the cryptography.

### 4. frame
One frame
Eight fields. Four specs. No add-ons.
device
id
session
id
seq
n
epoch
born
prio
0–7
sched_at
time
ciphertext
EMBER
tag
64-bit
SEQ
One sliding window catches duplicates (PS1) and blocks replays (cipher).
EPOCH
Birth time is authenticated, so no retry or attacker can refresh the 10 s life (PS2).
SCHED_AT
Encrypted under a key that hasn’t been released yet, so it can’t go early (PS2).
TAG
Per-device keys: a tampered or forged frame fails and the sender is isolated (cipher).
Nonce = epoch + device + seq · byte layout: [confirm from build]
04

> Notes: Most teams will bolt four modules together. We have one frame. Read the four cards left to right: the sequence number is both PS1 duplicate detection and the cipher's replay defence; the birth time is inside the authenticated data, so the ten-second lifetime can't be extended; the scheduled time decides which key encrypts it; and the tag with per-device keys catches tampering and identifies a rogue node.

### 5. chains
Two key chains
Time lives in the keys, not in an if-statement.
[key chain timeline diagram]
Forward chain: a key is erased 10 s after its message is born, so late means unreadable. Reverse chain: a scheduled broadcast is encrypted under a key the hub hasn’t disclosed yet, so early means unreadable.
Hash chains · hub time beacons · 1 s skew tolerance
05

> Notes: Two hash chains do the work. The forward chain gives every message a key that each honest node erases ten seconds after the message was born. That is expiry and forward secrecy in one move. The reverse chain is disclosed by the hub one link per second, so a broadcast scheduled for second eight is encrypted under a key that literally does not exist on any phone until second eight. Clock skew is handled by hub time beacons with a one-second tolerance.

### 6. edge
Why this didn’t exist
The parts are known. Putting time inside the key is new.
WHAT WE BORROW
Credit where due
One-way hash chains are decades old. Releasing broadcast keys late, one interval at a time, is TESLA (Perrig et al., 2000). AEAD and sequence windows are standard.
WHAT’S NEW
Time, enforced by keys
No key exists before a command’s slot, and every honest node erases it 10 s after birth. “Not early, not late” stops being a rule you check and becomes something you can’t break.
WHAT’S RARE
One frame does it all
The same small frame carries ACK and dedupe, scheduling, healing and authenticated encryption, light enough for cheap street hardware.
Systems that schedule don’t usually authenticate, and systems that authenticate don’t enforce when. HALF-LIFE does both with the same bytes.
Prior art: TESLA broadcast authentication, Perrig, Canetti, Tygar, Song (2000)
06

> Notes: Be honest about what is borrowed: hash chains and TESLA-style delayed key disclosure are well known, and saying so wins credibility with technical judges. Our contribution is the combination: the time window is enforced cryptographically on both ends, with no key before the slot and erasure after ten seconds, and the same frame also does the link, scheduling and healing jobs. That is why one design can answer four problem statements.

### 7. coverage
Every hidden test, one system
Four problem statements. One frame passes them all.
Spec | What the sponsor tests | How HALF-LIFE passes it
T1 · PS1 Link | Discovery, framing, ACK and retransmit, unreachable, reconnect, duplicates | QR join with no preset peer id, a real loss slider, heartbeats both sides, seq window
T1 · PS2 Scheduler | Priority, formation time, 10 s expiry, scheduled broadcast, capacity | The tested Lastcall scheduler, with expiry and schedule enforced by the keys
T1 · PS3 Resilience | No hidden spec: judged on recovery | Audience phones as streetlights; rows go dark, the network heals on a live chart
T2 · PS1 Cipher | Original cipher, swap with a rival team, attack, measure | EMBER: weak v0 broken live, v2 holds; timed against AES-GCM
Registered under Track 1 PS2 · source: sponsor problem statements
07

> Notes: This is the slide for the judging sheet. We registered under the scheduler track, because its five tests are already passing. But the same frame and the same app also cover the link protocol, the resilience statement and the cipher challenge. Walk down the right-hand column: every cell is something you will see live in the next few minutes.

### 8. ps1
PS1 · the link, on a judge’s phone
Six tests, all physical.
Test | Requirement | What the judge does and sees
T1 | Discovery | Scans the hub’s QR code. No peer id is typed or preset.
T2 | Framed packets | Watches the byte strip show each frame going out and coming back.
T3 | ACK and retransmit | Drags the loss slider; frames really drop and the retry counter climbs.
T4 | Unreachable | Turns on airplane mode; both screens show UNREACHABLE.
T5 | Reconnect | Turns airplane mode off; the link comes back by itself.
T6 | Duplicate detection | Taps the duplicate injector; the copy is flagged DUPLICATE, not delivered.
Spec: one coordinator, one client · we run it on the venue network
08

> Notes: The sponsor’s link spec has six demo tests built around one coordinator and one client. Here the coordinator is the hub and the client is a phone in a judge’s hand. Nothing is simulated in this table: the loss slider drops real frames, airplane mode is a real outage, and the duplicate is a real resent frame caught by the sequence window.

### 9. ps2
PS2 · the scheduler, now with keys
Five tests. The cryptography backs every rule.
01
Priority
Higher priority leaves first; ties go to the nearest deadline.
02
Scheduled broadcast
EVACUATE sits on screen as locked ciphertext until its key is disclosed.
03
Expiry at 10 s
The message is dropped and its key slot visibly zeroes. Retries can’t reset it.
04
Priority vs schedule
A high-priority scheduled order waits; low-priority traffic uses the link meanwhile.
05
Capacity
Flood the queue: QUEUE FULL, the lowest priority is evicted with a logged reason.
Same scheduler core as Lastcall: 1,000,000 fuzzed events, 0 rule violations.
Judge console has one button per test
09

> Notes: The scheduler is the one we already built and tested for Lastcall, so these five tests are banked. What HALF-LIFE adds is that the rules are no longer only checks in code. A scheduled broadcast is unreadable before its time because its key isn’t out yet, and an expired one is unreadable because its key has been erased. Point at test three: you can watch the key slot zero out.

### 10. streetlights
PS3 · resilience, with the audience
Your phones are the streetlights.
01 · JOIN
Scan, glow
Everyone scans the hub’s QR code. Each phone becomes a streetlight node and glows amber.
02 · BREAK
“Rows 2 and 4, airplane mode”
Whole rows go dark for real. The hub sees them as unreachable.
03 · HEAL
Watch it recover
The live chart shows delivery rate dip and climb back, and how long healing took.
[__]%
delivery rate during the outage
[__] s
time to heal after rows return
Figures from the live run · hops are logical over the hub; the failures are real
10

> Notes: This is the part the room remembers. Every phone in the audience is a streetlight on the same network. We ask two rows to switch on airplane mode, which is a real failure, and the hub’s chart shows delivery dipping and recovering. Say the honesty line out loud: the hops are logical, routed through the hub, but every failure you see is real. Fill the two numbers from the live run, or read them off the hub.

### 11. ember
EMBER · our own cipher
Built to be broken once, then to hold.
DESIGN
ARX duplex AEAD: add, rotate, XOR. No tables, no multiplies, easy on a microcontroller.
SIZES
256-bit state; 128-bit key; 64-bit tag; 16 B overhead
EMBER-0 (weak, on purpose) | EMBER v2
Rounds | 3 | [__]
Tag | None | 64-bit, checked before decrypt
Nonce | Sequence number only | Epoch + device + seq
Keys | One shared key | Per device, from the two chains
Educational design, not production-secure without independent review
11

> Notes: The cipher track asks for an original lightweight cipher that another team will try to break. We didn’t pretend ours is unbreakable. EMBER-0 is deliberately weak: three rounds, no tag, a nonce that is just a counter. That is what the rival team gets first, and it falls. EMBER v2 fixes each weakness, and those same attacks fail. Say the footer out loud: this is an educational design, as the sponsor’s brief itself notes.

### 12. attacks
The rival attack console
We hand a rival team the weapons.
Attack | Against EMBER-0 | Against EMBER v2
Replay a siren command | BROKEN
accepted; the room flashes red | HOLDS
DUPLICATE at 9 s, KEY ERASED at 11 s
Known plaintext | BROKEN
keystream recovered in one tap | HOLDS
[confirm from build]
Flip a byte in flight | BROKEN
no tag, so the change goes through | HOLDS
tag check fails, frame dropped
Rogue phone on the network | One shared key: it speaks for everyone | HOLDS
its key is cut; it goes black, the rest re-key
The console lives in the app, so any judge can run every attack themselves.
Attack outcomes as built: [confirm from build]
12

> Notes: The cipher challenge says teams will swap algorithms and attack each other. We built the attack console ourselves and give it to the rival team on stage. Against EMBER-0, a replayed siren is accepted and the whole room flashes red, and one tap of known plaintext recovers the keystream. Against v2, the same replay is caught as a duplicate inside the window and fails with KEY ERASED after it, a flipped byte fails the tag, and a rogue phone is cut off while everyone else re-keys.

### 13. metrics
Lightweight, measured
EMBER v2 next to AES-GCM, in the same browser.
SPEED
[__] µs
per packet, EMBER v2
AES-GCM: [__] µs
MEMORY
[__] B
RAM for cipher state
AES-GCM: [__] B
OVERHEAD
16 B
added per packet
AES-GCM: 28 B (12 nonce + 16 tag)
AVALANCHE
[__]%
output bits flipped by one input bit
ideal: 50%
AES-GCM runs as native code through WebCrypto; EMBER runs in plain JavaScript. The live bias page in the app recomputes these on demand.
Measured on [device] · cipher bench in the app’s lab view
13

> Notes: The cipher brief asks for execution time, memory and communication overhead. These are measured in the app’s cipher bench, on the same device, next to AES-GCM. Be fair about the comparison: WebCrypto’s AES is native code, ours is JavaScript, so speed alone isn’t the point. The overhead and memory are where a lightweight design should win. Fill the bracketed numbers from the bench before presenting.

### 14. moment
The demo moment
Lights down. The room glows amber.
EVACUATE sits on the big screen as bytes no one can read. At its second, the key drops and a wave of light runs through every phone. Then a rival replays it, and gets KEY ERASED
.

> Notes: Describe what is about to happen, then do it. The scheduled EVACUATE is visible to everyone as ciphertext, because its key hasn’t been released. When its second arrives, the hub discloses the key and every streetlight phone lights up in a wave. Then hand the rival team the replay button. By then the key has been erased on every honest node, so the replay fails on every screen.

### 15. honest
What we claim, and what we don’t
We say the limits out loud.
THE MESH
Hops between phones are logical and routed through the hub. Every failure you see, airplane mode and dropped frames, is real.
ERASURE
Erasing a key stops honest nodes from acting late. It can’t stop an insider who copied a key before it was erased.
CLOCKS
Phones disagree about time. The hub sends time beacons and we allow 1 s of skew.
THE CIPHER
EMBER is a one-night educational design. It needs independent review before anyone trusts it with a real siren.
Known limits
15

> Notes: Judges trust a team that knows where its system stops. Four honest lines: the mesh is logical over a hub, erasure protects against late action by honest nodes, not against an insider, clocks are synchronised by beacons with a one-second tolerance, and EMBER is an educational cipher. Saying this first takes the sting out of the hardest questions.

### 16. arch
Architecture
Three screens, one transport, four small cores.
HUB · ?hl=hub
The big screen
Join QR, key disclosure, the wave, delivery and heal charts, judge console.
NODE · ?hl=node
Each phone
A streetlight: link tests, loss slider, duplicate injector, its own per-device key.
LAB · ?hl=lab
The rivals
Attack console against EMBER-0 and v2, cipher bench, avalanche and bias.
TRANSPORT
One interface, realtime WebSocket backend. Swappable for UART or radio without touching the cores.
SCHEDULER
From Lastcall, fuzzed
EMBER
v0 and v2, test vectors
KEY CHAINS
Erase and disclose
FRAMING
Seq window, CRC
React + TypeScript · repo: github.com/MithunSidhaarth/lastcall
16

> Notes: Three views of one app: the hub on the big screen, a node on every phone, and the lab for the rival team. They all talk through one transport interface. Tonight it is a realtime WebSocket backend, but the cores don’t know that, so the same code could sit on a UART or a radio. Underneath are four small cores: the scheduler we already proved, the cipher in both versions, the key chains and the framing.

### 17. scale
Scales to millions
Load stays flat as the city grows.
BROADCAST, NOT SESSIONS
One key release per second reaches every device at once. No per-device handshakes, so load stays flat whether there are ten listeners or ten million.
CHEAP TO VERIFY
A device checks a released key with one hash against the last one it trusts. Constant work, no certificates, no round trip.
ANY TRANSPORT
The frame doesn’t care how it travels: cell broadcast, LoRa, FM RDS, Wi-Fi, phone-to-phone.
ISOLATED BY DESIGN
Separate key chains per zone and per tier, so a breach in one district or role doesn’t open the others.
LAYERS ONTO WHAT CITIES RUN
Cell broadcast and CAP alerting already reach whole populations, but a phone can’t check that an alert is genuine and current; researchers spoofed LTE emergency alerts in 2019. HALF-LIFE adds that authenticity-and-freshness layer.
Architecture claim; tonight’s demo runs on one hub and a roomful of phones
17

> Notes: The question every judge asks is whether this works beyond a room. The key point: the hub releases one key per second for everyone, so its work is constant no matter how many devices listen, and each device verifies a key with a single hash. Because the frame is transport-agnostic it can ride cell broadcast, LoRa, FM RDS or Wi-Fi, and per-zone, per-tier chains keep a compromise contained. Position it as the missing layer on top of existing alert systems, not a replacement. Be clear that tonight we demonstrate one hub and one room.

### 18. close
HALF-LIFE
Born late. Die on time.
Join: [app URL]/?hl=node
Code: github.com/MithunSidhaarth/lastcall
Team: [team name]

> Notes: Close on the line and leave this slide up for questions, so the join link stays on screen. Likely questions: what stops an insider keeping a key (nothing, we say so; erasure protects against honest late action); what about clock skew (hub beacons, 1 s tolerance); is EMBER secure (it’s an educational design, v0 is broken on purpose and v2 resists the attacks we showed); why one frame (because the same fields answer all four specs, which removes the seams where bugs live).
