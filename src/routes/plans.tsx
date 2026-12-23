import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { MessageCircle, Plus, Search, UsersRound, X } from "lucide-react";
import { useState } from "react";

import { CITIES, LISTING_BY_ID, isCity } from "@/catalog/data";
import { call, useCommunity, useLoad } from "@/community/api";
import { HANDLE_RE, NO_TICKETS, type Friend, type Relation, type When } from "@/community/shared";
import { Surface } from "@/components/bits";
import { HandleCard, PlanCard, PlanForm, Problem, ReportButton, at } from "@/components/community/bits";
import { CheckinsCard, ProfileCard } from "@/components/community/Profile";
import { Confirmed, Hints } from "@/components/community/Trust";
import { Chip } from "@/components/platform/cards";
import { EmptyState, PageTitle, Shell } from "@/components/platform/Shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePlatform } from "@/platform/store";
import { useApp } from "@/store";

const TABS = ["browse", "mine", "friends", "chats"] as const;
type Tab = (typeof TABS)[number];
type PlansSearch = { tab?: string; listing?: string; city?: string; when?: string };
const DESCRIPTION = "Make plans to go out with friends or other signed-in people: join requests, private group chat and 1:1 chat. A labelled demo.";

export const Route = createFileRoute("/plans")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): PlansSearch => {
    const out: PlansSearch = {};
    for (const k of ["tab", "listing", "city", "when"] as const) {
      const v = s[k];
      if (typeof v === "string" && v) out[k] = v.slice(0, 40);
    }
    return out;
  },
  head: () => ({
    meta: [
      { title: "Plans — go out together | Milo (demo)" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Plans — go out together | Milo (demo)" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlansPage,
});

const WHENS: [When, string][] = [["any", "Any time"], ["today", "Today"], ["week", "Next 7 days"], ["weekend", "This weekend"]];
const Count = ({ n }: { n: number }) => (n > 0 ? <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">{n}</span> : null);
const Loading = () => <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>;

function Browse({ listingId }: { listingId: string | null }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const myCity = usePlatform((s) => s.city);
  const city = search.city === "all" ? null : isCity(search.city) ? search.city : listingId ? null : myCity;
  const when = WHENS.some(([w]) => w === search.when) ? (search.when as When) : "any";
  const { data, error, loading } = useLoad("browse", { city, when, listingId }, `${city}|${when}|${listingId}`, 20_000);
  const listing = listingId ? LISTING_BY_ID[listingId] : undefined;
  return (
    <>
      {listing && (
        <p className="mb-3 flex items-center justify-between gap-2 rounded-lg bg-accent/60 px-3 py-1 text-sm">
          <span className="min-w-0 truncate">Plans for <span className="font-semibold">{listing.title}</span></span>
          <Link to="/plans" aria-label="Show plans for everything" className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-accent"><X className="size-4" aria-hidden /></Link>
        </p>
      )}
      <div className="mb-3 grid gap-2 sm:grid-cols-[220px_minmax(0,1fr)] sm:items-center">
        <Select value={city ?? "all"} onValueChange={(v) => void navigate({ to: ".", search: (p) => ({ ...p, city: v }) })}>
          <SelectTrigger aria-label="City" className="h-11 bg-card text-sm font-semibold"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="min-h-10">All cities</SelectItem>
            {CITIES.map((c) => <SelectItem key={c.id} value={c.id} className="min-h-10">{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {WHENS.map(([w, label]) => <Chip key={w} active={w === when} onClick={() => void navigate({ to: ".", search: (p) => ({ ...p, when: w }) })}>{label}</Chip>)}
        </div>
      </div>
      {loading ? <Loading /> : !data ? <Problem>{error}</Problem> : data.plans.length === 0 ? (
        <EmptyState icon={UsersRound} title="No open plans here yet">
          <p>Nobody has posted a plan for this city and time. Plans you start show to other signed-in people, or only to your friends.</p>
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{data.plans.map((p) => <PlanCard key={p.id} plan={p} />)}</ul>
      )}
    </>
  );
}

function Mine() {
  const { data, error, loading } = useLoad("mine", {}, "mine", 20_000);
  if (loading) return <Loading />;
  if (!data) return <Problem>{error}</Problem>;
  if (data.plans.length === 0) return <EmptyState icon={UsersRound} title="You're not in any plans yet"><p>Plans you host, have asked to join or have been accepted into show here.</p></EmptyState>;
  return <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{data.plans.map((p) => <PlanCard key={p.id} plan={p} />)}</ul>;
}

const rowBtn = "min-h-11 px-3 text-sm font-semibold";
function PersonRow({ handle, relation, confirmed, shared, onChanged }: { handle: string; relation: Relation | Friend["state"]; confirmed: boolean; shared: string[]; onChanged: (note: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    onChanged(r.ok ? done : (r.error ?? "That didn't work."));
    void useCommunity.getState().refresh();
  };
  return (
    <li data-testid="person-row" className="grid gap-2 border-t py-2.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <p className="min-w-0 text-sm font-semibold"><span className="[overflow-wrap:anywhere]">@{handle}</span> <span className="font-normal text-muted-foreground">· {relation === "friends" ? "Friend" : relation === "requested" ? "Request sent" : relation === "incoming" ? "Wants to be friends" : relation === "self" ? "This is you" : "Not a friend yet"}</span> <Confirmed on={confirmed} /><Hints shared={shared} /></p>
      <div className="flex flex-wrap items-center gap-1.5">
        {relation === "none" && <Button className={rowBtn} disabled={busy} onClick={() => void act(() => call("friendRequest", { handle }), "Friend request sent.")}>Add friend</Button>}
        {relation === "incoming" && (
          <>
            <Button className={rowBtn} disabled={busy} onClick={() => void act(() => call("friendRespond", { handle, accept: true }), `You and @${handle} are now friends.`)}>Accept</Button>
            <Button variant="outline" className={rowBtn} disabled={busy} onClick={() => void act(() => call("friendRespond", { handle, accept: false }), "Request declined.")}>Decline</Button>
          </>
        )}
        {relation === "requested" && <Button variant="outline" className={rowBtn} disabled={busy} onClick={() => void act(() => call("unfriend", { handle }), "Request cancelled.")}>Cancel request</Button>}
        {relation === "friends" && (
          <>
            <Button asChild className={rowBtn}><Link to="/chat/$handle" params={{ handle }}><MessageCircle aria-hidden />Message</Link></Button>
            <Button variant="outline" className={rowBtn} disabled={busy} onClick={() => void act(() => call("unfriend", { handle }), `@${handle} is no longer a friend.`)}>Unfriend</Button>
          </>
        )}
        {relation !== "self" && (
          <>
            <Button variant="ghost" className={rowBtn} disabled={busy} onClick={() => void act(() => call("block", { handle }), `@${handle} is blocked. They can't find you, message you or join your plans.`)}>Block</Button>
            <ReportButton target={{ handle }} />
          </>
        )}
      </div>
    </li>
  );
}

function Friends() {
  const me = useCommunity((s) => s.me);
  const { data, error, loading, reload } = useLoad("friends", {}, "friends", 20_000);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ handle: string; relation: Relation; confirmed: boolean; shared: string[] } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const find = async () => {
    const handle = query.trim().toLowerCase().replace(/^@/, "");
    setFound(null);
    if (!HANDLE_RE.test(handle)) return setNote("Type the exact handle: 3 to 20 lowercase letters, numbers or underscores.");
    const r = await call("find", { handle });
    if (!r.ok) return setNote(r.error);
    setNote(null);
    setFound({ handle: r.handle, relation: r.relation, confirmed: r.confirmed, shared: r.shared });
  };
  const changed = (n: string | null) => {
    setNote(n);
    setFound(null);
    void reload();
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <CheckinsCard />
      <Surface>
        <h2 className="font-display text-base font-semibold">Find someone by handle</h2>
        <p className="mt-1 text-sm text-muted-foreground">There's no list of people to browse: you need their exact handle.</p>
        <form className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); void find(); }}>
          <Input data-testid="find-input" aria-label="Handle to find" value={query} onChange={(e) => setQuery(e.target.value.slice(0, 21))} placeholder="@handle" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-11 text-base" />
          <Button type="submit" className="h-11 font-bold"><Search aria-hidden />Find</Button>
        </form>
        {note && <p role="status" className="mt-2 text-sm font-semibold text-primary">{note}</p>}
        {found && <ul className="mt-1"><PersonRow handle={found.handle} relation={found.relation} confirmed={found.confirmed} shared={found.shared} onChanged={changed} /></ul>}
      </Surface>
      <Surface>
        <h2 className="font-display text-base font-semibold">Friends and requests</h2>
        {loading ? <Loading /> : !data ? <Problem>{error}</Problem> : data.friends.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">No friends yet. Find someone by their handle to send a request.</p>
        ) : (
          <ul className="mt-1">{data.friends.map((f) => <PersonRow key={f.handle} handle={f.handle} relation={f.state} confirmed={f.confirmed} shared={f.shared} onChanged={changed} />)}</ul>
        )}
        {data && data.blocked.length > 0 && (
          <>
            <h3 className="mt-3 text-sm font-semibold">Blocked</h3>
            <ul>
              {data.blocked.map((h) => (
                <li key={h} className="flex items-center justify-between gap-2 border-t py-1.5 text-sm first:border-t-0">
                  <span className="truncate">@{h}</span>
                  <Button variant="outline" className={rowBtn} onClick={() => void call("unblock", { handle: h }).then(() => changed(`@${h} is unblocked.`))}>Unblock</Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Surface>
      {me?.handle && <ProfileCard />}
      <HandleCard current={me?.handle ?? null} />
      <Surface>
        <h2 className="font-display text-base font-semibold">Leave Plans</h2>
        <p className="mt-1 text-sm text-muted-foreground">Removes your handle, profile and friends, closes plans you host and takes you out of others. Messages you already sent stay in those chats without your handle.</p>
        {leaving ? (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="destructive" className="min-h-11" onClick={() => void call("leaveCommunity", {}).then(() => useCommunity.getState().refresh())}>Yes, leave Plans</Button>
            <Button variant="outline" className="min-h-11" onClick={() => setLeaving(false)}>Keep my handle</Button>
          </div>
        ) : <Button variant="outline" className="mt-2 min-h-11" onClick={() => setLeaving(true)}>Leave Plans…</Button>}
      </Surface>
    </div>
  );
}

function Chats() {
  const { data, error, loading } = useLoad("threads", {}, "threads", 10_000);
  if (loading) return <Loading />;
  if (!data) return <Problem>{error}</Problem>;
  if (data.threads.length === 0) return <EmptyState icon={MessageCircle} title="No chats yet"><p>A group chat opens when you host a plan or are accepted into one. You can chat 1:1 with friends.</p></EmptyState>;
  const row = "grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border bg-card px-3.5 py-2 hover:bg-accent/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <ul className="grid gap-2">
      {data.threads.map((t) => {
        const body = (
          <>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{t.title} <span className="font-normal text-muted-foreground">· {t.kind === "plan" ? "plan chat" : "friend"}</span></span>
              <span className="block truncate text-sm text-muted-foreground">{t.last ?? "No messages yet"}</span>
            </span>
            {t.unread && <span role="status" aria-label="New messages" className="size-2.5 rounded-full bg-primary" />}
          </>
        );
        return <li key={`${t.kind}-${t.id}`} data-testid="thread-row">{t.kind === "plan" ? <Link to="/plan/$id" params={{ id: t.id }} className={row}>{body}</Link> : <Link to="/chat/$handle" params={{ handle: t.id }} className={row}>{body}</Link>}</li>;
      })}
    </ul>
  );
}

function PlansPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const user = useApp((s) => s.user);
  const authChecked = useApp((s) => s.authChecked);
  const openAccount = useApp((s) => s.setAuthOpen);
  const me = useCommunity((s) => s.me);
  const failed = useCommunity((s) => s.failed);
  const city = usePlatform((s) => s.city);
  const [creating, setCreating] = useState(false);
  const tab: Tab = TABS.find((t) => t === search.tab) ?? "browse";
  const listingId = search.listing && LISTING_BY_ID[search.listing] ? search.listing : null;
  const labels: Record<Tab, string> = { browse: "Browse", mine: "My plans", friends: "Friends", chats: "Chats" };
  const counts: Record<Tab, number> = { browse: 0, mine: (me?.joinRequests ?? 0) + (me?.settlements ?? 0), friends: (me?.friendRequests ?? 0) + (me?.checkins ?? 0), chats: me?.unread ?? 0 };

  return (
    <Shell>
      <PageTitle title="Plans" hint="Find company for a night out, or bring your friends." />
      <p data-testid="no-tickets" className="mb-4 rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">{NO_TICKETS} Plans are made by real signed-in people; nothing here is staffed or moderated.</p>
      {!authChecked ? <Loading /> : !user ? (
        <EmptyState icon={UsersRound} title="Sign in to see and make plans">
          <p>Plans are only visible to signed-in people. You choose a handle; your email is never shown.</p>
          <Button className="min-h-11" onClick={() => openAccount(true, "Sign in or create an account to use Plans.")}>Sign in</Button>
        </EmptyState>
      ) : !me ? (failed ? <Problem>Plans couldn't be loaded. Check your connection and reload.</Problem> : <Loading />) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          {!me.handle && <HandleCard current={null} />}
          {me.handle && <Button data-testid="start-plan" className="min-h-11 justify-self-start font-bold" onClick={() => setCreating(true)}><Plus aria-hidden />Start a plan</Button>}
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="Plans sections">
            {TABS.map((t) => (
              <button key={t} type="button" role="tab" aria-selected={t === tab} onClick={() => void navigate({ to: "/plans", search: { ...(t === "browse" ? {} : { tab: t }), ...(listingId && t === "browse" ? { listing: listingId } : {}) } })}
                className={`flex min-h-11 min-w-0 items-center justify-center rounded-lg px-1 text-[13px] font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:text-sm ${t === tab ? "bg-card text-primary shadow-xs" : "text-muted-foreground"}`}>
                <span className="truncate">{labels[t]}</span><Count n={counts[t]} />
              </button>
            ))}
          </div>
          {tab === "browse" && <Browse listingId={listingId} />}
          {tab === "mine" && <Mine />}
          {tab === "friends" && <Friends />}
          {tab === "chats" && <Chats />}
          {creating && <PlanForm open onClose={() => setCreating(false)} listingId={listingId} city={city} onCreated={(id) => { setCreating(false); void navigate({ to: "/plan/$id", params: { id } }); }} />}
        </div>
      )}
    </Shell>
  );
}
