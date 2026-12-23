// One endpoint for every Plans action. It trusts nothing but the session token: the person's id
// comes from the verified token, never from the request body.
import { createFileRoute } from "@tanstack/react-router";

import { runCommunity, verifyToken } from "@/lib/community.server";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/community")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const uid = await verifyToken(request.headers.get("authorization"));
        if (!uid) return json({ ok: false, error: "Sign in to use Plans." }, 401);
        const raw = await request.text();
        if (raw.length > 8000) return json({ ok: false, error: "That's too long." }, 413);
        let body: { op?: unknown; input?: unknown };
        try {
          body = JSON.parse(raw) as { op?: unknown; input?: unknown };
        } catch {
          return json({ ok: false, error: "That isn't available." }, 400);
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        return json(await runCommunity(supabaseAdmin, uid, body.op, body.input));
      },
    },
  },
});
