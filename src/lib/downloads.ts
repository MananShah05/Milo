// Files the visitor downloads: offline itinerary (HTML) and calendar reminders (.ics).
import { GUIDE } from "@/content/guide";
import type { RouteResult } from "@/venue/graph";
import { walkMinutes } from "@/venue/graph";
import { BOWL, EVENT, STAGE, formatINR } from "@/venue/model";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const icsDate = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");

export function buildIcs(e: {
  uid: string;
  start: number;
  end: number;
  title: string;
  description: string;
  location: string;
  alarmMinutes: number;
  now: number;
}): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Milo//Demo//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}@encore-atlas.demo`,
    `DTSTAMP:${icsDate(e.now)}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(e.end)}`,
    `SUMMARY:${icsText(e.title)}`,
    `DESCRIPTION:${icsText(e.description)}`,
    `LOCATION:${icsText(e.location)}`,
    "BEGIN:VALARM",
    `TRIGGER:-PT${e.alarmMinutes}M`,
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(e.title)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export const downloadIcs = (ics: string, filename: string) =>
  downloadBlob(new Blob([ics], { type: "text/calendar;charset=utf-8" }), filename);

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function routeSvg(route: Extract<RouteResult, { ok: true }>): string {
  const pts = route.points;
  const xs = pts.map((p) => p.x);
  const zs = pts.map((p) => p.z);
  const minX = Math.min(-90, ...xs) - 12;
  const maxX = Math.max(90, ...xs) + 12;
  const minZ = Math.min(-90, ...zs) - 12;
  const maxZ = Math.max(90, ...zs) + 12;
  const line = pts.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`).join(" ");
  const a = pts[0];
  const b = pts[pts.length - 1];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}" role="img" aria-label="Map of the route">
<rect x="${minX}" y="${minZ}" width="${maxX - minX}" height="${maxZ - minZ}" fill="#f3f4fa"/>
<circle r="${BOWL.wallR}" fill="#e3e6f5" stroke="#8088b0" stroke-width="1"/>
<circle r="${BOWL.upper.r1}" fill="#cfc6f3"/><circle r="${BOWL.upper.r0}" fill="#e3e6f5"/>
<circle r="${BOWL.lower.r1}" fill="#bfb2ee"/><circle r="${BOWL.lower.r0}" fill="#f7f8fc"/>
<rect x="${STAGE.x0}" y="${STAGE.z0}" width="${STAGE.x1 - STAGE.x0}" height="${STAGE.z1 - STAGE.z0}" fill="#1c2452"/>
<text x="0" y="${STAGE.z0 + 7.5}" font-size="5" text-anchor="middle" fill="#fff" font-family="sans-serif">STAGE</text>
<polyline points="${line}" fill="none" stroke="#0a8f6c" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
${a ? `<circle cx="${a.x}" cy="${a.z}" r="4" fill="#fff" stroke="#0a8f6c" stroke-width="2"/>` : ""}
${b ? `<circle cx="${b.x}" cy="${b.z}" r="4.5" fill="#0a8f6c"/>` : ""}
</svg>`;
}

function routeHtml(title: string, from: string, to: string, route: RouteResult | null): string {
  if (!route || !route.ok)
    return `<h2>${esc(title)}</h2><p>${esc(route ? route.reason : "Not chosen yet.")}</p>`;
  const steps = route.steps
    .map(
      (s) =>
        `<li><strong>${esc(s.text)}</strong>${s.landmark ? ` <span class="lm">— ${esc(s.landmark)}</span>` : ""} <span class="d">${Math.round(s.meters)} m · ${walkMinutes(s.seconds)} min${s.stairs ? " · stairs" : ""}</span></li>`,
    )
    .join("");
  return `<h2>${esc(title)}</h2>
<p><strong>${esc(from)}</strong> to <strong>${esc(to)}</strong> — ${Math.round(route.meters)} m, about ${walkMinutes(route.seconds)} min on foot${route.hasStairs ? ", includes stairs" : ", step-free"}.</p>
<ol>${steps}</ol>${routeSvg(route)}`;
}

export interface TimedLine {
  time: string;
  label: string;
}
export interface ItineraryInput {
  generatedAt: string;
  tickets: { id: string; section: string; seat: string; gate: string; price: number }[];
  excluded: number;
  group: number;
  meetup: string;
  stepFree: boolean;
  from: string;
  transport: string;
  leaveBy: string;
  seatedBy: string;
  outSteps: TimedLine[];
  homeBy: string;
  backSteps: TimedLine[];
  warnings: string[];
  arrival: { from: string; to: string; route: RouteResult | null };
  back: { from: string; to: string; route: RouteResult | null };
}

const timeline = (steps: TimedLine[]) =>
  `<table>${steps.map((s) => `<tr><td style="white-space:nowrap"><strong>${esc(s.time)}</strong></td><td>${esc(s.label)}</td></tr>`).join("")}</table>`;

export function buildItineraryHtml(i: ItineraryInput): string {
  const tickets = i.tickets.length
    ? `<table><tr><th>Pass</th><th>Section</th><th>Seat</th><th>Entry</th><th>Paid</th></tr>${i.tickets
        .map(
          (t) =>
            `<tr><td>${esc(t.id)}</td><td>${esc(t.section)}</td><td>${esc(t.seat)}</td><td>${esc(t.gate)}</td><td>${formatINR(t.price)}</td></tr>`,
        )
        .join("")}</table>`
    : "<p>No active passes in this demo yet.</p>";
  const guide = GUIDE.map(
    (g) => `<h3>${esc(g.title)}</h3><ul>${g.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`,
  ).join("");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(EVENT.artist)} — offline itinerary</title>
<style>
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.5;color:#141a33;max-width:720px;margin:0 auto;padding:20px;background:#fff}
h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 8px;border-top:2px solid #141a33;padding-top:12px}h3{font-size:15px;margin:14px 0 4px}
.demo{display:inline-block;background:#fff2cc;border:1px solid #c79a00;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:600}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{border:1px solid #c9cde0;padding:6px 8px;text-align:left}
ol{padding-left:20px}li{margin:6px 0}.lm{color:#4a5275}.d{color:#4a5275;white-space:nowrap;font-size:13px}
.warn{background:#fff2cc;padding:8px 10px;border-radius:8px}.meet{background:#dff8ef;padding:10px 12px;border-radius:8px;font-size:16px}
svg{width:100%;max-width:420px;height:auto;border:1px solid #c9cde0;border-radius:8px;margin-top:8px}
@media print{h2{break-after:avoid}svg,li{break-inside:avoid}}
</style></head><body>
<span class="demo">${esc(EVENT.demoLabel)}</span>
<h1>${esc(EVENT.artist)} — ${esc(EVENT.tour)}</h1>
<p>${esc(EVENT.dateLabel)} · ${esc(EVENT.venue)}, ${esc(EVENT.city)}<br>
<strong>Gates ${esc(EVENT.gatesClock)} · Show ${esc(EVENT.startClock)} · Expected finish ${esc(EVENT.endClock)}</strong> (all times IST)</p>
<p>Saved ${esc(i.generatedAt)}. This page works without a network connection.${i.stepFree ? " Walking routes are step-free." : ""}</p>
<h2>Group and meetup</h2>
<p class="meet">Group of <strong>${i.group}</strong>. If you get separated or have no signal, meet at <strong>${esc(i.meetup)}</strong>.</p>
<h2>Passes in this plan</h2>${tickets}
${i.excluded ? `<p>${i.excluded} listed or transferred pass${i.excluded === 1 ? " is" : "es are"} not part of this plan.</p>` : ""}
<h2>Getting there — leave ${esc(i.from)} by ${esc(i.leaveBy)}</h2>
<p>By ${esc(i.transport)}, to be seated by ${esc(i.seatedBy)}.</p>${timeline(i.outSteps)}
<h2>Getting home — back about ${esc(i.homeBy)}</h2>
${i.warnings.map((w) => `<p class="warn">${esc(w)}</p>`).join("")}${timeline(i.backSteps)}
${routeHtml("Walking route to your seat", i.arrival.from, i.arrival.to, i.arrival.route)}
${routeHtml("Walking route back after the show", i.back.from, i.back.to, i.back.route)}
<h2>Ticket guide</h2>${guide}
<p style="margin-top:28px;font-size:13px;color:#4a5275">Everything here is simulated demo data from ${esc(EVENT.app)}: sample areas, travel times, timetables, parking and tickets are made up. No real tickets or payments.</p>
</body></html>`;
}

export function buildShareText(i: ItineraryInput): string {
  const first = i.tickets[0];
  return [
    `${EVENT.artist} — ${EVENT.tour} (demo event)`,
    `${EVENT.dateLabel} · Gates ${EVENT.gatesClock} · Show ${EVENT.startClock} · Ends ~${EVENT.endClock} IST`,
    `${EVENT.venue}, ${EVENT.city}`,
    `Group of ${i.group}${first ? ` · ${first.section} · enter by ${first.gate}` : ""}`,
    `Leave ${i.from} by ${i.leaveBy} (${i.transport}) · seated by ${i.seatedBy}`,
    `Meetup: ${i.meetup}`,
    `Going home: back about ${i.homeBy}`,
    ...i.warnings.map((w) => `Heads-up: ${w}`),
    `Simulated demo data from ${EVENT.app}`,
  ].join("\n");
}
