import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, MeshReflectorMaterial, PerformanceMonitor } from '@react-three/drei';
import { Bloom, ChromaticAberration, DepthOfField, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import nightHdr from '@pmndrs/assets/hdri/night.exr';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Story } from './story';

/*
  A wet avenue at night, looking up at the city's siren mast.
  Geometry is procedural so it ships with the bundle; the night HDRI comes from @pmndrs/assets (CC0).
*/

const AMBER = new THREE.Color('#FF9F43');
const EMBERC = new THREE.Color('#FF6B3D');
const SKY = new THREE.Color('#5CC8FF');
const RED = new THREE.Color('#FF3B3B');
const LAMP = new THREE.Color('#FFD9A6');
const MAST_Z = -40;
const MAST_H = 19;
const WAVE_SPEED = 16;

type Quality = 'high' | 'mid' | 'low';

export default function Scene({ story }: { story: Story }) {
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const [q, setQ] = useState<Quality>(coarse ? 'low' : 'high');
  const [dpr, setDpr] = useState(coarse ? 1.25 : 1.5);
  return (
    <Canvas
      dpr={dpr}
      camera={{ position: [3.5, 2.6, 24], fov: 46, near: 0.1, far: 260 }}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.NoToneMapping; }}
      onPointerDown={() => story.replay()}
    >
      <PerformanceMonitor
        onDecline={() => { setDpr(1); setQ((x) => (x === 'high' ? 'mid' : 'low')); }}
        onIncline={() => setDpr((d) => Math.min(d + 0.25, coarse ? 1.5 : 1.75))}
      />
      <color attach="background" args={['#06080b']} />
      <fogExp2 attach="fog" args={['#0b0f16', 0.017]} />
      <Environment files={nightHdr} environmentIntensity={0.35} />
      <ambientLight intensity={0.05} />
      <directionalLight position={[-30, 40, 10]} intensity={0.25} color="#9fb5d6" />
      <Sky />
      <Rig />
      <Road quality={q} />
      <Buildings />
      <Streetlights story={story} />
      <Traffic />
      <Mast story={story} />
      <KeyRing story={story} />
      <Disclosure story={story} />
      <Replay story={story} />
      <Rain count={q === 'low' ? 500 : 1400} />
      <Post quality={q} />
    </Canvas>
  );
}

/* ---------------- post ---------------- */

function Post({ quality }: { quality: Quality }) {
  if (quality === 'low') {
    return (
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur intensity={1.1} luminanceThreshold={0.7} luminanceSmoothing={0.2} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Vignette offset={0.25} darkness={0.8} />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={0}>
      <N8AO aoRadius={2.5} intensity={2.2} distanceFalloff={1} quality={quality === 'high' ? 'medium' : 'performance'} halfRes />
      {quality === 'high' ? <DepthOfField target={[0, 14, MAST_Z]} focalLength={0.12} bokehScale={1.6} height={480} /> : <></>}
      <Bloom mipmapBlur intensity={1.25} luminanceThreshold={0.72} luminanceSmoothing={0.25} radius={0.8} />
      <ChromaticAberration offset={new THREE.Vector2(0.0006, 0.0004)} radialModulation modulationOffset={0.4} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.16} />
      <Vignette offset={0.22} darkness={0.85} />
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
    const ty = (portrait ? 2.2 : 2.6) + pointer.y * 0.7 + Math.sin(t * 0.17) * 0.08;
    const tz = (portrait ? 30 : 24) - push;
    camera.position.x += (tx - camera.position.x) * k;
    camera.position.y += (ty - camera.position.y) * k;
    camera.position.z += (tz - camera.position.z) * k;
    look.set(portrait ? 0 : -3, portrait ? 8 : 12.5, MAST_Z);
    camera.lookAt(look);
  });
  return null;
}

/* ---------------- sky: city-glow gradient dome ---------------- */

function Sky() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `varying vec3 vP;
          void main(){
            float h = clamp(vP.y, -0.1, 1.0);
            vec3 top = vec3(0.012,0.016,0.024);
            vec3 hor = vec3(0.10,0.075,0.07);
            vec3 c = mix(hor, top, smoothstep(0.0, 0.45, h));
            c += vec3(0.05,0.03,0.02) * exp(-abs(h) * 14.0);
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    [],
  );
  return (
    <mesh material={mat} scale={220}>
      <sphereGeometry args={[1, 32, 16]} />
    </mesh>
  );
}

/* ---------------- road: wet asphalt that mirrors the lights ---------------- */

function puddleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7a7a7a';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 8 + Math.random() * 60;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 9000; i++) {
    const v = 90 + Math.random() * 120;
    g.fillStyle = `rgba(${v},${v},${v},0.25)`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 14);
  return t;
}

function markingsTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#121418';
  g.fillRect(0, 0, 256, 1024);
  g.fillStyle = '#c9a24a';
  g.fillRect(124, 0, 3, 1024); g.fillRect(130, 0, 3, 1024);
  g.fillStyle = '#9da3ab';
  for (let y = 0; y < 1024; y += 64) { g.fillRect(62, y, 3, 34); g.fillRect(190, y, 3, 34); }
  for (let i = 0; i < 14000; i++) {
    const v = 20 + Math.random() * 40;
    g.fillStyle = `rgb(${v},${v},${v + 4})`;
    g.fillRect(Math.random() * 256, Math.random() * 1024, 1, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 6);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function Road({ quality }: { quality: Quality }) {
  const rough = useMemo(puddleTexture, []);
  const map = useMemo(markingsTexture, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -40]}>
        <planeGeometry args={[14, 140]} />
        <MeshReflectorMaterial
          map={map}
          roughnessMap={rough}
          blur={[400, 120]}
          resolution={quality === 'high' ? 1024 : 512}
          mixBlur={6}
          mixStrength={28}
          mixContrast={1.2}
          roughness={0.75}
          depthScale={1.1}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.3}
          color="#8a8f98"
          metalness={0.75}
          mirror={0.85}
        />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 8.5, 0.09, -40]}>
            <boxGeometry args={[3, 0.18, 140]} />
            <meshStandardMaterial color="#2b2e33" roughness={0.75} metalness={0.05} envMapIntensity={0.6} />
          </mesh>
          <mesh position={[s * 7.05, 0.1, -40]}>
            <boxGeometry args={[0.12, 0.2, 140]} />
            <meshStandardMaterial color="#585c63" roughness={0.6} />
          </mesh>
        </group>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, MAST_Z]}>
        <circleGeometry args={[9, 64]} />
        <meshStandardMaterial color="#1d2025" roughness={0.35} metalness={0.4} envMapIntensity={0.8} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, MAST_Z]}>
        <ringGeometry args={[8.7, 9, 96]} />
        <meshStandardMaterial color="#3a3e45" roughness={0.5} />
      </mesh>
    </group>
  );
}

/* ---------------- buildings: facades with real window grids ---------------- */

function facade(seed: number, warm: number) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const W = 256, H = 512;
  const cols = 6 + Math.floor(rnd() * 4);
  const rows = 14 + Math.floor(rnd() * 10);
  const base = document.createElement('canvas'); base.width = W; base.height = H;
  const emi = document.createElement('canvas'); emi.width = W; emi.height = H;
  const rgh = document.createElement('canvas'); rgh.width = W; rgh.height = H;
  const b = base.getContext('2d')!, e = emi.getContext('2d')!, r = rgh.getContext('2d')!;
  const tone = 30 + rnd() * 35;
  b.fillStyle = `rgb(${tone + 6},${tone + 4},${tone})`; b.fillRect(0, 0, W, H);
  for (let i = 0; i < 2500; i++) { const v = tone + (rnd() - 0.5) * 22; b.fillStyle = `rgba(${v},${v},${v},0.5)`; b.fillRect(rnd() * W, rnd() * H, 2, 2); }
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  r.fillStyle = '#d0d0d0'; r.fillRect(0, 0, W, H);
  const cw = W / cols, rh = H / rows;
  for (let y = 0; y < rows; y++) {
    const floorOn = rnd() < 0.42; // offices: whole floors on or off together
    for (let x = 0; x < cols; x++) {
      const px = x * cw + cw * 0.14, py = y * rh + rh * 0.18, pw = cw * 0.72, ph = rh * 0.62;
      b.fillStyle = '#0b0d11'; b.fillRect(px, py, pw, ph);
      b.fillStyle = `rgb(${tone + 22},${tone + 20},${tone + 18})`; b.fillRect(px, py + ph, pw, 2);
      r.fillStyle = '#141414'; r.fillRect(px, py, pw, ph);
      const on = floorOn ? rnd() < 0.8 : rnd() < 0.1;
      if (on) {
        const warmW = rnd() < warm;
        const g = e.createLinearGradient(px, py, px, py + ph);
        const c1 = warmW ? [255, 206, 140] : [170, 205, 255];
        const k = 0.45 + rnd() * 0.55;
        g.addColorStop(0, `rgba(${c1[0]},${c1[1]},${c1[2]},${k})`);
        g.addColorStop(1, `rgba(${c1[0] * 0.7},${c1[1] * 0.6},${c1[2] * 0.5},${k * 0.55})`);
        e.fillStyle = g; e.fillRect(px, py, pw, ph);
        if (rnd() < 0.35) { e.fillStyle = 'rgba(0,0,0,0.55)'; e.fillRect(px, py, pw, ph * (0.2 + rnd() * 0.6)); }
        if (rnd() < 0.06) { e.fillStyle = 'rgba(0,0,0,0.7)'; e.fillRect(px + pw * 0.4, py + ph * 0.35, pw * 0.16, ph * 0.65); }
      }
    }
  }
  const mk = (cv: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(cv);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: mk(base, true), emissiveMap: mk(emi, true), roughnessMap: mk(rgh, false), rows, cols };
}

type B = { x: number; z: number; w: number; d: number; h: number; style: number };

function Buildings() {
  const styles = useMemo(() => Array.from({ length: 6 }, (_, i) => facade(11 + i * 97, i % 3 === 0 ? 0.35 : 0.85)), []);
  const blocks = useMemo(() => {
    const out: B[] = [];
    let s = 3;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (const side of [-1, 1]) {
      let z = 14;
      while (z > -110) {
        const d = 7 + rnd() * 9;
        const near = Math.abs(z - d / 2 - MAST_Z) < 12; // open the plaza
        if (!near) {
          const w = 8 + rnd() * 8;
          const h = 10 + rnd() * 34 + (z < -50 ? 18 * rnd() : 0);
          out.push({ x: side * (10 + w / 2), z: z - d / 2, w, d, h, style: Math.floor(rnd() * 6) });
        }
        z -= d + 0.6;
      }
    }
    for (let i = 0; i < 14; i++) {
      const w = 7 + rnd() * 9;
      out.push({ x: -50 + i * 8 + rnd() * 3, z: -78 - rnd() * 20, w, d: 8 + rnd() * 6, h: 24 + rnd() * 50, style: Math.floor(rnd() * 6) });
    }
    return out;
  }, []);
  return (
    <group>
      {blocks.map((b, i) => (
        <Building key={i} b={b} tex={styles[b.style]} seed={i} />
      ))}
    </group>
  );
}

function Building({ b, tex, seed }: { b: B; tex: ReturnType<typeof facade>; seed: number }) {
  // Map the facade so windows keep a believable size on any block.
  const mats = useMemo(() => {
    const floorH = 2.9;
    const bayW = 1.5;
    const mk = (u: number, v: number) => {
      const set = (t: THREE.Texture) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(u, v); c.needsUpdate = true; return c; };
      return new THREE.MeshStandardMaterial({
        map: set(tex.map),
        emissiveMap: set(tex.emissiveMap),
        roughnessMap: set(tex.roughnessMap),
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 1.6,
        metalness: 0.35,
        roughness: 1,
        envMapIntensity: 0.9,
      });
    };
    const v = b.h / (floorH * tex.rows);
    const side = mk(b.d / (bayW * tex.cols), v);
    const front = mk(b.w / (bayW * tex.cols), v);
    const roof = new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.9 });
    return [side, side, roof, roof, front, front];
  }, [b, tex]);
  const r = (n: number) => { const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
  return (
    <group position={[b.x, 0, b.z]}>
      <mesh position={[0, b.h / 2, 0]} material={mats}>
        <boxGeometry args={[b.w, b.h, b.d]} />
      </mesh>
      <mesh position={[0, b.h + 0.15, 0]}>
        <boxGeometry args={[b.w + 0.4, 0.3, b.d + 0.4]} />
        <meshStandardMaterial color="#2a2d33" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.6, 0]}>
        <boxGeometry args={[b.w + 0.05, 3.2, b.d + 0.05]} />
        <meshStandardMaterial color="#0d0f12" emissive={r(1) > 0.5 ? '#ffb46b' : '#8fd0ff'} emissiveIntensity={r(2) > 0.55 ? 0.35 : 0.04} roughness={0.2} metalness={0.6} />
      </mesh>
      <mesh position={[(r(3) - 0.5) * b.w * 0.4, b.h + 1.1, (r(4) - 0.5) * b.d * 0.4]}>
        <boxGeometry args={[b.w * 0.35, 2, b.d * 0.35]} />
        <meshStandardMaterial color="#22252b" roughness={0.8} />
      </mesh>
      {r(5) > 0.5 && (
        <mesh position={[(r(6) - 0.5) * b.w * 0.5, b.h + 1.2, (r(7) - 0.5) * b.d * 0.5]}>
          <cylinderGeometry args={[0.8, 0.8, 2.2, 14]} />
          <meshStandardMaterial color="#3a3229" roughness={0.85} />
        </mesh>
      )}
      {b.h > 30 && (
        <group position={[0, b.h, 0]}>
          <mesh position={[0, 3, 0]}>
            <cylinderGeometry args={[0.05, 0.09, 6, 6]} />
            <meshStandardMaterial color="#555" metalness={0.8} roughness={0.4} />
          </mesh>
          <AviationLight position={[0, 6.1, 0]} phase={r(8) * 6} />
        </group>
      )}
    </group>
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

/* ---------------- streetlights: each is a phone on the network ---------------- */

const LAMPS: { x: number; z: number; d: number }[] = (() => {
  const out: { x: number; z: number; d: number }[] = [];
  for (let z = 12; z > -100; z -= 9) {
    if (Math.abs(z - MAST_Z) < 8) continue;
    for (const s of [-1, 1]) out.push({ x: s * 7.6, z: z + (s > 0 ? 4.5 : 0), d: Math.abs(z - MAST_Z) });
  }
  return out;
})();

function Streetlights({ story }: { story: Story }) {
  const heads = useRef<THREE.InstancedMesh>(null!);
  const cones = useRef<THREE.InstancedMesh>(null!);
  const col = useMemo(() => new THREE.Color(), []);
  const c2 = useMemo(() => new THREE.Color(), []);
  const m = useMemo(() => new THREE.Object3D(), []);
  const pole = useMemo(() => new THREE.CylinderGeometry(0.07, 0.11, 7, 8), []);
  const arm = useMemo(() => new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), []);
  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3b3f46', metalness: 0.8, roughness: 0.35 }), []);
  useFrame(({ clock }) => {
    const since = story.sinceRelease;
    const phase = story.phase;
    const life = story.life;
    const front = since * WAVE_SPEED;
    LAMPS.forEach((l, i) => {
      const sx = l.x > 0 ? -1 : 1;
      m.position.set(l.x + sx * 1.3, 6.85, l.z);
      m.scale.set(1, 1, 1);
      m.updateMatrix();
      heads.current.setMatrixAt(i, m.matrix);
      let intensity: number;
      if (phase === 'live' && front >= l.d) {
        const crest = Math.max(0, 1 - (front - l.d) / 6);
        col.copy(AMBER).lerp(EMBERC, (1 - life) * 0.7).multiplyScalar(2.2 + crest * 7 + life * 1.5);
        intensity = 0.5 + crest * 0.6 + life * 0.25;
      } else if (phase === 'erased') {
        const flick = Math.sin(clock.elapsedTime * 13 + l.d) > 0.92 ? 0.4 : 1;
        col.copy(LAMP).multiplyScalar(1.4 * flick);
        intensity = 0.18 * flick;
      } else {
        col.copy(LAMP).multiplyScalar(1.6);
        intensity = 0.2;
      }
      heads.current.setColorAt(i, col);
      m.position.set(l.x + sx * 1.3, 3.4, l.z);
      m.updateMatrix();
      cones.current.setMatrixAt(i, m.matrix);
      cones.current.setColorAt(i, c2.copy(col).multiplyScalar(intensity * 0.028));
    });
    heads.current.instanceMatrix.needsUpdate = true;
    cones.current.instanceMatrix.needsUpdate = true;
    if (heads.current.instanceColor) heads.current.instanceColor.needsUpdate = true;
    if (cones.current.instanceColor) cones.current.instanceColor.needsUpdate = true;
  });
  return (
    <group>
      {LAMPS.map((l, i) => {
        const sx = l.x > 0 ? -1 : 1;
        return (
          <group key={i} position={[l.x, 0, l.z]}>
            <mesh geometry={pole} material={metal} position={[0, 3.5, 0]} />
            <mesh geometry={arm} material={metal} position={[sx * 0.65, 6.95, 0]} rotation={[0, 0, Math.PI / 2]} />
          </group>
        );
      })}
      <instancedMesh ref={heads} args={[undefined, undefined, LAMPS.length]}>
        <boxGeometry args={[0.9, 0.12, 0.38]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={cones} args={[undefined, undefined, LAMPS.length]} frustumCulled={false}>
        <coneGeometry args={[2.3, 6.9, 24, 1, true]} />
        <meshBasicMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/* ---------------- traffic: head- and tail-light streaks ---------------- */

function Traffic() {
  const N = 26;
  const bodies = useRef<THREE.InstancedMesh>(null!);
  const lights = useRef<THREE.InstancedMesh>(null!);
  const cars = useMemo(
    () => Array.from({ length: N }, (_, i) => {
      const lane = [-5.2, -1.9, 1.9, 5.2][i % 4];
      return { lane, toward: lane < 0, z: 15 - Math.random() * 120, v: 7 + Math.random() * 6 };
    }),
    [],
  );
  const m = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    cars.forEach((c, i) => {
      c.z += (c.toward ? 1 : -1) * c.v * dt;
      if (c.z > 18) c.z = -105;
      if (c.z < -105) c.z = 18;
      m.position.set(c.lane, 0.55, c.z);
      m.scale.set(1, 1, 1);
      m.updateMatrix();
      bodies.current.setMatrixAt(i, m.matrix);
      for (const s of [-1, 1]) {
        m.position.set(c.lane + s * 0.68, 0.62, c.z + (c.toward ? 2.05 : -2.05));
        m.scale.set(1, 1, c.toward ? 1 : 1.6);
        m.updateMatrix();
        const j = i * 2 + (s > 0 ? 1 : 0);
        lights.current.setMatrixAt(j, m.matrix);
        lights.current.setColorAt(j, c.toward ? col.setRGB(6, 5.6, 4.8) : col.setRGB(4.5, 0.15, 0.1));
      }
    });
    bodies.current.instanceMatrix.needsUpdate = true;
    lights.current.instanceMatrix.needsUpdate = true;
    if (lights.current.instanceColor) lights.current.instanceColor.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={bodies} args={[undefined, undefined, N]}>
        <boxGeometry args={[1.85, 1.0, 4.2]} />
        <meshStandardMaterial color="#14171c" metalness={0.8} roughness={0.25} envMapIntensity={1.4} />
      </instancedMesh>
      <instancedMesh ref={lights} args={[undefined, undefined, N * 2]}>
        <boxGeometry args={[0.32, 0.14, 0.12]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}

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
      {truss.map((t, i) => (
        <mesh key={i} position={t.p} quaternion={t.q} material={steel}>
          <cylinderGeometry args={[t.r, t.r, t.len, 6]} />
        </mesh>
      ))}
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
  const targets = useMemo(() => [0, 1, 2].map(() => new THREE.Object3D()), []);
  return (
    <>
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        const p: [number, number, number] = [Math.cos(a) * 4.5, 0.3, Math.sin(a) * 4.5];
        targets[i].position.set(0, MAST_H * 0.8, 0);
        return (
          <group key={i}>
            <primitive object={targets[i]} />
            <spotLight position={p} target={targets[i]} angle={0.32} penumbra={0.8} intensity={260} distance={40} decay={1.5} color={i === 0 ? '#ffd9a6' : '#cfe0ff'} />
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
