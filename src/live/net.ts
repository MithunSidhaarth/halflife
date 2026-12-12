/** Thin PostgREST client for the Lastcall receiver. The publishable key is meant to ship in client code. */
const URL = 'https://sfelvbaruuhxkqlapygq.supabase.co/rest/v1';
const KEY = 'sb_publishable_5yKozyfQrkyJbhr7MRx0qA_eO5HM_Xj';

const headers = (prefer?: string): HeadersInit => ({
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
  ...(prefer ? { Prefer: prefer } : {}),
});

async function call(path: string, init: RequestInit, timeoutMs = 3000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${URL}/${path}`, { ...init, signal: ctl.signal });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export interface MessageRow {
  device_id: string;
  msg_id: string;
  priority: number;
  kind: 'unicast' | 'broadcast';
  dest: string;
  label: string;
  formed_at: string;
  scheduled_at: string | null;
  deadline: string;
  attempts: number;
  sent_at: string;
  received_at?: string;
}

export interface DropRow {
  device_id: string;
  msg_id: string;
  type: 'expire' | 'evict' | 'reject';
  reason: string;
  priority: number;
  label: string;
  at: string;
  received_at?: string;
}

export interface DeviceRow {
  device_id: string;
  name: string;
  last_seen?: string;
  queue_len: number;
  online: boolean;
  sent: number;
  dropped: number;
}

/** Idempotent: a retry after a lost acknowledgement never creates a duplicate. */
export const postMessage = (row: MessageRow) =>
  call('lastcall_messages?on_conflict=device_id,msg_id', { method: 'POST', headers: headers('resolution=ignore-duplicates,return=minimal'), body: JSON.stringify(row) });

export const postDrops = (rows: DropRow[]) =>
  call('lastcall_drops?on_conflict=device_id,msg_id', { method: 'POST', headers: headers('resolution=ignore-duplicates,return=minimal'), body: JSON.stringify(rows) });

export const heartbeat = (row: DeviceRow) =>
  call('lastcall_devices?on_conflict=device_id', { method: 'POST', headers: headers('resolution=merge-duplicates,return=minimal'), body: JSON.stringify({ ...row, last_seen: new Date().toISOString() }) });

async function get<T>(path: string): Promise<T> {
  const res = await call(path, { headers: headers() }, 5000);
  return res.json();
}

export const fetchFleet = () =>
  Promise.all([
    get<DeviceRow[]>('lastcall_devices?select=*&order=last_seen.desc&limit=200'),
    get<MessageRow[]>('lastcall_messages?select=*&order=received_at.desc&limit=150'),
    get<DropRow[]>('lastcall_drops?select=*&order=received_at.desc&limit=100'),
    // Separate feeds so a busy virtual fleet can't push a phone's messages off the screen.
    get<MessageRow[]>('lastcall_messages?select=*&device_id=like.dev-*&order=received_at.desc&limit=40'),
    get<MessageRow[]>('lastcall_messages?select=*&priority=gte.5&order=received_at.desc&limit=40'),
  ]).then(([devices, messages, drops, phones, urgent]) => ({ devices, messages, drops, phones, urgent }));
