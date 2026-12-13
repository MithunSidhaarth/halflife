# Handoff: context for the next agent

Last updated 13 Dec 2026 (IST). Read this first, then `README.md`, `src/halflife/README.md` and the docs in `docs/`.

## 1. What this is

This is an international hackathon entry (12–13 Dec 2026). The person is `MithunSidhaarth` on GitHub and works in IST. Claude wrote all of the code, in several parallel threads.

The sponsor's hidden specs map the public problem statements to these demos:

- **T1 PS1:** a UART-style protocol with 1 coordinator and 1 client: discovery, ACK and retransmit, unreachability, duplicate detection. 6 demo tests.
- **T1 PS2:** a smart message queue scheduler: priority, formation time, a 10 s lifetime that retries can't reset, scheduled broadcasts that are never sent early, unicast and broadcast, and capacity handling. 5 demo tests.
- **T1 PS3:** a self-healing network. There is no sponsor spec for it.
- **T2 PS1:** design a novel lightweight cipher, then break it. Teams swap ciphers and attack each other, and performance metrics are required.

No hardware is provided, and simulators are allowed.

There are two products in one repo:

1. **Lastcall.** This came first. It's a deadline-aware message scheduler for T1 PS2, with an explainer UI, a FIFO duel, a fuzz proof, and a live phone mode with airplane mode as the window. It now lives at `/lastcall`. Its write-up is the README on lastcall and LASTCALL.md on halflife.
2. **HALF-LIFE.** This is the main entry now. It fuses PS1, PS2, PS3 and the cipher. City commands are sealed under keys that exist only inside their window: a forward hash chain F is erased after 10 s, and a TESLA-style reverse chain R is disclosed one epoch per second. Too early, and the key isn't out yet. Too late, and it's been erased. Phones in the room act as streetlights, so they are the nodes.

## 2. Repos, branches, deploys (important rules)

| Thing | Where |
|---|---|
| Working repo | https://github.com/MithunSidhaarth/lastcall, `main`. **Push here only.** |
| Mirror repo | https://github.com/MithunSidhaarth/halflife, `main` = lastcall main plus one README commit: the HALF-LIFE `README.md`, the Lastcall README as `LASTCALL.md`, and `docs/media/halflife/*.jpg`. **Never push code straight to halflife.** It once caused a conflict in `src/home/Scene.tsx`. |
| Sync | The reviewer thread merges lastcall `main` into a local `hl-main` branch, then runs `git push hl hl-main:main`. Code must stay identical; only the README files differ. |
| Branch-only sessions | Some threads can push only to their own branch (the core thread uses `claude/project-thread-yezb35`). The reviewer verifies the work (tests, build, tsc), merges it into lastcall main, then mirrors it. |
| HALF-LIFE live site | https://halflife-1qs.pages.dev (Cloudflare Pages, deploys from **halflife** main) |
| Lastcall live site | https://lastcall-a9c.pages.dev (Cloudflare Pages, deploys from **lastcall** main). It serves the same app, so the HALF-LIFE routes work there too. |
| Vercel | The project "lastcall" exists on team "adyu", but its git deploys fail because the Vercel GitHub app can't reach the private repo. Ignore it unless the person asks. |
| Cloud sandbox limits | Sessions here cannot reach `*.pages.dev` or `supabase.co` (the proxy returns 403), and can't change repo settings such as the About field. Ask the person to check the live sites. |

## 3. Routes

| Route | What it is | Code |
|---|---|---|
| `/` | HALF-LIFE home: photoreal 3D night street, siren mast, key ring, interactive crowd-quorum section | `src/home/` |
| `/?hl=hub` | Hub for the big screen: join QR, composer, scheduler queue, key ribbon, metrics, **judge console (press J, 17 tests)** | `src/halflife/ui/HubPage.tsx` |
| `/?hl=node` | A phone joins as a streetlight. After 7 s with no hub it shows a "no hub" panel with one-tap Join for live rooms and a box to type a code. | `src/halflife/ui/NodePage.tsx` |
| `/?hl=city` | 3D city command center. **It is a hub.** Open `?hl=city` *or* `?hl=hub` per room, never both. | `src/halflife/city/` |
| `/?hl=arena` · `/?hl=attack` | Attack arena on the big screen · attack console on a phone | `src/arena/` |
| `/lastcall` (or `?view=`, `?v=lastcall`) | Lastcall explainer. `public/_redirects` maps `/lastcall`. | `src/App.tsx`, `src/core`, `src/ui` |
| `/?mode=hub` · `/?mode=device` | Lastcall live fleet · phone (Supabase tables) | `src/live/` |

Modifiers: `&room=ABCD` picks a room; otherwise the hub picks a random 4-letter one, and phones must match it, so scan the hub's QR. `&net=local` runs over BroadcastChannel between tabs of **one browser only**, which is the offline fallback; phones can't join that way. `?virt=N` sets the number of virtual city lights (default 30).

## 4. What's built (HALF-LIFE)

- **Core** (`src/halflife/core`):
  - EMBER cipher: an 8×32-bit ARX permutation with our own rotations and constants.
  - **EMBER-2**: a duplex AEAD with a 128-bit rate and 128-bit capacity, 12 rounds to init and finalise, 6 between blocks, a 128-bit key, a 96-bit nonce from header fields, and a 64-bit tag.
  - **EMBER-0**: deliberately weak. It has 3 rounds, no tag, and nonce = seq, and one 32-byte known plaintext recovers the key in under 100 ms.
  - Hash chains F and R, Shamir over GF(256), and the frame codec: a 21 B header (the AEAD associated data) + payload + 8 B tag + 2 B CRC-16, sent with COBS and a 0x00 delimiter.
- **Runtime** (`src/halflife/runtime`): the Hub and HLNode.
  - Beacons and enrolment (ECDH P-256).
  - The Lastcall scheduler drives transmission.
  - ACK and retry, repair, and liveness: `NODE_TIMEOUT_MS = 5000`, so a silent node is unreachable after 5 s and routes are recomputed in milliseconds, timed live in the hub log.
  - Zone alerts.
  - Rogue eviction plus re-key.
  - The node verify path, in order: CRC, DUPLICATE, KEY ERASED / NO KEY, LATE KEY, held sealed, TAG FAIL, EXPIRED, deliver, DOWNGRADE.
- **Crowd quorum**: `hub.alert(text, 7, 0, zone, true)` deals a 16 B key Q as Shamir shares to up to 5 guardian phones, with real phones chosen first. The threshold is k = 3 of 5, or 2 when there are 2 to 4 guardians, and the hub then erases Q. A guardian holds for 0.7 s to approve. Made-up shares give QUORUM FAIL. With no quorum within 10 s, the command dies with its keys. Virtual guardians auto-approve after 0.7 to 3.3 s, and that can be toggled on the hub.
- **Phone sirens**: about 0.7 s after the k-th approval, the hub sets a fire instant. Every in-zone phone then plays a Web Audio wail, strobes amber at 4 Hz for 3.6 s and vibrates. Audio is unlocked by the "Light up" tap, and iPhones need the silent switch off.
- **Arena, 8 attacks**. EMBER-2 outcomes have tests in `src/arena/arena.test.ts`:

  | Attack | Outcome against EMBER-2 |
  |---|---|
  | Break EMBER-0 | nothing recovered; a v0 frame is a DOWNGRADE |
  | Replay | DUPLICATE at 2 s, KEY ERASED at about 12 s |
  | Bit-flip | TAG FAIL in flight, LATE KEY after release |
  | Forge | TAG FAIL |
  | Send early | NO KEY |
  | Stolen key | LATE KEY |
  | Fake quorum | QUORUM FAIL |
  | Jam | alerts still land with 60% loss on the referee's link for 8 s |

  Scoring is +10 per try, +25 per new attack type and +250 per breach.
- **Judge console**: 17 tests (T1–T6, P1–P5, H1, X1–X5). They pass in a browser, except T4, which needs a real phone in airplane mode.
- **Transport**: Supabase Realtime broadcast on project `sfelvbaruuhxkqlapygq` (team "adyu"). The topics are `hl-<ROOM>-down`, `-up`, `-verdict` and `-arena`, plus `hl-lobby` for hub announcements. The URL and the publishable key are hardcoded, and no env vars are needed. To debug "finding the hub", check which `hl-<ROOM>` topics are live in Supabase `query_logs` (realtime_logs).
- **Measured numbers** (Node 22, 48 B payload):
  - Seal 2.2 µs and open 1.8 µs.
  - 8 B of crypto overhead vs 28 B for AES-GCM.
  - Avalanche 0.47 after 2 rounds and 0.50 after 3.
  - AES-GCM through WebCrypto measured 38.6 µs, but that's async overhead, so **never claim a speed win**.
- **Tests**: 58 vitest tests (`npx vitest run`), covering the Lastcall scheduler and its 200k-event fuzz plus the HALF-LIFE core, runtime, quorum and arena. The timing-sensitive tests were hardened in a6a90a1.

## 5. Lastcall (still live at /lastcall)

- The scheduler is pure TypeScript with an injected clock (`src/core/scheduler.ts`). The rules are:
  - deadline = formedAt + 10 s, fixed;
  - a message is eligible only if `now < deadline && now >= scheduledAt && now >= nextRetryAt`;
  - order is priority, then deadline, then formation time, then id;
  - when full, purge expired messages first, then evict the lowest priority nearest its deadline, or reject the newcomer.
- Duel: FIFO delivers 0/3 critical and its flood alarm expires at 13.2 s. Lastcall delivers 3/3, sending the alarm 1.25 s after it formed, with a mean critical latency of 1.9 s. Both send 10 frames over a 16 s, 23-message trace.
- The fuzz runs 1M events in the app with 0 violations (seed 2026), and 200k on every test run.
- There is **no C port**. Never claim one.

## 6. Media and docs

- Videos are Remotion source in `video/`:
  - `video/explainer.mp4` (Lastcall, 95 s) and `video/explainer-30s.mp4`.
  - `video/halflife-30s.mp4` and `video/halflife-38s.mp4`, the sponsor-proof cut: EMBER-0 broken vs EMBER-2 holding, plus a hidden-test checklist. Both end on `halflife-1qs.pages.dev/?hl=hub`.
  - Voiceovers are ElevenLabs takes the person uploaded (`video/public/*.mp3`). Claude can't download from ElevenLabs, so ask the person to upload.
  - The Dallas line in the HL voiceover says "replayed", while the screen says "spoofed". Officials only confirmed it was a radio signal.
- HALF-LIFE:
  - Deck: 12 slides, fonts Archivo, IBM Plex Sans, Instrument Serif and JetBrains Mono. https://claude.ai/artifact/5q7UTDCGTHnG8fyrtnawyD, plus `docs/HALF-LIFE-pitch-deck.pdf` and the text in `docs/halflife-pitch-deck.md`.
  - Demo script: https://claude.ai/artifact/B1y5oHDm42JrSyCzDCxrXZ and `docs/halflife-demo-script.md`.
  - 15-page team briefing: `docs/HALF-LIFE-briefing.pdf` (doc https://claude.ai/artifact/WjX57n1TLoKviMckLUHhvA).
- Lastcall: the deck https://claude.ai/artifact/SEXLE3Tk9BPBrZR3Wbhyzi and `docs/pitch-deck.md`; the script `docs/demo-script.md`.
- Every number in the decks and READMEs was checked against the code. Keep it that way: when the code changes, update the copy, or the other way round.

## 7. Design rules the person cares about

- Awwwards-level polish, with **no AI-slop copy or UI**. Photoreal beats stylised. The person called an earlier procedural hero "looks like a baby made it".
- **Smoothness beats effects.** The photoreal hero was "laggy" on real hardware, so the 7aaa347 perf pass:
  - dropped the reflector, DOF, AO and CA;
  - merged geometry, which cut draw calls from about 1860 to about 134 and triangles from 6.1M to 0.75M;
  - capped at 4 point lights and dpr ≤ 1.25 (1 on phones);
  - uses only the 1k HDRI.

  Don't add those effects back.
- **Never add a custom cursor**, because the person disliked it.
- Don't use drei `<Html>`, which crashes with React 19 StrictMode. Use projected DOM labels instead.
- Shared tokens: ink #0F1115, amber #FF9F43 (urgency), blue #5CC8FF (scheduled or sent). HALF-LIFE uses the fonts listed above; Lastcall uses Space Grotesk, Inter and JetBrains Mono.
- Only claim what the code does. Credit prior art: TESLA (Perrig et al. 2000), hash chains, Shamir 1979, and an ASCON-style duplex. EMBER is labelled an "educational design, not production-secure".

## 8. Known risks (check these before the demo)

1. **The real-phone network path is untested from Claude's side.** The sandbox can't reach Supabase or pages.dev, so the person must run a dry run: hub on a laptop, 3 to 5 real phones scanning the QR, a quorum alert, airplane mode for T4, and the arena from a second phone. The fallback for a single laptop is `&net=local` in tabs.
2. **16-bit node ids can collide.** `HLNode.id = 1 + random(0xfffd)` (`src/halflife/runtime/node.ts:94`) and the session id is a 16-bit random too. Collisions are unlikely with a room of phones, but they grow with large virtual fleets (a birthday bound of about 1% at around 36 nodes). A fix would be for the hub to assign ids at enrolment, or to reject duplicates when a node joins.
3. **Hero performance is unverified on a real GPU after 7aaa347.** Headless swiftshader starves timers, so frame rates measured here mean nothing. Ask the person to check `/` on their laptop and on a phone.
4. **Team name** is "Byte Me" (members Mithun Sidhaarth and Pramish Bhusal) in both decks and the briefing. "Mithun Sidhaarth" was guessed from the GitHub handle and still needs the person's confirmation.
5. **The Supabase tables are anon-writable** (Lastcall live mode) through the publishable key. That's fine for a demo, but RLS should restrict anon to insert and select only.
6. **One room per hub tab.** `?hl=hub` and `?hl=city` share a localStorage room code, so don't open both for the same room.
7. The home bundle includes three.js (a large chunk, lazy-loaded), and the hero assets in `public/hero` add about 12 MB, which hurts on slow venue Wi-Fi. Preload the site before presenting.
8. A Dallas wording mismatch in the HL 30 s voiceover: "replayed" is reported, not confirmed. Re-record the take if a judge is likely to know the incident.

## 9. Ideas for what could come next

- **Hardening:** hub-assigned node ids; server-side checks of arrival time, so the hub doesn't trust phone clocks (the deck already calls this a next step); RLS policies; a cap on rate per room.
- **Cipher:** an independent cryptanalysis write-up of EMBER-2 (differential and linear trails for 6 and 12 rounds); constant-time review; a C99 port for microcontrollers (a fixed-memory core with no malloc), then measure cycles on an ESP32.
- **Real radio:** run the frame codec over a real UART or LoRa link (Wokwi ESP32 twin or real boards), so PS1 is shown on wire bytes, not just WebSockets.
- **Scale:** a per-zone and per-tier chain hierarchy; layering onto cell broadcast or CAP alerting as an authenticity and freshness layer, a story the deck already tells; a load test with thousands of virtual nodes.
- **Product:** an operator log export, a replay timeline of a whole incident, and PWA installs for guardians with push wake-ups.
- **Demo polish:** a pre-recorded fallback run in a third tab (already in the script); a one-click "judge mode" that opens hub, city and arena on one screen.

## 10. How to run

```bash
npm i
npm run dev        # http://localhost:5173
npx vitest run     # 58 tests
npm run build      # tsc -b && vite build. Must stay green before pushing to main.
npm run lint       # oxlint (video/ ignored)
```

Remotion: `cd video && npm i && npx remotion studio src/index.ts`. The compositions are Explainer, Short30, HalfLife30 and HalfLife38.

## 11. Project memory and threads

Project memory (`/channel_private/`): `hackathon-brief.md`, `halflife-build.md`, `halflife-arena.md`, `halflife-city.md` and `lastcall-app.md` hold the same facts in more detail.

Thread roles:

- coordinator (project chat)
- core build (HALF-LIFE runtime, can push only to branch `yezb35`)
- arena
- city
- home and hero
- video (Remotion)
- deck, script and briefing
- reviewer, which checks everything, pushes to lastcall main and mirrors to halflife
