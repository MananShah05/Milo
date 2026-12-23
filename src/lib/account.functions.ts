// Checked account actions. Each one verifies the signed-in person first, then asks the database
// to make the change in one step; the browser cannot write bookings or passes itself.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { EVENT_ID, type ActionResult } from "@/account/shared";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MATCH_DELAY_MS, MAX_PER_BUYER, REFUND_METHOD } from "@/sim/passes";
import { priceBreakdown } from "@/sim/sales";
import { EVENT, SECTION_BY_ID } from "@/venue/model";

const passInput = z.object({ passId: z.string().regex(/^EA-[A-Z0-9]{8}-[1-5]$/) });

const toResult = (data: unknown): ActionResult => {
  const r = (data ?? {}) as { ok?: boolean; code?: string; used?: number };
  if (r.ok === true) return { ok: true };
  return typeof r.used === "number" ? { ok: false, code: r.code ?? "failed", used: r.used } : { ok: false, code: r.code ?? "failed" };
};

export const bookTickets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sectionId: z.string().min(1).max(12), qty: z.number().int().min(1).max(MAX_PER_BUYER) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; bookingId: string } | { ok: false; code: string; used?: number }> => {
    const section = SECTION_BY_ID[data.sectionId];
    if (!section) return { ok: false, code: "section" };
    // The price is worked out here, never taken from the browser.
    const price = priceBreakdown(section.price, data.qty);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("book_tickets", {
      p_user: context.userId,
      p_event: EVENT_ID,
      p_section: section.id,
      p_qty: data.qty,
      p_price: { ...price },
      p_face: price.total / data.qty,
    });
    if (error) {
      console.error("book_tickets failed", error.message);
      return { ok: false, code: "failed" };
    }
    const r = toResult(res);
    if (!r.ok) return r;
    return { ok: true, bookingId: String((res as { booking_id?: string }).booking_id ?? "") };
  });

export const listPassForReturn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => passInput.parse(d))
  .handler(async ({ data, context }): Promise<ActionResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("list_pass", {
      p_user: context.userId,
      p_pass: data.passId,
      p_show_start: EVENT.startUtc,
    });
    if (error) console.error("list_pass failed", error.message);
    return error ? { ok: false, code: "failed" } : toResult(res);
  });

export const withdrawPassListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => passInput.parse(d))
  .handler(async ({ data, context }): Promise<ActionResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("withdraw_pass", { p_user: context.userId, p_pass: data.passId });
    if (error) console.error("withdraw_pass failed", error.message);
    return error ? { ok: false, code: "failed" } : toResult(res);
  });

/** Simulated match: the database only settles a pass that has waited in the queue, and only once. */
export const settlePass = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => passInput.parse(d))
  .handler(async ({ data, context }): Promise<ActionResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("settle_pass", {
      p_user: context.userId,
      p_pass: data.passId,
      p_delay_seconds: Math.round(MATCH_DELAY_MS / 1000),
      p_method: REFUND_METHOD,
    });
    if (error) console.error("settle_pass failed", error.message);
    return error ? { ok: false, code: "failed" } : toResult(res);
  });
