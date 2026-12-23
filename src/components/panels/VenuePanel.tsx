import { Accessibility, Eye, Footprints, Navigation, Ticket, TriangleAlert } from "lucide-react";
import { useMemo } from "react";

import { Disclosure, Heading, Pill, Surface } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useApp, useMySeat, usePicks, useRoute } from "@/store";
import { DEST_CATEGORIES, placeName, walkMinutes } from "@/venue/graph";
import {
  PICK_LABEL,
  POIS,
  POI_BY_ID,
  SECTIONS,
  SECTION_BY_ID,
  VIEW_BY_ID,
  formatINR,
  type PickKind,
  type ViewRating,
} from "@/venue/model";

const RATING: Record<ViewRating, { label: string; tone: "mint" | "warn" | "danger" }> = {
  clear: { label: "Clear view", tone: "mint" },
  partial: { label: "Partly blocked", tone: "warn" },
  obstructed: { label: "Obstructed", tone: "danger" },
};
const TIER_NAME = { floor: "Floor", lower: "Lower tier", upper: "Upper tier" } as const;

function Segmented() {
  const mode = useApp((s) => s.venueMode);
  const setMode = useApp((s) => s.setVenueMode);
  return (
    <div role="tablist" aria-label="Venue view" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
      {(["seats", "directions"] as const).map((m) => (
        <button
          key={m}
          role="tab"
          type="button"
          aria-selected={mode === m}
          onClick={() => setMode(m)}
          className={cn(
            "rounded-md py-1.5 text-sm font-semibold text-muted-foreground transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
            mode === m && "bg-card text-foreground shadow-sm",
          )}
        >
          {m === "seats" ? "Seats & views" : "Directions"}
        </button>
      ))}
    </div>
  );
}

function Seats() {
  const selectedId = useApp((s) => s.selectedId);
  const viewFrom = useApp((s) => s.viewFrom);
  const left = useApp((s) => (s.selectedId ? (s.remaining[s.selectedId] ?? 0) : 0));
  const select = useApp((s) => s.select);
  const setViewFrom = useApp((s) => s.setViewFrom);
  const setTab = useApp((s) => s.setTab);
  const goTo = useApp((s) => s.goTo);
  const picks = usePicks();
  const s = selectedId ? SECTION_BY_ID[selectedId] : undefined;
  const v = selectedId ? VIEW_BY_ID[selectedId] : undefined;

  return (
    <>
      <Surface>
        <Heading>Compare best picks</Heading>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(PICK_LABEL) as PickKind[]).map((k) => {
            const id = picks[k];
            const sec = id ? SECTION_BY_ID[id] : undefined;
            const view = id ? VIEW_BY_ID[id] : undefined;
            return (
              <button
                key={k}
                type="button"
                disabled={!sec}
                onClick={() => sec && select(sec.id)}
                aria-pressed={Boolean(sec && sec.id === selectedId)}
                className={cn(
                  "min-w-0 rounded-lg border bg-muted/50 p-2.5 text-left transition-colors hover:border-primary/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                  sec && sec.id === selectedId && "border-primary bg-primary/10",
                )}
              >
                <div className="text-[11px] font-medium text-muted-foreground">{PICK_LABEL[k]}</div>
                <div className="truncate font-display text-sm font-semibold">{sec ? sec.name : "None left"}</div>
                {sec && view && (
                  <div className="mt-0.5 flex items-center justify-between gap-1 text-xs">
                    <span className="font-semibold tabular-nums">{formatINR(sec.price)}</span>
                    <span
                      className={cn(
                        "flex items-center gap-1 font-medium",
                        view.rating === "clear" ? "text-primary" : "text-warning",
                      )}
                    >
                      {view.rating !== "clear" && <TriangleAlert className="size-3" aria-hidden />}
                      {RATING[view.rating].label}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </Surface>

      {s && v ? (
        <Surface className="border-primary/40">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-muted-foreground">{TIER_NAME[s.tier]}</p>
              <h2 className="truncate font-display text-lg font-semibold leading-tight">{s.name}</h2>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-display text-lg font-semibold tabular-nums">{formatINR(s.price)}</p>
              <p className={cn("text-xs font-semibold", left > 0 ? "text-muted-foreground" : "text-destructive")}>
                {left > 0 ? `${left} left` : "Sold out"}
              </p>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Pill tone={RATING[v.rating].tone}>{RATING[v.rating].label}</Pill>
            <Pill>{Math.round(v.distance)} m to stage</Pill>
            <Pill>Entry {POI_BY_ID[s.gate]?.name.split(" · ")[0]}</Pill>
            {s.accessible && (
              <Pill tone="lavender">
                <Accessibility className="size-3" aria-hidden /> Step-free
              </Pill>
            )}
          </div>
          {v.warning && (
            <p className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-warning/30 bg-warning/10 p-2 text-xs font-semibold text-warning">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {v.warning}.
            </p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setViewFrom(viewFrom === s.id ? null : s.id)}>
              <Eye /> {viewFrom === s.id ? "Back to venue" : "View from here"}
            </Button>
            <Button onClick={() => setTab("tickets")} disabled={left <= 0}>
              <Ticket /> Book tickets
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 w-full text-muted-foreground"
            onClick={() => goTo(null, { type: "place", id: s.id })}
          >
            <Navigation /> Directions to this section
          </Button>
        </Surface>
      ) : (
        <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
          Tap a section on the map, or pick one above, to see its price, view and any obstruction.
        </p>
      )}
    </>
  );
}

function Directions() {
  const startId = useApp((s) => s.startId);
  const dest = useApp((s) => s.dest);
  const stepFree = useApp((s) => s.stepFree);
  const activeStep = useApp((s) => s.activeStep);
  const selectedId = useApp((s) => s.selectedId);
  const setStart = useApp((s) => s.setStart);
  const setDest = useApp((s) => s.setDest);
  const setStepFree = useApp((s) => s.setStepFree);
  const setActiveStep = useApp((s) => s.setActiveStep);
  const mySeat = useMySeat();
  const route = useRoute();

  const mine = useMemo(() => {
    const out: { id: string; label: string }[] = [];
    const seat = mySeat ? SECTION_BY_ID[mySeat] : undefined;
    if (seat) {
      out.push({ id: seat.id, label: `My seat · ${seat.name}` });
      out.push({ id: seat.gate, label: `My assigned entry · ${POI_BY_ID[seat.gate]?.name ?? seat.gate}` });
    }
    const sel = selectedId ? SECTION_BY_ID[selectedId] : undefined;
    if (sel && sel.id !== seat?.id) out.push({ id: sel.id, label: `Selected · ${sel.name}` });
    return out;
  }, [mySeat, selectedId]);
  const mineIds = new Set(mine.map((m) => m.id));
  const gates = POIS.filter((p) => p.kind === "gate" && !mineIds.has(p.id));
  const outside = POIS.filter((p) => p.zone === "outside");
  const inside = POIS.filter((p) => p.zone === "concourse");
  const sections = SECTIONS.filter((s) => !mineIds.has(s.id));
  const menu = route?.ok ? POI_BY_ID[route.destId]?.menu : undefined;
  const destPoi = route?.ok ? POI_BY_ID[route.destId] : undefined;

  const placeOptions = (
    <>
      {mine.length > 0 && (
        <SelectGroup>
          <SelectLabel>Mine</SelectLabel>
          {mine.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {m.label}
            </SelectItem>
          ))}
        </SelectGroup>
      )}
      <SelectGroup>
        <SelectLabel>Gates</SelectLabel>
        {gates.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectGroup>
      <SelectGroup>
        <SelectLabel>Outside · transit, parking, pickup</SelectLabel>
        {outside.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectGroup>
      <SelectGroup>
        <SelectLabel>Inside · concourse</SelectLabel>
        {inside.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectGroup>
      <SelectGroup>
        <SelectLabel>Sections</SelectLabel>
        {sections.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.name}
          </SelectItem>
        ))}
      </SelectGroup>
    </>
  );

  return (
    <>
      <Surface>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="route-start" className="text-xs text-muted-foreground">
              Start from
            </Label>
            <Select value={startId} onValueChange={setStart}>
              <SelectTrigger id="route-start" aria-label="Start from">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-72">{placeOptions}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Go to nearest</span>
            <div className="flex flex-wrap gap-1.5">
              {DEST_CATEGORIES.map((c) => {
                const on = dest?.type === "cat" && dest.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setDest(on ? null : { type: "cat", id: c.id })}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors hover:border-primary/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "border-primary/50 bg-accent text-primary" : "bg-card",
                    )}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="route-dest" className="text-xs text-muted-foreground">
              Or a specific place or section
            </Label>
            <Select
              value={dest?.type === "place" ? dest.id : ""}
              onValueChange={(id) => setDest({ type: "place", id })}
            >
              <SelectTrigger id="route-dest" aria-label="Destination">
                <SelectValue placeholder="Choose a place" />
              </SelectTrigger>
              <SelectContent className="max-h-72">{placeOptions}</SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2">
            <Label htmlFor="step-free" className="flex items-center gap-2 text-sm font-semibold">
              <Accessibility className="size-4 text-lavender" aria-hidden /> Step-free route
            </Label>
            <Switch id="step-free" checked={stepFree} onCheckedChange={setStepFree} />
          </div>
        </div>
      </Surface>

      {!route && (
        <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
          Choose where you want to go. The route is drawn on the map and listed here step by step.
        </p>
      )}
      {route && !route.ok && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm font-medium text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {route.reason}
        </p>
      )}
      {route?.ok && (
        <Surface className="border-primary/40">
          <p className="text-[11px] font-medium text-muted-foreground">{placeName(route.startId)} to</p>
          <h2 className="font-display text-base font-semibold leading-tight">{placeName(route.destId)}</h2>
          <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="route-summary">
            <Pill tone="mint">
              <Footprints className="size-3" aria-hidden /> {Math.round(route.meters)} m · {walkMinutes(route.seconds)} min
            </Pill>
            <Pill tone={route.hasStairs ? "warn" : "lavender"}>{route.hasStairs ? "Includes stairs" : "Step-free"}</Pill>
          </div>
          {destPoi?.note && <p className="mt-2 text-xs text-muted-foreground">{destPoi.note}</p>}
          <ol className="mt-3 grid gap-1" aria-label="Route steps">
            {route.steps.map((st, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => setActiveStep(activeStep === i ? null : i)}
                  aria-pressed={activeStep === i}
                  className={cn(
                    "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 rounded-lg border border-transparent px-2 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                    activeStep === i && "border-primary/50 bg-primary/10",
                  )}
                >
                  <span className="grid size-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold leading-snug">{st.text}</span>
                    {st.landmark && <span className="block text-xs text-muted-foreground">{st.landmark}</span>}
                  </span>
                  <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                    {Math.round(st.meters)} m
                    <br />
                    {walkMinutes(st.seconds)} min
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-1 text-[11px] text-muted-foreground">Tap a step to highlight it on the map.</p>
          {menu && (
            <div className="mt-2 border-t pt-2">
              <Disclosure title="Menu and prices" defaultOpen>
                <ul className="grid gap-1">
                  {menu.map((m) => (
                    <li key={m.item} className="flex justify-between gap-2 text-sm">
                      <span className="text-foreground">{m.item}</span>
                      <span className="font-semibold tabular-nums text-foreground">{formatINR(m.price)}</span>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            </div>
          )}
        </Surface>
      )}
    </>
  );
}

export function VenuePanel() {
  const mode = useApp((s) => s.venueMode);
  return (
    <div className="grid gap-3">
      <Segmented />
      {mode === "seats" ? <Seats /> : <Directions />}
    </div>
  );
}
