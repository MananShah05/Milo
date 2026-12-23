// Interactive 3D arena. Draws the venue model, the selected route and anchored labels.
import { Line, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from "react";
import * as THREE from "three";

import { useApp, usePicks, useRoute, useSoldKey } from "@/store";
import {
  AISLE_ANGLES,
  BOWL,
  DEG,
  EVENT,
  POIS,
  SECTIONS,
  SECTION_BY_ID,
  STAGE,
  STAGE_FOCUS,
  STEP_FREE_AISLES,
  TOWERS,
  VIEW_BY_ID,
  polar,
  type Poi,
  type Section,
} from "@/venue/model";
import { PALETTE, tierColor } from "@/venue/palette";

import { PoiIcon } from "./poi-icon";

type P3 = [number, number, number];
const pp = (r: number, deg: number, y: number): P3 => {
  const p = polar(r, deg, y);
  return [p.x, p.y, p.z];
};

class Quads {
  v: number[] = [];
  quad(a: P3, b: P3, c: P3, d: P3) {
    this.v.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  annulus(r0: number, r1: number, a0: number, a1: number, y: number, step = 5) {
    const n = Math.max(1, Math.ceil((a1 - a0) / step));
    for (let i = 0; i < n; i++) {
      const A = a0 + ((a1 - a0) * i) / n;
      const B = a0 + ((a1 - a0) * (i + 1)) / n;
      this.quad(pp(r0, A, y), pp(r0, B, y), pp(r1, B, y), pp(r1, A, y));
    }
  }
  /** Sloped strip along a radius, `half` metres wide either side. */
  strip(deg: number, ra: number, ya: number, rb: number, yb: number, half: number) {
    const wa = half / ra / DEG;
    const wb = half / rb / DEG;
    this.quad(pp(ra, deg - wa, ya), pp(ra, deg + wa, ya), pp(rb, deg + wb, yb), pp(rb, deg - wb, yb));
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.v, 3));
    g.computeVertexNormals();
    return g;
  }
}

function sectionGeometry(s: Section): THREE.BufferGeometry {
  if (s.shape.kind === "rect") {
    const { x0, x1, z0, z1 } = s.shape;
    const g = new THREE.BoxGeometry(x1 - x0, 0.3, z1 - z0);
    g.translate((x0 + x1) / 2, 0.2, (z0 + z1) / 2);
    return g;
  }
  const { a0, a1, r0, r1, y0, y1, rows } = s.shape;
  const q = new Quads();
  const seg = 7;
  const dr = (r1 - r0) / rows;
  const dy = (y1 - y0) / rows;
  for (let j = 0; j < seg; j++) {
    const A = a0 + ((a1 - a0) * j) / seg;
    const B = a0 + ((a1 - a0) * (j + 1)) / seg;
    for (let i = 0; i < rows; i++) {
      const ri = r0 + dr * i;
      const y = y0 + dy * (i + 1);
      const yPrev = i === 0 ? 0 : y0 + dy * i;
      q.quad(pp(ri, A, yPrev), pp(ri, B, yPrev), pp(ri, B, y), pp(ri, A, y));
      q.quad(pp(ri, A, y), pp(ri, B, y), pp(ri + dr, B, y), pp(ri + dr, A, y));
    }
    q.quad(pp(r1, A, y1), pp(r1, B, y1), pp(r1, B, 0), pp(r1, A, 0));
  }
  for (const a of [a0, a1]) {
    for (let i = 0; i < rows; i++) {
      const ri = r0 + dr * i;
      const y = y0 + dy * (i + 1);
      q.quad(pp(ri, a, 0), pp(ri + dr, a, 0), pp(ri + dr, a, y), pp(ri, a, y));
    }
  }
  return q.build();
}

interface Seat {
  x: number;
  y: number;
  z: number;
  rot: number;
  sec: number;
}
function buildSeats(): Seat[] {
  const out: Seat[] = [];
  SECTIONS.forEach((s, sec) => {
    if (s.shape.kind === "arc") {
      const { a0, a1, r0, r1, y0, y1, rows } = s.shape;
      const dr = (r1 - r0) / rows;
      const dy = (y1 - y0) / rows;
      for (let i = 0; i < rows; i++) {
        const r = r0 + dr * (i + 0.55);
        const y = y0 + dy * (i + 1) + 0.32;
        const n = Math.max(1, Math.floor(((a1 - a0) * DEG * r) / 1.05));
        for (let j = 0; j < n; j++) {
          const a = a0 + ((a1 - a0) * (j + 0.5)) / n;
          const p = polar(r, a, y);
          out.push({ ...p, rot: a * DEG, sec });
        }
      }
    } else if (!s.standing) {
      const { x0, x1, z0, z1 } = s.shape;
      for (let z = z0 + 1; z < z1 - 0.4; z += 1.45)
        for (let x = x0 + 0.9; x < x1 - 0.4; x += 1.05) {
          if (Math.abs(x) < 0.9) continue; // centre aisle
          out.push({ x, y: 0.62, z, rot: 0, sec });
        }
    }
  });
  return out;
}

const pickOnMap = (id: string) => useApp.getState().pickOnMap(id);

function SectionBlocks() {
  const selectedId = useApp((s) => s.selectedId);
  const soldKey = useSoldKey();
  const [hover, setHover] = useState<string | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const geoms = useMemo(() => SECTIONS.map(sectionGeometry), []);
  const seats = useMemo(buildSeats, []);
  const seatRef = useRef<THREE.InstancedMesh>(null);
  const sold = useMemo(() => new Set(soldKey.split(",")), [soldKey]);

  useLayoutEffect(() => {
    const mesh = seatRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    seats.forEach((s, i) => {
      q.setFromAxisAngle(up, s.rot);
      m.compose(new THREE.Vector3(s.x, s.y, s.z), q, one);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [seats]);

  useEffect(() => {
    const mesh = seatRef.current;
    if (!mesh) return;
    const c = new THREE.Color();
    seats.forEach((s, i) => {
      const sec = SECTIONS[s.sec];
      if (!sec) return;
      c.set(sec.id === selectedId ? PALETTE.mint : sold.has(sec.id) ? PALETTE.sold : tierColor(sec.tier));
      if (sec.id === hover && sec.id !== selectedId) c.lerp(new THREE.Color("#ffffff"), 0.35);
      mesh.setColorAt(i, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    invalidate();
  }, [seats, selectedId, sold, hover, invalidate]);

  return (
    <group>
      {SECTIONS.map((s, i) => {
        const g = geoms[i];
        if (!g) return null;
        const active = s.id === selectedId;
        const base = new THREE.Color(active ? PALETTE.mint : sold.has(s.id) ? PALETTE.sold : tierColor(s.tier));
        base.multiplyScalar(s.standing ? 0.75 : 0.42);
        return (
          <mesh
            key={s.id}
            geometry={g}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (e.delta > 6) return;
              pickOnMap(s.id);
            }}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              setHover(s.id);
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              setHover((h) => (h === s.id ? null : h));
              document.body.style.cursor = "";
            }}
          >
            <meshStandardMaterial
              color={base}
              emissive={active ? PALETTE.mint : hover === s.id ? "#ffffff" : "#000000"}
              emissiveIntensity={active ? 0.25 : hover === s.id ? 0.12 : 0}
              roughness={0.85}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
      <instancedMesh ref={seatRef} args={[undefined, undefined, seats.length]} raycast={() => null}>
        <boxGeometry args={[0.72, 0.55, 0.62]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
    </group>
  );
}

function useScreenTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 512;
    const g = c.getContext("2d");
    if (g) {
      const grad = g.createLinearGradient(0, 0, 1024, 512);
      grad.addColorStop(0, "#12a886");
      grad.addColorStop(0.5, "#2a1f6e");
      grad.addColorStop(1, "#8f6ff5");
      g.fillStyle = grad;
      g.fillRect(0, 0, 1024, 512);
      g.globalAlpha = 0.25;
      for (let i = 0; i < 14; i++) {
        g.fillStyle = i % 2 ? "#3ef2c0" : "#d6c9ff";
        g.fillRect(0, 40 + i * 34, 1024, 3);
      }
      g.globalAlpha = 1;
      g.fillStyle = "#ffffff";
      g.textAlign = "center";
      g.font = "800 120px Sora, Manrope, sans-serif";
      g.fillText(EVENT.artist.toUpperCase(), 512, 270);
      g.font = "600 44px Manrope, sans-serif";
      g.fillText(EVENT.tour.toUpperCase(), 512, 350);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
}

const flatOnTop = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } as const;

const StaticVenue = memo(function StaticVenue() {
  const screen = useScreenTexture();
  const geo = useMemo(() => {
    const concourse = new Quads();
    concourse.annulus(BOWL.upper.r1 + 0.2, BOWL.wallR, -180, 180, 0.04);
    const path = new Quads();
    path.annulus(BOWL.plazaR - 3, BOWL.plazaR + 3, -180, 180, 0.04);
    const walk = new Quads();
    walk.annulus(BOWL.lower.r1, BOWL.upper.r0, -151.6, 151.6, BOWL.innerWalkY);
    const wall = new Quads();
    const gates = POIS.filter((p) => p.kind === "gate").map((p) => p.deg);
    for (let a = -180; a < 180; a += 3) {
      if (gates.some((g) => Math.abs(a + 1.5 - g) < 4.5)) continue;
      wall.quad(pp(BOWL.wallR, a, 0), pp(BOWL.wallR, a + 3, 0), pp(BOWL.wallR, a + 3, 4.5), pp(BOWL.wallR, a, 4.5));
    }
    const ramps = new Quads();
    const stairs = new Quads();
    AISLE_ANGLES.forEach((d, i) => {
      const q = STEP_FREE_AISLES.includes(i) ? ramps : stairs;
      q.strip(d, BOWL.upper.r1 + 2, 0.08, BOWL.upper.r0 - 0.5, BOWL.innerWalkY, 1.25);
      stairs.strip(d, BOWL.lower.r1, BOWL.lower.y1, BOWL.lower.r0, BOWL.lower.y0, 1.1);
    });
    ramps.strip(0, BOWL.lower.r1, BOWL.innerWalkY, 33, 0.1, 1.5);
    return {
      concourse: concourse.build(),
      path: path.build(),
      walk: walk.build(),
      wall: wall.build(),
      ramps: ramps.build(),
      stairs: stairs.build(),
    };
  }, []);
  const sw = STAGE.x1 - STAGE.x0;
  const sd = STAGE.z1 - STAGE.z0;
  const scx = (STAGE.x0 + STAGE.x1) / 2;
  const scz = (STAGE.z0 + STAGE.z1) / 2;
  const trussY = 15;
  const beams: { p: P3; s: P3 }[] = [
    { p: [scx, trussY, STAGE.z1 + 0.5], s: [sw + 5, 0.9, 0.9] },
    { p: [scx, trussY, STAGE.z0 - 0.5], s: [sw + 5, 0.9, 0.9] },
    { p: [scx, trussY, scz], s: [sw + 5, 0.5, 0.5] },
    { p: [STAGE.x0 - 2, trussY, scz], s: [0.9, 0.9, sd + 1.9] },
    { p: [STAGE.x1 + 2, trussY, scz], s: [0.9, 0.9, sd + 1.9] },
    ...([-1, 1] as const).flatMap((sx) =>
      ([STAGE.z1 + 0.5, STAGE.z0 - 0.5] as const).map((z) => ({
        p: [sx * (sw / 2 + 2), trussY / 2, z] as P3,
        s: [0.8, trussY, 0.8] as P3,
      })),
    ),
  ];
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2}>
        <circleGeometry args={[900, 64]} />
        <meshStandardMaterial color={PALETTE.ground} roughness={1} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.05}>
        <circleGeometry args={[BOWL.lower.r0 + 0.1, 64]} />
        <meshStandardMaterial color={PALETTE.floor} roughness={0.95} {...flatOnTop} />
      </mesh>
      <mesh geometry={geo.concourse}>
        <meshStandardMaterial color={PALETTE.concourse} roughness={0.95} side={THREE.DoubleSide} {...flatOnTop} />
      </mesh>
      <mesh geometry={geo.path}>
        <meshStandardMaterial color={PALETTE.path} roughness={0.95} side={THREE.DoubleSide} {...flatOnTop} />
      </mesh>
      <mesh geometry={geo.walk}>
        <meshStandardMaterial color={PALETTE.wall} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geo.wall}>
        <meshStandardMaterial color={PALETTE.wall} transparent opacity={0.55} roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geo.ramps}>
        <meshStandardMaterial color={PALETTE.mintDim} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geo.stairs}>
        <meshStandardMaterial color={PALETTE.stairs} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>

      {/* Stage, runway, screens and truss */}
      <mesh position={[scx, STAGE.h / 2, scz]}>
        <boxGeometry args={[sw, STAGE.h, sd]} />
        <meshStandardMaterial color={PALETTE.stage} roughness={0.6} />
      </mesh>
      <mesh position={[0, STAGE.h - 0.02, STAGE.z1 - 0.2]}>
        <boxGeometry args={[sw - 1, 0.08, 0.4]} />
        <meshBasicMaterial color={PALETTE.mint} toneMapped={false} />
      </mesh>
      <mesh position={[0, 9.4, STAGE.z0 + 0.3]}>
        <planeGeometry args={[21, 9.5]} />
        <meshBasicMaterial map={screen} toneMapped={false} />
      </mesh>
      {([-1, 1] as const).map((sx) => (
        <mesh key={sx} position={[sx * 23.5, 9, STAGE.z0 + 3]} rotation-y={-sx * 0.35}>
          <planeGeometry args={[8.5, 6.5]} />
          <meshBasicMaterial map={screen} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, 7.5, STAGE.z0 + 0.1]}>
        <boxGeometry args={[sw + 4, 15, 0.3]} />
        <meshStandardMaterial color="#0d1330" roughness={0.9} />
      </mesh>
      {beams.map((b, i) => (
        <mesh key={i} position={b.p}>
          <boxGeometry args={b.s} />
          <meshStandardMaterial color={PALETTE.truss} metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
      {Array.from({ length: 9 }, (_, i) => {
        const x = -14 + i * 3.5;
        const color = i % 2 ? PALETTE.floorTier : PALETTE.mint;
        return (
          <group key={i} position={[x, trussY - 0.7, STAGE.z1 + 0.5]}>
            <mesh>
              <sphereGeometry args={[0.45, 12, 8]} />
              <meshBasicMaterial color={color} toneMapped={false} />
            </mesh>
            <mesh position={[0, -6.2, -2.2]} rotation-x={-0.34}>
              <coneGeometry args={[2.4, 13, 14, 1, true]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={0.07}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        );
      })}
      <pointLight position={[-9, 9, -20]} color={PALETTE.mint} intensity={900} distance={70} />
      <pointLight position={[9, 9, -20]} color={PALETTE.lower} intensity={900} distance={70} />

      {/* Towers that can block the stage */}
      {TOWERS.map((t) => {
        const w = t.max.x - t.min.x;
        const h = t.max.y - t.min.y;
        const d = t.max.z - t.min.z;
        const cx = (t.min.x + t.max.x) / 2;
        const cz = (t.min.z + t.max.z) / 2;
        return (
          <group key={t.id} position={[cx, 0, cz]}>
            <mesh position-y={h / 2}>
              <boxGeometry args={[w, h, d]} />
              <meshStandardMaterial color={PALETTE.tower} roughness={0.7} metalness={0.3} />
            </mesh>
            <mesh position-y={h + 0.15}>
              <boxGeometry args={[w + 0.3, 0.3, d + 0.3]} />
              <meshBasicMaterial color={PALETTE.amber} toneMapped={false} />
            </mesh>
          </group>
        );
      })}

      {/* Places */}
      {POIS.map((p) => (
        <PoiMesh key={p.id} p={p} />
      ))}
    </group>
  );
});

function PoiMesh({ p }: { p: Poi }) {
  const rot = p.deg * DEG;
  if (p.kind === "gate")
    return (
      <group position={[p.pos.x, 0, p.pos.z]} rotation-y={rot}>
        {([-4, 4] as const).map((x) => (
          <mesh key={x} position={[x, 3.2, 0]}>
            <boxGeometry args={[0.9, 6.4, 1.6]} />
            <meshStandardMaterial color={PALETTE.wall} roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 6.8, 0]}>
          <boxGeometry args={[9.6, 1, 1.8]} />
          <meshBasicMaterial color={PALETTE.mint} toneMapped={false} />
        </mesh>
      </group>
    );
  const big = p.kind === "car" || p.kind === "bike" || p.kind === "pickup";
  const size: P3 = big
    ? p.kind === "car"
      ? [34, 0.25, 22]
      : p.kind === "bike"
        ? [20, 0.25, 12]
        : [16, 0.25, 8]
    : p.kind === "metro"
      ? [20, 6, 9]
      : p.kind === "boxoffice"
        ? [9, 3.6, 5]
        : p.kind === "meetup"
          ? [0.5, 8, 0.5]
          : p.kind === "bus"
            ? [8, 2.8, 2.4]
            : [4.2, 2.8, 2.6];
  const color = big ? "#232d5c" : p.kind === "meetup" ? PALETTE.mint : PALETTE.kiosk;
  return (
    <group position={[p.pos.x, 0, p.pos.z]} rotation-y={rot}>
      <mesh position-y={size[1] / 2 + 0.05}>
        <boxGeometry args={size} />
        <meshStandardMaterial color={color} roughness={0.8} />
      </mesh>
      {!big && p.kind !== "meetup" && (
        <mesh position-y={size[1] + 0.2}>
          <boxGeometry args={[size[0] + 0.3, 0.25, size[2] + 0.3]} />
          <meshBasicMaterial color={p.zone === "outside" ? PALETTE.mint : PALETTE.lower} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

function RouteLine() {
  const route = useRoute();
  const activeStep = useApp((s) => s.activeStep);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [route, activeStep, invalidate]);
  if (!route || !route.ok) return null;
  const pts = route.points.map((p): P3 => [p.x, p.y + 0.8, p.z]);
  const step = activeStep === null ? null : route.steps[activeStep];
  const seg = step ? pts.slice(step.from, step.to + 1) : [];
  const a = pts[0];
  const b = pts[pts.length - 1];
  return (
    <group>
      <Line points={pts} color={PALETTE.mint} lineWidth={5} depthTest={false} renderOrder={20} transparent />
      {seg.length >= 2 && (
        <Line points={seg} color="#ffffff" lineWidth={8} depthTest={false} renderOrder={21} transparent />
      )}
      {a && (
        <mesh position={a} renderOrder={22}>
          <sphereGeometry args={[1.3, 16, 12]} />
          <meshBasicMaterial color="#ffffff" depthTest={false} toneMapped={false} />
        </mesh>
      )}
      {b && (
        <mesh position={[b[0], b[1] + 1.6, b[2]]} rotation-x={Math.PI} renderOrder={22}>
          <coneGeometry args={[1.6, 3.6, 16]} />
          <meshBasicMaterial color={PALETTE.mint} depthTest={false} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

// Labels are plain DOM buttons in a layer over the canvas. Their order matches ANCHORS,
// and LabelProjector moves each one to its anchor's screen position on every drawn frame.
const ANCHORS: P3[] = [
  [0, 17, STAGE.z0 + 5],
  ...SECTIONS.map((s): P3 => [s.label.x, s.label.y, s.label.z]),
  ...POIS.map((p): P3 => [p.pos.x, p.zone === "gate" ? 9.5 : 6, p.pos.z]),
  ...TOWERS.map((t): P3 => [(t.min.x + t.max.x) / 2, t.max.y + 2, (t.min.z + t.max.z) / 2]),
];

function LabelProjector({ layer, redraw }: { layer: RefObject<HTMLDivElement | null>; redraw: RefObject<() => void> }) {
  const invalidate = useThree((s) => s.invalidate);
  const v = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    redraw.current = () => invalidate();
  }, [redraw, invalidate]);
  useFrame(({ camera, size }) => {
    const el = layer.current;
    if (!el) return;
    camera.updateMatrixWorld();
    const mobile = size.width < 600;
    const overview = camera.position.distanceTo(new THREE.Vector3(0, 4, 6)) > 210;
    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    const children = Array.from(el.children) as HTMLElement[];
    const ordered = children.map((child, i) => ({ child, i }))
      .sort((a, b) => Number(b.child.dataset["priority"] ?? 0) - Number(a.child.dataset["priority"] ?? 0));
    for (const { child, i } of ordered) {
      const a = ANCHORS[i];
      if (!a || child.hidden) continue;
      const priority = Number(child.dataset["priority"] ?? 0);
      if (mobile && overview && priority < 80) {
        child.style.visibility = "hidden";
        continue;
      }
      v.set(a[0], a[1], a[2]).project(camera);
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      const w = child.offsetWidth;
      const h = child.offsetHeight;
      const offscreen = v.z < -1 || v.z > 1 || x < w / 2 || x > size.width - w / 2 || y < h / 2 || y > size.height - h / 2;
      const overlap = mobile && boxes.some((box) => Math.abs(x - box.x) < (w + box.w) / 2 + 5 && Math.abs(y - box.y) < (h + box.h) / 2 + 5);
      if (offscreen || overlap) {
        child.style.visibility = "hidden";
        continue;
      }
      boxes.push({ x, y, w, h });
      child.style.visibility = "visible";
      child.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  });
  return null;
}

const LABEL_STYLE = { position: "absolute", left: 0, top: 0, visibility: "hidden" } as const;

function Labels({ layer, redraw }: { layer: RefObject<HTMLDivElement | null>; redraw: RefObject<() => void> }) {
  const selectedId = useApp((s) => s.selectedId);
  const viewFrom = useApp((s) => s.viewFrom);
  const showPlaces = useApp((s) => s.showPlaces);
  const soldKey = useSoldKey();
  const picks = usePicks();
  const route = useRoute();
  const sold = useMemo(() => new Set(soldKey.split(",")), [soldKey]);
  const pickIds = useMemo(() => new Set(Object.values(picks)), [picks]);
  const ends = route?.ok ? [route.startId, route.destId] : [];
  useEffect(() => redraw.current());
  return (
    <div ref={layer} className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      <span className="map-chip" data-priority="80" data-kind="static" style={LABEL_STYLE}>
        STAGE
      </span>
      {SECTIONS.map((s) => {
        const view = VIEW_BY_ID[s.id];
        const warn = view ? view.rating !== "clear" : false;
        return (
          <button
            key={s.id}
            type="button"
            className="map-chip pointer-events-auto"
            style={LABEL_STYLE}
            data-priority={s.id === selectedId ? 100 : ends.includes(s.id) ? 90 : 20}
            data-tier={s.tier}
            data-active={s.id === selectedId || ends.includes(s.id)}
            data-sold={sold.has(s.id)}
            data-pick={pickIds.has(s.id)}
            hidden={Boolean(viewFrom)}
            aria-label={`${s.name}${sold.has(s.id) ? ", sold out" : ""}${warn ? ", view warning" : ""}`}
            onClick={() => pickOnMap(s.id)}
          >
            {s.short}
            {warn && <span className="warn-dot" />}
          </button>
        );
      })}
      {POIS.map((p) => {
        const active = ends.includes(p.id);
        const shown = !viewFrom && (showPlaces || active);
        const named = active || p.zone !== "concourse";
        return (
          <button
            key={p.id}
            type="button"
            className="map-chip pointer-events-auto"
            style={LABEL_STYLE}
            data-priority={active ? 90 : 10}
            data-kind={named ? "named" : "place"}
            data-active={active}
            hidden={!shown}
            aria-label={`Directions to ${p.name}`}
            title={p.name}
            onClick={() => pickOnMap(p.id)}
          >
            <PoiIcon kind={p.kind} className="size-3.5" />
            {named && p.short}
          </button>
        );
      })}
      {TOWERS.map((t) => (
        <span
          key={t.id}
          className="map-chip"
          data-kind="static"
          hidden={!showPlaces || Boolean(viewFrom)}
          style={{ ...LABEL_STYLE, color: PALETTE.amber }}
        >
          TOWER
        </span>
      ))}
    </div>
  );
}

interface Goal {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  then?: () => void;
}
const HOME_TARGET = new THREE.Vector3(0, 4, 6);
const HOME_FOV = 45;
const zoomOutFor = (aspect: number) => Math.min(2.3, Math.max(1, 1.4 / aspect));
const homePos = (aspect: number, mobile = false) => {
  if (!mobile) return new THREE.Vector3(0, 112, 158).multiplyScalar(zoomOutFor(aspect));
  const vertical = THREE.MathUtils.degToRad(HOME_FOV / 2);
  const limiting = Math.min(vertical, Math.atan(Math.tan(vertical) * aspect));
  const distance = 99 / Math.sin(limiting);
  return HOME_TARGET.clone().add(new THREE.Vector3(0, 112, 158).normalize().multiplyScalar(distance));
};

function Rig({ onReady }: { onReady: () => void }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const goal = useRef<Goal | null>(null);
  const saved = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const seatMode = useRef(false);
  const look = useRef(HOME_TARGET.clone());
  const ready = useRef(false);
  const aspect = size.width / Math.max(1, size.height);
  const mobileRef = useRef(size.width < 600);
  mobileRef.current = size.width < 600;
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;

  const viewFrom = useApp((s) => s.viewFrom);
  const cam = useApp((s) => s.cam);
  const route = useRoute();
  const routeKey = route?.ok ? `${route.startId}>${route.destId}>${route.points.length}` : "";

  useLayoutEffect(() => {
    camera.position.copy(homePos(aspectRef.current, mobileRef.current));
    camera.lookAt(HOME_TARGET);
    controls.current?.target.copy(HOME_TARGET);
  }, [camera]);

  useEffect(() => {
    if (seatMode.current) return;
    goal.current = { pos: homePos(aspect, mobileRef.current), target: HOME_TARGET.clone(), fov: HOME_FOV };
    invalidate();
  }, [aspect, invalidate]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (viewFrom) {
      const s = SECTION_BY_ID[viewFrom];
      if (!s) return;
      const eye = s.eyes[1] ?? s.center;
      if (!seatMode.current) {
        saved.current = { pos: camera.position.clone(), target: c.target.clone() };
        look.current.copy(c.target);
      }
      seatMode.current = true;
      c.enabled = false;
      goal.current = {
        pos: new THREE.Vector3(eye.x, eye.y, eye.z),
        target: new THREE.Vector3(STAGE_FOCUS.x, STAGE_FOCUS.y, STAGE_FOCUS.z),
        fov: 62,
      };
    } else if (seatMode.current) {
      const b = saved.current ?? { pos: homePos(aspectRef.current, mobileRef.current), target: HOME_TARGET.clone() };
      goal.current = {
        pos: b.pos,
        target: b.target,
        fov: HOME_FOV,
        then: () => {
          c.target.copy(b.target);
          c.enabled = true;
          seatMode.current = false;
        },
      };
    }
    invalidate();
  }, [viewFrom, camera, invalidate]);

  useEffect(() => {
    const c = controls.current;
    if (!c || cam.n === 0 || seatMode.current) return;
    if (cam.type === "reset") {
      goal.current = { pos: homePos(aspectRef.current, mobileRef.current), target: HOME_TARGET.clone(), fov: HOME_FOV };
    } else {
      const offset = camera.position.clone().sub(c.target);
      const len = THREE.MathUtils.clamp(offset.length() * (cam.type === "in" ? 0.7 : 1.4), 20, 540);
      goal.current = { pos: c.target.clone().add(offset.setLength(len)), target: c.target.clone(), fov: HOME_FOV };
    }
    invalidate();
  }, [cam, camera, invalidate]);

  useEffect(() => {
    const c = controls.current;
    if (!c || !route?.ok || seatMode.current) return;
    const box = new THREE.Box3();
    for (const p of route.points) box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z));
    const centre = box.getCenter(new THREE.Vector3());
    const ext = box.getSize(new THREE.Vector3());
    const dist = Math.min(540, (Math.max(ext.x, ext.z) * 1.15 + 55) * zoomOutFor(aspectRef.current));
    const dir = camera.position.clone().sub(c.target).normalize();
    if (dir.y < 0.5) dir.set(dir.x, 0.75, dir.z).normalize();
    goal.current = { pos: centre.clone().add(dir.multiplyScalar(dist)), target: centre, fov: HOME_FOV };
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  useFrame((_, dt) => {
    if (!ready.current) {
      ready.current = true;
      onReady();
    }
    const g = goal.current;
    if (!g) return;
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 5);
    camera.position.lerp(g.pos, k);
    camera.fov += (g.fov - camera.fov) * k;
    const c = controls.current;
    const done = camera.position.distanceTo(g.pos) < 0.08;
    if (done) {
      camera.position.copy(g.pos);
      camera.fov = g.fov;
    }
    camera.updateProjectionMatrix();
    if (seatMode.current) {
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
      minDistance={16}
      maxDistance={560}
      maxPolarAngle={Math.PI / 2 - 0.09}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      zoomSpeed={0.8}
      onStart={() => {
        if (!seatMode.current) goal.current = null;
      }}
    />
  );
}

export default function Venue3D({ onReady }: { onReady: () => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const redraw = useRef<() => void>(() => {});
  return (
    <div className="relative size-full touch-none">
      <Canvas
        dpr={[1, 1.75]}
        frameloop="demand"
        camera={{ fov: HOME_FOV, near: 1, far: 1500, position: [0, 112, 158] }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => gl.setClearColor(PALETTE.bg)}
      >
        <fog attach="fog" args={[PALETTE.bg, 420, 1200]} />
        <hemisphereLight args={["#b9c2ff", "#0a1024", 1.1]} />
        <directionalLight position={[70, 160, 130]} intensity={1.7} />
        <directionalLight position={[-90, 80, -120]} intensity={0.5} color="#9a8cff" />
        <StaticVenue />
        <SectionBlocks />
        <RouteLine />
        <Rig onReady={onReady} />
        <LabelProjector layer={layer} redraw={redraw} />
      </Canvas>
      <Labels layer={layer} redraw={redraw} />
    </div>
  );
}
