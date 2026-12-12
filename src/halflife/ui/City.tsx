/**
 * The room as a city: every node is a streetlight on a grid, the hub is the
 * gateway on the left. Drawn on a canvas at 60 fps straight from hub state.
 */
import { useEffect, useRef } from 'react';
import type { Hub, NodeRec } from '../runtime/hub';
import type { Fleet } from './session';
import { PRIO_COLOR } from './session';

interface Props {
  hub: Hub;
  fleet: Fleet;
  selected: number | null;
  onSelect: (id: number | null) => void;
}

const HOP_MS = 140;

function hexToRgb(h: string) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function City({ hub, fleet, selected, onSelect }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hit = useRef<{ id: number; x: number; y: number; r: number }[]>([]);
  const sel = useRef(selected);
  sel.current = selected;

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    let lastEpoch = -1;
    let pulseAt = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = cv.clientWidth;
      const H = cv.clientHeight;
      if (cv.width !== Math.round(W * dpr)) {
        cv.width = Math.round(W * dpr);
        cv.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const now = Date.now();
      if (hub.epoch !== lastEpoch) {
        lastEpoch = hub.epoch;
        pulseAt = now;
      }

      const nodes = [...hub.nodes.values()];
      const cols = hub.cols();
      const rows = Math.max(2, Math.ceil(Math.max(1, ...nodes.map((n) => n.seat + 1)) / cols));
      const padL = 150;
      const padR = 40;
      const padY = 46;
      const cell = Math.min((W - padL - padR) / cols, (H - padY * 2) / rows, 120);
      const gridW = cell * cols;
      const gridH = cell * rows;
      const ox = padL + (W - padL - padR - gridW) / 2 + cell / 2;
      const oy = (H - gridH) / 2 + cell / 2;
      const at = (seat: number) => ({ x: ox + (seat % cols) * cell, y: oy + Math.floor(seat / cols) * cell });
      const gw = { x: 64, y: H / 2 };

      // street grid
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      for (let c = 0; c <= cols; c++) {
        const x = ox - cell / 2 + c * cell;
        ctx.beginPath();
        ctx.moveTo(x, oy - cell / 2);
        ctx.lineTo(x, oy - cell / 2 + gridH);
        ctx.stroke();
      }
      for (let r = 0; r <= rows; r++) {
        const y = oy - cell / 2 + r * cell;
        ctx.beginPath();
        ctx.moveTo(ox - cell / 2, y);
        ctx.lineTo(ox - cell / 2 + gridW, y);
        ctx.stroke();
      }

      // current wave: the latest released alert that's still alive
      const alerts = [...hub.alerts.values()];
      const live = alerts.filter((a) => a.releasedAt && now < a.deadline + 600).pop();
      const pending = alerts.filter((a) => a.scheduledAt && !a.releasedAt && now < a.deadline && a.mode === 'v2').pop();
      const guardRec = alerts.filter((a) => a.quorum && !a.quorum.firedAt && now < a.deadline).pop();
      const waveColor = live ? hexToRgb(live.mode === 'v0' ? '#FF3B5C' : PRIO_COLOR(live.prio)) : null;

      // links: parent edges of the BFS tree
      const bySeat = new Map(nodes.filter((n) => n.status === 'online').map((n) => [n.seat, n]));
      const parent = (n: NodeRec): { x: number; y: number } | null => {
        if (n.hop === 1) return gw;
        const { x, y } = { x: n.seat % cols, y: Math.floor(n.seat / cols) };
        let best: NodeRec | null = null;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const m = bySeat.get((y + dy) * cols + (x + dx));
            if (m && x + dx >= 0 && x + dx < cols && m.hop === n.hop - 1 && (!best || Math.abs(dx) + Math.abs(dy) < 2)) best = m;
          }
        return best ? at(best.seat) : null;
      };
      for (const n of nodes) {
        if (n.status !== 'online' || n.hop === 255) continue;
        const p = parent(n);
        if (!p) continue;
        const q = at(n.seat);
        let alpha = 0.12;
        let col = '255,159,67';
        if (live && waveColor) {
          const t = now - (live.releasedAt ?? now) - (n.hop - 1) * HOP_MS;
          if (t > 0 && t < 900) {
            alpha = 0.12 + 0.55 * (1 - t / 900);
            col = waveColor.join(',');
          }
        }
        ctx.strokeStyle = `rgba(${col},${alpha})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }

      // gateway
      const pulse = Math.min(1, (now - pulseAt) / 900);
      ctx.strokeStyle = `rgba(92,200,255,${0.5 * (1 - pulse)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(gw.x, gw.y, 18 + pulse * 70, 0, Math.PI * 2);
      ctx.stroke();
      const g0 = ctx.createRadialGradient(gw.x, gw.y, 0, gw.x, gw.y, 34);
      g0.addColorStop(0, 'rgba(92,200,255,0.55)');
      g0.addColorStop(1, 'rgba(92,200,255,0)');
      ctx.fillStyle = g0;
      ctx.beginPath();
      ctx.arc(gw.x, gw.y, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5CC8FF';
      ctx.beginPath();
      ctx.moveTo(gw.x, gw.y - 11);
      ctx.lineTo(gw.x + 9, gw.y + 9);
      ctx.lineTo(gw.x - 9, gw.y + 9);
      ctx.closePath();
      ctx.fill();
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(174,182,194,0.8)';
      ctx.fillText('HUB', gw.x, gw.y + 30);
      ctx.fillStyle = 'rgba(92,200,255,0.8)';
      ctx.fillText(`R[${hub.epoch}]`, gw.x, gw.y + 44);

      // nodes
      const hits: typeof hit.current = [];
      const r0 = Math.max(5, Math.min(14, cell * 0.13));
      ctx.textAlign = 'center';
      for (const n of nodes) {
        const { x, y } = at(n.seat);
        hits.push({ id: n.id, x, y, r: Math.max(r0 * 2, 16) });
        const vnode = fleet.byId(n.id);
        const dead = n.status === 'unreachable';
        const evicted = n.status === 'evicted';
        const cut = n.status === 'online' && n.hop === 255;

        if (evicted) {
          ctx.strokeStyle = 'rgba(255,59,92,0.8)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x, y, r0, 0, Math.PI * 2);
          ctx.moveTo(x - r0 * 0.7, y + r0 * 0.7);
          ctx.lineTo(x + r0 * 0.7, y - r0 * 0.7);
          ctx.stroke();
        } else if (dead || cut || vnode?.muted) {
          ctx.strokeStyle = dead ? 'rgba(107,115,128,0.55)' : 'rgba(107,115,128,0.4)';
          ctx.setLineDash(cut ? [3, 3] : []);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(x, y, r0 * 0.8, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          if (dead) {
            ctx.beginPath();
            ctx.moveTo(x - 4, y - 4);
            ctx.lineTo(x + 4, y + 4);
            ctx.moveTo(x + 4, y - 4);
            ctx.lineTo(x - 4, y + 4);
            ctx.stroke();
          }
        } else {
          // living streetlight: idle amber, lit by the wave, decaying with the message's half-life
          let rgb = [255, 159, 67];
          let glow = 0.28 + 0.06 * Math.sin(now / 700 + n.seat);
          let core = 0.85;
          if (live && waveColor && n.hop < 255) {
            const t = now - (live.releasedAt ?? now) - (n.hop - 1) * HOP_MS;
            if (t > 0) {
              const life = Math.max(0, 1 - (now - (live.releasedAt ?? now)) / (live.deadline - (live.releasedAt ?? now)));
              const flash = Math.max(0, 1 - t / 500);
              rgb = waveColor;
              glow = 0.25 + 0.75 * life + flash * 0.6;
              core = 1;
              if (t < 900) {
                ctx.strokeStyle = `rgba(${waveColor.join(',')},${0.6 * (1 - t / 900)})`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(x, y, r0 + (t / 900) * cell * 0.45, 0, Math.PI * 2);
                ctx.stroke();
              }
            }
          }
          if (pending && !live) {
            const k = 0.5 + 0.5 * Math.sin(now / 180);
            ctx.strokeStyle = `rgba(92,200,255,${0.25 + 0.35 * k})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(x, y, r0 + 6, 0, Math.PI * 2);
            ctx.stroke();
          }
          const g = ctx.createRadialGradient(x, y, 0, x, y, r0 * 3.2);
          g.addColorStop(0, `rgba(${rgb.join(',')},${0.55 * glow})`);
          g.addColorStop(1, `rgba(${rgb.join(',')},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r0 * 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(${rgb.join(',')},${core})`;
          ctx.beginPath();
          ctx.arc(x, y, r0 * 0.55, 0, Math.PI * 2);
          ctx.fill();
          if (live && live.acks.has(n.id)) {
            ctx.fillStyle = 'rgba(242,238,230,0.9)';
            ctx.beginPath();
            ctx.arc(x + r0 * 0.9, y - r0 * 0.9, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        const qrec = guardRec?.quorum?.guardians.find((g) => g.id === n.id);
        if (qrec && guardRec) {
          const ok = guardRec.quorum!.approvals.has(n.id);
          const k = 0.5 + 0.5 * Math.sin(now / 150);
          ctx.strokeStyle = ok ? 'rgba(92,200,255,0.95)' : `rgba(92,200,255,${0.3 + 0.4 * k})`;
          ctx.lineWidth = ok ? 3 : 1.5;
          ctx.beginPath();
          ctx.arc(x, y, r0 + 7, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.fillStyle = 'rgba(92,200,255,0.9)';
          ctx.fillText(ok ? '✓' : `#${qrec.x}`, x, y - r0 - 10);
        }
        if (!n.virtual) {
          ctx.strokeStyle = 'rgba(242,238,230,0.85)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(x, y, r0 + 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = '600 11px "Inter", sans-serif';
          ctx.fillStyle = 'rgba(242,238,230,0.9)';
          ctx.fillText(n.name.slice(0, 16), x, y + r0 + 16);
        }
        if (sel.current === n.id) {
          ctx.strokeStyle = '#5CC8FF';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(x, y, r0 + 9, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (cell > 54 && n.hop < 255 && n.status === 'online') {
          ctx.font = '500 9px "JetBrains Mono", monospace';
          ctx.fillStyle = 'rgba(174,182,194,0.45)';
          ctx.fillText(`${n.hop}`, x + r0 + 6, y - r0 - 2);
        }
      }
      hit.current = hits;

      if (!nodes.length) {
        ctx.font = '500 15px "Inter", sans-serif';
        ctx.fillStyle = 'rgba(174,182,194,0.55)';
        ctx.textAlign = 'center';
        ctx.fillText('Scan the code. Your phone becomes a streetlight.', W / 2 + 60, H / 2);
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [hub, fleet]);

  return (
    <canvas
      ref={ref}
      className="absolute inset-0 h-full w-full cursor-crosshair"
      onClick={(e) => {
        const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        const h = hit.current.find((p) => Math.hypot(p.x - x, p.y - y) < p.r);
        onSelect(h ? h.id : null);
      }}
    />
  );
}
