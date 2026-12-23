// Optional profile for Plans (interests, languages, a private budget band) and the "I'm home" inbox.
import { useEffect, useState } from "react";

import { call, useCommunity, useLoad } from "@/community/api";
import { BUDGETS, HOME_NOTE, INTERESTS, LANGUAGES, TRUST_NOTE, type Budget } from "@/community/shared";
import { Surface } from "@/components/bits";
import { Problem, at } from "@/components/community/bits";
import { Confirmed } from "@/components/community/Trust";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const chip = "min-h-11 rounded-full border px-3.5 text-sm font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
const Toggles = ({ all, value, max, onChange, label }: { all: readonly string[]; value: string[]; max: number; onChange: (v: string[]) => void; label: string }) => (
  <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
    {all.map((x) => {
      const active = value.includes(x);
      return <button key={x} type="button" aria-pressed={active} disabled={!active && value.length >= max} onClick={() => onChange(active ? value.filter((v) => v !== x) : [...value, x])} className={cn(chip, active ? "border-primary/50 bg-accent text-primary" : "bg-card hover:bg-accent disabled:opacity-45")}>{x}</button>;
    })}
  </div>
);

export function ProfileCard() {
  const { data, error, loading, reload } = useLoad("profile", {}, "profile");
  const [draft, setDraft] = useState<{ interests: string[]; languages: string[]; budget: Budget | null; share: boolean } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const p = data?.profile;
  const v = draft ?? (p ? { interests: p.interests, languages: p.languages, budget: p.budget, share: p.share } : null);
  const save = async () => {
    if (!v || !p) return;
    const r = await call("saveProfile", { ...v, upi: p.upi });
    setNote(r.ok ? "Saved." : r.error);
    if (r.ok) { setDraft(null); await reload(); }
  };
  return (
    <Surface>
      <h2 className="font-display text-base font-semibold">About you <span className="text-sm font-normal text-muted-foreground">(all optional)</span></h2>
      {loading ? <p className="mt-1 text-sm text-muted-foreground">Loading…</p> : !v || !p ? <Problem>{error}</Problem> : (
        <form data-testid="profile-form" className="mt-2 grid gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <p data-testid="trust-status" className="rounded-lg bg-muted/60 px-3 py-2 text-sm">{p.confirmed ? <><Confirmed on /> Other people in Plans see this mark next to your handle. </> : "Your account's email isn't confirmed, so no mark is shown next to your handle. "}<span className="text-xs text-muted-foreground">{TRUST_NOTE} Your email address is never shown.</span></p>
          <div className="grid gap-1.5"><h3 className="text-sm font-semibold">Interests <span className="font-normal text-muted-foreground">(up to 8)</span></h3><Toggles all={INTERESTS} value={v.interests} max={8} onChange={(interests) => setDraft({ ...v, interests })} label="Interests" /></div>
          <div className="grid gap-1.5"><h3 className="text-sm font-semibold">Languages <span className="font-normal text-muted-foreground">(up to 6)</span></h3><Toggles all={LANGUAGES} value={v.languages} max={6} onChange={(languages) => setDraft({ ...v, languages })} label="Languages" /></div>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-sm font-semibold">Usual budget <span className="font-normal text-muted-foreground">(private: only you ever see it)</span></legend>
            {[...BUDGETS.map((b) => [b[0], b[1]] as const), [null, "Prefer not to say"] as const].map(([id, label]) => (
              <label key={label} className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm", v.budget === id && "border-primary/50 bg-accent")}><input type="radio" name="budget" className="size-5 accent-[var(--primary)]" checked={v.budget === id} onChange={() => setDraft({ ...v, budget: id })} />{label}</label>
            ))}
          </fieldset>
          <label className={cn("flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm", v.share && "border-primary/50 bg-accent")}>
            <input data-testid="share-consent" type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]" checked={v.share} onChange={(e) => setDraft({ ...v, share: e.target.checked })} />
            <span>Show what I have in common<span className="block text-xs text-muted-foreground">People who also turned this on see only the interests and languages you both chose, as "In common: …". Nothing else from this page is shown, and your budget never is.</span></span>
          </label>
          {note && <p role="status" className="text-sm font-semibold text-primary">{note}</p>}
          <Button data-testid="profile-save" type="submit" className="min-h-11 justify-self-start font-bold" disabled={!draft}>Save</Button>
        </form>
      )}
    </Surface>
  );
}

const WHEN = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
/** Check-ins friends sent me. Opening the list clears the unread mark. */
export function CheckinsCard() {
  const { data, reload } = useLoad("checkins", {}, "checkins", 30_000);
  const unread = data?.received.some((r) => r.unread) ?? false;
  useEffect(() => {
    if (!unread) return;
    const id = window.setTimeout(() => void call("readCheckins", {}).then(() => { void useCommunity.getState().refresh(); }), 2500);
    return () => window.clearTimeout(id);
  }, [unread]);
  if (!data || (data.received.length === 0 && data.sent.length === 0)) return null;
  void reload;
  return (
    <Surface>
      <h2 className="font-display text-base font-semibold">"I'm home" check-ins</h2>
      <ul data-testid="checkins" className="mt-1">
        {data.received.map((r) => <li key={r.id} className="flex items-center gap-2 border-t py-2 text-sm first:border-t-0">{r.unread && <span role="status" aria-label="New" className="size-2.5 shrink-0 rounded-full bg-primary" />}<span className="min-w-0"><span className="font-semibold">{at(r.from)}</span> is home · <span className="text-muted-foreground">{WHEN.format(r.at)} IST</span></span></li>)}
        {data.sent.map((r, n) => <li key={`s${n}`} className="border-t py-2 text-sm text-muted-foreground first:border-t-0">You told {at(r.to)} · {WHEN.format(r.at)} IST · {r.seen ? "seen" : "not opened yet"}</li>)}
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">{HOME_NOTE}</p>
    </Surface>
  );
}
