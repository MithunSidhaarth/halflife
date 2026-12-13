# HALF-LIFE pitch deck (12 slides, sleek redesign)

Live deck: https://claude.ai/artifact/5q7UTDCGTHnG8fyrtnawyD · Fonts: Geist (titles and body), Geist Mono (labels and data), Instrument Serif italic (taglines).

Team: Byte Me (Mithun Sidhaarth and Pramish Bhusal).

## Slide 1 · cover

Track 1 · PS2
HALF-LIFE
Born late. Die on time.
City commands sealed under keys that exist only inside their window, and released only when enough people nearby agree.
[diagram]
Secure emergency commands01 / 12

Speaker notes: Open on the name and the promise, in ten seconds. HALF-LIFE is a way to send city commands, like sirens, signals and evacuation orders, where the key to read a message only exists inside the window the message is valid, and the biggest orders only fire when enough people nearby agree. The curve is a message key decaying: ten seconds after a message is born, every honest device erases its key. The ticker underneath is what an attacker sees: a scheduled EVACUATE, sealed, with its key not yet released.

## Slide 2 · problem

The problem
Emergency systems obey whoever speaks first.
156
sirens in Dallas set off just before midnight by one unauthorised radio signal. They sounded for about 90 minutes.
April 2017
2019 research · CU Boulder
Fake “Presidential Alerts” pushed to nearby phones with off-the-shelf software radios.
A phone has no way to check that an alert is genuine.
No authenticity
No freshness
One point of failure
Dallas OEM 2017 · Lee et al., MobiSys 201902 / 12

Speaker notes: Two real incidents. In April 2017 a radio signal set off all 156 outdoor sirens in Dallas just before midnight; they kept going for about an hour and a half until the city shut the system down. In 2019 researchers at the University of Colorado Boulder showed they could push fake Presidential Alerts to nearby phones with commodity software radios, because phones can’t verify an alert. Name the three gaps on the right, because each one maps to a part of HALF-LIFE: authenticity is our cipher and tag, freshness is our key chains, and the single point of failure is our crowd quorum.

## Slide 3 · idea

The idea
A key that only exists inside its window.
Too early
Locked
Inside the window
Opens
Too late
Erased
Key not released yet. Nothing to read.
Key out, crowd agrees. Every phone acts.
Key wiped at 10 s. A replay is noise.
Time becomes a property of the cryptography.
HALF-LIFE03 / 12

Speaker notes: One sentence carries the whole project. Walk the bar left to right. Before its time a scheduled order is encrypted under a key that hasn’t been released, so even a compromised phone can’t read it early. Inside the window the key is out, and for the biggest orders the crowd has to agree too. After ten seconds every honest node has erased the key, so a recorded command replayed later is just noise. Most systems check the time in code; here the time is in the keys.

## Slide 4 · chains

How it works
Late is unreadable. Early is unreadable.
[diagram]
K = H(F[e], R[t], Q)
Live forward key, released reverse key, the crowd’s secret. Missing any one, nothing opens.
TESLA-style delayed release · hub beacons keep clocks within one 1 s epoch04 / 12

Speaker notes: Two hash chains do the work. The forward chain: each key is the hash of the previous one, and every node keeps only the current key and erases the rest. Because hashes only run forwards, once a key is erased nobody honest can get it back, which gives us both the ten-second expiry and forward secrecy. The reverse chain is generated backwards by the hub and disclosed one link per second, TESLA-style, so a broadcast scheduled for second eight is encrypted under a key that does not exist on any phone until second eight. A phone verifies each disclosed link with a single hash. The command key needs both, plus the crowd secret Q from the next slide. Hub time beacons keep clocks in step to within one one-second epoch.

## Slide 5 · quorum

Crowd quorum
No single device can set off a city.
01
Deal
Q split into 5 shares, then erased.
02
Hold
A person approves on each phone.
03
Form
Any 3 rebuild Q within 10 s.
04
Fire
Every phone wails on one beat.
Stolen phone alone
Silence
Forged shares
QUORUM FAIL
No quorum in 10 s
Keys erased
[diagram]
Shamir over GF(256) · judge test X5 passes live05 / 12

Speaker notes: This is the heart of HALF-LIFE and the thing nobody else in the room will have. The key that unlocks an evacuation isn’t held by any one device. The hub splits a secret into five shares using Shamir secret sharing, gives one to each guardian phone, and throws the secret away. A person on each guardian phone has to hold the ring to approve. Only when three shares meet inside the ten-second window does the key form; two shares reveal literally nothing. Then the hub picks a fire instant just ahead and every phone in the room becomes the siren together. Read the three stamps at the bottom: a stolen phone alone gets silence, forged shares get QUORUM FAIL, and if the crowd doesn’t agree in time the keys are erased and the command dies.

## Slide 6 · edge

Why it’s new
Alert systems check what. Schedulers check when. Nobody checks who.
We found no prior system where nearby phones jointly release a city command, and only inside its window.
Borrowed, and credited
Hash chains. Delayed key release (TESLA, 2000). Threshold secret sharing (Shamir, 1979).
Why it scales
1 key / s
broadcast to everyone
1 hash
to verify, no handshake
Any link
cell, LoRa, FM, Wi-Fi
Per zone
a breach stays local
Perrig et al. 2000 · Shamir 1979 · scale is an architecture claim06 / 12

Speaker notes: Be honest about what is borrowed: hash chains, TESLA-style delayed key release, which has also been proposed for ADS-B and drone Remote ID, and threshold secret sharing are all well known. Read the headline: alert systems try to check what is genuine, schedulers check when, and nobody checks who agreed. HALF-LIFE sits in the middle, using the same bytes for all three. Say “we found no prior system”, not “nobody has ever”. Then the bottom row answers the scale question: the hub releases one key per second by broadcast, so its load doesn’t grow with devices; each phone verifies a key with one hash; the frame rides any transport; and separate chains per zone and tier keep a breach contained. It layers on top of cell broadcast and CAP alerting rather than replacing them.

## Slide 7 · frame

One frame
Eight fields. Four problem statements.
device
session
seq
epoch
prio
sched_at
ciphertext
tag
seq blocks duplicates and replays · epoch can’t be stretched · sched_at picks a key not yet released · tag catches forgery
T1 · PS1 · link
6live tests
Discovery, ACK and retry, unreachable, reconnect, duplicates.
T1 · PS2 · scheduler
5/5tests
1,000,000 fuzzed events, 0 violations. Keys enforce the rules.
T1 · PS3 · resilience
5s to detect
Audience phones are streetlights. Reroute timed live in ms.
T2 · PS1 · cipher
8attacks
EMBER-0 breaks live. EMBER v2 holds against all eight.
21 B header + 8 B tag + 2 B CRC · 58 automated tests · 17 judge-console tests07 / 12

Speaker notes: Most teams will bolt four modules together. We have one frame, and every field does double duty. The sequence number is PS1’s duplicate detection and the cipher’s replay defence. The birth time is authenticated, so no retry or attacker can stretch the ten-second life. The scheduled time decides which key seals it, so it can’t go early. The tag with per-device keys catches tampering and identifies a rogue node. Then walk the four cards: six link tests run live on a judge’s phone, five of five scheduler tests with the keys enforcing the rules, the audience as a self-healing network, and the cipher with eight attacks. We registered under the scheduler track, but this one system answers all four.

## Slide 8 · ember

EMBER · our cipher
Built to be broken once, then to hold.
An ARX duplex AEAD: add, rotate and XOR only. No tables, constant time, made for cheap chips.
v0 · weak
v2
Rounds
3
12 · 6 · 12
Tag
none
64-bit, checked first
Nonce
counter
epoch + device + seq
Crypto overhead
8B
vs 28 B for AES-GCM. The nonce is free from the header.
2.2µs
to seal 48 B
50%
avalanche, 3 rounds
Node 22 · WebCrypto AES-GCM 38.6 µs is mostly async overhead: no speed-up claimed08 / 12

Speaker notes: The cipher track asks for an original lightweight cipher that another team will try to break. EMBER is a duplex construction: a 256-bit state, half of it rate and half capacity, mixed only with add, rotate and XOR, so there are no tables to leak timing and it suits a tiny chip. We ship two versions on purpose. EMBER-0 has three rounds, no tag and a counter nonce, and that is what the rival team gets first; it falls. v2 uses twelve rounds to start and finish and six between blocks, a 64-bit tag checked before anything is decrypted, a nonce built from the header, and per-device keys from the chains. Lead the numbers with overhead: 8 bytes against AES-GCM’s 28. Seal time is 2.2 microseconds. Be fair about AES: WebCrypto measured 38.6 microseconds, but that is the async call, so don’t claim a speed-up. Say it’s an educational design that would need independent review.

## Slide 9 · attacks

The rival arena
Eight attacks. We hand them to our rivals.
v0 falls to one 32-byte known plaintext. v2 holds against all eight.
01
Break EMBER-0
key recovered on v0
02
Replay
KEY ERASED
03
Bit-flip
TAG FAIL
04
Forge
TAG FAIL
05
Send early
NO KEY
06
Stolen key
evicted, re-keyed
07
Jam 60%
alerts still land
08
Fake quorum
QUORUM FAIL
Rival phone ?hl=attack · verdicts live on ?hl=arena · outcomes covered by tests09 / 12

Speaker notes: The cipher challenge says teams swap algorithms and attack each other, so we built the arena and give the rival team eight buttons. Start with Break EMBER-0: one 32-byte known plaintext recovers the weak cipher’s key, and the stamp says so. Then the same team throws everything at v2. A replay is caught as a duplicate, and once ten seconds pass it fails with KEY ERASED, because the key no longer exists. Bit-flips and forgeries fail the tag. Sending a scheduled order early fails because its key hasn’t been released. A stolen insider key gets that phone evicted while everyone else re-keys. Jamming that drops 60 percent of the radio for eight seconds still lets alerts land through ACKs, retries and repair. Fake quorum shares get QUORUM FAIL while the real guardians can still fire the alert. Line to land: the key isn’t hidden, it’s gone.

## Slide 10 · demo

Live demo · 3 minutes
Lights down. The room becomes the siren.
Everyone scans the QR. Every phone is a streetlight, three are guardians, one belongs to a rival.
Nothing here is a video.
0:00
Hook
Dallas, fake alerts, the idea.
0:40
The link
A judge’s phone: loss, airplane mode, duplicate.
1:10
The city heals
Two rows go dark. The hub reroutes.
1:35
The siren
One thief: silence. Three guardians hold. Every phone wails.
2:20
The arena
Rivals break v0, then fail on v2.
2:45
Close
8 B overhead. One key a second for everyone.
halflife-1qs.pages.dev · ?hl=hub on the projector · ?hl=node on every phone10 / 12

Speaker notes: Describe the shape of the demo, then do it. Everything happens on real phones in the room. The link tests run on a judge’s phone, two rows of the audience go into airplane mode so the city has to heal, and then the climax: the scheduled EVACUATE sits on the hub as bytes nobody can read. The rival team approves from a single stolen phone and nothing happens. Then three guardians in the audience hold to approve, the key forms, and every phone wails and strobes amber on the same instant. Finish with the arena: EMBER-0 breaks, EMBER v2 holds. Fallback is the pre-recorded run in a third tab.

## Slide 11 · build

Build and limits
Real code, honest limits.
Built
Three views
hub, phone, arena, over one transport
Four cores
scheduler, EMBER, key chains + quorum, framing
Swappable link
realtime tonight, UART or radio tomorrow
58automated tests passing
What we don’t claim
The mesh is logical.
Hops route through the hub. The failures are real.
Erasure binds honest nodes.
Not an insider who copied a key.
Clocks drift.
Hub beacons hold them within one 1 s epoch.
EMBER is educational.
It needs independent review.
React + TypeScript · github.com/MithunSidhaarth/lastcall11 / 12

Speaker notes: Left side: three views of one app, the hub, the phones and the arena, all talking through one transport interface. Tonight that is a realtime channel, but the cores never see it, so the same code could sit on a UART or a radio. Underneath are four small cores: the scheduler we already proved with a million fuzzed events, the cipher in both versions, the key chains with the quorum, and the framing. Fifty-eight automated tests pass. Right side: say the limits before the judges ask. The mesh is logical over a hub, erasure protects against late action by honest nodes but not a determined insider, clocks are kept in step by beacons to within one epoch, and EMBER is an educational design.

## Slide 12 · close

[diagram]
Born late. Die on time.
Keys that live only inside their window. A crowd that has to agree.
Team Byte Me · Mithun Sidhaarth and Pramish Bhusal
halflife-1qs.pages.dev
?hl=hub · ?hl=node · ?hl=arena · github.com/MithunSidhaarth/lastcall
Thank you12 / 12

Speaker notes: Close on the line and leave this slide up for questions, so the join link stays on screen. Likely questions: what stops an insider keeping a key (nothing, we say so; erasure protects against honest late action); what if attackers bring k phones (they need k guardian approvals from people, inside ten seconds); clock skew (hub beacons keep phones within one 1 s epoch); is EMBER secure (educational, v0 broken on purpose, v2 resists the attacks we showed); why one frame (the same fields answer all four specs, which removes the seams where bugs live).
