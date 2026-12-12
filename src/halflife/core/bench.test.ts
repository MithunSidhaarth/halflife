import { test } from 'vitest';
import { random } from './bytes';
import { avalanche, seal, open, v0Xor } from './ember';

test('bench', async () => {
  const key = random(16), n = random(12) as Uint8Array<ArrayBuffer>, ad = random(21) as Uint8Array<ArrayBuffer>, pt = random(48) as Uint8Array<ArrayBuffer>;
  const N = 20000;
  for (let i = 0; i < 2000; i++) seal(key, n, ad, pt);
  let t = performance.now();
  for (let i = 0; i < N; i++) seal(key, n, ad, pt);
  const e2 = ((performance.now() - t) * 1000) / N;
  const { ct, tag } = seal(key, n, ad, pt);
  t = performance.now();
  for (let i = 0; i < N; i++) open(key, n, ad, ct, tag);
  const e2o = ((performance.now() - t) * 1000) / N;
  t = performance.now();
  for (let i = 0; i < N; i++) v0Xor(key, i, pt);
  const e0 = ((performance.now() - t) * 1000) / N;
  const k = await crypto.subtle.importKey("raw", random(16) as Uint8Array<ArrayBuffer>, 'AES-GCM', false, ['encrypt']);
  for (let i = 0; i < 500; i++) await crypto.subtle.encrypt({ name: 'AES-GCM', iv: n, additionalData: ad }, k, pt);
  t = performance.now();
  for (let i = 0; i < 5000; i++) await crypto.subtle.encrypt({ name: 'AES-GCM', iv: n, additionalData: ad }, k, pt);
  const aes = ((performance.now() - t) * 1000) / 5000;
  console.log(JSON.stringify({ ember2_seal_us: e2.toFixed(2), ember2_open_us: e2o.toFixed(2), ember0_us: e0.toFixed(2), aesgcm_webcrypto_us: aes.toFixed(2),
    aval: [1,2,3,4].map(r=>avalanche(r,true,64).toFixed(3)), aval_v0_3: avalanche(3,false,64).toFixed(3) }));
});
