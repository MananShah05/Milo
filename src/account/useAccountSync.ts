import { useEffect } from "react";

import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/store";

// Read before the sign-in library tidies the address bar after an email link.
const arrivedWith = typeof window !== "undefined" ? `${window.location.hash.replace(/^#/, "")}&${window.location.search.replace(/^\?/, "")}` : "";

/** The one place that follows sign-in and sign-out. Mounted once, at the root. */
export function useAccountSync() {
  useEffect(() => {
    const params = new URLSearchParams(arrivedWith);
    const problem = params.get("error_description");
    if (problem) useApp.getState().setAuthOpen(true, `That email link didn't work (${problem}). Ask for a new one below.`);
    else if (params.get("type") === "signup") useApp.getState().setAuthOpen(true, "Email confirmed. You're signed in.");
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ? { id: session.user.id, email: session.user.email ?? "" } : null;
      // Deferred: the store reads account data, which must not run inside this callback.
      window.setTimeout(() => useApp.getState().setUser(user), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
}
