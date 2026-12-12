# HALF-LIFE 3-minute live demo script

Live doc: https://claude.ai/artifact/B1y5oHDm42JrSyCzDCxrXZ · Deck: https://claude.ai/artifact/5q7UTDCGTHnG8fyrtnawyD

Three roles: the **driver** runs the hub on the projector, the **speaker** talks and holds the mic, the **runner** hands a phone to a judge and the lab laptop to the rival team. Lines in quotes are what to say.

## Before you go on

- Run everything on our own hotspot, not venue Wi-Fi (client isolation and captive portals are the biggest risk).
- Projector: the hub at `[app URL]/?hl=hub`, join QR visible. Deck in a second tab.
- Lab laptop for the rival team at `[app URL]/?hl=lab`, set to EMBER-0.
- Two spare phones already joined at `[app URL]/?hl=node`, one for the judge, one backup.
- Schedule the EVACUATE for about 1:50 into the talk, so it fires during the moment section.
- Fallback: the pre-recorded full run, cued in a third tab.

## 0:00 to 0:20 · The hook (slides 1 to 3)

"April 2017, just before midnight: a radio signal sets off all 156 emergency sirens in Dallas. City systems act on whatever arrives. HALF-LIFE makes a command's key exist only inside its window: too early, it can't be opened; too late, the key is gone."

## 0:20 to 0:40 · One frame, two chains (slides 4 and 5)

"One frame does four jobs. The sequence number catches duplicates and replays. The birth time is authenticated, so nothing can stretch the ten-second life. And two key chains carry time: one erases keys after ten seconds, the other releases a key each second, so a scheduled order can't be opened early."

## 0:40 to 1:15 · The link, in a judge's hand (hub + slide 8 as backup)

1. "Everyone, scan the QR on screen." Phones join and glow amber. The runner hands a judge a phone. "No peer id was typed. That's discovery."
2. "Every frame you see on the byte strip is framed and checked."
3. Judge drags the **loss slider**. "Those frames really drop. Watch the retry counter."
4. "Airplane mode on, please." Both screens show **UNREACHABLE**. "And off." It reconnects.
5. Tap the **duplicate injector**. "A resent frame is flagged DUPLICATE, never delivered twice."

## 1:15 to 1:40 · The city heals (slide 10)

"Your phones are the streetlights. Rows two and four: airplane mode, now." Point at the hub chart. "Delivery drops. Rows back on." Read the recovery off the chart: "Healed in [__] seconds." Say the honesty line: "The hops are logical through the hub; every failure you just caused was real."

## 1:40 to 2:05 · The moment (slide 14)

Lights down if possible. Point at the scheduled EVACUATE on the hub. "That's a real order, sitting there as bytes nobody can read. Its key doesn't exist yet." Let the countdown hit zero. The key drops and the wave runs through the room. Pause. Let it land.

## 2:05 to 2:40 · The rival attack console (slides 11 and 12)

1. Rival team on EMBER-0: **replay the siren**. It's accepted and the room flashes red. "That's what a weak cipher does."
2. **Known plaintext**: one tap recovers the keystream.
3. Switch the lab to **EMBER v2**. Replay within ten seconds: **DUPLICATE**. Replay after: **KEY ERASED**. "The key isn't hidden. It's gone."
4. Flip a byte: the tag fails. Mark a phone as rogue: it goes black while everyone else re-keys.

## 2:40 to 3:00 · Numbers and close (slides 13 and 18)

"EMBER v2 adds 16 bytes per packet, against 28 for AES-GCM, and costs [__] microseconds per packet in plain JavaScript. And the scheduler underneath is the one we fuzzed with a million events and zero violations. HALF-LIFE: born late, die on time."

Leave slide 18 up with the join link for questions.

## If a judge asks for the PS2 tests

Open the judge console on the hub and click the five buttons in order: priority, scheduled broadcast (locked ciphertext until its key is released), expiry at 10 s (the key slot zeroes), priority versus schedule, and capacity (QUEUE FULL, lowest priority evicted).

## Likely judge questions

- **Can an attacker just keep a copy of the key?** An insider who copied it before erasure could. Erasure stops honest nodes acting late, and we say so on slide 15.
- **What about clock skew between phones?** The hub sends time beacons and we allow 1 second of skew.
- **Is EMBER secure?** It's a one-night educational design. v0 is weak on purpose; v2 resists every attack we showed. It would need independent review before real use.
- **Is this a real mesh?** The hops are logical over the hub. The outages, packet loss and recovery are real.
- **What's actually new here?** Hash chains and TESLA-style delayed key release are known, and we credit them (slide 6). What's new is enforcing the time window with the keys themselves, in one frame that also does the link, scheduling and healing.
- **Does it scale to millions?** The hub releases one key per second for everyone, so its load doesn't grow with device count, and each device verifies a key with one hash. The frame rides any transport, including cell broadcast and LoRa, with separate chains per zone and tier (slide 17). Tonight we show one hub and one room.
- **Why one frame?** The same fields answer all four specs, so there are no seams between modules for bugs to live in.
