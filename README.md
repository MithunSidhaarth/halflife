# HALF-LIFE

**City commands that are born late and die on time.** A command's key exists only inside its window. Too early, and the key hasn't been released yet. Too late, and every honest device has already erased it. A recorded command is just noise tomorrow.

**Live:** [halflife-1qs.pages.dev](https://halflife-1qs.pages.dev) · [hub, big screen](https://halflife-1qs.pages.dev/?hl=hub) · [join as a streetlight, phone](https://halflife-1qs.pages.dev/?hl=node) · [3D city command](https://halflife-1qs.pages.dev/?hl=city) · [attack arena](https://halflife-1qs.pages.dev/?hl=arena)

![HALF-LIFE home: born late, die on time](docs/media/halflife/home.jpg)

## The problem

- **Dallas, 7 April 2017.** All 156 outdoor emergency sirens went off just before midnight, set off by a radio signal nobody had authorised.
- **CU Boulder, 2019.** Researchers broadcast fake "Presidential Alerts" to nearby phones using off-the-shelf software radios (Lee et al., *This is Your President Speaking*, MobiSys 2019).

Sirens, signals and phone alerts act on any well-formed command, and a recorded command works tomorrow just as well as today.

## The idea

Every command is sealed under a key built from two hash chains:

- A **forward chain F**. Each device erases its F keys once they are 10 s old, so a late copy can't be opened.
- A **reverse chain R**, released one epoch at a time in beacons (TESLA-style delayed disclosure). A command can't be opened before its release key is public, so a scheduled order can't fire early.

So the time window isn't a rule the software promises to follow. The keys enforce it. For the most critical commands, the hub deals the key as **Shamir shares to k of n guardian phones** and then erases it. The command fires only if enough guardians hold to approve inside its window, and then every phone in the zone sounds the siren together.

**Prior art, credited:** hash chains, TESLA delayed key release (Perrig, Canetti, Tygar and Song, 2000) and Shamir secret sharing (1979). What's new here is putting them in one frame: time windows enforced by the keys on both ends, a crowd quorum, and a priority scheduler on the same link.

## How it meets each problem statement

Every sponsor demo test is a live button in the hub's **Judge console**: 17 tests, run against the real hub and real phones.

| Track | Sponsor spec | Live tests |
|---|---|---|
| T1 PS1 | Coordinator–client protocol: discovery, ACK and retransmit, unreachability, duplicate detection | T1 Discovery · T2 Two-way packets · T3 Packet loss · T4 Unreachable · T5 Recovery · T6 Duplicates |
| T1 PS2 | Smart message queue scheduler: priority, formation time, 10 s lifetime, scheduled broadcast, capacity | P1 Priority order · P2 Scheduled broadcast · P3 Expiry · P4 Priority vs schedule · P5 Queue capacity |
| T1 PS3 | Self-healing network | H1 Progressive failure: a silent node is marked unreachable after 5 s and routes are recomputed in milliseconds (timed live in the hub log) |
| T2 PS1 | Design a lightweight cipher, then attack it | X1 Replay and key erasure · X2 Tamper and forge · X3 Rogue insider · X4 Break v0, then v2 · X5 Crowd quorum |

The scheduler is the same deadline-aware core as [Lastcall](LASTCALL.md): priority first, then the nearest deadline. A deadline is fixed at formation + 10 s, retries never extend it, scheduled broadcasts are never sent early, and every drop is logged with a reason.

![Hub: join QR, broadcast composer, scheduler queue, key ribbon](docs/media/halflife/hub.jpg)

## EMBER, our lightweight cipher

| | EMBER-2 (v2) | AES-GCM |
|---|---|---|
| Seal / open, 48 B payload | **2.2 µs / 1.8 µs** (pure JS, Node 22) | 38.6 µs via WebCrypto, mostly async call overhead, so we claim no speed-up |
| Per-packet crypto overhead | **8 B** (64-bit tag; the nonce comes from header fields) | 28 B (12 B nonce + 16 B tag) |
| State / key | 256-bit state (32 B) / 128-bit key (16 B) | |
| Avalanche | 50% after 3 rounds (47% after 2) | |

EMBER-2 is a duplex AEAD with a 128-bit rate and 128-bit capacity: 12 rounds to initialise and finalise, and 6 between blocks. The duplex construction is borrowed (ASCON-style), but the 8×32-bit ARX permutation, its rotations and its constants are ours. A whole frame is 31 B plus payload: a 21 B header (the AEAD associated data), an 8 B tag and a 2 B CRC-16, COBS-framed on the wire.

**EMBER-0** is the deliberately weak version we hand to the rival team: 3 rounds, no tag, and a nonce that is just a counter. A single 32-byte known plaintext recovers the key. *Educational design: not production-secure without independent review.*

## Attack arena

A rival scans the QR code and gets an attack console on their phone (`?hl=attack`). Every frame they send is judged by real streetlight code.

| Attack | Against EMBER-0 | Against EMBER-2 |
|---|---|---|
| Break EMBER-0 | key recovered from one alert | the v0 break recovers nothing; a v0 frame is a DOWNGRADE |
| Replay | accepted | DUPLICATE at 2 s, KEY ERASED at 12 s |
| Bit-flip | text rewritten without a key | TAG FAIL |
| Forge | accepted | TAG FAIL |
| Send early | accepted | NO KEY (release key not yet public) |
| Stolen key | accepted | LATE KEY |
| Fake quorum | | QUORUM FAIL, alert stays sealed |
| Jam (60% loss for 8 s) | | alerts still land: ACK, retry, repair |

Every EMBER-2 outcome has a unit test in `src/arena/arena.test.ts`. A rogue insider phone is evicted, and everyone else re-keys (`src/halflife/runtime/halflife.test.ts`).

| 3D city command (`?hl=city`) | Attack arena (`?hl=arena`) |
|---|---|
| ![City command](docs/media/halflife/city.jpg) | ![Attack arena](docs/media/halflife/arena.jpg) |

## Crowd quorum and phone sirens

- In a room of 5 guardians, 3 must approve (2 when there are 2 to 4 guardians). Each guardian holds for 0.7 s to approve.
- Shares are Shamir over GF(256), and the hub erases the key after dealing them.
- Made-up shares rebuild the wrong key: **QUORUM FAIL**, and the command stays sealed.
- No quorum within 10 s, and the command dies with its keys.
- Once a command fires, every phone in the zone wails in sync at the hub's fire instant (Web Audio) and strobes. On an iPhone, turn the silent switch off.

## Videos, deck and demo script

- 38-second sponsor-proof cut (EMBER broken vs held, hidden-test checklist): [video/halflife-38s.mp4](video/halflife-38s.mp4)
- 30-second voiced cut: [video/halflife-30s.mp4](video/halflife-30s.mp4). It's built in [Remotion](https://www.remotion.dev/) from `video/src/hl/`.
- Pitch deck (12 slides): [PDF](docs/HALF-LIFE-pitch-deck.pdf) · [text with speaker notes](docs/halflife-pitch-deck.md)
- Demo script and judge Q&A: [docs/halflife-demo-script.md](docs/halflife-demo-script.md)
- Team briefing (PDF): [docs/HALF-LIFE-briefing.pdf](docs/HALF-LIFE-briefing.pdf)

## Run it

```bash
npm i
npm run dev        # http://localhost:5173
npx vitest run     # 58 tests: EMBER, chains, frames, hub + nodes, arena, quorum, scheduler, fuzz
npm run build
```

| Route | What it is |
|---|---|
| `/` | HALF-LIFE home: 3D night city, replayed attack, interactive quorum |
| `/?hl=hub` | Hub for the big screen: join QR, composer, queue, key ribbon, judge console |
| `/?hl=node` | A phone joins as a streetlight |
| `/?hl=city` | 3D city command center |
| `/?hl=arena` · `/?hl=attack` | Attack arena on the big screen · attack console on a phone |
| `/lastcall` | Lastcall, the scheduler explainer ([LASTCALL.md](LASTCALL.md)) |

Add `&net=local` to run between browser tabs with no network (BroadcastChannel), or `&room=ABCD` to pick a room. Over the network, phones and hub talk through Supabase Realtime broadcast.

## Layout

```
src/halflife/core      EMBER cipher, hash chains, Shamir, frame codec (pure, tested)
src/halflife/runtime   Hub and HLNode: beacons, enrolment (ECDH P-256), scheduler TX, ACK/retry, repair, liveness, eviction, quorum
src/halflife/net       Bus interface: in-memory, tabs, Supabase Realtime, loss/dup conditioner
src/halflife/ui        hub page, node page, judge console, siren
src/halflife/city      3D city command center
src/arena              attack arena and referee
src/home               the 3D home page
src/core, src/ui       Lastcall scheduler and explainer
video/                 Remotion source and renders
docs/                  decks, demo scripts, screenshots
```

Stack: React 19, TypeScript, Vite, Tailwind, Framer Motion and three.js, plus Supabase Realtime for the live link. More detail on the protocol is in [src/halflife/README.md](src/halflife/README.md).
