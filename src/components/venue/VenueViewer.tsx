// The venue view opened from an event or screening: 3D or flat map, zones to choose, the view from a zone,
// and walking routes to gates, exits and amenities. The layout is illustrative and says so.
import { Box, Eye, Map as MapIcon, Minus, Plus, RotateCcw } from "lucide-react";
import { Component, Suspense, lazy, useMemo, useState, type ReactNode } from "react";

import { inr } from "@/catalog/data";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { LayoutMap2D } from "@/components/venue/LayoutMap2D";
import { cn } from "@/lib/utils";
import { SPOT_LABEL, nearestSpot, routeBetween, type Layout, type SpotKind } from "@/venue/layouts";

const Scene = lazy(() => import("@/components/venue/LayoutScene3D"));

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}
class Guard extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onFail();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export interface VenueViewerProps {
  open: boolean;
  onClose: () => void;
  layout: Layout;
  /** Event or film title. */
  title: string;
  /** Place, date and time this view is for. */
  context: string;
  selected: string | null;
  onSelect: (zoneId: string) => void;
  /** Label of the button that takes the chosen zone back to booking, when zones are ticket types. */
  chooseLabel?: string;
  seats?: { chosen: string[]; sold: Set<string> } | null;
}
const DESTS: SpotKind[] = ["washroom", "accessible", "food", "water", "firstaid", "help", "exit"];
const tool = "grid size-11 place-items-center rounded-lg border border-border bg-card/90 text-foreground backdrop-blur-sm hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";
const chip = (on: boolean) => cn("min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", on ? "border-primary/50 bg-accent text-primary" : "bg-card hover:bg-accent");

function Body({ layout, title, context, selected, onSelect, chooseLabel, seats, onClose }: Omit<VenueViewerProps, "open">) {
  const [webgl, setWebgl] = useState(hasWebGL);
  const [flat, setFlat] = useState(false);
  const [viewFrom, setViewFrom] = useState<string | null>(null);
  const [cmd, setCmd] = useState<{ type: "in" | "out" | "reset"; n: number }>({ type: "reset", n: 0 });
  const gates = useMemo(() => layout.spots.filter((s) => s.kind === "gate"), [layout]);
  const [gateId, setGateId] = useState(gates[0]?.id ?? "");
  const [dest, setDest] = useState<"zone" | SpotKind | null>(null);
  const zone = layout.zones.find((z) => z.id === selected) ?? null;
  const gate = gates.find((g) => g.id === gateId) ?? gates[0];
  const is3d = webgl && !flat;

  const route = useMemo(() => {
    if (!dest || !gate) return null;
    if (dest === "zone") return zone ? { to: zone.name, from: gate.name, r: routeBetween(layout, gate.node, zone.node) } : null;
    const hit = nearestSpot(layout, zone?.node ?? gate.node, dest);
    return hit ? { to: hit.spot.name, from: zone?.name ?? gate.name, r: hit.route } : null;
  }, [dest, gate, zone, layout]);
  const points = route?.r?.points ?? null;
  const pick = (id: string) => {
    onSelect(id);
    if (viewFrom) setViewFrom(id);
  };

  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_minmax(0,1fr)]">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b px-4 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] lg:col-span-2">
        <div className="min-w-0">
          <DialogTitle className="truncate font-display text-base font-bold">{title} · venue view</DialogTitle>
          <DialogDescription className="truncate text-xs text-muted-foreground">{context}</DialogDescription>
        </div>
        <Button data-testid="venue-back" variant="outline" className="min-h-11" onClick={onClose}>Back to booking</Button>
      </header>
      <div className="min-h-0 overflow-y-auto lg:contents">
        <div className="arena relative h-[46dvh] min-h-[260px] bg-background lg:h-auto lg:min-h-0">
          {is3d ? (
            <Guard onFail={() => setWebgl(false)}>
              <Suspense fallback={<p className="grid size-full place-items-center text-sm text-muted-foreground">Loading 3D view…</p>}>
                <Scene layout={layout} selected={selected} onSelect={pick} viewFrom={viewFrom} route={points} cmd={cmd} seats={seats ?? null} />
              </Suspense>
            </Guard>
          ) : (
            <LayoutMap2D layout={layout} selected={selected} onSelect={pick} route={points} seats={seats ?? null} />
          )}
          <p data-testid="illustrative-label" className="pointer-events-none absolute left-2 top-2 rounded-md bg-warning/90 px-2 py-1 text-[11px] font-semibold text-background">{layout.title} • illustrative, not to scale</p>
          <div className="absolute bottom-2 left-2 flex gap-2">
            <button type="button" className={cn(tool, "w-auto gap-1.5 px-3 text-sm font-semibold", "flex items-center")} disabled={!webgl} aria-label={is3d ? "Switch to flat map" : webgl ? "Switch to 3D view" : "3D isn't available on this device"} onClick={() => { setFlat(is3d); setViewFrom(null); }}>
              {is3d ? <MapIcon className="size-4" aria-hidden /> : <Box className="size-4" aria-hidden />}{is3d ? "2D" : "3D"}
            </button>
            {is3d && zone && (
              <button type="button" data-testid="view-from" className={cn(tool, "flex w-auto items-center gap-1.5 px-3 text-sm font-semibold")} aria-pressed={viewFrom !== null} onClick={() => setViewFrom(viewFrom ? null : zone.id)}>
                <Eye className="size-4" aria-hidden />{viewFrom ? "Back to overview" : "View from here"}
              </button>
            )}
          </div>
          {is3d && !viewFrom && (
            <div className="absolute right-2 top-11 flex flex-col gap-2 lg:bottom-2 lg:top-auto lg:flex-row">
              <button type="button" className={tool} aria-label="Zoom in" onClick={() => setCmd((c) => ({ type: "in", n: c.n + 1 }))}><Plus className="size-5" aria-hidden /></button>
              <button type="button" className={tool} aria-label="Zoom out" onClick={() => setCmd((c) => ({ type: "out", n: c.n + 1 }))}><Minus className="size-5" aria-hidden /></button>
              <button type="button" className={tool} aria-label="Reset view" onClick={() => setCmd((c) => ({ type: "reset", n: c.n + 1 }))}><RotateCcw className="size-5" aria-hidden /></button>
            </div>
          )}
          {!webgl && <p className="absolute right-2 top-2 rounded-md bg-card/90 px-2 py-1 text-[11px] font-medium">3D isn't available here, so this is the flat map.</p>}
        </div>

        <div className="grid content-start gap-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:min-h-0 lg:overflow-y-auto lg:border-l">
          <p className="text-xs text-muted-foreground">{is3d ? "Drag to rotate, pinch or scroll to zoom, two fingers to move." : "Tap a zone on the map or in the list."} This layout is a demo illustration of a fictional venue: follow the signs and staff on site, not this map.</p>
          <section>
            <h3 className="mb-1.5 text-sm font-semibold">{layout.zonesAreTiers ? "Zones and ticket types" : "Zones"}</h3>
            <ul className="grid gap-2" role="radiogroup" aria-label="Zone">
              {layout.zones.map((z) => (
                <li key={z.id}>
                  <button type="button" role="radio" aria-checked={z.id === selected} onClick={() => pick(z.id)} className={cn("grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border px-3 py-2 text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", z.id === selected ? "border-primary/50 bg-accent" : "bg-card hover:bg-accent")}>
                    <span className="min-w-0"><span className="block text-sm font-semibold">{z.name}</span>{z.note && <span className="block text-xs text-muted-foreground">{z.note}</span>}</span>
                    <span className="text-sm font-bold tabular-nums">{z.soldOut ? <span className="text-xs font-semibold text-destructive">Sold out</span> : z.price === null ? "" : z.price === 0 ? "Free" : inr(z.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {seats && <p className="mt-1.5 text-xs text-muted-foreground">{seats.chosen.length ? `Your seats ${seats.chosen.join(", ")} are highlighted.` : "Choose seats on the booking screen; they show here in green."} Dark seats are taken (simulated).</p>}
            {chooseLabel && zone && !zone.soldOut && <Button data-testid="venue-choose" className="mt-2 min-h-12 w-full text-base font-bold" onClick={onClose}>{chooseLabel.replace("{zone}", zone.name)}</Button>}
          </section>
          <section>
            <h3 className="mb-1.5 text-sm font-semibold">Find the way</h3>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              <button type="button" aria-pressed={dest === "zone"} disabled={!zone} className={cn(chip(dest === "zone"), "disabled:opacity-45")} onClick={() => setDest(dest === "zone" ? null : "zone")}>{zone ? `To ${zone.name}` : "To my zone"}</button>
              {DESTS.map((k) => <button key={k} type="button" aria-pressed={dest === k} className={chip(dest === k)} onClick={() => setDest(dest === k ? null : k)}>{SPOT_LABEL[k]}</button>)}
            </div>
            {gates.length > 1 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">Coming in by</span>
                {gates.map((g) => <button key={g.id} type="button" aria-pressed={g.id === gate?.id} className={chip(g.id === gate?.id)} onClick={() => setGateId(g.id)}>{g.name}</button>)}
              </div>
            )}
            {!dest && <p className="mt-2 text-sm text-muted-foreground">{zone ? "Choose where to go to draw a route on the map." : "Choose a zone first, or pick an amenity to route from the entry gate."}</p>}
            {route?.r && (
              <div data-testid="venue-route" className="mt-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">
                <p className="font-semibold">{route.from} → {route.to}</p>
                <p className="text-xs text-muted-foreground">About {route.r.metres} m · {route.r.minutes} min walk · illustrative</p>
                <ol className="mt-1.5 grid list-decimal gap-0.5 pl-5">{route.r.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export function VenueViewer({ open, onClose, ...rest }: VenueViewerProps) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent data-testid="venue-viewer" className="left-0 top-0 block h-dvh max-h-dvh w-screen max-w-none translate-x-0 translate-y-0 gap-0 overflow-hidden rounded-none border-0 p-0 sm:rounded-none lg:left-1/2 lg:top-1/2 lg:h-[88dvh] lg:w-[min(1180px,94vw)] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-xl lg:border [&>button:last-child]:hidden">
        {open && <Body {...rest} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
