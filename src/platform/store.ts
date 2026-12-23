// State for the Discover journeys. The device keeps only the chosen city and a guest's saved list.
// Orders, vouchers, saved items and reviews of a signed-in person are held in memory only and
// are dropped the moment they sign out or another account signs in.
import { useMemo } from "react";
import { create } from "zustand";

import { isCity, type CityId } from "@/catalog/data";
import { ctxFrom, type Ctx, type OrderFacts } from "@/catalog/pricing";
import { cancelOrder, redeemVoucher } from "@/lib/orders.functions";
import { loadPlatform, writeReview, writeSaved, writeSupport, type Gift, type Order, type Review, type SavedItem } from "@/platform/data";
import { useApp } from "@/store";

const KEY = "encore-atlas:discover:v1";
const FAILED = "That couldn't be saved. Check your connection and try again.";
const BUSY = "Still saving. Try again in a moment.";
const NOT_LOADED = "Your saved list hasn't loaded yet. Try again in a moment.";

/** What is being written for one listing right now. */
export type SavePending = "save" | "remove" | "remind";

interface PlatformState {
  city: CityId;
  /** Saved on this device by a guest. Never copied into an account. */
  guestSaved: string[];
  userId: string | null;
  status: "guest" | "loading" | "ready" | "error";
  orders: Order[];
  gifts: Gift[];
  saved: SavedItem[];
  reviews: Record<string, Review>;
  /** Listings with a saved-list write still on its way. `saved` changes only once the database confirms it. */
  saving: Record<string, SavePending>;
  /** Listings whose last saved-list write failed, until the next try. */
  saveProblems: Record<string, true>;
  /** Counts confirmed saved-list writes, so an older load can't overwrite them. */
  savedRev: number;
  init: () => void;
  setCity: (city: CityId) => void;
  syncUser: (userId: string | null) => void;
  refresh: () => Promise<void>;
  toggleSaved: (id: string) => Promise<string | null>;
  setRemind: (id: string, remind: boolean) => Promise<string | null>;
  saveReview: (id: string, review: Review | null) => Promise<string | null>;
  cancel: (orderId: string) => Promise<string | null>;
  redeem: (orderId: string) => Promise<string | null>;
  askSupport: (orderId: string | null, topic: string, message: string) => Promise<string | null>;
}

const EMPTY = { orders: [], gifts: [], saved: [], reviews: {}, saving: {}, saveProblems: {} };
const without = <T,>(map: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(map).filter(([k]) => k !== id));

/** Goes up at every sign-in, sign-out and account switch: an answer from an earlier one is dropped. */
let epoch = 0;
// While a save is on its way, leaving the page asks first. Listening only then keeps normal navigation untouched.
const warnLeaving = (e: BeforeUnloadEvent) => e.preventDefault();
function guardLeaving(on: boolean) {
  if (typeof window === "undefined") return;
  if (on) window.addEventListener("beforeunload", warnLeaving);
  else window.removeEventListener("beforeunload", warnLeaving);
}
function readDevice(): { city: CityId; guestSaved: string[] } {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "{}") as { city?: unknown; saved?: unknown };
    return { city: isCity(d.city) ? d.city : "mumbai", guestSaved: Array.isArray(d.saved) ? d.saved.filter((x): x is string => typeof x === "string").slice(0, 200) : [] };
  } catch {
    return { city: "mumbai", guestSaved: [] };
  }
}
function writeDevice(s: PlatformState) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ city: s.city, saved: s.guestSaved }));
  } catch {
    // Storage full or blocked: the choice lasts for this visit.
  }
}

const CANCEL_MESSAGE: Record<string, string> = {
  missing: "Order not found on this account.",
  already: "This order is already cancelled.",
  redeemed: "This voucher has been redeemed and can't be cancelled.",
  gift_spent: "Part of this gift voucher has been spent, so it can't be refunded.",
  expired: "This voucher has expired.",
  not_voucher: "Only store vouchers can be redeemed.",
};

export const usePlatform = create<PlatformState>((set, get) => ({
  city: "mumbai",
  guestSaved: [],
  userId: null,
  status: "guest",
  ...EMPTY,
  savedRev: 0,
  init: () => set(readDevice()),
  setCity: (city) => {
    set({ city });
    writeDevice(get());
  },
  syncUser: (userId) => {
    if (get().userId === userId) return;
    epoch += 1;
    guardLeaving(false);
    // Whoever was here before, nothing of theirs stays, pending saves and their errors included.
    set({ userId, status: userId ? "loading" : "guest", ...EMPTY });
    if (userId) void get().refresh();
  },
  refresh: async () => {
    const userId = get().userId;
    if (!userId) return;
    const mine = epoch;
    const rev = get().savedRev;
    try {
      const d = await loadPlatform(userId);
      // An answer that arrives after a sign-out or account switch is dropped.
      if (epoch !== mine) return;
      const s = get();
      // A list read before a save was confirmed, or while one is on its way, is older than what is shown.
      const keep = s.status === "ready" && (s.savedRev !== rev || Object.keys(s.saving).length > 0);
      set({ ...d, ...(keep ? { saved: s.saved } : {}), status: "ready" });
    } catch {
      if (epoch === mine && get().status === "loading") set({ status: "error" });
    }
  },
  toggleSaved: async (id) => {
    const s = get();
    if (!s.userId) {
      set({ guestSaved: s.guestSaved.includes(id) ? s.guestSaved.filter((x) => x !== id) : [id, ...s.guestSaved] });
      writeDevice(get());
      return null;
    }
    // One write per listing at a time: a second tap while the first is on its way changes nothing.
    if (s.saving[id]) return null;
    const blocked = notReady(s.status, get().refresh);
    if (blocked) {
      set({ saveProblems: { ...s.saveProblems, [id]: true } });
      return blocked;
    }
    const userId = s.userId;
    const on = !s.saved.some((x) => x.id === id);
    return commit(id, on ? "save" : "remove", () => writeSaved(userId, id, on, false),
      (list) => (on ? [{ id, remind: false }, ...list.filter((x) => x.id !== id)] : list.filter((x) => x.id !== id)));
  },
  setRemind: async (id, remind) => {
    const s = get();
    if (!s.userId) return "Sign in to keep reminders with your account.";
    if (s.saving[id]) return BUSY;
    const blocked = notReady(s.status, get().refresh);
    if (blocked) return blocked;
    const userId = s.userId;
    return commit(id, "remind", () => writeSaved(userId, id, true, remind),
      (list) => (list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? { ...x, remind } : x)) : [{ id, remind }, ...list]));
  },
  saveReview: async (id, review) => {
    const s = get();
    if (!s.userId) return "Sign in to rate and review.";
    if (review && (!Number.isInteger(review.rating) || review.rating < 1 || review.rating > 5)) return "Choose 1 to 5 stars.";
    if (review && review.body.length > 600) return "Keep the review to 600 characters.";
    if (!(await writeReview(s.userId, id, review))) return FAILED;
    if (get().userId !== s.userId) return null;
    const reviews = { ...get().reviews };
    if (review) reviews[id] = review;
    else delete reviews[id];
    set({ reviews });
    return null;
  },
  cancel: async (orderId) => {
    if (!get().userId) return "Sign in first.";
    try {
      const r = await cancelOrder({ data: { orderId } });
      await get().refresh();
      return r.ok ? null : (r.message ?? CANCEL_MESSAGE[r.code] ?? "That didn't go through. Please try again.");
    } catch {
      return FAILED;
    }
  },
  redeem: async (orderId) => {
    if (!get().userId) return "Sign in first.";
    try {
      const r = await redeemVoucher({ data: { orderId } });
      await get().refresh();
      return r.ok ? null : (CANCEL_MESSAGE[r.code] ?? "That didn't go through. Please try again.");
    } catch {
      return FAILED;
    }
  },
  askSupport: async (orderId, topic, message) => {
    const userId = get().userId;
    if (!userId) return "Sign in to send a support request.";
    const text = message.trim();
    if (text.length < 1 || text.length > 1000) return "Describe the problem in 1 to 1,000 characters.";
    return (await writeSupport(userId, orderId, topic, text)) ? null : FAILED;
  },
}));

/** The saved list must be known before it can be changed, or a tap could do the opposite of what it shows. */
function notReady(status: PlatformState["status"], retry: () => Promise<void>): string | null {
  if (status === "ready") return null;
  if (status === "error") void retry();
  return NOT_LOADED;
}

/**
 * Sends one saved-list change and shows it only once the database confirms it. Until then the listing is
 * marked as pending; a failure leaves the list as it was and marks the listing so the heart can say so.
 */
async function commit(id: string, kind: SavePending, write: () => Promise<boolean>, apply: (list: SavedItem[]) => SavedItem[]): Promise<string | null> {
  const mine = epoch;
  usePlatform.setState((st) => ({ saving: { ...st.saving, [id]: kind }, saveProblems: without(st.saveProblems, id) }));
  guardLeaving(true);
  let ok = false;
  try {
    ok = await write();
  } catch {
    ok = false;
  }
  // Signed out or switched account meanwhile: nothing about the earlier account is shown or reported.
  if (epoch !== mine) return null;
  usePlatform.setState((st) => ({
    saving: without(st.saving, id),
    saved: ok ? apply(st.saved) : st.saved,
    savedRev: st.savedRev + (ok ? 1 : 0),
    saveProblems: ok ? st.saveProblems : { ...st.saveProblems, [id]: true as const },
  }));
  if (Object.keys(usePlatform.getState().saving).length === 0) guardLeaving(false);
  return ok ? null : FAILED;
}

// Follows sign-in and sign-out from the one place that tracks the session.
usePlatform.getState().syncUser(useApp.getState().user?.id ?? null);
useApp.subscribe((s) => usePlatform.getState().syncUser(s.user?.id ?? null));

/** Ids saved by whoever is using the app now: the account's list when signed in, else the device's guest list. */
export function useSavedIds(): string[] {
  const userId = usePlatform((s) => s.userId);
  const saved = usePlatform((s) => s.saved);
  const guest = usePlatform((s) => s.guestSaved);
  return useMemo(() => (userId ? saved.map((x) => x.id) : guest), [userId, saved, guest]);
}

export const factsOf = (orders: Order[]): OrderFacts[] => orders.map((o) => ({ kind: o.kind, status: o.status, createdAt: o.at, benefits: o.benefits, coupon: o.coupon }));

/** What the price rules need to know about the buyer, from the orders already loaded. */
const NO_SEATS: string[] = [];
export function useBuyerCtx(giftCode: string | null, takenSeats: string[] = NO_SEATS): Ctx {
  const orders = usePlatform((s) => s.orders);
  const gifts = usePlatform((s) => s.gifts);
  return useMemo(
    () => ctxFrom(factsOf(orders), Date.now(), gifts.find((g) => g.code === giftCode)?.balance ?? 0, takenSeats),
    [orders, gifts, giftCode, takenSeats],
  );
}
