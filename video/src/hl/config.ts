// HALF-LIFE explainer: every name and number on screen lives here.
// Only real, measured values. Leave a field '' to hide it.
export const HL = {
  name: 'HALF-LIFE',
  tagline: 'Commands born late, dying on time.',
  track: 'Track 1 · PS1–PS3 + lightweight cipher',
  url: 'lastcall-a9c.pages.dev/?hl=hub',
  cipher: 'EMBER',
  overheadBytes: 8, // 64-bit tag; nonce built from header fields
  usPerPacket: '2.2 µs seal · 1.8 µs open', // Node 22, 48 B payload
  ramBytes: '32 B state + 16 B key',
  vsAes: '8 B per packet vs 28 B for AES-GCM · avalanche 0.50', // no speed claim vs AES (WebCrypto timing is async overhead)
  windowS: 10,
  dallas: {date: 'APR 07 2017', time: '23:42', sirens: 156},
};
