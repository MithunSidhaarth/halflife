# HALF-LIFE 3-minute live demo script

Live doc: https://claude.ai/artifact/B1y5oHDm42JrSyCzDCxrXZ · Deck: https://claude.ai/artifact/5q7UTDCGTHnG8fyrtnawyD

Three roles: the **driver** runs the hub on the projector, the **speaker** talks and holds the mic, the **runner** hands a phone to a judge and the attack phone to the rival team. Lines in quotes are what to say. Deck: [HALF-LIFE pitch deck](https://claude.ai/artifact/5q7UTDCGTHnG8fyrtnawyD).

## Before you go on

- Run everything on our own hotspot, not venue Wi-Fi (client isolation and captive portals are the biggest risk).
- Projector: the hub at `https://halflife-1qs.pages.dev/?hl=hub`, join QR visible. Deck in a second tab.
- Open the hub first, then have phones scan its QR code. If a phone lands in the wrong room, it offers a one-tap **Join** after 7 s.
- Rival team: a phone on the attack console at `https://halflife-1qs.pages.dev/?hl=attack`, set to EMBER-0, with the arena at `https://halflife-1qs.pages.dev/?hl=arena` on a second screen if available.
- Two spare phones already joined at `https://halflife-1qs.pages.dev/?hl=node`, one for the judge, one backup.
- Ask the audience to turn their volume up and flip the iPhone silent switch off; the **Light up** tap on joining unlocks sound. Only Android phones vibrate.
- Pick three audience members near the front as guardians; real phones are chosen as guardians first.
- Schedule the EVACUATE for about 1:50 into the talk, so it fires during the climax.
- Fallback: the pre-recorded full run, cued in a third tab.

## 0:00 to 0:20 · The hook (slides 1 to 3)

"2017: a radio signal sets off all 156 emergency sirens in Dallas at midnight. 2019: researchers push fake Presidential Alerts to phones with off-the-shelf radios. City alerts trust whatever arrives. HALF-LIFE makes a command's key exist only inside its window, and only when enough people nearby agree."

## 0:20 to 0:40 · One frame, two chains, a quorum (slides 4 and 5)

"One frame does four jobs: the sequence number catches duplicates and replays, the birth time is authenticated so nothing can stretch the ten-second life, and two key chains carry time: one erases keys after ten seconds, the other releases a key each second. On top, the trigger is shared: an evacuation fires only when three of five guardian phones nearby combine their key shares. No single device can set off a city."

## 0:40 to 1:10 · The link, in a judge's hand (hub + slide 7 as backup)

1. "Everyone, scan the QR on screen and turn your volume up." Phones join and glow amber. The runner hands a judge a phone. "No peer id was typed. That's discovery."
2. Judge drags the **loss slider**. "Those frames really drop. Watch the retry counter."
3. "Airplane mode on, please." Both screens show **UNREACHABLE**. "And off." It reconnects.
4. Tap the **duplicate injector**. "A resent frame is flagged DUPLICATE, never delivered twice."

## 1:10 to 1:35 · The city heals (slide 7)

"Your phones are the streetlights. Rows two and four: airplane mode, now." Point at the hub chart. "Delivery drops. Rows back on." Read the reroute time off the hub log: "Dead nodes spotted in five seconds, rerouted in [X] milliseconds." Honesty line: "The hops are logical through the hub; every failure you just caused was real."

## 1:35 to 2:20 · The climax: the room becomes the siren (slides 5 and 10)

1. Lights down if possible. Point at the scheduled EVACUATE on the hub. "That's a real evacuation order, sitting there as bytes nobody can read. Its key doesn't exist yet, and no single phone could make it."
2. **The attack first.** The rival team fires the stolen phone. One share isn't a quorum, so nothing opens. "Silence." They try forged shares: every phone shows **QUORUM FAIL** and the command stays sealed. They replay an old command. "Key erased. Silence."
3. **The real release.** Each guardian phone shows a full-screen "Guardian request" with the order and a countdown. "Guardians: hold the ring." The hub's quorum panel ticks each tile, and every other phone shows "sealed · waiting for the crowd" with progress dots. At the third approval the hub sets one fire instant about 0.7 seconds ahead, and every phone wails, strobes amber and vibrates at the same moment.
4. Pause. Let it land. "Three people in this room just agreed to evacuate it. One thief couldn't."
5. **If guardians freeze:** virtual guardians auto-approve within a few seconds unless the hub has turned that off. **If no quorum arrives in 10 s:** the command dies and its keys are erased, which is also a point worth making.

## 2:20 to 2:45 · The cipher, broken and fixed (slides 8 and 9)

1. On the rival's phone (`?hl=attack`), press **Break EMBER-0**: one 32-byte known plaintext recovers the key. "That's what a weak cipher does."
2. Against **EMBER v2**, run the rest as time allows: **Replay** (DUPLICATE, then KEY ERASED), **Bit-flip** and **Forge** (TAG FAIL), **Send early** (can't open, key not released), **Stolen key** (evicted, everyone re-keys), **Jam** (60% of the radio dropped for 8 s; alerts still land). "The key isn't hidden. It's gone."

## 2:45 to 3:00 · Numbers and close (slides 8, 6 and 12)

"EMBER v2 adds 8 bytes of crypto per packet against 28 for AES-GCM, and seals a packet in 2.2 microseconds in plain JavaScript, with no async round trip. The hub releases one key per second for everyone, so its load stays flat from one room to a city. HALF-LIFE: born late, die on time."

Leave slide 12 up with the join link for questions.

## If a judge asks for the PS2 tests

Open the judge console on the hub and click the five buttons in order: priority, scheduled broadcast (locked ciphertext until its key is released), expiry at 10 s (the key slot zeroes), priority versus schedule, and capacity (QUEUE FULL, lowest priority evicted).

## Likely judge questions

- **What's actually new here?** Hash chains, TESLA-style delayed key release (also proposed for ADS-B and drone Remote ID) and threshold secret sharing are known, and we credit them (slide 6). We found no prior system where bystanders' phones jointly release a city command, and only inside its window.
- **What if attackers bring k phones?** They need k guardian shares from that alert, each released by a person holding to approve, inside its ten-second window. Raising k raises the bar. It's a cost, not a magic wall.
- **Is AES slower than EMBER?** WebCrypto measured 38.6 µs, but that's mostly async call overhead, so we don't claim a speed-up. The real wins are 8 B against 28 B of overhead and no round trip.
- **How is the quorum built?** Shamir secret sharing over GF(256) of a 16-byte release secret, which the hub erases after dealing. The command key mixes it with both chain keys.
- **Does it scale to millions?** The hub releases one key per second for everyone, so its load doesn't grow with device count, and each device verifies a key with one hash. Separate chains per zone and tier keep a breach contained (slide 6). Tonight we show one hub and one room.
- **Can an attacker just keep a copy of the key?** An insider who copied it before erasure could. Erasure stops honest nodes acting late, and we say so on slide 11.
- **What about clock skew between phones?** The hub sends time beacons and we keep phones within one 1 s epoch.
- **Is EMBER secure?** It's a one-night educational design. v0 is weak on purpose; v2 resists every attack we showed. It would need independent review before real use.
- **Is this a real mesh?** The hops are logical over the hub. The outages, packet loss and recovery are real.
