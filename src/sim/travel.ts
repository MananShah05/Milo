// Simulated travel options: transit, separate car and bike lots with live free counts.
export interface TransitOption {
  id: string;
  poiId: string;
  mode: "metro" | "bus";
  name: string;
  line: string;
  lastDeparture: string;
  lastDepartureMin: number; // minutes after midnight on show night (may exceed 24h)
  frequency: string;
  fare: string;
  recommended: boolean;
}
export interface Lot {
  id: string;
  poiId: string;
  type: "car" | "bike";
  name: string;
  capacity: number;
  price: number;
  gate: string;
  closes: string;
}

export const TRANSIT: TransitOption[] = [
  {
    id: "MT",
    poiId: "MT",
    mode: "metro",
    name: "Sagar Vihar Metro",
    line: "Aqua Line towards Belapur and Vashi",
    lastDeparture: "12:40 AM",
    lastDepartureMin: 24 * 60 + 40,
    frequency: "Every 8 min after the show",
    fare: "₹30–60",
    recommended: true,
  },
  {
    id: "BS",
    poiId: "BS",
    mode: "bus",
    name: "Arena Road bus stop",
    line: "Routes 512 and AS-9 towards Panvel and Thane",
    lastDeparture: "11:55 PM",
    lastDepartureMin: 23 * 60 + 55,
    frequency: "Every 15 min",
    fare: "₹15–35",
    recommended: false,
  },
];

export const LOTS: Lot[] = [
  { id: "P1", poiId: "P1", type: "car", name: "Car Lot P1 · East", capacity: 420, price: 300, gate: "Gate 2", closes: "1:00 AM" },
  { id: "P2", poiId: "P2", type: "car", name: "Car Lot P2 · North-East", capacity: 600, price: 200, gate: "Gate 4", closes: "1:00 AM" },
  { id: "B1", poiId: "B1", type: "bike", name: "Bike Lot B1 · South-West", capacity: 350, price: 60, gate: "Gate 3", closes: "12:30 AM" },
  { id: "B2", poiId: "B2", type: "bike", name: "Bike Lot B2 · West", capacity: 250, price: 40, gate: "Gate 3", closes: "12:30 AM" },
];
export const LOT_BY_ID: Record<string, Lot> = Object.fromEntries(LOTS.map((l) => [l.id, l]));

export const initialParking = (): Record<string, number> => ({ P1: 9, P2: 318, B1: 86, B2: 0 });

export function tickParking(free: Record<string, number>, rng: () => number = Math.random): Record<string, number> {
  const out: Record<string, number> = {};
  for (const lot of LOTS) {
    const cur = free[lot.id] ?? 0;
    const r = rng();
    const delta = r < 0.3 ? -1 : r < 0.36 ? -2 : r < 0.4 ? 1 : 0;
    out[lot.id] = Math.max(0, Math.min(lot.capacity, cur + delta));
  }
  return out;
}

/** What to use instead when a lot is full. */
export function alternativeFor(lotId: string, free: Record<string, number>): { id: string; text: string } {
  const lot = LOT_BY_ID[lotId];
  const other = LOTS.find((l) => l.type === lot?.type && l.id !== lotId && (free[l.id] ?? 0) > 0);
  if (other) return { id: other.id, text: `${other.name} has ${free[other.id] ?? 0} free` };
  return { id: "MT", text: "All lots of this type are full — take the metro instead" };
}

export const minutesToClock = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
};
