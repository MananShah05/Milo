import { describe, expect, it } from "vitest";

import { SEATS_PER_ROW, SEAT_ROWS } from "@/catalog/data";
import { AISLE_AFTER, seatsNearby, seatsTogether } from "@/catalog/together";
import { netBalances, parseRupees, rupees, splitPaise, transfersFor, upiLink } from "@/community/money";
import { sharedHints, withinBudget } from "@/community/shared";

const all = () => new Set(SEAT_ROWS.flatMap((r) => Array.from({ length: SEATS_PER_ROW }, (_, i) => `${r}${i + 1}`)));
const num = (s: string) => Number(s.slice(1));

describe("sitting together in the cinema", () => {
  it("finds seats in one row that never cross the aisle", () => {
    for (const n of [2, 3, 4, 5]) {
      const opts = seatsTogether(new Set(), n);
      expect(opts.length).toBe(3);
      for (const o of opts) {
        expect(o.seats).toHaveLength(n);
        expect(new Set(o.seats.map((s) => s.charAt(0))).size).toBe(1);
        const ns = o.seats.map(num);
        expect(Math.max(...ns) - Math.min(...ns)).toBe(n - 1);
        expect(ns.every((x) => x <= AISLE_AFTER) || ns.every((x) => x > AISLE_AFTER)).toBe(true);
      }
    }
  });
  it("never offers a taken seat and skips a gap in the row", () => {
    const taken = all();
    for (const s of ["E1", "E2", "E4", "E5", "E6", "E7"]) taken.delete(s);
    expect(seatsTogether(taken, 4)).toEqual([]);
    expect(seatsTogether(taken, 3)[0]?.seats).toEqual(["E4", "E5", "E6"]);
    const near = seatsNearby(taken, 4)[0];
    expect(near?.seats.every((s) => !taken.has(s))).toBe(true);
    expect(near?.seats).toHaveLength(4);
  });
  it("offers two rows when no single row fits, and nothing when the hall is full", () => {
    const taken = all();
    for (const s of ["D3", "D4", "E3", "E4"]) taken.delete(s);
    expect(seatsTogether(taken, 4)).toEqual([]);
    expect(seatsNearby(taken, 4)[0]).toMatchObject({ kind: "rows" });
    expect(seatsNearby(taken, 4)[0]?.seats.sort()).toEqual(["D3", "D4", "E3", "E4"]);
    expect(seatsTogether(all(), 2)).toEqual([]);
    expect(seatsNearby(all(), 2)).toEqual([]);
    expect(seatsTogether(new Set(), 7)).toEqual([]);
  });
});

describe("shared expenses", () => {
  it("splits to the exact paisa", () => {
    expect(splitPaise(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(splitPaise(100, 4)).toEqual([25, 25, 25, 25]);
    expect(splitPaise(1, 3)).toEqual([1, 0, 0]);
    for (const [t, n] of [[99999, 7], [12345, 5], [5, 21]] as const) expect(splitPaise(t, n).reduce((a, b) => a + b, 0)).toBe(t);
    expect(splitPaise(100, 0)).toEqual([]);
  });
  it("balances sum to zero and transfers clear them", () => {
    const net = netBalances(
      [{ payer: "a", paise: 10000, shares: [{ who: "a", paise: 3334 }, { who: "b", paise: 3333 }, { who: "c", paise: 3333 }] }, { payer: "b", paise: 900, shares: [{ who: "a", paise: 450 }, { who: "b", paise: 450 }] }],
      [{ from: "c", to: "a", paise: 1000 }],
    );
    expect([...net.values()].reduce((x, y) => x + y, 0)).toBe(0);
    expect(net.get("c")).toBe(-2333);
    const t = transfersFor(net);
    expect(t).toEqual([{ from: "b", to: "a", paise: 2883 }, { from: "c", to: "a", paise: 2333 }]);
    for (const x of t) net.set(x.from, (net.get(x.from) ?? 0) + x.paise), net.set(x.to, (net.get(x.to) ?? 0) - x.paise);
    expect([...net.values()].every((v) => v === 0)).toBe(true);
  });
  it("reads and writes rupee amounts", () => {
    expect(parseRupees("1,250.5")).toBe(125050);
    expect(parseRupees("0")).toBeNull();
    expect(parseRupees("12.345")).toBeNull();
    expect(parseRupees("abc")).toBeNull();
    expect(rupees(333350)).toBe("₹3,333.50");
    expect(rupees(-5000)).toBe("₹50");
    expect(upiLink("ria@okbank", "ria", 33333, "Plan: Dinner")).toBe("upi://pay?pa=ria%40okbank&pn=ria&am=333.33&cu=INR&tn=Plan%3A%20Dinner");
  });
});

describe("match hints", () => {
  it("names only what both people chose, and budget stays out of it", () => {
    expect(sharedHints({ interests: ["Comedy", "Food"], languages: ["Hindi"] }, { interests: ["Comedy"], languages: ["Hindi", "Tamil"] })).toEqual(["Comedy", "Speaks Hindi"]);
    expect(sharedHints({ interests: [], languages: [] }, { interests: ["Comedy"], languages: ["Hindi"] })).toEqual([]);
    expect(withinBudget("low", 400)).toBe(true);
    expect(withinBudget("low", 900)).toBe(false);
    expect(withinBudget("high", 9000)).toBe(true);
  });
});
