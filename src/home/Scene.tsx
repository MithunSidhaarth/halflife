import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, PerformanceMonitor, useGLTF, useTexture } from '@react-three/drei';
import { Bloom, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import { memo, Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import type { Story } from './story';

/*
  A wet avenue at night, looking up at the city's siren mast.
  Real assets, all CC0 from Poly Haven, self-hosted in public/hero:
    - sky + lighting: "Shanghai Bund" night HDRI (the real skyline sits at the end of the avenue)
    - surfaces: asphalt_02, concrete_pavement, concrete_tile_facade, rectangular_facade_tiles, concrete_panels (PBR)
    - props: street_lamp_01, fire_hydrant, concrete_road_barrier (Draco GLB)
  Window lighting, the mast, the key ring and the story effects stay procedural because they are the story.
*/

const AMBER = new THREE.Color('#FF9F43');
const EMBERC = new THREE.Color('#FF6B3D');
const SKY = new THREE.Color('#5CC8FF');
const RED = new THREE.Color('#FF3B3B');
const LAMP = new THREE.Color('#FFC98A');
const MAST_Z = -40;
const MAST_H = 19;
const WAVE_SPEED = 16;
const HDRI_ROT = 1.55; // turns the Pudong skyline to the end of the avenue
const DRACO = '/draco/';
const T = '/hero/tex/';
const M = '/hero/models/';

type Quality = 'high' | 'mid' | 'low';

const ENV_ROT = new THREE.Euler(0, HDRI_ROT, 0);

function Scene({ story, active = true }: { story: Story; active?: boolean }) {
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const [q, setQ] = useState<Quality>(coarse ? 'low' : 'high');
  const maxDpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, coarse ? 1 : 1.25);
  const [dpr, setDpr] = useState(maxDpr);
  // Quality only ever steps down, so effects are never torn down and rebuilt back and forth.
  const stepDown = () => {
    setDpr(1);
    setQ((x) => (x === 'high' ? 'mid' : 'low'));
  };
  return (
    <Canvas
      dpr={dpr}
      frameloop={active ? 'always' : 'never'}
      camera={{ position: [3.5, 2.6, 24], fov: 46, near: 0.5, far: 400 }}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false, depth: true }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.NoToneMapping; }}
      onPointerDown={() => story.replay()}
    >
      <PerformanceMonitor bounds={() => [40, 58]} flipflops={2} onDecline={stepDown} onFallback={() => { setDpr(1); setQ('low'); }} />
      <color attach="background" args={['#06080b']} />
      <fogExp2 attach="fog" args={['#120f12', 0.0125]} />
      <Rig />
      <Suspense fallback={null}>
        <Environment
          files="/hero/shanghai_bund_1k.hdr"
          background
          backgroundIntensity={0.42}
          environmentIntensity={0.32}
          backgroundRotation={ENV_ROT}
          environmentRotation={ENV_ROT}
        />
        <ambientLight intensity={0.03} />
        <directionalLight position={[-30, 40, 10]} intensity={0.15} color="#9fb5d6" />
        <Road />
        <Buildings />
        <Streetlights story={story} quality={q} />
        <WetReflections />
        <Props />
        <Traffic />
        <Mast story={story} />
      </Suspense>
      <KeyRing story={story} />
      <Disclosure story={story} />
      <Replay story={story} />
      <Rain count={q === 'low' ? 350 : 800} />
      <Post quality={q} />
    </Canvas>
  );
}

export default memo(Scene);

/* ---------------- post ---------------- */

function Post({ quality }: { quality: Quality }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <Bloom mipmapBlur intensity={1.05} luminanceThreshold={0.8} luminanceSmoothing={0.25} radius={0.75} levels={quality === 'low' ? 5 : 7} />
      <ToneMapping mode={ToneMappingMode.AGX} />
      {quality !== 'low' ? <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.12} /> : <></>}
      <Vignette offset={0.22} darkness={0.8} />
    </EffectComposer>
  );
}

/* ---------------- camera: slow cinematic push with pointer parallax ---------------- */

function Rig() {
  const { camera, pointer, size } = useThree();
  const look = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const portrait = size.width < size.height;
    const k = 1 - Math.exp(-dt * 1.6);
    const push = Math.sin(t * 0.05) * 4;
    const tx = (portrait ? 0.8 : 3.4) + pointer.x * 1.4 + Math.sin(t * 0.11) * 0.4;
    const ty = (portrait ? 2.2 : 2.4) + pointer.y * 0.6 + Math.sin(t * 0.17) * 0.08;
    const tz = (portrait ? 30 : 24) - push;
    camera.position.x += (tx - camera.position.x) * k;
    camera.position.y += (ty - camera.position.y) * k;
    camera.position.z += (tz - camera.position.z) * k;
    look.set(portrait ? 0 : -3, portrait ? 8 : 12, MAST_Z);
    camera.lookAt(look);
  });
  return null;
}

/* ---------------- texture helpers ---------------- */

function pbr(maps: THREE.Texture[], rx: number, ry: number, srgbFirst = true) {
  maps.forEach((t, i) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 8;
    t.colorSpace = i === 0 && srgbFirst ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
  });
}

/* ---------------- road: real wet asphalt that mirrors the lights ---------------- */

function puddleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#9a9a9a';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 10 + Math.random() * 70;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(0,0,0,0.9)');
    gr.addColorStop(0.6, 'rgba(0,0,0,0.5)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.save(); g.translate(x, y); g.scale(1, 0.4 + Math.random()); g.translate(-x, -y);
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 9);
  return t;
}

/** Paint only: lane dashes, double yellow centre line, zebra crossings each side of the plaza. */
function markingsTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 4096;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 4096);
  const pxPerM = 4096 / 140;
  const zToY = (z: number) => (z - (MAST_Z - 70)) * pxPerM; // plane runs z = -110..30
  const xToX = (x: number) => (x + 7) * (256 / 14);
  const plaza = [zToY(MAST_Z - 9.5), zToY(MAST_Z + 9.5)];
  const skipPlaza = (y0: number, y1: number) => y1 > plaza[0] && y0 < plaza[1];
  for (let y = 0; y < 4096; y += 8) {
    const y1 = y + 8;
    if (skipPlaza(y, y1)) continue;
    g.fillStyle = 'rgba(214,170,74,0.9)';
    g.fillRect(xToX(-0.12) - 1, y, 2.2, 8);
    g.fillRect(xToX(0.12) - 1, y, 2.2, 8);
  }
  g.fillStyle = 'rgba(225,228,232,0.85)';
  for (let z = -110; z < 30; z += 9) {
    const y0 = zToY(z), y1 = zToY(z + 3);
    if (skipPlaza(y0, y1)) continue;
    for (const x of [-3.5, 3.5]) g.fillRect(xToX(x) - 1.2, y0, 2.6, y1 - y0);
  }
  for (const zc of [MAST_Z + 12, MAST_Z - 12]) {
    for (let x = -6.2; x < 6.2; x += 1.1) g.fillRect(xToX(x), zToY(zc - 2), 0.55 * (256 / 14), 4 * pxPerM);
    g.fillRect(xToX(-7), zToY(zc + (zc > MAST_Z ? 2.6 : -2.9)), 256, 0.35 * pxPerM);
  }
  // wear: knock random flecks out of the paint
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.8})`; g.fillRect(Math.random() * 256, Math.random() * 4096, 1.5, 1.5); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const ROAD_NORMAL = new THREE.Vector2(0.6, 0.6);

function Road() {
  const asphalt = useTexture([T + 'asphalt_02_diff.webp', T + 'asphalt_02_nor.webp', T + 'asphalt_02_rough.webp']);
  const pave = useTexture([T + 'concrete_pavement_diff.webp', T + 'concrete_pavement_nor.webp', T + 'concrete_pavement_rough.webp']);
  const puddles = useMemo(puddleTexture, []);
  const paint = useMemo(markingsTexture, []);
  useLayoutEffect(() => { pbr(asphalt, 3.5, 35); }, [asphalt]);
  const walk = useMemo(() => {
    const ts = pave.map((t) => t.clone());
    pbr(ts, 1.5, 70);
    return ts;
  }, [pave]);
  const plaza = useMemo(() => {
    const ts = pave.map((t) => t.clone());
    pbr(ts, 6, 6);
    return ts;
  }, [pave]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -40]}>
        <planeGeometry args={[14, 140]} />
        <meshStandardMaterial
          map={asphalt[0]}
          normalMap={asphalt[1]}
          normalScale={ROAD_NORMAL}
          roughnessMap={puddles}
          roughness={0.62}
          metalness={0.35}
          color="#8f949c"
          envMapIntensity={1.1}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, -40]}>
        <planeGeometry args={[14, 140]} />
        <meshStandardMaterial map={paint} transparent roughness={0.45} metalness={0} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          {/* sidewalk slab */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[s * 8.6, 0.16, -40]}>
            <planeGeometry args={[3.2, 140]} />
            <meshStandardMaterial map={walk[0]} normalMap={walk[1]} roughnessMap={walk[2]} roughness={0.85} color="#b9b4ac" envMapIntensity={0.7} />
          </mesh>
          {/* granite kerb */}
          <mesh position={[s * 7.06, 0.08, -40]}>
            <boxGeometry args={[0.16, 0.18, 140]} />
            <meshStandardMaterial color="#6a6c70" roughness={0.45} metalness={0.1} />
          </mesh>
        </group>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, MAST_Z]}>
        <circleGeometry args={[9, 72]} />
        <meshStandardMaterial map={plaza[0]} normalMap={plaza[1]} roughnessMap={plaza[2]} color="#8e8a84" roughness={0.6} envMapIntensity={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, MAST_Z]}>
        <ringGeometry args={[8.75, 9, 96]} />
        <meshStandardMaterial color="#4a4d52" roughness={0.5} />
      </mesh>
    </group>
  );
}

/* ---------------- buildings: real facade materials with lit window grids ---------------- */

const BAY = 1.5;
const FLOOR = 3.1;
const UNIT_BAYS = 4;
const UNIT_FLOORS = 4;
const LIT_BAYS = 16;
const LIT_FLOORS = 40;

type Kind = { wall: string; tint: string; win: [number, number, number, number]; mullions: number; glassy: boolean };
// win = [x0, y0, w, h] of the opening inside one bay/floor cell (fractions)
const KINDS: Kind[] = [
  { wall: 'concrete_tile_facade', tint: '#8a8682', win: [0.08, 0.22, 0.84, 0.56], mullions: 2, glassy: false },
  { wall: 'rectangular_facade_tiles', tint: '#7a746c', win: [0.18, 0.18, 0.64, 0.62], mullions: 1, glassy: false },
  { wall: 'concrete_panels', tint: '#968e84', win: [0.14, 0.26, 0.72, 0.5], mullions: 2, glassy: false },
  { wall: 'concrete_tile_facade', tint: '#55585e', win: [0.03, 0.08, 0.94, 0.84], mullions: 3, glassy: true },
];

function useFacades() {
  const files = KINDS.map((k) => [T + `${k.wall}_diff.webp`, T + `${k.wall}_nor.webp`]).flat();
  const tex = useTexture(files);
  return useMemo(() => KINDS.map((k, i) => buildFacade(k, tex[i * 2].image as CanvasImageSource, tex[i * 2 + 1].image as CanvasImageSource, 101 + i * 37)), [tex]);
}

/** One repeat unit (4 bays x 4 floors) of base colour, normal and roughness, plus a large lit-window map. */
function buildFacade(k: Kind, diff: CanvasImageSource, nor: CanvasImageSource, seed: number) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const W = 512, H = Math.round((512 * UNIT_FLOORS * FLOOR) / (UNIT_BAYS * BAY));
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')!] as const; };
  const [bc, b] = mk(), [nc, n] = mk(), [rc, r] = mk();
  const tile = W / 2; // one texture tile ~3 m
  for (let y = 0; y < H; y += tile) for (let x = 0; x < W; x += tile) { b.drawImage(diff, x, y, tile, tile); n.drawImage(nor, x, y, tile, tile); }
  b.globalCompositeOperation = 'multiply'; b.fillStyle = k.tint; b.fillRect(0, 0, W, H); b.globalCompositeOperation = 'source-over';
  r.fillStyle = '#d8d8d8'; r.fillRect(0, 0, W, H);
  const cw = W / UNIT_BAYS, ch = H / UNIT_FLOORS;
  const [wx, wy, ww, wh] = k.win;
  for (let fy = 0; fy < UNIT_FLOORS; fy++) {
    for (let fx = 0; fx < UNIT_BAYS; fx++) {
      const x = fx * cw + wx * cw, y = fy * ch + wy * ch, w = ww * cw, h = wh * ch;
      // reveal shadow, frame, glass
      b.fillStyle = 'rgba(0,0,0,0.55)'; b.fillRect(x - 3, y - 3, w + 6, h + 6);
      b.fillStyle = '#26282c'; b.fillRect(x, y, w, h);
      b.fillStyle = '#0a0c10'; b.fillRect(x + 3, y + 3, w - 6, h - 6);
      // normal map: flat glass, bevelled frame edges
      n.fillStyle = 'rgb(128,128,255)'; n.fillRect(x, y, w, h);
      n.fillStyle = 'rgb(70,128,230)'; n.fillRect(x - 3, y, 3, h);
      n.fillStyle = 'rgb(186,128,230)'; n.fillRect(x + w, y, 3, h);
      n.fillStyle = 'rgb(128,186,230)'; n.fillRect(x, y - 3, w, 3);
      n.fillStyle = 'rgb(128,70,230)'; n.fillRect(x, y + h, w, 3);
      r.fillStyle = '#7a7a7a'; r.fillRect(x, y, w, h);
      r.fillStyle = '#101010'; r.fillRect(x + 3, y + 3, w - 6, h - 6);
      for (let m = 1; m <= k.mullions; m++) {
        const mx = x + (w * m) / (k.mullions + 1);
        b.fillStyle = '#2b2d31'; b.fillRect(mx - 1.5, y, 3, h);
        r.fillStyle = '#7a7a7a'; r.fillRect(mx - 1.5, y, 3, h);
      }
      if (k.glassy) { b.fillStyle = '#2b2d31'; b.fillRect(x, y + h * 0.66, w, 3); }
    }
    if (k.glassy) { b.fillStyle = '#303237'; b.fillRect(0, fy * ch, W, ch * 0.08); }
  }
  // lit windows: whole office floors tend to switch together
  const LW = 16 * LIT_BAYS, LH = 16 * LIT_FLOORS;
  const ec = document.createElement('canvas'); ec.width = LW; ec.height = LH;
  const e = ec.getContext('2d')!;
  e.fillStyle = '#000'; e.fillRect(0, 0, LW, LH);
  const lw = LW / LIT_BAYS, lh = LH / LIT_FLOORS;
  for (let fy = 0; fy < LIT_FLOORS; fy++) {
    const floorOn = rnd() < 0.38;
    const warmFloor = rnd() < 0.6;
    for (let fx = 0; fx < LIT_BAYS; fx++) {
      if (!(floorOn ? rnd() < 0.85 : rnd() < 0.07)) continue;
      const x = fx * lw + wx * lw + 1, y = fy * lh + wy * lh + 1, w = ww * lw - 2, h = wh * lh - 2;
      const warm = floorOn ? warmFloor : rnd() < 0.7;
      const c1 = warm ? [255, 196, 128] : [196, 222, 255];
      const kk = 0.35 + rnd() * 0.65;
      const g = e.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, `rgba(${c1[0]},${c1[1]},${c1[2]},${kk})`);
      g.addColorStop(1, `rgba(${c1[0] * 0.6},${c1[1] * 0.5},${c1[2] * 0.4},${kk * 0.5})`);
      e.fillStyle = g; e.fillRect(x, y, w, h);
      if (rnd() < 0.4) { e.fillStyle = 'rgba(0,0,0,0.6)'; e.fillRect(x, y, w, h * (0.15 + rnd() * 0.5)); }
      if (rnd() < 0.08) { e.fillStyle = 'rgba(0,0,0,0.75)'; e.fillRect(x + w * (0.2 + rnd() * 0.5), y + h * 0.4, w * 0.12, h * 0.6); }
    }
  }
  const tx = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  return { map: tx(bc, true), normalMap: tx(nc, false), roughnessMap: tx(rc, false), emissiveMap: tx(ec, true), glassy: k.glassy };
}

type B = { x: number; z: number; w: number; d: number; h: number; style: number };

const hash = (seed: number, n: number) => { const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };

function cityBlocks() {
  const out: B[] = [];
  let s = 3;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (const side of [-1, 1]) {
    let z = 14;
    while (z > -118) {
      const d = 7 + rnd() * 9;
      const near = Math.abs(z - d / 2 - MAST_Z) < 12; // open the plaza
      if (!near) {
        const w = 8 + rnd() * 8;
        const h = 12 + rnd() * 34 + (z < -50 ? 20 * rnd() : 0);
        out.push({ x: side * (10.2 + w / 2), z: z - d / 2, w, d, h, style: Math.floor(rnd() * KINDS.length) });
      }
      z -= d + 0.4;
    }
  }
  // a few tall towers set back on each side; the gap at the end stays open to the real skyline
  for (const [x, z, h] of [[-34, -70, 74], [-26, -96, 58], [30, -84, 88], [40, -60, 52], [-46, -40, 64], [48, -30, 70]] as const) {
    out.push({ x, z, w: 12, d: 12, h, style: 3 });
  }
  return out;
}

/**
 * All facades of one style in a single mesh. uv carries the wall/window detail at real scale,
 * uv1 carries the lit-window pattern (bigger repeat, random offset per building), so every
 * building of a style shares one material and one draw call.
 */
function facadeGeometry(blocks: B[], seedBase: number) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], uv1: number[] = [], idx: number[] = [];
  const unitW = UNIT_BAYS * BAY, unitH = UNIT_FLOORS * FLOOR, litW = LIT_BAYS * BAY, litH = LIT_FLOORS * FLOOR;
  blocks.forEach((b, bi) => {
    const ox = Math.floor(hash(seedBase + bi, 9) * LIT_BAYS), oy = Math.floor(hash(seedBase + bi, 10) * LIT_FLOORS); // whole bays/floors so lights sit in windows
    const hw = b.w / 2, hd = b.d / 2;
    // four walls: [corner a (x,z), corner b (x,z), normal]
    const walls: [number, number, number, number, number, number][] = [
      [-hw, hd, hw, hd, 0, 1],
      [hw, -hd, -hw, -hd, 0, -1],
      [hw, hd, hw, -hd, 1, 0],
      [-hw, -hd, -hw, hd, -1, 0],
    ];
    for (const [ax, az, bx, bz, nx, nz] of walls) {
      const len = Math.hypot(bx - ax, bz - az);
      const base = pos.length / 3;
      const corners: [number, number, number, number][] = [[ax, 0, az, 0], [bx, 0, bz, 1], [bx, b.h, bz, 1], [ax, b.h, az, 0]];
      for (const [x, y, z, t] of corners) {
        pos.push(b.x + x, y, b.z + z);
        nor.push(nx, 0, nz);
        uv.push((t * len) / unitW, y / unitH);
        uv1.push((t * len) / litW + ox / LIT_BAYS, y / litH + oy / LIT_FLOORS);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  g.setIndex(idx);
  // tangents for the normal map come from derivatives in the shader; nothing else needed
  g.computeBoundingSphere();
  return g;
}

/** Roofs, parapets, canopies and rooftop plant: plain geometry merged into one mesh. */
function massingGeometry(blocks: B[]) {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    g.deleteAttribute('uv');
    g.translate(x, y, z);
    parts.push(g);
  };
  blocks.forEach((b, i) => {
    const r = (n: number) => hash(i, n);
    add(new THREE.BoxGeometry(b.w + 0.3, 0.7, b.d + 0.3), b.x, b.h + 0.35, b.z);
    add(new THREE.BoxGeometry(b.w + 0.5, 0.22, b.d + 0.5), b.x, 4.1, b.z);
    add(new THREE.BoxGeometry(b.w + 0.12, 0.7, b.d + 0.12), b.x, 0.35, b.z); // granite plinth
    add(new THREE.BoxGeometry(b.w * 0.35, 2, b.d * 0.35), b.x + (r(3) - 0.5) * b.w * 0.4, b.h + 1.3, b.z + (r(4) - 0.5) * b.d * 0.4);
    if (r(5) > 0.5) add(new THREE.CylinderGeometry(0.8, 0.8, 2.2, 12), b.x + (r(6) - 0.5) * b.w * 0.5, b.h + 1.4, b.z + (r(7) - 0.5) * b.d * 0.5);
    if (b.h > 30) add(new THREE.CylinderGeometry(0.05, 0.09, 6, 5), b.x, b.h + 3, b.z);
  });
  return mergeGeometries(parts)!;
}

function Buildings() {
  const styles = useFacades();
  const blocks = useMemo(cityBlocks, []);
  const facades = useMemo(
    () => KINDS.map((_, k) => {
      const mine = blocks.filter((b) => b.style === k);
      const tex = styles[k];
      const mat = new THREE.MeshStandardMaterial({
        map: tex.map,
        normalMap: tex.normalMap,
        roughnessMap: tex.roughnessMap,
        emissiveMap: tex.emissiveMap,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 1.5,
        metalness: tex.glassy ? 0.4 : 0.05,
        roughness: 1,
        envMapIntensity: tex.glassy ? 1.5 : 0.8,
      });
      tex.emissiveMap.channel = 1;
      return { geo: facadeGeometry(mine, k * 1000), mat };
    }),
    [blocks, styles],
  );
  const massing = useMemo(() => massingGeometry(blocks), [blocks]);
  const beacons = useMemo(() => blocks.map((b, i) => ({ b, i })).filter(({ b }) => b.h > 30).map(({ b, i }) => ({ p: [b.x, b.h + 6.1, b.z] as const, phase: hash(i, 8) * 6 })), [blocks]);
  return (
    <group>
      {facades.map((f, i) => <mesh key={i} geometry={f.geo} material={f.mat} />)}
      <mesh geometry={massing}>
        <meshStandardMaterial color="#2c2d31" roughness={0.8} metalness={0.25} />
      </mesh>
      <AviationLights items={beacons} />
    </group>
  );
}

/** Red obstruction lights on tall roofs, one instanced draw. */
function AviationLights({ items }: { items: { p: readonly [number, number, number]; phase: number }[] }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const col = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    items.forEach((it, i) => ref.current.setMatrixAt(i, m.makeTranslation(it.p[0], it.p[1], it.p[2])));
    ref.current.instanceMatrix.needsUpdate = true;
  }, [items]);
  useFrame(({ clock }) => {
    items.forEach((it, i) => {
      const on = Math.sin(clock.elapsedTime * 2.2 + it.phase) > 0.6;
      ref.current.setColorAt(i, col.setRGB(on ? 4 : 0.25, on ? 0.25 : 0.02, on ? 0.2 : 0.02));
    });
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false}>
      <sphereGeometry args={[0.16, 8, 6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

function AviationLight({ position, phase }: { position: [number, number, number]; phase: number }) {
  const m = useRef<THREE.MeshBasicMaterial>(null!);
  useFrame(({ clock }) => {
    const on = Math.sin(clock.elapsedTime * 2.2 + phase) > 0.6;
    m.current.color.setRGB(on ? 4 : 0.25, on ? 0.25 : 0.02, on ? 0.2 : 0.02);
  });
  return (
    <mesh position={position}>
      <sphereGeometry args={[0.16, 10, 8]} />
      <meshBasicMaterial ref={m} toneMapped={false} />
    </mesh>
  );
}

/* ---------------- GLB helper: every mesh of a model, baked to its node transform ---------------- */

type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; name: string };

function useParts(url: string, filter?: (name: string) => boolean): Part[] {
  const { scene } = useGLTF(url, DRACO);
  return useMemo(() => {
    scene.updateMatrixWorld(true);
    const out: Part[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (filter && !filter(m.name + '/' + (m.parent?.name ?? ''))) return;
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      out.push({ geometry: g, material: m.material as THREE.Material, name: (m.material as THREE.Material).name || m.name });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);
}

function Instanced({ parts, matrices, override }: { parts: Part[]; matrices: THREE.Matrix4[]; override?: (p: Part) => THREE.Material | undefined }) {
  return (
    <>
      {parts.map((p, i) => (
        <InstancedPart key={i} geometry={p.geometry} material={override?.(p) ?? p.material} matrices={matrices} />
      ))}
    </>
  );
}

function InstancedPart({ geometry, material, matrices }: { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  useLayoutEffect(() => {
    matrices.forEach((m, i) => ref.current.setMatrixAt(i, m));
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [matrices]);
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} />;
}

const place = (x: number, y: number, z: number, ry = 0, s = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));

/* ---------------- streetlights: each lantern is a phone on the network ---------------- */

/** Live lantern colours, written by Streetlights each frame and read by their road reflections. */
const LAMP_COLORS: THREE.Color[] = [];

const LAMP_SCALE = 1.45;
const LAMPS: { x: number; z: number; d: number }[] = (() => {
  const out: { x: number; z: number; d: number }[] = [];
  for (let z = 12; z > -104; z -= 9) {
    if (Math.abs(z - MAST_Z) < 8) continue;
    for (const s of [-1, 1]) out.push({ x: s * 7.55, z: z + (s > 0 ? 4.5 : 0), d: Math.abs(z - MAST_Z) });
  }
  out.forEach(() => LAMP_COLORS.push(new THREE.Color()));
  return out;
})();

function Streetlights({ story, quality }: { story: Story; quality: Quality }) {
  const parts = useParts(M + 'street_lamp_01.glb');
  const bulbPart = parts.find((p) => /bulb/i.test(p.name));
  const bulbY = useMemo(() => {
    if (!bulbPart) return 3.5 * LAMP_SCALE;
    bulbPart.geometry.computeBoundingBox();
    const c = bulbPart.geometry.boundingBox!.getCenter(new THREE.Vector3());
    return c.y * LAMP_SCALE;
  }, [bulbPart]);
  const matrices = useMemo(() => LAMPS.map((l) => place(l.x, 0.16, l.z, l.x > 0 ? Math.PI : 0, LAMP_SCALE)), []);
  const bulbMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), []);
  const shaftMat = useMemo(volumetricShaft, []);
  const bulbs = useRef<THREE.InstancedMesh>(null!);
  const glows = useRef<THREE.InstancedMesh>(null!);
  const cones = useRef<THREE.InstancedMesh>(null!);
  const lights = useRef<THREE.PointLight[]>([]);
  const nLights = quality === 'high' ? 4 : 0;
  const lit = useMemo(() => LAMPS.map((l, i) => ({ l, i })).filter(({ l }) => l.z > -6).slice(0, nLights), [nLights]);
  const col = useMemo(() => new THREE.Color(), []);
  const c2 = useMemo(() => new THREE.Color(), []);
  const m = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    LAMPS.forEach((l, i) => {
      if (bulbs.current) bulbs.current.setMatrixAt(i, matrices[i]);
      m.position.set(l.x, bulbY, l.z); m.scale.setScalar(1); m.rotation.set(0, 0, 0); m.updateMatrix();
      glows.current.setMatrixAt(i, m.matrix);
      m.position.set(l.x, bulbY / 2, l.z); m.updateMatrix();
      cones.current.setMatrixAt(i, m.matrix);
    });
    if (bulbs.current) bulbs.current.instanceMatrix.needsUpdate = true;
    glows.current.instanceMatrix.needsUpdate = true;
    cones.current.instanceMatrix.needsUpdate = true;
  }, [matrices, bulbY, m]);
  const colors = LAMP_COLORS;
  useFrame(({ clock }) => {
    const since = story.sinceRelease;
    const phase = story.phase;
    const life = story.life;
    const front = since * WAVE_SPEED;
    LAMPS.forEach((l, i) => {
      let intensity: number;
      if (phase === 'live' && front >= l.d) {
        const crest = Math.max(0, 1 - (front - l.d) / 6);
        col.copy(AMBER).lerp(EMBERC, (1 - life) * 0.7).multiplyScalar(2.4 + crest * 7 + life * 1.5);
        intensity = 0.5 + crest * 0.6 + life * 0.25;
      } else if (phase === 'erased') {
        const flick = Math.sin(clock.elapsedTime * 13 + l.d) > 0.92 ? 0.4 : 1;
        col.copy(LAMP).multiplyScalar(1.6 * flick);
        intensity = 0.18 * flick;
      } else {
        col.copy(LAMP).multiplyScalar(1.8);
        intensity = 0.2;
      }
      colors[i].copy(col);
      if (bulbs.current) bulbs.current.setColorAt(i, col);
      glows.current.setColorAt(i, c2.copy(col).multiplyScalar(0.16));
      cones.current.setColorAt(i, c2.copy(col).multiplyScalar(intensity * 0.02));
    });
    lit.forEach(({ i }, k) => {
      const pl = lights.current[k];
      if (!pl) return;
      pl.color.copy(colors[i]).multiplyScalar(1 / Math.max(colors[i].r, 0.001));
      pl.intensity = 9 + colors[i].r * 3;
    });
    if (bulbs.current?.instanceColor) bulbs.current.instanceColor.needsUpdate = true;
    if (glows.current.instanceColor) glows.current.instanceColor.needsUpdate = true;
    if (cones.current.instanceColor) cones.current.instanceColor.needsUpdate = true;
  });
  return (
    <group>
      <Instanced parts={parts.filter((p) => p !== bulbPart)} matrices={matrices} />
      {bulbPart && <instancedMesh ref={bulbs} args={[bulbPart.geometry, bulbMat, LAMPS.length]} />}
      {/* soft halo around each lantern */}
      <instancedMesh ref={glows} args={[undefined, undefined, LAMPS.length]} frustumCulled={false}>
        <sphereGeometry args={[0.34, 16, 12]} />
        <meshBasicMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
      {/* light shaft through the rain */}
      <instancedMesh ref={cones} args={[undefined, undefined, LAMPS.length]} frustumCulled={false}>
        <coneGeometry args={[2.3, bulbY, 32, 1, true]} />
        <primitive object={shaftMat} attach="material" />
      </instancedMesh>
      {lit.map(({ l }, k) => (
        <pointLight
          key={k}
          ref={(el) => { if (el) lights.current[k] = el; }}
          position={[l.x, bulbY, l.z]}
          distance={14}
          decay={1.6}
          intensity={10}
          color={LAMP}
        />
      ))}
    </group>
  );
}

/** Soft light shaft: bright at the lantern, fading to the ground and towards the silhouette edges. */
function volumetricShaft() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vC;
      void main() {
        vH = uv.y;
        vC = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #endif
        mat4 im = mat4(1.0);
        #ifdef USE_INSTANCING
          im = instanceMatrix;
        #endif
        vec4 mv = modelViewMatrix * im * vec4(position, 1.0);
        vN = normalize(normalMatrix * mat3(im) * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vC;
      void main() {
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
        float fall = pow(vH, 1.6);
        gl_FragColor = vec4(vC * edge * fall * 1.6, 1.0);
      }`,
  });
}

/** Soft vertical smear: how a point light reflects in a wet road. */
function streakTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 64; x++) {
      const dx = (x - 31.5) / 32, dy = (y - 127.5) / 128;
      const v = Math.exp(-dx * dx * 7) * Math.exp(-dy * dy * 3.2) * (0.75 + 0.25 * Math.sin(y * 0.9 + x * 0.3));
      const o = (y * 64 + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(Math.max(0, Math.min(1, v)) * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Lantern reflections on the wet asphalt; cheap stand-in for a mirror pass, follows the amber wave. */
function WetReflections() {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const tex = useMemo(streakTexture, []);
  const c = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    const m = new THREE.Object3D();
    LAMPS.forEach((l, i) => {
      m.position.set(Math.sign(l.x) * 6.2, 0.02, l.z + 3.2);
      m.rotation.set(-Math.PI / 2, 0, 0);
      m.updateMatrix();
      ref.current.setMatrixAt(i, m.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, []);
  useFrame(() => {
    LAMPS.forEach((_, i) => ref.current.setColorAt(i, c.copy(LAMP_COLORS[i]).multiplyScalar(0.16)));
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, LAMPS.length]} frustumCulled={false}>
      <planeGeometry args={[1.3, 9]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </instancedMesh>
  );
}

/* ---------------- street furniture ---------------- */

function Props() {
  const hydrant = useParts(M + 'fire_hydrant.glb', (n) => !/aged/i.test(n));
  const barrier = useParts(M + 'concrete_road_barrier.glb');
  const hydrantM = useMemo(() => [place(-8.2, 0.16, 6.5, 0.4, 1.1), place(8.3, 0.16, -16, 2.2, 1.1), place(-8.1, 0.16, -63, 1, 1.1)].map((mx) => mx.multiply(new THREE.Matrix4().makeTranslation(0.3, 0, 0))), []);
  const barrierM = useMemo(() => {
    // a security cordon around the mast plaza, with gaps on the avenue axis
    const out: THREE.Matrix4[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      if (Math.abs(Math.sin(a)) > 0.93) continue;
      out.push(place(Math.cos(a) * 7.8, 0.03, MAST_Z + Math.sin(a) * 7.8, -a + Math.PI / 2, 1.5));
    }
    return out;
  }, []);
  return (
    <>
      <Instanced parts={hydrant} matrices={hydrantM} />
      <Instanced parts={barrier} matrices={barrierM} />
    </>
  );
}

/* ---------------- traffic: sedans with head- and tail-lights ---------------- */

function carGeometry() {
  const s = new THREE.Shape();
  const P: [number, number][] = [
    [-2.25, 0.32], [2.25, 0.32], [2.3, 0.62], [2.18, 0.8], [1.2, 0.92], [0.55, 1.38], [-0.85, 1.42], [-1.65, 1.0], [-2.25, 0.92],
  ];
  s.moveTo(P[0][0], P[0][1]);
  P.slice(1).forEach(([x, y]) => s.lineTo(x, y));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.55, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.1, bevelSegments: 4, curveSegments: 4 });
  g.translate(0, 0, -0.775);
  g.rotateY(Math.PI / 2); // length along -z/+z
  g.computeVertexNormals();
  return g;
}

function glassGeometry() {
  const s = new THREE.Shape();
  const P: [number, number][] = [[1.12, 0.95], [0.53, 1.33], [-0.82, 1.37], [-1.55, 1.0]];
  s.moveTo(P[0][0], P[0][1]);
  P.slice(1).forEach(([x, y]) => s.lineTo(x, y));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1.62, bevelEnabled: false });
  g.translate(0, 0.02, -0.81);
  g.rotateY(Math.PI / 2);
  return g;
}

const PAINTS = ['#0d0f13', '#1a1d22', '#2a2e35', '#3b1012', '#11223a', '#c9c7c2', '#565a60'];

function Traffic() {
  const N = 24;
  const bodies = useRef<THREE.InstancedMesh>(null!);
  const glass = useRef<THREE.InstancedMesh>(null!);
  const wheels = useRef<THREE.InstancedMesh>(null!);
  const lights = useRef<THREE.InstancedMesh>(null!);
  const glints = useRef<THREE.InstancedMesh>(null!);
  const streak = useMemo(streakTexture, []);
  const body = useMemo(carGeometry, []);
  const win = useMemo(glassGeometry, []);
  const cars = useMemo(
    () => Array.from({ length: N }, (_, i) => {
      const lane = [-5.2, -1.9, 1.9, 5.2][i % 4];
      return { lane, toward: lane < 0, z: 15 - Math.random() * 125, v: 7 + Math.random() * 6, paint: PAINTS[i % PAINTS.length] };
    }),
    [],
  );
  const m = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  useLayoutEffect(() => {
    cars.forEach((c, i) => bodies.current.setColorAt(i, col.set(c.paint)));
    if (bodies.current.instanceColor) bodies.current.instanceColor.needsUpdate = true;
  }, [cars, col]);
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    cars.forEach((c, i) => {
      c.z += (c.toward ? 1 : -1) * c.v * dt;
      if (c.z > 20) c.z = -110;
      if (c.z < -110) c.z = 20;
      const ry = c.toward ? 0 : Math.PI;
      m.position.set(c.lane, 0, c.z);
      m.rotation.set(0, ry, 0);
      m.scale.set(1, 1, 1);
      m.updateMatrix();
      bodies.current.setMatrixAt(i, m.matrix);
      glass.current.setMatrixAt(i, m.matrix);
      let w = 0;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        m.position.set(c.lane + sx * 0.8, 0.34, c.z + sz * 1.45);
        m.rotation.set(0, 0, Math.PI / 2);
        m.updateMatrix();
        wheels.current.setMatrixAt(i * 4 + w++, m.matrix);
      }
      // front pair (white) and rear pair (red) per car
      for (const end of [1, -1]) for (const s of [-1, 1]) {
        const front = end === 1;
        const zz = c.z + (c.toward ? 1 : -1) * end * 2.33;
        m.position.set(c.lane + s * 0.62, front ? 0.7 : 0.82, zz);
        m.rotation.set(0, 0, 0);
        m.scale.set(1, 1, 1);
        m.updateMatrix();
        const j = i * 4 + (end === 1 ? 0 : 2) + (s > 0 ? 1 : 0);
        lights.current.setMatrixAt(j, m.matrix);
        lights.current.setColorAt(j, front ? col.setRGB(7, 6.6, 5.6) : col.setRGB(5, 0.18, 0.12));
        // the pair facing the camera smears down the wet road towards it
        if (front === c.toward) {
          m.position.set(c.lane + s * 0.62, 0.025, zz + 2.4);
          m.rotation.set(-Math.PI / 2, 0, 0);
          m.updateMatrix();
          const k = i * 2 + (s > 0 ? 1 : 0);
          glints.current.setMatrixAt(k, m.matrix);
          glints.current.setColorAt(k, front ? col.setRGB(0.55, 0.5, 0.42) : col.setRGB(0.5, 0.03, 0.02));
        }
      }
    });
    bodies.current.instanceMatrix.needsUpdate = true;
    glass.current.instanceMatrix.needsUpdate = true;
    wheels.current.instanceMatrix.needsUpdate = true;
    lights.current.instanceMatrix.needsUpdate = true;
    if (lights.current.instanceColor) lights.current.instanceColor.needsUpdate = true;
    glints.current.instanceMatrix.needsUpdate = true;
    if (glints.current.instanceColor) glints.current.instanceColor.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={bodies} args={[body, undefined, N]} frustumCulled={false}>
        <meshStandardMaterial metalness={0.65} roughness={0.22} envMapIntensity={1.6} />
      </instancedMesh>
      <instancedMesh ref={glass} args={[win, undefined, N]} frustumCulled={false}>
        <meshStandardMaterial color="#050608" metalness={0.2} roughness={0.04} envMapIntensity={2} />
      </instancedMesh>
      <instancedMesh ref={wheels} args={[undefined, undefined, N * 4]} frustumCulled={false}>
        <cylinderGeometry args={[0.34, 0.34, 0.24, 18]} />
        <meshStandardMaterial color="#0b0b0c" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={glints} args={[undefined, undefined, N * 2]} frustumCulled={false}>
        <planeGeometry args={[0.7, 5]} />
        <meshBasicMaterial map={streak} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={lights} args={[undefined, undefined, N * 4]} frustumCulled={false}>
        <boxGeometry args={[0.36, 0.12, 0.08]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}

useGLTF.preload(M + 'street_lamp_01.glb', DRACO);
useGLTF.preload(M + 'fire_hydrant.glb', DRACO);
useGLTF.preload(M + 'concrete_road_barrier.glb', DRACO);

/* ---------------- the siren mast ---------------- */

function hornGeometry() {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    pts.push(new THREE.Vector2(0.12 + Math.pow(t, 2.6) * 0.75, t * 1.5));
  }
  const g = new THREE.LatheGeometry(pts, 28);
  g.rotateX(Math.PI / 2);
  return g;
}

function Mast({ story }: { story: Story }) {
  const head = useRef<THREE.Group>(null!);
  const beacon = useRef<THREE.Group>(null!);
  const lamp = useRef<THREE.MeshStandardMaterial>(null!);
  const glow = useRef<THREE.PointLight>(null!);
  const horn = useMemo(hornGeometry, []);
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8a8f96', metalness: 0.85, roughness: 0.32, envMapIntensity: 1.2 }), []);
  const paint = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d8d2c6', metalness: 0.3, roughness: 0.38, side: THREE.DoubleSide, envMapIntensity: 1.2 }), []);
  const off = useMemo(() => new THREE.Color('#222'), []);
  const truss = useMemo(() => {
    const parts: { p: THREE.Vector3; q: THREE.Quaternion; len: number; r: number }[] = [];
    const legs = [0, 1, 2].map((i) => (i / 3) * Math.PI * 2);
    const at = (a: number, y: number) => { const w = 1.25 - (y / MAST_H) * 0.75; return new THREE.Vector3(Math.cos(a) * w, y, Math.sin(a) * w); };
    const seg = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      const dir = b.clone().sub(a);
      const len = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      parts.push({ p: a.clone().add(b).multiplyScalar(0.5), q, len, r });
    };
    const steps = 14;
    for (const a of legs) seg(at(a, 0), at(a, MAST_H), 0.075);
    for (let i = 0; i < steps; i++) {
      const y0 = (i / steps) * MAST_H, y1 = ((i + 1) / steps) * MAST_H;
      legs.forEach((a, k) => {
        const b2 = legs[(k + 1) % 3];
        seg(at(a, y0), at(b2, y1), 0.028);
        seg(at(a, y1), at(b2, y1), 0.032);
      });
    }
    return parts;
  }, []);
  const trussGeo = useMemo(() => mergeGeometries(truss.map((t) => {
    const g = new THREE.CylinderGeometry(t.r, t.r, t.len, 6);
    g.applyQuaternion(t.q);
    g.translate(t.p.x, t.p.y, t.p.z);
    return g;
  }))!, [truss]);
  useFrame(({ clock }, dt) => {
    const live = story.phase === 'live';
    beacon.current.rotation.y += dt * (live ? 3.6 : 0.4);
    beacon.current.visible = live;
    lamp.current.emissive.copy(live ? AMBER : story.phase === 'locked' ? SKY : off);
    lamp.current.emissiveIntensity = live ? 6 + Math.sin(clock.elapsedTime * 12) * 2 : 1.2;
    glow.current.intensity = live ? 120 * (0.6 + story.life * 0.4) : 0;
    head.current.rotation.y = live ? Math.sin(clock.elapsedTime * 0.9) * 0.35 : head.current.rotation.y * 0.97;
  });
  return (
    <group position={[0, 0, MAST_Z]}>
      <mesh position={[0, 0.4, 0]}>
        <cylinderGeometry args={[2.2, 2.5, 0.8, 32]} />
        <meshStandardMaterial color="#4a4d52" roughness={0.85} />
      </mesh>
      <mesh geometry={trussGeo} material={steel} />
      <mesh position={[0, MAST_H, 0]}>
        <cylinderGeometry args={[1.4, 1.4, 0.12, 24]} />
        <meshStandardMaterial color="#3b3f46" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position={[0, MAST_H + 0.55, 0]}>
        <torusGeometry args={[1.38, 0.025, 6, 40]} />
        <meshStandardMaterial color="#d6a23a" metalness={0.4} roughness={0.5} />
      </mesh>
      <group ref={head} position={[0, MAST_H + 0.7, 0]}>
        <mesh position={[0, 0.9, 0]} material={paint}>
          <cylinderGeometry args={[0.42, 0.5, 1.9, 24]} />
        </mesh>
        {[0.35, 1.45].map((y, tier) =>
          [0, 1, 2, 3].map((k) => (
            <group key={`${tier}-${k}`} rotation={[0, (k * Math.PI) / 2 + tier * (Math.PI / 4), 0]}>
              <mesh geometry={horn} material={paint} position={[0, y, 0.35]} />
            </group>
          )),
        )}
        <mesh position={[0, 2.05, 0]}>
          <sphereGeometry args={[0.26, 24, 16]} />
          <meshStandardMaterial ref={lamp} color="#111" emissive={SKY} emissiveIntensity={1.2} toneMapped={false} />
        </mesh>
        <group ref={beacon} position={[0, 2.05, 0]}>
          {[0, Math.PI].map((r) => (
            <mesh key={r} rotation={[0, r, Math.PI / 2]} position={[Math.cos(r) * 7, 0, -Math.sin(r) * 7]}>
              <coneGeometry args={[1.6, 14, 24, 1, true]} />
              <meshBasicMaterial color={AMBER} transparent opacity={0.05} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} blending={THREE.AdditiveBlending} />
            </mesh>
          ))}
        </group>
        <pointLight ref={glow} position={[0, 2.2, 0]} color={AMBER} intensity={0} distance={45} decay={1.6} />
      </group>
      <AviationLight position={[0, MAST_H + 3.4, 0]} phase={0} />
      <MastUplights />
    </group>
  );
}

/** Floodlights in the plaza wash the mast from below so it reads against the sky. */
function MastUplights() {
  const targets = useMemo(() => [0, 1].map(() => new THREE.Object3D()), []);
  return (
    <>
      {[0, 1].map((i) => {
        const a = i * Math.PI + 0.9;
        const p: [number, number, number] = [Math.cos(a) * 4.5, 0.3, Math.sin(a) * 4.5];
        targets[i].position.set(0, MAST_H * 0.8, 0);
        return (
          <group key={i}>
            <primitive object={targets[i]} />
            <spotLight position={p} target={targets[i]} angle={0.32} penumbra={0.8} intensity={180} distance={40} decay={1.5} color={i === 0 ? '#ffd9a6' : '#cfe0ff'} />
            <mesh position={p}>
              <boxGeometry args={[0.6, 0.35, 0.6]} />
              <meshStandardMaterial color="#202328" emissive="#fff1dc" emissiveIntensity={0.6} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

/* ---------------- the key: a ring that burns down over its life ---------------- */

const SEG = 96;

function KeyRing({ story }: { story: Story }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const g = useRef<THREE.Group>(null!);
  const m = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  const dim = useMemo(() => new THREE.Color('#1a1e25'), []);
  useFrame(({ clock }) => {
    const phase = story.phase;
    const life = story.life;
    g.current.rotation.y = clock.elapsedTime * 0.2;
    g.current.position.y = MAST_H + 6 + Math.sin(clock.elapsedTime * 1.1) * 0.15;
    const lit = Math.round(life * SEG);
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      m.position.set(Math.cos(a) * 3, 0, Math.sin(a) * 3);
      m.rotation.set(0, -a, 0);
      let s = 1;
      if (phase === 'locked') { s = i % 3 ? 0.0001 : 0.8; col.copy(SKY).multiplyScalar(2); }
      else if (phase === 'live') {
        const on = i < lit;
        s = on ? 1 : 0.3;
        col.copy(on ? AMBER : dim).multiplyScalar(on ? (i === lit - 1 ? 14 : 4) : 1);
        if (on && life < 0.3) col.lerp(EMBERC, 0.6);
      } else { s = 0.3; col.copy(dim); }
      m.scale.set(1, s, s);
      m.updateMatrix();
      ref.current.setMatrixAt(i, m.matrix);
      ref.current.setColorAt(i, col);
    }
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  });
  return (
    <group ref={g} position={[0, MAST_H + 6, MAST_Z]} rotation={[0.18, 0, 0]}>
      <instancedMesh ref={ref} args={[undefined, undefined, SEG]}>
        <boxGeometry args={[0.12, 0.34, 0.08]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/* ---------------- key disclosure: a beam, then a shock ring down the avenue ---------------- */

function Disclosure({ story }: { story: Story }) {
  const beam = useRef<THREE.Mesh>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const s = story.sinceRelease;
    const k = s >= 0 && s < 1.8 ? 1 - s / 1.8 : 0;
    beam.current.visible = k > 0;
    beam.current.scale.set(0.3 + k * 1.2, 1, 0.3 + k * 1.2);
    (beam.current.material as THREE.MeshBasicMaterial).opacity = k * 0.9;
    const front = s * WAVE_SPEED;
    const live = story.phase === 'live' && front < 90;
    ring.current.visible = live;
    ring.current.scale.setScalar(Math.max(0.01, front));
    (ring.current.material as THREE.MeshBasicMaterial).opacity = live ? 0.7 * (1 - front / 90) : 0;
  });
  return (
    <>
      <mesh ref={beam} position={[0, MAST_H + 40, MAST_Z]}>
        <cylinderGeometry args={[0.25, 0.25, 80, 16, 1, true]} />
        <meshBasicMaterial color={AMBER} transparent opacity={0} depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, MAST_Z]}>
        <ringGeometry args={[0.985, 1, 128]} />
        <meshBasicMaterial color={AMBER} transparent opacity={0} depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </>
  );
}

/* ---------------- a replayed frame hits the mast and is rejected ---------------- */

function Replay({ story }: { story: Story }) {
  const bolt = useRef<THREE.Mesh>(null!);
  const trail = useRef<THREE.Mesh>(null!);
  const shield = useRef<THREE.Mesh>(null!);
  const from = useMemo(() => new THREE.Vector3(-40, 26, -10), []);
  const to = useMemo(() => new THREE.Vector3(0, MAST_H + 2, MAST_Z), []);
  const dir = useMemo(() => to.clone().sub(from).normalize(), [from, to]);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  useFrame(() => {
    const a = story.lastAttack;
    const age = a ? story.t - a.at : 99;
    const fly = Math.min(age / 0.7, 1);
    const flying = age < 0.7;
    bolt.current.visible = trail.current.visible = flying;
    if (flying) {
      bolt.current.position.lerpVectors(from, to, 1 - (1 - fly) ** 2);
      trail.current.position.copy(bolt.current.position).addScaledVector(dir, -2.5);
      trail.current.quaternion.setFromUnitVectors(up, dir);
    }
    const hit = age >= 0.7 && age < 2.4 ? 1 - (age - 0.7) / 1.7 : 0;
    shield.current.visible = hit > 0;
    shield.current.scale.setScalar(2.5 + (1 - hit) * 4);
    (shield.current.material as THREE.MeshBasicMaterial).opacity = hit * 0.6;
  });
  return (
    <>
      <mesh ref={bolt} visible={false}>
        <sphereGeometry args={[0.35, 16, 12]} />
        <meshBasicMaterial color={RED.clone().multiplyScalar(6)} toneMapped={false} />
      </mesh>
      <mesh ref={trail} visible={false}>
        <cylinderGeometry args={[0.02, 0.3, 5, 8, 1, true]} />
        <meshBasicMaterial color={RED.clone().multiplyScalar(3)} transparent opacity={0.6} toneMapped={false} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={shield} position={[0, MAST_H + 2, MAST_Z]} visible={false}>
        <icosahedronGeometry args={[1, 3]} />
        <meshBasicMaterial color={RED.clone().multiplyScalar(3)} wireframe transparent opacity={0} toneMapped={false} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </>
  );
}

/* ---------------- rain ---------------- */

function Rain({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const drops = useMemo(
    () => Array.from({ length: count }, () => ({ x: (Math.random() - 0.5) * 40, y: Math.random() * 26, z: 18 - Math.random() * 60, v: 22 + Math.random() * 10 })),
    [count],
  );
  const m = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    drops.forEach((p, i) => {
      p.y -= p.v * dt;
      p.x -= p.v * dt * 0.08;
      if (p.y < 0) { p.y = 26; p.x = (Math.random() - 0.5) * 40; }
      m.position.set(p.x, p.y, p.z);
      m.rotation.z = -0.08;
      m.updateMatrix();
      ref.current.setMatrixAt(i, m.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      <boxGeometry args={[0.012, 0.6, 0.012]} />
      <meshBasicMaterial color="#c8d6e8" transparent opacity={0.22} depthWrite={false} />
    </instancedMesh>
  );
}
