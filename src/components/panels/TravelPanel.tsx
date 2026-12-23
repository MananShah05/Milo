import { Bike, Bus, CarFront, CarTaxiFront, Check, Navigation, TrainFront, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { Heading, Pill, SimTag, Surface } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { TripPlanner } from "./TripPlanner";
import { formatISTSeconds } from "@/sim/sales";
import { LOTS, TRANSIT, alternativeFor, minutesToClock, type Lot } from "@/sim/travel";
import { useApp, useMySeat } from "@/store";
import { findRoute, walkMinutes, type RouteResult } from "@/venue/graph";
import { POIS, POI_BY_ID, SECTION_BY_ID, formatINR } from "@/venue/model";

/** Walk from the seat (or Gate 1) to a place, and the gate that walk leaves through. */
export function walkTo(origin: string, poiId: string, stepFree: boolean) {
  const route: RouteResult = findRoute(origin, poiId, stepFree);
  if (!route.ok) return { route, gate: null, minutes: null, fromGate: null };
  const gateStep = route.steps.find((s) => s.kind === "gate");
  const gate = gateStep ? (POIS.find((p) => p.name === gateStep.via) ?? null) : null;
  const gateRoute = gate ? findRoute(gate.id, poiId, stepFree) : null;
  return {
    route,
    gate,
    minutes: walkMinutes(route.seconds),
    fromGate: gateRoute?.ok ? { minutes: walkMinutes(gateRoute.seconds), meters: Math.round(gateRoute.meters) } : null,
  };
}

function Option({
  id,
  icon,
  title,
  badge,
  children,
  full,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  badge?: ReactNode;
  children: ReactNode;
  full?: boolean;
}) {
  const chosen = useApp((s) => s.travelId === id);
  const setTravel = useApp((s) => s.setTravel);
  const goTo = useApp((s) => s.goTo);
  const mySeat = useMySeat();
  return (
    <div data-testid={`travel-${id}`} className={cn("rounded-lg border bg-muted/40 p-2.5", chosen && "border-primary bg-primary/10")}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2">
        <span className="grid size-8 place-items-center rounded-lg bg-secondary text-lavender [&_svg]:size-4">{icon}</span>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold">{title}</h3>
          <div className="grid gap-0.5 text-xs text-muted-foreground">{children}</div>
        </div>
        {badge}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button size="sm" variant={chosen ? "default" : "secondary"} disabled={full && !chosen} onClick={() => setTravel(chosen ? null : id)}>
          {chosen ? (
            <>
              <Check /> In my plan
            </>
          ) : (
            "Add to my plan"
          )}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => goTo(mySeat ?? "G1", { type: "place", id })}>
          <Navigation /> Route back
        </Button>
      </div>
    </div>
  );
}

function LotCard({ lot, origin }: { lot: Lot; origin: string }) {
  const free = useApp((s) => s.parking[lot.id] ?? 0);
  const parking = useApp((s) => s.parking);
  const stepFree = useApp((s) => s.stepFree);
  const setTravel = useApp((s) => s.setTravel);
  const w = walkTo(origin, lot.poiId, stepFree);
  const full = free <= 0;
  const alt = full ? alternativeFor(lot.id, parking) : null;
  return (
    <Option
      id={lot.id}
      full={full}
      icon={lot.type === "car" ? <CarFront /> : <Bike />}
      title={lot.name}
      badge={
        <Pill tone={full ? "danger" : free < 20 ? "warn" : "mint"}>
          <span data-testid={`free-${lot.id}`}>{full ? "Full" : `${free} free`}</span>
        </Pill>
      }
    >
      <span>
        {formatINR(lot.price)} flat · {lot.capacity} spaces · closes {lot.closes}
      </span>
      <span>
        {w.fromGate ? `${w.fromGate.minutes} min walk from ${lot.gate}` : `Via ${lot.gate}`}
        {w.minutes ? ` · ${w.minutes} min from ${origin === "G1" ? "Gate 1" : "your seat"}` : ""}
      </span>
      {alt && (
        <button type="button" onClick={() => setTravel(alt.id)} className="mt-0.5 flex items-start gap-1 text-left font-semibold text-warning hover:underline">
          <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden /> Full — {alt.text}. Tap to switch.
        </button>
      )}
    </Option>
  );
}

export function TravelPanel() {
  const mySeat = useMySeat();
  const stepFree = useApp((s) => s.stepFree);
  const now = useApp((s) => s.now);
  const origin = mySeat ?? "G1";
  const seat = mySeat ? SECTION_BY_ID[mySeat] : undefined;
  const pickup = walkTo(origin, "PU", stepFree);

  return (
    <div className="grid gap-3">
      <TripPlanner />
      <h2 className="px-1 pt-1 font-display text-sm font-semibold">Compare options at the arena</h2>
      <p className="text-xs text-muted-foreground">
        Routes back start from {seat ? <strong className="text-foreground">{seat.name}</strong> : <strong className="text-foreground">Gate 1</strong>}
        {seat ? "" : " until you book a seat"}. Show ends about 10:45 PM IST.
      </p>

      <Surface>
        <Heading aside={<SimTag />}>Public transit</Heading>
        <div className="grid gap-2">
          {TRANSIT.map((t) => {
            const w = walkTo(origin, t.poiId, stepFree);
            const leaveBy = w.minutes ? minutesToClock(t.lastDepartureMin - w.minutes - 10) : null;
            return (
              <Option
                key={t.id}
                id={t.id}
                icon={t.mode === "metro" ? <TrainFront /> : <Bus />}
                title={t.name}
                badge={t.recommended ? <Pill tone="mint">Recommended</Pill> : undefined}
              >
                <span>{t.line}</span>
                <span>
                  <strong className="text-foreground">Last departure {t.lastDeparture}</strong> · {t.frequency.toLowerCase()} · {t.fare}
                </span>
                <span>
                  {w.fromGate && w.gate ? `${w.fromGate.minutes} min walk (${w.fromGate.meters} m) from ${w.gate.name.split(" · ")[0]}` : "Walk not available step-free"}
                  {w.minutes ? ` · ${w.minutes} min from ${seat ? "your seat" : "Gate 1"}` : ""}
                </span>
                {leaveBy && <span className="font-semibold text-warning">Leave by {leaveBy} to make the last one</span>}
              </Option>
            );
          })}
        </div>
      </Surface>

      <Surface>
        <Heading aside={<span className="text-[11px] text-muted-foreground tabular-nums">Updated {now ? formatISTSeconds(now) : "—"}</span>}>
          Car parking
        </Heading>
        <div className="grid gap-2">
          {LOTS.filter((l) => l.type === "car").map((l) => (
            <LotCard key={l.id} lot={l} origin={origin} />
          ))}
        </div>
      </Surface>

      <Surface>
        <Heading aside={<SimTag />}>Bike parking</Heading>
        <div className="grid gap-2">
          {LOTS.filter((l) => l.type === "bike").map((l) => (
            <LotCard key={l.id} lot={l} origin={origin} />
          ))}
        </div>
      </Surface>

      <Surface>
        <Heading>Cab or auto</Heading>
        <Option id="PU" icon={<CarTaxiFront />} title={POI_BY_ID["PU"]?.name ?? "Pickup zone"}>
          <span>Only pickup point for cabs and autos. Expect a 20–30 min wait after the show.</span>
          <span>{pickup.fromGate && pickup.gate ? `${pickup.fromGate.minutes} min walk from ${pickup.gate.name.split(" · ")[0]}` : ""}</span>
        </Option>
      </Surface>
    </div>
  );
}
