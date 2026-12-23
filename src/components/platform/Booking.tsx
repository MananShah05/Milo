// The choosing step of each journey: showtime and seats, date and tier, table or bill, deal, rent or buy.
// Choices are remembered for the visit, the total with fees is always in view, and one button
// names the next thing to do. Each journey hands a plain order to the shared checkout.
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Box, Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import {
  DINING_DAYS, FOOD, MOVIE_DAYS, SEATS_PER_ROW, SEAT_CLASS_LABEL, SEAT_ROWS, cinemasIn, clock, dayKey, dayLabel, inr, isSeat, seatClass, seatPrice, showKeyOf,
  placeOf, showsFor, type CityId, type Dining, type EventListing, type Listing, type Movie, type SeatClass, type Store, type Stream,
} from "@/catalog/data";
import { bookable, dealUnit, eventUnit, leftText, openChoices, showUnit, snapshot, soldSeats, tableUnit, type Availability, type Choice, type Snapshot } from "@/catalog/demand";
import type { Party } from "@/community/party";
import { AISLE_AFTER, seatsNearby, seatsTogether, type SeatOption } from "@/catalog/together";
import { MAX_TICKETS, quote, type OrderInput, type QuoteResult } from "@/catalog/pricing";
import { Disclosure, Heading, Pill, Surface } from "@/components/bits";
import { AvailabilityStrip, ConcertStrip } from "@/components/platform/Availability";
import { Chip, Stepper } from "@/components/platform/cards";
import { Button } from "@/components/ui/button";
import { VenueViewer } from "@/components/venue/VenueViewer";
import { Input } from "@/components/ui/input";
import { useNow } from "@/hooks/useNow";
import { takenSeats } from "@/lib/orders.functions";
import { cn } from "@/lib/utils";
import { useBuyerCtx, usePlatform } from "@/platform/store";
import { cinemaLayout, eventLayout } from "@/venue/layouts";

interface Props<L> {
  listing: L;
  city: CityId;
  onCheckout: (input: OrderInput) => void;
  /** Changes when a checkout closes, so availability is read again. */
  refreshKey: number;
  /** Changes when an order is confirmed, so used-up choices are cleared. */
  placedKey: number;
  venueOpen: boolean;
  setVenueOpen: (open: boolean) => void;
  /** A group from a plan that one person is booking for. */
  party?: Party | null;
}
const PartyNote = ({ party, children }: { party: Party; children: ReactNode }) => (
  <div data-testid="party-note" className="mb-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
    <p className="font-semibold">Booking for {party.n} from “{party.title}”</p>
    <p className="text-xs text-muted-foreground">{children} You book and pay (simulated) for everyone; the limit stays {MAX_TICKETS} tickets per account.</p>
  </div>
);
const KIND_TEXT: Record<SeatOption["kind"], string> = { together: "Side by side", aisle: "Same row, either side of the aisle", rows: "Two rows, one behind the other" };
const seatRange = (seats: string[]) => {
  const rows = [...new Set(seats.map((x) => x.charAt(0)))];
  return rows.map((r) => { const ns = seats.filter((x) => x.charAt(0) === r).map((x) => Number(x.slice(1))).sort((a, b) => a - b); return `Row ${r}, ${ns.length > 1 ? `seats ${ns[0]}–${ns[ns.length - 1]}` : `seat ${ns[0]}`}`; }).join(" + ");
};
const VenueButton = ({ onClick, hint }: { onClick: () => void; hint: string }) => (
  <button type="button" data-testid="open-venue" onClick={onClick} className="mt-2 grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-left text-sm font-semibold hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
    <Box className="size-4 text-primary" aria-hidden />
    <span className="min-w-0">3D venue view <span className="block truncate text-xs font-normal text-muted-foreground">{hint}</span></span>
  </button>
);
const NO_EXTRAS = { coupon: null, giftCode: null };
const draftKey = (id: string) => `encore-atlas:draft:${id}`;
export const clearDraft = (id: string) => {
  try {
    window.sessionStorage.removeItem(draftKey(id));
  } catch {
    /* storage unavailable */
  }
};
/** Choices for one listing, kept for this visit so editing, signing in or reloading doesn't lose them. */
function useDraft<T extends object>(id: string, init: T): [T, (patch: Partial<T>) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.sessionStorage.getItem(draftKey(id));
      const saved: unknown = raw ? JSON.parse(raw) : null;
      return saved && typeof saved === "object" && !Array.isArray(saved) ? { ...init, ...(saved as Partial<T>) } : init;
    } catch {
      return init;
    }
  });
  const patch = (p: Partial<T>) =>
    setValue((cur) => {
      const next = { ...cur, ...p };
      try {
        window.sessionStorage.setItem(draftKey(id), JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  return [value, patch];
}
const str = (v: unknown) => (typeof v === "string" ? v : "");
const int = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback);
/** The clock every strip shares, with a fallback for the first paint. */
function useClock() {
  const first = useMemo(() => Date.now(), []);
  return useNow() || first;
}
const goTo = (ref: RefObject<HTMLElement | null>) => window.setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
const limited = (snap: Snapshot): Availability => ({ kind: "limited", snap });
const feeNote = (q: QuoteResult | null) => (q?.ok ? (q.fees > 0 ? (q.benefits.includes("fee_waiver") ? "Booking fee waived" : `incl. ${inr(q.fees)} fees and GST`) : "No booking fee") : "");

const Row = ({ children }: { children: ReactNode }) => <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">{children}</div>;
function Step({ n, done, children, innerRef }: { n: number; done: boolean; children: ReactNode; innerRef?: RefObject<HTMLHeadingElement | null> }) {
  return (
    <h3 ref={innerRef} className="mb-1.5 mt-4 flex scroll-mt-28 items-center gap-2 text-sm font-semibold first:mt-0">
      <span className={cn("grid size-5 place-items-center rounded-full text-[11px] font-bold", done ? "bg-primary text-primary-foreground" : "border border-input text-muted-foreground")}>
        {done ? <Check className="size-3" aria-label="Done" /> : n}
      </span>
      {children}
    </h3>
  );
}

/** Total and the one next action: fixed above the bottom navigation on phones, in the panel on desktop. */
function ActionBar({ progress, total, note, warn, label, onClick, disabled }: { progress?: string; total: string; note?: string; warn?: string | null; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <div data-testid="booking-bar" className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-20 border-t bg-card px-3 py-2 lg:static lg:z-auto lg:mt-4 lg:border-t lg:px-0 lg:pb-0 lg:pt-3">
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          {progress && <p className="truncate text-[11px] font-medium text-muted-foreground">{progress}</p>}
          <p data-testid="booking-total" className="truncate font-display text-base font-bold tabular-nums leading-tight">{total}</p>
          {warn ? <p role="alert" className="text-[11px] font-semibold leading-tight text-warning">{warn}</p> : note ? <p className="truncate text-[11px] text-muted-foreground">{note}</p> : null}
        </div>
        <Button data-testid="booking-next" className="min-h-12 max-w-[11.5rem] whitespace-normal px-4 text-base font-bold leading-tight" disabled={disabled === true} onClick={onClick}>{label}</Button>
      </div>
    </div>
  );
}

/** Other dates or times that can still be booked, offered when the chosen one cannot. */
function Alternatives({ title, choices, name, onPick, category }: { title: string; choices: (Choice & { snap: Snapshot })[]; name?: (c: Choice) => string; onPick: (c: Choice) => void; category: string }) {
  return (
    <div data-testid="alternatives" className="mt-3 rounded-lg border border-dashed px-3 py-2.5 text-sm">
      <p className="font-semibold">{title}</p>
      {choices.length > 0 ? (
        <>
          <p className="text-xs text-muted-foreground">Still available in this demo:</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {choices.map((c) => (
              <button key={c.unit.key} type="button" onClick={() => onPick(c)} className="min-h-11 rounded-lg border bg-card px-3 py-1 text-left text-xs font-semibold leading-tight hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                <span className="block text-sm">{c.unit.label}</span>
                <span className="font-normal text-muted-foreground">{name ? `${name(c)} · ` : ""}{leftText(c.snap)}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Nothing else is open for this listing right now.</p>
      )}
      <Link to="/" search={{ cat: category }} className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-primary underline-offset-2 hover:underline">Browse similar listings</Link>
    </div>
  );
}

function MovieBooking({ listing: m, city, onCheckout, refreshKey, placedKey, venueOpen, setVenueOpen, party }: Props<Movie>) {
  const now = useClock();
  const today = dayKey(now);
  const dates = useMemo(() => Array.from({ length: MOVIE_DAYS }, (_, i) => dayKey(Date.parse(`${today}T12:00:00+05:30`), i)), [today]);
  const cinemas = useMemo(() => cinemasIn(city), [city]);
  const [draft, set] = useDraft(m.id, { date: "", cinemaId: "", time: "", seats: [] as string[], food: {} as Record<string, number> });
  const [held, setHeld] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const userId = usePlatform((s) => s.userId);
  const readTaken = useServerFn(takenSeats);
  const seatsRef = useRef<HTMLHeadingElement>(null);
  const showsRef = useRef<HTMLHeadingElement>(null);

  const open = useMemo(() => (m.status === "now" ? openChoices(m, city, now, 60) : []), [m, city, now]);
  const date = dates.includes(str(draft.date)) ? str(draft.date) : (open[0]?.date ?? dates[0] ?? "");
  const cinema = cinemas.find((c) => c.id === draft.cinemaId);
  const show = cinema ? showsFor(m, cinema.id, date).find((s) => s.time === draft.time) : undefined;
  const showKey = cinema && show ? showKeyOf(m.id, cinema.id, date, show.time) : null;
  const sold = useMemo(() => (showKey ? soldSeats(showKey, now) : new Set<string>()), [showKey, now]);
  const snap = showKey ? snapshot(showUnit(showKey, now), now, held.filter((s) => !sold.has(s)).length) : null;
  const pick = show && snap && bookable(snap) ? show : undefined;
  const wanted = Array.isArray(draft.seats) ? draft.seats.filter((s): s is string => typeof s === "string" && isSeat(s)) : [];
  const seats = pick ? wanted.filter((s) => !sold.has(s) && !held.includes(s)) : [];
  const lost = pick ? wanted.filter((s) => !seats.includes(s)) : [];
  const food = useMemo(() => Object.fromEntries(FOOD.map((f) => [f.id, int((draft.food as Record<string, unknown> | null)?.[f.id], 0, 6, 0)])), [draft.food]);
  const ctx = useBuyerCtx(null, held);
  const format = pick?.format ?? m.formats[0] ?? "2D";
  const layout = useMemo(() => cinemaLayout({ classic: seatPrice("classic", format), prime: seatPrice("prime", format), recliner: seatPrice("recliner", format) }), [format]);
  const [zoneView, setZoneView] = useState<string | null>(null);
  const viewSeats = useMemo(() => (pick ? { chosen: seats, sold: new Set([...sold, ...held]) } : null), [pick, seats, sold, held]);
  const input: OrderInput | null = pick && cinema && seats.length > 0 ? { kind: "movie", listingId: m.id, city, cinemaId: cinema.id, date, time: pick.time, seats, food } : null;
  const q = useMemo(() => (input ? quote(input, NO_EXTRAS, ctx) : null), [input, ctx]);

  useEffect(() => {
    setHeld([]);
    if (!showKey || !userId) return;
    let live = true;
    readTaken({ data: { showKey } }).then((s) => { if (live) setHeld(s); }).catch(() => undefined);
    return () => { live = false; };
  }, [showKey, userId, refreshKey, readTaken]);
  useEffect(() => {
    if (placedKey > 0) set({ seats: [], food: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placedKey]);

  useEffect(() => {
    if (party?.date && dates.includes(party.date) && draft.date !== party.date) set({ date: party.date, cinemaId: "", time: "", seats: [] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [party?.key]);
  const gone = useMemo(() => new Set([...sold, ...held]), [sold, held]);
  const together = useMemo(() => (party && pick ? seatsTogether(gone, party.n) : []), [party, pick, gone]);
  const nearby = useMemo(() => (party && pick && together.length === 0 ? seatsNearby(gone, party.n) : []), [party, pick, together, gone]);

  if (m.status === "upcoming") {
    return (
      <Surface>
        <Heading>In cinemas {dayLabel(dayKey(now, m.inDays ?? 0))}</Heading>
        <AvailabilityStrip a={{ kind: "soon" }} className="mb-2" />
        <p className="text-sm text-muted-foreground">Booking opens closer to release. Save it to your watchlist or add a reminder above.</p>
      </Surface>
    );
  }
  const toggle = (seat: string) => {
    setNote(null);
    if (seats.includes(seat)) return set({ seats: seats.filter((s) => s !== seat) });
    if (seats.length >= MAX_TICKETS) return setNote(`You can choose up to ${MAX_TICKETS} seats per show.`);
    set({ seats: [...seats, seat] });
  };
  const choose = (c: { date: string; time: string; cinemaId?: string }) => {
    set({ date: c.date, cinemaId: c.cinemaId ?? "", time: c.time, seats: [] });
    setNote(null);
    goTo(seatsRef);
  };
  const dayOpen = (d: string) => open.some((c) => c.date === d);
  const foodTotal = FOOD.reduce((n, f) => n + f.price * (food[f.id] ?? 0), 0);
  const from = seatPrice("classic", pick?.format ?? m.formats[0] ?? "2D");
  return (
    <Surface>
      <Heading aside={<Pill tone="warn">Demo showtimes</Pill>}>Book tickets</Heading>
      {party && <PartyNote party={party}>Choose a showtime and we'll look for {party.n} seats side by side.</PartyNote>}
      <Step n={1} done>Date</Step>
      <Row>{dates.map((d, i) => <Chip key={d} active={d === date} disabled={!dayOpen(d)} label={`${i === 0 ? "Today" : dayLabel(d)}${dayOpen(d) ? "" : ", nothing left to book"}`} onClick={() => { set({ date: d }); setNote(null); }}>{i === 0 ? "Today" : dayLabel(d)}</Chip>)}</Row>
      <VenueButton onClick={() => setVenueOpen(true)} hint={pick ? "This hall with your seats, the view from each row, exits and snacks" : "The hall, the view from each row, exits and snacks"} />
      <VenueViewer open={venueOpen} onClose={() => setVenueOpen(false)} layout={layout} title={m.title} context={pick && cinema && snap ? `${cinema.name}, ${cinema.area} · ${snap.label} · ${pick.format}` : "Choose a showtime to see which seats are taken"} selected={zoneView ?? (seats[0] ? seatClass(seats[0]) : null)} onSelect={setZoneView} seats={viewSeats} />
      {!dayOpen(date) && <Alternatives title="Nothing left to book on this day." choices={open.slice(0, 3)} name={(c) => cinemas.find((x) => x.id === c.cinemaId)?.name ?? ""} onPick={choose} category="movies" />}
      <Step n={2} done={Boolean(pick)} innerRef={showsRef}>Cinema and showtime</Step>
      <ul className="grid gap-2.5">
        {cinemas.map((c) => {
          const shows = showsFor(m, c.id, date);
          return (
            <li key={c.id} className="border-t pt-2.5 first:border-t-0 first:pt-0">
              <p className="text-sm font-semibold">{c.name} <span className="font-normal text-muted-foreground">· {c.area}</span></p>
              {shows.length === 0 ? <p className="mt-1 text-xs text-muted-foreground">No shows on this day.</p> : (
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {shows.map((s) => {
                    const sn = snapshot(showUnit(showKeyOf(m.id, c.id, date, s.time), now), now);
                    const state = sn.outlook.kind === "closed" ? "started" : sn.outlook.kind === "soldout" ? "sold out" : "";
                    const on = cinema?.id === c.id && pick?.time === s.time;
                    return (
                      <button key={s.time} type="button" aria-pressed={on} disabled={state !== ""} aria-label={`${c.name}, ${clock(s.time)}, ${s.language}, ${s.format}${state ? `, ${state}` : `, ${leftText(sn)}`}`}
                        onClick={() => choose({ date, cinemaId: c.id, time: s.time })}
                        className={cn("min-h-11 rounded-lg border px-2.5 py-1 text-left text-xs font-semibold leading-tight focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45", on ? "border-primary/50 bg-accent text-primary" : "bg-card hover:bg-accent")}>
                        <span className="block text-sm">{clock(s.time)}</span>{state === "sold out" ? "Sold out" : `${s.language} · ${s.format}`}
                      </button>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {show && !pick && <Alternatives title="That show is sold out or has started." choices={open.filter((c) => c.unit.key !== showKey).slice(0, 3)} name={(c) => cinemas.find((x) => x.id === c.cinemaId)?.name ?? ""} onPick={choose} category="movies" />}
      {pick && showKey && snap && (
        <>
          <Step n={3} done={seats.length > 0} innerRef={seatsRef}>Seats <span className="font-normal text-muted-foreground">(up to {MAX_TICKETS})</span></Step>
          <AvailabilityStrip a={limited(snap)} className="mb-2" />
          {party && (
            <div data-testid="together" className="mb-2 rounded-lg border border-dashed p-2.5">
              <p className="text-sm font-semibold">{together.length > 0 ? `${party.n} seats side by side` : `No ${party.n} seats side by side are left for this show`}</p>
              <p className="text-xs text-muted-foreground">{together.length > 0 ? "One row, not split by the aisle. Tap one to choose it, then change seats below if you like." : nearby.length > 0 ? "These keep you close. Or pick another showtime above." : "Pick another showtime above, or choose seats one by one."}</p>
              <div className="mt-1.5 grid gap-1.5">
                {[...together, ...nearby].map((o) => (
                  <button key={o.seats.join()} type="button" data-testid="together-option" aria-pressed={o.seats.every((x) => seats.includes(x)) && seats.length === o.seats.length} onClick={() => { set({ seats: o.seats }); setNote(null); }}
                    className={cn("grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-sm hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", o.seats.every((x) => seats.includes(x)) && seats.length === o.seats.length ? "border-primary/50 bg-accent" : "bg-card")}>
                    <span className="min-w-0"><span className="block font-semibold">{seatRange(o.seats)}</span><span className="block text-xs text-muted-foreground">{KIND_TEXT[o.kind]} · {SEAT_CLASS_LABEL[o.cls]}</span></span>
                    <span className="font-semibold tabular-nums">{inr(seatPrice(o.cls, pick.format) * o.seats.length)}</span>
                  </button>
                ))}
              </div>
              {together.length === 0 && <Alternatives title="Other shows with seats left" choices={open.filter((c) => c.unit.key !== showKey && c.snap.remaining >= party.n).slice(0, 3)} name={(c) => cinemas.find((x) => x.id === c.cinemaId)?.name ?? ""} onPick={choose} category="movies" />}
            </div>
          )}
          <div data-testid="seat-grid" className="rounded-lg border p-2">
            <p className="mx-auto mb-2 w-3/4 rounded-b-xl border-b-2 border-foreground/50 pb-0.5 text-center text-[11px] font-medium text-muted-foreground">Screen this way</p>
            {(["classic", "prime", "recliner"] as SeatClass[]).map((cls) => (
              <div key={cls} className="mb-2">
                <p className="mb-1 text-[11px] font-semibold text-muted-foreground">{SEAT_CLASS_LABEL[cls]} · {inr(seatPrice(cls, pick.format))}</p>
                {SEAT_ROWS.filter((r) => seatClass(r) === cls).map((r) => (
                  <div key={r} className="mb-1 grid grid-cols-[14px_repeat(6,minmax(0,1fr))_8px_repeat(6,minmax(0,1fr))] items-center gap-[3px]">
                    <span className="text-[11px] font-semibold text-muted-foreground">{r}</span>
                    {Array.from({ length: SEATS_PER_ROW }, (_, i) => {
                      const seat = `${r}${i + 1}`;
                      const gone = sold.has(seat) || held.includes(seat);
                      const on = seats.includes(seat);
                      return (
                        <button key={seat} style={i === AISLE_AFTER ? { gridColumnStart: AISLE_AFTER + 3 } : undefined} type="button" disabled={gone} aria-pressed={on} aria-label={`Seat ${seat}, ${SEAT_CLASS_LABEL[cls]}, ${gone ? "unavailable" : inr(seatPrice(cls, pick.format))}`}
                          onClick={() => toggle(seat)}
                          className={cn("aspect-square rounded-[5px] border text-[10px] font-semibold tabular-nums focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                            gone ? "cursor-not-allowed border-transparent bg-muted text-muted-foreground/60 line-through" : on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-accent")}>
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <li className="flex items-center gap-1"><span className="size-3 rounded-[3px] border border-input bg-card" />Available</li>
              <li className="flex items-center gap-1"><span className="size-3 rounded-[3px] bg-primary" />Selected</li>
              <li className="flex items-center gap-1"><span className="size-3 rounded-[3px] bg-muted" />Unavailable (simulated)</li>
              <li>Aisle between seats {AISLE_AFTER} and {AISLE_AFTER + 1}</li>
            </ul>
          </div>
          {lost.length > 0 && <p role="status" className="mt-1.5 text-sm font-semibold text-warning">Seat {lost.join(", ")} is no longer available here (simulated). Choose another.</p>}
          {note && <p role="alert" className="mt-1.5 text-sm font-semibold text-warning">{note}</p>}
          <div className="mt-3">
            <Disclosure title={<>Add snacks <span className="font-normal text-muted-foreground">(optional{foodTotal ? ` · ${inr(foodTotal)}` : ""})</span></>}>
              <ul className="grid gap-2">
                {FOOD.map((f) => (
                  <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <span className="text-sm text-foreground">{f.name} <span className="text-muted-foreground">· {inr(f.price)}</span></span>
                    <Stepper label={f.name} value={food[f.id] ?? 0} min={0} max={6} onChange={(n) => set({ food: { ...food, [f.id]: n } })} />
                  </li>
                ))}
              </ul>
            </Disclosure>
          </div>
        </>
      )}
      {!pick ? (
        <ActionBar progress="Step 2 of 3" total={`From ${inr(from)} a seat`} note="Fees are shown before you confirm" label="Choose showtime" onClick={() => goTo(showsRef)} disabled={open.length === 0} />
      ) : !input || !q ? (
        <ActionBar progress="Step 3 of 3" total={`From ${inr(from)} a seat`} note={`${clock(pick.time)} · ${cinema?.name ?? ""}`} label="Choose seats" onClick={() => goTo(seatsRef)} />
      ) : (
        <ActionBar progress={`${seats.length} seat${seats.length === 1 ? "" : "s"} · ${clock(pick.time)}`} total={q.ok ? `${inr(q.total)} total` : "—"} note={feeNote(q)} warn={q.ok ? null : q.error} label="Continue" disabled={!q.ok} onClick={() => onCheckout(input)} />
      )}
    </Surface>
  );
}

function EventBooking({ listing: e, city, onCheckout, venueOpen, setVenueOpen, party }: Props<EventListing>) {
  const now = useClock();
  const today = dayKey(now);
  const dates = useMemo(() => e.days.map((d) => dayKey(Date.parse(`${today}T12:00:00+05:30`), d)), [e, today]);
  const [draft, set] = useDraft(e.id, { date: "", slot: "", tierId: "", qty: 1 });
  const slotRef = useRef<HTMLHeadingElement>(null);
  const open = useMemo(() => (e.concert ? [] : openChoices(e, city, now, 80)), [e, city, now]);
  const ctx = useBuyerCtx(null);
  const date = dates.includes(str(draft.date)) ? str(draft.date) : (open[0]?.date ?? dates[0] ?? "");
  const openToday = open.filter((c) => c.date === date);
  const time = !e.slots ? e.time : e.slots.includes(str(draft.slot)) ? str(draft.slot) : openToday.length === 1 ? (openToday[0]?.time ?? null) : null;
  const snap = time && date && !e.concert ? snapshot(eventUnit(e, city, date, time, now), now) : null;
  const tier = e.tiers.find((t) => t.id === draft.tierId && !t.soldOut) ?? e.tiers.find((t) => !t.soldOut);
  const max = Math.max(1, Math.min(MAX_TICKETS, snap?.remaining ?? MAX_TICKETS));
  const qty = int(draft.qty, 1, max, 1);
  const can = Boolean(snap && bookable(snap) && tier);
  const input: OrderInput | null = can && tier && time ? { kind: "event", listingId: e.id, city, date, slot: e.slots ? time : null, tierId: tier.id, qty } : null;
  const q = useMemo(() => (input ? quote(input, NO_EXTRAS, ctx) : null), [input, ctx]);
  const layout = useMemo(() => eventLayout(e), [e]);
  const [zoneView, setZoneView] = useState<string | null>(null);
  useEffect(() => {
    if (party) set({ qty: party.n, ...(party.date && dates.includes(party.date) ? { date: party.date, slot: "" } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [party?.key]);

  if (e.concert) {
    return (
      <Surface>
        <Heading>Book on the concert page</Heading>
        <ConcertStrip className="mb-2" />
        {party && <PartyNote party={party}>The concert page opens on tickets with {party.n} already chosen. One section keeps you in the same area; places inside a section aren't reserved, so being next to each other isn't guaranteed.</PartyNote>}
        <p className="text-sm text-muted-foreground">This show has its own 3D venue map, section picker, live sales and travel planner.</p>
        <Button asChild className="mt-3 min-h-12 w-full text-base font-bold">{party ? <Link data-testid="concert-group-go" to="/concert" search={{ plan: party.key, party: party.n, ...(party.who.length ? { who: party.who.join(",") } : {}) }}>Book {party.n} on the concert page</Link> : <Link to="/concert">Open the concert</Link>}</Button>
      </Surface>
    );
  }
  const dayOpen = (d: string) => open.some((c) => c.date === d);
  const pickChoice = (c: Choice) => set({ date: c.date, slot: e.slots ? c.time : "" });
  const steps = e.slots ? 4 : 3;
  return (
    <Surface>
      <Heading aside={<Pill tone="warn">Demo availability</Pill>}>Book tickets</Heading>
      {party && !e.concert && <PartyNote party={party}>{snap && snap.remaining < party.n ? `Only ${snap.remaining} left on this date, so pick another date for all ${party.n}.` : `One ticket type puts all ${party.n} of you in the same section. Places inside a section aren't reserved, so being next to each other isn't guaranteed: arrive together.`}</PartyNote>}
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs"><span className="font-semibold">Age rule: </span>{e.age}</p>
      <Step n={1} done>Date</Step>
      <Row>{dates.map((d) => <Chip key={d} active={d === date} disabled={!dayOpen(d)} label={`${dayLabel(d)}${dayOpen(d) ? "" : ", sold out or started"}`} onClick={() => set({ date: d, slot: "" })}>{dayLabel(d)}</Chip>)}</Row>
      {e.slots ? (
        <>
          <Step n={2} done={time !== null} innerRef={slotRef}>Entry slot</Step>
          <Row>{e.slots.map((s) => {
            const ok = openToday.some((c) => c.time === s);
            return <Chip key={s} active={s === time} disabled={!ok} label={`${clock(s)}${ok ? "" : ", sold out or started"}`} onClick={() => set({ slot: s })}>{clock(s)}</Chip>;
          })}</Row>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">Starts {clock(e.time)} · about {Math.round(e.duration / 60 * 10) / 10} hours</p>
      )}
      {snap && <AvailabilityStrip a={limited(snap)} className="mt-2" />}
      {layout && (
        <>
          <VenueButton onClick={() => setVenueOpen(true)} hint={layout.zonesAreTiers ? "See each ticket zone, the view from it, gates and amenities" : "See the site, the meeting point, gates and amenities"} />
          <VenueViewer
            open={venueOpen} onClose={() => setVenueOpen(false)} layout={layout} title={e.title}
            context={`${placeOf(e, city).name}, ${placeOf(e, city).area} · ${snap?.label ?? dayLabel(date)}`}
            selected={zoneView ?? (layout.zonesAreTiers ? (tier?.id ?? null) : null)}
            onSelect={(id) => { setZoneView(id); if (layout.zonesAreTiers && e.tiers.some((t) => t.id === id && !t.soldOut)) set({ tierId: id }); }}
            {...(layout.zonesAreTiers ? { chooseLabel: "Book {zone}" } : {})}
          />
        </>
      )}
      {((snap && !bookable(snap)) || !dayOpen(date)) && (
        <Alternatives title={snap?.outlook.kind === "closed" ? "This one has already started." : "This date is sold out in the demo."} choices={open.filter((c) => !(c.date === date && c.time === time)).slice(0, 3)} onPick={pickChoice} category={e.category} />
      )}
      <Step n={e.slots ? 3 : 2} done={Boolean(tier)}>Ticket type</Step>
      <ul className="grid gap-2" role="radiogroup" aria-label="Ticket type">
        {e.tiers.map((t) => (
          <li key={t.id}>
            <button type="button" role="radio" aria-checked={t.id === tier?.id} disabled={t.soldOut === true} onClick={() => set({ tierId: t.id })}
              className={cn("grid min-h-12 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border px-3 py-2 text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50", t.id === tier?.id ? "border-primary/50 bg-accent" : "bg-card hover:bg-accent")}>
              <span className="min-w-0"><span className="block text-sm font-semibold">{t.name}</span>{t.note && <span className="block text-xs text-muted-foreground">{t.note}</span>}</span>
              <span className="text-sm font-bold tabular-nums">{t.soldOut ? <Pill tone="danger">Sold out</Pill> : t.price === 0 ? "Free" : inr(t.price)}</span>
            </button>
          </li>
        ))}
      </ul>
      <Step n={steps} done>Tickets <span className="font-normal text-muted-foreground">(max {MAX_TICKETS} per account)</span></Step>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{tier ? `${tier.name} · ${tier.price === 0 ? "Free" : `${inr(tier.price)} each`}` : ""}</span>
        <Stepper label="Tickets" value={qty} min={1} max={max} onChange={(n) => set({ qty: n })} />
      </div>
      {!time ? (
        <ActionBar progress={`Step 2 of ${steps}`} total={tier ? `From ${tier.price === 0 ? "free" : inr(tier.price)}` : "—"} note="Fees are shown before you confirm" label="Choose entry slot" onClick={() => goTo(slotRef)} disabled={open.length === 0} warn={open.length === 0 ? "Every date is sold out or has started (simulated)." : null} />
      ) : !input || !q ? (
        <ActionBar total="Not available" warn="Sold out or started. Choose another date above." label="Sold out" disabled onClick={() => undefined} />
      ) : (
        <ActionBar progress={`${qty} × ${tier?.name ?? ""} · ${snap?.label ?? ""}`} total={q.ok ? (q.total === 0 ? "Free" : `${inr(q.total)} total`) : "—"} note={feeNote(q)} warn={q.ok ? null : q.error} label="Continue" disabled={!q.ok} onClick={() => onCheckout(input)} />
      )}
    </Surface>
  );
}

function DiningBooking({ listing: d, city, onCheckout }: Props<Dining>) {
  const now = useClock();
  const today = dayKey(now);
  const dates = useMemo(() => Array.from({ length: DINING_DAYS }, (_, i) => dayKey(Date.parse(`${today}T12:00:00+05:30`), i)), [today]);
  const [draft, set] = useDraft(d.id, { mode: "reserve", date: "", time: "", party: 2, offerId: d.offers[0]?.id ?? "", bill: "" });
  const timeRef = useRef<HTMLHeadingElement>(null);
  const billRef = useRef<HTMLInputElement>(null);
  const open = useMemo(() => openChoices(d, city, now, 400), [d, city, now]);
  const ctx = useBuyerCtx(null);
  const mode = draft.mode === "bill" ? "bill" : "reserve";
  const date = dates.includes(str(draft.date)) ? str(draft.date) : (open[0]?.date ?? dates[0] ?? "");
  const openToday = open.filter((c) => c.date === date);
  const time = openToday.some((c) => c.time === draft.time) ? str(draft.time) : openToday.length === 1 ? (openToday[0]?.time ?? null) : null;
  const snap = time ? snapshot(tableUnit(d, city, date, time, now), now) : null;
  const party = int(draft.party, 1, 12, 2);
  const offerId = d.offers.some((o) => o.id === draft.offerId) ? str(draft.offerId) : null;
  const bill = str(draft.bill);
  const amount = /^\d{1,6}$/.test(bill) ? Number(bill) : 0;
  const input: OrderInput | null =
    mode === "reserve" ? (time ? { kind: "dining", mode: "reserve", listingId: d.id, city, date, time, party, offerId } : null) : amount >= 100 ? { kind: "dining", mode: "bill", listingId: d.id, city, bill: amount, offerId } : null;
  const q = useMemo(() => (input ? quote(input, NO_EXTRAS, ctx) : null), [input, ctx]);
  const dayOpen = (x: string) => open.some((c) => c.date === x);
  return (
    <Surface>
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="Dining action">
        {(["reserve", "bill"] as const).map((x) => (
          <button key={x} type="button" role="tab" aria-selected={mode === x} onClick={() => set({ mode: x })} className={cn("min-h-11 rounded-lg text-sm font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", mode === x ? "bg-card text-primary shadow-xs" : "text-muted-foreground")}>
            {x === "reserve" ? "Reserve a table" : "Pay your bill"}
          </button>
        ))}
      </div>
      {d.offers.length > 0 && (
        <div className="mb-1 grid gap-1.5">
          {d.offers.map((o) => (
            <label key={o.id} className="flex min-h-11 items-center gap-2.5 rounded-lg bg-accent/60 px-3 py-1.5 text-sm">
              <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={offerId === o.id} onChange={(ev) => set({ offerId: ev.target.checked ? o.id : "" })} />
              <span><span className="font-semibold">{o.title}</span> <span className="text-muted-foreground">· up to {inr(o.cap)} off, demo offer</span></span>
            </label>
          ))}
        </div>
      )}
      {mode === "reserve" ? (
        <>
          <Step n={1} done>Date</Step>
          <Row>{dates.map((x, i) => <Chip key={x} active={x === date} disabled={!dayOpen(x)} label={`${i === 0 ? "Today" : dayLabel(x)}${dayOpen(x) ? "" : ", fully reserved"}`} onClick={() => set({ date: x })}>{i === 0 ? "Today" : dayLabel(x)}</Chip>)}</Row>
          <Step n={2} done={time !== null} innerRef={timeRef}>Time</Step>
          <Row>{d.slots.map((s) => {
            const ok = openToday.some((c) => c.time === s);
            return <Chip key={s} active={s === time} disabled={!ok} label={`${clock(s)}${ok ? "" : ", fully reserved or passed"}`} onClick={() => set({ time: s })}>{clock(s)}</Chip>;
          })}</Row>
          {snap && <AvailabilityStrip a={limited(snap)} className="mt-2" />}
          {openToday.length === 0 && <Alternatives title="No tables left to reserve on this day." choices={open.slice(0, 3)} onPick={(c) => set({ date: c.date, time: c.time })} category="dining" />}
          <Step n={3} done>Guests</Step>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground">Table for {party}</span>
            <Stepper label="Guests" value={party} min={1} max={12} onChange={(n) => set({ party: n })} />
          </div>
          {input && q ? (
            <ActionBar progress={`Table for ${party} · ${snap?.label ?? ""}`} total="No booking charge" note="Free to cancel before your table time" warn={q.ok ? null : q.error} label="Reserve table" disabled={!q.ok} onClick={() => onCheckout(input)} />
          ) : (
            <ActionBar progress="Step 2 of 3" total="No booking charge" note={`Table for ${party}`} label="Choose a time" onClick={() => goTo(timeRef)} disabled={open.length === 0} />
          )}
        </>
      ) : (
        <>
          <label className="mt-3 grid gap-1.5 text-sm font-semibold">
            Bill amount (₹)
            <Input ref={billRef} inputMode="numeric" placeholder="e.g. 1850" value={bill} onChange={(ev) => set({ bill: ev.target.value.replace(/[^\d]/g, "").slice(0, 6) })} className="h-12 text-lg font-semibold tabular-nums" />
          </label>
          <p className="mt-1 text-xs text-muted-foreground">Enter the amount on your printed bill. Offers are taken off here; coupons at checkout. Simulated payment.</p>
          {input && q ? (
            <ActionBar progress={q.ok && q.discount > 0 ? `Bill ${inr(amount)} · ${inr(q.discount)} off` : `Bill ${inr(amount)}`} total={q.ok ? `${inr(q.total)} to pay` : "—"} note="Simulated payment" warn={q.ok ? null : q.error} label="Continue" disabled={!q.ok} onClick={() => onCheckout(input)} />
          ) : (
            <ActionBar total="Enter your bill" note="₹100 or more" label="Enter amount" onClick={() => billRef.current?.focus()} />
          )}
        </>
      )}
    </Surface>
  );
}

function StoreBooking({ listing: s, city, onCheckout }: Props<Store>) {
  const now = useClock();
  const [draft, set] = useDraft(s.id, { dealId: "", qty: 1 });
  const listRef = useRef<HTMLUListElement>(null);
  const ctx = useBuyerCtx(null);
  const rows = s.deals.map((deal) => {
    const unit = dealUnit(s, deal, city, now);
    const snap = unit ? snapshot(unit, now) : null;
    return { deal, snap, ok: !snap || bookable(snap) };
  });
  const available = rows.filter((r) => r.ok);
  const chosen = available.find((r) => r.deal.id === draft.dealId) ?? (available.length === 1 ? available[0] : undefined);
  const max = Math.max(1, Math.min(3, chosen?.snap?.remaining ?? 3));
  const qty = int(draft.qty, 1, max, 1);
  const input: OrderInput | null = chosen ? { kind: "store", listingId: s.id, city, dealId: chosen.deal.id, qty } : null;
  const q = useMemo(() => (input ? quote(input, NO_EXTRAS, ctx) : null), [input, ctx]);
  return (
    <Surface>
      <Heading aside={<Pill tone="warn">Demo deals</Pill>}>Local deals</Heading>
      <ul ref={listRef} className="grid scroll-mt-28 gap-2" role="radiogroup" aria-label="Deal">
        {rows.map(({ deal: d, snap, ok }) => (
          <li key={d.id}>
            <button type="button" role="radio" aria-checked={chosen?.deal.id === d.id} disabled={!ok} onClick={() => set({ dealId: d.id })}
              className={cn("grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-lg border px-3 py-2.5 text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50", chosen?.deal.id === d.id ? "border-primary/50 bg-accent" : "bg-card hover:bg-accent")}>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{d.title}</span>
                <span className="block text-xs text-muted-foreground">Worth {inr(d.worth)} · valid {d.validDays} days · {d.terms}</span>
                <span className="mt-0.5 block text-[11px] font-medium text-muted-foreground">{snap ? `${leftText(snap)} this month · simulated` : "No limit in this demo"}</span>
              </span>
              <span className="text-right"><span className="block font-display text-base font-bold tabular-nums">{inr(d.pay)}</span><span className="text-xs text-muted-foreground">save {inr(d.worth - d.pay)}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {available.length === 0 && <Alternatives title="This month's vouchers are gone in the demo." choices={[]} onPick={() => undefined} category="stores" />}
      {chosen && <AvailabilityStrip a={chosen.snap ? limited(chosen.snap) : { kind: "open" }} className="mt-2" />}
      {chosen && (
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">Quantity <span className="font-normal text-muted-foreground">(up to 3)</span></span>
          <Stepper label={`Quantity of ${chosen.deal.title}`} value={qty} min={1} max={max} onChange={(n) => set({ qty: n })} />
        </div>
      )}
      {input && q && chosen ? (
        <ActionBar progress={`${qty} × ${chosen.deal.title}`} total={q.ok ? `${inr(q.total)} total` : "—"} note="No booking fee · redeem in store" warn={q.ok ? null : q.error} label="Buy voucher" disabled={!q.ok} onClick={() => onCheckout(input)} />
      ) : (
        <ActionBar total={`From ${inr(Math.min(...s.deals.map((d) => d.pay)))}`} note="No booking fee" label="Choose a deal" disabled={available.length === 0} onClick={() => goTo(listRef)} />
      )}
    </Surface>
  );
}

function StreamBooking({ listing: s, onCheckout }: Props<Stream>) {
  const orders = usePlatform((st) => st.orders);
  const now = useMemo(() => Date.now(), []);
  const [draft, set] = useDraft(s.id, { mode: "" });
  const boxRef = useRef<HTMLDivElement>(null);
  const ctx = useBuyerCtx(null);
  const owned = orders.find((o) => o.listingId === s.id && o.status === "confirmed" && (o.details["mode"] === "buy" || (typeof o.details["expires"] === "number" && o.details["expires"] > now)));
  const mode = draft.mode === "rent" || draft.mode === "buy" ? draft.mode : null;
  const input: OrderInput | null = mode ? { kind: "stream", listingId: s.id, mode } : null;
  const q = useMemo(() => (input ? quote(input, NO_EXTRAS, ctx) : null), [input, ctx]);
  return (
    <Surface>
      <Heading aside={<Pill tone="warn">Demo library</Pill>}>Watch at home</Heading>
      <AvailabilityStrip a={{ kind: "on-demand" }} className="mb-2" />
      <p className="text-sm text-muted-foreground">A fictional title: renting or buying adds it to your library, but no film is hosted or played.</p>
      {owned ? (
        <Button asChild className="mt-3 min-h-12 w-full text-base font-bold"><Link to="/orders">In your library · open My Orders</Link></Button>
      ) : (
        <>
          <div ref={boxRef} className="mt-3 grid scroll-mt-28 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Rent or buy">
            {([["rent", "Rent for 48 hours", s.rent], ["buy", "Buy and keep", s.buy]] as const).map(([id, label, price]) => (
              <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => set({ mode: id })}
                className={cn("grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", mode === id ? "border-primary/50 bg-accent" : "bg-card hover:bg-accent")}>
                {label}<span className="font-bold tabular-nums">{inr(price)}</span>
              </button>
            ))}
          </div>
          {input && q ? (
            <ActionBar progress={mode === "rent" ? "48-hour rental" : "Purchase"} total={q.ok ? (q.total === 0 ? "Free with membership" : `${inr(q.total)} total`) : "—"} note="No booking fee" warn={q.ok ? null : q.error} label="Continue" disabled={!q.ok} onClick={() => onCheckout(input)} />
          ) : (
            <ActionBar total={`Rent ${inr(s.rent)} · Buy ${inr(s.buy)}`} note="No booking fee" label="Choose rent or buy" onClick={() => goTo(boxRef)} />
          )}
        </>
      )}
    </Surface>
  );
}

export function Booking(p: Props<Listing>) {
  const l = p.listing;
  if (l.kind === "movie") return <MovieBooking {...p} listing={l} />;
  if (l.kind === "event") return <EventBooking {...p} listing={l} />;
  if (l.kind === "dining") return <DiningBooking {...p} listing={l} />;
  if (l.kind === "store") return <StoreBooking {...p} listing={l} />;
  return <StreamBooking {...p} listing={l} />;
}
