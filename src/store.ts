// App state: simulated inventory and sales history, bookings, travel plan and map UI.
// Guests: the plan and any earlier demo bookings are saved on this device (localStorage).
// Signed in: bookings, passes and trip preferences come from the account and are never written to the device.
import { useMemo } from "react";
import { create } from "zustand";

import { loadAccountData, saveDisplayName, savePrefs, type Prefs } from "@/account/data";
import { accountMessage, type PassEvent } from "@/account/shared";
import { supabase } from "@/integrations/supabase/client";
import { bookTickets, listPassForReturn, settlePass, withdrawPassListing } from "@/lib/account.functions";
import {
  HISTORY_MS,
  initialRemaining,
  priceBreakdown,
  seedHistory,
  simulateTick,
  validateBooking,
  type PriceBreakdown,
  type Tick,
} from "@/sim/sales";
import { MODE_BY_ID, defaultTrip, type Mode, type TripInput } from "@/sim/journey";
import { dueMatches, listPass, matchPass, withdrawPass, type Pass } from "@/sim/passes";
import { LOTS, LOT_BY_ID, initialParking, tickParking } from "@/sim/travel";
import { DEST_CATEGORIES, findNearest, findRoute, type RouteResult } from "@/venue/graph";
import { EVENT, POI_BY_ID, SECTIONS, SECTION_BY_ID, computePicks } from "@/venue/model";

export type Tab = "venue" | "tickets" | "travel" | "plan";
export type Dest = { type: "cat"; id: string } | { type: "place"; id: string };
export interface Booking {
  id: string;
  sectionId: string;
  qty: number;
  at: number;
  price: PriceBreakdown;
}

interface Saved {
  posterExpanded: boolean | null;
  remaining: Record<string, number>;
  parking: Record<string, number>;
  bookings: Booking[];
  passes: Pass[];
  trip: TripInput;
  travelId: string | null;
  meetupId: string;
  startId: string;
  dest: Dest | null;
  stepFree: boolean;
}

export interface AccountUser {
  id: string;
  email: string;
}
type BookResult = { ok: true; booking: Booking } | { ok: false; error: string; needsAuth?: true };

interface AppState extends Saved {
  /** Signed-in person, or null for a guest. Account data is held in memory only, never in device storage. */
  user: AccountUser | null;
  authChecked: boolean;
  accountStatus: "guest" | "loading" | "ready" | "error";
  displayName: string | null;
  events: PassEvent[];
  authOpen: boolean;
  authNotice: string | null;
  setAuthOpen: (open: boolean, notice?: string | null) => void;
  setUser: (user: AccountUser | null) => void;
  retryAccount: () => void;
  setDisplayName: (name: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  ready: boolean;
  now: number;
  history: Tick[];
  tickCount: number;
  tab: Tab;
  venueMode: "seats" | "directions";
  selectedId: string | null;
  viewFrom: string | null;
  activeStep: number | null;
  mapMode: "3d" | "2d";
  webgl: boolean;
  showPlaces: boolean;
  sheetOpen: boolean;
  cam: { type: "reset" | "in" | "out"; n: number };
  init: () => void;
  tick: () => void;
  book: (sectionId: string, qty: number) => Promise<BookResult>;
  setTab: (tab: Tab) => void;
  setVenueMode: (m: "seats" | "directions") => void;
  select: (id: string | null) => void;
  pickOnMap: (id: string) => void;
  setViewFrom: (id: string | null) => void;
  setStart: (id: string) => void;
  setDest: (d: Dest | null) => void;
  goTo: (startId: string | null, dest: Dest) => void;
  setStepFree: (v: boolean) => void;
  setActiveStep: (i: number | null) => void;
  setTravel: (id: string | null) => void;
  setTrip: (patch: Partial<TripInput>) => void;
  setTripMode: (mode: Mode) => void;
  listForReturn: (passId: string) => Promise<string | null>;
  withdrawListing: (passId: string) => Promise<string | null>;
  setMeetup: (id: string) => void;
  setMapMode: (m: "3d" | "2d") => void;
  setWebgl: (ok: boolean) => void;
  togglePlaces: () => void;
  setSheetOpen: (v: boolean) => void;
  setPosterExpanded: (v: boolean) => void;
  camera: (type: "reset" | "in" | "out") => void;
  resetDemo: () => void;
}

const KEY = "encore-atlas:v2";

const defaults = (): Saved => ({
  posterExpanded: null,
  remaining: initialRemaining(),
  parking: initialParking(),
  bookings: [],
  passes: [],
  trip: defaultTrip(),
  travelId: null,
  meetupId: "MP1",
  startId: "G1",
  dest: null,
  stepFree: false,
});

/** The part of the saved state that belongs to a person rather than to the device. */
const prefsOf = (s: Prefs): Prefs => ({
  trip: s.trip,
  travelId: s.travelId,
  meetupId: s.meetupId,
  startId: s.startId,
  dest: s.dest,
  stepFree: s.stepFree,
});
const personal = (s: Pick<Saved, "bookings" | "passes"> & Prefs) => ({ bookings: s.bookings, passes: s.passes, ...prefsOf(s) });

function load(): Saved {
  const base = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const s = JSON.parse(raw) as Partial<Saved>;
    return {
      ...base,
      ...s,
      posterExpanded: typeof s.posterExpanded === "boolean" ? s.posterExpanded : null,
      remaining: { ...base.remaining, ...(s.remaining ?? {}) },
      parking: { ...base.parking, ...(s.parking ?? {}) },
      bookings: Array.isArray(s.bookings) ? s.bookings : [],
      passes: Array.isArray(s.passes) ? s.passes : [],
      trip: { ...base.trip, ...(s.trip ?? {}) },
    };
  } catch {
    return base;
  }
}

function save(s: AppState) {
  // While someone is signed in, the device keeps the guest's own data untouched and stores nothing of the account's.
  const data: Saved = {
    posterExpanded: s.posterExpanded,
    remaining: s.remaining,
    parking: s.parking,
    ...personal(s.user ? load() : s),
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage full or blocked: the demo keeps working for this visit.
  }
}

const OFFLINE = "That couldn't be saved. Check your connection and try again.";
// Trip preferences of the signed-in person are saved shortly after they change.
let prefsKey = "";
let prefsTimer: ReturnType<typeof setTimeout> | undefined;
let prefsPending: { userId: string; prefs: Prefs } | null = null;
const settling = new Set<string>();

export const useApp = create<AppState>((set, get) => {
  const commit = (patch: Partial<AppState>) => {
    set(patch);
    save(get());
  };
  /** Loads the account's rows. Answers that arrive after a sign-out or account switch are dropped. */
  const refresh = async (userId: string, full: boolean) => {
    try {
      const d = await loadAccountData(userId);
      if (get().user?.id !== userId) return;
      const rows = { displayName: d.displayName, bookings: d.bookings, passes: d.passes, events: d.events };
      if (!full) return set(rows);
      const prefs = prefsOf(d.prefs ?? defaults());
      prefsKey = JSON.stringify(prefs);
      set({ ...rows, ...prefs, accountStatus: "ready", activeStep: null });
    } catch {
      if (full && get().user?.id === userId) set({ accountStatus: "error" });
    }
  };
  return {
    ...defaults(),
    user: null,
    authChecked: false,
    accountStatus: "guest",
    displayName: null,
    events: [],
    authOpen: false,
    authNotice: null,
    setAuthOpen: (authOpen, notice = null) => set({ authOpen, authNotice: authOpen ? notice : null }),
    setUser: (user) => {
      if ((get().user?.id ?? null) === (user?.id ?? null)) return set({ authChecked: true });
      clearTimeout(prefsTimer);
      prefsPending = null;
      const cleared = { authChecked: true, displayName: null, events: [], activeStep: null };
      if (!user) {
        // Back to the guest's own data from this device; nothing of the account stays in memory.
        set({ ...cleared, user: null, accountStatus: "guest", ...personal(get().ready ? load() : defaults()) });
        return;
      }
      set({ ...cleared, user, accountStatus: "loading", ...personal(defaults()) });
      void refresh(user.id, true);
    },
    retryAccount: () => {
      const user = get().user;
      if (!user) return;
      set({ accountStatus: "loading" });
      void refresh(user.id, true);
    },
    setDisplayName: async (name) => {
      const user = get().user;
      const clean = name.trim();
      if (!user) return "Sign in first.";
      if (clean.length < 1 || clean.length > 60) return "Use a name of 1 to 60 characters.";
      const error = await saveDisplayName(user.id, clean);
      if (!error && get().user?.id === user.id) set({ displayName: clean });
      return error;
    },
    signOut: async () => {
      clearTimeout(prefsTimer);
      const pending = prefsPending;
      prefsPending = null;
      if (pending) await savePrefs(pending.userId, pending.prefs);
      await supabase.auth.signOut({ scope: "local" });
      get().setUser(null);
    },
    remaining: {},
    ready: false,
    now: 0,
    history: [],
    tickCount: 0,
    tab: "venue",
    venueMode: "seats",
    selectedId: null,
    viewFrom: null,
    activeStep: null,
    mapMode: "3d",
    webgl: true,
    showPlaces: true,
    sheetOpen: false,
    cam: { type: "reset", n: 0 },

    init: () => {
      if (get().ready) return;
      const saved = load();
      const now = Date.now();
      set({
        ...(get().user ? {} : personal(saved)),
        remaining: saved.remaining,
        parking: saved.parking,
        posterExpanded: saved.posterExpanded ?? !window.matchMedia("(max-width: 1023px)").matches,
        now,
        history: seedHistory(now, saved.remaining),
        ready: true,
        // Phones start with place markers hidden to keep the small map readable.
        showPlaces: !window.matchMedia("(max-width: 1023px)").matches,
      });
    },

    tick: () => {
      const s = get();
      if (!s.ready) return;
      const now = Date.now();
      const by = simulateTick(s.remaining, now);
      const remaining = { ...s.remaining };
      let total = 0;
      for (const [id, n] of Object.entries(by)) {
        remaining[id] = Math.max(0, (remaining[id] ?? 0) - n);
        total += n;
      }
      const history = [...s.history.filter((t) => t.t > now - HISTORY_MS), { t: now, by, total }];
      const tickCount = s.tickCount + 1;
      // The next fan in the anonymous queue pays face value for any pass that has waited long enough.
      let passes = s.passes;
      if (s.user) {
        // Account passes are settled by the server, which checks the wait itself and refunds once.
        const userId = s.user.id;
        for (const id of dueMatches(passes, now)) {
          if (settling.has(id)) continue;
          settling.add(id);
          settlePass({ data: { passId: id } })
            .then((r) => (r.ok ? refresh(userId, false) : undefined))
            .catch(() => undefined)
            .finally(() => setTimeout(() => settling.delete(id), 4000));
        }
      } else {
        for (const id of dueMatches(passes, now))
          passes = matchPass(passes, id, now, `RF-${Math.random().toString(36).slice(2, 8).toUpperCase()}`);
      }
      commit({
        passes,
        now,
        remaining,
        history,
        tickCount,
        parking: tickCount % 3 === 0 ? tickParking(s.parking) : s.parking,
      });
    },

    book: async (sectionId, qty) => {
      const s = get();
      const section = SECTION_BY_ID[sectionId];
      if (!section) return { ok: false, error: "Choose a section." };
      if (!s.user) return { ok: false, error: "Sign in to book demo tickets.", needsAuth: true };
      if (s.accountStatus !== "ready") return { ok: false, error: "Your account is still loading. Try again in a moment." };
      const error = validateBooking({ remaining: s.remaining[sectionId] ?? 0, qty, alreadyBooked: s.passes.length });
      if (error) return { ok: false, error };
      const userId = s.user.id;
      let r: Awaited<ReturnType<typeof bookTickets>>;
      try {
        r = await bookTickets({ data: { sectionId, qty } });
      } catch {
        return { ok: false, error: OFFLINE };
      }
      await refresh(userId, false);
      if (!r.ok) return { ok: false, error: accountMessage(r.code, r.used) };
      const cur = get();
      if (cur.user?.id !== userId) return { ok: false, error: "You signed out before the booking was shown." };
      const now = Date.now();
      commit({
        remaining: { ...cur.remaining, [sectionId]: Math.max(0, (cur.remaining[sectionId] ?? 0) - qty) },
        history: [...cur.history, { t: now, by: { [sectionId]: qty }, total: qty }],
      });
      const bookingId = r.bookingId;
      const booking = cur.bookings.find((b) => b.id === bookingId) ?? { id: bookingId, sectionId, qty, at: now, price: priceBreakdown(section.price, qty) };
      return { ok: true, booking };
    },

    setTab: (tab) => set({ tab }),
    setVenueMode: (venueMode) => set({ venueMode }),
    select: (selectedId) => set({ selectedId, viewFrom: null }),
    pickOnMap: (id) => {
      const s = get();
      if (SECTION_BY_ID[id]) {
        set({
          selectedId: id,
          viewFrom: s.viewFrom ? id : null,
          tab: s.tab === "tickets" ? "tickets" : "venue",
          venueMode: s.tab === "tickets" ? s.venueMode : "seats",
        });
      } else {
        commit({ dest: { type: "place", id }, activeStep: null, tab: "venue", venueMode: "directions", viewFrom: null });
      }
    },
    setViewFrom: (viewFrom) => set({ viewFrom }),
    setStart: (startId) => commit({ startId, activeStep: null }),
    setDest: (dest) => commit({ dest, activeStep: null }),
    goTo: (startId, dest) =>
      commit({
        startId: startId ?? get().startId,
        dest,
        activeStep: null,
        tab: "venue",
        venueMode: "directions",
        viewFrom: null,
      }),
    setStepFree: (stepFree) => commit({ stepFree, activeStep: null }),
    setActiveStep: (activeStep) => set({ activeStep }),
    setTravel: (travelId) => {
      const s = get();
      const kind = travelId ? POI_BY_ID[travelId]?.kind : undefined;
      const mode: Mode =
        kind === "metro" ? "metro" : kind === "bus" ? "bus" : kind === "car" ? "car" : kind === "bike" ? "bike"
          : kind === "pickup" ? (s.trip.mode === "local" ? "local" : "cab") : s.trip.mode;
      commit({ travelId, trip: { ...s.trip, mode } });
    },
    setTrip: (patch) => commit({ trip: { ...get().trip, ...patch } }),
    setTripMode: (mode) => {
      const s = get();
      let travelId = MODE_BY_ID[mode].poi;
      if (!travelId) {
        const current = s.travelId ? LOT_BY_ID[s.travelId] : undefined;
        const keep = current && current.type === mode && (s.parking[current.id] ?? 0) > 0;
        const lots = LOTS.filter((l) => l.type === mode);
        travelId = keep ? current.id : (lots.find((l) => (s.parking[l.id] ?? 0) > 0)?.id ?? lots[0]?.id ?? null);
      }
      // Keep the exit route on the map in step with the chosen transport.
      const seat = s.passes.find((p) => p.status === "active")?.sectionId;
      commit({
        trip: { ...s.trip, mode },
        travelId,
        ...(travelId ? { startId: seat ?? "G1", dest: { type: "place" as const, id: travelId }, activeStep: null } : {}),
      });
    },
    listForReturn: async (passId) => {
      const s = get();
      const r = listPass(s.passes, passId, Date.now(), Date.parse(EVENT.startUtc));
      if (!r.ok) return r.error;
      if (!s.user) {
        commit({ passes: r.passes });
        return null;
      }
      const userId = s.user.id;
      try {
        const res = await listPassForReturn({ data: { passId } });
        await refresh(userId, false);
        return res.ok ? null : accountMessage(res.code);
      } catch {
        return OFFLINE;
      }
    },
    withdrawListing: async (passId) => {
      const s = get();
      const r = withdrawPass(s.passes, passId);
      if (!r.ok) return r.error;
      if (!s.user) {
        commit({ passes: r.passes });
        return null;
      }
      const userId = s.user.id;
      try {
        const res = await withdrawPassListing({ data: { passId } });
        await refresh(userId, false);
        return res.ok ? null : accountMessage(res.code);
      } catch {
        return OFFLINE;
      }
    },
    setMeetup: (meetupId) => commit({ meetupId }),
    setMapMode: (mapMode) => set({ mapMode, viewFrom: null }),
    setWebgl: (webgl) => set(webgl ? { webgl } : { webgl, mapMode: "2d" }),
    togglePlaces: () => set({ showPlaces: !get().showPlaces }),
    setSheetOpen: (sheetOpen) => set({ sheetOpen }),
    setPosterExpanded: (posterExpanded) => commit({ posterExpanded }),
    camera: (type) => set({ cam: { type, n: get().cam.n + 1 } }),
    resetDemo: () => {
      if (get().user) {
        // Signed in: only the simulated sales and parking restart. Account data and the guest's data stay.
        const now = Date.now();
        const fresh = defaults();
        commit({ remaining: fresh.remaining, parking: fresh.parking, now, history: seedHistory(now, fresh.remaining) });
        return;
      }
      try {
        localStorage.removeItem(KEY);
      } catch {
        // ignore
      }
      const now = Date.now();
      const fresh = defaults();
      set({
        ...fresh,
        now,
        history: seedHistory(now, fresh.remaining),
        selectedId: null,
        viewFrom: null,
        activeStep: null,
      });
    },
  };
});

useApp.subscribe((s) => {
  if (!s.user || s.accountStatus !== "ready") return;
  const prefs = prefsOf(s);
  const key = JSON.stringify(prefs);
  if (key === prefsKey) return;
  prefsKey = key;
  const pending = { userId: s.user.id, prefs };
  prefsPending = pending;
  clearTimeout(prefsTimer);
  prefsTimer = setTimeout(() => {
    if (prefsPending === pending) prefsPending = null;
    void savePrefs(pending.userId, pending.prefs);
  }, 700);
});

/** Comma-separated ids of sold-out sections: changes rarely, so the map does not redraw every tick. */
export const useSoldKey = () =>
  useApp((s) =>
    SECTIONS.filter((x) => (s.remaining[x.id] ?? 0) <= 0)
      .map((x) => x.id)
      .join(","),
  );

export function usePicks() {
  const soldKey = useSoldKey();
  return useMemo(() => {
    const sold = new Set(soldKey.split(","));
    return computePicks(Object.fromEntries(SECTIONS.map((s) => [s.id, sold.has(s.id) ? 0 : 1])));
  }, [soldKey]);
}

export function useRoute(): RouteResult | null {
  const startId = useApp((s) => s.startId);
  const dest = useApp((s) => s.dest);
  const stepFree = useApp((s) => s.stepFree);
  return useMemo(() => {
    if (!dest) return null;
    if (dest.type === "place") return findRoute(startId, dest.id, stepFree);
    const cat = DEST_CATEGORIES.find((c) => c.id === dest.id);
    return cat ? findNearest(startId, cat.ids, stepFree) : null;
  }, [startId, dest, stepFree]);
}

/** Section of the buyer's newest active pass. Listed and transferred passes are not part of the plan. */
export const useMySeat = () => useApp((s) => s.passes.find((p) => p.status === "active")?.sectionId ?? null);
