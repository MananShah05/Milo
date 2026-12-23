// Rotatable, zoomable 3D view of an illustrative venue layout (see src/venue/layouts.ts).
// Draws on demand only: nothing renders while the view is still.
import { Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef } from "react";
import * as THREE from "three";

import type { Layout, Spot, Zone } from "@/venue/layouts";

export interface SceneProps {
  layout: Layout;
  selected: string | null;
  onSelect: (id: string) => void;
  viewFrom: string | null;
  route: { x: number; z: number }[] | null;
  cmd: { type: "in" | "out" | "reset"; n: number };
  seats: { chosen: string[]; sold: Set<string> } | null;
}
const C = { bg: "#0b1226", ground: "#131c3a", path: "#1d2850", zoneA: "#7f76ea", zoneB: "#9d94ff", pick: "#34e3b0", sold: "#3b4466", stage: "#232d57", glow: "#c9d0ff", pitch: "#1e7d50", route: "#34e3b0", gate: "#ffd166", spot: "#8fb4ff", exit: "#ff8f8f" };
const DEG = Math.PI / 180;
const FOV = 40;

const textures = new Map<string, { tex: THREE.CanvasTexture; ratio: number }>();
function labelTexture(text: string, fg: string, bg: string) {
  const key = `${text}|${fg}|${bg}`;
  const hit = textures.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  const font = "600 44px Geist, system-ui, sans-serif";
  if (g) g.font = font;
  const w = Math.ceil((g?.measureText(text).width ?? 100) + 44);
  c.width = w;
  c.height = 72;
  if (g) {
    g.font = font;
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(0, 0, w, 72, 18);
    g.fill();
    g.fillStyle = fg;
    g.textBaseline = "middle";
    g.fillText(text, 22, 38);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const made = { tex, ratio: w / 72 };
  textures.set(key, made);
  return made;
}
function Label({ text, at, size, fg = "#0b1226", bg = "#e8ebff" }: { text: string; at: [number, number, number]; size: number; fg?: string; bg?: string }) {
  const { tex, ratio } = useMemo(() => labelTexture(text, fg, bg), [text, fg, bg]);
  return (
    <sprite position={at} scale={[size * ratio, size, 1]} renderOrder={10}>
      <spriteMaterial map={tex} depthTest={false} transparent />
    </sprite>
  );
}

function arcGeometry(r0: number, r1: number, a0: number, a1: number, h: number) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r1, a0 * DEG, a1 * DEG, false);
  s.absarc(0, 0, r0, a1 * DEG, a0 * DEG, true);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 28 });
}
const STEPS = 3;
function ZoneMesh({ zone, index, selected, onSelect }: { zone: Zone; index: number; selected: boolean; onSelect: (id: string) => void }) {
  const flat = zone.y1 - zone.y0 < 0.01;
  const n = flat ? 1 : STEPS;
  const color = selected ? C.pick : zone.soldOut ? C.sold : index % 2 ? C.zoneB : C.zoneA;
  const parts = useMemo(
    () =>
      Array.from({ length: n }, (_, i) => {
        const h = Math.max(0.2, zone.y0 + ((zone.y1 - zone.y0) * (i + 1)) / n);
        const s = zone.shape;
        if (s.type === "arc") {
          const dr = (s.r1 - s.r0) / n;
          return { h, geometry: arcGeometry(s.r0 + dr * i, s.r0 + dr * (i + 1) - 0.25, s.a0, s.a1, h), position: [0, h, 0] as [number, number, number], arc: true };
        }
        const dd = s.d / n;
        return { h, geometry: new THREE.BoxGeometry(s.w, h, dd - 0.12), position: [s.x, h / 2, s.z - s.d / 2 + dd * (i + 0.5)] as [number, number, number], arc: false };
      }),
    [zone, n],
  );
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    onSelect(zone.id);
  };
  return (
    <group>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geometry} position={p.position} rotation={p.arc ? [Math.PI / 2, 0, 0] : [0, 0, 0]} onClick={click}>
          <meshStandardMaterial color={color} roughness={0.75} side={THREE.DoubleSide} emissive={selected ? C.pick : "#000000"} emissiveIntensity={selected ? 0.25 : 0} />
        </mesh>
      ))}
    </group>
  );
}

function SeatDots({ layout, seats }: { layout: Layout; seats: SceneProps["seats"] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    layout.seats.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, col.set(seats?.chosen.includes(s.id) ? C.pick : seats?.sold.has(s.id) ? "#2a3152" : "#e9ecff"));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    invalidate();
  }, [layout, seats, invalidate]);
  if (layout.seats.length === 0) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, layout.seats.length]} frustumCulled={false}>
      <boxGeometry args={[1.15, 0.5, 1.05]} />
      <meshStandardMaterial roughness={0.6} />
    </instancedMesh>
  );
}

/** Walkways between seats: dark carpet steps with a lit edge, so the gap reads as an aisle and not as missing seats. */
function Aisles({ layout }: { layout: Layout }) {
  const carpet = useRef<THREE.InstancedMesh>(null);
  const edge = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const steps = useMemo(() => layout.aisles.flatMap((a) => a.steps.map((st) => ({ ...st, x: a.x, w: a.w }))), [layout]);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    steps.forEach((st, i) => {
      o.position.set(st.x, st.top / 2, st.z);
      o.scale.set(st.w, st.top, st.d);
      o.updateMatrix();
      carpet.current?.setMatrixAt(i, o.matrix);
      o.position.set(st.x, st.top + 0.03, st.z - st.d / 2 + 0.09);
      o.scale.set(st.w, 0.06, 0.12);
      o.updateMatrix();
      edge.current?.setMatrixAt(i, o.matrix);
    });
    if (carpet.current) carpet.current.instanceMatrix.needsUpdate = true;
    if (edge.current) edge.current.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [steps, invalidate]);
  if (steps.length === 0) return null;
  return (
    <>
      <instancedMesh ref={carpet} args={[undefined, undefined, steps.length]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#1b2450" roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={edge} args={[undefined, undefined, steps.length]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffd166" emissiveIntensity={0.7} roughness={0.5} />
      </instancedMesh>
    </>
  );
}

function FocusMesh({ layout }: { layout: Layout }) {
  const f = layout.focus;
  const size = Math.max(layout.extent.x, layout.extent.z) * 0.085;
  if (f.kind === "pitch-oval" || f.kind === "pitch-rect") {
    return (
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[f.x, 0.06, f.z]} scale={f.kind === "pitch-oval" ? [f.w / 2, f.d / 2, 1] : [1, 1, 1]}>
          {f.kind === "pitch-oval" ? <circleGeometry args={[1, 48]} /> : <planeGeometry args={[f.w, f.d]} />}
          <meshStandardMaterial color={C.pitch} roughness={0.95} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[f.x, 0.1, f.z]}>
          <planeGeometry args={f.kind === "pitch-oval" ? [3, 20] : [0.6, f.d]} />
          <meshStandardMaterial color="#d9c9a0" polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
        </mesh>
        <Label text={f.name} at={[f.x, 3, f.z]} size={size} />
      </group>
    );
  }
  if (f.kind === "screen") {
    return (
      <group>
        <mesh position={[f.x, f.h / 2 + 1.2, f.z]}>
          <boxGeometry args={[f.w, f.h, f.d]} />
          <meshStandardMaterial color={C.glow} emissive={C.glow} emissiveIntensity={0.9} />
        </mesh>
        <Label text={f.name} at={[f.x, f.h + 2.6, f.z]} size={size} />
      </group>
    );
  }
  return (
    <group>
      <mesh position={[f.x, Math.max(f.h, 0.2) / 2, f.z]}>
        <boxGeometry args={[f.w, Math.max(f.h, 0.2), f.d]} />
        <meshStandardMaterial color={f.kind === "activity" ? "#2b6f8f" : C.stage} roughness={0.6} />
      </mesh>
      {f.kind === "stage" && (
        <mesh position={[f.x, f.h + 4, f.z - f.d / 2 + 0.3]}>
          <boxGeometry args={[f.w * 0.8, 6.5, 0.4]} />
          <meshStandardMaterial color={C.glow} emissive={C.glow} emissiveIntensity={0.8} />
        </mesh>
      )}
      <Label text={f.name} at={[f.x, f.h + (f.kind === "stage" ? 9 : 3), f.z]} size={size} />
    </group>
  );
}

function SpotMesh({ spot, size }: { spot: Spot; size: number }) {
  const color = spot.kind === "gate" ? C.gate : spot.kind === "exit" ? C.exit : C.spot;
  return (
    <group position={[spot.x, 0, spot.z]}>
      <mesh position={[0, size * 0.35, 0]}>
        <cylinderGeometry args={[size * 0.16, size * 0.16, size * 0.7, 12]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
      <Label text={spot.kind === "gate" ? spot.name.replace(/ \(.*\)$/, "") : spot.short} at={[0, size * 1.25, 0]} size={size * 0.7} bg={color} />
    </group>
  );
}

interface Goal {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  then?: () => void;
}
function Rig({ layout, viewFrom, cmd }: Pick<SceneProps, "layout" | "viewFrom" | "cmd">) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const goal = useRef<Goal | null>(null);
  const saved = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const seat = useRef(false);
  const look = useRef(new THREE.Vector3());
  const aspect = size.width / Math.max(1, size.height);
  const home = useMemo(() => {
    const v = (FOV / 2) * DEG;
    const h = Math.atan(Math.tan(v) * aspect);
    const dist = Math.max((layout.extent.z * 0.95) / Math.tan(v), (layout.extent.x * 1.05) / Math.tan(h));
    return { pos: new THREE.Vector3(0, 0.78, 0.62).normalize().multiplyScalar(dist), target: new THREE.Vector3(0, 0, 0), dist };
  }, [layout, aspect]);

  useLayoutEffect(() => {
    camera.position.copy(home.pos);
    camera.lookAt(home.target);
    controls.current?.target.copy(home.target);
    invalidate();
    // First placement only; later size changes animate through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, layout]);
  useEffect(() => {
    if (seat.current) return;
    goal.current = { pos: home.pos.clone(), target: home.target.clone() };
    invalidate();
  }, [home, invalidate]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const zone = viewFrom ? layout.zones.find((z) => z.id === viewFrom) : undefined;
    if (zone) {
      if (!seat.current) {
        saved.current = { pos: camera.position.clone(), target: c.target.clone() };
        look.current.copy(c.target);
      }
      seat.current = true;
      c.enabled = false;
      const f = layout.focus;
      goal.current = { pos: new THREE.Vector3(zone.eye.x, zone.eye.y, zone.eye.z), target: new THREE.Vector3(f.x, f.kind === "screen" ? f.h / 2 + 1.2 : f.h + 2, f.z) };
    } else if (seat.current) {
      const b = saved.current ?? home;
      goal.current = {
        pos: b.pos.clone(),
        target: b.target.clone(),
        then: () => {
          c.target.copy(b.target);
          c.enabled = true;
          seat.current = false;
        },
      };
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewFrom, layout]);

  useEffect(() => {
    const c = controls.current;
    if (!c || cmd.n === 0 || seat.current) return;
    if (cmd.type === "reset") goal.current = { pos: home.pos.clone(), target: home.target.clone() };
    else {
      const off = camera.position.clone().sub(c.target);
      goal.current = { pos: c.target.clone().add(off.setLength(THREE.MathUtils.clamp(off.length() * (cmd.type === "in" ? 0.7 : 1.4), 6, home.dist * 2.2))), target: c.target.clone() };
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd]);

  useFrame((_, dt) => {
    const g = goal.current;
    if (!g) return;
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 5);
    camera.position.lerp(g.pos, k);
    const done = camera.position.distanceTo(g.pos) < 0.05;
    if (done) camera.position.copy(g.pos);
    const c = controls.current;
    if (seat.current) {
      if (done) look.current.copy(g.target);
      else look.current.lerp(g.target, k);
      camera.lookAt(look.current);
    } else if (c) {
      if (done) c.target.copy(g.target);
      else c.target.lerp(g.target, k);
      c.update();
    }
    if (done) {
      g.then?.();
      goal.current = null;
    }
    invalidate();
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      minDistance={6}
      maxDistance={home.dist * 2.2}
      maxPolarAngle={Math.PI / 2 - 0.08}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      zoomSpeed={0.8}
      onStart={() => {
        if (!seat.current) goal.current = null;
      }}
    />
  );
}

export default function LayoutScene3D(p: SceneProps) {
  const { layout } = p;
  const big = Math.max(layout.extent.x, layout.extent.z);
  const mark = big * 0.075;
  const paths = useMemo(
    () => layout.edges.flatMap(([a, b]) => { const A = layout.nodes[a]; const B = layout.nodes[b]; return A && B ? [[new THREE.Vector3(A.x, 0.08, A.z), new THREE.Vector3(B.x, 0.08, B.z)] as const] : []; }),
    [layout],
  );
  const route = useMemo(() => (p.route && p.route.length > 1 ? p.route.map((q) => new THREE.Vector3(q.x, 0.5, q.z)) : null), [p.route]);
  return (
    <div className="relative size-full touch-none" data-testid="venue-3d">
      <Canvas dpr={[1, 1.5]} frameloop="demand" camera={{ fov: FOV, near: 0.5, far: big * 12 }} gl={{ antialias: true, powerPreference: "high-performance" }} onCreated={({ gl }) => gl.setClearColor(C.bg)}>
        <hemisphereLight args={["#c3caff", "#0a1024", 1.15]} />
        <directionalLight position={[big, big * 1.6, big * 1.2]} intensity={1.6} />
        <directionalLight position={[-big, big * 0.8, -big]} intensity={0.45} color="#9a8cff" />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
          <planeGeometry args={[layout.extent.x * 2.3, layout.extent.z * 2.3]} />
          <meshStandardMaterial color={C.ground} roughness={1} />
        </mesh>
        {paths.map((pts, i) => <Line key={i} points={[pts[0], pts[1]]} color={C.path} lineWidth={5} />)}
        <FocusMesh layout={layout} />
        {layout.zones.map((z, i) => <ZoneMesh key={z.id} zone={z} index={i} selected={p.selected === z.id} onSelect={p.onSelect} />)}
        {!p.viewFrom && layout.zones.map((z) => <Label key={z.id} text={z.name} at={[z.center.x, z.y1 + mark * 0.9, z.center.z]} size={mark} {...(p.selected === z.id ? { bg: C.pick } : {})} />)}
        <Aisles layout={layout} />
        {!p.viewFrom && layout.aisles.map((a) => { const last = a.steps[a.steps.length - 1]; return last ? <Label key={a.name} text="Aisle" at={[a.x, last.top + mark * 0.55, last.z + last.d / 2 + mark * 0.6]} size={mark * 0.75} fg="#0b1226" bg="#ffd166" /> : null; })}
        <SeatDots layout={layout} seats={p.seats} />
        {!p.viewFrom && layout.spots.map((s) => <SpotMesh key={s.id} spot={s} size={mark} />)}
        {route && <Line points={route} color={C.route} lineWidth={5} depthTest={false} renderOrder={5} />}
        <Rig layout={layout} viewFrom={p.viewFrom} cmd={p.cmd} />
      </Canvas>
    </div>
  );
}
