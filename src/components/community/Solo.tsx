// "Going solo": an opt-in on a listing for one venue and start time on one date. People who opted in for
// exactly the same showing see each other's handles and can send a friend request or ask to join a plan.
import { Link } from "@tanstack/react-router";
import { UserRoundPlus } from "lucide-react";
import { useMemo, useState } from "react";

import { clock, dayLabel, listingDays, priceFrom, startOf, type Listing } from "@/catalog/data";
import { soloSlot, soloSlotLabel, soloTimes, soloVenues } from "@/catalog/occurrence";
import { call, useCommunity, useLoad } from "@/community/api";
import { BUDGETS, withinBudget } from "@/community/shared";
import { Heading, Surface } from "@/components/bits";
import { PlanCard, Problem } from "@/components/community/bits";
import { Confirmed, Hints } from "@/components/community/Trust";
import { Chip } from "@/components/platform/cards";
import { Button } from "@/components/ui/button";
import { usePlatform } from "@/platform/store";
import { useApp } from "@/store";

export function Solo({ listing }: { listing: Listing }) {
  const user = useApp((s) => s.user);
  const openAccount = useApp((s) => s.setAuthOpen);
  const handle = useCommunity((s) => s.me?.handle ?? null);
  const now = useMemo(() => Date.now(), []);
  const days = useMemo(() => listingDays(listing, now).filter((d) => startOf(d, "23:59") > now).slice(0, 8), [listing, now]);
  const city = usePlatform((st) => st.city);
  const [picked, setPicked] = useState<string | null>(null);
  const [venuePick, setVenuePick] = useState<string | null>(null);
  const [timePick, setTimePick] = useState<string | null>(null);
  const date = picked && days.includes(picked) ? picked : (days[0] ?? null);
  // The opt-in is for one venue and one start time. Where there are several, the person has to choose:
  // nothing is preselected, so nobody is listed for a showing they didn't pick.
  const venues = useMemo(() => soloVenues(listing, city), [listing, city]);
  const venue = venues.length === 1 ? venues[0] : venues.find((v) => v.id === venuePick);
  const times = useMemo(() => (venue && date ? soloTimes(listing, venue.id, date).filter((t) => startOf(date, t) > now) : []), [listing, venue, date, now]);
  const time = times.length === 1 ? times[0] : times.find((t) => t === timePick);
  const slot = venue && time ? soloSlot(venue.id, time) : null;
  const where = venue && time ? soloSlotLabel(venue.name, time) : "";
  const { data, error, reload } = useLoad("solo", date && slot && handle ? { listingId: listing.id, date, slot } : null, `${listing.id}|${date}|${slot}|${handle}`, 30_000);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!date) return null;
  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    setNote(r.ok ? done : (r.error ?? "That didn't work."));
    await reload();
  };
  const price = priceFrom(listing);
  return (
    <Surface>
      <Heading>Going solo?</Heading>
      <p className="text-sm text-muted-foreground">Turn this on to see who else is open to company for the same {listing.kind === "movie" ? "showing" : listing.kind === "dining" ? "table time" : "date, time and venue"}, and to let them see your handle. No messages are sent for you, and no location is shared.</p>
      {days.length > 1 && <div data-testid="solo-dates" className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">{days.map((d) => <Chip key={d} active={d === date} onClick={() => { setPicked(d); setTimePick(null); setNote(null); }}>{dayLabel(d)}</Chip>)}</div>}
      {user && handle && (
        <>
      {venues.length > 1 && (
        <fieldset className="mt-2 min-w-0">
          <legend className="mb-1 text-sm font-semibold">Which cinema?</legend>
          <div data-testid="solo-venues" className="flex flex-wrap gap-2">{venues.map((v) => <Chip key={v.id} active={v.id === venue?.id} onClick={() => { setVenuePick(v.id); setTimePick(null); setNote(null); }}>{v.name}</Chip>)}</div>
        </fieldset>
      )}
      {venue && times.length > 1 && (
        <fieldset className="mt-2 min-w-0">
          <legend className="mb-1 text-sm font-semibold">Which {listing.kind === "movie" ? "showtime" : "time"}?</legend>
          <div data-testid="solo-times" className="flex flex-wrap gap-2">{times.map((t) => <Chip key={t} active={t === time} onClick={() => { setTimePick(t); setNote(null); }}>{clock(t)}</Chip>)}</div>
        </fieldset>
      )}
      {venue && times.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Nothing left to go to here on {dayLabel(date)}.</p>}
      {slot ? <p data-testid="solo-scope" className="mt-2 text-sm"><span className="font-semibold">For: </span>{dayLabel(date)}, {where}</p>
        : (venues.length > 1 || times.length > 1) && <p data-testid="solo-choose" className="mt-2 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">Choose {venue ? "a time" : "a cinema and showtime"} first. You're only ever listed for the one you pick.</p>}
        </>
      )}
      {!user ? <Button variant="outline" className="mt-2 min-h-11" onClick={() => openAccount(true, "Sign in to use Going solo.")}>Sign in to opt in</Button>
        : !handle ? <p className="mt-2 text-sm text-muted-foreground">Choose a handle on the <Link to="/plans" className="font-semibold text-primary underline">Plans page</Link> first.</p>
        : !slot ? null
        : !data ? (error ? <Problem>{error}</Problem> : <p className="mt-2 text-sm text-muted-foreground">Loading…</p>) : (
          <>
            <Button data-testid="solo-toggle" aria-pressed={data.on} variant={data.on ? "outline" : "default"} className="mt-2 h-auto min-h-12 w-full whitespace-normal py-2 text-base font-bold leading-tight" disabled={busy}
              onClick={() => void act(() => call("setSolo", { listingId: listing.id, date, slot, on: !data.on }), data.on ? "You're no longer listed for this." : `You're listed as open to company for ${dayLabel(date)}, ${where}.`)}>
              {data.on ? "Stop showing me for this" : `I'm open to company for ${time ? clock(time) : ""}, ${dayLabel(date)}`}
            </Button>
            {data.elsewhere && !data.on && <p data-testid="solo-elsewhere" className="mt-1.5 text-xs text-muted-foreground">You're listed for another time or venue on this date. Turning this on moves you here; you're never listed for both.</p>}
            {note && <p role="status" className="mt-1.5 text-sm font-semibold text-primary">{note}</p>}
            {data.budget && price > 0 && <p data-testid="budget-hint" className="mt-1.5 text-xs text-muted-foreground">{withinBudget(data.budget, price) ? "Starts within" : "Starts above"} your usual budget ({BUDGETS.find((b) => b[0] === data.budget)?.[1]}). Only you see this.</p>}
            {data.on && (
              <div className="mt-3">
                <h3 className="text-sm font-semibold">Also open to company</h3>
                {data.people.length === 0 ? <p className="text-sm text-muted-foreground">Nobody else has opted in for this exact time and venue yet.</p> : (
                  <ul data-testid="solo-people">
                    {data.people.map((p) => (
                      <li key={p.handle} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t py-2 first:border-t-0">
                        <p className="min-w-0 text-sm font-semibold"><span className="[overflow-wrap:anywhere]">@{p.handle}</span> <Confirmed on={p.confirmed} /><Hints shared={p.shared} /></p>
                        {p.relation === "none" ? <Button variant="outline" className="min-h-11 px-3 text-sm font-semibold" disabled={busy} onClick={() => void act(() => call("friendRequest", { handle: p.handle }), `Friend request sent to @${p.handle}. You can chat once they accept.`)}><UserRoundPlus aria-hidden />Add friend</Button>
                          : p.relation === "incoming" ? <Button className="min-h-11 px-3 text-sm font-semibold" disabled={busy} onClick={() => void act(() => call("friendRespond", { handle: p.handle, accept: true }), `You and @${p.handle} are now friends.`)}>Accept request</Button>
                          : p.relation === "friends" ? <Button asChild variant="outline" className="min-h-11 px-3 text-sm font-semibold"><Link to="/chat/$handle" params={{ handle: p.handle }}>Message</Link></Button>
                          : <span className="text-xs text-muted-foreground">Request sent</span>}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-1 text-xs text-muted-foreground">You can chat only after a friend request is accepted, or inside a plan you've both joined.</p>
              </div>
            )}
            <div className="mt-3">
              <h3 className="mb-1.5 text-sm font-semibold">Plans for this date</h3>
              {data.plans.length === 0 ? <p className="text-sm text-muted-foreground">No open plans for this date yet.</p> : <ul className="grid gap-2">{data.plans.map((p) => <PlanCard key={p.id} plan={p} />)}</ul>}
              <Button asChild variant="outline" className="mt-2 h-auto min-h-11 w-full whitespace-normal py-2"><Link to="/plans" search={{ listing: listing.id }}>Start or browse plans for this</Link></Button>
            </div>
          </>
        )}
    </Surface>
  );
}
