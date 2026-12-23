// Pure venue model for the demo arena: geometry, sections, places and sightlines.
// No React or three.js imports, so it is unit-testable and shared by the 3D and 2D maps.

export const DEG = Math.PI / 180;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Angle 0 is due south (+z), stage sits at the north end (-z), east is +x. */
export const polar = (r: number, deg: number, y = 0): Vec3 => ({
  x: r * Math.sin(deg * DEG),
  y,
  z: r * Math.cos(deg * DEG),
});

export const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export const EVENT = {
  app: "Milo",
  artist: "Aarohi Sen",
  tour: "Neon Monsoon Tour",
  venue: "Sagarika Arena",
  city: "Navi Mumbai",
  dateLabel: "Sat 16 Jan 2027",
  timeLabel: "7:30 PM IST",
  doorsLabel: "Doors 5:30 PM",
  endLabel: "10:45 PM IST",
  startUtc: "2027-01-16T14:00:00Z",
  endUtc: "2027-01-16T17:15:00Z",
  gatesClock: "5:30 PM",
  startClock: "7:30 PM",
  endClock: "10:45 PM",
  demoLabel: "Demo event • simulated data",
} as const;

export type Tier = "floor" | "lower" | "upper";
export type GateId = "G1" | "G2" | "G3" | "G4";

export interface ArcShape {
  kind: "arc";
  a0: number;
  a1: number;
  r0: number;
  r1: number;
  y0: number;
  y1: number;
  rows: number;
}
export interface RectShape {
  kind: "rect";
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface Section {
  id: string;
  name: string;
  short: string;
  tier: Tier;
  price: number;
  capacity: number;
  accessible: boolean;
  standing: boolean;
  gate: GateId;
  shape: ArcShape | RectShape;
  center: Vec3;
  label: Vec3;
  eyes: Vec3[];
}

export const AISLE_ANGLES: number[] = Array.from({ length: 13 }, (_, i) => -150 + 25 * i);
export const STEP_FREE_AISLES = [2, 4, 6, 8, 10];
export const BOWL = {
  lower: { r0: 35, r1: 50, y0: 1.2, y1: 8, rows: 10 },
  upper: { r0: 53, r1: 70, y0: 10.5, y1: 23, rows: 12 },
  innerWalkR: 51.5,
  innerWalkY: 8.4,
  concourseR: 77,
  wallR: 84,
  plazaR: 96,
  floorR: 34,
} as const;

export const STAGE = { x0: -15, x1: 15, z0: -30, z1: -19, h: 1.6 } as const;
export const STAGE_FOCUS: Vec3 = { x: 0, y: 4.5, z: -24 };
const STAGE_FRONT: Vec3 = { x: 0, y: 2, z: -19 };

const ACCESSIBLE = new Set(["104", "106", "107", "109", "206", "207", "FLB"]);

function gateFor(mid: number): GateId {
  if (mid > 112.5) return "G4";
  if (mid > 37.5) return "G2";
  if (mid < -37.5) return "G3";
  return "G1";
}

function bowlPrice(tier: "lower" | "upper", mid: number): number {
  const a = Math.abs(mid);
  if (tier === "lower") return a <= 37.5 ? 6500 : a <= 87.5 ? 5200 : a <= 112.5 ? 4200 : 3400;
  return a <= 37.5 ? 3200 : a <= 87.5 ? 2600 : a <= 112.5 ? 2100 : 1600;
}

function buildSections(): Section[] {
  const out: Section[] = [];
  const rect = (
    id: string,
    name: string,
    short: string,
    price: number,
    capacity: number,
    standing: boolean,
    s: Omit<RectShape, "kind">,
  ) => {
    const cx = (s.x0 + s.x1) / 2;
    const cz = (s.z0 + s.z1) / 2;
    const w = s.x1 - s.x0;
    const ey = standing ? 1.65 : 1.25;
    out.push({
      id,
      name,
      short,
      tier: "floor",
      price,
      capacity,
      accessible: ACCESSIBLE.has(id),
      standing,
      gate: "G1",
      shape: { kind: "rect", ...s },
      center: { x: cx, y: 0.3, z: cz },
      label: { x: cx, y: 3.2, z: cz },
      eyes: [-0.3, 0, 0.3].map((f) => ({ x: cx + w * f, y: ey, z: cz })),
    });
  };
  rect("PIT", "Fan Pit (standing)", "PIT", 12500, 700, true, { x0: -16, x1: 16, z0: -17, z1: -5 });
  rect("FLA", "Floor A", "FL A", 9500, 330, false, { x0: -13, x1: 13, z0: -3, z1: 8 });
  rect("FLB", "Floor B", "FL B", 7000, 280, false, { x0: -13, x1: 13, z0: 16, z1: 27 });

  for (const tier of ["lower", "upper"] as const) {
    const b = BOWL[tier];
    for (let k = 0; k < 12; k++) {
      const a0 = (AISLE_ANGLES[k] ?? 0) + 1.6;
      const a1 = (AISLE_ANGLES[k + 1] ?? 0) - 1.6;
      const mid = (a0 + a1) / 2;
      const id = String((tier === "lower" ? 101 : 201) + k);
      const rm = (b.r0 + b.r1) / 2;
      const ym = (b.y0 + b.y1) / 2;
      const w = a1 - a0;
      out.push({
        id,
        name: `Section ${id}`,
        short: id,
        tier,
        price: bowlPrice(tier, mid),
        capacity: tier === "lower" ? 220 : 380,
        accessible: ACCESSIBLE.has(id),
        standing: false,
        gate: gateFor(mid),
        shape: { kind: "arc", a0, a1, ...b },
        center: polar(rm, mid, ym),
        label: polar(rm, mid, b.y1 + 2.6),
        eyes: [a0 + w * 0.2, mid, a1 - w * 0.2].map((a) => polar(rm, a, ym + 1.2)),
      });
    }
  }
  return out;
}

export const SECTIONS: Section[] = buildSections();
export const SECTION_BY_ID: Record<string, Section> = Object.fromEntries(
  SECTIONS.map((s) => [s.id, s]),
);
export const sectionMidAngle = (s: Section) =>
  s.shape.kind === "arc" ? (s.shape.a0 + s.shape.a1) / 2 : 0;

// ---------- Towers and sightlines ----------

export interface Tower {
  id: string;
  name: string;
  min: Vec3;
  max: Vec3;
}

export const TOWERS: Tower[] = [
  {
    id: "foh",
    name: "sound & camera tower",
    min: { x: -3.5, y: 0, z: 9.5 },
    max: { x: 3.5, y: 8.5, z: 14.5 },
  },
  {
    id: "delay-w",
    name: "west speaker tower",
    min: { x: -17.6, y: 0, z: -2.3 },
    max: { x: -15, y: 9, z: 0.3 },
  },
  {
    id: "delay-e",
    name: "east speaker tower",
    min: { x: 15, y: 0, z: -2.3 },
    max: { x: 17.6, y: 9, z: 0.3 },
  },
];

const SIGHT_TARGETS: Vec3[] = [
  ...[-10, -5, 0, 5, 10].map((x) => ({ x, y: 3.2, z: -23 })),
  ...[-8, 0, 8].map((x) => ({ x, y: 9, z: -29.8 })),
];

/** Slab test: does the segment a→b pass through the box? */
export function segmentHitsBox(a: Vec3, b: Vec3, min: Vec3, max: Vec3): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const k of ["x", "y", "z"] as const) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] < min[k] || a[k] > max[k]) return false;
      continue;
    }
    let lo = (min[k] - a[k]) / d;
    let hi = (max[k] - a[k]) / d;
    if (lo > hi) [lo, hi] = [hi, lo];
    t0 = Math.max(t0, lo);
    t1 = Math.min(t1, hi);
    if (t0 > t1) return false;
  }
  return true;
}

const SIDE_ON_DEG = 75;

export type ViewRating = "clear" | "partial" | "obstructed";

export interface ViewInfo {
  distance: number;
  sideAngle: number;
  blocked: number;
  rating: ViewRating;
  blockers: string[];
  warning: string | null;
  score: number;
}

export function computeView(s: Section): ViewInfo {
  let hits = 0;
  let rays = 0;
  const blockers = new Set<string>();
  for (const eye of s.eyes) {
    for (const target of SIGHT_TARGETS) {
      rays++;
      const hit = TOWERS.find((t) => segmentHitsBox(eye, target, t.min, t.max));
      if (hit) {
        hits++;
        blockers.add(hit.name);
      }
    }
  }
  const blocked = rays ? hits / rays : 0;
  const eye = s.eyes[1] ?? s.center;
  const distance = dist(eye, STAGE_FRONT);
  const sideAngle = Math.atan2(Math.abs(eye.x), eye.z - STAGE_FRONT.z) / DEG;
  const rating: ViewRating = blocked < 0.08 ? "clear" : blocked < 0.35 ? "partial" : "obstructed";
  const names = [...blockers].join(" and ");
  const parts: string[] = [];
  if (rating === "obstructed") parts.push(`Stage largely blocked by the ${names}`);
  else if (rating === "partial") parts.push(`The ${names} clips part of the stage`);
  if (sideAngle > 95) parts.push("Behind the stage line — main screen not visible");
  else if (sideAngle > SIDE_ON_DEG) parts.push("Side-on view — main screen at a sharp angle");
  // Flat floor seating has no rake, so heads in front cost part of the view.
  const flat = s.tier === "floor" && !s.standing ? 30 : 0;
  const score = 100 - blocked * 120 - Math.max(0, sideAngle - 20) * 0.55 - distance * 0.4 - flat;
  return {
    distance,
    sideAngle,
    blocked,
    rating,
    blockers: [...blockers],
    warning: parts.length ? parts.join(". ") : null,
    score,
  };
}

export const VIEW_BY_ID: Record<string, ViewInfo> = Object.fromEntries(
  SECTIONS.map((s) => [s.id, computeView(s)]),
);

export type PickKind = "view" | "value" | "closest" | "accessible";
export const PICK_LABEL: Record<PickKind, string> = {
  view: "Best full view",
  value: "Best value",
  closest: "Closest to stage",
  accessible: "Accessible",
};

/** Recommended sections among those that still have tickets. */
export function computePicks(remaining: Record<string, number>): Record<PickKind, string | null> {
  const open = SECTIONS.filter((s) => (remaining[s.id] ?? 0) > 0);
  const view = (s: Section) => VIEW_BY_ID[s.id] as ViewInfo;
  const best = (list: Section[], f: (s: Section) => number) =>
    list.reduce<Section | null>((b, s) => (!b || f(s) > f(b) ? s : b), null)?.id ?? null;
  const clear = open.filter((s) => view(s).rating === "clear" && view(s).sideAngle <= SIDE_ON_DEG);
  const pool = clear.length ? clear : open;
  const bestView = best(pool, (s) => view(s).score);
  // Value: the cheapest clear, front-facing section other than the best-view pick.
  const others = pool.filter((s) => s.id !== bestView);
  const value = best(others.length ? others : pool, (s) => -s.price + view(s).score / 1000);
  const accessible = open.filter((s) => s.accessible);
  const accessibleOther = accessible.filter((s) => s.id !== bestView && view(s).rating === "clear");
  return {
    view: bestView,
    value,
    closest: best(open, (s) => -view(s).distance),
    accessible: best(accessibleOther.length ? accessibleOther : accessible, (s) => view(s).score),
  };
}

// ---------- Places ----------

export type PoiKind =
  | "gate"
  | "food"
  | "washroom"
  | "water"
  | "firstaid"
  | "boxoffice"
  | "help"
  | "pickup"
  | "car"
  | "bike"
  | "metro"
  | "bus"
  | "meetup";

export interface Poi {
  id: string;
  name: string;
  short: string;
  kind: PoiKind;
  zone: "gate" | "concourse" | "outside";
  r: number;
  deg: number;
  pos: Vec3;
  accessible?: boolean;
  stairs?: boolean;
  note?: string;
  menu?: { item: string; price: number }[];
}

const poi = (
  id: string,
  name: string,
  short: string,
  kind: PoiKind,
  zone: Poi["zone"],
  r: number,
  deg: number,
  extra: Partial<Poi> = {},
): Poi => ({ id, name, short, kind, zone, r, deg, pos: polar(r, deg), ...extra });

export const POIS: Poi[] = [
  poi("G1", "Gate 1 · South", "G1", "gate", "gate", 84, 0, {
    note: "Main entry, step-free. Closest to metro and box office.",
  }),
  poi("G2", "Gate 2 · East", "G2", "gate", "gate", 84, 75, {
    stairs: true,
    note: "Plaza steps outside. Closest to Car Lot P1.",
  }),
  poi("G3", "Gate 3 · West", "G3", "gate", "gate", 84, -75, {
    note: "Step-free. Closest to bike lots and bus stop.",
  }),
  poi("G4", "Gate 4 · North-East", "G4", "gate", "gate", 84, 150, {
    note: "Step-free. Closest to pickup zone.",
  }),
  poi("F1", "Tiffin Lane food court", "Food", "food", "concourse", 80.5, 37.5, {
    menu: [
      { item: "Vada pav", price: 80 },
      { item: "Masala dosa", price: 180 },
      { item: "Paneer kathi roll", price: 220 },
      { item: "Filter coffee", price: 90 },
      { item: "Nimbu soda", price: 70 },
    ],
  }),
  poi("F2", "Chaat Chowk food court", "Food", "food", "concourse", 80.5, -37.5, {
    menu: [
      { item: "Pani puri (6)", price: 120 },
      { item: "Pav bhaji", price: 200 },
      { item: "Samosa (2)", price: 90 },
      { item: "Masala chai", price: 60 },
      { item: "Sweet lassi", price: 110 },
    ],
  }),
  poi("F3", "Kulhad Corner food court", "Food", "food", "concourse", 80.5, 112.5, {
    menu: [
      { item: "Veg biryani bowl", price: 260 },
      { item: "Chicken tikka wrap", price: 280 },
      { item: "Kulhad chai", price: 70 },
      { item: "Cold coffee", price: 150 },
      { item: "Water 500 ml", price: 20 },
    ],
  }),
  poi("W1", "Washrooms South (accessible)", "WC", "washroom", "concourse", 80.5, 12.5, {
    accessible: true,
  }),
  poi("W2", "Washrooms West", "WC", "washroom", "concourse", 80.5, -62.5),
  poi("W3", "Washrooms East", "WC", "washroom", "concourse", 80.5, 62.5),
  poi("W4", "Washrooms North-West (accessible)", "WC", "washroom", "concourse", 80.5, -112.5, {
    accessible: true,
  }),
  poi("W5", "Washrooms North-East", "WC", "washroom", "concourse", 80.5, 137.5),
  poi("H1", "Water point South", "Water", "water", "concourse", 80.5, -12.5, {
    note: "Free drinking water refill.",
  }),
  poi("H2", "Water point East", "Water", "water", "concourse", 80.5, 87.5, {
    note: "Free drinking water refill.",
  }),
  poi("H3", "Water point West", "Water", "water", "concourse", 80.5, -87.5, {
    note: "Free drinking water refill.",
  }),
  poi("FA", "First aid room", "Aid", "firstaid", "concourse", 80.5, -20, {
    note: "Staffed from doors until 30 min after the show.",
  }),
  poi("HD", "Help desk", "Help", "help", "concourse", 80.5, 6, {
    note: "Lost & found, accessibility assistance, seat queries.",
  }),
  poi("BO", "Box office", "Box", "boxoffice", "outside", 101, -12, {
    note: "Ticket pickup and walk-up sales, outside Gate 1.",
  }),
  poi("MP1", "Lamp post M1 · South Plaza", "Meet", "meetup", "outside", 106, 12),
  poi("MP2", "Blue flag pole · West Plaza", "Meet", "meetup", "outside", 104, -80),
  poi("PU", "Pickup zone · cabs & autos", "Pickup", "pickup", "outside", 138, 150),
  poi("P1", "Car Lot P1 · East", "P1", "car", "outside", 172, 80),
  poi("P2", "Car Lot P2 · North-East", "P2", "car", "outside", 215, 122),
  poi("B1", "Bike Lot B1 · South-West", "B1", "bike", "outside", 150, -58),
  poi("B2", "Bike Lot B2 · West", "B2", "bike", "outside", 168, -108),
  poi("MT", "Sagar Vihar Metro · Aqua Line", "Metro", "metro", "outside", 300, 16),
  poi("BS", "Arena Road bus stop", "Bus", "bus", "outside", 185, -28),
];

export const POI_BY_ID: Record<string, Poi> = Object.fromEntries(POIS.map((p) => [p.id, p]));

export const MEETUP_IDS = ["MP1", "MP2", "BO"];

export const formatINR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
