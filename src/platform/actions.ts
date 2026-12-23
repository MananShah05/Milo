// Browser actions shared by the Discover pages: share, calendar reminder and receipt download.
import { CITY_BY_ID, dayKey, inr, isCity, listingDays, placeOf, startOf, whenLabel, type CityId, type Listing } from "@/catalog/data";
import type { Line } from "@/catalog/pricing";
import { buildIcs, downloadBlob, downloadIcs } from "@/lib/downloads";
import { EVENT } from "@/venue/model";

export const listingPath = (id: string) => `/listing/${id}`;

export async function share(title: string, text: string, path: string): Promise<string> {
  const url = `${window.location.origin}${path}`;
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title, text, url });
      return "Shared.";
    }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return "Link copied.";
  } catch (e) {
    return e instanceof DOMException && e.name === "AbortError" ? "" : "Sharing isn't available here. Copy the address from your browser.";
  }
}

/** Next start time a reminder can be set for, or null when the listing has no fixed time. */
export function nextStart(l: Listing, now: number): number | null {
  if (l.kind === "movie") return l.status === "upcoming" ? startOf(dayKey(now, l.inDays ?? 0), "10:00") : null;
  if (l.kind !== "event") return null;
  if (l.concert) return Date.parse(EVENT.startUtc);
  const starts = listingDays(l, now).map((d) => startOf(d, l.slots?.[0] ?? l.time)).filter((t) => t > now);
  return starts[0] ?? null;
}

export function downloadReminder(a: { id: string; title: string; start: number; minutes: number; where: string; note: string }) {
  const ics = buildIcs({
    uid: `discover-${a.id}-${a.start}`,
    start: a.start,
    end: a.start + a.minutes * 60_000,
    title: `${a.title} (demo)`,
    description: `${a.note}\nDemo listing from Milo — simulated data, no real booking.`,
    location: a.where,
    alarmMinutes: 120,
    now: Date.now(),
  });
  downloadIcs(ics, `${a.id}-reminder.ics`);
}

export const whereOf = (l: Listing, city: CityId) => {
  const p = placeOf(l, city);
  return p.name === p.area ? p.name : `${p.name}, ${p.area}, ${l.kind === "event" && l.concert ? "" : CITY_BY_ID[city].name}`.replace(/, $/, "");
};
export const cityName = (id: string | null) => (isCity(id) ? CITY_BY_ID[id].name : "");
/** A map search for the neighbourhood. The venue itself is fictional. */
export const mapsUrl = (area: string, city: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${area}, ${city}`)}`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface ReceiptInput {
  id: string;
  title: string;
  city: string;
  at: number;
  status: string;
  summary: string[];
  lines: Line[];
  total: number;
  terms: string;
  refund: string | null;
}
export function buildReceiptHtml(r: ReceiptInput): string {
  const rows = r.lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="n">${l.amount < 0 ? "−" : ""}${esc(inr(Math.abs(l.amount)))}</td></tr>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Receipt ${esc(r.id)}</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:560px;margin:24px auto;padding:0 16px;color:#111}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin:12px 0}td{padding:6px 0;border-bottom:1px solid #ddd}.n{text-align:right;white-space:nowrap}.demo{background:#fff3cd;border:1px solid #e0c060;padding:8px 10px;border-radius:8px;font-weight:600}.t td{font-weight:700;border-bottom:0}small{color:#555}</style></head><body>
<p class="demo">Demo receipt • simulated data. No money was taken and this is not a valid ticket, reservation or tax invoice.</p>
<h1>${esc(r.title)}</h1><p>${esc(r.city)}<br>Order ${esc(r.id)} · ${esc(whenLabel(r.at))} · ${esc(r.status)}</p>
<ul>${r.summary.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
<table>${rows}<tr class="t"><td>Total paid (simulated)</td><td class="n">${esc(inr(r.total))}</td></tr></table>
${r.refund ? `<p><strong>${esc(r.refund)}</strong></p>` : ""}
<p><small>Cancellation terms: ${esc(r.terms)}</small></p><p><small>Milo demo — fictional listings.</small></p></body></html>`;
}
export const downloadReceipt = (r: ReceiptInput) => downloadBlob(new Blob([buildReceiptHtml(r)], { type: "text/html;charset=utf-8" }), `receipt-${r.id}.html`);
