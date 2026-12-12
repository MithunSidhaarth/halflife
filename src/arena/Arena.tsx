/** ?hl=arena — the big screen. Every card here is a decision the real streetlight code made. */
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { hex } from '../halflife/core/bytes';
import { fieldMap, fromWire } from '../halflife/core/frame';
import { useLive, useNow } from '../halflife/ui/session';
import { ATTACKS } from './attacks';
import { Game, POINTS, type Attempt } from './game';
import { attackUrl } from './net';
import { WHY, type VerdictName } from './referee';

let game: Game | null = null;

export default function ArenaPage() {
  const [g, setG] = useState<Game | null>(game);
  useEffect(() => {
    document.title = 'HALF-LIFE · Attack arena';
    if (!game) {
      game = new Game();
      void game.start().then(() => setG(game));
    }
  }, []);
  if (!g) return <div className="grid h-screen place-items-center bg-ink font-mono text-sm text-soft">arming the referee…</div>;
  return <Arena g={g} />;
}

export const V_COLOR: Record<VerdictName, string> = {
  DUPLICATE: '#7EE2A8', 'KEY ERASED': '#7EE2A8', 'NO KEY': '#7EE2A8', 'LATE KEY': '#7EE2A8', 'TAG FAIL': '#7EE2A8', 'QUORUM FAIL': '#7EE2A8',
  EXPIRED: '#7EE2A8', DOWNGRADE: '#7EE2A8', MALFORMED: '#7EE2A8', 'NOT HUB': '#7EE2A8', DELIVERED: '#7EE2A8', BLOCKED: '#FF3B5C',
  SEALED: '#5CC8FF', BREACH: '#FF3B5C',
};
const kindName = (k: string) => ATTACKS.find((a) => a.kind === k)?.name ?? k;

function Arena({ g }: { g: Game }) {
  useLive(g, 15);
  const now = useNow(10);
  const url = attackUrl(g.room);
  const hero = g.attempts[0];
  const n = g.ref.node;
  const st = n.status();
  const v0 = g.mode === 'v0';
  const done = g.attempts.filter((a) => a.final && a.kind !== 'jam');
  const breaches = done.filter((a) => a.verdict === 'BREACH').length;

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-ink text-paper">
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-700"
        style={{ opacity: v0 ? 1 : 0, background: 'radial-gradient(1200px 600px at 30% 0%, rgba(255,59,92,0.14), transparent 70%)' }}
      />
      {/* top bar */}
      <header className="relative flex h-[76px] shrink-0 items-center gap-6 border-b border-line px-8">
        <div className="font-display text-[26px] font-bold tracking-tight">
          HALF<span className="text-amber">—</span>LIFE <span className="ml-2 text-soft">Attack arena</span>
        </div>
        <ModeBadge v0={v0} />
        <div className="ml-auto flex items-center gap-8 font-mono text-[13px] text-soft">
          <Stat k="Epoch" v={st.epoch >= 0 && n.hub ? String(st.epoch) : '—'} />
          <Stat k="Keys held" v={st.held.length ? `F[${st.held[0]}…${st.held[st.held.length - 1]}]` : '—'} />
          <Stat k="Last R public" v={st.disclosed >= 0 ? `R[${st.disclosed}]` : '—'} />
          <Stat k="Attacks" v={String(done.length)} />
          <Stat k="Breaches" v={String(breaches)} tone={breaches ? '#FF3B5C' : undefined} />
          <span className="flex items-center gap-2 rounded-full bg-panel px-3 py-1.5 ring-1 ring-line">
            <span className={`h-2 w-2 rounded-full ${n.state === 'online' ? 'bg-ok' : 'ember-dot bg-amber'}`} />
            referee {n.state === 'online' ? 'enrolled' : n.state}
          </span>
        </div>
      </header>

      <div className="relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_440px]">
        <main className="flex min-h-0 flex-col border-r border-line">
          <div className="relative min-h-0 flex-[1.35] overflow-hidden">
            <AnimatePresence mode="popLayout">
              {hero ? <Hero key={hero.id} a={hero} now={now} /> : <Idle key="idle" g={g} url={url} />}
            </AnimatePresence>
          </div>
          <Feed g={g} now={now} />
        </main>
        <aside className="flex min-h-0 flex-col">
          <Join url={url} room={g.room} />
          <Board g={g} />
          <Tally g={g} />
        </aside>
      </div>
    </div>
  );
}

function Stat({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="text-[10px] uppercase tracking-[0.18em] text-mute">{k}</span>
      <span className="tabular text-[17px] text-paper" style={tone ? { color: tone } : undefined}>{v}</span>
    </div>
  );
}

function ModeBadge({ v0 }: { v0: boolean }) {
  return (
    <motion.div
      key={v0 ? 'v0' : 'v2'}
      initial={{ y: -8, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="flex items-center gap-2.5 rounded-full px-4 py-2 font-mono text-[13px] font-semibold ring-1"
      style={v0 ? { color: '#FF3B5C', background: 'rgba(255,59,92,0.1)', boxShadow: 'inset 0 0 0 1px rgba(255,59,92,0.5)' } : { color: '#5CC8FF', background: 'rgba(92,200,255,0.08)', boxShadow: 'inset 0 0 0 1px rgba(92,200,255,0.4)' }}
    >
      <span className="h-2 w-2 rounded-full" style={{ background: v0 ? '#FF3B5C' : '#5CC8FF', boxShadow: `0 0 10px ${v0 ? '#FF3B5C' : '#5CC8FF'}` }} />
      {v0 ? 'City runs EMBER-0 · weak build' : 'City runs EMBER-2 · hardened'}
    </motion.div>
  );
}

// ---------------------------------------------------------------- hero

function Hero({ a, now }: { a: Attempt; now: number }) {
  const v = a.verdict;
  const color = v ? V_COLOR[v] : '#AEB6C2';
  const breach = v === 'BREACH';
  return (
    <motion.section
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -30, transition: { duration: 0.25 } }}
      transition={{ type: 'spring', stiffness: 160, damping: 22 }}
      className="absolute inset-0 flex flex-col justify-center px-14"
    >
      {breach && <motion.div className="pointer-events-none absolute inset-0" initial={{ opacity: 0.7 }} animate={{ opacity: 0 }} transition={{ duration: 1.4 }} style={{ background: 'rgba(255,59,92,0.35)' }} />}
      <div className="flex items-center gap-4 font-mono text-[15px] uppercase tracking-[0.16em] text-soft">
        <span className="rounded-md bg-panel px-2.5 py-1 text-paper ring-1 ring-line">{a.who}</span>
        <span>{kindName(a.kind)}</span>
        <span className="text-mute">·</span>
        <span className="tabular text-mute">{Math.max(0, (now - a.at) / 1000).toFixed(0)} s ago</span>
        <span className="text-mute">·</span>
        <span className="text-mute">vs {a.mode === 'v0' ? 'EMBER-0' : 'EMBER-2'}</span>
      </div>

      <div className="mt-6 flex min-h-[150px] items-center">
        <AnimatePresence mode="wait">
          {v ? (
            <motion.div
              key={v}
              initial={{ scale: 1.5, rotate: -6, opacity: 0, filter: 'blur(8px)' }}
              animate={{ scale: 1, rotate: -2, opacity: 1, filter: 'blur(0px)' }}
              transition={{ type: 'spring', stiffness: 380, damping: 18 }}
              className="inline-flex items-center gap-6 rounded-2xl px-8 py-4"
              style={{ boxShadow: `inset 0 0 0 3px ${color}`, background: `${color}14` }}
            >
              <span className="font-display text-[118px] font-bold leading-none tracking-tight" style={{ color }}>
                {v === 'SEALED' ? (a.kind === 'jam' ? 'JAMMING' : 'SEALED') : v}
              </span>
              {v !== 'SEALED' && (
                <span className="font-mono text-[18px] font-semibold uppercase tracking-[0.2em]" style={{ color }}>
                  {breach ? 'got through' : v === 'DELIVERED' ? 'city kept talking' : 'blocked'}
                </span>
              )}
            </motion.div>
          ) : (
            <motion.div key="wait" className="flex items-center gap-4 font-display text-[64px] font-bold text-soft">
              <span className="ember-dot inline-block h-4 w-4 rounded-full bg-amber" /> on the radio…
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p className="mt-7 max-w-[1100px] text-[28px] leading-snug text-paper">{v ? (a.kind === 'jam' && v === 'SEALED' ? 'Arena radio is losing 60% of frames for 8 s. Watch whether alerts still land.' : WHY[v]) : 'Frame is in the air. The streetlight decides.'}</p>
      {a.detail && <p className="mt-2 font-mono text-[17px] text-soft">{a.detail}</p>}

      {a.wire && <Bytes wire={a.wire} />}
      <p className="mt-3 font-mono text-[14px] text-mute">{a.note}</p>
    </motion.section>
  );
}

const FIELD_COLOR: Record<string, string> = {
  'ver|type': '#8B95A3', flags: '#8B95A3', src: '#C9A7FF', dst: '#C9A7FF', sess: '#C9A7FF', seq: '#FF9F43', ack: '#6B7380',
  epoch: '#5CC8FF', ms: '#5CC8FF', rel: '#5CC8FF', prio: '#FF9F43', len: '#8B95A3', payload: '#F2EEE6', tag: '#7EE2A8', crc: '#6B7380',
};

function Bytes({ wire }: { wire: Uint8Array }) {
  const raw = fromWire(wire);
  if (!raw) return null;
  const map = fieldMap(raw.length - 31);
  return (
    <div className="mt-8 rounded-xl bg-panel/70 p-4 ring-1 ring-line">
      <div className="flex flex-wrap gap-x-3 gap-y-2 font-mono text-[17px] leading-none">
        {map.map((fd) => {
          const b = raw.subarray(fd.from, fd.to);
          const shown = fd.name === 'payload' && b.length > 14 ? hex(b.subarray(0, 14), ' ') + ' …' : hex(b, ' ');
          return (
            <span key={fd.name} className="flex flex-col gap-1.5">
              <span style={{ color: FIELD_COLOR[fd.name] }}>{shown || '·'}</span>
              <span className="text-[10px] uppercase tracking-[0.14em] text-mute">{fd.name}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Idle({ g, url }: { g: Game; url: string }) {
  const qr = useQr(url, 360);
  const n = g.ref.node;
  return (
    <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex items-center gap-14 px-14">
      <div className="rounded-3xl bg-paper p-5 shadow-[0_0_80px_-10px_rgba(255,159,67,0.5)]">{qr && <img src={qr} alt="" className="h-[320px] w-[320px]" />}</div>
      <div>
        <div className="font-mono text-[14px] uppercase tracking-[0.2em] text-amber">Open season</div>
        <h1 className="mt-3 max-w-[640px] font-display text-[76px] font-bold leading-[0.95] tracking-tight">Scan. Then try to break the city.</h1>
        <p className="mt-6 max-w-[600px] text-[22px] leading-snug text-soft">
          Your phone sniffs the real city radio. Replay, flip bits, forge, fire early, use a published key, jam. Every frame you send is judged by real streetlight code.
        </p>
        {n.state !== 'online' && (
          <p className="mt-6 font-mono text-[15px] text-amber">
            Waiting for the city hub in room {g.room}. Open ?hl=hub&amp;room={g.room} on this or another screen.
          </p>
        )}
      </div>
    </motion.section>
  );
}

// ---------------------------------------------------------------- feed

function Feed({ g, now }: { g: Game; now: number }) {
  const rows = g.attempts.slice(1, 5);
  return (
    <div className="h-[260px] shrink-0 border-t border-line px-8 py-4">
      <div className="mb-3 flex items-center font-mono text-[11px] uppercase tracking-[0.18em] text-soft">
        <span>Earlier attempts</span>
        <span className="ml-auto normal-case tracking-normal text-mute">Judged by an enrolled streetlight running the same code as every phone</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {rows.map((a) => (
            <motion.div
              key={a.id}
              layout
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className="grid grid-cols-[56px_150px_140px_170px_minmax(0,1fr)] items-center gap-4 rounded-lg bg-panel/60 px-4 py-2 text-[15px] ring-1 ring-line/60"
            >
              <span className="tabular font-mono text-mute">{Math.round((now - a.at) / 1000)}s</span>
              <span className="truncate font-medium">{a.who}</span>
              <span className="text-soft">{kindName(a.kind)}</span>
              <VerdictPill v={a.verdict} />
              <span className="truncate font-mono text-[13px] text-mute">{a.detail || a.note}</span>
            </motion.div>
          ))}
        </AnimatePresence>
        {!rows.length && <div className="text-[15px] text-mute">Nothing yet.</div>}
      </div>
    </div>
  );
}

export function VerdictPill({ v }: { v: VerdictName | null }) {
  if (!v) return <span className="font-mono text-[12px] text-mute">in the air</span>;
  const c = V_COLOR[v];
  return (
    <span className="inline-flex w-fit items-center rounded-md px-2 py-0.5 font-mono text-[12px] font-bold tracking-wide" style={{ color: c, boxShadow: `inset 0 0 0 1px ${c}80`, background: `${c}12` }}>
      {v}
    </span>
  );
}

// ---------------------------------------------------------------- right rail

function useQr(url: string, size: number) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    void QRCode.toDataURL(url, { margin: 0, width: size, color: { dark: '#0F1115', light: '#F2EEE6' } }).then(setQr);
  }, [url, size]);
  return qr;
}

function Join({ url, room }: { url: string; room: string }) {
  const qr = useQr(url, 220);
  return (
    <div className="flex items-center gap-5 border-b border-line p-6">
      <div className="rounded-xl bg-paper p-2.5">{qr && <img src={qr} alt="" className="h-[124px] w-[124px]" />}</div>
      <div>
        <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-amber">Attack console</div>
        <div className="mt-1 font-display text-[26px] font-bold leading-tight">Scan to attack</div>
        <div className="mt-2 font-mono text-[13px] text-soft">room {room}</div>
        <div className="mt-1 text-[12px] text-mute">+{POINTS.attempt} a try, +{POINTS.newKind} a new attack, +{POINTS.breach} a breach</div>
      </div>
    </div>
  );
}

function Board({ g }: { g: Game }) {
  const rows = g.leaderboard().slice(0, 8);
  return (
    <div className="min-h-0 flex-1 border-b border-line p-6">
      <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.18em] text-soft">Leaderboard</div>
      <LayoutGroup>
        <div className="flex flex-col gap-1.5">
          {rows.map((p, i) => (
            <motion.div layout key={p.pid} transition={{ type: 'spring', stiffness: 300, damping: 30 }} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 ${i === 0 ? 'bg-amber/10 ring-1 ring-amber/40' : 'bg-panel/60'}`}>
              <span className={`w-5 font-mono text-[14px] ${i === 0 ? 'text-amber' : 'text-mute'}`}>{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[17px] font-medium">{p.who}</span>
              <span className="font-mono text-[12px] text-mute">{p.attempts} tries</span>
              {p.breaches > 0 && <span className="font-mono text-[12px] font-bold text-[#FF3B5C]">{p.breaches} breach</span>}
              <span className="tabular w-14 text-right font-mono text-[17px] font-semibold">{p.score}</span>
            </motion.div>
          ))}
          {!rows.length && <div className="text-[15px] text-mute">No attackers yet. Be first.</div>}
        </div>
      </LayoutGroup>
    </div>
  );
}

function Tally({ g }: { g: Game }) {
  const entries = Object.entries(g.tally).filter(([k]) => k !== 'SEALED') as [VerdictName, number][];
  const max = Math.max(1, ...entries.map(([, v]) => v));
  const phones = Object.entries(g.phoneTally).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return (
    <div className="p-6">
      <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.18em] text-soft">Verdicts so far</div>
      <div className="flex flex-col gap-2">
        {entries.sort((a, b) => b[1] - a[1]).map(([k, v]) => (
          <div key={k} className="flex items-center gap-3">
            <span className="w-[104px] font-mono text-[12px]" style={{ color: V_COLOR[k] }}>{k}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-panel">
              <motion.div className="h-full rounded-full" style={{ background: V_COLOR[k] }} animate={{ width: `${(v / max) * 100}%` }} />
            </div>
            <span className="tabular w-8 text-right font-mono text-[13px]">{v}</span>
          </div>
        ))}
        {!entries.length && <div className="text-[14px] text-mute">Waiting for the first attack.</div>}
      </div>
      {phones.length > 0 && (
        <div className="mt-4 border-t border-line pt-3 font-mono text-[12px] text-soft">
          Audience streetlights also rejected: {phones.map(([k, v]) => `${k} ×${v}`).join(' · ')}
        </div>
      )}
    </div>
  );
}
