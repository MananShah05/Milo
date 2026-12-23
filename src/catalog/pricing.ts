// Price, discount and cancellation rules for every demo order. The same code runs in the browser
// (to show the total) and on the server (which is the one that counts). No React, no network.
import {
  CITY_BY_ID, DINING_DAYS, FOOD, LISTING_BY_ID, MOVIE_DAYS, SEAT_CLASS_LABEL, cinemasIn, clock, dayKey, dayLabel, inr, isCity, isSeat,
  placeOf, seatClass, seatPrice, showKeyOf, showsFor, startOf, type CityId, type SeatClass,
} from "@/catalog/data";
import { dealUnit, eventUnit, simTaken, snapshot, tableUnit } from "@/catalog/demand";

export const MAX_TICKETS = 5;
export const FEE = { conveniencePct: 0.08, gstPct: 0.18 } as const;
export const MEMBERSHIP = { name: "Milo Plus", price: 499, days: 365, waivers: 3, rentals: 1, diningPct: 10, diningCap: 300 } as const;
/** Names the membership had before; older orders still carry them in their saved lines. */
export const MEMBERSHIP_PAST_NAMES = ["Atlas Plus"] as const;
export const BENEFIT_LIMITS: Record<string, number> = { fee_waiver: MEMBERSHIP.waivers, free_rental: MEMBERSHIP.rentals };
export const GIFT_LIMITS = { min: 100, max: 10000 } as const;

export interface Coupon {
  code: string;
  title: string;
  detail: string;
  kinds: OrderKind[];
  once: boolean;
}
export const COUPONS: Coupon[] = [
  { code: "ATLAS100", title: "₹100 off tickets", detail: "Movies and events of ₹500 or more. Once per account.", kinds: ["movie", "event"], once: true },
  { code: "DINE15", title: "15% off your dining bill", detail: "Bills of ₹1,000 or more, up to ₹250 off.", kinds: ["dining"], once: false },
  { code: "LOCAL50", title: "₹50 off stores and streaming", detail: "Store vouchers and rentals or purchases of ₹300 or more.", kinds: ["store", "stream"], once: false },
];

export type OrderKind = "movie" | "event" | "dining" | "store" | "stream" | "gift" | "membership";
export type OrderInput =
  | { kind: "movie"; listingId: string; city: CityId; cinemaId: string; date: string; time: string; seats: string[]; food: Record<string, number> }
  | { kind: "event"; listingId: string; city: CityId; date: string; slot: string | null; tierId: string; qty: number }
  | { kind: "dining"; mode: "reserve"; listingId: string; city: CityId; date: string; time: string; party: number; offerId: string | null }
  | { kind: "dining"; mode: "bill"; listingId: string; city: CityId; bill: number; offerId: string | null }
  | { kind: "store"; listingId: string; city: CityId; dealId: string; qty: number }
  | { kind: "stream"; listingId: string; mode: "rent" | "buy" }
  | { kind: "gift"; amount: number; recipient: string; message: string }
  | { kind: "membership" };
export interface Extras {
  coupon: string | null;
  giftCode: string | null;
}
/** What the rules need to know about the buyer. */
export interface Ctx {
  now: number;
  member: boolean;
  waiversUsed: number;
  rentalsUsed: number;
  usedCoupons: string[];
  giftBalance: number;
  takenSeats: string[];
}
export const guestCtx = (now: number): Ctx => ({ now, member: false, waiversUsed: 0, rentalsUsed: 0, usedCoupons: [], giftBalance: 0, takenSeats: [] });

export interface Line {
  label: string;
  amount: number;
}
export interface Quote {
  ok: true;
  kind: OrderKind;
  listingId: string;
  title: string;
  city: CityId | null;
  /** Plain lines describing what was chosen. */
  summary: string[];
  lines: Line[];
  subtotal: number;
  fees: number;
  discount: number;
  giftApplied: number;
  total: number;
  qty: number;
  eventKey: string | null;
  showKey: string | null;
  seats: string[];
  benefits: string[];
  coupon: string | null;
  couponOnce: boolean;
  couponNote: string | null;
  startsAt: number | null;
  details: Record<string, string | number | boolean | string[] | null>;
  terms: string;
}
export type QuoteResult = Quote | { ok: false; error: string };

const bad = (error: string): QuoteResult => ({ ok: false, error });
const isInt = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

export const TERMS: Record<string, string> = {
  movie: "Cancel up to 4 hours before the show for a refund of tickets and food; booking fees are not refunded. Cancelled tickets still count towards the 5-ticket limit.",
  event: "Cancel 48 hours or more before the start for a refund of the ticket price; 24 to 48 hours before, half of it; later, no refund. Booking fees are not refunded. Cancelled tickets still count towards the 5-ticket limit.",
  reserve: "Free to cancel any time before your table time. The table is held for 15 minutes.",
  bill: "A paid bill can't be cancelled here. Ask the restaurant to correct a wrong amount.",
  store: "Full refund any time before the voucher is redeemed or expires. One redemption only.",
  stream: "Rentals and purchases are not refundable. A rental can be watched for 48 hours.",
  gift: "Full refund while none of the voucher has been spent. Vouchers can be used only by the account that bought them in this demo.",
  membership: "Membership runs for 365 days and is not refundable.",
};

export function quote(input: OrderInput, extras: Extras, ctx: Ctx): QuoteResult {
  const lines: Line[] = [];
  const summary: string[] = [];
  const benefits: string[] = [];
  let details: Quote["details"] = {};
  let title = "";
  let listingId: string = input.kind;
  let city: CityId | null = null;
  let subtotal = 0;
  let feeBase = 0;
  let discount = 0;
  let qty = 1;
  let eventKey: string | null = null;
  let showKey: string | null = null;
  let seats: string[] = [];
  let startsAt: number | null = null;
  let terms = TERMS[input.kind] ?? "";

  if (input.kind !== "gift" && input.kind !== "membership") {
    const l = LISTING_BY_ID[input.listingId];
    if (!l || l.kind !== input.kind) return bad("This listing isn't available.");
    title = l.title;
    listingId = l.id;
    if (input.kind !== "stream") {
      if (!isCity(input.city) || !l.cities.includes(input.city)) return bad("This isn't available in the chosen city.");
      city = input.city;
    }
  }

  if (input.kind === "movie") {
    const m = LISTING_BY_ID[input.listingId];
    if (!m || m.kind !== "movie" || !city) return bad("This listing isn't available.");
    if (m.status !== "now") return bad("Booking hasn't opened for this film yet.");
    const cinema = cinemasIn(city).find((c) => c.id === input.cinemaId);
    if (!cinema) return bad("Choose a cinema.");
    const dates = Array.from({ length: MOVIE_DAYS }, (_, i) => dayKey(ctx.now, i));
    const show = dates.includes(input.date) ? showsFor(m, cinema.id, input.date).find((s) => s.time === input.time) : undefined;
    if (!show) return bad("Choose a showtime.");
    startsAt = startOf(input.date, show.time);
    if (startsAt <= ctx.now) return bad("This show has already started. Choose a later one.");
    seats = [...new Set(input.seats)].sort();
    if (seats.length !== input.seats.length || !seats.every(isSeat)) return bad("Choose your seats again.");
    if (seats.length < 1) return bad("Choose at least one seat.");
    if (seats.length > MAX_TICKETS) return bad(`You can book up to ${MAX_TICKETS} seats per show.`);
    showKey = eventKey = showKeyOf(m.id, cinema.id, input.date, show.time);
    const key = showKey;
    const gone = seats.filter((s) => simTaken(key, s, ctx.now) || ctx.takenSeats.includes(s));
    if (gone.length) return bad(`Seat ${gone.join(", ")} is no longer available. Choose another.`);
    qty = seats.length;
    const byClass = new Map<SeatClass, number>();
    for (const s of seats) byClass.set(seatClass(s), (byClass.get(seatClass(s)) ?? 0) + 1);
    for (const [cls, n] of byClass) {
      const amount = seatPrice(cls, show.format) * n;
      lines.push({ label: `${n} × ${SEAT_CLASS_LABEL[cls]} seat (${show.format})`, amount });
      subtotal += amount;
    }
    feeBase = subtotal;
    const food: string[] = [];
    for (const f of FOOD) {
      const n = input.food[f.id] ?? 0;
      if (!isInt(n, 0, 6)) return bad("Choose up to 6 of each snack.");
      if (n > 0) {
        lines.push({ label: `${n} × ${f.name}`, amount: f.price * n });
        subtotal += f.price * n;
        food.push(`${n} × ${f.name}`);
      }
    }
    summary.push(`${cinema.name}, ${cinema.area}`, `${dayLabel(input.date)} · ${clock(show.time)} · ${show.language} · ${show.format}`, `Seats ${seats.join(", ")}`);
    if (food.length) summary.push(`Snacks: ${food.join(", ")}`);
    details = { place: cinema.name, area: cinema.area, date: input.date, time: show.time, language: show.language, format: show.format, seats, food };
  } else if (input.kind === "event") {
    const e = LISTING_BY_ID[input.listingId];
    if (!e || e.kind !== "event" || !city) return bad("This listing isn't available.");
    if (e.concert) return bad("Book this concert from its own page.");
    const tier = e.tiers.find((t) => t.id === input.tierId);
    if (!tier) return bad("Choose a ticket type.");
    if (tier.soldOut) return bad(`${tier.name} is sold out. Choose another ticket type.`);
    if (!e.days.map((d) => dayKey(ctx.now, d)).includes(input.date)) return bad("Choose a date.");
    const time = e.slots ? (e.slots.includes(input.slot ?? "") ? (input.slot ?? e.time) : null) : e.time;
    if (!time) return bad("Choose an entry slot.");
    startsAt = startOf(input.date, time);
    if (startsAt <= ctx.now) return bad("This slot has already started. Choose a later one.");
    if (!isInt(input.qty, 1, MAX_TICKETS)) return bad(`Choose between 1 and ${MAX_TICKETS} tickets.`);
    qty = input.qty;
    const left = snapshot(eventUnit(e, city, input.date, time, ctx.now), ctx.now).remaining;
    if (left <= 0) return bad("This date and time is sold out in the demo. Choose another.");
    if (left < qty) return bad(`Only ${left} ticket${left === 1 ? " is" : "s are"} left for this date and time.`);
    subtotal = feeBase = tier.price * qty;
    lines.push({ label: `${qty} × ${tier.name}`, amount: subtotal });
    eventKey = `${e.id}|${city}|${input.date}`;
    const place = placeOf(e, city);
    summary.push(`${place.name}, ${place.area}`, `${dayLabel(input.date)} · ${clock(time)}`, `${qty} × ${tier.name}`, `Age rule: ${e.age}`);
    details = { place: place.name, area: place.area, date: input.date, time, tier: tier.name, age: e.age };
  } else if (input.kind === "dining") {
    const d = LISTING_BY_ID[input.listingId];
    if (!d || d.kind !== "dining" || !city) return bad("This listing isn't available.");
    const offer = input.offerId ? d.offers.find((o) => o.id === input.offerId) : undefined;
    if (input.offerId && !offer) return bad("That offer isn't available here.");
    const place = placeOf(d, city);
    if (input.mode === "reserve") {
      const dates = Array.from({ length: DINING_DAYS }, (_, i) => dayKey(ctx.now, i));
      if (!dates.includes(input.date) || !d.slots.includes(input.time)) return bad("Choose a date and time.");
      startsAt = startOf(input.date, input.time);
      if (startsAt <= ctx.now) return bad("That time has passed. Choose a later table time.");
      if (!isInt(input.party, 1, 12)) return bad("Tables can be reserved for 1 to 12 guests.");
      if (snapshot(tableUnit(d, city, input.date, input.time, ctx.now), ctx.now).remaining <= 0) return bad("That table time is fully reserved in the demo. Choose another time.");
      lines.push({ label: `Table for ${input.party} — no booking charge`, amount: 0 });
      summary.push(`${d.title}, ${place.area}`, `${dayLabel(input.date)} · ${clock(input.time)}`, `Table for ${input.party}`);
      if (offer) summary.push(`Offer to use when you pay: ${offer.title}`);
      details = { mode: "reserve", place: d.title, area: place.area, date: input.date, time: input.time, party: input.party, offer: offer?.title ?? null };
      terms = TERMS["reserve"] ?? "";
    } else {
      if (!isInt(input.bill, 100, 200000)) return bad("Enter the bill amount in whole rupees, between ₹100 and ₹2,00,000.");
      subtotal = input.bill;
      lines.push({ label: "Bill amount", amount: subtotal });
      if (offer) {
        if (subtotal >= offer.minBill) {
          const off = Math.min(offer.cap, Math.round((subtotal * offer.pct) / 100));
          lines.push({ label: `Restaurant offer: ${offer.title}`, amount: -off });
          discount += off;
        } else summary.push(`Offer needs a bill of ${inr(offer.minBill)} or more.`);
      }
      if (ctx.member) {
        const off = Math.min(MEMBERSHIP.diningCap, Math.round((subtotal * MEMBERSHIP.diningPct) / 100));
        lines.push({ label: `${MEMBERSHIP.name}: ${MEMBERSHIP.diningPct}% off dining`, amount: -off });
        discount += off;
        benefits.push("dining10");
      }
      summary.unshift(`${d.title}, ${place.area}`, "Bill payment at the table");
      details = { mode: "bill", place: d.title, area: place.area, offer: offer?.title ?? null };
      terms = TERMS["bill"] ?? "";
    }
  } else if (input.kind === "store") {
    const s = LISTING_BY_ID[input.listingId];
    if (!s || s.kind !== "store" || !city) return bad("This listing isn't available.");
    const deal = s.deals.find((x) => x.id === input.dealId);
    if (!deal) return bad("Choose a deal.");
    if (!isInt(input.qty, 1, 3)) return bad("You can buy up to 3 of a voucher at a time.");
    qty = input.qty;
    const batch = dealUnit(s, deal, city, ctx.now);
    if (batch) {
      const left = snapshot(batch, ctx.now).remaining;
      if (left <= 0) return bad("This month's vouchers for this deal are gone in the demo. Choose another deal.");
      if (left < qty) return bad(`Only ${left} voucher${left === 1 ? " is" : "s are"} left this month.`);
    }
    subtotal = deal.pay * qty;
    lines.push({ label: `${qty} × ${deal.title}`, amount: subtotal });
    startsAt = ctx.now + deal.validDays * 86_400_000;
    const place = placeOf(s, city);
    summary.push(`${s.title}, ${place.area}`, `${qty} × ${deal.title} (worth ${inr(deal.worth * qty)})`, `Valid for ${deal.validDays} days · ${deal.terms}`);
    details = { place: s.title, area: place.area, deal: deal.title, worth: deal.worth * qty, dealTerms: deal.terms };
  } else if (input.kind === "stream") {
    const s = LISTING_BY_ID[input.listingId];
    if (!s || s.kind !== "stream") return bad("This listing isn't available.");
    subtotal = input.mode === "rent" ? s.rent : s.buy;
    lines.push({ label: input.mode === "rent" ? "48-hour rental" : "Purchase, keep in library", amount: subtotal });
    if (input.mode === "rent" && ctx.member && ctx.rentalsUsed < MEMBERSHIP.rentals) {
      lines.push({ label: `${MEMBERSHIP.name}: free rental this month`, amount: -subtotal });
      discount += subtotal;
      benefits.push("free_rental");
    }
    summary.push(input.mode === "rent" ? "Rental: watch within 48 hours" : "Purchase: stays in your library", "Demo library item — no film is hosted");
    details = { mode: input.mode, expires: input.mode === "rent" ? ctx.now + 48 * 3600_000 : null };
  } else if (input.kind === "gift") {
    if (!isInt(input.amount, GIFT_LIMITS.min, GIFT_LIMITS.max)) return bad(`Choose an amount between ${inr(GIFT_LIMITS.min)} and ${inr(GIFT_LIMITS.max)}.`);
    const recipient = input.recipient.trim();
    if (recipient.length < 1 || recipient.length > 40) return bad("Add who the voucher is for (up to 40 characters).");
    if (input.message.length > 140) return bad("Keep the message to 140 characters.");
    title = `Gift voucher for ${recipient}`;
    subtotal = input.amount;
    lines.push({ label: `Gift voucher ${inr(input.amount)}`, amount: subtotal });
    summary.push(`For ${recipient}`, "Works on any demo order from this account");
    details = { recipient, message: input.message.trim() };
  } else {
    if (ctx.member) return bad(`You already have ${MEMBERSHIP.name}.`);
    title = `${MEMBERSHIP.name} membership`;
    subtotal = MEMBERSHIP.price;
    lines.push({ label: `${MEMBERSHIP.name}, ${MEMBERSHIP.days} days`, amount: subtotal });
    summary.push(`${MEMBERSHIP.waivers} booking-fee waivers a month`, `${MEMBERSHIP.diningPct}% off dining bills`, `${MEMBERSHIP.rentals} free rental a month`);
  }

  // Booking fee on tickets, waived for members a few times a month.
  let fees = 0;
  if (feeBase > 0) {
    const convenience = Math.round(feeBase * FEE.conveniencePct);
    const gst = Math.round(convenience * FEE.gstPct);
    fees = convenience + gst;
    lines.push({ label: "Booking fee", amount: convenience }, { label: "GST on booking fee (18%)", amount: gst });
    if (ctx.member && ctx.waiversUsed < MEMBERSHIP.waivers) {
      lines.push({ label: `${MEMBERSHIP.name}: booking fee waived`, amount: -fees });
      discount += fees;
      benefits.push("fee_waiver");
    }
  }

  // One coupon per order.
  let coupon: string | null = null;
  let couponOnce = false;
  let couponNote: string | null = null;
  const code = extras.coupon?.trim().toUpperCase() ?? "";
  if (code) {
    const c = COUPONS.find((x) => x.code === code);
    const dineBill = input.kind === "dining" && input.mode === "bill";
    let off = 0;
    if (!c) couponNote = "That code isn't valid.";
    else if (!c.kinds.includes(input.kind) || (input.kind === "dining" && !dineBill)) couponNote = `${c.code} doesn't apply to this order.`;
    else if (c.once && ctx.usedCoupons.includes(c.code)) couponNote = `${c.code} has already been used on this account.`;
    else if (c.code === "ATLAS100") off = subtotal >= 500 ? 100 : 0;
    else if (c.code === "DINE15") off = subtotal >= 1000 ? Math.min(250, Math.round(subtotal * 0.15)) : 0;
    else if (c.code === "LOCAL50") off = subtotal >= 300 ? 50 : 0;
    if (c && !couponNote && off === 0) couponNote = `${c.code} needs a higher order value. ${c.detail}`;
    off = Math.min(off, Math.max(0, subtotal + fees - discount));
    if (c && off > 0) {
      lines.push({ label: `Coupon ${c.code}`, amount: -off });
      discount += off;
      coupon = c.code;
      couponOnce = c.once;
    }
  }

  discount = Math.min(discount, subtotal + fees);
  const payable = subtotal + fees - discount;
  const canUseGift = input.kind !== "gift" && input.kind !== "membership";
  const giftApplied = canUseGift && extras.giftCode ? Math.min(Math.max(0, Math.floor(ctx.giftBalance)), payable) : 0;
  if (giftApplied > 0) lines.push({ label: `Gift voucher ${extras.giftCode}`, amount: -giftApplied });

  return {
    ok: true, kind: input.kind, listingId, title, city, summary, lines, subtotal, fees, discount, giftApplied, total: payable - giftApplied, qty, eventKey, showKey, seats,
    benefits, coupon, couponOnce, couponNote, startsAt, details, terms,
  };
}

// ---------- Buyer context from their orders ----------
export interface OrderFacts {
  kind: string;
  status: string;
  createdAt: number;
  benefits: string[];
  coupon: string | null;
}
const monthKey = (ms: number) => dayKey(ms).slice(0, 7);
export const memberUntil = (orders: OrderFacts[], now: number): number | null => {
  const m = orders.find((o) => o.kind === "membership" && o.status === "confirmed" && o.createdAt > now - MEMBERSHIP.days * 86_400_000);
  return m ? m.createdAt + MEMBERSHIP.days * 86_400_000 : null;
};
export function benefitUse(orders: OrderFacts[], now: number) {
  const month = orders.filter((o) => o.status === "confirmed" && monthKey(o.createdAt) === monthKey(now));
  return {
    waivers: month.filter((o) => o.benefits.includes("fee_waiver")).length,
    rentals: month.filter((o) => o.benefits.includes("free_rental")).length,
    dining: month.filter((o) => o.benefits.includes("dining10")).length,
  };
}
export function ctxFrom(orders: OrderFacts[], now: number, giftBalance: number, takenSeats: string[]): Ctx {
  const use = benefitUse(orders, now);
  return {
    now,
    member: memberUntil(orders, now) !== null,
    waiversUsed: use.waivers,
    rentalsUsed: use.rentals,
    usedCoupons: orders.filter((o) => o.status === "confirmed" && o.coupon).map((o) => o.coupon ?? ""),
    giftBalance,
    takenSeats,
  };
}

// ---------- Cancellation ----------
export interface RefundInput {
  kind: string;
  mode: string | null;
  status: string;
  total: number;
  fees: number;
  /** True when a membership waived the booking fee, so there is no fee to keep back. */
  feeWaived: boolean;
  giftApplied: number;
  startsAt: number | null;
  redeemed: boolean;
  /** For gift vouchers: whether any of it has been spent. */
  giftSpent: boolean;
}
export interface RefundResult {
  allowed: boolean;
  amount: number;
  giftRestore: number;
  note: string;
}
export function refundFor(o: RefundInput, now: number): RefundResult {
  const no = (note: string): RefundResult => ({ allowed: false, amount: 0, giftRestore: 0, note });
  if (o.status !== "confirmed") return no("This order is already cancelled.");
  const hours = o.startsAt === null ? Infinity : (o.startsAt - now) / 3600_000;
  // Fees are kept; what's left is split between the simulated payment and any gift voucher used.
  const part = (pct: number, keepFees: boolean, note: string): RefundResult => {
    const paid = o.total + o.giftApplied;
    const back = Math.max(0, Math.round((paid - (keepFees && !o.feeWaived ? Math.min(o.fees, paid) : 0)) * pct));
    const amount = Math.min(o.total, back);
    return { allowed: true, amount, giftRestore: Math.min(o.giftApplied, back - amount), note };
  };
  switch (o.kind) {
    case "movie":
      if (hours < 4) return no("Shows can be cancelled up to 4 hours before they start.");
      return part(1, true, "Tickets and food are refunded; booking fees are not.");
    case "event":
      if (hours < 24) return no("Events can be cancelled up to 24 hours before they start.");
      return hours >= 48 ? part(1, true, "Ticket price refunded; booking fees are not.") : part(0.5, true, "Less than 48 hours to go: half the ticket price is refunded; booking fees are not.");
    case "dining":
      if (o.mode === "bill") return no("A paid bill can't be cancelled here.");
      if (hours <= 0) return no("The table time has passed.");
      return part(1, false, "Free cancellation: nothing was charged for this table.");
    case "store":
      if (o.redeemed) return no("This voucher has been redeemed.");
      if (hours <= 0) return no("This voucher has expired.");
      return part(1, false, "Unused voucher: refunded in full.");
    case "gift":
      if (o.giftSpent) return no("Part of this gift voucher has been spent.");
      return part(1, false, "Unspent gift voucher: refunded in full.");
    case "stream":
      return no("Rentals and purchases are not refundable.");
    default:
      return no("Membership is not refundable.");
  }
}
