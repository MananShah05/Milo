// Flat map of an illustrative venue layout: the fallback when 3D isn't available, and a choice for anyone who prefers it.
import type { Layout, Zone } from "@/venue/layouts";

const DEG = Math.PI / 180;
function zonePath(z: Zone): string {
  const s = z.shape;
  if (s.type === "box") return `M${s.x - s.w / 2} ${s.z - s.d / 2}h${s.w}v${s.d}h${-s.w}z`;
  const pt = (r: number, a: number) => `${r * Math.cos(a * DEG)} ${r * Math.sin(a * DEG)}`;
  const large = s.a1 - s.a0 > 180 ? 1 : 0;
  return `M${pt(s.r1, s.a0)}A${s.r1} ${s.r1} 0 ${large} 1 ${pt(s.r1, s.a1)}L${pt(s.r0, s.a1)}A${s.r0} ${s.r0} 0 ${large} 0 ${pt(s.r0, s.a0)}Z`;
}

export function LayoutMap2D({ layout, selected, onSelect, route, seats }: { layout: Layout; selected: string | null; onSelect: (id: string) => void; route: { x: number; z: number }[] | null; seats: { chosen: string[]; sold: Set<string> } | null }) {
  const { x: ex, z: ez } = layout.extent;
  const big = Math.max(ex, ez);
  const fs = big * 0.045;
  const f = layout.focus;
  const pitch = f.kind === "pitch-oval" || f.kind === "pitch-rect";
  return (
    <svg data-testid="venue-2d" viewBox={`${-ex} ${-ez} ${ex * 2} ${ez * 2}`} className="size-full" role="group" aria-label={`${layout.title}, flat map`}>
      <rect x={-ex} y={-ez} width={ex * 2} height={ez * 2} fill="#0b1226" />
      {layout.edges.map(([a, b], i) => {
        const A = layout.nodes[a];
        const B = layout.nodes[b];
        return A && B ? <line key={i} x1={A.x} y1={A.z} x2={B.x} y2={B.z} stroke="#26325f" strokeWidth={big * 0.02} strokeLinecap="round" /> : null;
      })}
      {f.kind === "pitch-oval" ? <ellipse cx={f.x} cy={f.z} rx={f.w / 2} ry={f.d / 2} fill="#1e7d50" /> : <rect x={f.x - f.w / 2} y={f.z - Math.max(f.d, 1) / 2} width={f.w} height={Math.max(f.d, 1)} rx={pitch ? 0 : 1} fill={pitch ? "#1e7d50" : f.kind === "activity" ? "#2b6f8f" : "#c9d0ff"} />}
      <text x={f.x} y={f.z + (pitch || f.kind === "activity" ? fs * 0.35 : -fs * 0.9)} textAnchor="middle" fontSize={fs} fontWeight={700} fill={pitch || f.kind === "activity" ? "#fff" : "#c9d0ff"}>{f.name}</text>
      {layout.zones.map((z, i) => {
        const on = selected === z.id;
        return (
          <g key={z.id} role="button" tabIndex={0} aria-pressed={on} aria-label={`${z.name}${z.soldOut ? ", sold out" : ""}`} className="cursor-pointer outline-hidden focus-visible:[&>path]:stroke-white" onClick={() => onSelect(z.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(z.id); } }}>
            <path d={zonePath(z)} fill={on ? "#34e3b0" : z.soldOut ? "#3b4466" : i % 2 ? "#9d94ff" : "#7f76ea"} fillOpacity={layout.seats.length ? 0.35 : 0.9} stroke={on ? "#fff" : "#0b1226"} strokeWidth={big * 0.008} />
            {layout.seats.length === 0 && <text x={z.center.x} y={z.center.z + fs * 0.35} textAnchor="middle" fontSize={fs * 0.9} fontWeight={700} fill="#0b1226" pointerEvents="none">{z.name}</text>}
          </g>
        );
      })}
      {layout.aisles.map((a) => {
        const z0 = Math.min(...a.steps.map((st) => st.z - st.d / 2));
        const z1 = Math.max(...a.steps.map((st) => st.z + st.d / 2));
        return (
          <g key={a.name} pointerEvents="none">
            <rect x={a.x - a.w / 2} y={z0} width={a.w} height={z1 - z0} fill="#0b1226" stroke="#ffd166" strokeWidth={big * 0.004} strokeDasharray={`${big * 0.02} ${big * 0.02}`} />
            <text x={a.x} y={z1 + fs * 0.85} textAnchor="middle" fontSize={fs * 0.7} fontWeight={700} fill="#ffd166">Aisle</text>
            <title>{a.name}</title>
          </g>
        );
      })}
      {layout.seats.map((s) => <rect key={s.id} x={s.x - 0.55} y={s.z - 0.5} width={1.1} height={1} rx={0.2} fill={seats?.chosen.includes(s.id) ? "#34e3b0" : seats?.sold.has(s.id) ? "#2a3152" : "#e9ecff"} pointerEvents="none" />)}
      {route && route.length > 1 && <polyline points={route.map((p) => `${p.x},${p.z}`).join(" ")} fill="none" stroke="#34e3b0" strokeWidth={big * 0.022} strokeLinecap="round" strokeLinejoin="round" />}
      {layout.spots.map((s) => {
        const color = s.kind === "gate" ? "#ffd166" : s.kind === "exit" ? "#ff8f8f" : "#8fb4ff";
        const label = s.kind === "gate" ? s.name.replace(/ \(.*\)$/, "") : s.short;
        const w = label.length * fs * 0.5 + fs * 0.7;
        return (
          <g key={s.id}>
            <rect x={s.x - w / 2} y={s.z - fs * 0.6} width={w} height={fs * 1.2} rx={fs * 0.3} fill={color} />
            <text x={s.x} y={s.z + fs * 0.27} textAnchor="middle" fontSize={fs * 0.75} fontWeight={700} fill="#0b1226">{label}</text>
            <title>{s.name}</title>
          </g>
        );
      })}
    </svg>
  );
}
