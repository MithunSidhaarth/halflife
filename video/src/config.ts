// Single source of truth for anything that may change before submission.
// Rename the product here and re-render: `npx remotion render Explainer out/explainer.mp4`
export const BRAND = {
  name: 'Lastcall',
  tagline: 'Every message knows its deadline.',
  closer: 'Nothing important dies in the queue.',
  category: 'Smart Message Queue Scheduler',
  track: 'Track 1 · The Short Window',
  url: '', // e.g. 'lastcall.vercel.app' — shown on the end card when set
};

// Numbers shown on screen. Keep these in step with the real build.
export const PROOF = {
  fuzzEvents: 1_000_000,
  violations: 0,
  seed: '0x5EED1E55',
  sponsorTests: [
    'Priority order',
    'Scheduled broadcast, never early',
    '10 s lifetime, retries don’t reset it',
    'Priority vs. schedule',
    'Capacity overflow, logged',
  ],
};

export const STORY = {
  windowMs: 3000,
  queueSize: 42,
  alarmPosition: 37,
  lastcallAlarmMs: 180,
};
