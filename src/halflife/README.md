# HALF-LIFE

Routes: `?hl=hub` (big screen, join QR, judge console), `?hl=node` (phone streetlight). Add `&net=local` to run over BroadcastChannel between tabs with no network; add `&room=ABCD` to pick a room.

## Layout
- `core/ember.ts` EMBER permutation (8x32-bit ARX, rot 7/11/13/3), EMBER-2 duplex AEAD (`seal`/`open`, 128-bit key, 96-bit nonce, 64-bit tag), EMBER-0 weak stream (`v0Xor`, `v0RecoverKey`), EMBER-H hash, `avalanche`, `diffusionMatrix`.
- `core/chains.ts` forward chain F (erased after 11 epochs), TESLA reverse chain R (disclosed one epoch at a time), `messageKey(F[e], R[e+rel])`.
- `core/frame.ts` 21-byte header + payload + 8-byte tag + CRC-16, COBS + 0x00 on the wire. Header = AEAD associated data.
- `net/bus.ts` `Bus` interface: `send(dir, wire)`, `listen(dirs, handler)`. Dirs: `down` (hub to all), `up` (nodes to hub), `verdict` (public telemetry). `MemoryBus`, `TabBus`, `MultiBus`, `Conditioner` (real loss/dup/cut).
- `net/supabase.ts` Supabase Realtime broadcast. Topic `hl-<ROOM>-<dir>`, event `f`, payload `{ w: base64(wire bytes) }`.
- `runtime/hub.ts` `Hub`: beacons, enrolment (ECDH P-256), scheduler-driven TX, ACK/retry, repair, liveness, routes, eviction + rekey, metrics.
- `runtime/node.ts` `HLNode`: discovery, join, verify path, sealed buffer, key erasure, uplink queue, heartbeats.
- `ui/session.ts` `startHub()` (the exact hub used by `?hl=hub`), `netBus(room, dirs)`, `joinUrl(room)`, `Fleet` (virtual nodes), `useLive`.

## Node verify path (broadcast DATA, EMBER-2), in order
1. CRC / COBS / length -> dropped silently (link noise)
2. `(src, sess, seq)` already processed in the last 10 s -> `DUPLICATE`
3. `F[formEpoch]` not held: older than the window -> `KEY_ERASED`; newer than enrolment -> `NO_KEY`
4. `R[formEpoch+rel]` already public on arrival -> `LATE` (TESLA rule)
5. otherwise hold as sealed until `R[release]` arrives in a beacon
6. AEAD tag -> `TAG_FAIL`
7. authenticated formation time older than 10 s -> `EXPIRED`
8. deliver, ACK. Frames without the v2 flag while the hub runs v2 -> `DOWNGRADE`.
Codes: `S` in `runtime/proto.ts`. `HLNode.onSecurity` fires for each decision; phones publish it on the `verdict` topic as JSON `{node, name, code, reason, detail, t}`.

## EMBER-0 (the shipped weakness)
3 rounds, no round constants, keystream block = whole 256-bit permutation output of `(K0..K3, seq, "EMB0", 0, blockIndex)`, nonce = seq only, no tag, one shared group key, no replay window, no expiry. Breaks: replay is accepted; bit flips pass through; 32 bytes of known plaintext give a full keystream block, run `permuteInv` (3 rounds) and the key is in words 0..3 (`v0RecoverKey`). Alert plaintext = `[kind=1][msgId u16][utf8 text]`.

## Tests
`npx vitest run src/halflife` (cipher, chains, frames, and a hub + 2 nodes over an in-memory bus: all PS1 tests, scheduled release, replay at 2 s and 12 s, tamper, v0 key recovery, expiry, rogue eviction + rekey, heal).
