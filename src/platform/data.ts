// Reads the signed-in person's own orders, vouchers, saved items and reviews (the database only returns
// rows they own) and saves the few things the browser may write itself.
import type { Line, OrderKind } from "@/catalog/pricing";
import { supabase } from "@/integrations/supabase/client";

export interface Order {
  id: string;
  kind: OrderKind;
  listingId: string;
  title: string;
  city: string | null;
  details: Record<string, unknown>;
  lines: Line[];
  subtotal: number;
  fees: number;
  discount: number;
  giftApplied: number;
  total: number;
  qty: number;
  coupon: string | null;
  benefits: string[];
  startsAt: number | null;
  status: "confirmed" | "cancelled";
  refundAmount: number | null;
  refundRef: string | null;
  redeemedAt: number | null;
  at: number;
}
export interface Gift {
  code: string;
  orderId: string;
  amount: number;
  balance: number;
  recipient: string;
  message: string;
}
export interface SavedItem {
  id: string;
  remind: boolean;
}
export interface Review {
  rating: number;
  body: string;
}
export interface PlatformData {
  orders: Order[];
  gifts: Gift[];
  saved: SavedItem[];
  reviews: Record<string, Review>;
}

export async function loadPlatform(userId: string): Promise<PlatformData> {
  const [orders, gifts, saved, reviews] = await Promise.all([
    supabase.from("orders").select("id, kind, listing_id, title, city, details, lines, subtotal, fees, discount, gift_applied, total, qty, coupon, benefits, starts_at, status, refund_amount, refund_ref, redeemed_at, created_at")
      .eq("user_id", userId).order("created_at", { ascending: false }).order("id").limit(200),
    supabase.from("gift_vouchers").select("code, order_id, amount, balance, recipient, message").eq("user_id", userId).order("created_at", { ascending: false }).order("code").limit(100),
    supabase.from("saved_items").select("listing_id, remind").eq("user_id", userId).order("created_at", { ascending: false }).order("listing_id").limit(300),
    supabase.from("reviews").select("listing_id, rating, body").eq("user_id", userId).limit(300),
  ]);
  const failed = orders.error ?? gifts.error ?? saved.error ?? reviews.error;
  if (failed) throw new Error(failed.message);
  return {
    orders: (orders.data ?? []).map((o) => ({
      id: o.id,
      kind: o.kind as OrderKind,
      listingId: o.listing_id,
      title: o.title,
      city: o.city,
      details: (o.details ?? {}) as Record<string, unknown>,
      lines: (Array.isArray(o.lines) ? o.lines : []) as unknown as Line[],
      subtotal: Number(o.subtotal),
      fees: Number(o.fees),
      discount: Number(o.discount),
      giftApplied: Number(o.gift_applied),
      total: Number(o.total),
      qty: o.qty,
      coupon: o.coupon,
      benefits: o.benefits,
      startsAt: o.starts_at ? Date.parse(o.starts_at) : null,
      status: o.status === "cancelled" ? "cancelled" : "confirmed",
      refundAmount: o.refund_amount === null ? null : Number(o.refund_amount),
      refundRef: o.refund_ref,
      redeemedAt: o.redeemed_at ? Date.parse(o.redeemed_at) : null,
      at: Date.parse(o.created_at),
    })),
    gifts: (gifts.data ?? []).map((g) => ({ code: g.code, orderId: g.order_id, amount: Number(g.amount), balance: Number(g.balance), recipient: g.recipient, message: g.message })),
    saved: (saved.data ?? []).map((s) => ({ id: s.listing_id, remind: s.remind })),
    reviews: Object.fromEntries((reviews.data ?? []).map((r) => [r.listing_id, { rating: r.rating, body: r.body }])),
  };
}

// The browser may add and remove its own rows and change only the listed columns, so these never use an upsert
// that rewrites the key columns.
/** How long a saved-item write may take before it counts as failed. */
export const SAVE_TIMEOUT_MS = 15_000;

/**
 * One request to the saved list that the browser finishes even when the page is reloaded or closed
 * straight after the tap (`keepalive`). It is sent only while the signed-in session still belongs to `userId`.
 */
async function savedRequest(userId: string, method: "POST" | "PATCH" | "DELETE", query: string, body: unknown, prefer: string): Promise<Response | null> {
  const base = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  const key = String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "");
  const session = (await supabase.auth.getSession()).data.session;
  if (!base || !key || !session || session.user.id !== userId) return null;
  const r = await fetch(`${base}/rest/v1/saved_items?${query}`, {
    method,
    keepalive: true,
    signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    headers: { apikey: key, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json", Prefer: prefer },
    ...(body === null ? {} : { body: JSON.stringify(body) }),
  });
  return r.ok ? r : null;
}

/** True only once the database has answered that the change is stored. */
export async function writeSaved(userId: string, listingId: string, on: boolean, remind: boolean): Promise<boolean> {
  try {
    const row = `user_id=eq.${encodeURIComponent(userId)}&listing_id=eq.${encodeURIComponent(listingId)}`;
    if (!on) return (await savedRequest(userId, "DELETE", row, null, "return=minimal")) !== null;
    const added = await savedRequest(userId, "POST", "on_conflict=user_id,listing_id&select=listing_id", { user_id: userId, listing_id: listingId, remind }, "resolution=ignore-duplicates,return=representation");
    if (!added) return false;
    let rows: unknown = null;
    try {
      rows = JSON.parse(await added.text());
    } catch {
      rows = null;
    }
    // A new row already carries the reminder choice; only an existing one needs it changed.
    if (Array.isArray(rows) && rows.length > 0) return true;
    return (await savedRequest(userId, "PATCH", row, { remind }, "return=minimal")) !== null;
  } catch {
    return false;
  }
}
export async function writeReview(userId: string, listingId: string, review: Review | null): Promise<boolean> {
  if (!review) return !(await supabase.from("reviews").delete().eq("user_id", userId).eq("listing_id", listingId)).error;
  const changed = await supabase.from("reviews").update({ rating: review.rating, body: review.body, updated_at: new Date().toISOString() })
    .eq("user_id", userId).eq("listing_id", listingId).select("listing_id");
  if (changed.error) return false;
  if (changed.data.length > 0) return true;
  return !(await supabase.from("reviews").insert({ user_id: userId, listing_id: listingId, rating: review.rating, body: review.body })).error;
}
export async function writeSupport(userId: string, orderId: string | null, topic: string, message: string): Promise<boolean> {
  return !(await supabase.from("support_requests").insert({ user_id: userId, order_id: orderId, topic, message })).error;
}
