import { describe, expect, it, vi } from 'vitest';
import { DeviceEngine } from './engine';

describe('live device engine', () => {
  it('sends by priority, retries with the same id and deadline, reports drops', async () => {
    vi.useFakeTimers();
    const posts: { url: string; body: unknown }[] = [];
    let up = false;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (!up) throw new Error('offline');
      posts.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(null, { status: 201 });
    });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    const e = new DeviceEngine({ deviceId: 'dev-test', name: 't', capacity: 4 });
    e.start();
    e.form({ label: 'low', priority: 1, kind: 'unicast', dest: 'hub' });
    e.form({ label: 'sos', priority: 7, kind: 'broadcast' });
    await vi.advanceTimersByTimeAsync(2000); // offline: attempts fail, retried
    up = true;
    await vi.advanceTimersByTimeAsync(3000);
    const msgs = posts.filter((p) => p.url.includes('lastcall_messages')).map((p) => p.body as { label: string; attempts: number; msg_id: string; deadline: string; formed_at: string });
    expect(msgs[0].label).toBe('sos');
    expect(msgs[0].attempts).toBeGreaterThan(1);
    for (const m of msgs) expect(new Date(m.deadline).getTime() - new Date(m.formed_at).getTime()).toBe(10000);
    // Now go offline long enough for everything to expire, then come back.
    up = false;
    e.form({ label: 'doomed', priority: 6, kind: 'unicast', dest: 'hub' });
    await vi.advanceTimersByTimeAsync(11000);
    up = true;
    await vi.advanceTimersByTimeAsync(3000);
    const drops = posts.filter((p) => p.url.includes('lastcall_drops')).flatMap((p) => p.body as { label: string; type: string }[]);
    expect(drops.some((d) => d.label === 'doomed' && d.type === 'expire')).toBe(true);
    expect(posts.some((p) => (p.body as { label?: string }).label === 'doomed' && p.url.includes('messages'))).toBe(false);
    e.stop();
    vi.useRealTimers();
  });
});
