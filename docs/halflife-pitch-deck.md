# HALF-LIFE pitch deck

- Deck: https://claude.ai/artifact/5q7UTDCGTHnG8fyrtnawyD
- Demo script doc: https://claude.ai/artifact/B1y5oHDm42JrSyCzDCxrXZ

Still open: [app URL], [team name], heal-time and delivery figures on slide 11, EMBER v2 round count on slide 12. Crowd quorum (slide 6) is marked in build; siren sound not claimed until it lands.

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
City alerts trust whatever arrives. Twice, that went badly.
DALLAS · APRIL 2017
156
outdoor emergency sirens set off just before midnight by a radio signal nobody authorised.
CU BOULDER · 2019
LTE
Researchers broadcast fake “Presidential Alerts” to nearby phones with off-the-shelf software radios. Phones can’t check that an alert is genuine.
Sirens, signals and phone alerts act on any well-formed command. A recorded one works tomorrow as well as today.
Dallas, 7 April 2017 · Lee et al., “This is Your President Speaking”, MobiSys 2019
02

> Notes: Two real incidents. In 2017 a radio signal set off every outdoor siren in Dallas in the middle of the night. In 2019 researchers at the University of Colorado Boulder showed they could push fake Presidential Alerts to phones nearby using commodity software radios, because phones have no way to check an alert is genuine. The systems we trust in an emergency accept any well-formed command at any time. That is what we set out to fix.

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
Nonce = epoch + device + seq · 21 B header + 8 B tag + 2 B CRC
04

> Notes: Most teams will bolt four modules together. We have one frame. Read the four cards left to right: the sequence number is both PS1 duplicate detection and the cipher's replay defence; the birth time is inside the authenticated data, so the ten-second lifetime can't be extended; the scheduled time decides which key encrypts it; and the tag with per-device keys catches tampering and identifies a rogue node.

### 5. chains
Two key chains
Time lives in the keys, not in an if-statement.
[diagram]
Forward chain: a key is erased 10 s after its message is born, so late means unreadable. Reverse chain: a scheduled broadcast is encrypted under a key the hub hasn’t disclosed yet, so early means unreadable.
Keys erased 10–11 s after a message forms · reverse key in the hub beacon each second
05

> Notes: Two hash chains do the work. The forward chain gives every message a key that each honest node erases ten seconds after the message was born. That is expiry and forward secrecy in one move. The reverse chain is disclosed by the hub one link per second, so a broadcast scheduled for second eight is encrypted under a key that literally does not exist on any phone until second eight. Clock skew is handled by hub time beacons with a one-second tolerance.

### 6. quorum
The edge · crowd quorum release · in build
[diagram]
No single device can set off a city.
An EVACUATE fires only when k of n nearby phones combine their key shares inside its window. Then every phone in range lights up and vibrates as the alarm.
A PERSON APPROVES
Guardian phones show “EVACUATE requested, hold to approve”. A held press releases the share.
ONE STOLEN PHONE
One share, outside a quorum, opens nothing. Forged shares fail the tag: QUORUM FAIL.
Design: 3 of 5 guardians (2 of 3 with fewer), Shamir over GF(256) · being built; show live only if it has landed
06

> Notes: This is the idea that makes HALF-LIFE different, and it is still being built, so check before presenting whether it runs live. If it does, demo it; if not, present it as the next step that the frame and key chains were designed for. The key that unlocks an evacuation isn’t held by any one device: nearby guardian phones each hold a share, and a person on each must hold to approve. Only when enough shares combine inside the window does the command fire, so a stolen phone, a rogue insider or a replayed recording can’t trigger the city alone.

### 7. edge
Why this didn’t exist
The parts are known. The combination is new.
WHAT WE BORROW
Credit where due
Hash chains. Delayed key release (TESLA, 2000), since proposed for aircraft ADS-B and drone Remote ID. Threshold secret sharing (Shamir, 1979).
WHAT’S NEW
Bystanders hold the trigger
We found no prior system where nearby people’s phones jointly release a city command, and only inside its time window. Keys enforce the when; the crowd enforces the who.
WHAT’S RARE
One frame does it all
The same small frame carries ACK and dedupe, scheduling, healing and authenticated encryption, light enough for cheap street hardware.
Systems that schedule don’t usually authenticate, and systems that authenticate don’t enforce when, or who. HALF-LIFE does all three with the same bytes.
Prior art: Perrig et al. 2000 (TESLA) · Shamir 1979 (secret sharing)
07

> Notes: Be honest about what is borrowed: hash chains, TESLA-style delayed key release, which has also been proposed for ADS-B and drone Remote ID, and threshold secret sharing are all well known. What we could not find anywhere is bystander quorum actuation: a city command that only fires when enough nearby people’s phones combine their shares, and only inside its window. Say “we found no prior system”, not “nobody has ever”.

### 8. coverage
Every hidden test, one system
Four problem statements. One frame passes them all.
Spec | What the sponsor tests | How HALF-LIFE passes it
T1 · PS1 Link | Discovery, framing, ACK and retransmit, unreachable, reconnect, duplicates | QR join with no preset peer id, a real loss slider, heartbeats both sides, seq window
T1 · PS2 Scheduler | Priority, formation time, 10 s expiry, scheduled broadcast, capacity | The tested Lastcall scheduler, with expiry and schedule enforced by the keys
T1 · PS3 Resilience | No hidden spec: judged on recovery | Audience phones as streetlights; rows go dark, the network heals on a live chart
T2 · PS1 Cipher | Original cipher, swap with a rival team, attack, measure | EMBER: weak v0 broken live, v2 holds; timed against AES-GCM
Registered under Track 1 PS2 · 30 unit tests pass · judge console: 15 of 16 tests automatic, T4 needs a real airplane mode
08

> Notes: This is the slide for the judging sheet. We registered under the scheduler track, because its five tests are already passing. But the same frame and the same app also cover the link protocol, the resilience statement and the cipher challenge. Walk down the right-hand column: every cell is something you will see live in the next few minutes.

### 9. ps1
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
09

> Notes: The sponsor’s link spec has six demo tests built around one coordinator and one client. Here the coordinator is the hub and the client is a phone in a judge’s hand. Nothing is simulated in this table: the loss slider drops real frames, airplane mode is a real outage, and the duplicate is a real resent frame caught by the sequence window.

### 10. ps2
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
10

> Notes: The scheduler is the one we already built and tested for Lastcall, so these five tests are banked. What HALF-LIFE adds is that the rules are no longer only checks in code. A scheduled broadcast is unreadable before its time because its key isn’t out yet, and an expired one is unreadable because its key has been erased. Point at test three: you can watch the key slot zero out.

### 11. streetlights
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
11

> Notes: This is the part the room remembers. Every phone in the audience is a streetlight on the same network. We ask two rows to switch on airplane mode, which is a real failure, and the hub’s chart shows delivery dipping and recovering. Say the honesty line out loud: the hops are logical, routed through the hub, but every failure you see is real. Fill the two numbers from the live run, or read them off the hub.

### 12. ember
EMBER · our own cipher
Built to be broken once, then to hold.
DESIGN
ARX duplex AEAD: add, rotate, XOR. No tables, no multiplies, easy on a microcontroller.
SIZES
32 B state + 16 B key; 64-bit tag; 8 B crypto overhead; 2.2 µs to seal
EMBER-0 (weak, on purpose) | EMBER v2
Rounds | 3 | [__]
Tag | None | 64-bit, checked before decrypt
Nonce | Sequence number only | Epoch + device + seq
Keys | One shared key | Per device, from the two chains
Educational design, not production-secure without independent review
12

> Notes: The cipher track asks for an original lightweight cipher that another team will try to break. We didn’t pretend ours is unbreakable. EMBER-0 is deliberately weak: three rounds, no tag, a nonce that is just a counter. That is what the rival team gets first, and it falls. EMBER v2 fixes each weakness, and those same attacks fail. Say the footer out loud: this is an educational design, as the sponsor’s brief itself notes.

### 13. attacks
The rival attack console
Seven attacks. We hand them to the rivals.
Arena attack | What it tries | Against EMBER v2
Break EMBER-0 | Recover the key from one 32-byte known plaintext | Works on v0. On v2: nothing
Replay | Resend a captured siren command | DUPLICATE, then KEY ERASED
Bit-flip | Change one bit in flight | TAG FAIL, dropped
Forge | Invent a command from scratch | TAG FAIL, dropped
Send early | Fire a scheduled order before its time | Can’t open: key not released
Stolen key | Act as a captured insider phone | Evicted; everyone else re-keys
Jam | Drop 60% of the radio for 8 s | Alerts still land: ACK, retry, repair
Every attack is a button on the rival’s phone (?hl=attack); results show live in the arena (?hl=arena).
EMBER-v2 outcomes covered by unit tests
13

> Notes: The cipher challenge says teams will swap algorithms and attack each other, so we built the arena and give its seven attacks to the rival team. Start with Break EMBER-0: one 32-byte known plaintext recovers the weak cipher’s key. Then the same team throws everything at v2. A replay is caught as a duplicate and then fails with KEY ERASED, bit-flips and forgeries fail the tag, sending a scheduled order early fails because its key doesn’t exist yet, a stolen insider key gets that phone evicted while everyone re-keys, and jamming only costs retries before the link heals.

### 14. metrics
Lightweight, measured
EMBER v2 next to AES-GCM.
SEAL
2.2 µs
per 48-byte packet, pure JS, open in 1.8 µs
no async round trip
OVERHEAD
8 B
tag only; the nonce is built from header fields
AES-GCM: 28 B (12 nonce + 16 tag)
WHOLE FRAME
31 B
plus payload: 21 B header, 8 B tag, 2 B CRC
one frame, four specs
AVALANCHE
50%
output bits flipped per input bit after 3 rounds (47% after 2)
ideal: 50%
AES-GCM through WebCrypto measured 38.6 µs here, but most of that is the async call, not the cipher, so we don’t claim a speed-up. The win is size and no round trip.
Measured in Node 22, 48-byte payload · weak EMBER-0: 0.56 µs
14

> Notes: The cipher brief asks for time, memory and overhead. Lead with overhead: 8 bytes against AES-GCM’s 28, because our nonce comes free from header fields we already send. Speed: 2.2 microseconds to seal a 48-byte packet in plain JavaScript. Be fair about AES: WebCrypto measured 38.6 microseconds, but that is mostly the asynchronous call, so don’t say “17 times faster”. Avalanche reaches the ideal 50 percent after three rounds.

### 15. moment
The demo moment
Lights down. The room becomes the alarm.
EVACUATE sits on the big screen as bytes no one can read. At its second the key is released, and every phone in the room lights up and vibrates while the city view flashes. Then a rival replays it, and nothing happens: KEY ERASED
.

> Notes: Describe it, then do it. The scheduled EVACUATE is on the hub as ciphertext. When its second arrives the hub releases the key and every streetlight phone lights up and vibrates in a wave, with the city view flashing on the big screen. Then hand the rival team the replay. By then every honest node has erased the key, so the replay fails everywhere. If crowd quorum has landed in the build, run the quorum release here instead.

### 16. honest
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
16

> Notes: Judges trust a team that knows where its system stops. Four honest lines: the mesh is logical over a hub, erasure protects against late action by honest nodes, not against an insider, clocks are synchronised by beacons with a one-second tolerance, and EMBER is an educational cipher. Saying this first takes the sting out of the hardest questions.

### 17. arch
Architecture
Three screens, one transport, four small cores.
HUB · ?hl=hub
The big screen
Join QR, key disclosure, the wave, delivery and heal charts, judge console.
NODE · ?hl=node
Each phone
A streetlight: link tests, loss slider, duplicate injector, its own per-device key.
ARENA · ?hl=arena
The rivals
Big-screen arena, plus an attack console on the rival’s phone at ?hl=attack.
TRANSPORT
One interface: Supabase realtime tonight, plus a local multi-tab mode. Swappable for UART or radio without touching the cores.
SCHEDULER
From Lastcall, fuzzed
EMBER
v0 and v2, test vectors
KEY CHAINS
Erase and disclose
FRAMING
Seq window, CRC
React + TypeScript · 30 unit tests · repo: github.com/MithunSidhaarth/lastcall
17

> Notes: Three views of one app: the hub on the big screen, a node on every phone, and the arena and attack console for the rival team. They all talk through one transport interface. Tonight it is Supabase realtime, but the cores don’t know that, so the same code could sit on a UART or a radio. Underneath are four small cores: the scheduler we already proved, the cipher in both versions, the key chains and the framing.

### 18. scale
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
18

> Notes: The question every judge asks is whether this works beyond a room. The key point: the hub releases one key per second for everyone, so its work is constant no matter how many devices listen, and each device verifies a key with a single hash. Because the frame is transport-agnostic it can ride cell broadcast, LoRa, FM RDS or Wi-Fi, and per-zone, per-tier chains keep a compromise contained. Position it as the missing layer on top of existing alert systems, not a replacement. Be clear that tonight we demonstrate one hub and one room.

### 19. close
HALF-LIFE
Born late. Die on time.
Join: [app URL]/?hl=node
Code: github.com/MithunSidhaarth/lastcall
Team: [team name]

> Notes: Close on the line and leave this slide up for questions, so the join link stays on screen. Likely questions: what stops an insider keeping a key (nothing, we say so; erasure protects against honest late action); what about clock skew (hub beacons, 1 s tolerance); is EMBER secure (it’s an educational design, v0 is broken on purpose and v2 resists the attacks we showed); why one frame (because the same fields answer all four specs, which removes the seams where bugs live).
