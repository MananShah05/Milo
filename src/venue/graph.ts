// Walkable network of the demo arena: plaza path, gates, outer concourse, aisles,
// inner walkway, floor aisles and every place. Routes are found on this graph, so the
// line on the map and the written steps always describe the same connected path.
import {
  AISLE_ANGLES,
  BOWL,
  DEG,
  POIS,
  POI_BY_ID,
  SECTIONS,
  SECTION_BY_ID,
  STEP_FREE_AISLES,
  polar,
  type Vec3,
} from "./model";

export type EdgeKind =
  | "street"
  | "plaza"
  | "gate"
  | "concourse"
  | "aisle"
  | "inner"
  | "seat"
  | "ramp"
  | "fstairs"
  | "floor";

interface GNode {
  id: string;
  pos: Vec3;
  r: number;
  deg: number;
  terminal: boolean;
}
export interface GEdge {
  a: string;
  b: string;
  kind: EdgeKind;
  stairs: boolean;
  name: string;
  pts: Vec3[];
  meters: number;
  seconds: number;
}

const WALK_SPEED = 0.9; // metres per second, a slow crowd pace
const STAIR_FACTOR = 1.5;

const nodes = new Map<string, GNode>();
const adj = new Map<string, GEdge[]>();
export const EDGES: GEdge[] = [];

function addNode(id: string, pos: Vec3, terminal = false) {
  nodes.set(id, {
    id,
    pos,
    r: Math.hypot(pos.x, pos.z),
    deg: Math.atan2(pos.x, pos.z) / DEG,
    terminal,
  });
  adj.set(id, []);
}

const normDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

function addEdge(
  a: string,
  b: string,
  kind: EdgeKind,
  opts: { stairs?: boolean; curved?: boolean; name?: string } = {},
) {
  const A = nodes.get(a);
  const B = nodes.get(b);
  if (!A || !B) throw new Error(`Unknown node in edge ${a}–${b}`);
  let pts: Vec3[];
  if (opts.curved) {
    const dd = normDeg(B.deg - A.deg);
    const n = Math.max(2, Math.ceil(Math.abs(dd) / 4) + 1);
    pts = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return polar(
        A.r + (B.r - A.r) * t,
        A.deg + dd * t,
        A.pos.y + (B.pos.y - A.pos.y) * t,
      );
    });
  } else {
    pts = [A.pos, B.pos];
  }
  let meters = 0;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1] as Vec3;
    const q = pts[i] as Vec3;
    meters += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
  }
  const stairs = opts.stairs ?? false;
  const edge: GEdge = {
    a,
    b,
    kind,
    stairs,
    name: opts.name ?? "",
    pts,
    meters,
    seconds: (meters / WALK_SPEED) * (stairs ? STAIR_FACTOR : 1),
  };
  EDGES.push(edge);
  adj.get(a)?.push(edge);
  adj.get(b)?.push(edge);
}

// ---- Build the network ----
const RING_DEG = [...AISLE_ANGLES, 175, -175];
RING_DEG.forEach((d, i) => {
  addNode(`C${i}`, polar(BOWL.concourseR, d));
  addNode(`P${i}`, polar(BOWL.plazaR, d));
});
RING_DEG.forEach((_, i) => {
  const j = (i + 1) % RING_DEG.length;
  addEdge(`C${i}`, `C${j}`, "concourse", { curved: true });
  addEdge(`P${i}`, `P${j}`, "plaza", { curved: true });
});

AISLE_ANGLES.forEach((d, i) => {
  addNode(`I${i}`, polar(BOWL.innerWalkR, d, BOWL.innerWalkY));
  if (i > 0) addEdge(`I${i - 1}`, `I${i}`, "inner", { curved: true });
  const stepFree = STEP_FREE_AISLES.includes(i);
  addEdge(`C${i}`, `I${i}`, "aisle", { stairs: !stepFree, name: `Aisle ${i + 1}` });
});

for (const p of POIS) addNode(p.id, p.pos, p.zone !== "gate");

for (const p of POIS) {
  if (p.zone === "gate") {
    const i = RING_DEG.indexOf(p.deg);
    addEdge(`C${i}`, p.id, "gate", { name: p.name });
    addEdge(p.id, `P${i}`, "gate", { name: p.name, stairs: p.stairs ?? false });
  } else if (p.zone === "concourse") {
    const i = AISLE_ANGLES.findIndex(
      (a, k) => p.deg >= a && p.deg <= (AISLE_ANGLES[k + 1] ?? -999),
    );
    addEdge(`C${i}`, p.id, "concourse", { curved: true });
    addEdge(p.id, `C${i + 1}`, "concourse", { curved: true });
  } else {
    const near = RING_DEG.map((d, i) => ({ i, d: Math.abs(normDeg(d - p.deg)) }))
      .sort((x, y) => x.d - y.d)
      .slice(0, 2);
    for (const n of near) addEdge(`P${n.i}`, p.id, "street");
  }
}

// Arena floor: ramp at the south tunnel, stairs on the west and east sides.
addNode("FS", polar(32, 0));
addNode("FW", polar(32, -75));
addNode("FE", polar(32, 75));
addNode("FBw", { x: -17, y: 0, z: 24 });
addNode("FBe", { x: 17, y: 0, z: 24 });
addNode("FXw", { x: -21, y: 0, z: 12 });
addNode("FXe", { x: 21, y: 0, z: 12 });
addNode("FPw", { x: -21, y: 0, z: -9 });
addNode("FPe", { x: 21, y: 0, z: -9 });
addEdge("I6", "FS", "ramp", { name: "South Floor Ramp" });
addEdge("I3", "FW", "fstairs", { stairs: true, name: "West floor stairs" });
addEdge("I9", "FE", "fstairs", { stairs: true, name: "East floor stairs" });
for (const [a, b] of [
  ["FS", "FBw"],
  ["FS", "FBe"],
  ["FBw", "FXw"],
  ["FBe", "FXe"],
  ["FXw", "FPw"],
  ["FXe", "FPe"],
  ["FW", "FXw"],
  ["FE", "FXe"],
] as const)
  addEdge(a, b, "floor");

for (const s of SECTIONS) {
  if (s.shape.kind === "rect") {
    addNode(s.id, { x: s.center.x, y: 0, z: s.center.z }, true);
    const [w, e] = s.id === "PIT" ? ["FPw", "FPe"] : s.id === "FLA" ? ["FXw", "FXe"] : ["FBw", "FBe"];
    addEdge(w, s.id, "floor");
    addEdge(s.id, e, "floor");
  } else {
    const k = Number(s.id.slice(1)) - 1;
    const mid = (s.shape.a0 + s.shape.a1) / 2;
    const upper = s.tier === "upper";
    addNode(s.id, upper ? polar(54.5, mid, 11.2) : polar(49, mid, 8.1), true);
    addEdge(`I${k}`, s.id, "seat", { curved: true, stairs: !s.accessible });
    addEdge(s.id, `I${k + 1}`, "seat", { curved: true, stairs: !s.accessible });
  }
}

export const NODE_POS = (id: string): Vec3 | null => nodes.get(id)?.pos ?? null;

// ---- Naming ----
export function placeName(id: string): string {
  return POI_BY_ID[id]?.name ?? SECTION_BY_ID[id]?.name ?? id;
}

const HEADINGS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
function heading(a: Vec3, b: Vec3): string {
  const bearing = Math.atan2(b.x - a.x, -(b.z - a.z)) / DEG;
  return HEADINGS[((Math.round(bearing / 45) % 8) + 8) % 8] ?? "north";
}

// ---- Route finding ----
export interface RouteStep {
  kind: EdgeKind;
  via: string;
  text: string;
  landmark: string | null;
  meters: number;
  seconds: number;
  stairs: boolean;
  from: number;
  to: number;
}
export type RouteResult =
  | {
      ok: true;
      startId: string;
      destId: string;
      points: Vec3[];
      steps: RouteStep[];
      meters: number;
      seconds: number;
      hasStairs: boolean;
    }
  | { ok: false; reason: string };

interface Hop {
  edge: GEdge;
  from: string;
  to: string;
}

function shortestPaths(start: string, stepFree: boolean) {
  const cost = new Map<string, number>([[start, 0]]);
  const prev = new Map<string, Hop>();
  const done = new Set<string>();
  for (;;) {
    let cur: string | null = null;
    let best = Infinity;
    for (const [id, c] of cost) {
      if (!done.has(id) && c < best) {
        best = c;
        cur = id;
      }
    }
    if (cur === null) break;
    done.add(cur);
    if (cur !== start && nodes.get(cur)?.terminal) continue; // never walk through a place
    for (const edge of adj.get(cur) ?? []) {
      if (stepFree && edge.stairs) continue;
      const to = edge.a === cur ? edge.b : edge.a;
      const c = best + edge.seconds;
      if (c < (cost.get(to) ?? Infinity)) {
        cost.set(to, c);
        prev.set(to, { edge, from: cur, to });
      }
    }
  }
  return { cost, prev };
}

function describe(group: Hop[], isLast: boolean): { text: string; landmark: string | null } {
  const first = group[0] as Hop;
  const last = group[group.length - 1] as Hop;
  const A = nodes.get(first.from) as GNode;
  const B = nodes.get(last.to) as GNode;
  const dir = heading(A.pos, B.pos);
  const kind = first.edge.kind;
  const endName = POI_BY_ID[last.to] || SECTION_BY_ID[last.to] ? placeName(last.to) : null;
  const inward = B.r < A.r;
  switch (kind) {
    case "street":
      return endName
        ? { text: `Walk ${dir} to ${endName}`, landmark: endName }
        : { text: `Leave ${placeName(first.from)} and walk ${dir} to the plaza path`, landmark: "Plaza path lamp posts" };
    case "plaza":
      return { text: `Follow the plaza path ${dir} around the arena`, landmark: null };
    case "gate": {
      const stairs = group.some((h) => h.edge.stairs);
      const verb = isLast ? (inward ? "Go in to" : "Head out to") : inward ? "Enter through" : "Exit through";
      return {
        text: `${verb} ${first.edge.name}${stairs ? " (plaza steps)" : ""}`,
        landmark: `Mint arch marked ${first.edge.name.split(" · ")[0] ?? ""}`,
      };
    }
    case "concourse": {
      const lo = Math.min(A.deg, B.deg);
      const hi = Math.max(A.deg, B.deg);
      const spansNorth = hi - lo > 180;
      const passed = spansNorth
        ? []
        : POIS.filter((p) => p.zone === "concourse" && p.deg > lo + 0.5 && p.deg < hi - 0.5 && p.id !== last.to);
      const past = passed.slice(0, 2).map((p) => p.name);
      return {
        text: `Walk ${dir} along the Outer Concourse${endName ? ` to ${endName}` : ""}`,
        landmark: past.length ? `You pass ${past.join(" and ")}` : endName ? "On the outer wall side" : null,
      };
    }
    case "aisle": {
      const how = first.edge.stairs ? "stairs" : "ramp";
      return {
        text: inward
          ? `Take ${first.edge.name} (${how}) in to the Inner Walkway`
          : `Take ${first.edge.name} (${how}) out to the Outer Concourse`,
        landmark: `${first.edge.name} sign overhead`,
      };
    }
    case "inner":
      return { text: `Follow the Inner Walkway ${dir}`, landmark: null };
    case "seat": {
      const sec = SECTION_BY_ID[last.to];
      if (!sec) return { text: `Leave ${placeName(first.from)} up to the Inner Walkway`, landmark: null };
      if (sec.tier === "upper")
        return {
          text: sec.accessible
            ? `${sec.name} — take the lift up to the accessible row`
            : `${sec.name} — climb the block stairs to your row`,
          landmark: `Section ${sec.short} banner`,
        };
      return {
        text: sec.accessible
          ? `${sec.name} — level access to the wheelchair platform`
          : `${sec.name} — enter at the top row, seats step down`,
        landmark: `Section ${sec.short} banner`,
      };
    }
    case "ramp":
      return {
        text: inward ? "Take the South Floor Ramp down to the arena floor" : "Take the South Floor Ramp up to the Inner Walkway",
        landmark: "Tunnel between Sections 106 and 107",
      };
    case "fstairs":
      return {
        text: inward ? `Take the ${first.edge.name} down to the arena floor` : `Take the ${first.edge.name} up to the Inner Walkway`,
        landmark: null,
      };
    default:
      return {
        text: endName ? `Walk along the floor side aisle to ${endName}` : "Walk along the floor side aisle",
        landmark: endName && TOWER_NOTE[last.to] ? (TOWER_NOTE[last.to] ?? null) : null,
      };
  }
}
const TOWER_NOTE: Record<string, string> = {
  FLB: "Behind the sound & camera tower",
  FLA: "Between the two speaker towers",
  PIT: "In front of the stage runway",
};

function buildRoute(start: string, dest: string, prev: Map<string, Hop>): RouteResult {
  const hops: Hop[] = [];
  let cur = dest;
  while (cur !== start) {
    const h = prev.get(cur);
    if (!h) return { ok: false, reason: "No connected route found." };
    hops.unshift(h);
    cur = h.from;
  }
  const groups: Hop[][] = [];
  for (const h of hops) {
    const g = groups[groups.length - 1];
    const g0 = g?.[0];
    if (g && g0 && g0.edge.kind === h.edge.kind && g0.edge.name === h.edge.name) g.push(h);
    else groups.push([h]);
  }
  const points: Vec3[] = [];
  const steps: RouteStep[] = [];
  groups.forEach((g, gi) => {
    const from = Math.max(0, points.length - 1);
    let meters = 0;
    let seconds = 0;
    for (const h of g) {
      const pts = h.edge.a === h.from ? h.edge.pts : [...h.edge.pts].reverse();
      points.push(...(points.length ? pts.slice(1) : pts));
      meters += h.edge.meters;
      seconds += h.edge.seconds;
    }
    const d = describe(g, gi === groups.length - 1);
    steps.push({
      ...d,
      kind: (g[0] as Hop).edge.kind,
      via: (g[0] as Hop).edge.name,
      meters,
      seconds,
      stairs: g.some((h) => h.edge.stairs),
      from,
      to: points.length - 1,
    });
  });
  return {
    ok: true,
    startId: start,
    destId: dest,
    points,
    steps,
    meters: steps.reduce((a, s) => a + s.meters, 0),
    seconds: steps.reduce((a, s) => a + s.seconds, 0),
    hasStairs: steps.some((s) => s.stairs),
  };
}

export function findRoute(start: string, dest: string, stepFree: boolean): RouteResult {
  if (!nodes.has(start) || !nodes.has(dest)) return { ok: false, reason: "Pick a start and a destination." };
  if (start === dest) return { ok: false, reason: "You are already there." };
  const { cost, prev } = shortestPaths(start, stepFree);
  if (!cost.has(dest))
    return {
      ok: false,
      reason: stepFree
        ? `No step-free route to ${placeName(dest)}. Accessible seating is in Sections 104, 106, 107, 109, 206, 207 and Floor B.`
        : "No connected route found.",
    };
  return buildRoute(start, dest, prev);
}

export function findNearest(start: string, candidates: string[], stepFree: boolean): RouteResult {
  if (!nodes.has(start)) return { ok: false, reason: "Pick a start." };
  const { cost, prev } = shortestPaths(start, stepFree);
  const best = candidates
    .filter((c) => c !== start && cost.has(c))
    .sort((a, b) => (cost.get(a) ?? 0) - (cost.get(b) ?? 0))[0];
  if (!best) return { ok: false, reason: stepFree ? "No step-free route to any of these." : "No route found." };
  return buildRoute(start, best, prev);
}

export interface DestCategory {
  id: string;
  label: string;
  ids: string[];
}
const kind = (...k: string[]) => POIS.filter((p) => k.includes(p.kind)).map((p) => p.id);
export const DEST_CATEGORIES: DestCategory[] = [
  { id: "exit", label: "Nearest exit", ids: kind("gate") },
  { id: "food", label: "Food", ids: kind("food") },
  { id: "wc", label: "Washroom", ids: kind("washroom") },
  { id: "wca", label: "Accessible WC", ids: POIS.filter((p) => p.kind === "washroom" && p.accessible).map((p) => p.id) },
  { id: "water", label: "Water", ids: kind("water") },
  { id: "aid", label: "First aid", ids: kind("firstaid") },
  { id: "box", label: "Box office", ids: kind("boxoffice") },
  { id: "help", label: "Help desk", ids: kind("help") },
  { id: "pickup", label: "Pickup", ids: kind("pickup") },
  { id: "parking", label: "Parking", ids: kind("car", "bike") },
  { id: "transit", label: "Transit", ids: kind("metro", "bus") },
];

export const walkMinutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));
