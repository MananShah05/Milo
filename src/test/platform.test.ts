import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlatformData } from "@/platform/data";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signOut: vi.fn(async () => ({ error: null })) } } }));
vi.mock("@/lib/account.functions", () => ({ bookTickets: vi.fn(), listPassForReturn: vi.fn(), withdrawPassListing: vi.fn(), settlePass: vi.fn() }));
vi.mock("@/account/data", () => ({
  loadAccountData: vi.fn(async () => ({ displayName: null, bookings: [], passes: [], events: [], prefs: null })),
  savePrefs: vi.fn(async () => undefined),
  saveDisplayName: vi.fn(async () => null),
}));
vi.mock("@/lib/orders.functions", () => ({ placeOrder: vi.fn(), cancelOrder: vi.fn(), redeemVoucher: vi.fn(), takenSeats: vi.fn() }));
vi.mock("@/platform/data", () => ({ loadPlatform: vi.fn(), writeSaved: vi.fn(async () => true), writeReview: vi.fn(async () => true), writeSupport: vi.fn(async () => true) }));

const { LISTING_BY_ID, SEAT_ROWS, cinemasIn, dayKey, showKeyOf, showsFor, startOf } = await import("@/catalog/data");
const { simTaken } = await import("@/catalog/demand");
const { MAX_TICKETS, ctxFrom, guestCtx, quote, refundFor } = await import("@/catalog/pricing");
const { NO_FILTERS, search } = await import("@/catalog/search");
const { loadPlatform, writeSaved } = await import("@/platform/data");
const { usePlatform } = await import("@/platform/store");
const { useApp } = await import("@/store");

const NOW = Date.parse("2026-12-23T06:00:00Z");
const none = { coupon: null, giftCode: null };
const HOUR = 3600_000;

/** A real demo show tomorrow with enough free seats in the prime rows. */
function movieOrder(seatCount: number) {
  const m = LISTING_BY_ID["mv-monsoon-signal"];
  if (!m || m.kind !== "movie") throw new Error("movie missing");
  const date = dayKey(NOW, 1);
  for (const c of cinemasIn("mumbai")) {
    for (const show of showsFor(m, c.id, date)) {
      const key = showKeyOf(m.id, c.id, date, show.time);
      const free = ["D", "E", "F"].flatMap((r) => Array.from({ length: 12 }, (_, i) => `${r}${i + 1}`)).filter((s) => !simTaken(key, s, NOW));
      const gone = SEAT_ROWS.flatMap((r) => Array.from({ length: 12 }, (_, i) => `${r}${i + 1}`)).find((s) => simTaken(key, s, NOW));
      if (free.length >= seatCount && gone && show.format === "2D")
        return { input: { kind: "movie" as const, listingId: m.id, city: "mumbai" as const, cinemaId: c.id, date, time: show.time, seats: free.slice(0, seatCount), food: {} }, gone, key };
    }
  }
  throw new Error("no suitable demo show");
}
const eventOrder = (qty: number, tierId = "std") => ({ kind: "event" as const, listingId: "ev-tanvi-rao", city: "mumbai" as const, date: dayKey(NOW, 2), slot: null, tierId, qty });
const fact = (over: Partial<{ kind: string; status: string; createdAt: number; benefits: string[]; coupon: string | null }>) => ({ kind: "event", status: "confirmed", createdAt: NOW - HOUR, benefits: [], coupon: null, ...over });
const member = fact({ kind: "membership" });

describe("checkout totals", () => {
  it("itemises seats, snacks and booking fees", () => {
    const { input } = movieOrder(2);
    const q = quote({ ...input, food: { chai: 2 } }, none, guestCtx(NOW));
    if (!q.ok) throw new Error(q.error);
    // 2 prime seats at ₹270, fee 8% = ₹43, GST 18% of the fee = ₹8, two chai at ₹90.
    expect(q.subtotal).toBe(720);
    expect(q.fees).toBe(51);
    expect(q.total).toBe(771);
    expect(q.qty).toBe(2);
    expect(q.eventKey).toBe(q.showKey);
  });

  it("refuses unavailable seats and more than 5 tickets", () => {
    const { input, gone, key } = movieOrder(6);
    expect(quote(input, none, guestCtx(NOW)).ok).toBe(false);
    expect(quote({ ...input, seats: [gone] }, none, guestCtx(NOW)).ok).toBe(false);
    const one = input.seats.slice(0, 1);
    expect(quote({ ...input, seats: one }, none, { ...guestCtx(NOW), takenSeats: one }).ok).toBe(false);
    expect(key).toContain(input.cinemaId);
    expect(quote(eventOrder(MAX_TICKETS + 1), none, guestCtx(NOW)).ok).toBe(false);
    expect(quote(eventOrder(MAX_TICKETS), none, guestCtx(NOW)).ok).toBe(true);
  });

  it("refuses sold-out tiers, past dates and the concert itself", () => {
    expect(quote({ ...eventOrder(1), listingId: "ev-indie-tide", tierId: "lounge", date: dayKey(NOW, 4) }, none, guestCtx(NOW)).ok).toBe(false);
    expect(quote({ ...eventOrder(1), date: dayKey(NOW, -1) }, none, guestCtx(NOW)).ok).toBe(false);
    expect(quote({ ...eventOrder(1), listingId: "encore-concert", tierId: "any" }, none, guestCtx(NOW)).ok).toBe(false);
  });

  it("applies a once-only coupon one time", () => {
    const first = quote(eventOrder(2), { coupon: "atlas100", giftCode: null }, guestCtx(NOW));
    if (!first.ok) throw new Error(first.error);
    expect(first.coupon).toBe("ATLAS100");
    expect(first.couponOnce).toBe(true);
    expect(first.total).toBe(998 + 80 + 14 - 100);
    const again = quote(eventOrder(2), { coupon: "ATLAS100", giftCode: null }, ctxFrom([fact({ coupon: "ATLAS100" })], NOW, 0, []));
    if (!again.ok) throw new Error(again.error);
    expect(again.coupon).toBeNull();
    expect(again.total).toBe(998 + 94);
    expect(again.couponNote).toMatch(/already been used/);
  });

  it("waives the booking fee for members three times a month only", () => {
    const waived = quote(eventOrder(1), none, ctxFrom([member], NOW, 0, []));
    if (!waived.ok) throw new Error(waived.error);
    expect(waived.total).toBe(499);
    expect(waived.benefits).toEqual(["fee_waiver"]);
    const used = [member, ...[1, 2, 3].map(() => fact({ benefits: ["fee_waiver"] }))];
    const full = quote(eventOrder(1), none, ctxFrom(used, NOW, 0, []));
    if (!full.ok) throw new Error(full.error);
    expect(full.total).toBe(499 + 40 + 7);
    expect(full.benefits).toEqual([]);
  });

  it("stacks the restaurant offer, coupon and membership on a dining bill and caps the gift voucher at its balance", () => {
    const bill = { kind: "dining" as const, mode: "bill" as const, listingId: "dn-saffron", city: "mumbai" as const, bill: 2000, offerId: "flat15" };
    const q = quote(bill, { coupon: "DINE15", giftCode: "GV-AAAA-BBBB" }, ctxFrom([member], NOW, 300, []));
    if (!q.ok) throw new Error(q.error);
    // Offer 15% = 300, member 10% = 200, coupon 15% capped at 250, then ₹300 of gift voucher.
    expect(q.discount).toBe(750);
    expect(q.giftApplied).toBe(300);
    expect(q.total).toBe(950);
    expect(quote({ ...bill, bill: 50 }, none, guestCtx(NOW)).ok).toBe(false);
  });

  it("gives members one free rental a month and never sells a second membership", () => {
    const rent = { kind: "stream" as const, listingId: "sm-signal-lost", mode: "rent" as const };
    const free = quote(rent, none, ctxFrom([member], NOW, 0, []));
    expect(free.ok && free.total).toBe(0);
    const paid = quote(rent, none, ctxFrom([member, fact({ kind: "stream", benefits: ["free_rental"] })], NOW, 0, []));
    expect(paid.ok && paid.total).toBe(99);
    expect(quote({ kind: "membership" }, none, ctxFrom([member], NOW, 0, [])).ok).toBe(false);
  });
});

describe("cancellation policy", () => {
  const order = { status: "confirmed", total: 1092, fees: 94, feeWaived: false, giftApplied: 0, redeemed: false, giftSpent: false, mode: null };
  it("refunds events by how far away they are, keeping the fees", () => {
    expect(refundFor({ ...order, kind: "event", startsAt: NOW + 72 * HOUR }, NOW)).toMatchObject({ allowed: true, amount: 998 });
    expect(refundFor({ ...order, kind: "event", startsAt: NOW + 30 * HOUR }, NOW)).toMatchObject({ allowed: true, amount: 499 });
    expect(refundFor({ ...order, kind: "event", startsAt: NOW + 5 * HOUR }, NOW).allowed).toBe(false);
  });
  it("keeps back no fee when membership waived it", () => {
    expect(refundFor({ ...order, kind: "event", total: 499, fees: 47, feeWaived: true, startsAt: NOW + 72 * HOUR }, NOW)).toMatchObject({ allowed: true, amount: 499 });
  });
  it("closes movie cancellation 4 hours before the show", () => {
    expect(refundFor({ ...order, kind: "movie", startsAt: NOW + 5 * HOUR }, NOW).allowed).toBe(true);
    expect(refundFor({ ...order, kind: "movie", startsAt: NOW + 3 * HOUR }, NOW).allowed).toBe(false);
  });
  it("never refunds redeemed vouchers, paid bills, rentals or a cancelled order twice", () => {
    expect(refundFor({ ...order, kind: "store", startsAt: NOW + 99 * HOUR, redeemed: true }, NOW).allowed).toBe(false);
    expect(refundFor({ ...order, kind: "store", startsAt: NOW + 99 * HOUR }, NOW)).toMatchObject({ allowed: true, amount: 1092 });
    expect(refundFor({ ...order, kind: "dining", mode: "bill", startsAt: null }, NOW).allowed).toBe(false);
    expect(refundFor({ ...order, kind: "stream", startsAt: null }, NOW).allowed).toBe(false);
    expect(refundFor({ ...order, kind: "gift", startsAt: null, giftSpent: true }, NOW).allowed).toBe(false);
    expect(refundFor({ ...order, kind: "event", status: "cancelled", startsAt: NOW + 99 * HOUR }, NOW).allowed).toBe(false);
  });
  it("puts gift voucher money back on the voucher, not the payment method", () => {
    expect(refundFor({ ...order, kind: "store", total: 500, fees: 0, giftApplied: 299, startsAt: NOW + 99 * HOUR }, NOW)).toMatchObject({ amount: 500, giftRestore: 299 });
  });
});

describe("discover search", () => {
  const ids = (city: Parameters<typeof search>[0], f: Partial<typeof NO_FILTERS>) => search(city, { ...NO_FILTERS, ...f }, NOW).map((l) => l.id);
  it("finds artists, venues and titles within the chosen city", () => {
    expect(ids("mumbai", { q: "tanvi" })).toEqual(["ev-tanvi-rao"]);
    expect(ids("mumbai", { q: "kala mandap" })).toContain("ev-tanvi-rao");
    expect(ids("mumbai", { q: "aarohi" })).toEqual(["encore-concert"]);
    expect(ids("delhi-ncr", { q: "paper boats" })).toEqual([]);
    expect(ids("chennai", { q: "paper boats" })).toEqual(["mv-paper-boats"]);
  });
  it("filters by category, price, language and date, and sorts by price", () => {
    expect(ids("bengaluru", { cat: "dining" }).every((id) => id.startsWith("dn-"))).toBe(true);
    expect(ids("kolkata", { price: "free" })).toEqual(["ev-lit-lanterns"]);
    expect(ids("chennai", { lang: "Malayalam" })).toEqual(["mv-paper-boats"]);
    expect(ids("mumbai", { cat: "comedy", date: "today" })).toEqual([]);
    const sorted = search("pune", { ...NO_FILTERS, cat: "stores", sort: "low" }, NOW);
    expect(sorted.length).toBeGreaterThan(1);
    expect(startOf(dayKey(NOW), "00:00")).toBeLessThanOrEqual(NOW);
  });
});

describe("account isolation for orders and saved items", () => {
  const KEY = "encore-atlas:discover:v1";
  const data = (saved: string[], orderId?: string): PlatformData => ({
    orders: orderId ? [{ id: orderId, kind: "event", listingId: "ev-tanvi-rao", title: "Tanvi Rao", city: "mumbai", details: {}, lines: [], subtotal: 499, fees: 47, discount: 0, giftApplied: 0, total: 546, qty: 1, coupon: null, benefits: [], startsAt: null, status: "confirmed", refundAmount: null, refundRef: null, redeemedAt: null, at: NOW }] : [],
    gifts: [], saved: saved.map((id) => ({ id, remind: false })), reviews: {},
  });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const A = { id: "user-a", email: "a@example.test" };
  const B = { id: "user-b", email: "b@example.test" };

  beforeEach(async () => {
    vi.mocked(loadPlatform).mockReset();
    vi.mocked(writeSaved).mockReset();
    vi.mocked(writeSaved).mockResolvedValue(true);
    useApp.getState().setUser(null);
    localStorage.setItem(KEY, JSON.stringify({ city: "pune", saved: ["dn-olive"] }));
    usePlatform.getState().init();
  });

  it("keeps a guest's saved list on the device and never copies it into an account", async () => {
    expect(usePlatform.getState().city).toBe("pune");
    vi.mocked(loadPlatform).mockResolvedValue(data(["mv-kaapi-chaos"], "EA-OAAAAAAAA"));
    useApp.getState().setUser(A);
    expect(usePlatform.getState().orders).toEqual([]);
    await settle();
    const s = usePlatform.getState();
    expect(s.saved.map((x) => x.id)).toEqual(["mv-kaapi-chaos"]);
    expect(s.orders.map((o) => o.id)).toEqual(["EA-OAAAAAAAA"]);
    await s.toggleSaved("st-glow");
    expect(writeSaved).toHaveBeenCalledWith("user-a", "st-glow", true, false);
    expect(writeSaved).not.toHaveBeenCalledWith("user-a", "dn-olive", expect.anything(), expect.anything());
    const stored = localStorage.getItem(KEY) ?? "";
    expect(stored).toContain("dn-olive");
    expect(stored).not.toContain("st-glow");
    expect(stored).not.toContain("EA-OAAAAAAAA");
  });

  it("drops everything from the account on sign-out and ignores a late answer for the previous account", async () => {
    let finish: (d: PlatformData) => void = () => undefined;
    vi.mocked(loadPlatform).mockImplementationOnce(() => new Promise((r) => { finish = r; }));
    useApp.getState().setUser(A);
    vi.mocked(loadPlatform).mockResolvedValue(data(["sm-tiny-tigers"], "EA-OBBBBBBBB"));
    useApp.getState().setUser(B);
    await settle();
    finish(data(["mv-kaapi-chaos"], "EA-OAAAAAAAA"));
    await settle();
    expect(usePlatform.getState().orders.map((o) => o.id)).toEqual(["EA-OBBBBBBBB"]);
    useApp.getState().setUser(null);
    const s = usePlatform.getState();
    expect(s.orders).toEqual([]);
    expect(s.saved).toEqual([]);
    expect(s.guestSaved).toEqual(["dn-olive"]);
    expect(await s.setRemind("dn-olive", true)).toMatch(/Sign in/);
  });
  /** A write that stays open until the test answers it. */
  function heldWrite() {
    let answer: (ok: boolean) => void = () => undefined;
    vi.mocked(writeSaved).mockImplementationOnce(() => new Promise<boolean>((r) => { answer = r; }));
    return (ok: boolean) => answer(ok);
  }
  async function signedIn(user: typeof A, saved: string[]) {
    vi.mocked(loadPlatform).mockResolvedValue(data(saved));
    useApp.getState().setUser(user);
    await settle();
    expect(usePlatform.getState().status).toBe("ready");
  }
  const ids = () => usePlatform.getState().saved.map((x) => x.id);

  it("shows a save as pending, not saved, until the database confirms it", async () => {
    await signedIn(A, ["mv-kaapi-chaos"]);
    const answer = heldWrite();
    const done = usePlatform.getState().toggleSaved("st-glow");
    expect(usePlatform.getState().saving).toEqual({ "st-glow": "save" });
    expect(ids()).toEqual(["mv-kaapi-chaos"]);
    answer(true);
    expect(await done).toBeNull();
    expect(usePlatform.getState().saving).toEqual({});
    expect(ids()).toEqual(["st-glow", "mv-kaapi-chaos"]);
  });

  it("keeps an item listed until its removal is confirmed", async () => {
    await signedIn(A, ["mv-kaapi-chaos"]);
    const answer = heldWrite();
    const done = usePlatform.getState().toggleSaved("mv-kaapi-chaos");
    expect(usePlatform.getState().saving).toEqual({ "mv-kaapi-chaos": "remove" });
    expect(ids()).toEqual(["mv-kaapi-chaos"]);
    answer(true);
    await done;
    expect(ids()).toEqual([]);
    expect(writeSaved).toHaveBeenCalledWith("user-a", "mv-kaapi-chaos", false, false);
  });

  it("ignores repeat taps on one listing while its write is on its way, and lets other listings through", async () => {
    await signedIn(A, []);
    const answer = heldWrite();
    const first = usePlatform.getState().toggleSaved("st-glow");
    expect(await usePlatform.getState().toggleSaved("st-glow")).toBeNull();
    expect(await usePlatform.getState().toggleSaved("st-glow")).toBeNull();
    expect(await usePlatform.getState().setRemind("st-glow", true)).toMatch(/Still saving/);
    expect(writeSaved).toHaveBeenCalledTimes(1);
    await usePlatform.getState().toggleSaved("dn-olive");
    expect(writeSaved).toHaveBeenCalledTimes(2);
    answer(true);
    await first;
    expect(ids().sort()).toEqual(["dn-olive", "st-glow"]);
    // Once confirmed, the next tap is a real removal.
    await usePlatform.getState().toggleSaved("st-glow");
    expect(writeSaved).toHaveBeenLastCalledWith("user-a", "st-glow", false, false);
    expect(ids()).toEqual(["dn-olive"]);
  });

  it("leaves the list as it was when a write fails, marks the listing, and clears the mark on a retry that works", async () => {
    await signedIn(A, ["mv-kaapi-chaos"]);
    vi.mocked(writeSaved).mockResolvedValueOnce(false);
    expect(await usePlatform.getState().toggleSaved("st-glow")).toMatch(/couldn't be saved/);
    expect(ids()).toEqual(["mv-kaapi-chaos"]);
    expect(usePlatform.getState().saveProblems).toEqual({ "st-glow": true });
    expect(usePlatform.getState().saving).toEqual({});
    vi.mocked(writeSaved).mockRejectedValueOnce(new Error("offline"));
    expect(await usePlatform.getState().toggleSaved("mv-kaapi-chaos")).toMatch(/couldn't be saved/);
    expect(ids()).toEqual(["mv-kaapi-chaos"]);
    expect(await usePlatform.getState().toggleSaved("st-glow")).toBeNull();
    expect(usePlatform.getState().saveProblems).toEqual({ "mv-kaapi-chaos": true });
    expect(ids()).toEqual(["st-glow", "mv-kaapi-chaos"]);
  });

  it("a failed write on one listing does not undo a confirmed save on another", async () => {
    await signedIn(A, []);
    const failLater = heldWrite();
    const slow = usePlatform.getState().toggleSaved("st-glow");
    await usePlatform.getState().toggleSaved("dn-olive");
    failLater(false);
    await slow;
    expect(ids()).toEqual(["dn-olive"]);
  });

  it("does not change the list before it has loaded", async () => {
    let finish: (d: PlatformData) => void = () => undefined;
    vi.mocked(loadPlatform).mockImplementationOnce(() => new Promise((r) => { finish = r; }));
    useApp.getState().setUser(A);
    expect(await usePlatform.getState().toggleSaved("mv-kaapi-chaos")).toMatch(/hasn't loaded/);
    expect(writeSaved).not.toHaveBeenCalled();
    finish(data(["mv-kaapi-chaos"]));
    await settle();
    expect(ids()).toEqual(["mv-kaapi-chaos"]);
  });

  it("keeps a confirmed save when an older list read arrives after it", async () => {
    await signedIn(A, []);
    let finish: (d: PlatformData) => void = () => undefined;
    vi.mocked(loadPlatform).mockImplementationOnce(() => new Promise((r) => { finish = r; }));
    const reading = usePlatform.getState().refresh();
    await usePlatform.getState().toggleSaved("st-glow");
    finish(data([], "EA-OAAAAAAAA"));
    await reading;
    expect(ids()).toEqual(["st-glow"]);
    expect(usePlatform.getState().orders.map((o) => o.id)).toEqual(["EA-OAAAAAAAA"]);
  });

  it("drops a pending save and its result on sign-out, and never shows it to the next account", async () => {
    await signedIn(A, []);
    const answer = heldWrite();
    const done = usePlatform.getState().toggleSaved("st-glow");
    useApp.getState().setUser(null);
    expect(usePlatform.getState().saving).toEqual({});
    await signedIn(B, ["sm-tiny-tigers"]);
    answer(true);
    expect(await done).toBeNull();
    expect(ids()).toEqual(["sm-tiny-tigers"]);
    expect(usePlatform.getState().saving).toEqual({});
    expect(usePlatform.getState().saveProblems).toEqual({});
    expect(usePlatform.getState().guestSaved).toEqual(["dn-olive"]);
    // B's own tap on the same listing is not blocked by A's earlier one and is written for B only.
    await usePlatform.getState().toggleSaved("st-glow");
    expect(writeSaved).toHaveBeenLastCalledWith("user-b", "st-glow", true, false);
  });

  it("a failure that arrives after an account switch is not reported to the new account", async () => {
    await signedIn(A, []);
    const answer = heldWrite();
    const done = usePlatform.getState().toggleSaved("st-glow");
    await signedIn(B, []);
    answer(false);
    expect(await done).toBeNull();
    expect(usePlatform.getState().saveProblems).toEqual({});
  });

  it("moves the reminder switch only once the change is stored", async () => {
    await signedIn(A, ["ev-tanvi-rao"]);
    const answer = heldWrite();
    const done = usePlatform.getState().setRemind("ev-tanvi-rao", true);
    expect(usePlatform.getState().saved).toEqual([{ id: "ev-tanvi-rao", remind: false }]);
    answer(true);
    expect(await done).toBeNull();
    expect(usePlatform.getState().saved).toEqual([{ id: "ev-tanvi-rao", remind: true }]);
  });
});
