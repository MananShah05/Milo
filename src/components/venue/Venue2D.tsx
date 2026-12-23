// Flat map of the arena (SVG). Used when 3D is unavailable or switched off.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useApp, usePicks, useRoute, useSoldKey } from "@/store";
import {
  AISLE_ANGLES,
  BOWL,
  POIS,
  SECTIONS,
  SECTION_BY_ID,
  STAGE,
  STEP_FREE_AISLES,
  TOWERS,
  VIEW_BY_ID,
  polar,
  segmentHitsBox,
  type Section,
} from "@/venue/model";
import { PALETTE, tierColor } from "@/venue/palette";

interface View {
  cx: number;
  cy: number;
  upp: number; // world units per screen pixel
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const MIN_UPP = 0.04;
const MAX_UPP = 1.6;

function sectionPath(s: Section): string {
  if (s.shape.kind === "rect") {
    const { x0, x1, z0, z1 } = s.shape;
    return `M${x0},${z0}H${x1}V${z1}H${x0}Z`;
  }
  const { a0, a1, r0, r1 } = s.shape;
  const n = 8;
  const pts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const p = polar(r1, a0 + ((a1 - a0) * i) / n);
    pts.push(`${p.x.toFixed(2)},${p.z.toFixed(2)}`);
  }
  for (let i = n; i >= 0; i--) {
    const p = polar(r0, a0 + ((a1 - a0) * i) / n);
    pts.push(`${p.x.toFixed(2)},${p.z.toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

const SIGHT_TARGETS = [-10, -5, 0, 5, 10].map((x) => ({ x, y: 3.2, z: -23 }));

export default function Venue2D({ onReady }: { onReady: () => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ cx: 0, cy: 0, upp: 0.4 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(0);

  const selectedId = useApp((s) => s.selectedId);
  const viewFrom = useApp((s) => s.viewFrom);
  const showPlaces = useApp((s) => s.showPlaces);
  const activeStep = useApp((s) => s.activeStep);
  const cam = useApp((s) => s.cam);
  const pickOnMap = useApp((s) => s.pickOnMap);
  const soldKey = useSoldKey();
  const picks = usePicks();
  const route = useRoute();
  const sold = useMemo(() => new Set(soldKey.split(",")), [soldKey]);
  const pickIds = useMemo(() => new Set(Object.values(picks)), [picks]);
  const ends = route?.ok ? [route.startId, route.destId] : [];

  const fit = (x0: number, x1: number, y0: number, y1: number) => {
    const { w, h } = sizeRef.current;
    if (!w || !h) return;
    setView({
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      upp: clamp(Math.max((x1 - x0) / w, (y1 - y0) / h), MIN_UPP, MAX_UPP),
    });
  };
  const fitHome = () => fit(-104, 104, -104, 104);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    onReady();
    return () => ro.disconnect();
  }, [onReady]);

  const sized = size.w > 0 && size.h > 0;
  const routeKey = route?.ok ? `${route.startId}>${route.destId}>${route.points.length}` : "";
  useEffect(() => {
    if (!sized) return;
    if (route?.ok) {
      const xs = route.points.map((p) => p.x);
      const zs = route.points.map((p) => p.z);
      fit(Math.min(...xs) - 22, Math.max(...xs) + 22, Math.min(...zs) - 22, Math.max(...zs) + 22);
    } else fitHome();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sized, size.w, size.h, routeKey]);

  const zoomAt = (px: number, py: number, factor: number) => {
    const v = viewRef.current;
    const { w, h } = sizeRef.current;
    const upp = clamp(v.upp * factor, MIN_UPP, MAX_UPP);
    const wx = v.cx + (px - w / 2) * v.upp;
    const wy = v.cy + (py - h / 2) * v.upp;
    setView({ upp, cx: wx - (px - w / 2) * upp, cy: wy - (py - h / 2) * upp });
  };

  useEffect(() => {
    if (cam.n === 0) return;
    if (cam.type === "reset") fitHome();
    else zoomAt(sizeRef.current.w / 2, sizeRef.current.h / 2, cam.type === "in" ? 0.7 : 1.4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(dy * 0.0015));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) moved.current = 0;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const el = wrap.current;
    if (!el) return;
    const list = [...pointers.current.entries()];
    const other = list.find(([id]) => id !== e.pointerId)?.[1];
    if (!other) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      moved.current += Math.abs(dx) + Math.abs(dy);
      if (moved.current > 4 && !el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
      setView((v) => ({ ...v, cx: v.cx - dx * v.upp, cy: v.cy - dy * v.upp }));
    } else {
      moved.current += 10;
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y);
      const d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      const rect = el.getBoundingClientRect();
      if (d0 > 0 && d1 > 0)
        zoomAt((e.clientX + other.x) / 2 - rect.left, (e.clientY + other.y) / 2 - rect.top, d0 / d1);
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
  };
  const tap = (id: string) => {
    if (moved.current > 6) return;
    pickOnMap(id);
  };
  const keyTap = (id: string) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pickOnMap(id);
    }
  };

  const px = view.upp; // one screen pixel in world units
  const vb = `${view.cx - (size.w * px) / 2} ${view.cy - (size.h * px) / 2} ${Math.max(1, size.w * px)} ${Math.max(1, size.h * px)}`;
  const pts = route?.ok ? route.points.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`) : [];
  const step = route?.ok && activeStep !== null ? route.steps[activeStep] : undefined;
  const from = viewFrom ? SECTION_BY_ID[viewFrom] : undefined;
  const mobile = size.w < 600;
  const detailed = px < 0.34;
  const labelBoxes: { x: number; y: number; w: number; h: number }[] = [];
  const acceptLabel = (x: number, y: number, w: number, h: number) => {
    if (!mobile) return true;
    if (labelBoxes.some((b) => Math.abs(x - b.x) < (w + b.w) / 2 + 4 * px && Math.abs(y - b.y) < (h + b.h) / 2 + 4 * px)) return false;
    labelBoxes.push({ x, y, w, h });
    return true;
  };
  const orderedSections = mobile ? [...SECTIONS].sort((a, b) => Number(b.id === selectedId || ends.includes(b.id)) - Number(a.id === selectedId || ends.includes(a.id))) : SECTIONS;

  return (
    <div
      ref={wrap}
      className="size-full touch-none select-none"
      style={{ background: PALETTE.bg, cursor: "grab" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {sized && (
        <svg viewBox={vb} width={size.w} height={size.h} role="group" aria-label="2D venue map">
          <circle r={BOWL.plazaR + 3} fill={PALETTE.path} />
          <circle r={BOWL.plazaR - 3} fill={PALETTE.ground} />
          <circle r={BOWL.wallR} fill={PALETTE.concourse} stroke={PALETTE.wall} strokeWidth={1.2} />
          <circle r={BOWL.upper.r1 + 0.5} fill={PALETTE.ground} />
          <circle r={BOWL.lower.r0} fill={PALETTE.floor} />
          {AISLE_ANGLES.map((d, i) => {
            const a = polar(BOWL.concourseR - 4, d);
            const b = polar(BOWL.lower.r0, d);
            return (
              <line
                key={d}
                x1={a.x}
                y1={a.z}
                x2={b.x}
                y2={b.z}
                stroke={STEP_FREE_AISLES.includes(i) ? PALETTE.mintDim : PALETTE.stairs}
                strokeWidth={2}
              />
            );
          })}
          <rect
            x={STAGE.x0}
            y={STAGE.z0}
            width={STAGE.x1 - STAGE.x0}
            height={STAGE.z1 - STAGE.z0}
            rx={1}
            fill={PALETTE.stage}
            stroke={PALETTE.mint}
            strokeWidth={0.6}
          />
          <text x={0} y={STAGE.z0 + 7} textAnchor="middle" fontSize={Math.max(4, 10 * px)} fontWeight={700} fill="#fff">
            STAGE
          </text>
          {orderedSections.map((s) => {
            const active = s.id === selectedId;
            const essential = active || ends.includes(s.id);
            const label = (!mobile || essential || detailed) && acceptLabel(s.center.x, s.center.z, 44 * px, 30 * px);
            const fill = active ? PALETTE.mint : sold.has(s.id) ? PALETTE.sold : tierColor(s.tier);
            const warn = VIEW_BY_ID[s.id]?.rating !== "clear";
            return (
              <g
                key={s.id}
                role="button"
                tabIndex={0}
                aria-label={`${s.name}${sold.has(s.id) ? ", sold out" : ""}`}
                aria-pressed={active}
                onClick={() => tap(s.id)}
                onKeyDown={keyTap(s.id)}
                style={{ cursor: "pointer", outline: "none" }}
              >
                <path
                  d={sectionPath(s)}
                  fill={fill}
                  fillOpacity={active ? 1 : 0.82}
                  stroke={pickIds.has(s.id) ? PALETTE.mint : "#0009"}
                  strokeWidth={pickIds.has(s.id) ? 3 * px : 1 * px}
                />
                {label && <text
                  x={s.center.x}
                  y={s.center.z + 3.5 * px}
                  textAnchor="middle"
                  fontSize={(mobile ? 13 : 10.5) * px}
                  fontWeight={800}
                  fill={sold.has(s.id) && !active ? "#aab" : "#0d1430"}
                  textDecoration={sold.has(s.id) ? "line-through" : "none"}
                  pointerEvents="none"
                >
                  {s.short}
                </text>}
                {warn && label && <circle cx={s.center.x} cy={s.center.z - 7 * px} r={2.6 * px} fill={PALETTE.amber} pointerEvents="none" />}
              </g>
            );
          })}
          {TOWERS.map((t) => (
            <rect
              key={t.id}
              x={t.min.x}
              y={t.min.z}
              width={t.max.x - t.min.x}
              height={t.max.z - t.min.z}
              fill={PALETTE.tower}
              stroke={PALETTE.amber}
              strokeWidth={0.6}
            >
              <title>{t.name}</title>
            </rect>
          ))}
          {from &&
            from.eyes.flatMap((eye, i) =>
              SIGHT_TARGETS.map((t, j) => {
                const hit = TOWERS.some((tw) => segmentHitsBox(eye, t, tw.min, tw.max));
                return (
                  <line
                    key={`${i}-${j}`}
                    x1={eye.x}
                    y1={eye.z}
                    x2={t.x}
                    y2={t.z}
                    stroke={hit ? PALETTE.amber : PALETTE.mint}
                    strokeWidth={1.4 * px}
                    strokeDasharray={hit ? `${5 * px} ${4 * px}` : undefined}
                    opacity={0.9}
                    pointerEvents="none"
                  />
                );
              }),
            )}
          {pts.length > 1 && (
            <polyline
              points={pts.join(" ")}
              fill="none"
              stroke={PALETTE.mint}
              strokeWidth={4.5 * px}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
          )}
          {step && (
            <polyline
              points={pts.slice(step.from, step.to + 1).join(" ")}
              fill="none"
              stroke="#fff"
              strokeWidth={7 * px}
              strokeLinejoin="round"
              strokeLinecap="round"
              pointerEvents="none"
            />
          )}
          {POIS.filter((p) => ends.includes(p.id) || (showPlaces && (!mobile || detailed))).map((p) => {
            const active = ends.includes(p.id);
            const named = active || p.zone !== "concourse" || px < 0.2;
            if (!acceptLabel(p.pos.x, p.pos.z + (named ? 8 : 0) * px, (named ? Math.max(44, p.short.length * 7) : 44) * px, (named ? 52 : 44) * px)) return null;
            return (
              <g
                key={p.id}
                role="button"
                tabIndex={0}
                aria-label={`Directions to ${p.name}`}
                onClick={() => tap(p.id)}
                onKeyDown={keyTap(p.id)}
                style={{ cursor: "pointer", outline: "none" }}
              >
                <title>{p.name}</title>
                <rect
                  x={p.pos.x - 22 * px}
                  y={p.pos.z - 22 * px}
                  width={44 * px}
                  height={(named ? 52 : 44) * px}
                  fill="transparent"
                />
                <circle
                  cx={p.pos.x}
                  cy={p.pos.z}
                  r={(active ? 9 : 7) * px}
                  fill={active ? PALETTE.mint : "#0d1430"}
                  stroke={active || p.zone !== "concourse" ? PALETTE.mint : PALETTE.lower}
                  strokeWidth={1.5 * px}
                />
                <text
                  x={p.pos.x}
                  y={p.pos.z + 3 * px}
                  textAnchor="middle"
                  fontSize={8 * px}
                  fontWeight={800}
                  fill={active ? "#0d1430" : "#fff"}
                  pointerEvents="none"
                >
                  {p.kind === "washroom" ? "WC" : p.short.slice(0, 2)}
                </text>
                {named && (
                  <text
                    x={p.pos.x}
                    y={p.pos.z + 19 * px}
                    textAnchor="middle"
                    fontSize={(mobile ? 12 : 10) * px}
                    fontWeight={700}
                    fill="#fff"
                    stroke={PALETTE.bg}
                    strokeWidth={3 * px}
                    paintOrder="stroke"
                    pointerEvents="none"
                  >
                    {p.short}
                  </text>
                )}
              </g>
            );
          })}
          {route?.ok && route.points[0] && (
            <circle
              cx={route.points[0].x}
              cy={route.points[0].z}
              r={5 * px}
              fill="#fff"
              stroke={PALETTE.mint}
              strokeWidth={2 * px}
              pointerEvents="none"
            />
          )}
        </svg>
      )}
    </div>
  );
}
