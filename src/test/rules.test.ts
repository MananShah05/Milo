import { describe, expect, it } from "vitest";

import {
  estimateSellout,
  predictedRate,
  priceBreakdown,
  rollingRate,
  validateBooking,
  type Tick,
} from "@/sim/sales";
import { alternativeFor } from "@/sim/travel";
import { findNearest, findRoute } from "@/venue/graph";
import { SECTIONS, VIEW_BY_ID, computePicks } from "@/venue/model";

const now = 1_800_000_000_000;
const tick = (secondsAgo: number, n: number): Tick => ({ t: now - secondsAgo * 1000, total: n, by: { "207": n } });

describe("ticket sales rates", () => {
  // 6 sold in the last minute, 6 more in the minute before, 8 more between 2 and 10 minutes ago.
  const history = [tick(10, 6), tick(90, 6), tick(300, 8)];

  it("rolling rate counts only the last 60 seconds", () => {
    expect(rollingRate(history, now)).toBe(6);
  });

  it("predicted rate is 60% of the 2-minute rate plus 40% of the 10-minute rate", () => {
    expect(predictedRate(history, now)).toBeCloseTo(0.6 * 6 + 0.4 * 2, 6);
    expect(predictedRate(history, now)).not.toBe(rollingRate(history, now));
  });

  it("estimates a sell-out window around remaining / predicted", () => {
    const e = estimateSellout(100, 4, now);
    expect(e).toMatchObject({ kind: "window", minutes: 25 });
    if (e.kind === "window") {
      expect(e.from).toBe(now + 20 * 60_000);
      expect(e.to).toBe(now + 31.25 * 60_000);
    }
  });

  it("handles sold out, zero rate and too-slow sales", () => {
    expect(estimateSellout(0, 5, now).kind).toBe("soldout");
    expect(estimateSellout(50, 0, now).kind).toBe("none");
    expect(estimateSellout(50, 0.1, now).kind).toBe("none");
  });
});

describe("booking rules", () => {
  it("itemises fees: 8% convenience, 18% GST on it, ₹40 facility per ticket", () => {
    expect(priceBreakdown(5200, 2)).toEqual({
      unit: 5200,
      qty: 2,
      subtotal: 10400,
      convenience: 832,
      gst: 150,
      facility: 80,
      total: 11462,
    });
  });

  it("rejects more tickets than are left, sold-out sections and over-limit orders", () => {
    expect(validateBooking({ remaining: 4, qty: 5, alreadyBooked: 0 })).toMatch(/Only 4/);
    expect(validateBooking({ remaining: 0, qty: 1, alreadyBooked: 0 })).toMatch(/sold out/);
    expect(validateBooking({ remaining: 50, qty: 6, alreadyBooked: 0 })).toMatch(/up to 5/);
    expect(validateBooking({ remaining: 50, qty: 3, alreadyBooked: 3 })).toMatch(/5 tickets per buyer/);
    expect(validateBooking({ remaining: 50, qty: 2, alreadyBooked: 3 })).toBeNull();
    expect(validateBooking({ remaining: 50, qty: 2, alreadyBooked: 0 })).toBeNull();
  });
});

describe("views and picks", () => {
  it("flags the floor block behind the sound tower as obstructed", () => {
    expect(VIEW_BY_ID["FLB"]?.rating).not.toBe("clear");
    expect(VIEW_BY_ID["FLB"]?.warning).toMatch(/sound & camera tower/);
    expect(VIEW_BY_ID["207"]?.rating).toBe("clear");
  });

  it("recommends only sections with tickets, and a clear view for best view", () => {
    const remaining = Object.fromEntries(SECTIONS.map((s) => [s.id, s.id === "PIT" ? 0 : 10]));
    const picks = computePicks(remaining);
    expect(picks.closest).not.toBe("PIT");
    expect(VIEW_BY_ID[picks.view ?? ""]?.rating).toBe("clear");
    expect(SECTIONS.find((s) => s.id === picks.accessible)?.accessible).toBe(true);
  });
});

describe("directions", () => {
  it("draws one connected line whose steps add up", () => {
    const r = findRoute("MT", "207", false);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.steps.reduce((a, s) => a + s.meters, 0)).toBeCloseTo(r.meters, 6);
    expect(r.steps[0]?.from).toBe(0);
    expect(r.steps.at(-1)?.to).toBe(r.points.length - 1);
    for (let i = 1; i < r.steps.length; i++) expect(r.steps[i]?.from).toBe(r.steps[i - 1]?.to);
  });

  it("step-free routes avoid every staircase", () => {
    const normal = findRoute("P1", "106", false);
    const free = findRoute("P1", "106", true);
    expect(normal.ok && free.ok).toBe(true);
    if (free.ok && normal.ok) {
      expect(free.hasStairs).toBe(false);
      expect(free.seconds).toBeGreaterThanOrEqual(normal.seconds);
    }
    expect(findRoute("G1", "203", true).ok).toBe(false);
  });

  it("finds the nearest accessible washroom", () => {
    const r = findNearest("107", ["W1", "W4"], true);
    expect(r.ok && r.destId).toBe("W1");
  });
});

describe("parking", () => {
  it("offers the other lot of the same type when one is full, else the metro", () => {
    expect(alternativeFor("P1", { P1: 0, P2: 40, B1: 5, B2: 0 }).id).toBe("P2");
    expect(alternativeFor("B2", { P1: 0, P2: 40, B1: 0, B2: 0 }).id).toBe("MT");
  });
});

import { SHOW, defaultTrip, nearestArea, planOutbound, planReturn } from "@/sim/journey";
import { MATCH_DELAY_MS, dueMatches, listPass, matchPass, usedAllowance, withdrawPass, type Pass } from "@/sim/passes";

describe("passes and the face-value queue", () => {
  const showStart = now + 86_400_000;
  const mk = (n: number): Pass[] =>
    Array.from({ length: n }, (_, i) => ({ id: `P${i}`, bookingId: "B", sectionId: "206", seat: `S${i}`, facePrice: 3542, status: "active" as const }));

  it("every pass costs the same exact inclusive price", () => {
    expect(priceBreakdown(3200, 3).total / 3).toBe(priceBreakdown(3200, 1).total);
  });

  it("lists one pass at a time and lets it be withdrawn before a match", () => {
    const listed = listPass(mk(5), "P0", now, showStart);
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listPass(listed.passes, "P1", now, showStart).ok).toBe(false);
    const back = withdrawPass(listed.passes, "P0");
    expect(back.ok && back.passes.every((p) => p.status === "active")).toBe(true);
  });

  it("matches at the exact original price, voids the pass and refunds once", () => {
    const listed = listPass(mk(5), "P0", now, showStart);
    if (!listed.ok) throw new Error("should list");
    expect(dueMatches(listed.passes, now + MATCH_DELAY_MS - 1)).toEqual([]);
    expect(dueMatches(listed.passes, now + MATCH_DELAY_MS)).toEqual(["P0"]);
    const once = matchPass(listed.passes, "P0", now, "RF-1");
    const twice = matchPass(once, "P0", now + 5, "RF-2");
    expect(twice[0]).toMatchObject({ status: "resold", refund: { amount: 3542, ref: "RF-1" } });
    expect(twice.filter((p) => p.status === "active")).toHaveLength(4);
    expect(withdrawPass(twice, "P0").ok).toBe(false);
    expect(listPass(twice, "P0", now, showStart).ok).toBe(false); // one ownership change only
    expect(usedAllowance(twice)).toBe(5); // returned passes still count towards the limit
  });

  it("does not list after the show has started", () => {
    expect(listPass(mk(1), "P0", showStart, showStart).ok).toBe(false);
  });
});

describe("leave-by and return times", () => {
  const clock = (m: number) => String(m);
  const names = { drop: "Stop", gate: "Gate 1", seat: "Section 206" };

  it("works back from the show minus 30 min early seating", () => {
    const base = { ...defaultTrip(), areaId: "manual", manualMin: 40, mode: "metro" as const, securityMin: 20 };
    const out = planOutbound(base, { toGateMin: 5, gateToSeatMin: 2 }, names);
    expect(out.seatedBy).toBe(SHOW.startMin - 30);
    // 19:00 seated − 2 walk − 20 security − 5 walk − 3 alighting − 40 journey
    expect(out.leaveBy).toBe(19 * 60 - 2 - 20 - 5 - 3 - 40);
    const more = planOutbound({ ...base, securityMin: 35, ticketPickup: true }, { toGateMin: 5, gateToSeatMin: 2 }, names);
    expect(more.leaveBy).toBe(out.leaveBy - 15 - 15);
  });

  it("traffic slows road travel only", () => {
    const walk = { toGateMin: 5, gateToSeatMin: 2 };
    const cab = { ...defaultTrip(), areaId: "manual", manualMin: 50, mode: "cab" as const };
    expect(planOutbound({ ...cab, traffic: "heavy" }, walk, names).journeyMin).toBe(70);
    expect(planOutbound({ ...cab, mode: "metro", traffic: "heavy" }, walk, names).journeyMin).toBe(50);
  });

  it("warns on a tight or missed last departure, across midnight", () => {
    const bus = { ...defaultTrip(), mode: "bus" as const, overrunMin: 0 };
    expect(planReturn(bus, { seatToDropMin: 6 }, names, null, clock).warnings).toEqual([]);
    expect(planReturn({ ...bus, overrunMin: 45 }, { seatToDropMin: 6 }, names, null, clock).warnings[0]?.level).toBe("tight");
    expect(planReturn({ ...bus, overrunMin: 75 }, { seatToDropMin: 6 }, names, null, clock).warnings[0]?.level).toBe("missed");
    const metro = planReturn({ ...defaultTrip(), mode: "metro", overrunMin: 105 }, { seatToDropMin: 6 }, names, null, clock);
    expect(metro.atDrop).toBeGreaterThan(1440);
    expect(metro.warnings[0]?.level).toBe("missed");
  });

  it("warns when the bike lot closes at 12:30 AM before you get out", () => {
    const bike = { ...defaultTrip(), mode: "bike" as const, overrunMin: 90 };
    expect(planReturn(bike, { seatToDropMin: 6 }, { ...names, drop: "Bike Lot" }, 24 * 60 + 30, clock).warnings[0]?.text).toMatch(/closes/);
  });

  it("matches a position to the nearest sample area, or none when far away", () => {
    expect(nearestArea(19.08, 73.0)?.id).toBe("vashi");
    expect(nearestArea(28.61, 77.21)).toBeNull();
  });
});
