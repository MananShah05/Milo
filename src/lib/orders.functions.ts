// Checked order actions for the Discover journeys. Each one verifies the signed-in person, works out
// the total again on the server and asks the database to make the change in one step.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { CITIES, type CityId } from "@/catalog/data";
import { BENEFIT_LIMITS, MAX_TICKETS, ctxFrom, quote, refundFor, type OrderFacts, type OrderInput } from "@/catalog/pricing";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";

type Admin = typeof import("@/integrations/supabase/client.server").supabaseAdmin;

const id = z.string().min(1).max(40);
const city = z.enum(CITIES.map((c) => c.id) as [CityId, ...CityId[]]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^\d{2}:\d{2}$/);
const offerId = z.string().max(20).nullable();
const inputSchema = z.union([
  z.object({ kind: z.literal("movie"), listingId: id, city, cinemaId: z.string().max(30), date, time, seats: z.array(z.string().max(3)).min(1).max(MAX_TICKETS), food: z.record(z.string().max(12), z.number().int().min(0).max(6)) }),
  z.object({ kind: z.literal("event"), listingId: id, city, date, slot: time.nullable(), tierId: z.string().max(20), qty: z.number().int().min(1).max(MAX_TICKETS) }),
  z.object({ kind: z.literal("dining"), mode: z.literal("reserve"), listingId: id, city, date, time, party: z.number().int().min(1).max(12), offerId }),
  z.object({ kind: z.literal("dining"), mode: z.literal("bill"), listingId: id, city, bill: z.number().int().min(100).max(200000), offerId }),
  z.object({ kind: z.literal("store"), listingId: id, city, dealId: z.string().max(20), qty: z.number().int().min(1).max(3) }),
  z.object({ kind: z.literal("stream"), listingId: id, mode: z.enum(["rent", "buy"]) }),
  z.object({ kind: z.literal("gift"), amount: z.number().int().min(100).max(10000), recipient: z.string().min(1).max(40), message: z.string().max(140) }),
  z.object({ kind: z.literal("membership") }),
]);
const placeSchema = z.object({
  input: inputSchema,
  coupon: z.string().max(20).nullable(),
  giftCode: z.string().regex(/^GV-[A-Z0-9]{4}-[A-Z0-9]{4}$/).nullable(),
  idem: z.string().uuid(),
  expectedTotal: z.number().min(0).max(1_000_000),
});
const orderId = z.object({ orderId: z.string().regex(/^EA-O[A-Z0-9]{8}$/) });

export type PlaceResult =
  | { ok: true; orderId: string; total: number; duplicate: boolean }
  | { ok: false; code: string; message: string | null; used: number | null; seats: string[]; total: number | null };
export type SimpleResult = { ok: true } | { ok: false; code: string; message: string | null };

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomCode(n: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}
const refused = (code: string, extra: Partial<Extract<PlaceResult, { ok: false }>> = {}): PlaceResult => ({ ok: false, code, message: null, used: null, seats: [], total: null, ...extra });

async function buyerFacts(admin: Admin, userId: string): Promise<OrderFacts[] | null> {
  const { data, error } = await admin.from("orders").select("kind, status, created_at, benefits, coupon").eq("user_id", userId).order("created_at", { ascending: false }).limit(1000);
  if (error) return null;
  return data.map((o) => ({ kind: o.kind, status: o.status, createdAt: Date.parse(o.created_at), benefits: o.benefits, coupon: o.coupon }));
}

export const placeOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => placeSchema.parse(d))
  .handler(async ({ data, context }): Promise<PlaceResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const input: OrderInput = data.input;
    const now = Date.now();
    const facts = await buyerFacts(supabaseAdmin, context.userId);
    if (!facts) return refused("failed");
    let giftBalance = 0;
    if (data.giftCode) {
      const g = await supabaseAdmin.from("gift_vouchers").select("balance").eq("code", data.giftCode).eq("user_id", context.userId).maybeSingle();
      if (g.error) return refused("failed");
      if (!g.data) return refused("gift_balance");
      giftBalance = Number(g.data.balance);
    }
    // A repeat of the same confirmation gets the order that was already made, whatever has changed since.
    const again = await supabaseAdmin.from("orders").select("id, total").eq("user_id", context.userId).eq("idem_key", data.idem).maybeSingle();
    if (again.data) return { ok: true, orderId: again.data.id, total: Number(again.data.total), duplicate: true };
    // The price is worked out here, never taken from the browser.
    const q = quote(input, { coupon: data.coupon, giftCode: data.giftCode }, ctxFrom(facts, now, giftBalance, []));
    if (!q.ok) return refused("invalid", { message: q.error });
    if (q.total !== data.expectedTotal) return refused("price_changed", { total: q.total });
    const newId = `EA-O${randomCode(8)}`;
    const order = {
      id: newId, idem: data.idem, kind: q.kind, listing_id: q.listingId, title: q.title, city: q.city,
      details: { ...q.details, summary: q.summary, terms: q.terms },
      lines: q.lines, subtotal: q.subtotal, fees: q.fees, discount: q.discount, gift_applied: q.giftApplied, gift_code: data.giftCode,
      total: q.total, qty: q.qty, event_key: q.eventKey, cap: MAX_TICKETS, show_key: q.showKey, seats: q.seats,
      coupon: q.coupon, coupon_once: q.couponOnce, benefits: q.benefits, benefit_limits: BENEFIT_LIMITS,
      starts_at: q.startsAt === null ? null : new Date(q.startsAt).toISOString(),
      new_gift: input.kind === "gift" ? { code: `GV-${randomCode(4)}-${randomCode(4)}`, amount: input.amount, recipient: input.recipient.trim(), message: input.message.trim() } : null,
    };
    const { data: res, error } = await supabaseAdmin.rpc("place_order", { p_user: context.userId, p_order: order as unknown as Json });
    if (error) {
      // Two people confirming the same seat at the same moment: the second is refused by the database.
      if (error.code === "23505" && q.showKey) return refused("seats_taken", { seats: q.seats });
      console.error("place_order failed", error.message);
      return refused("failed");
    }
    const r = (res ?? {}) as { ok?: boolean; code?: string; used?: number; seats?: string[]; order_id?: string; duplicate?: boolean };
    if (r.ok !== true) return refused(r.code ?? "failed", { used: typeof r.used === "number" ? r.used : null, seats: Array.isArray(r.seats) ? r.seats : [] });
    return { ok: true, orderId: String(r.order_id ?? newId), total: q.total, duplicate: r.duplicate === true };
  });

export const cancelOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderId.parse(d))
  .handler(async ({ data, context }): Promise<SimpleResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: o, error } = await supabaseAdmin.from("orders").select("kind, status, total, fees, gift_applied, starts_at, redeemed_at, details, benefits")
      .eq("id", data.orderId).eq("user_id", context.userId).maybeSingle();
    if (error) return { ok: false, code: "failed", message: null };
    if (!o) return { ok: false, code: "missing", message: null };
    let giftSpent = false;
    if (o.kind === "gift") {
      const g = await supabaseAdmin.from("gift_vouchers").select("amount, balance").eq("order_id", data.orderId).maybeSingle();
      giftSpent = !g.data || Number(g.data.balance) < Number(g.data.amount);
    }
    const mode = (o.details as { mode?: unknown } | null)?.mode;
    // The refund follows the published policy and the server's clock.
    const refund = refundFor({
      kind: o.kind, mode: typeof mode === "string" ? mode : null, status: o.status, total: Number(o.total), fees: Number(o.fees), feeWaived: o.benefits.includes("fee_waiver"), giftApplied: Number(o.gift_applied),
      startsAt: o.starts_at ? Date.parse(o.starts_at) : null, redeemed: o.redeemed_at !== null, giftSpent,
    }, Date.now());
    if (!refund.allowed) return { ok: false, code: "policy", message: refund.note };
    const { data: res, error: failed } = await supabaseAdmin.rpc("cancel_order", { p_user: context.userId, p_order: data.orderId, p_refund: refund.amount, p_gift_restore: refund.giftRestore });
    if (failed) {
      console.error("cancel_order failed", failed.message);
      return { ok: false, code: "failed", message: null };
    }
    const r = (res ?? {}) as { ok?: boolean; code?: string };
    return r.ok === true ? { ok: true } : { ok: false, code: r.code ?? "failed", message: null };
  });

export const redeemVoucher = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => orderId.parse(d))
  .handler(async ({ data, context }): Promise<SimpleResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("redeem_order", { p_user: context.userId, p_order: data.orderId });
    if (error) console.error("redeem_order failed", error.message);
    const r = (res ?? {}) as { ok?: boolean; code?: string };
    return !error && r.ok === true ? { ok: true } : { ok: false, code: r.code ?? "failed", message: null };
  });

/** Seat labels already held for one show. Only labels are returned, never who holds them. */
export const takenSeats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ showKey: z.string().min(5).max(120) }).parse(d))
  .handler(async ({ data }): Promise<string[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin.from("order_seats").select("seat").eq("show_key", data.showKey).limit(200);
    return (rows ?? []).map((r) => r.seat);
  });
