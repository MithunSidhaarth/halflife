/**
 * The city, in 3D, drawn straight from the live Hub every frame.
 *
 *  - every node is a streetlight at an intersection (seat -> grid, same grid the hub routes on)
 *  - arcs overhead are the hub's actual routes (BFS hop table); when a light dies they re-form
 *  - a command lights each lamp only when that lamp's ACK has reached the hub
 *  - the key spire at the gateway is the hub's two chains: R disclosed each second, F erased at 10 s
 *  - the blue ring sweeping the ground is the real beacon, one per epoch
 */
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { KEEP_EPOCHS } from '../core/chains';
import type { Hub, NodeRec } from '../runtime/hub';
import { C, LAMP_H, LIT_DELAY, S, activeAlert, grid, inZone, parentOf, pendingQuorum, type World, type Zone } from './world';

interface Props {
  hub: Hub;
  world: World;
  ids: number[];
  drawing: boolean;
  selected: number | null;
  onSelect: (id: number | null) => void;
  onZone: (z: Zone | null, done: boolean) => void;
}

export default function CityScene(p: Props) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [10, 44, 46], fov: 30, near: 0.5, far: 400 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onPointerMissed={() => p.onSelect(null)}
    >
      <color attach="background" args={[C.ink]} />
      <Rig hub={p.hub} drawing={p.drawing} />
      <Ground hub={p.hub} world={p.world} drawing={p.drawing} onZone={p.onZone} />
      <Buildings hub={p.hub} world={p.world} />
      <Routes hub={p.hub} world={p.world} />
      <Pulses hub={p.hub} world={p.world} />
      {p.ids.map((id) => (
        <Lamp key={id} id={id} hub={p.hub} world={p.world} selected={p.selected === id} onSelect={p.onSelect} />
      ))}
      <Spire hub={p.hub} world={p.world} />
      <Projector world={p.world} hub={p.hub} />
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur intensity={1.25} luminanceThreshold={0.55} luminanceSmoothing={0.25} />
        <Vignette offset={0.2} darkness={0.8} />
      </EffectComposer>
    </Canvas>
  );
}

/* ------------------------------------------------------------------ camera */

function Rig({ hub, drawing }: { hub: Hub; drawing: boolean }) {
  const ctl = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const idle = useRef(0);
  useFrame((_, dt) => {
    const c = ctl.current;
    if (!c) return;
    idle.current += dt;
    // Slow drift when nobody touches it; a projector shouldn't look like a still.
    c.autoRotate = !drawing && idle.current > 6;
    const g = grid(hub);
    const target = new THREE.Vector3((g.gate.x + g.at(g.cols - 1, 0).x) / 2, 0, 0);
    c.target.lerp(target, Math.min(1, dt * 1.5));
    c.update();
  });
  return (
    <OrbitControls
      ref={ctl}
      enabled={!drawing}
      enableDamping
      dampingFactor={0.08}
      autoRotateSpeed={0.25}
      minPolarAngle={0.25}
      maxPolarAngle={1.12}
      minDistance={22}
      maxDistance={120}
      onStart={() => (idle.current = 0)}
    />
  );
}

/* ------------------------------------------------------------------ ground: roads, zone, beacon ring */

const groundVert = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const groundFrag = /* glsl */ `
uniform float uTime, uS, uBeacon, uZoneOn, uAlarm, uFadeR, uSiren;
uniform vec2 uOrigin, uGate, uZoneMin, uZoneMax, uCenter;
varying vec3 vW;
void main() {
  vec2 p = vW.xz;
  vec2 g = (p - uOrigin) / uS;
  vec2 f = abs(fract(g + 0.5) - 0.5) * uS;     // distance to the nearest street centre line
  float dl = min(f.x, f.y);
  float road = 1.0 - smoothstep(0.62, 0.68, dl);
  vec3 col = mix(vec3(0.006, 0.007, 0.009), vec3(0.016, 0.018, 0.024), road);
  col += vec3(0.03, 0.034, 0.042) * smoothstep(0.05, 0.0, abs(dl - 0.95));   // kerb
  float along = f.x < f.y ? g.y : g.x;
  float dash = step(0.55, fract(along * uS / 1.4));
  col += vec3(0.05, 0.04, 0.02) * smoothstep(0.04, 0.0, dl) * dash;   // centre dashes

  // operator zone
  if (uZoneOn > 0.5) {
    float inside = step(uZoneMin.x, p.x) * step(p.x, uZoneMax.x) * step(uZoneMin.y, p.y) * step(p.y, uZoneMax.y);
    float d = min(min(p.x - uZoneMin.x, uZoneMax.x - p.x), min(p.y - uZoneMin.y, uZoneMax.y - p.y));
    float border = inside * smoothstep(0.16, 0.0, d);
    float hatch = inside * smoothstep(0.75, 0.9, fract((p.x + p.y) * 0.7 - uTime * 0.6));
    vec3 amber = vec3(1.0, 0.62, 0.26);
    float pulse = 0.5 + 0.5 * sin(uTime * 6.0);
    col += amber * (inside * (0.04 + 0.08 * uAlarm * pulse) + hatch * (0.035 + 0.05 * uAlarm) + border * 1.4);
  }

  // the hub beacon: one ring per epoch, carrying R[e]
  float r = length(p - uGate);
  float R = uBeacon * 46.0;
  float ring = smoothstep(0.5, 0.0, abs(r - R)) * (1.0 - uBeacon) * (1.0 - uBeacon);
  col += vec3(0.36, 0.78, 1.0) * ring * (0.25 + 0.5 * road);

  // crowd quorum fired: one siren shockwave across the whole city, plus a flash
  if (uSiren >= 0.0 && uSiren < 2.5) {
    float rs = uSiren * 38.0;
    float wave = smoothstep(1.6, 0.0, abs(r - rs)) * (1.0 - uSiren / 2.5);
    col += vec3(1.0, 0.35, 0.15) * (wave * 0.9 + 0.08 * exp(-uSiren * 3.0));
  }

  float fade = smoothstep(uFadeR * 0.55, uFadeR, length(p - uCenter));
  col = mix(col, vec3(0.005, 0.0055, 0.007), fade);
  gl_FragColor = vec4(col, 1.0);
}`;

function Ground({ hub, world, drawing, onZone }: { hub: Hub; world: World; drawing: boolean; onZone: Props['onZone'] }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: groundVert,
        fragmentShader: groundFrag,
        uniforms: {
          uTime: { value: 0 }, uS: { value: S }, uBeacon: { value: 1 }, uSiren: { value: -1 }, uZoneOn: { value: 0 }, uAlarm: { value: 0 }, uFadeR: { value: 60 },
          uOrigin: { value: new THREE.Vector2() }, uGate: { value: new THREE.Vector2() }, uZoneMin: { value: new THREE.Vector2() },
          uZoneMax: { value: new THREE.Vector2() }, uCenter: { value: new THREE.Vector2() },
        },
      }),
    [],
  );
  const start = useRef<THREE.Vector3 | null>(null);
  useFrame(({ clock }) => {
    const now = Date.now();
    const g = grid(hub);
    const u = mat.uniforms;
    u.uTime.value = clock.elapsedTime;
    u.uOrigin.value.set(g.ox, g.oz);
    u.uGate.value.set(g.gate.x, g.gate.z);
    u.uBeacon.value = Math.min(1, ((now - hub.t0) % 1000) / 1000);
    const far = g.at(g.cols - 1, g.rows - 1);
    u.uCenter.value.set((g.gate.x + far.x) / 2, 0);
    u.uFadeR.value = Math.max(far.x - g.gate.x, far.z - g.at(0, 0).z) * 0.62 + S * 5;
    const a = activeAlert(hub, now);
    const z = world.draft ?? zoneFromAlert(hub, a);
    u.uZoneOn.value = z ? 1 : 0;
    if (z) {
      u.uZoneMin.value.set(z.min[0], z.min[1]);
      u.uZoneMax.value.set(z.max[0], z.max[1]);
    }
    u.uAlarm.value = a?.releasedAt && now >= a.releasedAt && now < a.deadline && !world.draft ? 1 : 0;
    const fired = [...hub.alerts.values()].filter((x) => x.quorum?.firedAt && x.quorum.fireAt).pop();
    u.uSiren.value = fired && now >= fired.quorum!.fireAt! ? (now - fired.quorum!.fireAt!) / 1000 : -1;
  });
  const rect = (a: THREE.Vector3, b: THREE.Vector3): Zone => ({
    min: [Math.min(a.x, b.x), Math.min(a.z, b.z)],
    max: [Math.max(a.x, b.x), Math.max(a.z, b.z)],
  });
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      material={mat}
      onPointerDown={(e: ThreeEvent<PointerEvent>) => {
        if (!drawing) return;
        e.stopPropagation();
        (e.target as Element).setPointerCapture?.(e.pointerId);
        start.current = e.point.clone();
        onZone(rect(e.point, e.point), false);
      }}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => {
        if (drawing && start.current) onZone(rect(start.current, e.point), false);
      }}
      onPointerUp={(e: ThreeEvent<PointerEvent>) => {
        if (drawing && start.current) {
          onZone(rect(start.current, e.point), true);
          start.current = null;
        }
      }}
    >
      <planeGeometry args={[600, 600]} />
    </mesh>
  );
}

function zoneFromAlert(hub: Hub, a: ReturnType<typeof activeAlert>): Zone | null {
  if (!a?.zone?.length) return null;
  const g = grid(hub);
  const ps = a.zone.map((s) => {
    const q = hub.pos(s);
    return g.at(q.x, q.y);
  });
  const pad = S * 0.5;
  return {
    min: [Math.min(...ps.map((p) => p.x)) - pad, Math.min(...ps.map((p) => p.z)) - pad],
    max: [Math.max(...ps.map((p) => p.x)) + pad, Math.max(...ps.map((p) => p.z)) + pad],
  };
}

/* ------------------------------------------------------------------ buildings */

const bVert = /* glsl */ `
attribute float aSeed;
varying vec3 vW; varying vec3 vN; varying vec3 vL; varying vec3 vSc; varying float vSeed;
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vec4 w = m * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(m) * normal);
  vL = position;
  vSc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const bFrag = /* glsl */ `
uniform float uTime, uZoneOn, uAlarm, uFadeR;
uniform vec2 uZoneMin, uZoneMax, uCenter;
varying vec3 vW; varying vec3 vN; varying vec3 vL; varying vec3 vSc; varying float vSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  float top = step(0.5, vN.y);
  vec2 uv = abs(vN.x) > 0.5 ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y);
  vec2 cs = vec2(0.46, 0.58);
  vec2 cell = floor(uv / cs);
  vec2 fc = fract(uv / cs);
  float win = step(0.28, fc.x) * step(fc.x, 0.72) * step(0.3, fc.y) * step(fc.y, 0.72) * (1.0 - top) * step(0.5, vW.y);
  float h = hash(cell + vSeed * 31.7);
  float flick = step(0.995, hash(cell + floor(uTime * 0.25) + vSeed));
  float lit = clamp(step(0.8, h) + flick, 0.0, 1.0);

  vec3 a = abs(vL) * 2.0;
  vec3 ew = 1.0 - 0.07 / vSc;
  vec3 e = step(ew, a);
  float edge = clamp(e.x * e.y + e.y * e.z + e.x * e.z, 0.0, 1.0);

  float shade = 0.55 + 0.45 * max(dot(vN, normalize(vec3(-0.4, 1.0, 0.3))), 0.0);
  vec3 col = vec3(0.022, 0.026, 0.034) * shade;
  vec3 warm = vec3(1.0, 0.8, 0.55) * (0.25 + 0.35 * hash(cell * 1.7));
  float inside = uZoneOn * step(uZoneMin.x, vW.x) * step(vW.x, uZoneMax.x) * step(uZoneMin.y, vW.z) * step(vW.z, uZoneMax.y);
  vec3 amber = vec3(1.0, 0.55, 0.2);
  float pulse = 0.55 + 0.45 * sin(uTime * 6.0 - vW.y * 0.8);
  warm = mix(warm, amber * (0.6 + 0.8 * uAlarm * pulse), inside);
  col += win * lit * warm * 0.7;
  col += win * (1.0 - lit) * vec3(0.008, 0.01, 0.014);
  vec3 edgeCol = mix(vec3(0.05, 0.06, 0.075), amber * (0.6 + 1.4 * uAlarm * pulse), inside);
  col += edge * edgeCol * (0.55 + 0.45 * top);

  float fade = smoothstep(uFadeR * 0.5, uFadeR, length(vW.xz - uCenter));
  col = mix(col, vec3(0.005, 0.0055, 0.007), fade);
  gl_FragColor = vec4(col, 1.0);
}`;

function rnd(a: number, b: number, k = 0) {
  const s = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function Buildings({ hub, world }: { hub: Hub; world: World }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const layout = useRef('');
  const MAX = 2400;
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: bVert,
        fragmentShader: bFrag,
        uniforms: {
          uTime: { value: 0 }, uZoneOn: { value: 0 }, uAlarm: { value: 0 }, uFadeR: { value: 60 },
          uZoneMin: { value: new THREE.Vector2() }, uZoneMax: { value: new THREE.Vector2() }, uCenter: { value: new THREE.Vector2() },
        },
      }),
    [],
  );
  const geo = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1));
    return g;
  }, []);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const now = Date.now();
    const g = grid(hub);
    const key = `${g.cols}x${g.rows}`;
    if (key !== layout.current) {
      layout.current = key;
      const o = new THREE.Object3D();
      const seeds = geo.getAttribute('aSeed') as THREE.InstancedBufferAttribute;
      let i = 0;
      const gy = Math.floor((g.rows - 1) / 2);
      for (let by = -6; by < g.rows + 5; by++)
        for (let bx = -7; bx < g.cols + 5; bx++) {
          if ((bx === -1 || bx === -2) && (by === gy || by === gy - 1)) continue; // gateway plaza
          const cx = g.ox + (bx + 0.5) * S;
          const cz = g.oz + (by + 0.5) * S;
          const inner = S - 2.1;
          const split = rnd(bx, by) > 0.45 ? 2 : 1;
          const lot = inner / split;
          for (let ly = 0; ly < split; ly++)
            for (let lx = 0; lx < split; lx++) {
              if (i >= MAX) break;
              if (split === 2 && rnd(bx, by, lx + ly * 2 + 7) < 0.12) continue; // a courtyard
              const dist = Math.hypot(bx - g.cols / 2, by - g.rows / 2) / Math.max(g.cols, g.rows);
              const tall = rnd(bx, by, lx * 3 + ly + 1);
              const hgt = 0.7 + Math.pow(tall, 2.6) * 7.5 * (1.15 - Math.min(1, dist)) + (split === 1 ? 0.6 : 0);
              const w = lot - 0.28 - rnd(bx, by, 11 + lx) * 0.35;
              const d = lot - 0.28 - rnd(bx, by, 13 + ly) * 0.35;
              o.position.set(cx - inner / 2 + lot * (lx + 0.5), 0, cz - inner / 2 + lot * (ly + 0.5));
              o.scale.set(w, hgt, d);
              o.updateMatrix();
              m.setMatrixAt(i, o.matrix);
              seeds.setX(i, rnd(bx, by, lx + ly * 5));
              i++;
            }
        }
      m.count = i;
      m.instanceMatrix.needsUpdate = true;
      seeds.needsUpdate = true;
    }
    const u = mat.uniforms;
    u.uTime.value = clock.elapsedTime;
    const far = g.at(g.cols - 1, g.rows - 1);
    u.uCenter.value.set((g.gate.x + far.x) / 2, 0);
    u.uFadeR.value = Math.max(far.x - g.gate.x, far.z - g.at(0, 0).z) * 0.62 + S * 5;
    const a = activeAlert(hub, now);
    const z = world.draft ?? zoneFromAlert(hub, a);
    u.uZoneOn.value = z ? 1 : 0;
    if (z) {
      u.uZoneMin.value.set(z.min[0], z.min[1]);
      u.uZoneMax.value.set(z.max[0], z.max[1]);
    }
    u.uAlarm.value = a?.releasedAt && now >= a.releasedAt && now < a.deadline && !world.draft ? 1 : 0;
  });
  return <instancedMesh ref={mesh} args={[geo, mat, MAX]} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ streetlights */

const glowTex = (() => {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const beamVert = /* glsl */ `
varying float vY;
void main() { vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const beamFrag = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity; varying float vY;
void main() { float a = (1.0 - smoothstep(0.0, 1.0, vY)) * uOpacity; gl_FragColor = vec4(uColor * 2.0, a); }`;

const beamGeo = new THREE.CylinderGeometry(0.42, 0.1, 1, 20, 1, true).translate(0, 0.5, 0);
const tmpC = new THREE.Color();
const COL = {
  warm: new THREE.Color(C.warm),
  amber: new THREE.Color(C.amber),
  ember: new THREE.Color(C.ember),
  sky: new THREE.Color(C.sky),
  ok: new THREE.Color(C.ok),
  off: new THREE.Color('#1a1d24'),
};

function Lamp({ id, hub, world, selected, onSelect }: { id: number; hub: Hub; world: World; selected: boolean; onSelect: (id: number | null) => void }) {
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.MeshBasicMaterial>(null);
  const pool = useRef<THREE.MeshBasicMaterial>(null);
  const poolMesh = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const sel = useRef<THREE.Mesh>(null);
  const beam = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: beamVert, fragmentShader: beamFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color(C.amber) }, uOpacity: { value: 0 } },
      }),
    [],
  );
  const beamMesh = useRef<THREE.Mesh>(null);
  const phoneRing = useRef<THREE.Mesh>(null);
  const guard = useRef<THREE.Mesh>(null);
  const guardMat = useRef<THREE.MeshBasicMaterial>(null);
  const guardFill = useRef<THREE.Mesh>(null);
  const born = useRef(Date.now());

  useEffect(() => () => void world.pos.delete(id), [id, world]);

  useFrame(({ clock }, dt) => {
    const n = hub.nodes.get(id);
    const g = root.current;
    if (!n || !g) return;
    const now = Date.now();
    const t = clock.elapsedTime;
    // position eases to its seat (the grid reflows as phones join)
    const q = hub.pos(n.seat);
    const target = grid(hub).at(q.x, q.y);
    let p = world.pos.get(id);
    if (!p) {
      p = target.clone();
      world.pos.set(id, p);
    }
    p.lerp(target, Math.min(1, dt * 4));
    g.position.copy(p);
    const intro = Math.min(1, (now - born.current) / 700);
    g.scale.setScalar(0.4 + 0.6 * (1 - Math.pow(1 - intro, 3)));

    const a = activeAlert(hub, now);
    const zone = inZone(a, n);
    const ackMs = a?.acks.get(id);
    const litAt = a?.releasedAt != null && ackMs != null ? a.releasedAt + ackMs + LIT_DELAY : null;
    const alive = n.status === 'online';
    const inLife = a ? now < a.deadline : false;

    let color = COL.warm;
    let level = 1.4;
    let poolA = 0.32;
    let beamA = 0;
    let ringA = 0;
    let ringC = COL.ember;
    let ringR = 1;

    if (n.status === 'joining') {
      color = COL.sky;
      level = 1 + Math.sin(t * 20) * 0.8;
      poolA = 0.2;
    } else if (n.status === 'unreachable') {
      color = COL.off;
      level = 1;
      poolA = 0;
      ringA = 0.35 + 0.35 * Math.sin(t * 3);
      ringR = 1.3;
    } else if (n.status === 'evicted') {
      color = COL.off;
      poolA = 0;
      ringA = 0.9;
      ringR = 1.6;
    } else if (n.hop >= 255) {
      color = COL.amber;
      level = 0.5 + 0.4 * (Math.sin(t * 13) > 0.3 ? 1 : 0);
      poolA = 0.1;
    }

    if (alive && a && inLife) {
      if (litAt != null && now >= litAt) {
        const since = now - litAt;
        if (zone) {
          color = COL.amber;
          const pulse = 0.5 + 0.5 * Math.sin(t * 7);
          level = 2.2 + pulse * 1.4;
          poolA = 0.55 + 0.25 * pulse;
          beamA = Math.min(1, since / 250) * (0.35 + 0.2 * pulse) * Math.min(1, (a.deadline - now) / 800);
        } else {
          // out of zone: received and ACKed, stays calm (brief blue tick)
          tmpC.copy(COL.sky).lerp(COL.warm, Math.min(1, since / 900));
          color = tmpC;
          level = 1.6;
        }
        ringA = Math.max(0, 1 - since / 900);
        ringC = zone ? COL.amber : COL.sky;
        ringR = 1 + since / 200;
      } else if (a.releasedAt && now >= a.releasedAt) {
        // released, this lamp's ACK not back yet
        level = 0.7;
        poolA = 0.15;
      } else if (!a.releasedAt) {
        // a sealed command is sitting in every lamp's buffer
        ringA = 0.25 + 0.15 * Math.sin(t * 4);
        ringC = COL.sky;
        ringR = 0.9;
      }
    }

    head.current!.color.copy(color).multiplyScalar(level);
    pool.current!.color.copy(color);
    pool.current!.opacity += (poolA - pool.current!.opacity) * Math.min(1, dt * 10);
    poolMesh.current!.scale.setScalar(zone && beamA > 0 ? 1.35 : 1);
    beam.uniforms.uOpacity.value += (beamA - beam.uniforms.uOpacity.value) * Math.min(1, dt * 8);
    beamMesh.current!.visible = beam.uniforms.uOpacity.value > 0.01;
    ringMat.current!.opacity = ringA;
    ringMat.current!.color.copy(ringC);
    ring.current!.scale.setScalar(ringR);
    ring.current!.visible = ringA > 0.01;
    sel.current!.visible = selected || world.hover === id;
    sel.current!.rotation.z = t * 0.8;
    phoneRing.current!.visible = !n.virtual && n.status !== 'evicted';
    // crowd-quorum guardian: hollow sky ring while it holds a share, filled amber once it approves
    const qr = pendingQuorum(a);
    const isG = !!qr?.guardians.some((x) => x.id === id);
    const ok = isG && qr!.approvals.has(id);
    guard.current!.visible = isG;
    guardFill.current!.visible = ok;
    guard.current!.rotation.z = t * (ok ? 0 : 1.5);
    guardMat.current!.color.copy(ok ? COL.amber : COL.sky).multiplyScalar(ok ? 2 : 1 + 0.6 * Math.sin(t * 6));
    phoneRing.current!.rotation.z = -t * 0.5;
  });

  return (
    <group
      ref={root}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        world.hover = id;
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        if (world.hover === id) world.hover = null;
        document.body.style.cursor = '';
      }}
    >
      {/* hit target */}
      <mesh position={[0, 1, 0]} visible={false}>
        <cylinderGeometry args={[0.9, 0.9, 2.4, 8]} />
      </mesh>
      <mesh position={[0, LAMP_H / 2, 0]}>
        <cylinderGeometry args={[0.045, 0.07, LAMP_H, 6]} />
        <meshBasicMaterial color="#3a414d" />
      </mesh>
      <mesh position={[0, LAMP_H + 0.04, 0]}>
        <boxGeometry args={[0.42, 0.1, 0.24]} />
        <meshBasicMaterial ref={head} toneMapped={false} />
      </mesh>
      <mesh ref={poolMesh} rotation-x={-Math.PI / 2} position={[0, 0.02, 0]}>
        <planeGeometry args={[4.2, 4.2]} />
        <meshBasicMaterial ref={pool} map={glowTex} transparent depthWrite={false} blending={THREE.AdditiveBlending} opacity={0} toneMapped={false} />
      </mesh>
      <mesh ref={beamMesh} position={[0, LAMP_H, 0]} scale={[1, 16, 1]} material={beam} geometry={beamGeo} />
      <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 0.04, 0]}>
        <ringGeometry args={[0.85, 0.95, 48]} />
        <meshBasicMaterial ref={ringMat} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={sel} rotation-x={-Math.PI / 2} position={[0, 0.05, 0]}>
        <ringGeometry args={[1.25, 1.32, 6]} />
        <meshBasicMaterial color="#F2EEE6" transparent opacity={0.9} toneMapped={false} />
      </mesh>
      <mesh ref={guard} rotation-x={-Math.PI / 2} position={[0, 0.06, 0]}>
        <ringGeometry args={[1.9, 2.1, 64, 1, 0, Math.PI * 1.75]} />
        <meshBasicMaterial ref={guardMat} transparent opacity={0.95} toneMapped={false} />
      </mesh>
      <mesh ref={guardFill} rotation-x={-Math.PI / 2} position={[0, 0.05, 0]}>
        <circleGeometry args={[1.9, 64]} />
        <meshBasicMaterial color={C.amber} transparent opacity={0.22} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={phoneRing} rotation-x={-Math.PI / 2} position={[0, 0.05, 0]}>
        <ringGeometry args={[1.55, 1.6, 64, 1, 0, Math.PI * 1.6]} />
        <meshBasicMaterial color={C.sky} transparent opacity={0.85} toneMapped={false} />
      </mesh>
    </group>
  );
}


/* ------------------------------------------------------------------ routes (overhead radio arcs) */

const ARC_SEG = 14;
function arc(a: THREE.Vector3, b: THREE.Vector3, ay: number, by: number, out: number[], frac = 1) {
  const len = a.distanceTo(b);
  const lift = 0.6 + len * 0.16;
  let prev: THREE.Vector3 | null = null;
  const n = Math.max(1, Math.round(ARC_SEG * frac));
  for (let i = 0; i <= n; i++) {
    const s = (i / ARC_SEG);
    const p = new THREE.Vector3().lerpVectors(a, b, s);
    p.y = ay + (by - ay) * s + Math.sin(Math.PI * s) * lift;
    if (prev) out.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
    prev = p;
  }
}
export function arcPoint(a: THREE.Vector3, b: THREE.Vector3, ay: number, by: number, s: number, out: THREE.Vector3) {
  const len = a.distanceTo(b);
  const lift = 0.6 + len * 0.16;
  out.lerpVectors(a, b, s);
  out.y = ay + (by - ay) * s + Math.sin(Math.PI * s) * lift;
  return out;
}
const GATE_Y = 4.2;

function Routes({ hub, world }: { hub: Hub; world: World }) {
  const { size } = useThree();
  const live = useMemo(() => {
    const m = new LineMaterial({ color: 0xffffff, linewidth: 2, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
    return new LineSegments2(new LineSegmentsGeometry(), m);
  }, []);
  const broken = useMemo(() => {
    const m = new LineMaterial({ color: new THREE.Color(C.ember), linewidth: 2.5, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, dashed: true, dashSize: 0.4, gapSize: 0.25 });
    return new LineSegments2(new LineSegmentsGeometry(), m);
  }, []);
  const prev = useRef(new Map<number, number | 'gate'>());
  const brokenAt = useRef(0);
  const sig = useRef('');
  const tick = useRef(0);

  useFrame((_, dt) => {
    (live.material as LineMaterial).resolution.set(size.width, size.height);
    (broken.material as LineMaterial).resolution.set(size.width, size.height);
    tick.current += dt;
    const now = Date.now();
    const bySeat = new Map([...hub.nodes.values()].filter((n) => n.status === 'online').map((n) => [n.seat, n]));
    const parents = new Map<number, number | 'gate'>();
    for (const n of hub.nodes.values()) {
      const p = parentOf(hub, n, bySeat);
      if (p) parents.set(n.id, p === 'gate' ? 'gate' : p.id);
    }
    // rebuild ~15x/s (positions ease) or right away when the topology changes
    const s = [...parents].map(([k, v]) => `${k}:${v}`).join(',');
    const changed = s !== sig.current;
    if (!changed && tick.current < 0.066) {
      (broken.material as LineMaterial).opacity = Math.max(0, 1 - (now - brokenAt.current) / 2200);
      return;
    }
    tick.current = 0;
    if (changed) {
      // links that vanished: draw them dashed red and let them burn out
      const gone: number[] = [];
      for (const [k, v] of prev.current) {
        if (parents.get(k) === v) continue;
        const a = v === 'gate' ? world.gate : world.pos.get(v);
        const b = world.pos.get(k);
        if (a && b) arc(a, b, v === 'gate' ? GATE_Y : LAMP_H + 0.1, LAMP_H + 0.1, gone);
      }
      if (gone.length && sig.current) {
        broken.geometry.dispose();
        broken.geometry = new LineSegmentsGeometry().setPositions(gone);
        broken.computeLineDistances();
        brokenAt.current = now;
      }
      prev.current = parents;
      sig.current = s;
    }
    const pos: number[] = [];
    const col: number[] = [];
    const a = activeAlert(hub, now);
    for (const [k, v] of parents) {
      const b = world.pos.get(k);
      const from = v === 'gate' ? world.gate : world.pos.get(v);
      if (!b || !from) continue;
      const before = pos.length;
      arc(from, b, v === 'gate' ? GATE_Y : LAMP_H + 0.1, LAMP_H + 0.1, pos);
      const n = hub.nodes.get(k)!;
      const ack = a?.releasedAt != null ? a.acks.get(k) : undefined;
      const hot = ack != null && now < a!.deadline && now >= a!.releasedAt! + ack;
      const c = hot ? (inZone(a, n) ? COL.amber : COL.sky) : COL.sky;
      const k2 = hot ? 1.6 : 0.42;
      for (let i = before; i < pos.length; i += 3) col.push(c.r * k2, c.g * k2, c.b * k2);
    }
    live.geometry.dispose();
    live.geometry = new LineSegmentsGeometry().setPositions(pos.length ? pos : [0, -50, 0, 0, -50, 0]);
    if (pos.length) live.geometry.setColors(col);
    (broken.material as LineMaterial).opacity = Math.max(0, 1 - (now - brokenAt.current) / 2200);
  });
  return (
    <>
      <primitive object={live} />
      <primitive object={broken} />
    </>
  );
}

/* ------------------------------------------------------------------ ACK pulses running down the routes */

function Pulses({ hub, world }: { hub: Hub; world: World }) {
  const MAX = 400;
  const mesh = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => new THREE.Object3D(), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  const color = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const now = Date.now();
    const a = activeAlert(hub, now);
    let i = 0;
    if (a?.releasedAt && now < a.deadline) {
      const bySeat = new Map([...hub.nodes.values()].filter((n) => n.status === 'online').map((n) => [n.seat, n]));
      for (const [id, ms] of a.acks) {
        const n = hub.nodes.get(id);
        if (!n) continue;
        // Walk the route back to the gateway; the pulse runs the whole path in LIT_DELAY ms,
        // starting the moment this lamp's ACK reached the hub.
        const path: THREE.Vector3[] = [];
        const ys: number[] = [];
        let cur: NodeRec | 'gate' | null = n;
        let guard = 0;
        while (cur && cur !== 'gate' && guard++ < 40) {
          const p = world.pos.get(cur.id);
          if (!p) break;
          path.unshift(p);
          ys.unshift(LAMP_H + 0.1);
          cur = parentOf(hub, cur, bySeat);
        }
        if (cur !== 'gate' || !path.length) continue;
        path.unshift(world.gate);
        ys.unshift(GATE_Y);
        const t0 = a.releasedAt + ms;
        const f = (now - t0) / LIT_DELAY;
        if (f < 0 || f > 1) continue;
        const segs = path.length - 1;
        const s = f * segs;
        const k = Math.min(segs - 1, Math.floor(s));
        arcPoint(path[k], path[k + 1], ys[k], ys[k + 1], s - k, v);
        tmp.position.copy(v);
        tmp.scale.setScalar(1);
        tmp.updateMatrix();
        m.setMatrixAt(i, tmp.matrix);
        color.set(inZone(a, n) ? C.amber : C.sky).multiplyScalar(4);
        m.setColorAt(i, color);
        if (++i >= MAX) break;
      }
    }
    m.count = i;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, MAX]} frustumCulled={false}>
      <sphereGeometry args={[0.16, 12, 12]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

/* ------------------------------------------------------------------ the key spire at the gateway */

const SLAB = 0.36; // vertical spacing per epoch
const R_AHEAD = 9;

function Spire({ hub, world }: { hub: Hub; world: World }) {
  const grp = useRef<THREE.Group>(null);
  const F = useRef<THREE.InstancedMesh>(null);
  const R = useRef<THREE.InstancedMesh>(null);
  const ash = useRef<THREE.Points>(null);
  const mark = useRef<THREE.Mesh>(null);
  const markMat = useRef<THREE.MeshBasicMaterial>(null);
  const core = useRef<THREE.MeshBasicMaterial>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const c = useMemo(() => new THREE.Color(), []);
  const ashGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(60 * 3), 3));
    return g;
  }, []);
  const ashSeed = useMemo(() => Array.from({ length: 60 }, () => [Math.random() - 0.5, Math.random() - 0.5, Math.random()]), []);

  useFrame(({ clock }) => {
    const now = Date.now();
    const g = grid(hub);
    world.gate.copy(g.gate);
    if (!grp.current) return;
    grp.current.position.lerp(g.gate, 0.15);
    const frac = ((now - hub.t0) % 1000) / 1000;
    const ease = 1 - Math.pow(1 - Math.min(1, frac * 3), 3); // slabs drop in the first third of each second
    // F column: held keys F[e-10..e] stacked downward from the "now" plane; F[e-11] is being erased.
    const f = F.current!;
    for (let k = 0; k <= KEEP_EPOCHS; k++) {
      const y = 3.0 - (k + ease - 1) * SLAB * 0.62;
      const erasing = k === KEEP_EPOCHS;
      const sc = erasing ? 1 - ease : 1;
      o.position.set(-0.85, y, 0);
      o.scale.set(1.1 * sc, 1, 1.1 * sc);
      o.updateMatrix();
      f.setMatrixAt(k, o.matrix);
      const age = k / KEEP_EPOCHS;
      c.set(C.amber).multiplyScalar(erasing ? 2.5 * (1 - ease) : 1.8 - age * 1.3);
      f.setColorAt(k, c);
    }
    f.instanceMatrix.needsUpdate = true;
    if (f.instanceColor) f.instanceColor.needsUpdate = true;
    // R column: future release keys above, R[e] being disclosed at the bottom (the beacon).
    const r = R.current!;
    for (let k = 0; k < R_AHEAD; k++) {
      const y = 3.2 + (k + 1 - ease) * SLAB;
      o.position.set(0.85, y, 0);
      o.scale.set(1.1, 1, 1.1);
      o.updateMatrix();
      r.setMatrixAt(k, o.matrix);
      if (k === 0) c.set(C.sky).multiplyScalar(1 + 3 * (1 - frac));
      else c.set(C.sky).multiplyScalar(0.28 - k * 0.02);
      r.setColorAt(k, c);
    }
    r.instanceMatrix.needsUpdate = true;
    if (r.instanceColor) r.instanceColor.needsUpdate = true;
    core.current!.color.set(C.sky).multiplyScalar(0.6 + 2.2 * Math.pow(1 - frac, 4));

    // ash from the erased F key
    const pos = ashGeo.getAttribute('position') as THREE.BufferAttribute;
    ashSeed.forEach(([sx, sz, sp], i) => {
      const tt = (frac + sp) % 1;
      pos.setXYZ(i, -0.85 + sx * (0.6 + tt * 2), 3.0 - KEEP_EPOCHS * SLAB * 0.55 - tt * 2.2, sz * (0.6 + tt * 2));
    });
    pos.needsUpdate = true;
    (ash.current!.material as THREE.PointsMaterial).opacity = 0.7;

    // scheduled command marker: a bracket on R[release], sliding down to the disclosure plane
    const a = activeAlert(hub, now);
    const e = hub.epochAt(now);
    if (a && !a.releasedAt && a.releaseEpoch > e) {
      const k = a.releaseEpoch - e - 1;
      mark.current!.visible = true;
      mark.current!.position.set(0.85, 3.2 + (k + 1 - ease) * SLAB, 0);
      markMat.current!.color.set(C.amber).multiplyScalar(1.5 + Math.sin(clock.elapsedTime * 8) * 0.6);
    } else mark.current!.visible = false;
  });

  return (
    <group ref={grp}>
      {/* plinth + mast */}
      <mesh position={[0, 0.15, 0]}>
        <cylinderGeometry args={[2.6, 2.8, 0.3, 6]} />
        <meshBasicMaterial color="#161a21" />
      </mesh>
      <mesh position={[0, 0.32, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[2.45, 2.55, 6]} />
        <meshBasicMaterial color={C.sky} transparent opacity={0.6} toneMapped={false} />
      </mesh>
      <mesh position={[0, 3.6, 0]}>
        <boxGeometry args={[0.22, 7.2, 0.22]} />
        <meshBasicMaterial ref={core} toneMapped={false} />
      </mesh>
      <instancedMesh ref={F} args={[undefined, undefined, KEEP_EPOCHS + 1]} frustumCulled={false}>
        <boxGeometry args={[1, 0.08, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={R} args={[undefined, undefined, R_AHEAD]} frustumCulled={false}>
        <boxGeometry args={[1, 0.08, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <mesh ref={mark}>
        <boxGeometry args={[1.5, 0.14, 1.5]} />
        <meshBasicMaterial ref={markMat} wireframe toneMapped={false} />
      </mesh>
      <points ref={ash} geometry={ashGeo}>
        <pointsMaterial color={C.amber} size={0.08} transparent depthWrite={false} toneMapped={false} />
      </points>
      {/* the disclosure plane */}
      <mesh position={[0, 3.12, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.6, 1.66, 48]} />
        <meshBasicMaterial color={C.sky} transparent opacity={0.7} toneMapped={false} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ DOM label projection */

function Projector({ world, hub }: { world: World; hub: Hub }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const now = Date.now();
    const e = hub.epochAt(now);
    const ease = 1 - Math.pow(1 - Math.min(1, (((now - hub.t0) % 1000) / 1000) * 3), 3);
    for (const [key, el] of world.labels) {
      let p: THREE.Vector3 | null = null;
      if (key.startsWith('n:')) {
        const q = world.pos.get(Number(key.slice(2)));
        if (q) p = v.copy(q).setY(LAMP_H + 1.1);
      } else if (key === 'gate') p = v.copy(world.gate).setY(8.2);
      else if (key === 'F') p = v.copy(world.gate).add(new THREE.Vector3(-1.6, 3.0 - 5 * SLAB * 0.55, 0));
      else if (key === 'R') p = v.copy(world.gate).add(new THREE.Vector3(1.6, 3.2 + 4 * SLAB, 0));
      else if (key.startsWith('rel:')) {
        const r = Number(key.slice(4));
        p = v.copy(world.gate).add(new THREE.Vector3(1.8, 3.2 + (r - e - ease) * SLAB, 0));
      } else if (key.startsWith('heal:')) {
        const q = world.pos.get(Number(key.split(':')[1]));
        if (q) p = v.copy(q).setY(LAMP_H + 2.2);
      }
      if (!p) {
        el.style.opacity = '0';
        continue;
      }
      p.project(camera);
      const behind = p.z > 1;
      const x = (p.x * 0.5 + 0.5) * size.width;
      const y = (-p.y * 0.5 + 0.5) * size.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.style.opacity = behind ? '0' : '';
    }
  });
  return null;
}

