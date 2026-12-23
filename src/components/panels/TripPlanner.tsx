import { Bike, Bus, CarFront, CarTaxiFront, LocateFixed, Minus, Navigation, Plus, TrainFront, TrainTrack, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { Disclosure, Heading, SimTag, Surface } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { AREAS, MANUAL_AREA, MODES, MODE_BY_ID, SHOW, TICKET_PICKUP_MIN, nearestArea, type Mode, type TimedStep, type Traffic } from "@/sim/journey";
import { useApp } from "@/store";
import { clockIST, homeLabel, useTrip } from "@/trip";

const ICON: Record<Mode, LucideIcon> = { local: TrainTrack, cab: CarTaxiFront, metro: TrainFront, bus: Bus, car: CarFront, bike: Bike };
const chip = (on: boolean) =>
  cn(
    "rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors hover:border-primary/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
    on ? "border-primary/50 bg-accent text-primary" : "bg-card",
  );

export function Stepper({ label, value, unit, step, min, max, onChange }: { label: string; value: number; unit: string; step: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <div className="flex items-center gap-1.5">
        <Button variant="secondary" size="icon-sm" aria-label={`Less: ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
          <Minus />
        </Button>
        <span className="w-16 text-center text-sm font-semibold tabular-nums text-foreground">
          {value} {unit}
        </span>
        <Button variant="secondary" size="icon-sm" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
          <Plus />
        </Button>
      </div>
    </div>
  );
}

export function Timeline({ steps }: { steps: TimedStep[] }) {
  return (
    <ol className="grid gap-1 text-sm">
      {steps.map((s, i) => (
        <li key={i} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
          <span className="font-semibold tabular-nums text-foreground">{clockIST(s.t)}</span>
          <span className="text-muted-foreground">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

export function TripPlanner() {
  const trip = useTrip();
  const { input } = trip;
  const setTrip = useApp((s) => s.setTrip);
  const setTripMode = useApp((s) => s.setTripMode);
  const stepFree = useApp((s) => s.stepFree);
  const setStepFree = useApp((s) => s.setStepFree);
  const goTo = useApp((s) => s.goTo);
  const [geo, setGeo] = useState<string | null>(null);

  const locate = () => {
    if (!("geolocation" in navigator)) {
      setGeo("Location isn't available here. Pick an area or enter minutes.");
      return;
    }
    setGeo("Finding the nearest sample area…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Only the matched sample area is kept; the coordinates are discarded here.
        const near = nearestArea(pos.coords.latitude, pos.coords.longitude);
        if (near) {
          setTrip({ areaId: near.id });
          setGeo(`Nearest sample area: ${AREAS.find((a) => a.id === near.id)?.name}. Your location was not saved.`);
        } else {
          setTrip({ areaId: MANUAL_AREA });
          setGeo("You're outside the demo's sample areas. Enter your travel minutes instead.");
        }
      },
      () => setGeo("Couldn't get your location. Pick an area or enter minutes."),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600_000 },
    );
  };

  return (
    <Surface className="border-primary/40">
      <Heading aside={<SimTag />}>When to leave</Heading>
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Starting from</span>
          <div className="flex flex-wrap gap-1.5">
            {AREAS.map((a) => (
              <button key={a.id} type="button" aria-pressed={input.areaId === a.id} className={chip(input.areaId === a.id)} onClick={() => setTrip({ areaId: a.id })}>
                {a.name}
              </button>
            ))}
            <button type="button" aria-pressed={input.areaId === MANUAL_AREA} className={chip(input.areaId === MANUAL_AREA)} onClick={() => setTrip({ areaId: MANUAL_AREA })}>
              Other
            </button>
          </div>
          {input.areaId === MANUAL_AREA && (
            <div className="flex items-center gap-2">
              <Label htmlFor="manual-min" className="text-sm">Travel minutes, one way</Label>
              <Input
                id="manual-min"
                type="number"
                inputMode="numeric"
                min={5}
                max={300}
                className="h-8 w-20"
                value={input.manualMin}
                onChange={(e) => setTrip({ manualMin: Math.min(300, Math.max(5, Math.round(Number(e.target.value) || 5))) })}
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={locate}>
              <LocateFixed /> Use my location (optional)
            </Button>
            {geo && <span role="status" data-testid="geo-status" className="text-xs text-muted-foreground">{geo}</span>}
          </div>
        </div>

        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Travelling by</span>
          <div className="grid grid-cols-3 gap-1.5">
            {MODES.map((m) => {
              const Icon = ICON[m.id];
              const on = input.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setTripMode(m.id)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg border px-1.5 py-2 text-xs font-semibold transition-colors hover:border-primary/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                    on ? "border-primary/50 bg-accent text-primary" : "bg-card",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden /> {m.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{MODE_BY_ID[input.mode].note} Arrives at {trip.dropName}.</p>
        </div>

        <div className="rounded-lg bg-muted/60 p-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Leave by</p>
          <p data-testid="leave-by" className="font-display text-2xl font-semibold leading-tight text-primary">{clockIST(trip.out.leaveBy)} IST</p>
          <p className="mb-2 text-xs text-muted-foreground">
            To be in {trip.seatName} by {clockIST(trip.out.seatedBy)}, {SHOW.earlyMin} min before the show. Gates open {clockIST(SHOW.gatesMin)}.
          </p>
          <Timeline steps={trip.out.steps} />
        </div>

        <div className="rounded-lg bg-muted/60 p-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Home about</p>
          <p data-testid="home-by" className="font-display text-lg font-semibold leading-tight">{homeLabel(trip)}</p>
          {trip.back.warnings.map((w) => (
            <p key={w.text} role="alert" data-testid="return-warning" className={cn("my-1.5 flex items-start gap-1.5 rounded-md border p-2 text-xs font-semibold", w.level === "missed" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-warning/30 bg-warning/10 text-warning")}>
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {w.text}
            </p>
          ))}
          <div className="mt-2">
            <Timeline steps={trip.back.steps} />
          </div>
          <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={() => goTo(trip.seatId ?? trip.gateId, { type: "place", id: trip.dropId })}>
            <Navigation /> Show exit route on the map
          </Button>
        </div>
        {!trip.stepFreeOk && <p className="text-xs font-semibold text-warning">No fully step-free walk for this plan — times use the standard route.</p>}

        <div className="border-t pt-1.5">
          <Disclosure title="Adjust security, traffic, pickup and more">
            <div className="grid gap-2.5 pt-1">
              <Stepper label="Security check" value={input.securityMin} unit="min" step={5} min={5} max={60} onChange={(v) => setTrip({ securityMin: v })} />
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-foreground">Traffic</span>
                <div className="flex gap-1">
                  {(["light", "normal", "heavy"] as Traffic[]).map((t) => (
                    <button key={t} type="button" aria-pressed={input.traffic === t} className={chip(input.traffic === t)} onClick={() => setTrip({ traffic: t })}>
                      {t[0]?.toUpperCase()}{t.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="ticket-pickup" className="text-sm font-medium text-foreground">Collect tickets at Gate 1 box office (+{TICKET_PICKUP_MIN} min)</Label>
                <Switch id="ticket-pickup" checked={input.ticketPickup} onCheckedChange={(v) => setTrip({ ticketPickup: v })} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="trip-step-free" className="text-sm font-medium text-foreground">Step-free walking</Label>
                <Switch id="trip-step-free" checked={stepFree} onCheckedChange={setStepFree} />
              </div>
              <Stepper label="Show overrun" value={input.overrunMin} unit="min" step={15} min={0} max={120} onChange={(v) => setTrip({ overrunMin: v })} />
              <p className="text-xs">Sample areas, travel times and timetables are made up for this demo. Traffic slows road travel only. Parking and walking time come from the venue map.</p>
            </div>
          </Disclosure>
        </div>
      </div>
    </Surface>
  );
}
