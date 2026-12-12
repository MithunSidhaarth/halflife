import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PresentationControls, RoundedBox, Sparkles } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { MSGS, type HeroBus } from './bus';

const INK = '#0F1115';
const AMBER = '#FF9F43';
const SKY = '#5CC8FF';
const CONCRETE = '#3a414d';
const STEEL = '#59616e';
const ANTENNA_TOP = new THREE.Vector3(0, 3.55, 0.15);

/* ------------------------------------------------------------------ */
/* Canvas shell                                                        */
/* ------------------------------------------------------------------ */

export default function Scene({ bus }: { bus: HeroBus }) {
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const tip = useRef<HTMLDivElement>(null);
  return (
    <div className="absolute inset-0">
    <Canvas
      dpr={[1, coarse ? 1.5 : 2]}
      camera={{ position: [8, 4.2, 15], fov: 32, near: 0.1, far: 80 }}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      onPointerDown={() => bus.open()}
    >
      <color attach="background" args={[INK]} />
      <fog attach="fog" args={[INK, 14, 34]} />
      <Lights bus={bus} />
      <CameraRig />
      <PresentationControls
        enabled={!coarse}
        global
        snap
        speed={1.4}
        zoom={1}
        rotation={[0, -0.25, 0]}
        polar={[-0.08, 0.18]}
        azimuth={[-0.7, 0.55]}
      >
        <group position={[0, -0.6, 0]}>
          <River bus={bus} />
          <Bridge />
          <Sensor bus={bus} tip={tip} />
          <Fuses bus={bus} labels={labels} />
          <SignalRings bus={bus} />
          <Packets bus={bus} />
        </group>
      </PresentationControls>
      <Rain count={coarse ? 350 : 900} />
      <Sparkles count={40} scale={[18, 6, 10]} position={[0, 2, -2]} size={2} speed={0.25} color={SKY} opacity={0.35} />
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur intensity={1.15} luminanceThreshold={0.62} luminanceSmoothing={0.2} />
        <Vignette offset={0.25} darkness={0.75} />
      </EffectComposer>
    </Canvas>
      {MSGS.map((m, i) => (
        <div
          key={m.id}
          ref={(el) => { labels.current[i] = el; }}
          className="pointer-events-none absolute left-0 top-0 whitespace-nowrap font-mono text-[10px] tracking-wide text-soft transition-opacity duration-300 will-change-transform"
        />
      ))}
      <div ref={tip} className="pointer-events-none absolute left-0 top-0 whitespace-nowrap rounded-md border border-line bg-ink/90 px-2.5 py-1.5 font-mono text-[10px] text-soft opacity-0 backdrop-blur transition-opacity">
        <span className="text-paper">BRG-04</span> river-level sensor · tap anywhere to open a window
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function CameraRig() {
  const { camera, pointer, size } = useThree();
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 2.2);
    const portrait = size.width < size.height;
    // Portrait phones: pull back and frame the sensor in the top half.
    const bx = portrait ? 9 : 8, by = portrait ? 3.4 : 4.2, bz = portrait ? 24 : 15;
    target.set(portrait ? 0.6 : -2.2, portrait ? -2.6 : -0.4, 0);
    camera.position.x += (bx + pointer.x * 1.6 - camera.position.x) * k;
    camera.position.y += (by + pointer.y * 0.9 - camera.position.y) * k;
    camera.position.z += (bz - camera.position.z) * k;
    camera.lookAt(target);
  });
  return null;
}

function Lights({ bus }: { bus: HeroBus }) {
  const sky = useRef<THREE.PointLight>(null!);
  useFrame(() => {
    const target = bus.state.open ? 26 : 0;
    sky.current.intensity += (target - sky.current.intensity) * 0.08;
  });
  return (
    <>
      <hemisphereLight args={['#8fa6c4', '#0b0d10', 0.55]} />
      <directionalLight position={[-6, 9, 6]} intensity={1.1} color="#cfd9e8" />
      <directionalLight position={[8, 3, -6]} intensity={0.6} color={SKY} />
      <pointLight ref={sky} position={[0, 6.5, 0.5]} color={SKY} intensity={0} distance={18} decay={1.6} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* River: low-poly flat-shaded water that heaves                       */
/* ------------------------------------------------------------------ */

function River({ bus }: { bus: HeroBus }) {
  const ref = useRef<THREE.Mesh>(null!);
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(44, 22, 70, 36).toNonIndexed();
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const base = useMemo(() => Float32Array.from(geo.attributes.position.array), [geo]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const x = base[i];
      const z = base[i + 2];
      arr[i + 1] =
        Math.sin(x * 0.45 + t * 1.3) * 0.12 +
        Math.cos(z * 0.6 + t * 0.9 + x * 0.2) * 0.1 +
        Math.sin((x + z) * 1.3 + t * 2.1) * 0.035;
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    // The river creeps upward over time, then resets: the flood.
    ref.current.position.y = -1.55 + bus.state.flood * 0.45;
  });
  return (
    <mesh ref={ref} geometry={geo} position={[0, -1.55, 0]}>
      <meshStandardMaterial color="#102637" roughness={0.25} metalness={0.55} flatShading />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* Bridge: deck, two parabolic arches, hangers, piers                  */
/* ------------------------------------------------------------------ */

function Bridge() {
  const span = 9;
  const archCurve = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const x = -span + (i / 40) * span * 2;
      pts.push(new THREE.Vector3(x, 3.1 * (1 - (x / span) ** 2), 0));
    }
    return new THREE.CatmullRomCurve3(pts);
  }, []);
  const hangers = useMemo(() => {
    const out: { x: number; h: number }[] = [];
    for (let i = -7; i <= 7; i++) {
      const x = i * 1.15;
      out.push({ x, h: 3.1 * (1 - (x / span) ** 2) });
    }
    return out;
  }, []);
  const concrete = <meshStandardMaterial color={CONCRETE} roughness={0.85} />;
  const steel = <meshStandardMaterial color={STEEL} roughness={0.4} metalness={0.7} />;

  return (
    <group>
      {/* deck */}
      <RoundedBox args={[24, 0.32, 3.2]} radius={0.06} smoothness={2} position={[0, 0, 0]}>
        {concrete}
      </RoundedBox>
      {/* kerbs + railings */}
      {[-1.5, 1.5].map((z) => (
        <group key={z}>
          <mesh position={[0, 0.24, z]}>
            <boxGeometry args={[24, 0.16, 0.18]} />
            {concrete}
          </mesh>
          <mesh position={[0, 0.75, z]}>
            <boxGeometry args={[24, 0.04, 0.04]} />
            {steel}
          </mesh>
        </group>
      ))}
      {/* arches + hangers */}
      {[-1.55, 1.55].map((z) => (
        <group key={z} position={[0, 0.2, z]}>
          <mesh>
            <tubeGeometry args={[archCurve, 80, 0.13, 8, false]} />
            {steel}
          </mesh>
          {hangers.map(({ x, h }) => (
            <mesh key={x} position={[x, h / 2, 0]}>
              <cylinderGeometry args={[0.018, 0.018, h, 5]} />
              {steel}
            </mesh>
          ))}
        </group>
      ))}
      {/* arch cross-braces */}
      {[-4.5, 0, 4.5].map((x) => (
        <mesh key={x} position={[x, 0.2 + 3.1 * (1 - (x / span) ** 2), 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.06, 0.06, 3.1, 6]} />
          {steel}
        </mesh>
      ))}
      {/* piers */}
      {[-9.4, 9.4].map((x) => (
        <mesh key={x} position={[x, -2.1, 0]}>
          <boxGeometry args={[1.1, 4, 3.4]} />
          {concrete}
        </mesh>
      ))}
      {/* deck lamps */}
      {[-6, 6].map((x) => (
        <group key={x} position={[x, 0.2, -1.5]}>
          <mesh position={[0, 0.9, 0]}>
            <cylinderGeometry args={[0.035, 0.05, 1.8, 6]} />
            {steel}
          </mesh>
          <mesh position={[0, 1.82, 0.12]}>
            <boxGeometry args={[0.2, 0.06, 0.32]} />
            <meshStandardMaterial color="#fff3df" emissive="#ffd9a6" emissiveIntensity={2.2} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* The sensor                                                          */
/* ------------------------------------------------------------------ */

function Sensor({ bus, tip }: { bus: HeroBus; tip: RefObject<HTMLDivElement | null> }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  const led = useRef<THREE.MeshStandardMaterial>(null!);
  const tipMat = useRef<THREE.MeshStandardMaterial>(null!);
  const body = useRef<THREE.Group>(null!);
  const [hover, setHover] = useState(false);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const open = bus.state.open;
    led.current.emissive.set(open ? SKY : AMBER);
    led.current.emissiveIntensity = open ? 4 : Math.sin(t * 6) > 0.2 ? 4 : 0.3;
    tipMat.current.emissiveIntensity = open ? 5 + Math.sin(t * 20) * 1.5 : 0.4;
    const s = hover ? 1.06 : 1;
    body.current.scale.lerp(new THREE.Vector3(s, s, s), 0.15);
    if (tip.current) {
      body.current.localToWorld(v.set(0.6, 1.7, 0)).project(camera);
      tip.current.style.transform = `translate(${(v.x * 0.5 + 0.5) * size.width}px, ${(-v.y * 0.5 + 0.5) * size.height}px)`;
      tip.current.style.opacity = hover ? '1' : '0';
    }
  });
  return (
    <group
      ref={body}
      position={[0, 0.2, 1.25]}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}
    >
      {/* mast */}
      <mesh position={[0, 0.9, 0]}>
        <cylinderGeometry args={[0.05, 0.06, 1.8, 8]} />
        <meshStandardMaterial color={STEEL} metalness={0.7} roughness={0.35} />
      </mesh>
      {/* enclosure */}
      <RoundedBox args={[0.7, 0.9, 0.42]} radius={0.07} smoothness={3} position={[0, 1.2, 0.2]}>
        <meshStandardMaterial color="#d9d3c7" roughness={0.55} />
      </RoundedBox>
      {/* face plate + LED */}
      <mesh position={[0, 1.32, 0.415]}>
        <planeGeometry args={[0.5, 0.36]} />
        <meshStandardMaterial color="#14171c" roughness={0.3} />
      </mesh>
      <mesh position={[0.17, 1.44, 0.42]}>
        <sphereGeometry args={[0.035, 12, 12]} />
        <meshStandardMaterial ref={led} color="#222" emissive={AMBER} emissiveIntensity={3} toneMapped={false} />
      </mesh>
      {/* little fuse bar on the face */}
      <mesh position={[-0.05, 1.26, 0.42]}>
        <planeGeometry args={[0.3, 0.035]} />
        <meshStandardMaterial color="#000" emissive={AMBER} emissiveIntensity={1.6} toneMapped={false} />
      </mesh>
      {/* solar panel */}
      <group position={[0, 1.85, 0.05]} rotation={[-0.75, 0, 0]}>
        <mesh>
          <boxGeometry args={[0.9, 0.03, 0.6]} />
          <meshStandardMaterial color="#1b2f4a" metalness={0.85} roughness={0.2} />
        </mesh>
        <mesh position={[0, 0.017, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.86, 0.56, 6, 4]} />
          <meshBasicMaterial color="#5c7fa8" wireframe transparent opacity={0.35} />
        </mesh>
      </group>
      {/* antenna */}
      <mesh position={[0.24, 2.55, 0.15]}>
        <cylinderGeometry args={[0.012, 0.02, 1.0, 6]} />
        <meshStandardMaterial color="#1a1d22" />
      </mesh>
      <mesh position={[0.24, 3.07, 0.15]}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshStandardMaterial ref={tipMat} color="#111" emissive={SKY} emissiveIntensity={0.4} toneMapped={false} />
      </mesh>
      {/* probe cable down to the river */}
      <mesh position={[0, -1.1, 0.3]}>
        <cylinderGeometry args={[0.012, 0.012, 2.3, 5]} />
        <meshStandardMaterial color="#1a1d22" />
      </mesh>
      <mesh position={[0, -2.25, 0.3]}>
        <cylinderGeometry args={[0.07, 0.07, 0.22, 10]} />
        <meshStandardMaterial color="#d9d3c7" roughness={0.5} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Fuses: the queue, floating beside the sensor, burning               */
/* ------------------------------------------------------------------ */

function Fuses({ bus, labels }: { bus: HeroBus; labels: RefObject<(HTMLDivElement | null)[]> }) {
  return (
    <group position={[2.1, 1.8, 1.25]}>
      {MSGS.map((m, i) => (
        <Fuse key={m.id} index={i} bus={bus} labels={labels} />
      ))}
    </group>
  );
}

const FUSE_LEN = 2.4;

function Fuse({ index, bus, labels }: { index: number; bus: HeroBus; labels: RefObject<(HTMLDivElement | null)[]> }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  const g = useRef<THREE.Group>(null!);
  const lit = useRef<THREE.Mesh>(null!);
  const ember = useRef<THREE.Mesh>(null!);
  const litMat = useRef<THREE.MeshStandardMaterial>(null!);
  const m = MSGS[index];
  const color = m.pri === 0 ? AMBER : m.locked ? SKY : '#f2eee6';

  useFrame(({ clock }) => {
    const s = bus.state.msgs[index];
    const slot = bus.state.order.indexOf(index);
    const life = Math.max(0, s.life);
    const targetY = slot < 0 ? 4 : 1.25 - slot * 0.5;
    const targetX = s.status === 'sent' ? -2.1 : 0;
    const targetScale = s.status === 'queued' ? 1 : 0.001;
    g.current.position.y += (targetY - g.current.position.y) * 0.12;
    g.current.position.x += (targetX - g.current.position.x) * 0.12;
    const sc = g.current.scale.x + (targetScale - g.current.scale.x) * 0.15;
    g.current.scale.setScalar(Math.max(sc, 0.001));

    const len = Math.max(0.001, FUSE_LEN * life);
    lit.current.scale.x = len;
    lit.current.position.x = len / 2;
    ember.current.position.x = len;
    const flick = 1 + Math.sin(clock.elapsedTime * 31 + index * 7) * 0.25;
    ember.current.scale.setScalar(flick);
    litMat.current.emissiveIntensity = life < 0.25 ? 1.2 + Math.sin(clock.elapsedTime * 18) * 0.8 : 1.1;
    const el = labels.current?.[index];
    if (el) {
      g.current.localToWorld(v.set(0, 0.17, 0)).project(camera);
      el.style.transform = `translate(${(v.x * 0.5 + 0.5) * size.width}px, ${(-v.y * 0.5 + 0.5) * size.height}px)`;
      el.textContent = `${m.id} · ${m.label}${m.locked ? ' · locked' : ''} · ${(life * 10).toFixed(1)}s`;
      el.style.opacity = s.status === 'queued' ? '1' : '0';
      el.style.color = m.pri === 0 ? AMBER : '';
    }
  });

  return (
    <group ref={g}>
      {/* burnt remainder */}
      <mesh position={[FUSE_LEN / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.022, 0.022, FUSE_LEN, 6]} />
        <meshStandardMaterial color="#2a2e35" roughness={0.9} />
      </mesh>
      {/* lit part (scaled along x) */}
      <mesh ref={lit}>
        <boxGeometry args={[1, 0.07, 0.07]} />
        <meshStandardMaterial ref={litMat} color="#000" emissive={color} emissiveIntensity={1.1} toneMapped={false} />
      </mesh>
      <mesh ref={ember}>
        <sphereGeometry args={[0.07, 10, 10]} />
        <meshBasicMaterial color="#ffe3bf" toneMapped={false} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Signal window: rings from the antenna                               */
/* ------------------------------------------------------------------ */

function SignalRings({ bus }: { bus: HeroBus }) {
  const N = 5;
  const refs = useRef<THREE.Mesh[]>([]);
  const born = useRef<number[]>(Array(N).fill(-99));
  const next = useRef(0);
  const lastSpawn = useRef(-99);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (bus.state.open && t - lastSpawn.current > 0.55) {
      born.current[next.current] = t;
      next.current = (next.current + 1) % N;
      lastSpawn.current = t;
    }
    refs.current.forEach((m, i) => {
      if (!m) return;
      const age = t - born.current[i];
      const k = Math.min(age / 2.4, 1);
      m.visible = k < 1;
      m.scale.setScalar(0.2 + k * 7);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - k) ** 1.6 * 0.9;
    });
  });
  return (
    <group position={[0.24, 3.27, 1.4]} rotation={[-Math.PI / 2, 0, 0]}>
      {Array.from({ length: N }, (_, i) => (
        <mesh key={i} ref={(el) => { if (el) refs.current[i] = el; }} visible={false}>
          <torusGeometry args={[0.5, 0.012, 6, 64]} />
          <meshBasicMaterial color={SKY} transparent opacity={0} toneMapped={false} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Packets: each send is a streak of light into the sky                */
/* ------------------------------------------------------------------ */

function Packets({ bus }: { bus: HeroBus }) {
  const N = 8;
  const refs = useRef<THREE.Mesh[]>([]);
  const seen = useRef(0);
  const slots = useRef<{ t0: number; color: string }[]>(Array.from({ length: N }, () => ({ t0: -99, color: SKY })));
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    while (seen.current < bus.state.sends.length) {
      const s = bus.state.sends[seen.current++];
      slots.current[seen.current % N] = { t0: t, color: MSGS[s].pri === 0 ? AMBER : SKY };
    }
    refs.current.forEach((m, i) => {
      if (!m) return;
      const { t0, color } = slots.current[i];
      const k = (t - t0) / 1.4;
      m.visible = k >= 0 && k < 1;
      if (!m.visible) return;
      const e = 1 - (1 - k) ** 3;
      m.position.set(ANTENNA_TOP.x + 0.24 + e * 1.5, ANTENNA_TOP.y - 0.3 + e * 9, ANTENNA_TOP.z + 1.25 - e * 4);
      m.scale.set(1, 1 + e * 8, 1);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(color);
      mat.opacity = 1 - k;
    });
  });
  return (
    <>
      {Array.from({ length: N }, (_, i) => (
        <mesh key={i} ref={(el) => { if (el) refs.current[i] = el; }} visible={false} rotation={[0.4, 0, -0.16]}>
          <boxGeometry args={[0.05, 0.25, 0.05]} />
          <meshBasicMaterial transparent toneMapped={false} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Rain                                                                */
/* ------------------------------------------------------------------ */

function Rain({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const drops = useMemo(
    () => Array.from({ length: count }, () => ({ x: (Math.random() - 0.5) * 30, y: Math.random() * 14 - 3, z: (Math.random() - 0.5) * 18, v: 9 + Math.random() * 5 })),
    [count],
  );
  const m = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05);
    drops.forEach((p, i) => {
      p.y -= p.v * d;
      p.x -= p.v * d * 0.12;
      if (p.y < -3) { p.y = 11; p.x = (Math.random() - 0.5) * 30; }
      m.position.set(p.x, p.y, p.z);
      m.rotation.z = -0.12;
      m.updateMatrix();
      ref.current.setMatrixAt(i, m.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      <boxGeometry args={[0.008, 0.35, 0.008]} />
      <meshBasicMaterial color="#9fb7d1" transparent opacity={0.28} depthWrite={false} />
    </instancedMesh>
  );
}
