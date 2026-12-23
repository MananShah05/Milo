// Shared pieces of the Plans screens: handle opt-in, plan card, plan form, report dialog.
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, Lock, MapPin, UserRound, Users } from "lucide-react";
import { useState, type ReactNode } from "react";

import { CITIES, CITY_BY_ID, LISTING_BY_ID, dayKey, isCity, startOf, whenLabel, type CityId } from "@/catalog/data";
import { nextStart } from "@/platform/actions";
import { call, useCommunity } from "@/community/api";
import { LIMITS, NO_TICKETS, handleProblem, type MemberStatus, type PlanSummary } from "@/community/shared";
import { Pill, Surface } from "@/components/bits";
import { Stepper } from "@/components/platform/cards";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const at = (h: string | null) => (h ? `@${h}` : "a former member");
export const cityLabel = (id: string) => (isCity(id) ? CITY_BY_ID[id].name : id);
export const Problem = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="text-sm font-semibold text-warning">{children}</p> : null);

/** Opting in: the handle is the only thing other people ever see. */
export function HandleCard({ current, onDone }: { current: string | null; onDone?: () => void }) {
  const [value, setValue] = useState(current ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const problem = handleProblem(value);
    if (problem) return setError(problem);
    setBusy(true);
    const r = await call("setHandle", { handle: value.trim().toLowerCase() });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setError(null);
    await useCommunity.getState().refresh();
    onDone?.();
  };
  return (
    <Surface>
      <h2 className="font-display text-base font-semibold">{current ? "Your handle" : "Choose a handle to join Plans"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">Your handle is the only thing other people see. Your email, tickets, orders and travel plans are never shown, and nobody can find you unless they type your exact handle.</p>
      <form className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="relative block">
          <span className="sr-only">Handle</span>
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">@</span>
          <Input data-testid="handle-input" value={value} onChange={(e) => { setValue(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20)); setError(null); }} placeholder="for example ria_goes_out" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-11 pl-7 text-base" />
        </label>
        <Button type="submit" className="h-11 font-bold" disabled={busy || value === (current ?? "")}>{busy ? "Saving…" : current ? "Change" : "Join Plans"}</Button>
      </form>
      <p className="mt-1 text-xs text-muted-foreground">3 to 20 lowercase letters, numbers or underscores. Don't use your real name, email or phone number.</p>
      <Problem>{error}</Problem>
    </Surface>
  );
}

const STATUS: Record<MemberStatus, [string, "mint" | "warn" | "muted" | "danger"]> = {
  host: ["You're hosting", "mint"], accepted: ["You're in", "mint"], requested: ["Request sent", "warn"], declined: ["Not accepted", "muted"], removed: ["Removed by host", "muted"], left: ["You left", "muted"],
};
export const StatusPill = ({ mine }: { mine: MemberStatus | null }) => (mine ? <Pill tone={STATUS[mine][1]}>{STATUS[mine][0]}</Pill> : null);

export function PlanCard({ plan }: { plan: PlanSummary }) {
  const listing = plan.listingId ? LISTING_BY_ID[plan.listingId] : undefined;
  const free = plan.spots - plan.taken;
  return (
    <li data-testid="plan-card">
      <Link to="/plan/$id" params={{ id: plan.id }} className="block rounded-xl border bg-card p-3.5 hover:bg-accent/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill mine={plan.mine} />
          {plan.visibility === "friends" && <Pill><Lock className="size-3" aria-hidden />Friends only</Pill>}
          {plan.status === "closed" && <Pill>Closed</Pill>}
        </div>
        <h3 className="mt-1 font-display text-base font-semibold leading-snug">{plan.title}</h3>
        {listing && <p className="truncate text-xs font-medium text-primary">For: {listing.title}</p>}
        <ul className="mt-1.5 grid gap-1 text-sm text-muted-foreground">
          <li className="flex items-center gap-1.5"><CalendarDays className="size-4 shrink-0" aria-hidden />{whenLabel(plan.startsAt)}</li>
          <li className="flex items-center gap-1.5"><MapPin className="size-4 shrink-0" aria-hidden />{cityLabel(plan.city)}</li>
          <li className="flex items-center gap-1.5"><UserRound className="size-4 shrink-0" aria-hidden />Hosted by {at(plan.host)}</li>
          <li className="flex items-center gap-1.5"><Users className="size-4 shrink-0" aria-hidden />{free > 0 ? `${free} of ${plan.spots} spot${plan.spots === 1 ? "" : "s"} open` : `All ${plan.spots} spots taken`}</li>
        </ul>
      </Link>
    </li>
  );
}

export function PlanForm({ open, onClose, listingId, city, onCreated }: { open: boolean; onClose: () => void; listingId: string | null; city: CityId; onCreated: (id: string) => void }) {
  const listing = listingId ? LISTING_BY_ID[listingId] : undefined;
  const [title, setTitle] = useState(listing ? `Going to ${listing.title}`.slice(0, 80) : "");
  // A plan for an event starts on the event's next date and time; anything else starts tomorrow evening.
  const [starts] = useState(() => { const t = listing ? nextStart(listing, Date.now()) : null; return t !== null && t > Date.now() + 10 * 60_000 ? t : null; });
  const [date, setDate] = useState(() => (starts !== null ? dayKey(starts) : dayKey(Date.now(), 1)));
  const [time, setTime] = useState(() => (starts !== null ? new Date(starts + 5.5 * 3_600_000).toISOString().slice(11, 16) : "19:00"));
  const [where, setWhere] = useState<string>(city);
  const [spots, setSpots] = useState(3);
  const [visibility, setVisibility] = useState<"public" | "friends">("public");
  const [description, setDescription] = useState("");
  const [meetup, setMeetup] = useState("");
  const [linked, setLinked] = useState(Boolean(listing));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (title.trim().length < 3) return setError("Give the plan a title of at least 3 characters.");
    const startsAt = startOf(date, time);
    if (!Number.isFinite(startsAt) || startsAt < Date.now() + 10 * 60_000) return setError("Choose a date and time in the future.");
    setBusy(true);
    const r = await call("createPlan", { title: title.trim(), description: description.trim(), city: where, startsAt, listingId: linked && listing ? listing.id : null, spots, visibility, meetup: meetup.trim() });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onCreated(r.id);
  };
  const field = "grid gap-1.5 text-sm font-semibold";
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Start a plan</DialogTitle>
          <DialogDescription>{NO_TICKETS}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {listing && (
            <label className="flex min-h-11 items-center gap-2.5 rounded-lg bg-accent/60 px-3 py-1.5 text-sm">
              <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={linked} onChange={(e) => setLinked(e.target.checked)} />
              <span>Link to <span className="font-semibold">{listing.title}</span></span>
            </label>
          )}
          <label className={field}>Title<Input data-testid="plan-title" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 80))} placeholder="Saturday comedy night" className="h-11 text-base" /></label>
          <div className="grid grid-cols-2 gap-2">
            <label className={field}>Date<Input type="date" value={date} min={dayKey(Date.now())} onChange={(e) => setDate(e.target.value)} className="h-11 text-base" /></label>
            <label className={field}>Time (IST)<Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-11 text-base" /></label>
          </div>
          <div className={field}>
            <span id="plan-city">City</span>
            <Select value={where} onValueChange={setWhere}>
              <SelectTrigger aria-labelledby="plan-city" className="h-11 bg-card text-base"><SelectValue /></SelectTrigger>
              <SelectContent>{CITIES.map((c) => <SelectItem key={c.id} value={c.id} className="min-h-10">{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">Spots for others <span className="font-normal text-muted-foreground">(up to {LIMITS.maxSpots})</span></span>
            <Stepper label="Spots" value={spots} min={1} max={LIMITS.maxSpots} onChange={setSpots} />
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label="Who can see this plan">
            {(["public", "friends"] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={visibility === v} onClick={() => setVisibility(v)} className={cn("min-h-11 rounded-lg text-sm font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", visibility === v ? "bg-card text-primary shadow-xs" : "text-muted-foreground")}>
                {v === "public" ? "Signed-in people" : "Friends only"}
              </button>
            ))}
          </div>
          <label className={field}>What's the plan? <Textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 600))} placeholder="Who it suits, what you'll do. Keep exact meeting details for the box below." rows={3} /></label>
          <label className={field}>Meetup note for accepted members only <span className="font-normal text-muted-foreground">(optional)</span><Input value={meetup} onChange={(e) => setMeetup(e.target.value.slice(0, 200))} placeholder="Shown only after you accept someone" className="h-11 text-base" /></label>
          <p className="text-xs text-muted-foreground">Don't put phone numbers, addresses or ticket details in the title or description: those are visible before you accept anyone.</p>
          <Problem>{error}</Problem>
          <Button data-testid="plan-create" type="submit" className="min-h-12 text-base font-bold" disabled={busy}>{busy ? "Creating…" : "Create plan"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Report a person, plan or message. Honest about what happens next. */
export function ReportButton({ target, label = "Report", className }: { target: { handle?: string | null; planId?: string; messageId?: number }; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const send = async () => {
    if (reason.trim().length < 3) return setNote("Say briefly what's wrong.");
    const r = await call("report", { handle: target.handle ?? null, planId: target.planId ?? null, messageId: target.messageId ?? null, reason: reason.trim() });
    if (!r.ok) return setNote(r.error);
    setSent(true);
  };
  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setSent(false); setReason(""); setNote(null); }} className={cn("inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", className)}>{label}</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{sent ? "Report saved" : label}</DialogTitle>
            <DialogDescription>Reports are saved with this demo. Nobody is on duty to review them, so also block anyone you don't want to hear from.</DialogDescription>
          </DialogHeader>
          {sent ? <Button className="min-h-11" onClick={() => setOpen(false)}>Done</Button> : (
            <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <label className="grid gap-1.5 text-sm font-semibold">What's wrong?<Textarea value={reason} onChange={(e) => setReason(e.target.value.slice(0, 300))} rows={3} /></label>
              <Problem>{note}</Problem>
              <Button type="submit" className="min-h-11 font-bold">Save report</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export const BackToPlans = () => (
  <Link to="/plans" className="mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-md pr-2 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"><ArrowLeft className="size-4" aria-hidden />Plans</Link>
);
