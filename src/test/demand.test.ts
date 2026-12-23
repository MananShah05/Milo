import { describe, expect, it } from "vitest";

import { CITIES, LISTINGS, LISTING_BY_ID, type EventListing, type Store } from "@/catalog/data";
import { SCREEN_SEATS, WINDOWS, bookable, choicesOf, dealUnit, listingAvailability, openChoices, showUnit, simTaken, snapshot, soldBy, soldSeats } from "@/catalog/demand";
import { guestCtx, quote } from "@/catalog/pricing";

const NOW = Date.parse("2026-12-23T09:00:00Z"); // 2:30 PM IST
const NIGHT = Date.parse("2026-12-23T22:00:00Z"); // 3:30 AM IST
const HOUR = 3_600_000;
const none = { coupon: null, giftCode: null };
const events = LISTINGS.filter((l): l is EventListing => l.kind === "event" && !l.concert);

describe("simulated availability", () => {
  it("only ever sells more, never past capacity, and gives everyone the same numbers", () => {
    for (const e of events.slice(0, 4)) {
      for (const c of choicesOf(e, e.cities[0] ?? "mumbai", NOW).slice(0, 3)) {
        let last = 0;
        for (let t = c.unit.opensAt - HOUR; t <= c.unit.closesAt; t += 7 * HOUR + 123_456) {
          const sold = soldBy(c.unit, t);
          expect(sold).toBeGreaterThanOrEqual(last);
          expect(sold).toBeLessThanOrEqual(c.unit.capacity);
          expect(soldBy(c.unit, t)).toBe(sold);
          last = sold;
        }
      }
    }
  });

  it("marks exactly the sold seats as taken, and a taken seat stays taken", () => {
    const key = "mv-monsoon-signal|mumbai-c1|2026-12-24|19:50";
    const unit = showUnit(key, NOW);
    const early = soldSeats(key, NOW);
    expect(early.size).toBe(soldBy(unit, NOW));
    expect(early.size).toBeLessThanOrEqual(SCREEN_SEATS);
    const later = soldSeats(key, unit.closesAt - 60_000);
    for (const seat of early) expect(later.has(seat)).toBe(true);
    const first = [...early][0];
    if (first) expect(simTaken(key, first, NOW)).toBe(true);
  });

  it("blends the last 30 minutes (60%) and the last 2 hours (40%) into the predicted pace, apart from the current pace", () => {
    const c = events.flatMap((e) => openChoices(e, e.cities[0] ?? "mumbai", NOW, 20)).find((x) => x.snap.predicted > 0 && x.snap.predicted !== x.snap.current);
    expect(c).toBeDefined();
    if (!c) return;
    const over = (ms: number) => soldBy(c.unit, NOW) - soldBy(c.unit, NOW - ms);
    expect(c.snap.current).toBeCloseTo(over(WINDOWS.currentMs) * 6, 6);
    expect(c.snap.predicted).toBeCloseTo(0.6 * over(WINDOWS.recentMs) * 2 + 0.4 * (over(WINDOWS.longMs) / 2), 6);
  });

  it("estimates a sell-out window from what is left and the predicted pace, and only before booking closes", () => {
    const all = events.flatMap((e) => e.cities.flatMap((city) => openChoices(e, city, NOW, 40)));
    const w = all.find((x) => x.snap.outlook.kind === "window");
    expect(w).toBeDefined();
    if (w && w.snap.outlook.kind === "window") {
      const ms = (w.snap.remaining / w.snap.predicted) * HOUR;
      expect(w.snap.outlook.from).toBeCloseTo(NOW + ms * 0.8, 0);
      expect(w.snap.outlook.to).toBeCloseTo(NOW + ms * 1.25, 0);
      expect(w.snap.outlook.from).toBeLessThan(w.unit.closesAt);
    }
    for (const x of all) if (x.snap.outlook.kind === "unlikely") expect(NOW + (x.snap.remaining / x.snap.predicted) * HOUR * 0.8).toBeGreaterThanOrEqual(x.unit.closesAt);
  });

  it("shows no estimate when bookings have paused or history is too thin", () => {
    for (const e of events) {
      for (const c of openChoices(e, e.cities[0] ?? "mumbai", NIGHT, 5)) {
        // Nothing sells between 1 AM and 7 AM IST, so at 3:30 AM the last 2 hours are empty.
        expect(c.snap.outlook.kind).toBe("quiet");
        expect(c.snap.current).toBe(0);
        expect(c.snap.predicted).toBe(0);
      }
    }
    const all = events.flatMap((e) => e.cities.flatMap((city) => openChoices(e, city, NOW, 40)));
    for (const x of all) {
      const sold2h = soldBy(x.unit, NOW) - soldBy(x.unit, NOW - WINDOWS.longMs);
      if (sold2h < WINDOWS.minSales) expect(["quiet", "thin"]).toContain(x.snap.outlook.kind);
    }
  });

  it("never invents scarcity for streaming or unlimited deals", () => {
    for (const l of LISTINGS.filter((x) => x.kind === "stream")) expect(listingAvailability(l, "mumbai", NOW)).toEqual({ kind: "on-demand" });
    const store = LISTING_BY_ID["st-kirana"] as Store;
    const deal = store.deals[0];
    expect(deal && dealUnit(store, deal, "mumbai", NOW)).toBeNull();
    expect(listingAvailability(store, "mumbai", NOW)).toEqual({ kind: "open" });
    expect(quote({ kind: "store", listingId: store.id, city: "mumbai", dealId: deal?.id ?? "", qty: 3 }, none, guestCtx(NOW)).ok).toBe(true);
  });

  it("refuses an order for something that has sold out, and for more than is left", () => {
    let soldOut: { e: EventListing; city: (typeof CITIES)[number]["id"]; date: string; time: string } | undefined;
    let short: { e: EventListing; city: (typeof CITIES)[number]["id"]; date: string; time: string; left: number } | undefined;
    for (const e of events) {
      for (const city of e.cities) {
        for (const c of choicesOf(e, city, NOW)) {
          const s = snapshot(c.unit, NOW);
          if (c.unit.closesAt <= NOW) continue;
          if (s.remaining === 0) soldOut ??= { e, city, date: c.date, time: c.time };
          else if (s.remaining < 5) short ??= { e, city, date: c.date, time: c.time, left: s.remaining };
        }
      }
    }
    expect(soldOut).toBeDefined();
    if (soldOut) {
      const tier = soldOut.e.tiers.find((t) => !t.soldOut);
      const r = quote({ kind: "event", listingId: soldOut.e.id, city: soldOut.city, date: soldOut.date, slot: soldOut.e.slots ? soldOut.time : null, tierId: tier?.id ?? "", qty: 1 }, none, guestCtx(NOW));
      expect(r.ok).toBe(false);
      expect(bookable(snapshot(choicesOf(soldOut.e, soldOut.city, NOW).find((c) => c.date === soldOut?.date && c.time === soldOut.time)!.unit, NOW))).toBe(false);
    }
    if (short) {
      const tier = short.e.tiers.find((t) => !t.soldOut);
      const order = (qty: number) => quote({ kind: "event", listingId: short!.e.id, city: short!.city, date: short!.date, slot: short!.e.slots ? short!.time : null, tierId: tier?.id ?? "", qty }, none, guestCtx(NOW));
      expect(order(short.left + 1).ok).toBe(false);
      expect(order(short.left).ok).toBe(true);
    }
  });
});
