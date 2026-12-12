import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PresentationControls } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Story } from './story';

const INK = '#0B0D11';
const AMBER = new THREE.Color('#FF9F43');
const EMBERC = new THREE.Color('#FF6B3D');
const SKY = new THREE.Color('#5CC8FF');
const RED = new THREE.Color('#FF3B3B');
const DIM = new THREE.Color('#1c222c');
const WAVE_SPEED = 9; // world units per second
const TOWER_H = 6.2;

export default function Scene({ story }: { story: Story }) {
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  return (
    <Canvas
      dpr={[1, coarse ? 1.5 : 1.75]}
      camera={{ position: [15, 10, 19], fov: 32, near: 0.1, far: 120 }}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      onPointerDown={() => story.replay()}
    >
      <color attach="background" args={[INK]} />
      <fog attach="fog" args={[INK, 22, 60]} />
      <hemisphereLight args={['#6f86a6', '#07080a', 0.35]} />
      <directionalLight position={[-10, 18, 8]} intensity={0.55} color="#b9c8de" />
      <Rig />
      <PresentationControls enabled={!coarse} global snap speed={1.2} polar={[-0.05, 0.15]} azimuth={[-0.6, 0.6]}>
        <group position={[2.2, -2.2, 0]}>
          <Ground />
          <City />
          <Streetlights story={story} />
          <Tower story={story} />
          <KeyRing story={story} />
          <Beam story={story} />
          <Replay story={story} />
        </group>
      </PresentationControls>
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur intensity={1.25} luminanceThreshold={0.55} luminanceSmoothing={0.25} />
        <Vignette offset={0.22} darkness={0.8} />
      </EffectComposer>
    </Canvas>
  );
}

function Rig() {
  const { camera, pointer, size } = useThree();
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }, dt) => {
    const portrait = size.width < size.height;
    const k = 1 - Math.exp(-dt * 2);
    const a = clock.elapsedTime * 0.04 + 0.65;
    const r = portrait ? 40 : 29;
    const bx = Math.sin(a) * r + pointer.x * 2;
    const bz = Math.cos(a) * r;
    const by = (portrait ? 20 : 15) + pointer.y * 1.2;
    camera.position.x += (bx - camera.position.x) * k;
    camera.position.y += (by - camera.position.y) * k;
    camera.position.z += (bz - camera.position.z) * k;
    target.set(portrait ? 2.2 : -2.5, portrait ? -1 : -0.5, 0);
    camera.lookAt(target);
  });
  return null;
}

/* ---------------- ground: dark asphalt with a street grid ---------------- */

function Ground() {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    g.fillStyle = '#0d1015';
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = '#1b212b';
    g.lineWidth = 10;
    for (let i = 0; i <= 512; i += 64) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
    }
    g.strokeStyle = '#2a2f37';
    g.lineWidth = 1;
    g.setLineDash([6, 8]);
    for (let i = 0; i <= 512; i += 64) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 6);
    t.anisotropy = 4;
    return t;
  }, []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
      <circleGeometry args={[40, 64]} />
      <meshStandardMaterial map={tex} roughness={0.55} metalness={0.3} />
    </mesh>
  );
}

/* ---------------- city: instanced blocks with lit windows ---------------- */

function windowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 128);
  for (let y = 4; y < 128; y += 8) {
    for (let x = 4; x < 64; x += 8) {
      const r = Math.random();
      g.fillStyle = r > 0.84 ? '#ffcf8a' : r > 0.8 ? '#8fc9ff' : '#000';
      g.fillRect(x, y, 4, 4);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}

const CELL = 64 / 512 * (80 / 6); // ground texture cell size in world units ≈ 1.667

function City() {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const tex = useMemo(windowTexture, []);
  const blocks = useMemo(() => {
    const out: { x: number; z: number; w: number; d: number; h: number }[] = [];
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let gx = -11; gx <= 11; gx++) {
      for (let gz = -11; gz <= 11; gz++) {
        const cx = gx * CELL * 2 + CELL;
        const cz = gz * CELL * 2 + CELL;
        const dist = Math.hypot(cx, cz);
        if (dist < 8 || dist > 30 || rnd() < 0.35) continue;
        // low around the tower's plaza, a taller skyline at the edge
        const h = (0.35 + rnd() * 1.3) * (dist > 17 ? 1.6 + rnd() * 1.6 : 1);
        out.push({ x: cx, z: cz, w: CELL * (1.1 + rnd() * 0.5), d: CELL * (1.1 + rnd() * 0.5), h });
      }
    }
    return out;
  }, []);
  useMemo(() => {
    queueMicrotask(() => {
      if (!ref.current) return;
      const m = new THREE.Object3D();
      blocks.forEach((b, i) => {
        m.position.set(b.x, b.h / 2, b.z);
        m.scale.set(b.w, b.h, b.d);
        m.updateMatrix();
        ref.current.setMatrixAt(i, m.matrix);
      });
      ref.current.instanceMatrix.needsUpdate = true;
    });
  }, [blocks]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, blocks.length]}>
      <boxGeometry />
      <meshStandardMaterial color="#141922" roughness={0.8} metalness={0.2} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.85} />
    </instancedMesh>
  );
}

/* ---------------- streetlights = phones; the wave runs through them ---------------- */

function Streetlights({ story }: { story: Story }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const nodes = useMemo(() => {
    const out: { x: number; z: number; d: number }[] = [];
    for (let gx = -12; gx <= 12; gx++) {
      for (let gz = -12; gz <= 12; gz++) {
        // lights sit on street intersections
        const x = gx * CELL * 2;
        const z = gz * CELL * 2;
        const d = Math.hypot(x, z);
        if (d < 1.5 || d > 31) continue;
        out.push({ x, z, d });
      }
    }
    return out;
  }, []);
  const col = useMemo(() => new THREE.Color(), []);
  const m = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    const since = story.sinceRelease;
    const phase = story.phase;
    const life = story.life;
    nodes.forEach((n, i) => {
      const front = since * WAVE_SPEED;
      let s = 1;
      if (phase === 'live' && front >= n.d) {
        const edge = Math.max(0, 1 - (front - n.d) / 3); // bright crest just behind the front
        col.copy(AMBER).lerp(EMBERC, 1 - life).multiplyScalar(0.7 + edge * 3.2 + life * 0.6);
        s = 1 + edge * 1.6;
      } else if (phase === 'erased') {
        col.copy(DIM).multiplyScalar(1 + 0.4 * Math.sin(clock.elapsedTime * 2 + n.d));
      } else {
        col.copy(DIM).lerp(SKY, 0.12);
      }
      m.position.set(n.x, 0.12 + (s - 1) * 0.12, n.z);
      m.scale.setScalar(s);
      m.updateMatrix();
      mesh.setMatrixAt(i, m.matrix);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, nodes.length]}>
      <sphereGeometry args={[0.15, 10, 8]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

/* ---------------- the siren tower ---------------- */

function Tower({ story }: { story: Story }) {
  const beacon = useRef<THREE.Group>(null!);
  const lamp = useRef<THREE.MeshStandardMaterial>(null!);
  const horns = useRef<THREE.Group>(null!);
  const steel = <meshStandardMaterial color="#59616e" metalness={0.75} roughness={0.35} />;
  useFrame(({ clock }, dt) => {
    const live = story.phase === 'live';
    beacon.current.rotation.y += dt * (live ? 4.5 : 0.6);
    beacon.current.visible = live;
    lamp.current.emissive.copy(live ? AMBER : story.phase === 'locked' ? SKY : DIM);
    lamp.current.emissiveIntensity = live ? 3 + Math.sin(clock.elapsedTime * 14) : 0.8;
    horns.current.rotation.y = live ? Math.sin(clock.elapsedTime * 1.4) * 0.25 : horns.current.rotation.y * 0.95;
  });
  const legs = [[-0.55, -0.55], [0.55, -0.55], [0.55, 0.55], [-0.55, 0.55]];
  return (
    <group>
      {/* plinth */}
      <mesh position={[0, 0.15, 0]}>
        <boxGeometry args={[2.2, 0.3, 2.2]} />
        <meshStandardMaterial color="#2a303a" roughness={0.9} />
      </mesh>
      {/* tapered lattice legs */}
      {legs.map(([x, z], i) => (
        <mesh key={i} position={[x * 0.6, TOWER_H / 2, z * 0.6]} rotation={[z * 0.06, 0, -x * 0.06]}>
          <cylinderGeometry args={[0.05, 0.07, TOWER_H, 6]} />
          {steel}
        </mesh>
      ))}
      {Array.from({ length: 7 }, (_, i) => {
        const y = 0.6 + i * 0.85;
        const w = 0.8 - i * 0.05;
        return (
          <group key={i} position={[0, y, 0]}>
            {[0, 1, 2, 3].map((k) => (
              <mesh key={k} rotation={[0, (k * Math.PI) / 2, 0]} position={[Math.sin((k * Math.PI) / 2) * w * 0.82, 0, Math.cos((k * Math.PI) / 2) * w * 0.82]}>
                <boxGeometry args={[w * 1.64, 0.035, 0.035]} />
                {steel}
              </mesh>
            ))}
          </group>
        );
      })}
      {/* siren head */}
      <group ref={horns} position={[0, TOWER_H + 0.2, 0]}>
        <mesh>
          <cylinderGeometry args={[0.32, 0.38, 0.5, 12]} />
          <meshStandardMaterial color="#d9d3c7" roughness={0.5} />
        </mesh>
        {[0, 1, 2, 3].map((k) => (
          <mesh key={k} rotation={[0, (k * Math.PI) / 2, 0]}>
            <group position={[0, 0.02, 0.55]} rotation={[Math.PI / 2, 0, 0]}>
              <mesh>
                <cylinderGeometry args={[0.28, 0.08, 0.6, 14, 1, true]} />
                <meshStandardMaterial color="#c9c2b4" roughness={0.45} side={THREE.DoubleSide} />
              </mesh>
            </group>
          </mesh>
        ))}
        <mesh position={[0, 0.42, 0]}>
          <sphereGeometry args={[0.16, 16, 12]} />
          <meshStandardMaterial ref={lamp} color="#111" emissive={SKY} emissiveIntensity={1} toneMapped={false} />
        </mesh>
        {/* rotating beacon blades */}
        <group ref={beacon} position={[0, 0.42, 0]}>
          {[0, Math.PI].map((r) => (
            <mesh key={r} rotation={[0, r, Math.PI / 2]} position={[Math.cos(r) * 3.6, 0, -Math.sin(r) * 3.6]}>
              <coneGeometry args={[0.9, 7, 20, 1, true]} />
              <meshBasicMaterial color={AMBER} transparent opacity={0.045} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} blending={THREE.AdditiveBlending} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

/* ---------------- the key: a ring that decays over its 10 s life ---------------- */

const SEG = 72;

function KeyRing({ story }: { story: Story }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const g = useRef<THREE.Group>(null!);
  const m = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const phase = story.phase;
    const life = story.life;
    g.current.rotation.y = clock.elapsedTime * 0.25;
    g.current.position.y = TOWER_H + 2 + Math.sin(clock.elapsedTime * 1.2) * 0.12;
    const lit = Math.round(life * SEG);
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      m.position.set(Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6);
      m.rotation.set(0, -a, 0);
      let s = 1;
      if (phase === 'locked') {
        // not yet disclosed: a dashed cold outline
        s = i % 2 ? 0.0001 : 0.7;
        col.copy(SKY).multiplyScalar(0.9);
      } else if (phase === 'live') {
        const on = i < lit;
        s = on ? 1 : 0.35;
        col.copy(on ? AMBER : DIM).multiplyScalar(on ? (i === lit - 1 ? 6 : 2.2) : 1);
        if (on && life < 0.3) col.lerp(EMBERC, 0.6);
      } else {
        s = 0.35;
        col.copy(DIM);
      }
      m.scale.set(1, s, s);
      m.updateMatrix();
      ref.current.setMatrixAt(i, m.matrix);
      ref.current.setColorAt(i, col);
    }
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  });
  return (
    <group ref={g} position={[0, TOWER_H + 2, 0]} rotation={[0.12, 0, 0]}>
      <instancedMesh ref={ref} args={[undefined, undefined, SEG]}>
        <boxGeometry args={[0.11, 0.22, 0.08]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/* ---------------- disclosure beam from the sky ---------------- */

function Beam({ story }: { story: Story }) {
  const ref = useRef<THREE.Mesh>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const s = story.sinceRelease;
    const k = s >= 0 && s < 1.6 ? 1 - s / 1.6 : 0;
    (ref.current.material as THREE.MeshBasicMaterial).opacity = k * 0.8;
    ref.current.visible = k > 0;
    ref.current.scale.set(0.4 + k, 1, 0.4 + k);
    // shock ring on the ground following the wave front
    const front = s * WAVE_SPEED;
    const live = story.phase === 'live' && front < 34;
    ring.current.visible = live;
    ring.current.scale.setScalar(Math.max(0.01, front));
    (ring.current.material as THREE.MeshBasicMaterial).opacity = live ? 0.55 * (1 - front / 34) : 0;
  });
  return (
    <>
      <mesh ref={ref} position={[0, TOWER_H + 14, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 28, 12, 1, true]} />
        <meshBasicMaterial color={AMBER} transparent opacity={0} depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[0.97, 1, 96]} />
        <meshBasicMaterial color={AMBER} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}

/* ---------------- a replayed frame hits the tower and bounces off ---------------- */

function Replay({ story }: { story: Story }) {
  const bolt = useRef<THREE.Mesh>(null!);
  const shield = useRef<THREE.Mesh>(null!);
  const from = useMemo(() => new THREE.Vector3(-22, 7, 12), []);
  const to = useMemo(() => new THREE.Vector3(0, TOWER_H + 0.4, 0), []);
  useFrame(() => {
    const a = story.lastAttack;
    const age = a ? story.t - a.at : 99;
    const fly = Math.min(age / 0.7, 1);
    bolt.current.visible = age < 0.7;
    if (bolt.current.visible) bolt.current.position.lerpVectors(from, to, 1 - (1 - fly) ** 2);
    const hit = age >= 0.7 && age < 2.2 ? 1 - (age - 0.7) / 1.5 : 0;
    shield.current.visible = hit > 0;
    shield.current.scale.setScalar(1.2 + (1 - hit) * 1.8);
    (shield.current.material as THREE.MeshBasicMaterial).opacity = hit * 0.55;
  });
  return (
    <>
      <mesh ref={bolt} visible={false}>
        <sphereGeometry args={[0.22, 12, 10]} />
        <meshBasicMaterial color={RED} toneMapped={false} />
      </mesh>
      <mesh ref={shield} position={[0, TOWER_H + 0.4, 0]} visible={false}>
        <icosahedronGeometry args={[1, 2]} />
        <meshBasicMaterial color={RED} wireframe transparent opacity={0} toneMapped={false} depthWrite={false} />
      </mesh>
    </>
  );
}


