/**
 * Phones become the sirens. Audio must be unlocked by a tap (browser autoplay rules),
 * so "Light up" calls unlockAudio(). Every phone schedules the same hub-clock instant,
 * so a room of phones wails together.
 */
let ctx: AudioContext | null = null;

export function unlockAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx ??= new AC();
    void ctx.resume();
    // a silent blip so iOS treats audio as user-started
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
  } catch {
    /* no audio: the phone still flashes and vibrates */
  }
}

export const audioReady = () => !!ctx && ctx.state === 'running';

/** Wail from `atLocalMs` (wall clock) for `dur` seconds. */
export function siren(atLocalMs: number, dur = 3.6, volume = 0.32) {
  if (!ctx) return;
  const startIn = Math.max(0, (atLocalMs - Date.now()) / 1000);
  const t0 = ctx.currentTime + startIn;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(volume, t0 + 0.06);
  out.gain.setValueAtTime(volume, t0 + dur - 0.3);
  out.gain.linearRampToValueAtTime(0, t0 + dur);
  const comp = ctx.createDynamicsCompressor();
  out.connect(comp).connect(ctx.destination);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 1.15; // the wail
  const depth = ctx.createGain();
  depth.gain.value = 260;
  lfo.connect(depth);
  for (const [type, detune, g] of [['sawtooth', 0, 0.55], ['square', 7, 0.25]] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = 880;
    o.detune.value = detune;
    depth.connect(o.frequency);
    const og = ctx.createGain();
    og.gain.value = g;
    o.connect(og).connect(out);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }
  lfo.start(t0);
  lfo.stop(t0 + dur + 0.05);
  setTimeout(() => navigator.vibrate?.([400, 150, 400, 150, 400, 150, 600]), startIn * 1000);
}
