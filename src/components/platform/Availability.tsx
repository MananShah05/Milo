// The availability and booking-pace strip shown on cards, details, booking and checkout.
// Every figure is simulated; the strip says so wherever it appears.
import { useMemo } from "react";

import { type CityId, type Listing } from "@/catalog/data";
import { bookable, istClock, leftText, listingAvailability, outlookText, rateText, type Availability, type Snapshot } from "@/catalog/demand";
import { useConcertSim } from "@/hooks/useConcertSim";
import { useNow } from "@/hooks/useNow";
import { cn } from "@/lib/utils";
import { estimateSellout, predictedRate, rollingRate } from "@/sim/sales";
import { useApp } from "@/store";
import { EVENT, SECTIONS } from "@/venue/model";

const CONCERT_START = Date.parse(EVENT.startUtc);
const CONCERT_CAPACITY = SECTIONS.reduce((n, s) => n + s.capacity, 0);

/** The concert's own live figures, the same ones its Tickets tab shows. */
export function useConcertSnapshot(): Snapshot | null {
  useConcertSim();
  const ready = useApp((s) => s.ready);
  const remaining = useApp((s) => s.remaining);
  const history = useApp((s) => s.history);
  const now = useApp((s) => s.now);
  return useMemo(() => {
    if (!ready || now === 0) return null;
    const left = SECTIONS.reduce((n, s) => n + Math.max(0, remaining[s.id] ?? 0), 0);
    const predicted = predictedRate(history, now);
    const e = estimateSellout(left, predicted, now);
    const outlook: Snapshot["outlook"] =
      now >= CONCERT_START ? { kind: "closed" } : e.kind === "soldout" ? { kind: "soldout" } : e.kind === "window" ? { kind: "window", from: e.from, to: e.to } : predicted <= 0 ? { kind: "quiet" } : { kind: "thin" };
    return { label: `${EVENT.dateLabel} · ${EVENT.startClock}`, noun: "tickets", one: "ticket", remaining: left, capacity: CONCERT_CAPACITY, current: rollingRate(history, now), predicted, per: "min", outlook, at: now };
  }, [ready, remaining, history, now]);
}

export function useListingAvailability(l: Listing, city: CityId): Availability | null {
  const now = useNow();
  return useMemo(() => (now === 0 ? null : listingAvailability(l, city, now)), [l, city, now]);
}

function Dot({ snap }: { snap: Snapshot | null }) {
  const low = snap !== null && snap.capacity !== null && snap.remaining <= snap.capacity * 0.1;
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", snap === null ? "bg-primary" : !bookable(snap) ? "bg-muted-foreground/50" : low ? "bg-warning" : "bg-primary")} />;
}

const PLAIN: Record<Exclude<Availability["kind"], "limited">, [string, string]> = {
  "on-demand": ["Available on demand", "Nothing to run out · demo library"],
  open: ["Vouchers available", "No limit in this demo"],
  soon: ["Booking not open yet", "Opens closer to release · demo"],
  "none-left": ["Sold out for now", "Simulated availability"],
};

/** Two quiet lines for a card. */
export function AvailabilityLine({ a, className }: { a: Availability | null; className?: string }) {
  const snap = a?.kind === "limited" ? a.snap : null;
  const [head, sub] = !a ? ["", ""] : a.kind === "limited" ? [leftText(a.snap), `${a.snap.label}${bookable(a.snap) && a.snap.current > 0 ? ` · ${rateText(a.snap.current)}/${a.snap.per} now` : ""} · simulated`] : PLAIN[a.kind];
  return (
    <div data-testid="availability-line" className={cn("min-h-[30px] min-w-0 text-[11px] leading-[15px]", className)}>
      {a && (
        <>
          <p className="flex items-center gap-1.5 font-semibold"><Dot snap={a.kind === "none-left" ? { remaining: 0, capacity: 1, outlook: { kind: "soldout" } } as Snapshot : snap} /><span className="truncate">{head}</span></p>
          <p className="truncate text-muted-foreground">{sub}</p>
        </>
      )}
    </div>
  );
}

const METHOD = "Bookings here are simulated for the demo, not real sales. “Now” counts bookings in the last 10 minutes, scaled to an hour. “Predicted” blends the last 30 minutes (60%) with the last 2 hours (40%). The sell-out window is what is left divided by the predicted pace, shown from 0.8× to 1.25× of that time. No estimate is shown with fewer than 3 bookings in 2 hours, when bookings have paused, or when stock would last until booking closes.";
const CONCERT_METHOD = "These are the concert's own simulated figures, the same as on its Tickets tab. “Now” is the last 60 seconds. “Predicted” blends the last 2 minutes (60%) with the last 10 minutes (40%). The sell-out window is tickets left divided by the predicted pace, from 0.8× to 1.25× of that time. No estimate is shown when sales have paused or are too slow.";

/** The fuller strip: what is left, current and predicted pace, sell-out outlook, freshness and method. */
export function AvailabilityStrip({ a, concert, className }: { a: Availability | null; concert?: boolean; className?: string }) {
  if (!a) return <div className={cn("min-h-[52px]", className)} />;
  const box = cn("rounded-lg bg-muted/60 px-3 py-2 text-xs", className);
  if (a.kind !== "limited") {
    const [head, sub] = PLAIN[a.kind];
    return (
      <div data-testid="availability" className={box}>
        <p className="flex items-center gap-1.5 text-sm font-semibold"><Dot snap={a.kind === "none-left" ? { remaining: 0, capacity: 1, outlook: { kind: "soldout" } } as Snapshot : null} />{head}</p>
        <p className="text-muted-foreground">{a.kind === "on-demand" ? "A digital demo title: there is no stock to run out, so no pace or sell-out estimate is shown." : sub}</p>
      </div>
    );
  }
  const s = a.snap;
  const live = bookable(s);
  const unit = `${s.noun}/${s.per}`;
  return (
    <div data-testid="availability" className={box}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold"><Dot snap={s} /><span className="truncate">{leftText(s)}{live && s.capacity !== null ? <span className="font-normal text-muted-foreground"> of {s.capacity.toLocaleString("en-IN")}</span> : null}</span></p>
        <span className="rounded-md bg-warning/12 px-1.5 py-0.5 text-[11px] font-semibold text-warning">Simulated</span>
      </div>
      <p className="truncate text-muted-foreground">{s.label}</p>
      {live && (
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-foreground">
          <span>Now <span className="font-semibold tabular-nums">{rateText(s.current)}</span> {unit}</span>
          <span>Predicted <span className="font-semibold tabular-nums">{rateText(s.predicted)}</span> {unit}</span>
        </p>
      )}
      <p className={cn("mt-0.5", s.outlook.kind === "window" ? "font-semibold text-foreground" : "text-muted-foreground")}>{outlookText(s, s.at)}</p>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-md text-muted-foreground underline-offset-2 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="underline">How this is worked out</span><span>· updated {istClock(s.at)}</span>
        </summary>
        <p className="pb-1 text-muted-foreground">{concert ? CONCERT_METHOD : METHOD}</p>
      </details>
    </div>
  );
}

export function ConcertLine({ className }: { className?: string }) {
  const snap = useConcertSnapshot();
  return <AvailabilityLine a={snap ? { kind: "limited", snap } : null} {...(className ? { className } : {})} />;
}
export function ConcertStrip({ className }: { className?: string }) {
  const snap = useConcertSnapshot();
  return <AvailabilityStrip concert a={snap ? { kind: "limited", snap } : null} {...(className ? { className } : {})} />;
}
export function ListingLine({ listing, city, className }: { listing: Listing; city: CityId; className?: string }) {
  const a = useListingAvailability(listing, city);
  if (listing.kind === "event" && listing.concert) return <ConcertLine {...(className ? { className } : {})} />;
  return <AvailabilityLine a={a} {...(className ? { className } : {})} />;
}
