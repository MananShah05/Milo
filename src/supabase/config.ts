// Where the Supabase project lives and which key each side uses.
// Browser: VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, fixed into the bundle at build time.
// Server: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY read at request time, falling back to the public pair.
// SUPABASE_SERVICE_ROLE_KEY is read only in admin.server.ts and never takes a VITE_ prefix.

const serverEnv = (name: string): string | undefined =>
  typeof window === "undefined" && typeof process !== "undefined" ? process.env[name] : undefined;

export function supabaseConfig(): { url: string; publishableKey: string } {
  const url = serverEnv("SUPABASE_URL") || import.meta.env["VITE_SUPABASE_URL"];
  const publishableKey = serverEnv("SUPABASE_PUBLISHABLE_KEY") || import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !publishableKey) {
    const missing = [...(!url ? ["SUPABASE_URL"] : []), ...(!publishableKey ? ["SUPABASE_PUBLISHABLE_KEY"] : [])];
    throw missingEnv(missing);
  }
  return { url, publishableKey };
}

export function missingEnv(names: string[]): Error {
  const message = `Missing Supabase environment variable(s): ${names.join(", ")}. See .env.example.`;
  console.error(`[Supabase] ${message}`);
  return new Error(message);
}

const isOpaqueKey = (key: string) => key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");

/** Sends the key as `apikey`; the newer opaque keys are not JWTs, so they must not also travel as a bearer token. */
export function apiKeyFetch(key: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined);
    if (init?.headers) new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    if (isOpaqueKey(key) && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  };
}
