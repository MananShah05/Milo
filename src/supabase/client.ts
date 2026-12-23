// The Supabase client for the browser and for server rendering. It carries the publishable key only,
// so everything it reads or writes is subject to the database's row-level rules.
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { apiKeyFetch, supabaseConfig } from "./config";

function create() {
  const { url, publishableKey } = supabaseConfig();
  const inBrowser = typeof window !== "undefined";
  // No custom storage: supabase-js keeps the session in the browser's localStorage and falls back to
  // memory when that is blocked. The server keeps no session at all.
  return createClient<Database>(url, publishableKey, {
    global: { fetch: apiKeyFetch(publishableKey) },
    auth: { persistSession: inBrowser, autoRefreshToken: inBrowser, detectSessionInUrl: inBrowser },
  });
}

let client: ReturnType<typeof create> | undefined;

// Created on first use, so importing this module never needs the environment.
export const supabase = new Proxy({} as ReturnType<typeof create>, {
  get(_, prop, receiver) {
    client ??= create();
    return Reflect.get(client, prop, receiver);
  },
});
