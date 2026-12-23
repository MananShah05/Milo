import { Link, createFileRoute } from "@tanstack/react-router";
import { ChevronUp, Compass, Maximize2, Minimize2, ClipboardList, Map as MapIcon, Ticket, TrainFront, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { AccountDialog } from "@/components/Account";
import { Banner } from "@/components/Banner";
import { MapStage } from "@/components/MapStage";
import { PlanPanel } from "@/components/panels/PlanPanel";
import { TicketsPanel } from "@/components/panels/TicketsPanel";
import { TravelPanel } from "@/components/panels/TravelPanel";
import { VenuePanel } from "@/components/panels/VenuePanel";
import { CONCERT_ID } from "@/catalog/data";
import { useLoad } from "@/community/api";
import { partyFrom, partySearch, type PartySearch } from "@/community/party";
import { cn } from "@/lib/utils";
import { useConcertSim } from "@/hooks/useConcertSim";
import { useApp, type Tab } from "@/store";

const DESCRIPTION =
  "Explore the arena in 3D, check your view, book demo tickets, get directions and plan the trip home for a simulated night show.";

// The original concert experience. Discover (/) is the home screen and links here.
export const Route = createFileRoute("/concert")({
  ssr: false,
  // A "Sit together" group from a plan: the plan id and head count only; the plan decides whether it counts.
  validateSearch: (s: Record<string, unknown>): PartySearch => partySearch(s),
  head: () => ({
    meta: [
      { title: "Aarohi Sen live — 3D venue map, tickets and travel | Milo" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Aarohi Sen live — 3D venue map, tickets and travel | Milo" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "venue", label: "Venue", icon: MapIcon },
  { id: "tickets", label: "Tickets", icon: Ticket },
  { id: "travel", label: "Travel", icon: TrainFront },
  { id: "plan", label: "My plan", icon: ClipboardList },
];

function Tabs({ className, compact, onSelect }: { className?: string; compact?: boolean; onSelect?: (tab: Tab) => void }) {
  const tab = useApp((s) => s.tab);
  const setTab = useApp((s) => s.setTab);
  return (
    <nav aria-label="Main" className={cn("grid grid-cols-5", className)}>
      <Link
        to="/"
        aria-label="Back to Discover"
        className={cn(
          "flex items-center justify-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          compact ? "flex-col py-2 text-[11px] font-semibold" : "border-b-2 border-transparent py-3 text-[13px] font-semibold",
        )}
      >
        <Compass className={compact ? "size-5" : "size-4"} aria-hidden />
        Discover
      </Link>
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-current={tab === t.id ? "page" : undefined}
          onClick={() => { setTab(t.id); onSelect?.(t.id); }}
          className={cn(
            "flex items-center justify-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            compact ? "flex-col py-2 text-[11px] font-semibold" : "border-b-2 border-transparent py-3 text-[13px] font-semibold",
            tab === t.id && (compact ? "text-primary" : "border-primary text-primary"),
          )}
        >
          <t.icon className={compact ? "size-5" : "size-4"} aria-hidden />
          {t.label}
        </button>
      ))}
    </nav>
  );
}

function Index() {
  const ready = useApp((s) => s.ready);
  const tab = useApp((s) => s.tab);
  const sheetOpen = useApp((s) => s.sheetOpen);
  const setSheetOpen = useApp((s) => s.setSheetOpen);
  const venueMode = useApp((s) => s.venueMode);
  const scroller = useRef<HTMLDivElement>(null);
  const [fullMap, setFullMap] = useState(false);

  useEffect(() => {
    setFullMap(false);
  }, [tab]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [tab, venueMode]);

  useConcertSim();

  // Arriving with a group from a plan opens Tickets once, with the group's size ready; the map stays one tap away.
  const search = Route.useSearch();
  const setTab = useApp((s) => s.setTab);
  const group = useLoad("plan", search.plan && search.party ? { id: search.plan } : null, search.plan ?? "");
  const party = useMemo(() => partyFrom(group.data?.plan, CONCERT_ID, search), [group.data, search]);
  const partyKey = party ? `${party.key}|${party.n}` : null;
  useEffect(() => {
    if (!partyKey) return;
    setTab("tickets");
    setSheetOpen(true);
  }, [partyKey, setTab, setSheetOpen]);

  return (
    <div className="atlas-app flex h-dvh min-w-0 flex-col overflow-hidden bg-background text-foreground lg:flex-row">
      <div className={cn("shrink-0 pt-[env(safe-area-inset-top)] lg:hidden", fullMap && "hidden")}>
        <Banner />
      </div>
      <main className={cn("arena relative min-h-0 min-w-0 flex-1 overflow-hidden lg:m-3 lg:rounded-2xl", sheetOpen && !fullMap && "hidden lg:block")} aria-label="Venue map">
        {ready && <MapStage />}
        <button type="button" aria-label={fullMap ? "Exit full map" : "Full map"}
          onClick={() => { setFullMap(!fullMap); setSheetOpen(false); }}
          className="absolute left-2 top-[max(0.5rem,env(safe-area-inset-top))] z-30 flex min-h-11 items-center gap-2 rounded-xl border bg-card/95 px-3 text-sm font-semibold shadow-float lg:hidden">
          {fullMap ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          {fullMap ? "Exit full map" : "Full map"}
        </button>
        {fullMap && <span className="absolute left-2 top-[calc(max(0.5rem,env(safe-area-inset-top))+3.25rem)] z-30 rounded-full bg-background/90 px-2 py-1 text-[11px] font-bold text-warning lg:hidden">Demo event • simulated data</span>}
      </main>
      <aside
        aria-label="Details"
        className={cn(
          "flex min-h-0 shrink-0 flex-col border-t bg-background transition-[height] duration-200 lg:h-full lg:w-[440px] lg:rounded-none lg:border-l lg:border-t-0",
          fullMap ? "h-auto" : sheetOpen ? "flex-1" : "h-[42dvh]",
        )}
      >
        <div className="hidden lg:block">
          <Banner />
        </div>
        <Tabs className="hidden border-b lg:grid" />
        <button
          type="button"
          onClick={() => { if (fullMap) { setFullMap(false); setSheetOpen(true); } else setSheetOpen(!sheetOpen); }}
          aria-expanded={sheetOpen && !fullMap}
          aria-label={fullMap ? "Show details" : sheetOpen ? "Show more map" : "Show more details"}
          className="flex shrink-0 items-center justify-center min-h-11 gap-1 py-2 text-xs font-semibold text-muted-foreground lg:hidden"
        >
          <ChevronUp className={cn("size-4 transition-transform", sheetOpen && "rotate-180")} aria-hidden />
          {fullMap ? "Show details" : sheetOpen ? "More map" : "More details"}
        </button>
        <div ref={scroller} className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6 lg:pt-3", fullMap && "hidden lg:block")} data-testid="panel">
          {ready &&
            (tab === "venue" ? <VenuePanel /> : tab === "tickets" ? <TicketsPanel party={party} /> : tab === "travel" ? <TravelPanel /> : <PlanPanel />)}
        </div>
        <Tabs compact onSelect={(next) => { setFullMap(false); setSheetOpen(next !== "venue"); }} className="min-h-[60px] shrink-0 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden" />
      </aside>
      <AccountDialog />
    </div>
  );
}
