import { CalendarDays, ChevronDown, ChevronUp, Clock, MapPin } from "lucide-react";

import { useId } from "react";

import { AccountButton } from "@/components/Account";
import { useApp } from "@/store";
import { cn } from "@/lib/utils";
import banner from "@/assets/artist-banner.jpg";
import { EVENT } from "@/venue/model";

export function Banner() {
  const expanded = useApp((s) => s.posterExpanded);
  const setExpanded = useApp((s) => s.setPosterExpanded);
  const detailsId = useId();
  return (
    <>
      <header data-testid="compact-event-bar" className={cn("grid grid-cols-[minmax(0,1fr)_44px_44px] items-center gap-1 border-b bg-card px-3 py-2", expanded === null ? "lg:hidden" : expanded && "hidden")}>
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1">
            <h1 className="truncate font-display text-sm font-bold">{EVENT.artist}</h1>
            <span data-testid="demo-label" className="shrink-0 text-[10px] font-bold text-warning">{EVENT.demoLabel}</span>
          </div>
          <p data-testid="event-times" className="mt-1 text-[11px] font-semibold">Show {EVENT.startClock} · Ends ~{EVENT.endClock} IST</p>
        </div>
        <AccountButton />
        <button type="button" aria-label="Expand event poster" aria-expanded={false} aria-controls={detailsId} onClick={() => setExpanded(true)} className="grid size-11 place-items-center rounded-lg hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronDown className="size-5" aria-hidden />
        </button>
      </header>
    <header id={detailsId} data-testid="event-poster" className={cn("relative h-[164px] shrink-0 overflow-hidden border-b bg-card lg:h-[196px]", expanded === null ? "hidden lg:block" : !expanded && "hidden")}>
      <img
        src={banner}
        alt={`${EVENT.artist} singing on stage under mint and lavender lights`}
        className="absolute inset-y-0 left-0 h-full w-[32%] object-cover object-[38%_25%] lg:w-[36%]"
        fetchPriority="high"
        decoding="async"
      />
      <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 px-3 pt-2">
        <button type="button" aria-label="Collapse event poster" aria-expanded={true} aria-controls={detailsId} onClick={() => setExpanded(false)} className="flex min-h-11 items-center gap-1 rounded-xl bg-card/90 px-3 font-display text-base font-extrabold tracking-tight backdrop-blur-sm focus-visible:ring-2 focus-visible:ring-ring lg:text-lg">
          Mi<span className="text-primary">lo</span><ChevronUp className="size-4" aria-hidden />
        </button>
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            data-testid="demo-label"
            className="truncate rounded-md bg-warning/12 px-2 py-1 text-[11px] font-bold text-warning"
          >
            {EVENT.demoLabel}
          </span>
          <AccountButton />
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 pb-2 pl-[calc(32%+0.75rem)] pr-3 lg:pb-3 lg:pl-[calc(36%+1rem)]">
        <h1 className="truncate font-display text-lg font-bold leading-tight lg:text-2xl">{EVENT.artist}</h1>
        <p className="hidden truncate text-xs font-medium text-muted-foreground lg:block">{EVENT.tour}</p>
        <ul className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-semibold text-foreground/90 lg:mt-1.5 lg:text-xs">
          <li className="flex items-center gap-1">
            <CalendarDays className="size-3.5 text-primary" aria-hidden />
            {EVENT.dateLabel}
          </li>
          <li className="flex items-center gap-1">
            <Clock className="size-3.5 text-primary" aria-hidden />
            <span data-testid="event-times">
              Gates {EVENT.gatesClock.replace(" PM", "")} · Show {EVENT.startClock.replace(" PM", "")} · Ends ~{EVENT.endClock} IST
            </span>
          </li>
          <li className="flex items-center gap-1">
            <MapPin className="size-3.5 text-primary" aria-hidden />
            {EVENT.venue}<span className="hidden lg:inline">, {EVENT.city}</span>
          </li>
        </ul>
      </div>
    </header>
    </>
  );
}
