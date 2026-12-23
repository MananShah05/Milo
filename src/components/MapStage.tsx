// The map area: 3D venue (or the flat map), floating controls and the seat-view card.
import { ArrowLeft, Box, Layers, MapPinned, RotateCcw, TriangleAlert, ZoomIn, ZoomOut } from "lucide-react";
import { Component, Suspense, lazy, useCallback, useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useApp } from "@/store";
import { SECTION_BY_ID, VIEW_BY_ID } from "@/venue/model";

import Venue2D from "./venue/Venue2D";

const Venue3D = lazy(() => import("./venue/Venue3D"));

class GlBoundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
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

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

function IconButton({
  label,
  onClick,
  active,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid size-11 place-items-center rounded-lg lg:size-10 text-foreground transition-colors hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 [&_svg]:size-[18px]",
        active && "bg-primary text-primary-foreground hover:bg-primary/90",
      )}
    >
      {children}
    </button>
  );
}

export function MapStage() {
  const mapMode = useApp((s) => s.mapMode);
  const webgl = useApp((s) => s.webgl);
  const showPlaces = useApp((s) => s.showPlaces);
  const viewFrom = useApp((s) => s.viewFrom);
  const setMapMode = useApp((s) => s.setMapMode);
  const setWebgl = useApp((s) => s.setWebgl);
  const camera = useApp((s) => s.camera);
  const togglePlaces = useApp((s) => s.togglePlaces);
  const setViewFrom = useApp((s) => s.setViewFrom);
  const [checked, setChecked] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!hasWebGL()) setWebgl(false);
    setChecked(true);
  }, [setWebgl]);

  const onReady = useCallback(() => setReady(true), []);
  const onFail = useCallback(() => setWebgl(false), [setWebgl]);
  const section = viewFrom ? SECTION_BY_ID[viewFrom] : undefined;
  const view = viewFrom ? VIEW_BY_ID[viewFrom] : undefined;
  const is3d = mapMode === "3d" && webgl;

  return (
    <div
      className="relative size-full overflow-hidden bg-background"
      data-map-mode={is3d ? "3d" : "2d"}
      {...(ready ? { "data-scene-ready": "true" } : {})}
    >
      <div className="absolute inset-0 bottom-16 lg:bottom-0">
      {checked &&
        (is3d ? (
          <GlBoundary onFail={onFail}>
            <Suspense fallback={<p className="grid size-full place-items-center text-sm text-muted-foreground">Loading venue…</p>}>
              <Venue3D onReady={onReady} />
            </Suspense>
          </GlBoundary>
        ) : (
          <Venue2D onReady={onReady} />
        ))}

      </div>
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-30 flex flex-row gap-0.5 rounded-xl border bg-card/90 p-1 shadow-float backdrop-blur-md lg:bottom-auto lg:left-auto lg:right-3 lg:top-3 lg:translate-x-0 lg:flex-col">
        <IconButton label="Zoom in" onClick={() => camera("in")} disabled={Boolean(viewFrom) && is3d}>
          <ZoomIn />
        </IconButton>
        <IconButton label="Zoom out" onClick={() => camera("out")} disabled={Boolean(viewFrom) && is3d}>
          <ZoomOut />
        </IconButton>
        <IconButton label="Reset view" onClick={() => (viewFrom ? setViewFrom(null) : camera("reset"))}>
          <RotateCcw />
        </IconButton>
        <IconButton label={showPlaces ? "Hide places" : "Show places"} active={showPlaces} onClick={togglePlaces}>
          <MapPinned />
        </IconButton>
        <IconButton
          label={is3d ? "Switch to 2D map" : webgl ? "Switch to 3D venue" : "3D is not available on this device"}
          disabled={!webgl}
          onClick={() => setMapMode(is3d ? "2d" : "3d")}
        >
          {is3d ? <Layers /> : <Box />}
        </IconButton>
      </div>

      {!webgl && (
        <p className="absolute left-2 top-2 z-30 max-w-[70%] rounded-lg border bg-card/90 px-2.5 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur-md lg:left-3 lg:top-3">
          3D isn't available on this device — showing the 2D map.
        </p>
      )}

      {section && view && (
        <div className="absolute inset-x-2 bottom-[72px] z-30 mx-auto flex flex-wrap max-w-md items-start gap-3 rounded-xl border bg-card/95 p-3 shadow-float backdrop-blur-md lg:bottom-4">
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-semibold">
              {is3d ? "View from" : "Sightlines from"} {section.name}
            </p>
            <p className="text-xs text-muted-foreground">
              {Math.round(view.distance)} m to stage · {Math.round(view.sideAngle)}° off-centre ·{" "}
              {Math.round(view.blocked * 100)}% of stage blocked
            </p>
            {view.warning && (
              <p className="mt-1 flex items-start gap-1 text-xs font-semibold text-warning">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {view.warning}
              </p>
            )}
          </div>
          <Button size="sm" variant="secondary" onClick={() => setViewFrom(null)}>
            <ArrowLeft /> Back to venue
          </Button>
        </div>
      )}

      {!viewFrom && (
        <ul className="pointer-events-none absolute bottom-3 left-3 z-30 hidden gap-3 rounded-lg border bg-card/85 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground backdrop-blur-md lg:flex">
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-lavender" /> Seating tiers
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-primary" /> Selected · route
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-warning" /> View warning
          </li>
        </ul>
      )}
    </div>
  );
}
