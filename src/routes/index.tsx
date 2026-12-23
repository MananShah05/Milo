import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, CalendarDays, Copy, MapPin, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { useMemo, useState } from "react";

import banner from "@/assets/artist-banner.jpg";
import { CATEGORIES, CITY_BY_ID, CONCERT_ID, type Category, type Listing } from "@/catalog/data";
import { COUPONS } from "@/catalog/pricing";
import { DATE_FILTERS, NO_FILTERS, PRICE_FILTERS, SORTS, inCity, isFiltered, languagesIn, search, type Filters } from "@/catalog/search";
import { Pill } from "@/components/bits";
import { ConcertLine } from "@/components/platform/Availability";
import { Chip, ListingCard } from "@/components/platform/cards";
import { EmptyState, Shell } from "@/components/platform/Shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePlatform } from "@/platform/store";
import { EVENT } from "@/venue/model";

const DESCRIPTION = "Find demo movies, concerts, comedy, sports, dining, local deals and streaming in your city, with one checkout and a 3D concert venue map.";
const KEYS = ["q", "cat", "date", "price", "lang", "sort"] as const;
type DiscoverSearch = { q?: string; cat?: string; date?: string; price?: string; lang?: string; sort?: string };

export const Route = createFileRoute("/")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): DiscoverSearch => {
    const out: DiscoverSearch = {};
    for (const k of KEYS) {
      const v = s[k];
      if (typeof v === "string" && v) out[k] = v.slice(0, 60);
    }
    return out;
  },
  head: () => ({
    meta: [
      { title: "Milo — movies, events, dining and more in your city (demo)" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Milo — movies, events, dining and more in your city (demo)" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Discover,
});

const SECTIONS: { title: string; cats: Category[]; see: Category }[] = [
  { title: "Movies", cats: ["movies"], see: "movies" },
  { title: "Live events", cats: ["concerts", "comedy", "plays", "festivals"], see: "concerts" },
  { title: "Sports, activities and attractions", cats: ["sports", "activities", "attractions"], see: "sports" },
  { title: "Dining", cats: ["dining"], see: "dining" },
  { title: "Local store deals", cats: ["stores"], see: "stores" },
  { title: "Stream at home", cats: ["stream"], see: "stream" },
];

function Picker({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="h-11 w-full min-w-0 bg-card text-sm font-semibold"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([id, text]) => <SelectItem key={id} value={id} className="min-h-10">{text}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function Featured() {
  return (
    <Link to="/concert" data-testid="featured-concert" className="group relative mb-8 block overflow-hidden rounded-2xl border bg-card focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
      <img src={banner} alt={`${EVENT.artist} singing on stage under mint and lavender lights`} className="absolute inset-y-0 left-0 h-full w-[34%] object-cover object-[38%_25%] lg:w-[42%]" fetchPriority="high" decoding="async" />
      <div className="relative grid min-h-[176px] content-center gap-1 p-4 pl-[calc(34%+1rem)] lg:min-h-[240px] lg:gap-1.5 lg:p-8 lg:pl-[calc(42%+2rem)]">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">Featured concert</p>
        <h2 className="font-display text-xl font-bold leading-tight lg:text-4xl">{EVENT.artist}</h2>
        <p className="text-sm font-medium text-muted-foreground">{EVENT.tour}</p>
        <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-semibold">
          <li className="flex items-center gap-1"><CalendarDays className="size-3.5 text-primary" aria-hidden />{EVENT.dateLabel} · {EVENT.startClock} IST</li>
          <li className="flex items-center gap-1"><MapPin className="size-3.5 text-primary" aria-hidden />{EVENT.venue}, {EVENT.city}</li>
        </ul>
        <ConcertLine className="mt-0.5" />
        <span className="mt-1 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-bold text-primary-foreground">Venue and tickets<ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
      </div>
    </Link>
  );
}

function Offers() {
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <section aria-labelledby="offers-title" className="mb-8">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id="offers-title" className="font-display text-base font-semibold">Offers <Pill tone="warn" className="ml-1 align-middle">Demo</Pill></h2>
        <Link to="/rewards" className="rounded-md px-1 py-2 text-sm font-semibold text-primary hover:underline">Membership and gift vouchers</Link>
      </div>
      <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-3 lg:overflow-visible lg:px-0">
        {COUPONS.map((c) => (
          <li key={c.code} className="grid w-64 shrink-0 gap-1 rounded-xl border bg-card p-3 lg:w-auto lg:shrink">
            <p className="text-sm font-semibold">{c.title}</p>
            <p className="text-xs text-muted-foreground">{c.detail}</p>
            <button type="button" onClick={() => void navigator.clipboard?.writeText(c.code).then(() => setCopied(c.code)).catch(() => setCopied(null))}
              className="mt-1 flex min-h-11 items-center justify-between gap-2 rounded-lg bg-muted px-3 text-sm font-bold tracking-wider hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Copy code ${c.code}`}>
              {c.code}<span className="flex items-center gap-1 text-xs font-semibold tracking-normal text-primary"><Copy className="size-3.5" aria-hidden />{copied === c.code ? "Copied" : "Copy"}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Discover() {
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const city = usePlatform((st) => st.city);
  const [text, setText] = useState(s.q ?? "");
  const [showFilters, setShowFilters] = useState(false);
  const now = useMemo(() => Date.now(), []);
  const langs = useMemo(() => languagesIn(city), [city]);
  const f: Filters = {
    q: s.q ?? "",
    cat: CATEGORIES.some((c) => c.id === s.cat) ? (s.cat as Category) : "all",
    date: DATE_FILTERS.some(([id]) => id === s.date) ? (s.date ?? "any") : "any",
    price: PRICE_FILTERS.some(([id]) => id === s.price) ? (s.price ?? "any") : "any",
    lang: s.lang && langs.includes(s.lang) ? s.lang : "any",
    sort: SORTS.some(([id]) => id === s.sort) ? (s.sort ?? "top") : "top",
  };
  const set = (patch: Partial<Filters>) => {
    const next = { ...f, ...patch };
    const out: DiscoverSearch = {};
    for (const k of KEYS) if (next[k] && next[k] !== NO_FILTERS[k]) out[k] = next[k];
    void navigate({ to: ".", search: out, replace: true });
  };
  const clear = () => { setText(""); set({ ...NO_FILTERS, sort: f.sort }); };
  const filtered = isFiltered(f) || f.sort !== "top";
  const results = useMemo(() => search(city, f, now), [city, f.q, f.cat, f.date, f.price, f.lang, f.sort, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const local = useMemo(() => inCity(city), [city]);
  const extra = [f.date !== "any", f.price !== "any", f.lang !== "any", f.sort !== "top"].filter(Boolean).length;
  const cityName = CITY_BY_ID[city].name;

  return (
    <Shell>
      <h1 className="font-display text-2xl font-bold tracking-tight lg:text-4xl">What's on in <span className="text-primary">{cityName}</span></h1>
      <div className="sticky top-[calc(env(safe-area-inset-top)+4.6rem)] z-20 -mx-3 mt-2 bg-background/95 px-3 pb-2 pt-1 backdrop-blur-sm lg:static lg:mx-0 lg:bg-transparent lg:px-0">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input type="search" aria-label="Search artists, venues and titles" placeholder="Search events, places" value={text}
              onChange={(e) => { setText(e.target.value); set({ q: e.target.value }); }} className="h-11 bg-card pl-9 pr-10 text-base" />
            {text && <button type="button" aria-label="Clear search" onClick={() => { setText(""); set({ q: "" }); }} className="absolute right-0 top-0 grid size-11 place-items-center rounded-lg text-muted-foreground hover:text-foreground"><X className="size-4" aria-hidden /></button>}
          </div>
          <Button variant="outline" aria-expanded={showFilters} aria-controls="discover-filters" onClick={() => setShowFilters(!showFilters)} className="h-11 gap-1.5 bg-card font-semibold">
            <SlidersHorizontal aria-hidden />Filters{extra > 0 && <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">{extra}</span>}
          </Button>
        </div>
        <div id="discover-filters" hidden={!showFilters} className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Picker label="Date" value={f.date} options={DATE_FILTERS} onChange={(date) => set({ date })} />
          <Picker label="Price" value={f.price} options={PRICE_FILTERS} onChange={(price) => set({ price })} />
          <Picker label="Language" value={f.lang} options={[["any", "Any language"], ...langs.map((l) => [l, l] as const)]} onChange={(lang) => set({ lang })} />
          <Picker label="Sort" value={f.sort} options={SORTS} onChange={(sort) => set({ sort })} />
        </div>
      </div>
      <div role="group" aria-label="Category" className="-mx-3 mb-4 flex gap-2 overflow-x-auto px-3 pb-1 lg:mx-0 lg:px-0">
        <Chip active={f.cat === "all"} onClick={() => set({ cat: "all" })}>All</Chip>
        {CATEGORIES.map((c) => <Chip key={c.id} active={f.cat === c.id} onClick={() => set({ cat: c.id })}>{c.label}</Chip>)}
      </div>

      {!filtered ? (
        <>
          <Featured />
          <Offers />
          {SECTIONS.map((sec) => {
            const items = local.filter((l) => sec.cats.includes(l.category) && l.id !== CONCERT_ID);
            if (items.length === 0) return null;
            return (
              <section key={sec.title} className="mb-8" aria-label={sec.title}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold">{sec.title}</h2>
                  <button type="button" onClick={() => set(sec.cats.length === 1 ? { cat: sec.see } : { q: "", cat: "all", sort: "soon" })} className="min-h-11 rounded-md px-1 text-sm font-semibold text-primary hover:underline">
                    See all{sec.cats.length === 1 ? ` ${items.length}` : ""}
                  </button>
                </div>
                <div className="-mx-3 flex gap-3 overflow-x-auto px-3 pb-2 lg:mx-0 lg:px-0">
                  {items.map((l: Listing) => <ListingCard key={l.id} listing={l} city={city} className="w-[40vw] max-w-[176px] shrink-0 sm:w-44" />)}
                </div>
              </section>
            );
          })}
        </>
      ) : (
        <section aria-label="Results">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p role="status" data-testid="result-count" className="text-sm font-semibold">{results.length} result{results.length === 1 ? "" : "s"} in {cityName}</p>
            <Button variant="ghost" className="min-h-11 text-primary" onClick={clear}>Clear search and filters</Button>
          </div>
          {results.length === 0 ? (
            <EmptyState icon={SearchX} title="Nothing matches yet">
              <p>No demo listing in {cityName} fits this search. Try fewer filters, a different word, or another city from the top bar.</p>
              <Button className="min-h-11" onClick={clear}>Clear search and filters</Button>
            </EmptyState>
          ) : (
            <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
              {results.map((l) => <ListingCard key={l.id} listing={l} city={city} />)}
            </div>
          )}
        </section>
      )}
    </Shell>
  );
}
