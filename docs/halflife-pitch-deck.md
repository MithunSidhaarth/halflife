# HALF-LIFE pitch deck (12 slides)

Live deck: https://claude.ai/artifact/5q7UTDCGTHnG8fyrtnawyD · Fonts: Archivo (titles), IBM Plex Sans (body), JetBrains Mono (data), Instrument Serif italic (taglines).

Still open: [team name].

## Slide 1 · cover

Track 1 · PS2 · one system for PS1, PS2, PS3 and the T2 cipher
HALF–
LIFE
Born late. Die on time.
Emergency commands sealed under keys that exist only inside their time window, and released only when enough people nearby agree.
[diagram]
EVACUATE · ZONE 4 · BCAST · prio 7 · sched_at 08.000 s · 7A 3F 00 2A 91 C4 0E 5B D2 18 66 F0 A7 3C 9E 01 · TAG 4B1E 90AC · LOCKED: KEY NOT RELEASED ·   EVACUATE · ZONE 4 · BCAST · prio 7 · sched_at 08.000 s · 7A 3F 00 2A 91 C4 0E 5B D2 18 66 F0 A7 3C 9E 01 · TAG 4B1E 90AC · LOCKED: KEY NOT RELEASED ·
Secure, time-bound, crowd-released city commands
01

Speaker notes: Open on the name and the promise, in ten seconds. HALF-LIFE is a way to send city commands, like sirens, signals and evacuation orders, where the key to read a message only exists inside the window the message is valid, and the biggest orders only fire when enough people nearby agree. The ring is a real message key burning down: ten seconds after a message is born, every honest device erases its key. The ticker underneath is what an attacker sees: a scheduled EVACUATE, sealed, with its key not yet released.

## Slide 2 · problem

The problem
Emergency systems obey whoever speaks first.
Dallas · 7 April 2017
156
outdoor sirens set off just before midnight by an unauthorised radio signal. They wailed on and off for about 90 minutes while 911 lines flooded. The city had to shut the whole system down to stop it.
CU Boulder · 2019 research
⚠ PRESIDENTIAL ALERT
Evacuate now.
spoofed
Researchers sent fake “Presidential Alerts” to phones nearby with off-the-shelf software radios. A phone has no way to check that an alert is genuine.
THREE GAPS
No authenticity
Any well-formed command is obeyed.
No freshness
A recording works tomorrow as well as today.
One point of failure
One captured device can trigger a whole city.
Dallas OEM, April 2017 · Lee et al., “This is Your President Speaking”, MobiSys 2019
02

Speaker notes: Two real incidents. In April 2017 a radio signal set off all 156 outdoor sirens in Dallas just before midnight; they kept going for about an hour and a half until the city shut the system down. In 2019 researchers at the University of Colorado Boulder showed they could push fake Presidential Alerts to nearby phones with commodity software radios, because phones can’t verify an alert. Name the three gaps on the right, because each one maps to a part of HALF-LIFE: authenticity is our cipher and tag, freshness is our key chains, and the single point of failure is our crowd quorum.

## Slide 3 · idea

The idea
A key that only exists inside its window.
TOO EARLY · LOCKED
INSIDE THE WINDOW · OPENS
TOO LATE · ERASED
The hub hasn’t released the key yet. A scheduled order can’t be read, so it can’t fire early.
The key is out and the crowd has agreed. Every phone opens it and acts on the same instant.
Ten seconds after birth, every honest device has wiped the key. A replay is noise.
Time stops being an if-statement and becomes a property of the cryptography.
Early: blocked by the reverse chain · Late: blocked by the forward chain
03

Speaker notes: One sentence carries the whole project. Walk the bar left to right. Before its time a scheduled order is encrypted under a key that hasn’t been released, so even a compromised phone can’t read it early. Inside the window the key is out, and for the biggest orders the crowd has to agree too. After ten seconds every honest node has erased the key, so a recorded command replayed later is just noise. Most systems check the time in code; here the time is in the keys.

## Slide 4 · chains

How it works · two hash chains
Late is unreadable. Early is unreadable.
[diagram]
Forward chain · erase
Each key is the hash of the one before. Nodes keep only the newest and wipe the old, and a hash can’t be run backwards, so an erased key is gone for good.
Reverse chain · disclose
The hub builds the chain backwards and releases one link a second. A phone checks it with one hash against the last link it trusts. No certificates, no round trip.
The command key
K = H(F[e], R[t], Q)
Needs the live forward key, the released reverse key and the crowd’s secret Q. Missing any one, nothing opens.
Keys wiped 10–11 s after a message forms · hub beacons keep clocks within one 1 s epoch
04

Speaker notes: Two hash chains do the work. The forward chain: each key is the hash of the previous one, and every node keeps only the current key and erases the rest. Because hashes only run forwards, once a key is erased nobody honest can get it back, which gives us both the ten-second expiry and forward secrecy. The reverse chain is generated backwards by the hub and disclosed one link per second, TESLA-style, so a broadcast scheduled for second eight is encrypted under a key that does not exist on any phone until second eight. A phone verifies each disclosed link with a single hash. The command key needs both, plus the crowd secret Q from the next slide. Clock skew is handled by hub time beacons with one 1 s epoch.

## Slide 5 · quorum

The edge · crowd quorum release
[diagram]
No single device can set off a city.
01
Deal
The hub splits a 16-byte secret Q into five Shamir shares over GF(256), one per guardian phone, then erases Q.
02
Hold to approve
Each guardian sees the order and a countdown. A person holds the ring for 0.7 s to release that share.
03
Key forms
Any 3 shares rebuild Q inside the 10 s window; 2 reveal nothing. With 2 to 4 guardians, 2 are needed.
04
The room fires
One fire instant, ~0.7 s ahead. Every phone wails, strobes amber at 4 Hz and vibrates on the same beat.
silence
One stolen phone approves alone
quorum fail
Forged shares are submitted
keys erased
No quorum within 10 s
Judge test X5 “Crowd quorum” passes live · real phones are picked as guardians first
05

Speaker notes: This is the heart of HALF-LIFE and the thing nobody else in the room will have. The key that unlocks an evacuation isn’t held by any one device. The hub splits a secret into five shares using Shamir secret sharing, gives one to each guardian phone, and throws the secret away. A person on each guardian phone has to hold the ring to approve. Only when three shares meet inside the ten-second window does the key form; two shares reveal literally nothing. Then the hub picks a fire instant just ahead and every phone in the room becomes the siren together. Read the three stamps at the bottom: a stolen phone alone gets silence, forged shares get QUORUM FAIL, and if the crowd doesn’t agree in time the keys are erased and the command dies.

## Slide 6 · edge

Why this didn’t exist, and why it scales
The parts are known. The combination is new.
[diagram]
Borrowed, and credited
Hash chains. Delayed key release (TESLA, 2000), since proposed for aircraft ADS-B and drone Remote ID. Threshold secret sharing (Shamir, 1979).
New: bystanders hold the trigger
We found no prior system where nearby people’s phones jointly release a city command, and only inside its window. Alert systems check what. Schedulers check when. Nobody checks who, in the same bytes.
1 key/s
for everyone, by broadcast: load is flat from ten phones to ten million
1 hash
to verify a released key. No certificates, no handshake
Any link
cell broadcast, LoRa, FM RDS, Wi-Fi, phone to phone
Per zone
chains per district and tier, so one breach stays local
Perrig et al. 2000 (TESLA) · Shamir 1979 · scale is an architecture claim; tonight is one hub, one room
06

Speaker notes: Be honest about what is borrowed: hash chains, TESLA-style delayed key release, which has also been proposed for ADS-B and drone Remote ID, and threshold secret sharing are all well known. Point at the diagram: alert systems try to check what is genuine, schedulers check when, and nobody checks who agreed. HALF-LIFE sits in the middle, using the same bytes for all three. Say “we found no prior system”, not “nobody has ever”. Then the bottom row answers the scale question: the hub releases one key per second by broadcast, so its load doesn’t grow with devices; each phone verifies a key with one hash; the frame rides any transport; and separate chains per zone and tier keep a breach contained. It layers on top of cell broadcast and CAP alerting rather than replacing them.

## Slide 7 · frame

One frame · every hidden test
Eight fields. Four problem statements. No add-ons.
device
who
session
link
seq
PS1
epoch
PS2
prio
0–7
sched_at
PS2
ciphertext · EMBER
payload
tag
64-bit
T1 · PS1 link
6 live
QR join with no preset id. A loss slider that really drops frames, with ACK and retry. Airplane mode for UNREACHABLE, then reconnect. A duplicate injector caught by the seq window.
T1 · PS2 scheduler
5/5
Priority, scheduled broadcast, 10 s expiry, priority vs schedule, capacity. Expiry and schedule are enforced by the keys, and the core ran 1,000,000 fuzzed events with 0 violations.
T1 · PS3 resilience
5 s
Audience phones are streetlights. Rows go to airplane mode for real, a silent node is marked unreachable in 5 s, and the hub logs the reroute time in ms, live.
T2 · PS1 cipher
7
Our own EMBER cipher. The weak v0 is broken live by the rival team, and v2 holds against all seven arena attacks. Timed against AES-GCM.
Nonce = epoch + device + seq · 21 B header + 8 B tag + 2 B CRC · 58 automated tests · 17 judge-console tests
07

Speaker notes: Most teams will bolt four modules together. We have one frame, and every field does double duty. The sequence number is PS1’s duplicate detection and the cipher’s replay defence. The birth time is authenticated, so no retry or attacker can stretch the ten-second life. The scheduled time decides which key seals it, so it can’t go early. The tag with per-device keys catches tampering and identifies a rogue node. Then walk the four cards: six of six link tests done physically on a judge’s phone, five of five scheduler tests with the keys enforcing the rules, the audience as a self-healing network, and the cipher with seven attacks. We registered under the scheduler track, but this one system answers all four.

## Slide 8 · ember

EMBER · our own cipher
Built to be broken once, then to hold.
[diagram]
ARX duplex AEAD: only add, rotate and XOR. No lookup tables, no multiplies, so it runs in constant time on a cheap microcontroller. Our own permutation and constants in an ASCON-style shape.
v0 · weakv2
Rounds
3
12 · 6 · 12
Tag
none
64-bit, checked first
Nonce
counter
epoch + device + seq
Keys
one shared
per device, chains
Seal
2.2 µs
48-byte packet, plain JS · open 1.8 µs
Crypto overhead
8 B
vs 28 B for AES-GCM: our nonce is free from the header
Whole frame
31 B
+ payload: 21 B header, 8 B tag, 2 B CRC
Avalanche
50%
bits flipped per input bit after 3 rounds (ideal 50)
Node 22 · AES-GCM (WebCrypto) 38.6 µs is mostly async overhead, so no speed-up claimed
08

Speaker notes: The cipher track asks for an original lightweight cipher that another team will try to break. EMBER is a duplex construction: a 256-bit state, half of it rate and half capacity, mixed only with add, rotate and XOR, so there are no tables to leak timing and it suits a tiny chip. We ship two versions on purpose. EMBER-0 has three rounds, no tag and a counter nonce, and that is what the rival team gets first; it falls. v2 uses twelve rounds to start and finish and six between blocks, a 64-bit tag checked before anything is decrypted, a nonce built from the header, and per-device keys from the chains. Lead the numbers with overhead: 8 bytes against AES-GCM’s 28. Seal time is 2.2 microseconds. Be fair about AES: WebCrypto measured 38.6 microseconds, but that is the async call, so don’t claim a speed-up. Say it’s an educational design that would need independent review.

## Slide 9 · attacks

The rival attack arena
Seven attacks. We hand them to our rivals.
01
Break EMBER-0
Recover the key from one 32-byte known plaintext.
key recovered
v0 falls. Same attack on v2: nothing.
02
Replay
Resend a captured siren command.
key erased
DUPLICATE at 2 s, KEY ERASED by ~12 s.
03
Bit-flip
Change one bit in flight.
tag fail
Dropped before anything is decrypted.
04
Forge
Invent a command from scratch.
tag fail
No key, no valid 64-bit tag.
05
Send early
Fire a scheduled order before its time.
no key
Its key hasn’t been released yet.
06
Stolen key
Act as a captured insider phone.
evicted
That phone is cut off; everyone else re-keys.
07
Jam
Drop 60% of the radio for 8 s.
still lands
ACK, retry and repair get alerts through.
Run it yourself
Every attack is a button.
The rival team holds a phone on ?hl=attack
. Each verdict lands live on the big-screen arena at ?hl=arena
.
Outcomes against EMBER v2 are covered by unit tests
09

Speaker notes: The cipher challenge says teams swap algorithms and attack each other, so we built the arena and give the rival team the buttons. Start with Break EMBER-0: one 32-byte known plaintext recovers the weak cipher’s key, and the stamp says so. Then the same team throws everything at v2. A replay is caught as a duplicate, and once ten seconds pass it fails with KEY ERASED, because the key no longer exists. Bit-flips and forgeries fail the tag. Sending a scheduled order early fails because its key hasn’t been released. A stolen insider key gets that phone evicted while everyone else re-keys. Jamming that drops 60 percent of the radio for eight seconds still lets alerts land through ACKs, retries and repair. Line to land: the key isn’t hidden, it’s gone.

## Slide 10 · demo

[diagram]
The live demo · 3 minutes
Lights down. The room becomes the siren.
Everyone scans the QR on the big screen. Every phone is a streetlight, three are guardians, and one belongs to the rival team. Nothing here is a video.
0:00
Hook
Dallas, fake alerts, one line of idea.
0:40
The link
A judge’s phone: loss slider, airplane mode, duplicate.
1:10
The city heals
Rows go dark; the hub reroutes and times it.
1:35
The siren
A stolen phone: silence. Three guardians hold. Every phone wails.
2:20
The arena
Rivals break EMBER-0, then fail on v2.
halflife-1qs.pages.dev · ?hl=hub on the projector · ?hl=node on every phone
10

Speaker notes: Describe the shape of the demo, then do it. Everything happens on real phones in the room. The link tests run on a judge’s phone, two rows of the audience go into airplane mode so the city has to heal, and then the climax: the scheduled EVACUATE sits on the hub as bytes nobody can read. The rival team approves from a single stolen phone and nothing happens. Then three guardians in the audience hold to approve, the key forms, and every phone wails and strobes amber on the same instant. Finish with the arena: EMBER-0 breaks, EMBER v2 holds. Fallback is the pre-recorded run in a third tab.

## Slide 11 · build

What we built · what we don’t claim
Real code, honest limits.
?hl=hub
Big screen: QR join, key release, quorum panel, judge console
?hl=node
Every phone: a streetlight, guardian and siren
?hl=arena
Rivals: attack phone and live arena
TRANSPORT INTERFACE
realtime tonight · UART or radio tomorrow
Scheduler
From Lastcall, 1M fuzzed events
EMBER
v0 and v2, with test vectors
Key chains + quorum
Erase, disclose, Shamir GF(256)
Framing
Seq window, COBS, CRC-16
React + TypeScript · 58 automated tests passing
The mesh is logical.
Hops route through the hub. Every outage, dropped frame and recovery you see is real.
Erasure binds honest nodes.
It stops late action. It can’t stop an insider who copied a key before it was wiped.
Clocks drift.
Hub beacons keep phones in step, to within one 1 s epoch.
EMBER is educational.
Built in one night. It needs independent review before it guards a real siren.
github.com/MithunSidhaarth/lastcall
11

Speaker notes: Left side: three views of one app, the hub, the phones and the arena, all talking through one transport interface. Tonight that is a realtime channel, but the cores never see it, so the same code could sit on a UART or a radio. Underneath are four small cores: the scheduler we already proved with a million fuzzed events, the cipher in both versions, the key chains with the quorum, and the framing. Fifty-seven automated tests pass. Right side: say the limits before the judges ask. The mesh is logical over a hub, erasure protects against late action by honest nodes but not a determined insider, clocks are kept in step by beacons, and EMBER is an educational design.

## Slide 12 · close

[diagram]
HALF-LIFE
Born late. Die on time.
Keys that exist only inside their window. A crowd that has to agree. A frame that passes every test.
halflife-1qs.pages.dev
github.com/MithunSidhaarth/lastcall
Team: [team name]
?hl=hub big screen  ·  ?hl=node phones  ·  ?hl=arena attack arena  ·  ?hl=city city view
Thank you
12

Speaker notes: Close on the line and leave this slide up for questions, so the join link stays on screen. Likely questions: what stops an insider keeping a key (nothing, we say so; erasure protects against honest late action); what if attackers bring k phones (they need k guardian approvals from people, inside ten seconds); clock skew (hub beacons, one 1 s epoch); is EMBER secure (educational, v0 broken on purpose, v2 resists the attacks we showed); why one frame (the same fields answer all four specs, which removes the seams where bugs live).
