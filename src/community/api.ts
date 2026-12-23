// The only way the Plans screens talk to the server. Nothing here is saved on the device.
import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";

import type { Me, OpName, Ops, Res } from "@/community/shared";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/store";

export async function call<K extends OpName>(op: K, input: Ops[K]["in"]): Promise<Res<Ops[K]["out"]>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { ok: false, error: "Sign in to use Plans." };
    const r = await fetch("/api/community", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ op, input }) });
    return (await r.json()) as Res<Ops[K]["out"]>;
  } catch {
    return { ok: false, error: "We couldn't reach the server. Check your connection and try again." };
  }
}

interface CommunityState {
  uid: string | null;
  me: Me | null;
  failed: boolean;
  sync: (uid: string | null) => void;
  refresh: () => Promise<void>;
}
/** Who the signed-in person is in Plans, and what is waiting for them. Held in memory only. */
export const useCommunity = create<CommunityState>((set, get) => ({
  uid: null,
  me: null,
  failed: false,
  sync: (uid) => {
    if (get().uid === uid) return;
    set({ uid, me: null, failed: false });
    if (uid) void get().refresh();
  },
  refresh: async () => {
    const uid = get().uid;
    if (!uid) return;
    const r = await call("me", {});
    if (get().uid !== uid) return;
    if (r.ok) set({ me: { handle: r.handle, friendRequests: r.friendRequests, joinRequests: r.joinRequests, unread: r.unread, checkins: r.checkins ?? 0, settlements: r.settlements ?? 0 }, failed: false });
    else set({ failed: true });
  },
}));

/** Keeps the Plans indicators current while someone is signed in. Mount once, in the page frame. */
export function useCommunityPoll() {
  const uid = useApp((s) => s.user?.id ?? null);
  useEffect(() => {
    useCommunity.getState().sync(uid);
    if (!uid) return;
    const id = window.setInterval(() => { if (!document.hidden) void useCommunity.getState().refresh(); }, 30_000);
    return () => window.clearInterval(id);
  }, [uid]);
}

/** Loads one thing from the server, again whenever `key` changes and, with `pollMs`, on a timer. Answers for a previous person are dropped. */
export function useLoad<K extends OpName>(op: K, input: Ops[K]["in"] | null, key: string, pollMs = 0) {
  const uid = useApp((s) => s.user?.id ?? null);
  const [state, setState] = useState<{ data: Ops[K]["out"] | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const run = useRef(0);
  const latest = useRef(input);
  latest.current = input;
  const reload = useCallback(async () => {
    const i = latest.current;
    if (!uid || i === null) return;
    const mine = ++run.current;
    const r = await call(op, i);
    if (mine !== run.current) return;
    if (r.ok) setState({ data: r, error: null, loading: false });
    else setState((s) => ({ data: s.data, error: r.error, loading: false }));
  }, [op, uid]);
  useEffect(() => {
    run.current++;
    setState({ data: null, error: null, loading: Boolean(uid) && latest.current !== null });
    void reload();
    if (!pollMs || !uid) return;
    const id = window.setInterval(() => { if (!document.hidden) void reload(); }, pollMs);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, key, reload, pollMs]);
  return { ...state, reload };
}
