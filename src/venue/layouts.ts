// Illustrative venue layouts for every physical demo listing other than the flagship concert:
// an arena with a pitch, an auditorium, a cinema hall, open grounds and a small activity site.
// Plain data and geometry (no React, no three.js): the 3D view, the 2D map and the route steps all read it.
// Units are metres; x runs left to right, z runs from the stage or screen (negative) towards the back.
import { AISLE_AFTER } from "@/catalog/together";
import { SEATS_PER_ROW, SEAT_ROWS, seatClass, SEAT_CLASS_LABEL, type EventListing, type Listing, type SeatClass } from "@/catalog/data";

export type LayoutKind = "stadium" | "auditorium" | "cinema" | "grounds" | "site";
export type Shape = { type: "box"; x: number; z: number; w: number; d: number } | { type: "arc"; r0: number; r1: number; a0: number; a1: number };
export interface Zone {
  id: string;
  name: string;
  note: string;
  shape: Shape;
  /** Floor height at the edge nearest the focus, and at the far edge. */
  y0: number;
  y1: number;
  center: { x: number; z: number };
  eye: { x: number; y: number; z: number };
  node: string;
  price: number | null;
  soldOut: boolean;
}
export type SpotKind = "gate" | "exit" | "food" | "washroom" | "accessible" | "water" | "firstaid" | "help";
export interface Spot {
  id: string;
  kind: SpotKind;
  name: string;
  short: string;
  x: number;
  z: number;
  node: string;
}
export interface Focus {
  kind: "stage" | "screen" | "pitch-oval" | "pitch-rect" | "activity";
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}
export interface Seat {
  id: string;
  x: number;
  y: number;
  z: number;
}
export interface Aisle {
  name: string;
  x: number;
  w: number;
  /** One step per row: where it sits and how high its top is. */
  steps: { z: number; d: number; top: number }[];
}
export interface Layout {
  kind: LayoutKind;
  /** Plain name of the layout type, e.g. "Auditorium layout". */
  title: string;
  /** True when choosing a zone is the same as choosing a ticket type. */
  zonesAreTiers: boolean;
  focus: Focus;
  zones: Zone[];
  spots: Spot[];
  seats: Seat[];
  /** Walkways between seats, one stepped box per row, drawn over the seating blocks. */
  aisles: Aisle[];
  nodes: Record<string, { x: number; z: number; label: string }>;
  edges: [string, string][];
  /** Half-width and half-depth that contain everything. */
  extent: { x: number; z: number };
}

export const SPOT_LABEL: Record<SpotKind, string> = { gate: "Entry gate", exit: "Exit", food: "Food and drinks", washroom: "Washroom", accessible: "Accessible washroom", water: "Drinking water", firstaid: "First aid", help: "Help desk" };
const SHORT: Record<SpotKind, string> = { gate: "IN", exit: "EXIT", food: "FOOD", washroom: "WC", accessible: "WC♿", water: "H2O", firstaid: "AID", help: "HELP" };

class Builder {
  nodes: Layout["nodes"] = {};
  edges: [string, string][] = [];
  spots: Spot[] = [];
  zones: Zone[] = [];
  node(id: string, x: number, z: number, label = "") {
    this.nodes[id] = { x, z, label };
    return id;
  }
  link(...ids: string[]) {
    for (let i = 1; i < ids.length; i++) {
      const a = ids[i - 1];
      const b = ids[i];
      if (a && b) this.edges.push([a, b]);
    }
  }
  spot(kind: SpotKind, name: string, x: number, z: number, attach: string) {
    const id = `${kind}-${this.spots.filter((s) => s.kind === kind).length + 1}`;
    this.node(id, x, z, name);
    this.link(id, attach);
    this.spots.push({ id, kind, name, short: SHORT[kind], x, z, node: id });
  }
  box(id: string, name: string, note: string, x: number, z: number, w: number, d: number, y0: number, y1: number, focus: Focus, price: number | null, soldOut: boolean, attach: string[]) {
    const node = this.node(`zone-${id}`, x, z + d / 2 + 0.6, name);
    for (const a of attach) this.link(node, a);
    this.zones.push({ id, name, note, shape: { type: "box", x, z, w, d }, y0, y1, center: { x, z }, eye: { x, y: (y0 + y1) / 2 + 1.3, z: z + d * 0.1 }, node, price, soldOut });
    void focus;
  }
}
const tiersByPrice = (e: EventListing) => [...e.tiers].sort((a, b) => b.price - a.price);

function hall(focus: Focus, rows: { id: string; name: string; note: string; price: number | null; soldOut: boolean }[], kind: "auditorium" | "cinema", depth: number): Builder & { end: number } {
  const b = new Builder() as Builder & { end: number };
  const half = 11;
  let z = -6;
  const foyerZ = z + rows.length * depth + 6;
  b.node("foyer-l", -half - 2.5, foyerZ, "the foyer");
  b.node("foyer-m", 0, foyerZ, "the foyer");
  b.node("foyer-r", half + 2.5, foyerZ, "the foyer");
  b.link("foyer-l", "foyer-m", "foyer-r");
  let prevL = "foyer-l";
  let prevR = "foyer-r";
  const made: { l: string; r: string }[] = [];
  for (let k = rows.length - 1; k >= 0; k--) {
    const zc = -6 + k * depth + depth / 2;
    const l = b.node(`aisle-l${k}`, -half - 2.5, zc, "the left aisle");
    const r = b.node(`aisle-r${k}`, half + 2.5, zc, "the right aisle");
    b.link(prevL, l);
    b.link(prevR, r);
    prevL = l;
    prevR = r;
    made[k] = { l, r };
  }
  rows.forEach((row, k) => {
    const rise = kind === "cinema" ? 0.38 * (depth / 1.6) : 1.5;
    b.box(row.id, row.name, row.note, 0, z + depth / 2 - 0.4, half * 2, depth - 0.8, 0.3 + k * rise, 0.3 + (k + 1) * rise, focus, row.price, row.soldOut, []);
    const zn = b.zones[b.zones.length - 1];
    const m = made[k];
    if (zn && m) {
      b.nodes[zn.node] = { x: 0, z: zn.center.z, label: zn.name };
      b.link(m.l, zn.node, m.r);
    }
    z += depth;
  });
  b.node("front-l", -half - 2.5, -8.5, "the front of the hall");
  b.node("front-r", half + 2.5, -8.5, "the front of the hall");
  b.link(prevL, "front-l");
  b.link(prevR, "front-r");
  b.spot("gate", "Door A", -half - 2.5, foyerZ + 5, "foyer-l");
  b.spot("gate", "Door B", half + 2.5, foyerZ + 5, "foyer-r");
  b.spot("exit", "Fire exit, front left", -half - 6, -8.5, "front-l");
  b.spot("exit", "Fire exit, front right", half + 6, -8.5, "front-r");
  b.spot("food", kind === "cinema" ? "Snack counter" : "Foyer café", -5, foyerZ + 4.5, "foyer-m");
  b.spot("washroom", "Washrooms", 5, foyerZ + 4.5, "foyer-m");
  b.spot("accessible", "Accessible washroom", 9.5, foyerZ + 4.5, "foyer-r");
  b.spot("water", "Water point", -9.5, foyerZ + 4.5, "foyer-l");
  b.spot("help", kind === "cinema" ? "Usher desk" : "Box office and help", 0, foyerZ + 5, "foyer-m");
  b.spot("firstaid", "First aid", half + 6.5, foyerZ, "foyer-r");
  b.end = foyerZ + 7;
  return b;
}

function finish(b: Builder, kind: LayoutKind, title: string, zonesAreTiers: boolean, focus: Focus, seats: Seat[] = [], aisles: Aisle[] = []): Layout {
  let ex = 0;
  let ez = 0;
  for (const n of Object.values(b.nodes)) {
    ex = Math.max(ex, Math.abs(n.x));
    ez = Math.max(ez, Math.abs(n.z));
  }
  for (const z of b.zones) if (z.shape.type === "arc") ex = ez = Math.max(ex, ez, z.shape.r1);
  ez = Math.max(ez, Math.abs(focus.z) + focus.d / 2);
  return { kind, title, zonesAreTiers, focus, zones: b.zones, spots: b.spots, seats, aisles, nodes: b.nodes, edges: b.edges, extent: { x: ex + 5, z: ez + 5 } };
}

export const CINEMA_CLASSES: SeatClass[] = ["classic", "prime", "recliner"];
/** A cinema hall: screen at the front, rows A to H rising towards the back. */
export function cinemaLayout(prices: Record<SeatClass, number> | null): Layout {
  const focus: Focus = { kind: "screen", name: "Screen", x: 0, z: -11, w: 20, d: 0.5, h: 8 };
  const rowsPer = (c: SeatClass) => SEAT_ROWS.filter((r) => seatClass(r) === c).length;
  const b = new Builder();
  const pitch = 1.6;
  const half = 11;
  const foyerZ = -6 + SEAT_ROWS.length * pitch + 6;
  b.node("foyer-l", -half - 2.5, foyerZ, "the foyer");
  b.node("foyer-m", 0, foyerZ, "the foyer");
  b.node("foyer-r", half + 2.5, foyerZ, "the foyer");
  b.link("foyer-l", "foyer-m", "foyer-r");
  let row = 0;
  const sides: { l: string; r: string; zc: number }[] = [];
  for (const c of CINEMA_CLASSES) {
    const n = rowsPer(c);
    const z0 = -6 + row * pitch;
    const zc = z0 + (n * pitch) / 2;
    const l = b.node(`aisle-l-${c}`, -half - 2.5, zc, "the left aisle");
    const r = b.node(`aisle-r-${c}`, half + 2.5, zc, "the right aisle");
    sides.push({ l, r, zc });
    b.box(c, `${SEAT_CLASS_LABEL[c]} rows ${SEAT_ROWS[row]}–${SEAT_ROWS[row + n - 1]}`, c === "classic" ? "Closest to the screen" : c === "prime" ? "Middle of the hall" : "Back rows, widest seats", 0, zc - 0.2, half * 2, n * pitch - 0.4, 0.3 + row * 0.38, 0.3 + (row + n) * 0.38, focus, prices ? prices[c] : null, false, []);
    const zn = b.zones[b.zones.length - 1];
    if (zn) {
      b.nodes[zn.node] = { x: 0, z: zc, label: zn.name };
      b.link(l, zn.node, r);
    }
    row += n;
  }
  b.node("front-l", -half - 2.5, -8.5, "the front of the hall");
  b.node("front-r", half + 2.5, -8.5, "the front of the hall");
  b.link("front-l", ...sides.map((a) => a.l), "foyer-l");
  b.link("front-r", ...sides.map((a) => a.r), "foyer-r");
  b.spot("gate", "Door A", -half - 2.5, foyerZ + 5, "foyer-l");
  b.spot("gate", "Door B", half + 2.5, foyerZ + 5, "foyer-r");
  b.spot("exit", "Fire exit, front left", -half - 6, -8.5, "front-l");
  b.spot("exit", "Fire exit, front right", half + 6, -8.5, "front-r");
  b.spot("food", "Snack counter", -5, foyerZ + 4.5, "foyer-m");
  b.spot("washroom", "Washrooms", 5, foyerZ + 4.5, "foyer-m");
  b.spot("accessible", "Accessible washroom", 9.5, foyerZ + 4.5, "foyer-r");
  b.spot("water", "Water point", -9.5, foyerZ + 4.5, "foyer-l");
  b.spot("help", "Usher desk", 0, foyerZ + 5, "foyer-m");
  b.spot("firstaid", "First aid", half + 6.5, foyerZ, "foyer-r");
  // Seats sit either side of a centre aisle after seat AISLE_AFTER, the same aisle the seat picker shows.
  const SEAT_GAP = 1.55;
  const AISLE_W = 1.7;
  const seatX = (i: number) => (i - (SEATS_PER_ROW - 1) / 2) * SEAT_GAP + (i < AISLE_AFTER ? -AISLE_W / 2 : AISLE_W / 2);
  const seats: Seat[] = SEAT_ROWS.flatMap((r, ri) =>
    Array.from({ length: SEATS_PER_ROW }, (_, i) => ({ id: `${r}${i + 1}`, x: seatX(i), y: 0.3 + (ri + 0.5) * 0.38 + 0.2, z: -6 + ri * pitch + pitch / 2 - 0.2 })),
  );
  const aisle: Aisle = {
    name: `Aisle between seats ${AISLE_AFTER} and ${AISLE_AFTER + 1}`,
    x: (seatX(AISLE_AFTER - 1) + seatX(AISLE_AFTER)) / 2,
    w: AISLE_W,
    // Each step stands a little above the seating block under it, so the two never share a surface.
    steps: SEAT_ROWS.map((_, ri) => ({ z: -6 + ri * pitch + pitch / 2 - 0.2, d: pitch, top: 0.3 + (ri + 1) * 0.38 + 0.16 })),
  };
  return finish(b, "cinema", "Cinema hall layout", false, focus, seats, [aisle]);
}

const ACTIVITY_FOCUS: Record<string, string> = { "ev-kayak": "Launch jetty and creek", "ev-pottery": "Wheel room", "ev-skydeck": "Viewing deck", "ev-illusion": "Gallery rooms" };

/** The layout for an event, or null for the flagship concert, which has its own full venue. */
export function eventLayout(e: EventListing): Layout | null {
  if (e.concert) return null;
  const tiers = tiersByPrice(e).map((t) => ({ id: t.id, name: t.name, note: t.note ?? "", price: t.price, soldOut: t.soldOut === true }));
  if (e.hall === 1) {
    const focus: Focus = { kind: "stage", name: "Stage", x: 0, z: -13, w: 20, d: 7, h: 1.2 };
    return finish(hall(focus, tiers, "auditorium", 8), "auditorium", "Auditorium layout", true, focus);
  }
  if (e.hall === 0) {
    const cricket = e.tags.includes("Cricket");
    const focus: Focus = cricket ? { kind: "pitch-oval", name: "Pitch", x: 0, z: 0, w: 64, d: 56, h: 0 } : { kind: "pitch-rect", name: "Pitch", x: 0, z: 0, w: 62, d: 40, h: 0 };
    const b = new Builder();
    const R = 66;
    const ring = Array.from({ length: 12 }, (_, i) => b.node(`ring-${i}`, R * Math.cos((i * 30 * Math.PI) / 180), R * Math.sin((i * 30 * Math.PI) / 180), "the outer concourse"));
    b.link(...ring, ring[0] ?? "");
    // The dearest tier gets the smallest arc; the cheapest wraps most of the bowl.
    const weights = tiers.map((_, i) => i + 1);
    const total = weights.reduce((a, c) => a + c, 0);
    let a = -90 - (360 * (weights[0] ?? 1)) / total / 2;
    tiers.forEach((t, i) => {
      const span = (360 * (weights[i] ?? 1)) / total;
      const a0 = a + 2;
      const a1 = a + span - 2;
      const mid = ((a0 + a1) / 2) * (Math.PI / 180);
      const node = b.node(`zone-${t.id}`, 60 * Math.cos(mid), 60 * Math.sin(mid), t.name);
      const near = [...ring].sort((p, q) => Math.hypot((b.nodes[p]?.x ?? 0) - 60 * Math.cos(mid), (b.nodes[p]?.z ?? 0) - 60 * Math.sin(mid)) - Math.hypot((b.nodes[q]?.x ?? 0) - 60 * Math.cos(mid), (b.nodes[q]?.z ?? 0) - 60 * Math.sin(mid)));
      b.link(node, near[0] ?? "");
      b.link(node, near[1] ?? "");
      b.zones.push({ id: t.id, name: t.name, note: t.note, shape: { type: "arc", r0: 38, r1: 58, a0, a1 }, y0: 1.5, y1: 13, center: { x: 48 * Math.cos(mid), z: 48 * Math.sin(mid) }, eye: { x: 50 * Math.cos(mid), y: 9.5, z: 50 * Math.sin(mid) }, node, price: t.price, soldOut: t.soldOut });
      a += span;
    });
    const out = (i: number, r: number) => ({ x: r * Math.cos((i * 30 * Math.PI) / 180), z: r * Math.sin((i * 30 * Math.PI) / 180) });
    const put = (kind: SpotKind, name: string, i: number, r = 74) => b.spot(kind, name, out(i, r).x, out(i, r).z, `ring-${i}`);
    put("gate", "Gate 1 (south)", 3, 78);
    put("gate", "Gate 2 (west)", 6, 78);
    put("gate", "Gate 3 (north)", 9, 78);
    put("gate", "Gate 4 (east)", 0, 78);
    put("exit", "South-east exit", 1, 78);
    put("exit", "North-west exit", 7, 78);
    put("food", "Food court, south", 2);
    put("food", "Food court, north", 8);
    put("washroom", "Washrooms, west", 5);
    put("washroom", "Washrooms, east", 11);
    put("accessible", "Accessible washroom", 4);
    put("water", "Water point", 10);
    put("firstaid", "First aid room", 4, 70);
    put("help", "Help desk", 3, 71);
    return finish(b, "stadium", "Stadium layout", true, focus);
  }
  const site = typeof e.hall === "string";
  const focus: Focus = site ? { kind: "activity", name: ACTIVITY_FOCUS[e.id] ?? "Activity area", x: 0, z: -20, w: 30, d: 16, h: 0.4 } : { kind: "stage", name: "Stage", x: 0, z: -34, w: 26, d: 9, h: 1.6 };
  const b = new Builder();
  const rows = site
    ? [{ id: "main", name: "Group meeting point", note: "Where each slot gathers before starting", price: null, soldOut: false }, { id: "wait", name: "Waiting lounge", note: "Seating for companions", price: null, soldOut: false }]
    : tiers;
  const depth = site ? 9 : 15;
  let z = site ? -9 : -26;
  const spineTop = b.node("spine-0", 0, z - 1.5, "the central path");
  let prev = spineTop;
  const lanes: string[] = [];
  rows.forEach((r, k) => {
    const raised = /deck|lounge|raised/i.test(`${r.name} ${r.note}`) && !site;
    const zc = z + depth / 2;
    b.box(r.id, r.name, r.note, raised ? 30 : 0, raised ? -18 : zc, raised ? 14 : 44, raised ? 18 : depth - 2, raised ? 2.2 : 0.15, raised ? 2.2 : 0.15, focus, r.price, r.soldOut, []);
    const zn = b.zones[b.zones.length - 1];
    if (!raised) {
      const s = b.node(`spine-${k + 1}`, 0, z + depth - 0.5, "the central path");
      b.link(prev, s);
      prev = s;
      lanes.push(s);
      if (zn) {
        b.nodes[zn.node] = { x: 0, z: zc, label: zn.name };
        b.link(zn.node, s);
      }
      z += depth;
    } else if (zn) {
      b.nodes[zn.node] = { x: 21, z: -12, label: zn.name };
      b.link(zn.node, spineTop);
    }
  });
  const southZ = z + 6;
  b.node("lane-w", -30, southZ, "the west lane");
  b.node("lane-m", 0, southZ, "the entrance plaza");
  b.node("lane-e", 30, southZ, "the east lane");
  b.link("lane-w", "lane-m", "lane-e");
  b.link(prev, "lane-m");
  b.node("side-w", -30, -6, "the west lane");
  b.node("side-e", 30, 4, "the east lane");
  b.link("lane-w", "side-w");
  b.link("lane-e", "side-e");
  b.spot("gate", site ? "Entrance and check-in" : "Main entry gate", 0, southZ + 7, "lane-m");
  if (!site) b.spot("gate", "West entry gate", -38, southZ, "lane-w");
  b.spot("exit", site ? "Exit" : "East exit gate", 38, southZ, "lane-e");
  b.spot("food", site ? "Café counter" : "Food stalls", 36, 4, "side-e");
  b.spot("washroom", "Washrooms", -36, -6, "side-w");
  b.spot("accessible", "Accessible washroom", -36, 0, "side-w");
  b.spot("water", "Water point", -12, southZ + 4, "lane-m");
  b.spot("firstaid", site ? "First aid kit and staff" : "First aid tent", 12, southZ + 4, "lane-m");
  b.spot("help", site ? "Front desk" : "Help tent", -22, southZ + 4, "lane-w");
  return finish(b, site ? "site" : "grounds", site ? "Site layout" : "Open-ground layout", !site, focus);
}

/** Whether a listing has a venue view at all (physical events and screenings). */
export const hasVenueView = (l: Listing) => (l.kind === "event" && !l.concert) || (l.kind === "movie" && l.status === "now");

export interface LayoutRoute {
  points: { x: number; z: number }[];
  metres: number;
  minutes: number;
  steps: string[];
}
/** Shortest walk between two points of a layout along its paths. */
export function routeBetween(l: Layout, from: string, to: string): LayoutRoute | null {
  if (!l.nodes[from] || !l.nodes[to]) return null;
  const adj = new Map<string, { id: string; w: number }[]>();
  for (const [a, b] of l.edges) {
    const A = l.nodes[a];
    const B = l.nodes[b];
    if (!A || !B) continue;
    const w = Math.hypot(A.x - B.x, A.z - B.z);
    adj.set(a, [...(adj.get(a) ?? []), { id: b, w }]);
    adj.set(b, [...(adj.get(b) ?? []), { id: a, w }]);
  }
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string>();
  const open = new Set([from]);
  while (open.size) {
    let cur = "";
    let best = Infinity;
    for (const id of open) if ((dist.get(id) ?? Infinity) < best) [cur, best] = [id, dist.get(id) ?? Infinity];
    open.delete(cur);
    if (cur === to) break;
    for (const e of adj.get(cur) ?? []) {
      const d = best + e.w;
      if (d < (dist.get(e.id) ?? Infinity)) {
        dist.set(e.id, d);
        prev.set(e.id, cur);
        open.add(e.id);
      }
    }
  }
  if (!dist.has(to)) return null;
  const ids = [to];
  while (ids[0] !== from) {
    const p = prev.get(ids[0] ?? "");
    if (!p) return null;
    ids.unshift(p);
  }
  const names = ids.map((id) => l.nodes[id]?.label ?? "").filter((n, i, all) => n && n !== all[i - 1]);
  const steps = names.map((n, i) => (i === 0 ? `Start at ${n}` : i === names.length - 1 ? `Arrive at ${n}` : `Go along ${n}`));
  const metres = Math.round(dist.get(to) ?? 0);
  return { points: ids.flatMap((id) => (l.nodes[id] ? [{ x: l.nodes[id].x, z: l.nodes[id].z }] : [])), metres, minutes: Math.max(1, Math.round(metres / 54)), steps };
}
/** The nearest place of a kind from a starting point. */
export function nearestSpot(l: Layout, from: string, kind: SpotKind): { spot: Spot; route: LayoutRoute } | null {
  let best: { spot: Spot; route: LayoutRoute } | null = null;
  for (const spot of l.spots.filter((s) => s.kind === kind)) {
    const route = routeBetween(l, from, spot.node);
    if (route && (!best || route.metres < best.route.metres)) best = { spot, route };
  }
  return best;
}
