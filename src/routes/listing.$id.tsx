import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, BellPlus, Box, Clock, Languages, MapPin, SearchX, Share2, Users, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";

import { CATEGORY_LABEL, CITY_BY_ID, LISTING_BY_ID, inr, placeOf, priceLabel, whenLabel } from "@/catalog/data";
import type { OrderInput } from "@/catalog/pricing";
import { useLoad } from "@/community/api";
import { Disclosure, Heading, Pill, Surface } from "@/components/bits";
import { Solo } from "@/components/community/Solo";
import { ListingLine } from "@/components/platform/Availability";
import { Booking, clearDraft } from "@/components/platform/Booking";
import { partyFrom, partySearch, type PartySearch } from "@/community/party";
import { Chip, Rating, SaveButton } from "@/components/platform/cards";
import { Checkout } from "@/components/platform/Checkout";
import { Poster } from "@/components/platform/Poster";
import { Reviews } from "@/components/platform/Reviews";
import { EmptyState, Shell } from "@/components/platform/Shell";
import { Button } from "@/components/ui/button";
import { downloadReminder, listingPath, mapsUrl, nextStart, share, whereOf } from "@/platform/actions";
import { usePlatform } from "@/platform/store";
import { hasVenueView } from "@/venue/layouts";

export const Route = createFileRoute("/listing/$id")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): PartySearch => partySearch(s),
  head: ({ params }) => {
    const l = LISTING_BY_ID[params.id];
    const title = l ? `${l.title} — ${CATEGORY_LABEL[l.category]} (demo) | Milo` : "Listing not found | Milo";
    const description = l ? `${l.tagline}. ${l.about}`.slice(0, 155) : "This demo listing doesn't exist.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        ...(l ? [] : [{ name: "robots", content: "noindex" }]),
      ],
    };
  },
  component: ListingPage,
});

const pillBtn = "flex min-h-11 items-center gap-1.5 rounded-full border bg-card px-3 text-sm font-semibold hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
const Back = () => (
  <Link to="/" className="mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-md pr-2 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
    <ArrowLeft className="size-4" aria-hidden />Discover
  </Link>
);

function ListingPage() {
  const { id } = Route.useParams();
  const l = LISTING_BY_ID[id];
  const city = usePlatform((s) => s.city);
  const setCity = usePlatform((s) => s.setCity);
  const setRemind = usePlatform((s) => s.setRemind);
  const userId = usePlatform((s) => s.userId);
  const [checkout, setCheckout] = useState<OrderInput | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [placedKey, setPlacedKey] = useState(0);
  const [venueOpen, setVenueOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const now = useMemo(() => Date.now(), []);
  const search = Route.useSearch();
  const group = useLoad("plan", search.plan && search.party ? { id: search.plan } : null, search.plan ?? "");
  // A group booking started from a plan: only for its host and accepted members, and only for this listing.
  const party = useMemo(() => partyFrom(group.data?.plan, id, search), [group.data, search, id]);

  if (!l) {
    return (
      <Shell>
        <Back />
        <EmptyState icon={SearchX} title="This listing isn't here">
          <p>It may have been removed from the demo, or the link is incomplete.</p>
          <Button asChild className="min-h-11"><Link to="/">Back to Discover</Link></Button>
        </EmptyState>
      </Shell>
    );
  }
  const here = l.cities.includes(city);
  const place = placeOf(l, city);
  const start = nextStart(l, now);
  const remind = () => {
    if (start === null) return;
    downloadReminder({ id: l.id, title: l.title, start, minutes: l.kind === "event" ? l.duration : 120, where: here ? whereOf(l, city) : "", note: l.tagline });
    setNote("Calendar reminder downloaded.");
    // Say it is kept with the account only once that has been stored.
    if (userId) void setRemind(l.id, true).then((e) => setNote(e === null ? "Calendar reminder downloaded and kept with your saved items." : "Calendar reminder downloaded, but it couldn't be kept with your saved items. Try again in a moment."));
  };
  const facts: string[] = [
    ...(l.kind === "movie" ? [`${Math.floor(l.runtime / 60)}h ${l.runtime % 60}m`, l.formats.join(" · ")] : []),
    ...(l.kind === "stream" ? [`${l.runtime} min`, String(l.year)] : []),
    ...(l.kind === "event" ? [`About ${Math.round((l.duration / 60) * 10) / 10} h`] : []),
    ...(l.kind === "dining" ? [`${inr(l.costForTwo)} for two`, l.pureVeg ? "Pure veg" : "Veg and non-veg"] : []),
  ];

  return (
    <Shell>
      <Back />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-8 lg:gap-y-6">
          <section className="grid min-w-0 grid-cols-[112px_minmax(0,1fr)] gap-3 sm:grid-cols-[168px_minmax(0,1fr)] sm:gap-4 lg:col-start-1">
            <Poster listing={l} eager className="aspect-[2/3] w-full rounded-xl" />
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{CATEGORY_LABEL[l.category]}<Pill tone="warn" className="normal-case tracking-normal">Demo listing</Pill></p>
              <h1 className="mt-1 font-display text-2xl font-bold leading-tight lg:text-4xl">{l.title}</h1>
              <p className="text-sm text-muted-foreground">{l.tagline}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <Rating value={l.rating} votes={l.votes} />
                <span className="text-sm font-semibold">{priceLabel(l)}</span>
              </div>
              {here && <ListingLine listing={l} city={city} className="mt-1.5" />}
              <div className="mt-2 flex flex-wrap items-center gap-1">
                <SaveButton listing={l} buttonClassName="border bg-card" />
                <button type="button" aria-label={`Share ${l.title}`} onClick={() => void share(l.title, `${l.title} — ${l.tagline} (demo listing on Milo)`, listingPath(l.id)).then((m) => setNote(m || null))}
                  className="grid size-11 place-items-center rounded-full border bg-card hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"><Share2 className="size-5" aria-hidden /></button>
                {start !== null && (
                  <button type="button" onClick={remind} className="flex min-h-11 items-center gap-1.5 rounded-full border bg-card px-3 text-sm font-semibold hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                    <BellPlus className="size-4" aria-hidden />Remind me
                  </button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {here && hasVenueView(l) && (
                  <button type="button" data-testid="header-venue" onClick={() => setVenueOpen(true)} className={pillBtn}><Box className="size-4 text-primary" aria-hidden />3D venue view</button>
                )}
                {l.kind === "event" && l.concert && <Link to="/concert" className={pillBtn}><Box className="size-4 text-primary" aria-hidden />3D venue view</Link>}
                {l.kind !== "stream" && <Link to="/plans" search={{ listing: l.id }} data-testid="plan-together" className={pillBtn}><UsersRound className="size-4 text-primary" aria-hidden />Plan together</Link>}
              </div>
              {note && <p role="status" className="mt-1 text-xs font-semibold text-primary">{note}</p>}
            </div>
          </section>

        <div className="min-w-0 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {here ? <Booking listing={l} city={city} onCheckout={setCheckout} refreshKey={refreshKey} placedKey={placedKey} venueOpen={venueOpen} setVenueOpen={setVenueOpen} party={party} /> : (
            <Surface>
              <Heading>Not in {CITY_BY_ID[city].name}</Heading>
              <p className="mb-2 text-sm text-muted-foreground">This demo listing is available in these cities. Choosing one changes your city.</p>
              <div className="flex flex-wrap gap-2">{l.cities.map((c) => <Chip key={c} active={false} onClick={() => setCity(c)}>{CITY_BY_ID[c].name}</Chip>)}</div>
            </Surface>
          )}
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:col-start-1">
          <Surface>
            <Heading>About</Heading>
            <p className="text-sm text-muted-foreground">{l.about}</p>
            <ul className="mt-2.5 grid gap-1.5 text-sm">
              {facts.length > 0 && <li className="flex items-start gap-2"><Clock className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />{facts.join(" · ")}</li>}
              {l.languages.length > 0 && <li className="flex items-start gap-2"><Languages className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />{l.languages.join(", ")}</li>}
              {l.people.length > 0 && <li className="flex items-start gap-2"><Users className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />{l.people.join(", ")}</li>}
              {start !== null && <li className="flex items-start gap-2"><BellPlus className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />Next: {whenLabel(start)}</li>}
            </ul>
            <p className="mt-2 flex flex-wrap gap-1.5">{l.tags.map((t) => <Pill key={t}>{t}</Pill>)}{l.age && <Pill>{l.age}</Pill>}</p>
          </Surface>

          {l.kind === "dining" && (
            <Surface>
              <Heading aside={<Pill tone="warn">Demo menu</Pill>}>Menu</Heading>
              {l.menu.map((sec, i) => (
                <Disclosure key={sec.section} title={sec.section} defaultOpen={i === 0}>
                  <ul className="grid gap-1.5">
                    {sec.items.map(([name, price, veg]) => (
                      <li key={name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                        <span className="flex items-center gap-2 text-foreground"><span aria-label={veg ? "Vegetarian" : "Non-vegetarian"} className={`size-2.5 shrink-0 rounded-full ${veg ? "bg-primary" : "bg-destructive"}`} />{name}</span>
                        <span className="font-semibold tabular-nums text-foreground">{inr(price)}</span>
                      </li>
                    ))}
                  </ul>
                </Disclosure>
              ))}
            </Surface>
          )}

          {l.kind !== "stream" && here && (
            <Surface>
              <Heading>Where</Heading>
              <p className="flex items-start gap-2 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden /><span><span className="font-semibold">{l.kind === "movie" ? "Cinemas across the city" : place.name}</span><br /><span className="text-muted-foreground">{l.kind === "movie" ? CITY_BY_ID[city].name : `${place.area}, ${l.kind === "event" && l.concert ? "" : CITY_BY_ID[city].name}`.replace(/, $/, "")}</span></span></p>
              {hasVenueView(l) && <Button variant="outline" className="mt-2.5 min-h-11 w-full" onClick={() => setVenueOpen(true)}><Box aria-hidden />Venue layout, zones and routes</Button>}
              {l.kind !== "movie" && (
                <>
                  <Button asChild variant="outline" className="mt-2.5 min-h-11 w-full">
                    {l.kind === "event" && l.concert ? <Link to="/concert">Venue map and directions</Link> : <a href={mapsUrl(place.area, CITY_BY_ID[city].name)} target="_blank" rel="noreferrer">Directions to {place.area}</a>}
                  </Button>
                  {!(l.kind === "event" && l.concert) && <p className="mt-1.5 text-xs text-muted-foreground">The venue is fictional, so the map opens the neighbourhood only.</p>}
                </>
              )}
            </Surface>
          )}
          {here && l.kind !== "stream" && l.kind !== "store" && <Solo listing={l} />}
          <Reviews listing={l} />
        </div>

      </div>
      {/* Room for the fixed total bar on phones, so nothing at the end of the page hides behind it. */}
      <div className="h-20 lg:hidden" aria-hidden />
      <Checkout input={checkout} group={party ? `Group booking for the plan “${party.title}”: ${party.n} people${party.who.length ? ` (${party.who.map((h) => `@${h}`).join(", ")})` : ""}. You are the only buyer; nobody else is charged and your tickets stay private to you.` : null} onClose={() => { setCheckout(null); setRefreshKey((k) => k + 1); }} onPlaced={() => { clearDraft(l.id); setPlacedKey((k) => k + 1); }} />
    </Shell>
  );
}
