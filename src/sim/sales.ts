// Simulated ticket sales: demand ticks, sales-rate maths, sell-out estimate, fees and
// booking rules. Pure TypeScript so the rules can be unit-tested.
import { SECTIONS, sectionMidAngle } from "@/venue/model";

export const TICK_MS = 2000;
export const HISTORY_MS = 15 * 60_000;

/** Demo section with no current demand, so the zero-rate state is always visible. */
export const PAUSED_SECTION = "201";

export interface Tick {
  t: number;
  total: number;
  by: Record<string, number>;
}

/** Tickets a section still had when the demo started. */
export function initialRemaining(): Record<string, number> {
  const out: Record<string, number> = {};
  SECTIONS.forEach((s, i) => {
    const f = 0.12 + (((i * 37) % 17) / 17) * (s.tier === "upper" ? 0.6 : 0.32);
    out[s.id] = Math.round(s.capacity * f);
  });
  out["PIT"] = 0;
  out["212"] = 0;
  out["105"] = 4;
  out["FLA"] = 38;
  return out;
}

/** Average simulated demand in tickets per minute. */
function demandPerMin(id: string): number {
  const s = SECTIONS.find((x) => x.id === id);
  if (!s) return 0;
  if (id === PAUSED_SECTION) return 0;
  if (s.tier === "floor") return 2.6;
  const central = 1 - Math.min(1, Math.abs(sectionMidAngle(s)) / 150);
  return (s.tier === "lower" ? 1.1 : 0.7) + central * 1.3;
}

export function simulateTick(
  remaining: Record<string, number>,
  t: number,
  rng: () => number = Math.random,
): Record<string, number> {
  const wave = 1 + 0.4 * Math.sin(t / 47_000) + 0.2 * Math.sin(t / 11_000);
  const by: Record<string, number> = {};
  for (const s of SECTIONS) {
    const left = remaining[s.id] ?? 0;
    if (left <= 0) continue;
    const lambda = demandPerMin(s.id) * (TICK_MS / 60_000) * wave;
    let n = Math.floor(lambda);
    if (rng() < lambda - n) n++;
    if (n > 0 && rng() < 0.25) n++; // people often buy in pairs
    n = Math.min(n, left);
    if (n > 0) by[s.id] = n;
  }
  return by;
}

export function seedHistory(now: number, remaining: Record<string, number>): Tick[] {
  const ticks: Tick[] = [];
  for (let t = now - 10 * 60_000; t < now; t += TICK_MS) {
    const by = simulateTick(remaining, t);
    ticks.push({ t, by, total: Object.values(by).reduce((a, b) => a + b, 0) });
  }
  return ticks;
}

/** Tickets per minute sold inside the window that ends at `now`. */
export function rateOver(history: Tick[], now: number, windowMs: number, sectionId?: string): number {
  let sold = 0;
  for (const tick of history) {
    if (tick.t <= now - windowMs || tick.t > now) continue;
    sold += sectionId ? (tick.by[sectionId] ?? 0) : tick.total;
  }
  return sold / (windowMs / 60_000);
}

export const ROLLING_MS = 60_000;
export const RECENT_MS = 2 * 60_000;
export const LONG_MS = 10 * 60_000;
export const RECENT_WEIGHT = 0.6;

export const rollingRate = (h: Tick[], now: number, id?: string) => rateOver(h, now, ROLLING_MS, id);

/** Weighted blend: 60% of the last 2 minutes, 40% of the last 10 minutes. */
export const predictedRate = (h: Tick[], now: number, id?: string) =>
  RECENT_WEIGHT * rateOver(h, now, RECENT_MS, id) + (1 - RECENT_WEIGHT) * rateOver(h, now, LONG_MS, id);

export type SelloutEstimate =
  | { kind: "soldout" }
  | { kind: "none"; reason: string }
  | { kind: "window"; from: number; to: number; minutes: number };

export const MIN_RATE = 0.3;

export function estimateSellout(remaining: number, predicted: number, now: number): SelloutEstimate {
  if (remaining <= 0) return { kind: "soldout" };
  if (predicted <= 0) return { kind: "none", reason: "No sales right now — no sell-out estimate." };
  if (predicted < MIN_RATE)
    return { kind: "none", reason: "Sales are too slow to estimate a sell-out time." };
  const minutes = remaining / predicted;
  return { kind: "window", minutes, from: now + minutes * 0.8 * 60_000, to: now + minutes * 1.25 * 60_000 };
}

const IST_TIME = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const IST_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
const IST_DATE = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });

export const formatIST = (ms: number) => IST_TIME.format(ms).replace(/\s?(am|pm)/i, (m) => m.toUpperCase());
export const formatISTSeconds = (ms: number) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  })
    .format(ms)
    .replace(/\s?(am|pm)/i, (m) => m.toUpperCase());

export function istDayLabel(ms: number, now: number): string {
  const d = IST_DAY.format(ms);
  if (d === IST_DAY.format(now)) return "today";
  if (d === IST_DAY.format(now + 86_400_000)) return "tomorrow";
  return IST_DATE.format(ms);
}

export function formatWindow(e: Extract<SelloutEstimate, { kind: "window" }>, now: number): string {
  const a = istDayLabel(e.from, now);
  const b = istDayLabel(e.to, now);
  return a === b
    ? `${formatIST(e.from)} – ${formatIST(e.to)} IST ${a}`
    : `${formatIST(e.from)} ${a} – ${formatIST(e.to)} ${b} IST`;
}

// ---------- Fees and booking rules ----------
export const FEES = { conveniencePct: 0.08, gstPct: 0.18, facilityPerTicket: 40 } as const;
import { MAX_PER_BUYER } from "./passes";

export const MAX_PER_BOOKING = MAX_PER_BUYER;
export const MAX_PER_PERSON = MAX_PER_BUYER;

export interface PriceBreakdown {
  unit: number;
  qty: number;
  subtotal: number;
  convenience: number;
  gst: number;
  facility: number;
  total: number;
}

export function priceBreakdown(unit: number, qty: number): PriceBreakdown {
  // Fees are worked out per ticket, so every pass has the same exact inclusive price.
  const subtotal = unit * qty;
  const perConvenience = Math.round(unit * FEES.conveniencePct);
  const convenience = perConvenience * qty;
  const gst = Math.round(perConvenience * FEES.gstPct) * qty;
  const facility = FEES.facilityPerTicket * qty;
  return { unit, qty, subtotal, convenience, gst, facility, total: subtotal + convenience + gst + facility };
}

/** Returns why a booking cannot go ahead, or null when it can. */
export function validateBooking(a: { remaining: number; qty: number; alreadyBooked: number }): string | null {
  if (!Number.isInteger(a.qty) || a.qty < 1) return "Choose at least 1 ticket.";
  if (a.remaining <= 0) return "This section is sold out.";
  if (a.qty > MAX_PER_BOOKING) return `You can book up to ${MAX_PER_BOOKING} tickets at a time.`;
  if (a.alreadyBooked + a.qty > MAX_PER_PERSON)
    return `Limit is ${MAX_PER_PERSON} tickets per buyer for this event, returned passes included — you have used ${a.alreadyBooked}.`;
  if (a.qty > a.remaining)
    return `Only ${a.remaining} ticket${a.remaining === 1 ? "" : "s"} left in this section.`;
  return null;
}
