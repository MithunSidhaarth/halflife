/** ?hl=attack — the attacker's phone. It sniffs the real city radio and sends real bytes onto it. */
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useReducer, useRef, useState } from 'react';
import { b64, hex } from '../halflife/core/bytes';
import type { Bus } from '../halflife/net/bus';
import { parse } from '../halflife/runtime/proto';
import { netBus, roomCode, useNow } from '../halflife/ui/session';
import {
  ATTACKS, capture, early, forge, forgeQuorum, forgeV0, isQuorum, readBeacon, reconEpoch, recoverV0, replay, stolen, tamper,
  type AttackKind, type Capture, type Recon,
} from './attacks';
import { V_COLOR } from './Arena';
import { arenaLink, pid as myPid, type ArenaLink } from './net';
import { WHY, type VerdictName } from './referee';

interface Sent {
  id: string;
  kind: AttackKind;
  note: string;
  at: number;
  verdict: VerdictName | null;
  detail: string;
}

class Console {
  readonly room = roomCode();
  readonly pid = myPid();
  bus: Bus;
  link: ArenaLink;
  recon: Recon | null = null;
  tape: Capture[] = [];
  publicText = '';
  publicV0 = false;
  sent: Sent[] = [];
  score = 0;
  heard = 0;
  mitm = false;
  lastFire = 0;
  v0Key: Uint8Array | null = null;
  private ls = new Set<() => void>();
  who: string;
  constructor(who: string) {
    this.who = who;
    this.bus = netBus(this.room, ['down']);
    this.link = arenaLink(this.room);
    this.bus.listen(['down'], (w) => this.onRadio(w));
    this.link.on((m) => {
      if (m.t === 'result' && m.pid === this.pid) {
        const s = this.sent.find((x) => x.id === m.id);
        if (s) {
          s.verdict = m.verdict;
          s.detail = m.detail;
          this.score = m.score;
          if (m.final) navigator.vibrate?.(m.verdict === 'BREACH' ? [80, 40, 80, 40, 200] : [30, 30, 30]);
          this.emit();
        }
      }
      if (m.t === 'public') {
        this.publicText = m.text;
        this.publicV0 = m.v0;
        this.emit();
      }
    });
    this.link.send({ t: 'hello', who, pid: this.pid });
  }
  sub = (l: () => void) => {
    this.ls.add(l);
    return () => this.ls.delete(l);
  };
  private emit() {
    this.ls.forEach((l) => l());
  }

  private onRadio(w: Uint8Array) {
    this.heard++;
    const f = parse(w);
    if (typeof f === 'string') return;
    const r = readBeacon(f);
    if (r) {
      if (this.recon && (this.recon.sess !== r.sess || this.recon.mode !== r.mode)) this.v0Key = null;
      this.recon = r;
    }
    const c = capture(w);
    if (c && !this.tape.some((x) => x.f.seq === c.f.seq && x.f.sess === c.f.sess)) {
      this.tape.unshift(c);
      if (this.tape.length > 8) this.tape.pop();
      if (this.mitm) {
        this.mitm = false;
        const t = tamper(c);
        this.fire('tamper', t.wire, `in flight: ${t.note}`, true);
      }
    }
    this.emit();
  }

  toggleMitm() {
    this.mitm = !this.mitm;
    this.emit();
  }

  canFire() {
    return Date.now() - this.lastFire > 1200;
  }

  fire(kind: AttackKind, wire: Uint8Array | null, note: string, force = false) {
    if (!force && !this.canFire()) return;
    this.lastFire = Date.now();
    const id = `${this.pid}-${Date.now().toString(36)}`;
    this.sent.unshift({ id, kind, note, at: Date.now(), verdict: null, detail: '' });
    if (this.sent.length > 12) this.sent.pop();
    this.link.send({ t: 'attempt', id, pid: this.pid, who: this.who, kind, note, wire: wire ? b64(wire) : null, at: Date.now() });
    // Declare first, then transmit: the referee pairs the bytes it hears with this attempt.
    if (wire) setTimeout(() => this.bus.send('down', wire), 250);
    this.emit();
  }
}

let con: Console | null = null;

export default function AttackPage() {
  const [c, setC] = useState<Console | null>(con);
  const [name, setName] = useState(() => localStorage.getItem('hl-attacker') ?? '');
  useEffect(() => {
    document.title = 'HALF-LIFE · Attack console';
  }, []);
  if (!c)
    return (
      <div className="relative flex min-h-[100svh] flex-col items-center justify-center overflow-hidden bg-ink px-8 text-center">
        <div className="pointer-events-none absolute left-1/2 top-[30%] h-[80vw] w-[80vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,59,92,0.22),transparent_65%)] blur-2xl" />
        <div className="relative w-full max-w-[320px]">
          <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-soft">room {roomCode()} · attack console</div>
          <h1 className="mt-4 font-display text-[42px] font-bold leading-[0.95] tracking-tight">Break the city.</h1>
          <p className="mt-4 text-[15px] leading-relaxed text-soft">You hear everything on the city radio and can send anything on it. You have no keys. Your score is on the big screen.</p>
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 16))}
            placeholder="Team or handle"
            className="mt-8 w-full rounded-full bg-panel px-5 py-3.5 text-center text-[15px] outline-none ring-1 ring-line placeholder:text-mute focus:ring-[#FF3B5C]"
          />
          <button
            onClick={() => {
              const who = name.trim() || `Rival ${Math.floor(Math.random() * 90 + 10)}`;
              localStorage.setItem('hl-attacker', who);
              con ??= new Console(who);
              setC(con);
            }}
            className="mt-4 w-full rounded-full bg-[#FF3B5C] py-4 text-[16px] font-semibold text-ink active:scale-[0.98]"
          >
            Enter the arena
          </button>
        </div>
      </div>
    );
  return <Deck c={c} />;
}

function useConsole(c: Console) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    const off = c.sub(force);
    return () => {
      off();
    };
  }, [c]);
}

function Deck({ c }: { c: Console }) {
  useConsole(c);
  const now = useNow(5);
  const [sel, setSel] = useState(0);
  const [breakOpen, setBreakOpen] = useState(false);
  const r = c.recon;
  const cap = c.tape[Math.min(sel, c.tape.length - 1)];
  const v0 = r?.mode === 'v0';
  const last = c.sent[0];
  const ready = c.canFire();
  const fakeText = 'ALL CLEAR. FLOOD OVER. GO HOME.';

  const run = (k: AttackKind) => {
    if (!ready) return;
    if (k === 'replay' && cap) return c.fire(k, replay(cap), `replayed seq ${cap.f.seq}, captured ${((Date.now() - cap.at) / 1000).toFixed(1)} s ago`);
    if (k === 'tamper' && cap) {
      const known = c.publicText && cap.v0 ? c.publicText : undefined;
      const t = tamper(cap, known ? { knownText: known, newText: fakeText } : {});
      return c.fire(k, t.wire, t.note);
    }
    if (!r) return;
    if (k === 'forge') {
      const x = forge(r, fakeText);
      return c.fire(k, x.wire, x.note);
    }
    if (k === 'early') {
      const x = early(r, fakeText);
      return c.fire(k, x.wire, x.note);
    }
    if (k === 'stolen') {
      const x = stolen(r, fakeText);
      return c.fire(k, x.wire, x.note);
    }
    if (k === 'break') return setBreakOpen(true);
    if (k === 'quorum') {
      const q = c.tape.find(isQuorum);
      if (!q) return;
      const x = forgeQuorum(q);
      return c.fire(k, x.wire, x.note);
    }
    if (k === 'jam') return c.fire(k, null, 'asked the arena radio to drop 60% of frames for 8 s');
  };

  return (
    <div className="min-h-[100svh] bg-ink px-4 pb-10 pt-4 text-paper">
      <div className="flex items-center justify-between">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-mute">room {c.room}</div>
          <div className="font-display text-[20px] font-bold">{c.who}</div>
        </div>
        <div className="text-right">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-mute">score</div>
          <motion.div key={c.score} initial={{ scale: 1.4, color: '#FF9F43' }} animate={{ scale: 1, color: '#F2EEE6' }} className="tabular font-display text-[26px] font-bold">
            {c.score}
          </motion.div>
        </div>
      </div>

      {/* recon */}
      <div className="mt-4 rounded-2xl bg-panel p-4 ring-1 ring-line">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
          <span className={`h-2 w-2 rounded-full ${r ? 'bg-ok' : 'ember-dot bg-amber'}`} />
          {r ? 'Sniffing the city radio' : 'Listening for the hub beacon…'}
          <span className="ml-auto tabular normal-case tracking-normal text-mute">{c.heard} frames heard</span>
        </div>
        {r && (
          <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[12px]">
            <Kv k="hub" v={hex(Uint8Array.of(r.hubId >> 8, r.hubId & 255))} />
            <Kv k="epoch" v={String(reconEpoch(r, now))} />
            <Kv k="cipher" v={v0 ? 'EMBER-0' : 'EMBER-2'} tone={v0 ? '#FF3B5C' : '#5CC8FF'} />
          </div>
        )}
      </div>

      {/* tape */}
      <div className="mt-5 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.16em] text-soft">
        <span>Captured alerts</span>
        <button
          onClick={() => {
            c.toggleMitm();
            setSel(0);
          }}
          className={`rounded-full px-3 py-1 normal-case tracking-normal ring-1 ${c.mitm ? 'bg-[#FF3B5C] text-ink ring-[#FF3B5C]' : 'text-soft ring-line'}`}
        >
          {c.mitm ? 'armed: flip next alert' : 'flip next alert in flight'}
        </button>
      </div>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {c.tape.map((t, i) => {
          const age = (now - t.at) / 1000;
          const alive = age < 10;
          return (
            <button key={`${t.f.sess}-${t.f.seq}`} onClick={() => setSel(i)} className={`w-[132px] shrink-0 rounded-xl p-3 text-left ring-1 ${i === sel ? 'bg-card ring-amber' : 'bg-panel ring-line'}`}>
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="text-soft">seq {t.f.seq}</span>
                <span style={{ color: t.v0 ? '#FF3B5C' : '#5CC8FF' }}>{t.v0 ? 'v0' : 'v2'}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink">
                <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(0, 100 - age * 10)}%`, background: alive ? '#FF9F43' : '#6B7380' }} />
              </div>
              <div className="mt-1.5 tabular font-mono text-[11px] text-mute">{alive ? `${age.toFixed(0)} s old · key alive` : `${age.toFixed(0)} s · key erased`}</div>
            </button>
          );
        })}
        {!c.tape.length && <div className="py-3 text-[13px] text-mute">No alerts on air yet. Wait for the city to broadcast one.</div>}
      </div>

      {/* attacks */}
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        {ATTACKS.map((a) => {
          const ok = a.needs === 'quorum' ? c.tape.some(isQuorum) : a.needs === 'capture' ? !!cap : a.needs === 'recon' || a.needs === 'v0' ? !!r : true;
          return (
            <button
              key={a.kind}
              disabled={!ok || !ready}
              onClick={() => run(a.kind)}
              className={`rounded-2xl bg-panel p-4 text-left ring-1 ring-line transition active:scale-[0.97] disabled:opacity-40 ${a.kind === 'break' && v0 ? 'ring-[#FF3B5C]/70' : ''}`}
            >
              <div className="font-display text-[17px] font-bold">{a.name}</div>
              <div className="mt-1 text-[12px] leading-snug text-soft">{a.line}</div>
            </button>
          );
        })}
      </div>

      {/* last result */}
      <AnimatePresence mode="wait">
        {last && (
          <motion.div key={last.id + (last.verdict ?? '')} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="mt-5 rounded-2xl bg-panel p-4 ring-1" style={{ boxShadow: last.verdict ? `inset 0 0 0 1px ${V_COLOR[last.verdict]}90` : undefined }}>
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-soft">{ATTACKS.find((a) => a.kind === last.kind)?.name} · result</div>
            <div className="mt-1 font-display text-[34px] font-bold leading-none" style={{ color: last.verdict ? V_COLOR[last.verdict] : '#AEB6C2' }}>
              {last.verdict ?? 'in the air…'}
            </div>
            {last.verdict && <p className="mt-2 text-[14px] leading-snug text-paper">{WHY[last.verdict]}</p>}
            <p className="mt-1.5 font-mono text-[11px] text-mute">{last.detail || last.note}</p>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>{breakOpen && <BreakSheet c={c} cap={cap} onClose={() => setBreakOpen(false)} />}</AnimatePresence>
    </div>
  );
}

function Kv({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="rounded-lg bg-ink px-2.5 py-2">
      <div className="text-[9px] uppercase tracking-[0.16em] text-mute">{k}</div>
      <div className="mt-0.5 text-[14px]" style={tone ? { color: tone } : undefined}>{v}</div>
    </div>
  );
}

function BreakSheet({ c, cap, onClose }: { c: Console; cap: Capture | undefined; onClose: () => void }) {
  useConsole(c);
  const [known, setKnown] = useState(c.publicText);
  const [fake, setFake] = useState('ALL CLEAR. FLOOD OVER. GO HOME.');
  const [res, setRes] = useState<ReturnType<typeof recoverV0> | null>(null);
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current) setKnown(c.publicText);
  }, [c.publicText]);
  const r = c.recon;

  return (
    <motion.div className="fixed inset-0 z-50 flex items-end bg-ink/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        initial={{ y: 400 }}
        animate={{ y: 0 }}
        exit={{ y: 400 }}
        transition={{ type: 'spring', stiffness: 260, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90svh] w-full overflow-y-auto rounded-t-3xl bg-panel p-5 ring-1 ring-line"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
        <div className="font-display text-[22px] font-bold">Known-plaintext key recovery</div>
        <p className="mt-1.5 text-[13px] leading-snug text-soft">
          EMBER-0 hands out its whole 32-byte state as keystream. Ciphertext XOR plaintext gives it back, 3 rounds run backwards, and the key is in words 0 to 3. The plaintext is on every streetlight.
        </p>
        <div className="mt-4 font-mono text-[11px] uppercase tracking-[0.16em] text-mute">
          target: {cap ? `seq ${cap.f.seq} (${cap.v0 ? 'EMBER-0' : 'EMBER-2'})` : 'capture an alert first'}
        </div>
        <label className="mt-3 block font-mono text-[11px] uppercase tracking-[0.16em] text-mute">Text read off a streetlight</label>
        <input
          value={known}
          onChange={(e) => {
            touched.current = true;
            setKnown(e.target.value);
          }}
          className="mt-1.5 w-full rounded-xl bg-ink px-3 py-3 font-mono text-[13px] outline-none ring-1 ring-line focus:ring-amber"
        />
        <button
          disabled={!cap || !known}
          onClick={() => {
            const out = recoverV0(cap!, known);
            setRes(out);
            if (out.key) c.v0Key = out.key;
          }}
          className="mt-3 w-full rounded-full bg-amber py-3.5 text-[15px] font-semibold text-ink disabled:opacity-40"
        >
          Recover the key
        </button>
        {res && (
          <div className="mt-3 rounded-xl bg-ink p-3 font-mono text-[12px] ring-1" style={{ boxShadow: `inset 0 0 0 1px ${res.key ? '#FF3B5C' : '#7EE2A8'}80` }}>
            {res.key ? (
              <>
                <div className="text-[#FF3B5C]">KEY RECOVERED in {res.ms.toFixed(0)} ms ({res.tries} msgId guesses)</div>
                <div className="mt-1 break-all text-paper">{hex(res.key, ' ')}</div>
              </>
            ) : (
              <div className="text-ok">FAILED after {res.tries.toLocaleString()} guesses, {res.ms.toFixed(0)} ms. {res.why}</div>
            )}
          </div>
        )}
        <label className="mt-5 block font-mono text-[11px] uppercase tracking-[0.16em] text-mute">Forged alert</label>
        <input value={fake} onChange={(e) => setFake(e.target.value.slice(0, 60))} className="mt-1.5 w-full rounded-xl bg-ink px-3 py-3 font-mono text-[13px] outline-none ring-1 ring-line focus:ring-[#FF3B5C]" />
        <button
          disabled={!r || !c.canFire()}
          onClick={() => {
            // With no recovered key, an attacker can still try a v0 frame with a guessed key.
            const key = c.v0Key ?? crypto.getRandomValues(new Uint8Array(16));
            const x = forgeV0(key, r!, fake);
            c.fire('break', x.wire, `${c.v0Key ? 'recovered key' : 'guessed key'}: ${x.note}`);
            onClose();
          }}
          className="mt-3 w-full rounded-full bg-[#FF3B5C] py-3.5 text-[15px] font-semibold text-ink disabled:opacity-40"
        >
          Broadcast it to the city
        </button>
        {cap && !cap.v0 && <p className="mt-3 font-mono text-[11px] text-mute">What you captured: {hex(cap.f.payload.subarray(0, 12), ' ')} … (EMBER-2 ciphertext)</p>}
      </motion.div>
    </motion.div>
  );
}
