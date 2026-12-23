// Server-only Supabase client with the service role key: it bypasses row-level rules.
// Load it inside server handlers only: const { supabaseAdmin } = await import("@/supabase/admin.server");
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiKeyFetch, missingEnv } from "./config";

function create() {
  const url = process.env["SUPABASE_URL"] || import.meta.env["VITE_SUPABASE_URL"];
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) {
    throw missingEnv([...(!url ? ["SUPABASE_URL"] : []), ...(!key ? ["SUPABASE_SERVICE_ROLE_KEY"] : [])]);
  }
  return createClient<Database>(url, key, {
    global: { fetch: apiKeyFetch(key) },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

let admin: ReturnType<typeof create> | undefined;

export const supabaseAdmin = new Proxy({} as ReturnType<typeof create>, {
  get(_, prop, receiver) {
    admin ??= create();
    return Reflect.get(admin, prop, receiver);
  },
});
