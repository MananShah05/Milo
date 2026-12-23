import { Link, createFileRoute } from "@tanstack/react-router";
import { BellPlus, Heart } from "lucide-react";
import { useMemo, useState } from "react";

import { LISTING_BY_ID, whenLabel, type Listing } from "@/catalog/data";
import { ListingCard } from "@/components/platform/cards";
import { EmptyState, PageTitle, Shell } from "@/components/platform/Shell";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { downloadReminder, nextStart, whereOf } from "@/platform/actions";
import { usePlatform, useSavedIds } from "@/platform/store";
import { useApp } from "@/store";

export const Route = createFileRoute("/saved")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Saved and watchlist | Milo" },
      { name: "description", content: "Your saved demo listings and watchlist, with optional reminders." },
      { property: "og:title", content: "Saved and watchlist | Milo" },
      { property: "og:description", content: "Your saved demo listings and watchlist, with optional reminders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SavedPage,
});

function SavedPage() {
  const ids = useSavedIds();
  const city = usePlatform((s) => s.city);
  const userId = usePlatform((s) => s.userId);
  const status = usePlatform((s) => s.status);
  const saved = usePlatform((s) => s.saved);
  const setRemind = usePlatform((s) => s.setRemind);
  const saving = usePlatform((s) => s.saving);
  const refresh = usePlatform((s) => s.refresh);
  const openAccount = useApp((s) => s.setAuthOpen);
  const [note, setNote] = useState<string | null>(null);
  const now = useMemo(() => Date.now(), []);
  const items = ids.map((id) => LISTING_BY_ID[id]).filter((l): l is Listing => l !== undefined);
  const groups: [string, Listing[]][] = [
    ["Watchlist", items.filter((l) => l.kind === "movie" || l.kind === "stream")],
    ["Events and experiences", items.filter((l) => l.kind === "event")],
    ["Places and deals", items.filter((l) => l.kind === "dining" || l.kind === "store")],
  ];
  const cityFor = (l: Listing) => (l.cities.includes(city) ? city : (l.cities[0] ?? city));
  return (
    <Shell>
      <PageTitle title="Saved" hint={userId ? "Kept with your account, on every device." : "Kept on this device only."} />
      {!userId && (
        <p className="mb-3 rounded-xl border bg-card px-3 py-2 text-sm text-muted-foreground">
          You're browsing as a guest. <button type="button" className="min-h-11 font-semibold text-primary underline-offset-2 hover:underline" onClick={() => openAccount(true)}>Sign in</button> to keep a list with your account. This device's list stays separate and is never copied into an account.
        </p>
      )}
      {note && <p role="status" className="mb-2 text-sm font-semibold text-primary">{note}</p>}
      {status === "loading" ? <p className="text-sm text-muted-foreground">Loading your saved items…</p> : status === "error" ? (
        <div role="alert" className="rounded-xl border bg-card px-3 py-3 text-sm">
          <p>Your saved list couldn't be loaded.</p>
          <Button variant="outline" className="mt-2 min-h-11" onClick={() => void refresh()}>Try again</Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Heart} title="Nothing saved yet">
          <p>Tap the heart on any film, event, restaurant or deal to keep it here.</p>
          <Button asChild className="min-h-11"><Link to="/">Browse Discover</Link></Button>
        </EmptyState>
      ) : groups.map(([title, list]) => list.length > 0 && (
        <section key={title} className="mb-6" aria-label={title}>
          <h2 className="mb-2 font-display text-base font-semibold">{title}</h2>
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
            {list.map((l) => {
              const start = nextStart(l, now);
              const on = saved.find((x) => x.id === l.id)?.remind ?? false;
              return (
                <div key={l.id} className="min-w-0">
                  <ListingCard listing={l} city={cityFor(l)} />
                  {start !== null && (
                    userId ? (
                      <label className="mt-1.5 flex min-h-11 items-center justify-between gap-2 rounded-lg bg-muted/60 px-2.5 text-xs font-semibold">
                        <span className="flex items-center gap-1.5"><BellPlus className="size-4 text-primary" aria-hidden />Remind me</span>
                        <Switch checked={on} aria-label={`Reminder for ${l.title}`} aria-busy={saving[l.id] !== undefined} aria-disabled={saving[l.id] !== undefined} onCheckedChange={(v) => {
                          // One change at a time for a listing; the switch moves once the change is stored.
                          if (saving[l.id]) return;
                          void setRemind(l.id, v).then((e) => setNote(e ?? (v ? `Reminder on for ${l.title}: ${whenLabel(start)}. A calendar file was downloaded.` : `Reminder off for ${l.title}.`)));
                          if (v) downloadReminder({ id: l.id, title: l.title, start, minutes: l.kind === "event" ? l.duration : 120, where: whereOf(l, cityFor(l)), note: l.tagline });
                        }} />
                      </label>
                    ) : (
                      <button type="button" className="mt-1.5 flex min-h-11 w-full items-center gap-1.5 rounded-lg bg-muted/60 px-2.5 text-xs font-semibold hover:bg-accent"
                        onClick={() => { downloadReminder({ id: l.id, title: l.title, start, minutes: l.kind === "event" ? l.duration : 120, where: whereOf(l, cityFor(l)), note: l.tagline }); setNote(`Calendar reminder downloaded for ${l.title}.`); }}>
                        <BellPlus className="size-4 text-primary" aria-hidden />Add calendar reminder
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </Shell>
  );
}
