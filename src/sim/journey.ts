// Door-to-seat and seat-to-door timing for the demo event. Pure rules, no React.
// Times are minutes after midnight IST on show day; values past 1440 are after midnight.

export const SHOW = { gatesMin: 17 * 60 + 30, startMin: 19 * 60 + 30, endMin: 22 * 60 + 45, earlyMin: 30 } as const;
export const TICKET_PICKUP_MIN = 15;
export const EXIT_DELAY_MIN = 10;
const TIGHT_MIN = 20;

export type Mode = "local" | "cab" | "metro" | "bus" | "car" | "bike";
export type Traffic = "light" | "normal" | "heavy";
export const TRAFFIC: Record<Traffic, number> = { light: 0.85, normal: 1, heavy: 1.4 };

export interface ModeInfo {
  id: Mode;
  label: string;
  /** Where this mode drops you; car and bike use the chosen lot. */
  poi: string | null;
  road: boolean;
  arriveMin: number; // parking or alighting before you start walking
  waitMin: number; // typical wait before you move after the show
  last: { min: number; label: string; what: string } | null;
  note: string;
}
export const MODES: ModeInfo[] = [
  { id: "local", label: "Local + auto", poi: "PU", road: false, arriveMin: 3, waitMin: 12, last: { min: 24 * 60 + 50, label: "12:50 AM", what: "last local train" }, note: "Local train, then a 10 min auto to the pickup zone." },
  { id: "cab", label: "Cab", poi: "PU", road: true, arriveMin: 2, waitMin: 25, last: null, note: "Dropped at the pickup zone. Long waits after the show." },
  { id: "metro", label: "Metro", poi: "MT", road: false, arriveMin: 3, waitMin: 6, last: { min: 24 * 60 + 40, label: "12:40 AM", what: "last metro" }, note: "Aqua Line to Sagar Vihar, then walk." },
  { id: "bus", label: "Bus", poi: "BS", road: true, arriveMin: 2, waitMin: 10, last: { min: 23 * 60 + 55, label: "11:55 PM", what: "last bus" }, note: "Routes 512 and AS-9 to Arena Road." },
  { id: "car", label: "Car", poi: null, road: true, arriveMin: 10, waitMin: 15, last: null, note: "Park in a car lot. Allow time to queue out." },
  { id: "bike", label: "Bike", poi: null, road: true, arriveMin: 5, waitMin: 5, last: null, note: "Park in a bike lot." },
];
export const MODE_BY_ID = Object.fromEntries(MODES.map((m) => [m.id, m])) as Record<Mode, ModeInfo>;
/** Lot closing times in show-day minutes (car lots 1:00 AM, bike lots 12:30 AM). */
export const LOT_CLOSE_MIN = { car: 25 * 60, bike: 24 * 60 + 30 } as const;

export interface Area {
  id: string;
  name: string;
  lat: number;
  lng: number;
  minutes: Record<Mode, number>;
}
/** Sample areas with made-up one-way travel minutes to the demo arena. */
export const AREAS: Area[] = [
  { id: "vashi", name: "Vashi", lat: 19.077, lng: 72.998, minutes: { local: 30, cab: 25, metro: 22, bus: 35, car: 25, bike: 22 } },
  { id: "panvel", name: "Panvel", lat: 18.989, lng: 73.117, minutes: { local: 40, cab: 35, metro: 42, bus: 50, car: 35, bike: 32 } },
  { id: "thane", name: "Thane", lat: 19.218, lng: 72.978, minutes: { local: 50, cab: 50, metro: 58, bus: 70, car: 50, bike: 45 } },
  { id: "andheri", name: "Andheri", lat: 19.119, lng: 72.847, minutes: { local: 80, cab: 80, metro: 88, bus: 110, car: 80, bike: 70 } },
];
export const MANUAL_AREA = "manual";

/** Nearest sample area, or null when the position is too far for the demo. Coordinates are not kept. */
export function nearestArea(lat: number, lng: number): { id: string; km: number } | null {
  const rad = Math.PI / 180;
  let best: { id: string; km: number } | null = null;
  for (const a of AREAS) {
    const dLat = (a.lat - lat) * rad;
    const dLng = (a.lng - lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat * rad) * Math.cos(a.lat * rad) * Math.sin(dLng / 2) ** 2;
    const km = 2 * 6371 * Math.asin(Math.sqrt(h));
    if (!best || km < best.km) best = { id: a.id, km };
  }
  return best && best.km <= 80 ? best : null;
}

export interface TripInput {
  areaId: string;
  manualMin: number;
  mode: Mode;
  securityMin: number;
  traffic: Traffic;
  ticketPickup: boolean;
  overrunMin: number;
  groupSize: number;
}
export const defaultTrip = (): TripInput => ({
  areaId: "vashi",
  manualMin: 45,
  mode: "metro",
  securityMin: 20,
  traffic: "normal",
  ticketPickup: false,
  overrunMin: 15,
  groupSize: 2,
});

export const areaName = (i: TripInput) => AREAS.find((a) => a.id === i.areaId)?.name ?? "your start";

/** One-way travel minutes. Traffic only slows road modes; late-night returns run in light traffic. */
export function journeyMinutes(i: TripInput, direction: "to" | "back"): number {
  const base = AREAS.find((a) => a.id === i.areaId)?.minutes[i.mode] ?? i.manualMin;
  const factor = direction === "back" ? TRAFFIC.light : TRAFFIC[i.traffic];
  if (i.mode === "local") return Math.round(Math.max(0, base - 10) + 10 * factor);
  return Math.round(base * (MODE_BY_ID[i.mode].road ? factor : 1));
}

export interface TimedStep {
  t: number;
  label: string;
}
export interface Outbound {
  leaveBy: number;
  seatedBy: number;
  journeyMin: number;
  steps: TimedStep[];
}

export function planOutbound(
  i: TripInput,
  walk: { toGateMin: number; gateToSeatMin: number },
  names: { drop: string; gate: string; seat: string },
): Outbound {
  const mode = MODE_BY_ID[i.mode];
  const journeyMin = journeyMinutes(i, "to");
  const seatedBy = SHOW.startMin - SHOW.earlyMin;
  const security = seatedBy - walk.gateToSeatMin - i.securityMin;
  const pickup = security - (i.ticketPickup ? TICKET_PICKUP_MIN : 0);
  const walking = pickup - walk.toGateMin;
  const arrive = walking - mode.arriveMin;
  const leaveBy = arrive - journeyMin;
  const steps: TimedStep[] = [
    { t: leaveBy, label: `Leave ${areaName(i)} by ${mode.label.toLowerCase()} (${journeyMin} min)` },
    { t: arrive, label: `Arrive at ${names.drop}${mode.arriveMin >= 5 ? " and park" : ""}` },
    { t: walking, label: `Walk to ${names.gate} (${walk.toGateMin} min)` },
  ];
  if (i.ticketPickup) steps.push({ t: pickup, label: `Collect tickets at the Gate 1 box office (${TICKET_PICKUP_MIN} min)` });
  steps.push(
    { t: security, label: `Security check at ${names.gate} (${i.securityMin} min)` },
    { t: seatedBy, label: `In ${names.seat}, ${SHOW.earlyMin} min before the show` },
    { t: SHOW.startMin, label: "Show starts" },
  );
  return { leaveBy, seatedBy, journeyMin, steps };
}

export interface ReturnWarning {
  level: "tight" | "missed";
  text: string;
}
export interface Return {
  finish: number;
  atDrop: number;
  depart: number;
  home: number;
  steps: TimedStep[];
  warnings: ReturnWarning[];
}

export function planReturn(
  i: TripInput,
  walk: { seatToDropMin: number },
  names: { drop: string; seat: string },
  lotCloseMin: number | null,
  clock: (min: number) => string,
): Return {
  const mode = MODE_BY_ID[i.mode];
  const finish = SHOW.endMin + i.overrunMin;
  const atDrop = finish + EXIT_DELAY_MIN + walk.seatToDropMin;
  const warnings: ReturnWarning[] = [];
  let depart = atDrop + mode.waitMin;
  if (mode.last) {
    const slack = mode.last.min - atDrop;
    if (slack < 0) {
      warnings.push({ level: "missed", text: `You'd reach ${names.drop} at ${clock(atDrop)}, after the ${mode.last.what} at ${mode.last.label}. Leave earlier or switch to a cab.` });
    } else {
      depart = Math.min(depart, mode.last.min);
      if (slack < TIGHT_MIN)
        warnings.push({ level: "tight", text: `Only ${slack} min to spare before the ${mode.last.what} at ${mode.last.label}.` });
    }
  }
  if (lotCloseMin !== null) {
    const slack = lotCloseMin - depart;
    if (slack < 0) warnings.push({ level: "missed", text: `${names.drop} closes at ${clock(lotCloseMin)}, before you'd get out at ${clock(depart)}.` });
    else if (slack < TIGHT_MIN) warnings.push({ level: "tight", text: `Only ${slack} min to spare before ${names.drop} closes at ${clock(lotCloseMin)}.` });
  }
  const home = depart + journeyMinutes(i, "back");
  return {
    finish,
    atDrop,
    depart,
    home,
    warnings,
    steps: [
      { t: finish, label: i.overrunMin ? `Show ends (with ${i.overrunMin} min overrun)` : "Show ends" },
      { t: finish + EXIT_DELAY_MIN, label: `Out of ${names.seat} with the crowd (${EXIT_DELAY_MIN} min)` },
      { t: atDrop, label: `Reach ${names.drop} (${walk.seatToDropMin} min walk)` },
      { t: depart, label: `Set off by ${mode.label.toLowerCase()}` },
      { t: home, label: `Back in ${areaName(i)}` },
    ],
  };
}
