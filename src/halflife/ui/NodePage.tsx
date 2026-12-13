import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { KEEP_EPOCHS } from '../core/chains';
import { HLNode, type Alert, type GuardianReq, type QuorumState } from '../runtime/node';
import { hex4 } from '../runtime/proto';
import { enc } from '../core/bytes';
import { siren, unlockAudio } from './siren';
import { PRIO_COLOR, isLocal, joinUrl, netBus, roomCode, useLive, useNow, watchLobby } from './session';

let node: HLNode | null = null;
let link: { state?: string } | null = null;
let startedAt = 0;
/** After this long with no beacon, stop spinning and say what is wrong. */
const NO_HUB_MS = 7000;

export default function NodePage() {
  const [n, setN] = useState<HLNode | null>(node);
  const [name, setName] = useState(() => localStorage.getItem('hl-name') ?? '');
  useEffect(() => {
    document.title = 'HALF-LIFE · Streetlight';
  }, []);

  async function start() {
    unlockAudio();
    localStorage.setItem('hl-name', name);
    try {
      await (navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<unknown> } }).wakeLock?.request('screen');
    } catch {
      /* not fatal */
    }
    if (!node) {
      const bus = netBus(roomCode(), ['down']);
      link = bus;
      startedAt = Date.now();
      node = new HLNode(bus, { name: name.trim() || undefined });
      const me = node;
      me.onSecurity = (ev) => bus.send('verdict', enc.encode(JSON.stringify({ node: me.id, name: me.name, code: ev.code, reason: ev.name, detail: ev.detail, t: Date.now() })));
      await node.start(100);
    }
    setN(node);
  }

  if (!n) return <Splash name={name} setName={setName} onStart={() => void start()} />;
  return <Light n={n} />;
}

function Splash({ name, setName, onStart }: { name: string; setName: (s: string) => void; onStart: () => void }) {
  return (
    <div className="relative flex min-h-[100svh] flex-col items-center justify-center overflow-hidden bg-ink px-8 text-center">
      <div className="pointer-events-none absolute left-1/2 top-[34%] h-[70vw] w-[70vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,159,67,0.28),transparent_65%)] blur-2xl" />
      <div className="relative">
        <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-soft">room {roomCode()}</div>
        <h1 className="mt-4 font-display text-[44px] font-bold leading-[0.95] tracking-tight">
          HALF<span className="text-amber">—</span>LIFE
        </h1>
        <p className="mx-auto mt-4 max-w-[300px] text-[15px] leading-relaxed text-soft">
          Your phone becomes a streetlight in this room's city. City alerts reach you sealed, open on time, and burn out after 10 seconds.
        </p>
        <input
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 16))}
          placeholder="Your name (optional)"
          className="mt-8 w-full max-w-[280px] rounded-full bg-panel px-5 py-3.5 text-center text-[15px] outline-none ring-1 ring-line placeholder:text-mute focus:ring-amber"
        />
        <button onClick={onStart} className="btn-primary mt-4 w-full max-w-[280px] justify-center !py-4 !text-[16px]">
          <span className="relative">Light up</span>
        </button>
        <p className="mt-6 text-[11px] text-mute">Keep this screen open. Airplane mode is part of the show.</p>
      </div>
    </div>
  );
}

function Light({ n }: { n: HLNode }) {
  useLive(n, 15);
  const now = useNow(30);
  const st = n.status();
  const cur = n.current();
  const hn = n.hubNow();
  const lastSec = n.sec[n.sec.length - 1];
  const [toast, setToast] = useState<typeof lastSec | null>(null);
  const seenSec = useRef(0);
  useEffect(() => {
    if (n.sec.length && lastSec && lastSec.t !== seenSec.current) {
      seenSec.current = lastSec.t;
      if (lastSec.name !== 'NO KEY') {
        setToast(lastSec);
        navigator.vibrate?.(lastSec.name === 'TAG FAIL' || lastSec.name === 'KEY ERASED' ? [40, 40, 40] : 30);
        const t = setTimeout(() => setToast(null), 2600);
        return () => clearTimeout(t);
      }
    }
  }, [n.sec.length, lastSec, n.sec]);
  // Phones become the sirens: P6+ commands in your zone wail together at the hub's fire instant.
  const fired = useRef(new Set<number>());
  useEffect(() => {
    if (!cur || cur.state !== 'open' || cur.inZone === false || cur.prio < 6 || !cur.fireAt) return;
    const key = cur.msgId * 2 + (cur.replayed ? 1 : 0);
    if (fired.current.has(key) && !cur.v0) return;
    fired.current.add(key);
    const local = cur.fireAt - n.offset;
    if (local > Date.now() - 1500) siren(Math.max(Date.now(), local));
  }, [cur?.msgId, cur?.state, cur?.replayed, cur?.receivedAt]); // eslint-disable-line
  const fireLocal = cur?.fireAt ? cur.fireAt - n.offset : 0;
  const sirenOn = !!cur && cur.state === 'open' && cur.prio >= 6 && cur.inZone !== false && now >= fireLocal && now < fireLocal + 3600;
  const guard = n.pendingApproval();

  if (n.state === 'evicted') {
    return (
      <div className="flex min-h-[100svh] flex-col items-center justify-center bg-black px-8 text-center">
        <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#FF3B5C]">keys revoked</div>
        <div className="mt-3 font-display text-[40px] font-bold">Evicted</div>
        <p className="mt-3 max-w-[300px] text-[14px] text-soft">The hub caught forged frames from this device and re-keyed the city without it. Nothing it receives can be opened now.</p>
      </div>
    );
  }

  const dim = n.state === 'hub-lost' || n.state === 'searching' || n.state === 'joining';
  const isolated = n.state === 'online' && n.hop === 255;
  const calm = cur?.state === 'open' && cur.inZone === false;
  const color = cur ? (cur.v0 ? '#FF3B5C' : calm ? '#5CC8FF' : PRIO_COLOR(cur.prio)) : '#FF9F43';
  const life = cur ? Math.max(0, Math.min(1, (cur.deadline - hn) / 10_000)) : 0;
  const breathe = 0.85 + 0.15 * Math.sin(now / 900);

  return (
    <div className="relative min-h-[100svh] overflow-hidden bg-black text-paper" style={{ touchAction: 'manipulation' }}>
      {/* the light */}
      <motion.div
        className="pointer-events-none absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        animate={{
          width: cur?.state === 'open' && !calm ? '230vmax' : '120vmin',
          height: cur?.state === 'open' && !calm ? '230vmax' : '120vmin',
          opacity: dim ? 0.18 : cur?.state === 'open' ? 0.35 + 0.65 * life : cur?.state === 'sealed' ? 0.4 : 0.55 * breathe,
        }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        style={{ background: `radial-gradient(circle, ${cur?.state === 'sealed' ? '#5CC8FF' : color} 0%, ${cur?.state === 'sealed' ? 'rgba(92,200,255,0.15)' : hexA(color, 0.22)} 38%, transparent 70%)` }}
      />
      {dim && <div className="flicker-dim pointer-events-none absolute inset-0 bg-black/40" />}
      {sirenOn && <div className="pointer-events-none absolute inset-0 z-[5]" style={{ background: Math.floor(now / 125) % 2 ? color : 'transparent', opacity: 0.85, mixBlendMode: 'screen' }} />}
      <AnimatePresence>{guard && <Guardian key={guard.alertSeq} n={n} g={guard} hn={hn} />}</AnimatePresence>

      {/* status bar */}
      <div className="relative z-10 flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),16px)] font-mono text-[11px] text-soft">
        <span className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${n.state === 'online' && !isolated ? 'bg-ok' : n.state === 'hub-lost' ? 'bg-[#FF3B5C]' : 'bg-amber'}`} />
          {n.state === 'online' ? (isolated ? 'NO ROUTE' : 'ONLINE') : n.state === 'hub-lost' ? 'HUB LOST' : n.state === 'joining' ? 'JOINING' : 'SEARCHING'}
        </span>
        <span>{n.name.toUpperCase()}</span>
        <span>{st.hop < 255 ? `HOP ${st.hop}` : '—'} · E{st.epoch}</span>
      </div>

      {/* centre */}
      <div className="relative z-10 flex min-h-[calc(100svh-180px)] flex-col items-center justify-center px-7 text-center">
        <AnimatePresence mode="wait">
          {cur?.state === 'sealed' ? (
            <Sealed key={'s' + cur.msgId} a={cur} hn={hn} q={cur.quorum ? n.quorum.get(-cur.msgId) : undefined} />
          ) : cur?.state === 'open' ? (
            <Open key={'o' + cur.msgId + (cur.replayed ? 'r' : '')} a={cur} hn={hn} color={color} life={life} />
          ) : (
            <Idle key="idle" n={n} dim={dim} isolated={isolated} />
          )}
        </AnimatePresence>
      </div>

      {/* key slots: the half-life, live */}
      <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-[max(env(safe-area-inset-bottom),18px)]">
        <KeySlots held={st.held} epoch={st.epoch} />
        <div className="mt-3 flex items-center justify-between">
          <span className="font-mono text-[10px] text-mute">{st.hub ? `hub ${st.hub}` : 'listening for a beacon…'}</span>
          <button
            onClick={() => n.say(`${n.name}: needs help here`, 6)}
            disabled={n.state !== 'online'}
            className="rounded-full bg-paper/10 px-4 py-2 text-[12px] font-medium ring-1 ring-paper/20 active:scale-95 disabled:opacity-30"
          >
            Report to hub
          </button>
        </div>
      </div>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ y: -40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -40, opacity: 0 }}
            className="absolute inset-x-4 top-[max(env(safe-area-inset-top),14px)] z-20 rounded-2xl px-4 py-3 text-ink shadow-2xl"
            style={{ background: toast.name === 'RECONNECTED' ? '#7EE2A8' : toast.name === 'HUB LOST' ? '#FF9F43' : '#5CC8FF' }}
          >
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em]">{toast.name === 'RECONNECTED' || toast.name === 'HUB LOST' ? 'link' : 'attack blocked'}</div>
            <div className="font-display text-[18px] font-bold">{toast.name}</div>
            <div className="text-[12px] opacity-80">{toast.detail}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function hexA(h: string, a: number) {
  const v = parseInt(h.slice(1), 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
}

function Idle({ n, dim, isolated }: { n: HLNode; dim: boolean; isolated: boolean }) {
  if (n.state === 'searching' && startedAt && Date.now() - startedAt > NO_HUB_MS) return <NoHub />;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="font-display text-[64px] font-bold leading-none tabular text-paper/90">{n.seat >= 0 ? String(n.seat + 1).padStart(2, '0') : '··'}</div>
      <div className="mt-3 font-mono text-[11px] uppercase tracking-[0.22em] text-soft">
        {dim ? (n.state === 'hub-lost' ? 'searching for the hub' : 'finding the hub') : isolated ? 'no live path to the hub' : 'streetlight'}
      </div>
      {n.state === 'hub-lost' && <p className="mt-4 max-w-[260px] text-[13px] text-soft">No beacon for {((Date.now() - n.lastBeaconAt) / 1000).toFixed(0)} s. The hub has noticed too. It reconnects on its own.</p>}
      {n.lastUnicast && Date.now() - n.lastUnicast.at < 4000 && <p className="mt-4 font-mono text-[12px] text-sky">hub: "{n.lastUnicast.text}" → pong sent</p>}
    </motion.div>
  );
}

/** Shown instead of an endless spinner: which room, whether the link is up, and live hubs to jump to. */
function NoHub() {
  const room = roomCode();
  const [seen, setSeen] = useState<Record<string, number>>({});
  const [typed, setTyped] = useState('');
  useEffect(() => watchLobby((r) => setSeen((m) => ({ ...m, [r]: Date.now() }))), []);
  const now = Date.now();
  const live = Object.entries(seen)
    .filter(([r, t]) => r !== room && now - t < 10000)
    .map(([r]) => r);
  const st = isLocal ? 'live' : (link?.state ?? 'connecting');
  const linkTxt = st === 'live' ? 'connected to the relay' : st === 'down' ? 'cannot reach the relay' : 'connecting to the relay…';
  const go = (r: string) => location.assign(joinUrl(r.toUpperCase().replace(/[^A-Z0-9]/g, '')));
  const hubUrl = `${location.origin}/?hl=hub&room=${room}`;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mx-auto w-full max-w-[320px] text-left">
      <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-amber">no hub found</div>
      <h2 className="mt-2 font-display text-[26px] font-bold leading-tight">
        Nothing is broadcasting in room <span className="text-amber">{room}</span>.
      </h2>
      <div className="mt-3 flex items-center gap-2 font-mono text-[11px] text-soft">
        <span className={`h-1.5 w-1.5 rounded-full ${st === 'live' ? 'bg-ok' : st === 'down' ? 'bg-[#FF3B5C]' : 'bg-amber animate-pulse'}`} />
        {linkTxt}
      </div>
      {live.length > 0 ? (
        <div className="mt-5">
          <p className="text-[13px] text-soft">A hub is live in another room. That's probably the one on the big screen.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {live.map((r) => (
              <button key={r} onClick={() => go(r)} className="btn-primary !px-5 !py-3 !text-[15px]">
                <span className="relative">Join {r}</span>
              </button>
            ))}
          </div>
        </div>
      ) : st === 'down' ? (
        <div className="mt-5 space-y-3 text-[13px] text-soft">
          <p>This phone can't reach the realtime relay. Turn off any VPN or ad blocker, check Wi-Fi or data, then retry.</p>
          <button onClick={() => location.reload()} className="rounded-full bg-paper/10 px-4 py-2 text-[13px] font-medium text-paper ring-1 ring-paper/20">
            Retry
          </button>
        </div>
      ) : (
        <ol className="mt-5 list-decimal space-y-2 pl-4 text-[13px] leading-relaxed text-soft">
          <li>
            On the big screen, open <span className="break-all font-mono text-[11px] text-paper">{hubUrl}</span>
          </li>
          <li>Or scan the QR the hub shows. Its code is in the top bar.</li>
        </ol>
      )}
      <form
        className="mt-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) go(typed);
        }}
      >
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value.toUpperCase().slice(0, 12))}
          placeholder="Hub code, e.g. JPRW"
          className="min-w-0 flex-1 rounded-full bg-panel px-4 py-2.5 font-mono text-[14px] uppercase tracking-[0.12em] outline-none ring-1 ring-line placeholder:normal-case placeholder:tracking-normal placeholder:text-mute focus:ring-amber"
        />
        <button className="rounded-full bg-paper/10 px-4 py-2.5 text-[13px] font-medium ring-1 ring-paper/20">Go</button>
      </form>
    </motion.div>
  );
}

function Sealed({ a, hn, q }: { a: Alert; hn: number; q?: QuorumState }) {
  const left = Math.max(0, (a.releaseAt - hn) / 1000);
  if (a.quorum)
    return (
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.04 }} className="w-full">
        <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-sky">sealed · waiting for the crowd</div>
        <div className="mt-5 font-display text-[88px] font-bold leading-none tabular">
          {q?.m ?? 0}<span className="text-soft">/{q?.k || '?'}</span>
        </div>
        <div className="mt-1 text-[13px] text-soft">guardians have approved. No single phone, and not the hub, can open this alone.</div>
        <div className="mx-auto mt-5 flex max-w-[260px] justify-center gap-2">
          {Array.from({ length: q?.n || 5 }, (_, i) => (
            <div key={i} className="h-2 flex-1 rounded-full" style={{ background: i < (q?.m ?? 0) ? '#5CC8FF' : 'rgba(92,200,255,0.18)' }} />
          ))}
        </div>
        <div className="mt-3 font-mono text-[11px] text-soft tabular">{((a.deadline - hn) / 1000).toFixed(1)} s before its keys are erased</div>
      </motion.div>
    );
  return (
    <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.04 }} className="w-full">
      <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-sky">sealed · key not yet born</div>
      <div className="mt-5 font-display text-[88px] font-bold leading-none tabular">{left.toFixed(1)}</div>
      <div className="mt-1 text-[13px] text-soft">seconds until the city releases the key</div>
      <div className="mx-auto mt-6 max-h-[120px] max-w-[320px] overflow-hidden break-all font-mono text-[12px] leading-relaxed text-sky/70">
        {scramble(a.cipherHex, hn)}
      </div>
    </motion.div>
  );
}

function scramble(hexs: string, t: number) {
  // the real ciphertext, with a slow shimmer so it reads as "locked"
  const k = Math.floor(t / 90);
  return hexs
    .slice(0, 96)
    .split('')
    .map((c, i) => ((i * 7 + k) % 23 === 0 ? '·' : c))
    .join('')
    .replace(/(.{2})/g, '$1 ');
}

function Open({ a, hn, color, life }: { a: Alert; hn: number; color: string; life: number }) {
  const dead = hn >= a.deadline;
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, filter: 'blur(8px)' }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }} className="w-full">
      <div className="font-mono text-[11px] uppercase tracking-[0.22em]" style={{ color: dead ? '#6B7380' : 'rgba(242,238,230,0.78)' }}>
        {a.inZone === false && !dead ? 'received · not your zone' : a.quorum && !dead ? 'P7 · fired by crowd quorum' : a.v0 ? (a.replayed ? 'EMBER-0 · replay accepted' : 'EMBER-0 · no tag, no window') : dead ? 'key erased' : `P${a.prio} · opened ${Math.max(0, ((a.openedAt ?? 0) - (a.releaseAt - n0(hn, a))) / 1000).toFixed(2)} s after release`}
      </div>
      <div className={`mt-4 font-display font-bold leading-[0.98] tracking-tight transition-all duration-700 ${dead ? 'text-mute blur-[1px]' : ''}`} style={{ fontSize: a.inZone === false ? 26 : a.text.length > 34 ? 38 : 50, textShadow: '0 2px 30px rgba(0,0,0,0.35)' }}>
        {a.text}
      </div>
      {a.inZone === false && !dead && <div className="mt-3 text-[14px] text-soft">You are outside the alert zone. Stay where you are.</div>}
      <div className="mx-auto mt-7 max-w-[340px]">
        <div className="relative h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${life * 100}%`, background: color, boxShadow: `0 0 18px ${color}` }} />
        </div>
        <div className="mt-2 flex justify-between font-mono text-[11px] text-soft tabular">
          <span>{a.via === 'repair' ? 'repaired by unicast' : a.hop < 255 ? `${a.hop} hop${a.hop > 1 ? 's' : ''} from the hub` : 'broadcast'}</span>
          <span>{dead ? 'gone' : `${((a.deadline - hn) / 1000).toFixed(1)} s to live`}</span>
        </div>
      </div>
    </motion.div>
  );
}
function n0(_hn: number, _a: Alert) {
  return 0;
}

function KeySlots({ held, epoch }: { held: number[]; epoch: number }) {
  const slots = Array.from({ length: KEEP_EPOCHS + 3 }, (_, i) => epoch - (KEEP_EPOCHS + 2) + i);
  const set = new Set(held);
  return (
    <div>
      <div className="mb-1.5 flex justify-between font-mono text-[10px] text-mute">
        <span>keys on this phone</span>
        <span>erased after {KEEP_EPOCHS - 1}–{KEEP_EPOCHS} s</span>
      </div>
      <div className="flex gap-[3px]">
        {slots.map((e) => {
          const has = set.has(e);
          const age = epoch - e;
          return (
            <motion.div
              key={e}
              layout
              className="h-5 flex-1 rounded-[3px]"
              style={{ background: has ? `rgba(255,159,67,${0.95 - (age / KEEP_EPOCHS) * 0.7})` : 'rgba(107,115,128,0.18)' }}
            />
          );
        })}
      </div>
      <div className="mt-1 text-right font-mono text-[9px] text-mute">F[{epoch}] {hex4(epoch & 0xffff)}</div>
    </div>
  );
}

function Guardian({ n, g, hn }: { n: HLNode; g: GuardianReq; hn: number }) {
  const [hold, setHold] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const q = n.quorum.get(g.alertSeq);
  const left = Math.max(0, (g.deadline - hn) / 1000);
  const start = () => {
    if (g.approved || timer.current) return;
    const t0 = Date.now();
    navigator.vibrate?.(15);
    timer.current = setInterval(() => {
      const p = Math.min(1, (Date.now() - t0) / 700);
      setHold(p);
      if (p >= 1) {
        stop();
        n.approve(g.alertSeq);
        navigator.vibrate?.([30, 40, 30]);
      }
    }, 16);
  };
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setHold((h) => (h >= 1 ? 1 : 0));
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 30 }}
      className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#071520]/95 px-7 text-center backdrop-blur"
    >
      <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-sky">guardian request · share {g.x} of {g.n}</div>
      <div className="mt-4 font-display text-[34px] font-bold leading-[1.02]">{g.text}</div>
      <p className="mt-3 max-w-[300px] text-[14px] text-soft">
        {g.k} of {g.n} guardians must approve within <span className="tabular text-paper">{left.toFixed(1)} s</span> or the command dies with its keys.
      </p>
      <div className="mt-6 flex gap-2">
        {Array.from({ length: g.n }, (_, i) => (
          <div key={i} className="h-2 w-8 rounded-full" style={{ background: i < (q?.m ?? 0) ? '#5CC8FF' : 'rgba(92,200,255,0.2)' }} />
        ))}
      </div>
      {g.approved ? (
        <div className="mt-10 font-display text-[20px] font-semibold text-sky">Your share is in. {q?.m ?? 1}/{g.k}</div>
      ) : (
        <button
          onPointerDown={start}
          onPointerUp={stop}
          onPointerLeave={stop}
          onContextMenu={(e) => e.preventDefault()}
          className="relative mt-10 grid h-40 w-40 select-none place-items-center rounded-full bg-sky/10 ring-1 ring-sky/50 active:scale-95"
          style={{ WebkitUserSelect: 'none', touchAction: 'none' }}
        >
          <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="47" fill="none" stroke="#5CC8FF" strokeWidth="3" strokeDasharray={`${hold * 295} 295`} strokeLinecap="round" />
          </svg>
          <span className="font-display text-[17px] font-semibold">Hold to approve</span>
        </button>
      )}
      <p className="mt-6 max-w-[280px] text-[11px] text-mute">Your phone holds one Shamir share of the key. The hub erased the key itself.</p>
    </motion.div>
  );
}
