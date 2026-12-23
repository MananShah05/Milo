import { Link, createFileRoute } from "@tanstack/react-router";
import { CalendarDays, Lock, MapPin, UserRound, Users } from "lucide-react";
import { useState } from "react";

import { LISTING_BY_ID, whenLabel } from "@/catalog/data";
import { call, useCommunity, useLoad } from "@/community/api";
import { LIMITS, NO_TICKETS } from "@/community/shared";
import { Pill, Surface } from "@/components/bits";
import { BackToPlans, ReportButton, StatusPill, at, cityLabel } from "@/components/community/bits";
import { Chat } from "@/components/community/Chat";
import { PlanTools } from "@/components/community/PlanTools";
import { Confirmed } from "@/components/community/Trust";
import { Shell } from "@/components/platform/Shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/store";

export const Route = createFileRoute("/plan/$id")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Plan | Milo (demo)" },
      { name: "description", content: "A plan to go out together: details, join requests and the members' group chat." },
      { property: "og:title", content: "Plan | Milo (demo)" },
      { property: "og:description", content: "A plan to go out together: details, join requests and the members' group chat." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PlanPage,
});

const btn = "min-h-11 px-3 text-sm font-semibold";

function PlanPage() {
  const { id } = Route.useParams();
  const user = useApp((s) => s.user);
  const openAccount = useApp((s) => s.setAuthOpen);
  const hasHandle = useCommunity((s) => Boolean(s.me?.handle));
  const { data, error, loading, reload } = useLoad("plan", { id }, id, 15_000);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    setMsg(r.ok ? done : (r.error ?? "That didn't work."));
    await reload();
    void useCommunity.getState().refresh();
  };
  const p = data?.plan;
  const listing = p?.listingId ? LISTING_BY_ID[p.listingId] : undefined;
  const inside = p ? p.mine === "host" || p.mine === "accepted" : false;
  const open = p ? p.status === "open" && p.startsAt > Date.now() : false;

  return (
    <Shell>
      <BackToPlans />
      {!user ? (
        <Surface>
          <h1 className="font-display text-xl font-bold">Sign in to see this plan</h1>
          <p className="mt-1 text-sm text-muted-foreground">Plans are only visible to signed-in people.</p>
          <Button className="mt-3 min-h-11" onClick={() => openAccount(true, "Sign in or create an account to use Plans.")}>Sign in</Button>
        </Surface>
      ) : loading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p> : !p ? (
        <Surface>
          <h1 className="font-display text-xl font-bold">This plan isn't available</h1>
          <p className="mt-1 text-sm text-muted-foreground">{error ?? "It may be for friends only, or it has been removed."}</p>
        </Surface>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
            <Surface>
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusPill mine={p.mine} />
                {p.visibility === "friends" && <Pill><Lock className="size-3" aria-hidden />Friends only</Pill>}
                {!open && <Pill>{p.status === "closed" ? "Closed" : "Already started"}</Pill>}
              </div>
              <h1 className="mt-1 font-display text-2xl font-bold leading-tight">{p.title}</h1>
              <ul className="mt-2 grid gap-1.5 text-sm">
                <li className="flex items-center gap-2"><CalendarDays className="size-4 shrink-0 text-primary" aria-hidden />{whenLabel(p.startsAt)}</li>
                <li className="flex items-center gap-2"><MapPin className="size-4 shrink-0 text-primary" aria-hidden />{cityLabel(p.city)}</li>
                <li className="flex items-center gap-2"><UserRound className="size-4 shrink-0 text-primary" aria-hidden /><span>Hosted by {at(p.host)} <Confirmed on={Boolean(p.host && p.confirmed.includes(p.host))} /></span></li>
                <li className="flex items-center gap-2"><Users className="size-4 shrink-0 text-primary" aria-hidden />{p.taken} of {p.spots} spots taken</li>
              </ul>
              {p.description && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground [overflow-wrap:anywhere]">{p.description}</p>}
              {listing && <Button asChild variant="outline" className="mt-3 h-auto min-h-11 w-full whitespace-normal py-2 text-center leading-tight"><Link to="/listing/$id" params={{ id: listing.id }}>See {listing.title} and book your own</Link></Button>}
              <p className="mt-2 text-xs text-muted-foreground">{NO_TICKETS}</p>
              {inside && <p data-testid="meetup" className="mt-2 rounded-lg bg-accent/60 px-3 py-2 text-sm"><span className="font-semibold">Meetup (members only): </span>{p.meetup || "The host hasn't added a meetup note."}</p>}
            </Surface>

            {msg && <p role="status" className="text-sm font-semibold text-primary">{msg}</p>}
            {inside && <PlanTools plan={p} onPlanChanged={() => void reload()} />}

            {p.mine === null || p.mine === "left" ? (
              <Surface>
                <h2 className="font-display text-base font-semibold">Ask to join</h2>
                {!hasHandle ? <p className="mt-1 text-sm text-muted-foreground">Choose a handle on the <Link to="/plans" className="font-semibold text-primary underline">Plans page</Link> first.</p> : !open ? <p className="mt-1 text-sm text-muted-foreground">This plan isn't taking requests any more.</p> : p.taken >= p.spots ? <p className="mt-1 text-sm text-muted-foreground">Every spot is taken.</p> : (
                  <form className="mt-2 grid gap-2" onSubmit={(e) => { e.preventDefault(); void act(() => call("join", { id, note: note.trim() }), "Request sent. The host decides who joins."); }}>
                    <Input aria-label="Note to the host" value={note} onChange={(e) => setNote(e.target.value.slice(0, LIMITS.noteLength))} placeholder="A short note to the host (optional)" className="h-11 text-base" />
                    <Button data-testid="join-plan" type="submit" className="min-h-12 text-base font-bold" disabled={busy}>Ask to join</Button>
                    <p className="text-xs text-muted-foreground">The host sees your handle and note. The group chat and meetup note open only if you're accepted.</p>
                  </form>
                )}
              </Surface>
            ) : p.mine === "requested" ? (
              <Surface>
                <p className="text-sm">Your request is waiting for the host.</p>
                <Button variant="outline" className="mt-2 min-h-11" disabled={busy} onClick={() => void act(() => call("cancelJoin", { id }), "Request cancelled.")}>Cancel request</Button>
              </Surface>
            ) : p.mine === "accepted" ? (
              <Button variant="outline" className="min-h-11 justify-self-start" disabled={busy} onClick={() => void act(() => call("leave", { id }), "You've left this plan.")}>Leave plan</Button>
            ) : p.mine === "declined" || p.mine === "removed" ? <p className="text-sm text-muted-foreground">The host has answered your request, so you can't ask again for this plan.</p> : null}

            {p.mine === "host" && (
              <Surface>
                <h2 className="font-display text-base font-semibold">Join requests</h2>
                {p.requests && p.requests.length > 0 ? (
                  <ul>
                    {p.requests.map((r) => (
                      <li key={r.handle ?? r.note} data-testid="join-request" className="grid gap-2 border-t py-2.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                        <p className="min-w-0 text-sm"><span className="font-semibold">{at(r.handle)}</span>{r.note && <span className="block text-muted-foreground [overflow-wrap:anywhere]">“{r.note}”</span>}</p>
                        {r.handle && (
                          <div className="flex gap-1.5">
                            <Button className={btn} disabled={busy} onClick={() => void act(() => call("respond", { id, handle: r.handle ?? "", accept: true }), `@${r.handle} is in.`)}>Approve</Button>
                            <Button variant="outline" className={btn} disabled={busy} onClick={() => void act(() => call("respond", { id, handle: r.handle ?? "", accept: false }), "Request declined.")}>Decline</Button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-1 text-sm text-muted-foreground">No requests waiting.</p>}
                <h2 className="mt-3 font-display text-base font-semibold">Members</h2>
                {p.members && p.members.length > 0 ? (
                  <ul>
                    {p.members.map((m, i) => (
                      <li key={m ?? i} className="flex items-center justify-between gap-2 border-t py-1.5 text-sm first:border-t-0">
                        <span className="min-w-0 truncate font-semibold">{at(m)} <Confirmed on={Boolean(m && p.confirmed.includes(m))} /></span>
                        {m && <Button variant="outline" className={btn} disabled={busy} onClick={() => void act(() => call("remove", { id, handle: m }), `@${m} was removed.`)}>Remove</Button>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-1 text-sm text-muted-foreground">Nobody has been accepted yet.</p>}
                {p.status === "open" && <Button variant="outline" className="mt-3 min-h-11" disabled={busy} onClick={() => void act(() => call("close", { id }), "Plan closed. The chat stays readable.")}>Close plan</Button>}
              </Surface>
            )}
            {p.mine === "accepted" && p.members && <p className="text-sm text-muted-foreground">Going: {at(p.host)} (host), {p.members.map((m, i) => <span key={m ?? i}>{i > 0 && ", "}{at(m)} <Confirmed on={Boolean(m && p.confirmed.includes(m))} /></span>)}</p>}
            {p.mine !== "host" && (
              <div className="flex flex-wrap items-center gap-1">
                <ReportButton target={{ planId: id }} label="Report this plan" />
                {p.host && <Button variant="ghost" className={btn} disabled={busy} onClick={() => void act(() => call("block", { handle: p.host ?? "" }), `@${p.host} is blocked.`)}>Block host</Button>}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <h2 className="mb-2 font-display text-base font-semibold">Group chat</h2>
            {inside ? <Chat plan={id} dm={null} /> : <p data-testid="chat-locked" className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">Only the host and accepted members can see this chat.</p>}
          </div>
        </div>
      )}
    </Shell>
  );
}
