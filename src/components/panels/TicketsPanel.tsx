import { CalendarPlus, CircleCheck, Minus, Navigation, Plus, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { Disclosure, Heading, Pill, SimTag, Stat, Surface } from "@/components/bits";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Party } from "@/community/party";
import { GUIDE } from "@/content/guide";

import { PassesCard } from "./PassesCard";
import { buildIcs, downloadIcs } from "@/lib/downloads";
import {
  FEES,
  MAX_PER_BOOKING,
  estimateSellout,
  formatIST,
  formatISTSeconds,
  formatWindow,
  predictedRate,
  priceBreakdown,
  rollingRate,
  validateBooking,
  type SelloutEstimate,
  type Tick,
} from "@/sim/sales";
import { useApp, usePicks, type Booking } from "@/store";
import { EVENT, POI_BY_ID, SECTIONS, SECTION_BY_ID, formatINR, type Section } from "@/venue/model";

const FALLBACK = SECTIONS[0] as Section;
const rate = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1));

function Sparkline({ history, now, sectionId }: { history: Tick[]; now: number; sectionId: string }) {
  const bars = Array.from({ length: 20 }, () => 0);
  for (const t of history) {
    const i = 19 - Math.floor((now - t.t) / 30_000);
    if (i >= 0 && i < 20) bars[i] = (bars[i] ?? 0) + (t.by[sectionId] ?? 0);
  }
  const max = Math.max(1, ...bars);
  return (
    <svg viewBox="0 0 100 22" className="h-6 w-full" role="img" aria-label="Tickets sold in each 30 seconds over the last 10 minutes">
      {bars.map((b, i) => (
        <rect key={i} x={i * 5 + 0.6} width={3.8} y={22 - Math.max(1, (b / max) * 21)} height={Math.max(1, (b / max) * 21)} rx={0.8} className="fill-lavender" opacity={0.35 + (i / 19) * 0.65} />
      ))}
    </svg>
  );
}

function estimateText(e: SelloutEstimate, now: number) {
  if (e.kind === "soldout") return "Sold out";
  if (e.kind === "none") return e.reason;
  return formatWindow(e, now);
}

function BoxOfficeMap() {
  return (
    <svg viewBox="0 0 220 110" className="w-full rounded-lg border bg-muted/40" role="img" aria-label="Map: the box office is outside Gate 1 on the south side, on the path from the metro">
      <path d="M20 0 A 90 90 0 0 0 200 0" className="fill-secondary stroke-lavender" strokeWidth={1.5} />
      <text x={110} y={22} textAnchor="middle" className="fill-muted-foreground text-[9px] font-semibold">SAGARIKA ARENA</text>
      <rect x={98} y={80} width={24} height={8} rx={2} className="fill-primary" />
      <text x={110} y={76} textAnchor="middle" className="fill-foreground text-[9px] font-bold">Gate 1 · South</text>
      <rect x={52} y={92} width={30} height={12} rx={2} className="fill-lavender" />
      <text x={67} y={101} textAnchor="middle" className="fill-background text-[8px] font-bold">BOX</text>
      <path d="M190 106 L130 98 L112 90" fill="none" className="stroke-primary" strokeWidth={1.5} strokeDasharray="3 3" />
      <text x={190} y={98} textAnchor="middle" className="fill-foreground text-[8px] font-semibold">Metro 5 min</text>
      <path d="M84 98 L108 90" fill="none" className="stroke-primary" strokeWidth={1.5} />
    </svg>
  );
}

export function TicketsPanel({ party = null }: { party?: Party | null }) {
  const remaining = useApp((s) => s.remaining);
  const history = useApp((s) => s.history);
  const now = useApp((s) => s.now);
  const bookings = useApp((s) => s.bookings);
  const selectedId = useApp((s) => s.selectedId);
  const select = useApp((s) => s.select);
  const book = useApp((s) => s.book);
  const goTo = useApp((s) => s.goTo);
  const picks = usePicks();
  const [qty, setQty] = useState(2);
  const usedAll = useApp((st) => st.passes.length >= MAX_PER_BOOKING);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signedIn = useApp((st) => Boolean(st.user));
  const accountStatus = useApp((st) => st.accountStatus);
  const openAccount = useApp((st) => st.setAuthOpen);
  const [confirmed, setConfirmed] = useState<Booking | null>(null);

  const s = SECTION_BY_ID[selectedId ?? picks.view ?? ""] ?? FALLBACK;
  useEffect(() => setError(null), [s.id, qty]);

  const left = remaining[s.id] ?? 0;
  const roll = rollingRate(history, now, s.id);
  const pred = predictedRate(history, now, s.id);
  const est = estimateSellout(left, pred, now);
  const totalLeft = SECTIONS.reduce((a, x) => a + (remaining[x.id] ?? 0), 0);
  const rollAll = rollingRate(history, now);
  const predAll = predictedRate(history, now);
  const estAll = estimateSellout(totalLeft, predAll, now);
  const held = useApp((st) => st.passes.length);
  const problem = validateBooking({ remaining: left, qty, alreadyBooked: held });
  const price = priceBreakdown(s.price, qty);
  // A group from a plan sets the starting quantity once, never above what this account may still book.
  const canBook = Math.max(1, MAX_PER_BOOKING - held);
  const partyKey = party ? `${party.key}|${party.n}` : null;
  const partyN = party?.n ?? 0;
  useEffect(() => {
    if (partyKey) setQty(Math.min(partyN, canBook));
    // Only when the group changes: later changes to the quantity are the buyer's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyKey]);
  const roomFor = party ? SECTIONS.filter((x) => x.id !== s.id && (remaining[x.id] ?? 0) >= party.n).sort((a, b) => Math.abs(a.price - s.price) - Math.abs(b.price - s.price)).slice(0, 3) : [];
  const confirmedSection = confirmed ? SECTION_BY_ID[confirmed.sectionId] : undefined;

  const submit = async () => {
    setBusy(true);
    const r = await book(s.id, qty);
    setBusy(false);
    if (r.ok) setConfirmed(r.booking);
    else setError(r.error);
  };

  const remind = () => {
    if (est.kind !== "window") return;
    const start = Math.max(now + 2 * 60_000, est.from - 10 * 60_000);
    downloadIcs(
      buildIcs({
        uid: `sellout-${s.id}-${now}`,
        start,
        end: start + 10 * 60_000,
        title: `Book ${EVENT.artist} tickets — ${s.name} may sell out soon`,
        description: `Demo reminder from Milo (simulated data).\n${left} tickets left at ${formatIST(now)} IST. Estimated sell-out ${formatWindow(est, now)}.`,
        location: `${EVENT.venue}, ${EVENT.city}`,
        alarmMinutes: 0,
        now,
      }),
      `milo-reminder-${s.id}.ics`,
    );
  };

  return (
    <div className="grid gap-3">
      <Surface>
        <Heading aside={<SimTag />}>Live ticket sales</Heading>
        <div className="grid gap-1.5">
          <Label htmlFor="ticket-section" className="text-xs text-muted-foreground">
            Section
          </Label>
          <Select value={s.id} onValueChange={select}>
            <SelectTrigger id="ticket-section" aria-label="Section">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {SECTIONS.map((x) => {
                const n = remaining[x.id] ?? 0;
                return (
                  <SelectItem key={x.id} value={x.id}>
                    {x.name} · {formatINR(x.price)} · {n > 0 ? `${n} left` : "sold out"}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Stat label="Remaining" value={<span data-testid="remaining">{left}</span>} hint={`of ${s.capacity}`} />
          <Stat label="Selling now" value={<span data-testid="rolling-rate">{rate(roll)}/min</span>} hint="last 60 s" />
          <Stat label="Predicted" value={<span data-testid="predicted-rate">{rate(pred)}/min</span>} hint="weighted" />
        </div>
        <div className="mt-2">
          <Sparkline history={history} now={now} sectionId={s.id} />
        </div>
        <div className="mt-2 rounded-lg bg-muted/60 px-2.5 py-2">
          <div className="text-[11px] font-medium text-muted-foreground">Estimated sell-out of {s.name}</div>
          <div data-testid="sellout" className={est.kind === "window" ? "font-display text-sm font-semibold" : "text-sm font-semibold text-warning"}>
            {estimateText(est, now)}
          </div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Whole event: <strong className="text-foreground tabular-nums">{totalLeft.toLocaleString("en-IN")}</strong> left ·{" "}
          {rate(rollAll)}/min now · {rate(predAll)}/min predicted · {estimateText(estAll, now)}
        </p>
        <p className="text-xs text-muted-foreground">
          Last update <span data-testid="last-update" className="tabular-nums">{now ? formatISTSeconds(now) : "—"}</span> IST
        </p>
        <div className="mt-2 border-t pt-1.5">
          <Disclosure title="How this is calculated">
            <ul className="grid list-disc gap-1 pl-4">
              <li>Sales are simulated on this device and tick every 2 seconds. Nothing here is real demand.</li>
              <li><strong className="text-foreground">Selling now</strong> is tickets sold in the last 60 seconds.</li>
              <li><strong className="text-foreground">Predicted</strong> is 60% of the last 2 minutes' rate plus 40% of the last 10 minutes' rate, so one burst doesn't swing it.</li>
              <li>Sell-out time is remaining ÷ predicted rate, shown as a window from 20% sooner to 25% later, in IST.</li>
              <li>Below 0.3 tickets/min, or with no sales, no estimate is shown.</li>
            </ul>
          </Disclosure>
        </div>
      </Surface>

      <Surface>
        <Heading aside={<Pill tone="warn">No real payment</Pill>}>Book {s.name}</Heading>
        {party && (
          <div data-testid="concert-party" className="mb-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
            <p className="font-semibold">Booking for {party.n} from “{party.title}”</p>
            {party.who.length > 0 && <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{party.who.map((h) => `@${h}`).join(", ")}</p>}
            <p className="mt-1 text-xs text-muted-foreground">One section keeps all {party.n} of you in the same area. Places inside a section aren't reserved, so being next to each other isn't guaranteed: arrive together. You book and pay (simulated) for everyone, the limit stays {MAX_PER_BOOKING} tickets per account, and your passes stay private to you.</p>
            {!usedAll && canBook < party.n && <p data-testid="concert-party-cap" className="mt-1 text-xs font-semibold text-warning">This account can book {canBook} more {canBook === 1 ? "ticket" : "tickets"} for this event, so the quantity starts at {canBook}.</p>}
            {!usedAll && left < party.n && (
              <div data-testid="concert-party-short" className="mt-1.5">
                <p className="text-xs font-semibold text-warning">{left > 0 ? `Only ${left} left in ${s.name}` : `${s.name} is sold out`}, not enough for {party.n}.{roomFor.length ? " These sections have room:" : " No other section has room for the whole group right now."}</p>
                {roomFor.length > 0 && <div className="mt-1.5 flex flex-wrap gap-2">{roomFor.map((x) => <Button key={x.id} variant="outline" className="h-auto min-h-11 whitespace-normal px-3 py-1.5 text-left text-xs font-semibold leading-tight" onClick={() => select(x.id)}>{x.name} · {formatINR(x.price)} · {remaining[x.id] ?? 0} left</Button>)}</div>}
              </div>
            )}
          </div>
        )}
        {usedAll ? (
          <p data-testid="limit-reached" className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-2.5 text-sm font-semibold text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> You've used all {MAX_PER_BOOKING} tickets allowed per buyer for this event. Passes you returned still count.
          </p>
        ) : left <= 0 ? (
          <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-sm font-semibold text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> This section is sold out. Pick another section above or on the map.
          </p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">Tickets</span>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="icon" aria-label="Fewer tickets" disabled={qty <= 1} onClick={() => setQty(qty - 1)}>
                  <Minus />
                </Button>
                <span data-testid="qty" aria-live="polite" className="w-8 text-center font-display text-lg font-semibold tabular-nums">
                  {qty}
                </span>
                <Button variant="secondary" size="icon" aria-label="More tickets" disabled={qty >= Math.max(1, MAX_PER_BOOKING - held)} onClick={() => setQty(qty + 1)}>
                  <Plus />
                </Button>
              </div>
            </div>
            <dl className="mt-3 grid gap-1 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">{qty} × {formatINR(s.price)}</dt>
                <dd className="tabular-nums">{formatINR(price.subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Convenience fee ({FEES.conveniencePct * 100}%)</dt>
                <dd className="tabular-nums">{formatINR(price.convenience)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">GST on fee ({FEES.gstPct * 100}%)</dt>
                <dd className="tabular-nums">{formatINR(price.gst)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Facility fee ({formatINR(FEES.facilityPerTicket)} × {qty})</dt>
                <dd className="tabular-nums">{formatINR(price.facility)}</dd>
              </div>
              <div className="mt-1 flex justify-between gap-2 border-t pt-2 font-display text-base font-semibold">
                <dt>Total</dt>
                <dd data-testid="total" className="tabular-nums">{formatINR(price.total)}</dd>
              </div>
            </dl>
            {(problem ?? error) && (
              <p role="alert" className="mt-2 flex items-start gap-1.5 text-sm font-semibold text-warning">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {problem ?? error}
              </p>
            )}
            {signedIn ? (
              <Button className="mt-3 w-full" size="lg" disabled={Boolean(problem) || busy || accountStatus !== "ready"} onClick={() => void submit()}>
                {busy ? "Booking…" : accountStatus === "loading" ? "Loading your account…" : "Confirm demo booking"}
              </Button>
            ) : (
              <>
                <Button className="mt-3 w-full" size="lg" data-testid="sign-in-to-book" onClick={() => openAccount(true)}>
                  Sign in to book
                </Button>
                <p className="mt-1.5 text-center text-xs text-muted-foreground">
                  Guests can explore everything. Booking needs a free account so your passes follow you. No real payment.
                </p>
              </>
            )}
          </>
        )}
        <Button variant="ghost" size="sm" className="mt-1 w-full text-muted-foreground" disabled={est.kind !== "window"} onClick={remind}>
          <CalendarPlus /> {est.kind === "window" ? "Save a reminder before it sells out (.ics)" : "No sell-out time to remind you about"}
        </Button>
      </Surface>

      <PassesCard />

      <Surface>
        <Heading aside={<Pill>Works offline</Pill>}>Ticket guide</Heading>
        <Accordion type="single" collapsible>
          {GUIDE.map((g) => (
            <AccordionItem key={g.id} value={g.id}>
              <AccordionTrigger className="py-2.5 text-sm">{g.title}</AccordionTrigger>
              <AccordionContent className="grid gap-2 text-muted-foreground">
                {g.id === "box" && <BoxOfficeMap />}
                <ul className="grid list-disc gap-1 pl-4">
                  {g.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
                {g.id === "box" && (
                  <Button variant="secondary" size="sm" onClick={() => goTo("MT", { type: "place", id: "BO" })}>
                    <Navigation /> Show route from the metro
                  </Button>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Surface>

      <Dialog open={Boolean(confirmed)} onOpenChange={(o) => !o && setConfirmed(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display">
              <CircleCheck className="size-5 text-primary" aria-hidden /> Booking confirmed
            </DialogTitle>
            <DialogDescription>Simulated booking — no payment was taken and no real ticket exists.</DialogDescription>
          </DialogHeader>
          {confirmed && confirmedSection && (
            <dl className="grid gap-1.5 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Booking ID</dt><dd data-testid="booking-id" className="font-semibold">{confirmed.id}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Passes</dt><dd className="font-semibold">{confirmedSection.name} · {confirmed.qty}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Assigned entry</dt><dd className="font-semibold">{POI_BY_ID[confirmedSection.gate]?.name}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Total</dt><dd className="font-semibold tabular-nums">{formatINR(confirmed.price.total)}</dd></div>
            </dl>
          )}
          <DialogFooter className="gap-2">
            <Button variant="secondary" onClick={() => setConfirmed(null)}>Done</Button>
            {confirmedSection && (
              <Button
                onClick={() => {
                  setConfirmed(null);
                  goTo(confirmedSection.gate, { type: "place", id: confirmedSection.id });
                }}
              >
                <Navigation /> Directions to my seat
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
