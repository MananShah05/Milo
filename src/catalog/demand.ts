// Simulated availability and booking pace for every bookable demo listing.
// Everything here is worked out from the clock and the listing's own key, so each screen, and the
// server that checks an order, sees the same numbers without storing anything. No React, no network.
import {
  DINING_DAYS, MOVIE_DAYS, SEATS_PER_ROW, SEAT_ROWS, cinemasIn, clock, dayKey, dayLabel, hash, showKeyOf, showsFor, startOf,
  type CityId, type Deal, type Dining, type EventListing, type Listing, type Movie, type Store,
} from "@/catalog/data";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IST_MS = 5.5 * HOUR;

export const WINDOWS = { currentMs: 10 * 60_000, recentMs: 30 * 60_000, longMs: 2 * HOUR, recentWeight: 0.6, minSales: 3 } as const;

/** One thing that can run out: a screening, an event date or slot, a table time, a month's batch of vouchers. */
export interface Unit {
  key: string;
  capacity: number;
  opensAt: number;
  closesAt: number;
  /** What is counted, plural and singular: seats, tickets, tables, vouchers. */
  noun: string;
  one: string;
  /** Which date, time or batch this is, for people. */
  label: string;
}

const u01 = (s: string) => hash(s) / 4294967296;
/** How busy an hour of the Indian day is: nothing overnight, most in the evening. */
function hourWeight(ms: number): number {
  const h = Math.floor(((ms + IST_MS) % DAY) / HOUR);
  if (h >= 1 && h < 7) return 0;
  if (h < 1 || h >= 23) return 0.5;
  if (h < 10) return 0.5;
  return h < 18 ? 1 : 1.6;
}

interface Series {
  t0: number;
  pre: number;
  /** prefix[i] = sales in the first i whole hours after t0. */
  prefix: Uint16Array;
}
const cache = new Map<string, Series>();
function seriesOf(u: Unit): Series {
  const id = `${u.key}@${u.capacity}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const t0 = Math.floor(u.opensAt / HOUR) * HOUR;
  const n = Math.max(1, Math.min(800, Math.ceil((u.closesAt - t0) / HOUR)));
  const weights = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const w = hourWeight(t0 + i * HOUR) * (1 + 2 * (i / n) ** 2);
    weights[i] = w;
    sum += w;
  }
  // Share of capacity gone before the window, and the share that sells inside it.
  const pre = Math.round(u.capacity * (0.08 + 0.3 * u01(`${u.key}~pre`)));
  const target = u.capacity * (0.2 + 0.8 * u01(`${u.key}~fill`));
  const prefix = new Uint16Array(n + 1);
  for (let i = 0; i < n; i++) {
    const mean = sum > 0 ? ((target * (weights[i] ?? 0)) / sum) * (0.5 + u01(`${u.key}~n${i}`)) : 0;
    const whole = Math.floor(mean) + (u01(`${u.key}~f${i}`) < mean - Math.floor(mean) ? 1 : 0);
    prefix[i + 1] = Math.min(65535, (prefix[i] ?? 0) + whole);
  }
  if (cache.size > 3000) cache.clear();
  const s = { t0, pre, prefix };
  cache.set(id, s);
  return s;
}

/** Simulated total sold by `t`, capped at capacity. */
export function soldBy(u: Unit, t: number): number {
  const s = seriesOf(u);
  const n = s.prefix.length - 1;
  if (t <= s.t0) return Math.min(u.capacity, s.pre);
  const i = Math.min(n, Math.floor((t - s.t0) / HOUR));
  let sold = s.pre + (s.prefix[i] ?? 0);
  if (i < n) {
    const inHour = (s.prefix[i + 1] ?? 0) - (s.prefix[i] ?? 0);
    const into = t - s.t0 - i * HOUR;
    for (let j = 0; j < inHour; j++) if (hash(`${u.key}~s${i}.${j}`) % HOUR <= into) sold++;
  }
  return Math.min(u.capacity, sold);
}

export type Outlook =
  | { kind: "soldout" }
  | { kind: "closed" }
  /** No bookings in the longer window: demand is paused. */
  | { kind: "quiet" }
  /** Too few recent bookings to say anything. */
  | { kind: "thin" }
  /** At this pace it lasts until booking closes. */
  | { kind: "unlikely" }
  | { kind: "window"; from: number; to: number };

export interface Snapshot {
  label: string;
  noun: string;
  one: string;
  remaining: number;
  capacity: number | null;
  /** Bookings per `per` in the short window. */
  current: number;
  /** Weighted blend of two longer windows. */
  predicted: number;
  per: "hr" | "min";
  outlook: Outlook;
  at: number;
}

/** Remaining stock, pace and sell-out outlook of one unit. `extraSold` adds real seats held by other accounts. */
export function snapshot(u: Unit, now: number, extraSold = 0): Snapshot {
  const sold = soldBy(u, now);
  const remaining = Math.max(0, u.capacity - sold - extraSold);
  const over = (ms: number) => sold - soldBy(u, now - ms);
  const long = over(WINDOWS.longMs);
  const current = (over(WINDOWS.currentMs) * HOUR) / WINDOWS.currentMs;
  const predicted = WINDOWS.recentWeight * ((over(WINDOWS.recentMs) * HOUR) / WINDOWS.recentMs) + (1 - WINDOWS.recentWeight) * ((long * HOUR) / WINDOWS.longMs);
  let outlook: Outlook;
  if (now >= u.closesAt) outlook = { kind: "closed" };
  else if (remaining <= 0) outlook = { kind: "soldout" };
  else if (long === 0 || predicted <= 0) outlook = { kind: "quiet" };
  else if (long < WINDOWS.minSales) outlook = { kind: "thin" };
  else {
    const ms = (remaining / predicted) * HOUR;
    outlook = now + ms * 0.8 >= u.closesAt ? { kind: "unlikely" } : { kind: "window", from: now + ms * 0.8, to: now + ms * 1.25 };
  }
  return { label: u.label, noun: u.noun, one: u.one, remaining, capacity: u.capacity, current, predicted, per: "hr", outlook, at: now };
}
export const bookable = (s: Snapshot) => s.outlook.kind !== "soldout" && s.outlook.kind !== "closed";

// ---------- Units per category ----------
const whenText = (date: string, time: string, now: number) => `${date === dayKey(now) ? "Today" : date === dayKey(now, 1) ? "Tomorrow" : dayLabel(date)} · ${clock(time)}`;

export const SCREEN_SEATS = SEAT_ROWS.length * SEATS_PER_ROW;
/** A screening, straight from its show key (listing|cinema|date|time). */
export function showUnit(showKey: string, now: number): Unit {
  const [, , date = "", time = ""] = showKey.split("|");
  const start = startOf(date, time);
  return { key: showKey, capacity: SCREEN_SEATS, opensAt: start - 3 * DAY, closesAt: start, noun: "seats", one: "seat", label: whenText(date, time, now) };
}
const orderCache = new Map<string, string[]>();
function seatOrder(showKey: string): string[] {
  let o = orderCache.get(showKey);
  if (!o) {
    o = SEAT_ROWS.flatMap((r) => Array.from({ length: SEATS_PER_ROW }, (_, i) => `${r}${i + 1}`)).sort((a, b) => hash(`${a}#${showKey}`) - hash(`${b}#${showKey}`) || a.localeCompare(b));
    if (orderCache.size > 400) orderCache.clear();
    orderCache.set(showKey, o);
  }
  return o;
}
/** Seats shown as already sold in the demo, the same for everyone at the same moment. */
export function soldSeats(showKey: string, now: number): Set<string> {
  return new Set(seatOrder(showKey).slice(0, soldBy(showUnit(showKey, now), now)));
}
export const simTaken = (showKey: string, seat: string, now: number) => soldSeats(showKey, now).has(seat);

function eventCapacity(e: EventListing): number {
  if (typeof e.hall === "number") return [3600, 240, 1800][e.hall] ?? 240;
  return e.category === "activities" ? 24 : 120;
}
export const eventTime = (e: EventListing, slot: string | null) => (e.slots ? slot : e.time);
export function eventUnit(e: EventListing, city: CityId, date: string, time: string, now: number): Unit {
  const start = startOf(date, time);
  return { key: `${e.id}|${city}|${date}|${time}`, capacity: eventCapacity(e), opensAt: start - 12 * DAY, closesAt: start, noun: "tickets", one: "ticket", label: whenText(date, time, now) };
}
export const TABLES_PER_SLOT = 12;
export function tableUnit(d: Dining, city: CityId, date: string, time: string, now: number): Unit {
  const start = startOf(date, time);
  return { key: `${d.id}|${city}|${date}|${time}`, capacity: TABLES_PER_SLOT, opensAt: start - 4 * DAY, closesAt: start, noun: "tables", one: "table", label: whenText(date, time, now) };
}
/** A limited deal's batch for the current month in one city, or null when the deal has no limit. */
export function dealUnit(s: Store, deal: Deal, city: CityId, now: number): Unit | null {
  if (!deal.stock) return null;
  const month = dayKey(now).slice(0, 7);
  const opensAt = startOf(`${month}-01`, "00:00");
  const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 10);
  return { key: `${s.id}|${deal.id}|${city}|${month}`, capacity: deal.stock, opensAt, closesAt: startOf(next, "00:00"), noun: "vouchers", one: "voucher", label: `${deal.title} · this month` };
}

// ---------- What a listing offers next ----------
export interface Choice {
  date: string;
  time: string;
  cinemaId?: string;
  dealId?: string;
  unit: Unit;
}
/** Every dated choice of a listing in one city, soonest first. Stores list their limited deals. */
export function choicesOf(l: Listing, city: CityId, now: number): Choice[] {
  if (l.kind === "movie") {
    if (l.status !== "now") return [];
    const out: Choice[] = [];
    for (let i = 0; i < MOVIE_DAYS; i++) {
      const date = dayKey(now, i);
      const day: Choice[] = [];
      for (const c of cinemasIn(city)) for (const s of showsFor(l, c.id, date)) day.push({ date, time: s.time, cinemaId: c.id, unit: showUnit(showKeyOf(l.id, c.id, date, s.time), now) });
      out.push(...day.sort((a, b) => a.time.localeCompare(b.time)));
    }
    return out;
  }
  if (l.kind === "event") {
    if (l.concert) return [];
    return l.days.flatMap((d) => {
      const date = dayKey(now, d);
      return (l.slots ?? [l.time]).map((time) => ({ date, time, unit: eventUnit(l, city, date, time, now) }));
    });
  }
  if (l.kind === "dining") {
    return Array.from({ length: DINING_DAYS }, (_, i) => dayKey(now, i)).flatMap((date) => l.slots.map((time) => ({ date, time, unit: tableUnit(l, city, date, time, now) })));
  }
  if (l.kind === "store") {
    return l.deals.flatMap((deal) => {
      const unit = dealUnit(l, deal, city, now);
      return unit ? [{ date: "", time: "", dealId: deal.id, unit }] : [];
    });
  }
  return [];
}
/** Choices that can still be booked, soonest first, at most `max`. */
export function openChoices(l: Listing, city: CityId, now: number, max = 3, skip?: (c: Choice) => boolean): (Choice & { snap: Snapshot })[] {
  const out: (Choice & { snap: Snapshot })[] = [];
  for (const c of choicesOf(l, city, now)) {
    if (skip?.(c)) continue;
    const snap = snapshot(c.unit, now);
    if (!bookable(snap)) continue;
    out.push({ ...c, snap });
    if (out.length >= max) break;
  }
  return out;
}

export type Availability =
  | { kind: "limited"; snap: Snapshot }
  /** Digital: nothing can run out. */
  | { kind: "on-demand" }
  /** Physical but with no limit in the demo. */
  | { kind: "open" }
  | { kind: "soon" }
  | { kind: "none-left"; noun: string };

/** The line shown on a card: the next thing that can still be booked. */
export function listingAvailability(l: Listing, city: CityId, now: number): Availability | null {
  if (l.kind === "stream") return { kind: "on-demand" };
  if (l.kind === "movie" && l.status !== "now") return { kind: "soon" };
  if (l.kind === "event" && l.concert) return null;
  const next = openChoices(l, city, now, 1)[0];
  if (next) return { kind: "limited", snap: next.snap };
  if (l.kind === "store") return l.deals.some((d) => !d.stock) ? { kind: "open" } : { kind: "none-left", noun: "vouchers" };
  return { kind: "none-left", noun: l.kind === "movie" ? "seats" : l.kind === "dining" ? "tables" : "tickets" };
}

// ---------- Wording shared by every screen ----------
const TIME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const TIME_S = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true });
const up = (s: string) => s.replace(/\s?(am|pm)/i, (m) => m.toUpperCase());
const dayWord = (ms: number, now: number) => {
  const d = dayKey(ms);
  return d === dayKey(now) ? "today" : d === dayKey(now, 1) ? "tomorrow" : dayLabel(d);
};
export const istClock = (ms: number) => `${up(TIME_S.format(ms))} IST`;
export function windowText(o: Extract<Outlook, { kind: "window" }>, now: number): string {
  const a = dayWord(o.from, now);
  const b = dayWord(o.to, now);
  return a === b ? `${up(TIME.format(o.from))} – ${up(TIME.format(o.to))} IST ${a}` : `${up(TIME.format(o.from))} ${a} – ${up(TIME.format(o.to))} ${b} IST`;
}
export const rateText = (n: number) => (n <= 0 ? "0" : n < 10 ? (Math.round(n * 10) / 10).toString() : Math.round(n).toString());
export const leftText = (s: Snapshot) => (s.remaining <= 0 ? "Sold out" : `${s.remaining.toLocaleString("en-IN")} ${s.remaining === 1 ? s.one : s.noun} left`);
export function outlookText(s: Snapshot, now: number): string {
  const o = s.outlook;
  switch (o.kind) {
    case "soldout":
      return "Sold out in this demo.";
    case "closed":
      return "Booking has closed.";
    case "quiet":
      return "No recent bookings, so there is no sell-out estimate.";
    case "thin":
      return "Too few recent bookings to estimate a sell-out time.";
    case "unlikely":
      return "At this pace it is not expected to sell out before booking closes.";
    default:
      return `Estimated sell-out ${windowText(o, now)}`;
  }
}

/** What an order in checkout is drawing from, or null when it has no stock at all (bills, gifts, membership). */
export function orderAvailability(
  o: { kind: string; listingId?: string; city?: CityId; cinemaId?: string; date?: string; time?: string; slot?: string | null; mode?: string; dealId?: string },
  listing: Listing | undefined,
  now: number,
): Availability | null {
  if (!listing || !o.city) return o.kind === "stream" ? { kind: "on-demand" } : null;
  if (o.kind === "movie" && o.cinemaId && o.date && o.time) return { kind: "limited", snap: snapshot(showUnit(showKeyOf(listing.id, o.cinemaId, o.date, o.time), now), now) };
  if (o.kind === "event" && listing.kind === "event" && o.date) {
    const time = eventTime(listing, o.slot ?? null);
    return time ? { kind: "limited", snap: snapshot(eventUnit(listing, o.city, o.date, time, now), now) } : null;
  }
  if (o.kind === "dining" && listing.kind === "dining" && o.mode === "reserve" && o.date && o.time) return { kind: "limited", snap: snapshot(tableUnit(listing, o.city, o.date, o.time, now), now) };
  if (o.kind === "store" && listing.kind === "store") {
    const deal = listing.deals.find((d) => d.id === o.dealId);
    const unit = deal ? dealUnit(listing, deal, o.city, now) : null;
    return unit ? { kind: "limited", snap: snapshot(unit, now) } : { kind: "open" };
  }
  return null;
}
