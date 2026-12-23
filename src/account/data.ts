// Reads the signed-in person's own rows (the database only returns rows they own) and saves trip preferences.
import { EVENT_ID, type PassEvent } from "@/account/shared";
import { supabase } from "@/integrations/supabase/client";
import { defaultTrip, type Mode, type Traffic, type TripInput } from "@/sim/journey";
import type { Pass } from "@/sim/passes";
import type { PriceBreakdown } from "@/sim/sales";
import type { Booking, Dest } from "@/store";

export interface Prefs {
  trip: TripInput;
  travelId: string | null;
  meetupId: string;
  startId: string;
  dest: Dest | null;
  stepFree: boolean;
}
export interface AccountData {
  displayName: string | null;
  bookings: Booking[];
  passes: Pass[];
  events: PassEvent[];
  prefs: Prefs | null;
}

export async function loadAccountData(userId: string): Promise<AccountData> {
  const [profile, bookings, passes, events, prefs] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    supabase.from("bookings").select("id, section_id, qty, price, created_at").eq("user_id", userId).eq("event_id", EVENT_ID)
      .order("created_at", { ascending: false }).order("id"),
    supabase.from("passes").select("id, booking_id, section_id, seat, face_price, status, listed_at, refund_amount, refund_method, refund_ref, refunded_at")
      .eq("user_id", userId).eq("event_id", EVENT_ID).order("created_at", { ascending: false }).order("id"),
    supabase.from("pass_events").select("id, pass_id, kind, amount, ref, created_at").eq("user_id", userId)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(40),
    supabase.from("trip_preferences").select("*").eq("user_id", userId).eq("event_id", EVENT_ID).maybeSingle(),
  ]);
  const failed = profile.error ?? bookings.error ?? passes.error ?? events.error ?? prefs.error;
  if (failed) throw new Error(failed.message);
  const p = prefs.data;
  return {
    displayName: profile.data?.display_name ?? null,
    bookings: (bookings.data ?? []).map((b) => ({
      id: b.id,
      sectionId: b.section_id,
      qty: b.qty,
      at: Date.parse(b.created_at),
      price: b.price as unknown as PriceBreakdown,
    })),
    passes: (passes.data ?? []).map((r): Pass => ({
      id: r.id,
      bookingId: r.booking_id,
      sectionId: r.section_id,
      seat: r.seat,
      facePrice: Number(r.face_price),
      status: r.status as Pass["status"],
      ...(r.status === "listed" && r.listed_at ? { listedAt: Date.parse(r.listed_at) } : {}),
      ...(r.refunded_at
        ? { refund: { amount: Number(r.refund_amount ?? r.face_price), method: r.refund_method ?? "", ref: r.refund_ref ?? "", at: Date.parse(r.refunded_at) } }
        : {}),
    })),
    events: (events.data ?? []).map((e) => ({
      id: e.id,
      passId: e.pass_id,
      kind: e.kind as PassEvent["kind"],
      amount: e.amount === null ? null : Number(e.amount),
      ref: e.ref,
      at: Date.parse(e.created_at),
    })),
    prefs: p
      ? {
          trip: {
            ...defaultTrip(),
            areaId: p.area_id,
            manualMin: p.manual_min,
            mode: p.mode as Mode,
            securityMin: p.security_min,
            traffic: p.traffic as Traffic,
            ticketPickup: p.ticket_pickup,
            overrunMin: p.overrun_min,
            groupSize: p.group_size,
          },
          travelId: p.travel_id,
          meetupId: p.meetup_id,
          startId: p.start_id,
          dest: p.dest_type && p.dest_id ? { type: p.dest_type as Dest["type"], id: p.dest_id } : null,
          stepFree: p.step_free,
        }
      : null,
  };
}

/** Only the listed fields are sent. A position is never part of them. */
export async function savePrefs(userId: string, p: Prefs): Promise<void> {
  const { error } = await supabase.from("trip_preferences").upsert(
    {
      user_id: userId,
      event_id: EVENT_ID,
      area_id: p.trip.areaId,
      manual_min: p.trip.manualMin,
      mode: p.trip.mode,
      security_min: p.trip.securityMin,
      traffic: p.trip.traffic,
      ticket_pickup: p.trip.ticketPickup,
      overrun_min: p.trip.overrunMin,
      group_size: p.trip.groupSize,
      travel_id: p.travelId,
      meetup_id: p.meetupId,
      start_id: p.startId,
      dest_type: p.dest?.type ?? null,
      dest_id: p.dest?.id ?? null,
      step_free: p.stepFree,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,event_id" },
  );
  if (error) console.warn("Trip preferences were not saved:", error.message);
}

export async function saveDisplayName(userId: string, name: string): Promise<string | null> {
  const { error } = await supabase.from("profiles").update({ display_name: name }).eq("id", userId);
  return error ? "Your name couldn't be saved. Please try again." : null;
}
