// Search, filters and sorting for Discover.
import { CATEGORY_LABEL, CITY_BY_ID, LISTINGS, cinemasIn, dayKey, listingDays, placeOf, priceFrom, type Category, type CityId, type Listing } from "@/catalog/data";

export const DATE_FILTERS = [["any", "Any date"], ["today", "Today"], ["tomorrow", "Tomorrow"], ["weekend", "This weekend"], ["week", "Next 7 days"]] as const;
export const PRICE_FILTERS = [["any", "Any price"], ["free", "Free"], ["u500", "Under ₹500"], ["mid", "₹500 – ₹1,500"], ["high", "Above ₹1,500"]] as const;
export const SORTS = [["top", "Recommended"], ["rating", "Top rated"], ["low", "Price: low to high"], ["high", "Price: high to low"], ["soon", "Soonest first"]] as const;

export interface Filters {
  q: string;
  cat: Category | "all";
  date: string;
  price: string;
  lang: string;
  sort: string;
}
export const NO_FILTERS: Filters = { q: "", cat: "all", date: "any", price: "any", lang: "any", sort: "top" };
export const isFiltered = (f: Filters) => f.q.trim() !== "" || f.cat !== "all" || f.date !== "any" || f.price !== "any" || f.lang !== "any";

export const inCity = (city: CityId) => LISTINGS.filter((l) => l.cities.includes(city));
export const languagesIn = (city: CityId) => [...new Set(inCity(city).flatMap((l) => l.languages))].sort();

/** Days the date filter accepts, or null for any date. */
export function wantedDays(date: string, now: number): string[] | null {
  if (date === "today") return [dayKey(now)];
  if (date === "tomorrow") return [dayKey(now, 1)];
  if (date === "week") return Array.from({ length: 7 }, (_, i) => dayKey(now, i));
  if (date === "weekend") {
    const out: string[] = [];
    for (let i = 0; i < 8 && out.length < 2; i++) {
      const key = dayKey(now, i);
      const dow = new Date(`${key}T12:00:00Z`).getUTCDay();
      if (dow === 6 || dow === 0) out.push(key);
      if (dow === 0) break;
    }
    return out;
  }
  return null;
}

function haystack(l: Listing, city: CityId): string {
  const place = placeOf(l, city);
  const extra = l.kind === "movie" ? cinemasIn(city).map((c) => `${c.name} ${c.area}`) : [];
  return [l.title, l.tagline, CATEGORY_LABEL[l.category], ...l.people, ...l.tags, ...l.languages, place.name, place.area, CITY_BY_ID[city].name, ...extra].join(" ").toLowerCase();
}

export function search(city: CityId, f: Filters, now: number): Listing[] {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const days = wantedDays(f.date, now);
  const scored = inCity(city).flatMap((l) => {
    if (f.cat !== "all" && l.category !== f.cat) return [];
    if (f.lang !== "any" && !l.languages.includes(f.lang)) return [];
    const p = priceFrom(l);
    if (f.price === "free" && p !== 0) return [];
    if (f.price === "u500" && !(p > 0 && p < 500)) return [];
    if (f.price === "mid" && !(p >= 500 && p <= 1500)) return [];
    if (f.price === "high" && p <= 1500) return [];
    const own = listingDays(l, now);
    if (days && !own.some((d) => days.includes(d))) return [];
    const text = haystack(l, city);
    if (!words.every((w) => text.includes(w))) return [];
    const title = l.title.toLowerCase();
    const score = words.reduce((n, w) => n + (title.includes(w) ? 3 : 1), 0) + l.rating / 5 + Math.log10(l.votes + 10) / 5;
    return [{ l, score, first: own[0] ?? "9999", p }];
  });
  scored.sort((a, b) =>
    f.sort === "rating" ? b.l.rating - a.l.rating
      : f.sort === "low" ? a.p - b.p
        : f.sort === "high" ? b.p - a.p
          : f.sort === "soon" ? a.first.localeCompare(b.first)
            : b.score - a.score);
  return scored.map((s) => s.l);
}
