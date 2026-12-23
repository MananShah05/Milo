import { Link } from "@tanstack/react-router";
import { Heart, Loader2, Minus, Plus, Star } from "lucide-react";
import type { ReactNode } from "react";

import { CATEGORY_LABEL, CONCERT_ID, placeOf, priceLabel, type CityId, type Listing } from "@/catalog/data";
import { ListingLine } from "@/components/platform/Availability";
import { Poster } from "@/components/platform/Poster";
import { cn } from "@/lib/utils";
import { usePlatform, useSavedIds } from "@/platform/store";

/**
 * The heart. For a signed-in person it fills only once the save is confirmed: while the write is on its way it
 * shows a spinner and ignores further taps, and a failed write says so and can be tried again.
 */
export function SaveButton({ listing, className, buttonClassName }: { listing: Listing; className?: string; buttonClassName?: string }) {
  const saved = useSavedIds().includes(listing.id);
  const toggle = usePlatform((s) => s.toggleSaved);
  const pending = usePlatform((s) => s.saving[listing.id]);
  const failed = usePlatform((s) => s.saveProblems[listing.id] === true);
  const loading = usePlatform((s) => s.userId !== null && s.status === "loading");
  const t = listing.title;
  const label = pending === "save" ? `Saving ${t}` : pending === "remove" ? `Removing ${t} from saved` : pending ? `Updating ${t}` : loading ? `Save ${t} (your saved list is loading)` : saved ? `Remove ${t} from saved` : `Save ${t}`;
  const waiting = pending !== undefined || loading;
  return (
    <span className={cn("relative inline-grid", className)}>
      <button type="button" data-testid="save-button" data-state={pending ?? (failed ? "failed" : saved ? "saved" : "idle")}
        aria-pressed={saved} aria-busy={pending !== undefined} aria-disabled={waiting} aria-label={label}
        onClick={() => { if (!waiting) void toggle(listing.id); }}
        className={cn("grid size-11 place-items-center rounded-full bg-card/85 backdrop-blur-sm transition-colors hover:bg-card focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-progress",
          failed && "ring-2 ring-destructive", buttonClassName)}>
        {pending ? <Loader2 className="size-5 animate-spin text-primary motion-reduce:animate-none" aria-hidden />
          : <Heart className={cn("size-5", saved ? "fill-primary text-primary" : "text-foreground", loading && "opacity-50")} aria-hidden />}
      </button>
      {failed && !pending && (
        <span aria-hidden className="pointer-events-none absolute right-0 top-full z-10 mt-1 whitespace-nowrap rounded-full bg-destructive px-2 py-0.5 text-[11px] font-semibold text-destructive-foreground shadow-sm">
          {saved ? "Not removed · tap to retry" : "Not saved · tap to retry"}
        </span>
      )}
      <span role="status" className="sr-only">
        {pending === "save" ? "Saving…" : pending === "remove" ? "Removing…" : failed ? `${saved ? "Couldn't remove" : "Couldn't save"} ${t}. Check your connection and try again.` : ""}
      </span>
    </span>
  );
}

export function Rating({ value, votes }: { value: number; votes?: number }) {
  if (value <= 0) return <span className="text-xs font-semibold text-muted-foreground">Not rated yet</span>;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold">
      <Star className="size-3.5 fill-warning text-warning" aria-hidden />
      <span aria-label={`Rated ${value.toFixed(1)} out of 5`}>{value.toFixed(1)}</span>
      {votes !== undefined && <span className="font-medium text-muted-foreground">({votes.toLocaleString("en-IN")} demo ratings)</span>}
    </span>
  );
}

export function ListingCard({ listing, city, className, eager }: { listing: Listing; city: CityId; className?: string; eager?: boolean }) {
  const place = placeOf(listing, city);
  const meta = listing.kind === "movie" || listing.kind === "stream" ? listing.languages.slice(0, 3).join(", ") : listing.kind === "event" ? `${place.name}` : place.area;
  const body = (
    <>
      <Poster listing={listing} eager={eager ?? false} className="aspect-[2/3] w-full rounded-xl" />
      <div className="mt-2 min-w-0">
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{CATEGORY_LABEL[listing.category]}</p>
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug">{listing.title}</h3>
        <p className="truncate text-xs text-muted-foreground">{meta}</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          <Rating value={listing.rating} />
          <span className="text-xs font-semibold">{priceLabel(listing)}</span>
        </div>
        <ListingLine listing={listing} city={city} className="mt-1" />
      </div>
    </>
  );
  const link = "block rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <article data-testid="listing-card" className={cn("relative min-w-0", className)}>
      {listing.id === CONCERT_ID ? <Link to="/concert" className={link}>{body}</Link> : <Link to="/listing/$id" params={{ id: listing.id }} className={link}>{body}</Link>}
      <SaveButton listing={listing} className="absolute right-1.5 top-1.5" />
    </article>
  );
}

export function Chip({ active, disabled, onClick, children, label }: { active: boolean; disabled?: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button type="button" aria-pressed={active} aria-label={label} disabled={disabled} onClick={onClick}
      className={cn(
        "min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45 disabled:line-through",
        active ? "border-primary/50 bg-accent text-primary" : "bg-card hover:bg-accent",
      )}>
      {children}
    </button>
  );
}

export function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string }) {
  const btn = "grid size-11 place-items-center rounded-full border bg-card hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <button type="button" className={btn} aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus className="size-4" aria-hidden /></button>
      <span aria-live="polite" className="w-6 text-center font-display text-base font-semibold tabular-nums">{value}</span>
      <button type="button" className={btn} aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus className="size-4" aria-hidden /></button>
    </div>
  );
}
