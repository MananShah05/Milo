// Listing artwork: an original generated picture per listing, over a colour-and-motif poster that shows
// while the picture loads or if it fails. No third-party artwork.
import { useState, type ReactNode } from "react";

import banner from "@/assets/artist-banner.jpg.asset.json";
import type { Category, Listing } from "@/catalog/data";
import { cn } from "@/lib/utils";

const ART = Object.fromEntries(
  Object.entries(import.meta.glob<{ url: string }>("@/assets/listings/*.asset.json", { eager: true, import: "default" })).map(([path, a]) => [path.split("/").pop()?.replace(".webp.asset.json", "") ?? "", a.url]),
);
/** The generated picture for a listing, or undefined when it has none. */
export const artUrl = (id: string): string | undefined => ART[id];

const MOTIF: Record<Category, ReactNode> = {
  movies: (
    <>
      <path d="M-10 250 L70 60 L130 60 L210 250 Z" opacity=".22" fill="currentColor" />
      <rect x="62" y="38" width="76" height="26" rx="5" fill="currentColor" opacity=".7" />
      {[20, 60, 100, 140, 180].map((x) => <rect key={x} x={x - 8} y="226" width="16" height="12" rx="2" fill="currentColor" opacity=".45" />)}
    </>
  ),
  concerts: (
    <>
      {[30, 55, 80, 105, 130, 155, 180].map((x, i) => <rect key={x} x={x - 6} y={150 - [40, 80, 55, 110, 70, 95, 35][i]!} width="12" height={[40, 80, 55, 110, 70, 95, 35][i]! * 2} rx="6" fill="currentColor" opacity=".55" />)}
    </>
  ),
  comedy: (
    <>
      <circle cx="100" cy="92" r="30" fill="currentColor" opacity=".7" />
      <rect x="94" y="120" width="12" height="90" rx="6" fill="currentColor" opacity=".7" />
      <rect x="60" y="208" width="80" height="10" rx="5" fill="currentColor" opacity=".5" />
      <path d="M150 50 h34 a8 8 0 0 1 8 8 v18 a8 8 0 0 1-8 8 h-18 l-12 12 v-12 h-4 a8 8 0 0 1-8-8 v-18 a8 8 0 0 1 8-8z" fill="currentColor" opacity=".35" />
    </>
  ),
  plays: (
    <>
      <path d="M0 0 H70 C70 90 40 170 0 230 Z" fill="currentColor" opacity=".45" />
      <path d="M200 0 H130 C130 90 160 170 200 230 Z" fill="currentColor" opacity=".45" />
      <ellipse cx="100" cy="225" rx="60" ry="12" fill="currentColor" opacity=".35" />
    </>
  ),
  festivals: (
    <>
      <path d="M0 40 Q100 90 200 40" stroke="currentColor" strokeWidth="2" fill="none" opacity=".6" />
      {[20, 55, 90, 125, 160].map((x, i) => <path key={x} d={`M${x} ${52 + [0, 9, 12, 9, 2][i]!} l14 2 l-7 22z`} fill="currentColor" opacity=".7" />)}
      <circle cx="100" cy="170" r="42" fill="currentColor" opacity=".3" />
      <circle cx="100" cy="170" r="22" fill="currentColor" opacity=".5" />
    </>
  ),
  sports: (
    <>
      <rect x="24" y="50" width="152" height="170" rx="10" stroke="currentColor" strokeWidth="3" fill="none" opacity=".6" />
      <line x1="24" y1="135" x2="176" y2="135" stroke="currentColor" strokeWidth="3" opacity=".6" />
      <circle cx="100" cy="135" r="26" stroke="currentColor" strokeWidth="3" fill="none" opacity=".6" />
      <circle cx="100" cy="135" r="6" fill="currentColor" opacity=".8" />
    </>
  ),
  activities: (
    <>
      <circle cx="150" cy="70" r="20" fill="currentColor" opacity=".6" />
      <path d="M0 220 L60 110 L95 165 L130 120 L200 220 Z" fill="currentColor" opacity=".45" />
      <path d="M0 236 q25-14 50 0 t50 0 t50 0 t50 0 v30 H0z" fill="currentColor" opacity=".3" />
    </>
  ),
  attractions: (
    <>
      <circle cx="100" cy="120" r="62" stroke="currentColor" strokeWidth="4" fill="none" opacity=".6" />
      {[0, 45, 90, 135].map((a) => <line key={a} x1="38" y1="120" x2="162" y2="120" stroke="currentColor" strokeWidth="2" opacity=".5" transform={`rotate(${a} 100 120)`} />)}
      {[0, 60, 120, 180, 240, 300].map((a) => <circle key={a} cx="100" cy="58" r="8" fill="currentColor" opacity=".75" transform={`rotate(${a} 100 120)`} />)}
      <path d="M100 120 L70 240 H130 Z" fill="currentColor" opacity=".35" />
    </>
  ),
  dining: (
    <>
      <circle cx="100" cy="135" r="60" fill="currentColor" opacity=".3" />
      <circle cx="100" cy="135" r="40" stroke="currentColor" strokeWidth="3" fill="none" opacity=".7" />
      <rect x="22" y="70" width="6" height="130" rx="3" fill="currentColor" opacity=".6" />
      <path d="M172 70 q14 30 0 60 v70 h-6 V70z" fill="currentColor" opacity=".6" />
    </>
  ),
  stores: (
    <>
      <path d="M52 90 L110 40 H160 V90 L102 150 Z" fill="currentColor" opacity=".55" transform="rotate(8 100 100)" />
      <circle cx="140" cy="66" r="7" fill="currentColor" opacity=".9" />
      <rect x="40" y="170" width="120" height="56" rx="8" fill="currentColor" opacity=".3" />
      <text x="100" y="208" textAnchor="middle" fontSize="30" fontWeight="800" fill="currentColor" opacity=".8">%</text>
    </>
  ),
  stream: (
    <>
      <rect x="26" y="66" width="148" height="100" rx="10" stroke="currentColor" strokeWidth="4" fill="none" opacity=".6" />
      <path d="M86 92 L128 116 L86 140 Z" fill="currentColor" opacity=".8" />
      <rect x="70" y="182" width="60" height="8" rx="4" fill="currentColor" opacity=".5" />
    </>
  ),
};

/** Background patterns, so two posters of the same category don't look alike. */
const BACKDROP: ReactNode[] = [
  <>{[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={-60 + i * 52} y="-40" width="18" height="380" fill="currentColor" opacity=".1" transform="rotate(24 100 130)" />)}</>,
  <>{[40, 75, 110, 150].map((r) => <circle key={r} cx="170" cy="30" r={r} stroke="currentColor" strokeWidth="2" fill="none" opacity=".16" />)}</>,
  <>{Array.from({ length: 35 }, (_, i) => <circle key={i} cx={14 + (i % 5) * 43} cy={16 + Math.floor(i / 5) * 38} r="3" fill="currentColor" opacity=".18" />)}</>,
  <><path d="M-10 190 Q50 140 100 180 T210 160 V270 H-10Z" fill="currentColor" opacity=".12" /><path d="M-10 60 Q60 20 110 55 T210 30" stroke="currentColor" strokeWidth="2" fill="none" opacity=".2" /></>,
];

export function Poster({ listing, className, eager }: { listing: Listing; className?: string; eager?: boolean }) {
  const [broken, setBroken] = useState(false);
  const art = artUrl(listing.id);
  if (listing.kind === "event" && listing.concert) {
    return (
      <div className={cn("relative overflow-hidden bg-card", className)}>
        <img src={banner.url} alt="" className="absolute inset-0 size-full object-cover object-[10%_22%]" loading={eager ? "eager" : "lazy"} decoding="async" />
      </div>
    );
  }
  const h = listing.hue;
  const initials = listing.title.split(/[\s—:&]+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
  return (
    <div
      aria-hidden
      className={cn("relative overflow-hidden", className)}
      style={{ color: "oklch(0.99 0 0)", background: `linear-gradient(145deg, oklch(0.52 0.17 ${h}), oklch(0.3 0.12 ${(h + 45) % 360}) 62%, oklch(0.19 0.05 268))` }}
    >
      <svg viewBox="0 0 200 260" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full opacity-80">
        {BACKDROP[(listing.hue + listing.title.length) % BACKDROP.length]}
        <g transform={`translate(${[0, 14, -12, 6][listing.title.length % 4]} ${[0, -8, 10, 4][listing.hue % 4]}) scale(${[1, 0.9, 1.06, 0.94][(listing.hue + 1) % 4]})`} style={{ transformOrigin: "100px 130px" }}>
          {MOTIF[listing.category]}
        </g>
      </svg>
      <span className="absolute bottom-1 right-2 font-display text-5xl font-bold leading-none opacity-20">{initials}</span>
      {art && !broken && (
        <img data-testid="listing-art" src={art} alt="" width={560} height={840} className="absolute inset-0 size-full object-cover" loading={eager ? "eager" : "lazy"} {...(eager ? { fetchPriority: "high" as const } : {})} decoding="async" onError={() => setBroken(true)} />
      )}
    </div>
  );
}
