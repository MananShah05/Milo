import { Link, createFileRoute } from "@tanstack/react-router";
import { CalendarPlus, CircleHelp, Download, MapPin, MonitorPlay, ReceiptText, TicketCheck, XCircle } from "lucide-react";
import { useMemo, useState } from "react";

import { CONCERT_ID, LISTING_BY_ID, inr, whenLabel } from "@/catalog/data";
import { TERMS, refundFor } from "@/catalog/pricing";
import { Disclosure, Pill, Surface } from "@/components/bits";
import { Chip } from "@/components/platform/cards";
import { Lines } from "@/components/platform/Checkout";
import { EmptyState, PageTitle, Shell } from "@/components/platform/Shell";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cityName, downloadReceipt, downloadReminder, mapsUrl } from "@/platform/actions";
import type { Order } from "@/platform/data";
import { usePlatform } from "@/platform/store";
import { useApp } from "@/store";
import { EVENT, SECTION_BY_ID } from "@/venue/model";

export const Route = createFileRoute("/orders")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "My Orders | Milo" },
      { name: "description", content: "Every demo order in one place: tickets, tables, vouchers, library and the concert, with receipts, cancellation and help." },
      { property: "og:title", content: "My Orders | Milo" },
      { property: "og:description", content: "Every demo order in one place: tickets, tables, vouchers, library and the concert." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrdersPage,
});

const KIND_LABEL: Record<Order["kind"], string> = { movie: "Movie tickets", event: "Event tickets", dining: "Dining", store: "Store voucher", stream: "Library", gift: "Gift voucher", membership: "Membership" };
const GROUPS = [["all", "All"], ["tickets", "Tickets"], ["dining", "Dining"], ["vouchers", "Vouchers"], ["library", "Library"]] as const;
type Group = (typeof GROUPS)[number][0];
const groupOf = (k: Order["kind"]): Group => (k === "movie" || k === "event" ? "tickets" : k === "dining" ? "dining" : k === "stream" ? "library" : k === "membership" ? "all" : "vouchers");
const TOPICS = [["booking", "My booking"], ["refund", "Refund or cancellation"], ["venue", "Venue or directions"], ["payment", "Payment"], ["other", "Something else"]] as const;
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function Help({ orderId }: { orderId: string }) {
  const ask = usePlatform((s) => s.askSupport);
  const [topic, setTopic] = useState("booking");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="grid gap-2" onSubmit={(e) => {
      e.preventDefault();
      setBusy(true);
      void ask(orderId, topic, message).then((err) => { setBusy(false); setNote(err ?? "Request saved to your account. This is a demo: no support team will reply."); if (!err) setMessage(""); });
    }}>
      <ul className="grid gap-1 text-xs">
        <li><span className="font-semibold text-foreground">Refunds: </span>shown instantly here and always simulated; no money moves.</li>
        <li><span className="font-semibold text-foreground">Wrong details: </span>cancel within the policy and book again.</li>
      </ul>
      <Select value={topic} onValueChange={setTopic}>
        <SelectTrigger aria-label="Topic" className="h-11 bg-card"><SelectValue /></SelectTrigger>
        <SelectContent>{TOPICS.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent>
      </Select>
      <Textarea aria-label="Describe the problem" placeholder="Describe the problem" maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} className="min-h-20 text-base text-foreground" />
      <Button type="submit" variant="outline" disabled={busy || !message.trim()} className="min-h-11">Send request (demo)</Button>
      {note && <p role="status" className="text-sm font-semibold text-primary">{note}</p>}
    </form>
  );
}

function OrderCard({ o }: { o: Order }) {
  const cancel = usePlatform((s) => s.cancel);
  const redeem = usePlatform((s) => s.redeem);
  const gifts = usePlatform((s) => s.gifts);
  const [confirming, setConfirming] = useState<"cancel" | "redeem" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const now = Date.now();
  const mode = str(o.details["mode"]) || null;
  const summary = strs(o.details["summary"]);
  const terms = str(o.details["terms"]) || (TERMS[o.kind] ?? "");
  const area = str(o.details["area"]);
  const gift = gifts.find((g) => g.orderId === o.id);
  const expires = typeof o.details["expires"] === "number" ? o.details["expires"] : null;
  const refund = refundFor({ kind: o.kind, mode, status: o.status, total: o.total, fees: o.fees, feeWaived: o.benefits.includes("fee_waiver"), giftApplied: o.giftApplied, startsAt: o.startsAt, redeemed: o.redeemedAt !== null, giftSpent: gift ? gift.balance < gift.amount : false }, now);
  const cancelled = o.status === "cancelled";
  const upcoming = !cancelled && o.startsAt !== null && o.startsAt > now && (o.kind === "movie" || o.kind === "event" || (o.kind === "dining" && mode === "reserve"));
  const state = cancelled ? <Pill tone="danger">Cancelled</Pill>
    : o.redeemedAt ? <Pill tone="muted">Redeemed</Pill>
      : o.kind === "stream" && expires !== null && expires < now ? <Pill tone="muted">Rental ended</Pill>
        : o.kind === "store" && o.startsAt !== null && o.startsAt < now ? <Pill tone="muted">Expired</Pill>
          : o.startsAt !== null && o.startsAt < now && o.kind !== "store" ? <Pill tone="muted">Past</Pill> : <Pill tone="mint">Confirmed</Pill>;
  const run = async (what: "cancel" | "redeem") => {
    setBusy(true);
    const err = await (what === "cancel" ? cancel(o.id) : redeem(o.id));
    setBusy(false);
    setConfirming(null);
    setNote(err ?? (what === "cancel" ? "Order cancelled. The refund below is simulated." : "Voucher marked as redeemed (demo)."));
  };
  const receipt = () => downloadReceipt({
    id: o.id, title: o.title, city: cityName(o.city), at: o.at, status: cancelled ? "Cancelled" : "Confirmed (simulated)", summary, lines: o.lines, total: o.total, terms,
    refund: cancelled ? `Refund ${inr(o.refundAmount ?? 0)} to the original payment method (simulated), reference ${o.refundRef ?? "—"}` : null,
  });
  const listing = LISTING_BY_ID[o.listingId];
  return (
    <li data-testid="order-card">
      <Surface>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{KIND_LABEL[o.kind]}{o.city ? ` · ${cityName(o.city)}` : ""}</p>
            <h2 className="font-display text-base font-semibold leading-snug">{o.title}</h2>
            {o.startsAt !== null && o.kind !== "store" && <p className="text-sm font-semibold">{whenLabel(o.startsAt)}</p>}
            {o.kind === "store" && o.startsAt !== null && <p className="text-sm text-muted-foreground">Valid until {whenLabel(o.startsAt)}</p>}
          </div>
          <div className="grid justify-items-end gap-1">{state}<span className="font-display text-base font-bold tabular-nums">{inr(o.total)}</span></div>
        </div>
        <ul className="mt-1.5 grid gap-0.5 text-sm text-muted-foreground">{summary.slice(0, 4).map((s) => <li key={s}>{s}</li>)}</ul>
        {gift && <p className="mt-1.5 text-sm">Code <span className="font-bold tracking-wider">{gift.code}</span> · {inr(gift.balance)} of {inr(gift.amount)} left</p>}
        {cancelled && <p className="mt-1.5 text-sm font-semibold text-warning">Refund {inr(o.refundAmount ?? 0)} to the original payment method (simulated) · {o.refundRef}</p>}
        {note && <p role="status" className="mt-1.5 text-sm font-semibold text-primary">{note}</p>}

        {o.kind === "store" && !cancelled && !o.redeemedAt && (o.startsAt ?? Infinity) > now && (
          <div className="mt-2 rounded-lg bg-muted p-3 text-sm">
            <p>Show this at the counter: <span className="font-bold tracking-wider">{o.id}</span> <Pill tone="warn">Demo — not accepted in real stores</Pill></p>
            {confirming === "redeem" ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Button disabled={busy} className="min-h-11" onClick={() => void run("redeem")}>Yes, mark as redeemed</Button>
                <Button variant="outline" className="min-h-11" onClick={() => setConfirming(null)}>Not yet</Button>
              </div>
            ) : <Button variant="outline" className="mt-2 min-h-11 w-full" onClick={() => setConfirming("redeem")}><TicketCheck aria-hidden />Redeem voucher</Button>}
            <p className="mt-1 text-xs text-muted-foreground">A voucher can be redeemed once and can't be cancelled afterwards.</p>
          </div>
        )}
        {o.kind === "stream" && !cancelled && (expires === null || expires > now) && (
          <div className="mt-2">
            <Button variant="outline" className="min-h-11 w-full" aria-expanded={playing} onClick={() => setPlaying(!playing)}><MonitorPlay aria-hidden />{playing ? "Close player" : "Watch"}</Button>
            {playing && (
              <div className="mt-2 grid aspect-video place-items-center rounded-xl border bg-muted/60 p-4 text-center text-sm text-muted-foreground">
                <p><span className="block font-display text-base font-semibold text-foreground">{o.title}</span>Demo player. This title is fictional, so there is no film to play.{expires !== null && ` Rental ends ${whenLabel(expires)}.`}</p>
              </div>
            )}
          </div>
        )}

        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="outline" className="min-h-11" onClick={receipt}><Download aria-hidden />Receipt</Button>
          {upcoming && o.startsAt !== null && <Button variant="outline" className="min-h-11" onClick={() => downloadReminder({ id: o.id, title: o.title, start: o.startsAt ?? now, minutes: 120, where: [str(o.details["place"]), area, cityName(o.city)].filter(Boolean).join(", "), note: summary.join(" · ") })}><CalendarPlus aria-hidden />Add to calendar</Button>}
          {area && !cancelled && <Button asChild variant="outline" className="min-h-11"><a href={mapsUrl(area, cityName(o.city))} target="_blank" rel="noreferrer"><MapPin aria-hidden />Directions</a></Button>}
          {listing && <Button asChild variant="ghost" className="min-h-11 text-primary"><Link to="/listing/$id" params={{ id: listing.id }}>View listing</Link></Button>}
        </div>

        <div className="mt-2 grid gap-1 border-t pt-2">
          <Disclosure title="Amounts and terms">
            <Lines lines={o.lines} total={o.total} totalLabel="Paid (simulated)" />
            <p className="mt-2 text-xs">Order {o.id} · placed {whenLabel(o.at)}{o.coupon ? ` · coupon ${o.coupon}` : ""}</p>
            <p className="mt-1 text-xs"><span className="font-semibold text-foreground">Cancellation: </span>{terms}</p>
          </Disclosure>
          {!cancelled && (
            <Disclosure title={<span className="flex items-center gap-1.5"><XCircle className="size-4" aria-hidden />Cancel order</span>}>
              <p className="text-sm">{refund.note}</p>
              {refund.allowed && (confirming === "cancel" ? (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Button variant="destructive" disabled={busy} className="min-h-11" onClick={() => void run("cancel")}>Yes, cancel · refund {inr(refund.amount)}</Button>
                  <Button variant="outline" className="min-h-11" onClick={() => setConfirming(null)}>Keep order</Button>
                </div>
              ) : (
                <Button variant="outline" className="mt-2 min-h-11 w-full" onClick={() => setConfirming("cancel")}>
                  Cancel and refund {inr(refund.amount)} (simulated){refund.giftRestore > 0 ? ` + ${inr(refund.giftRestore)} back to gift voucher` : ""}
                </Button>
              ))}
            </Disclosure>
          )}
          <Disclosure title={<span className="flex items-center gap-1.5"><CircleHelp className="size-4" aria-hidden />Get help</span>}><Help orderId={o.id} /></Disclosure>
        </div>
      </Surface>
    </li>
  );
}

function ConcertOrders() {
  const bookings = useApp((s) => s.bookings);
  const passes = useApp((s) => s.passes);
  const setTab = useApp((s) => s.setTab);
  const setSheetOpen = useApp((s) => s.setSheetOpen);
  if (bookings.length === 0) return null;
  return (
    <>
      {bookings.map((b) => {
        const mine = passes.filter((p) => p.bookingId === b.id);
        const active = mine.filter((p) => p.status === "active").length;
        return (
          <li key={b.id} data-testid="order-card">
            <Surface>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Concert · {EVENT.city}</p>
                  <h2 className="font-display text-base font-semibold leading-snug">{EVENT.artist} — {EVENT.tour}</h2>
                  <p className="text-sm font-semibold">{EVENT.dateLabel} · {EVENT.startClock} IST</p>
                </div>
                <div className="grid justify-items-end gap-1"><Pill tone="mint">Confirmed</Pill><span className="font-display text-base font-bold tabular-nums">{inr(b.price.total)}</span></div>
              </div>
              <ul className="mt-1.5 grid gap-0.5 text-sm text-muted-foreground">
                <li>{EVENT.venue} · {SECTION_BY_ID[b.sectionId]?.name ?? `Section ${b.sectionId}`}</li>
                <li>{b.qty} pass{b.qty === 1 ? "" : "es"}{mine.length > 0 ? ` · ${active} active, ${mine.length - active} listed or returned` : ""}</li>
                <li>Booking {b.id} · {whenLabel(b.at)} · simulated payment</li>
              </ul>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button asChild className="min-h-11"><Link to="/concert" onClick={() => { setTab("plan"); setSheetOpen(true); }}>Plan and directions</Link></Button>
                <Button asChild variant="outline" className="min-h-11"><Link to="/concert" onClick={() => { setTab("tickets"); setSheetOpen(true); }}>Passes and returns</Link></Button>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">Concert passes are returned through the face-value queue on the concert page, not cancelled here.</p>
            </Surface>
          </li>
        );
      })}
    </>
  );
}

function OrdersPage() {
  const user = useApp((s) => s.user);
  const openAccount = useApp((s) => s.setAuthOpen);
  const status = usePlatform((s) => s.status);
  const orders = usePlatform((s) => s.orders);
  const refresh = usePlatform((s) => s.refresh);
  const concertCount = useApp((s) => s.bookings.length);
  const [group, setGroup] = useState<Group>("all");
  const shown = useMemo(() => orders.filter((o) => group === "all" || groupOf(o.kind) === group), [orders, group]);
  const showConcert = group === "all" || group === "tickets";
  return (
    <Shell>
      <PageTitle title="My Orders" hint="Tickets, tables, vouchers, library and the concert. All payments and refunds are simulated." />
      {!user ? (
        <EmptyState icon={ReceiptText} title="Sign in to see your orders">
          <p>Demo orders are kept with your account, so they follow you across devices and stay private on shared ones.</p>
          <Button className="min-h-11" onClick={() => openAccount(true)}>Sign in or create account</Button>
          <p>Guest concert passes saved on this device are on the <Link to="/concert" className="font-semibold text-primary underline-offset-2 hover:underline">concert page</Link>.</p>
        </EmptyState>
      ) : status === "loading" ? <p className="text-sm text-muted-foreground">Loading your orders…</p> : status === "error" ? (
        <EmptyState icon={ReceiptText} title="Your orders didn't load">
          <p>Check your connection and try again.</p>
          <Button className="min-h-11" onClick={() => void refresh()}>Try again</Button>
        </EmptyState>
      ) : (
        <>
          <div role="group" aria-label="Order type" className="-mx-3 mb-3 flex gap-2 overflow-x-auto px-3 pb-1">
            {GROUPS.map(([id, label]) => <Chip key={id} active={group === id} onClick={() => setGroup(id)}>{label}</Chip>)}
          </div>
          {shown.length === 0 && !(showConcert && concertCount > 0) ? (
            <EmptyState icon={ReceiptText} title={group === "all" ? "No orders yet" : "Nothing in this group yet"}>
              <p>Book a film, an event, a table or a deal and it appears here with its receipt.</p>
              <Button asChild className="min-h-11"><Link to="/">Browse Discover</Link></Button>
            </EmptyState>
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2 lg:items-start">
              {shown.map((o) => <OrderCard key={o.id} o={o} />)}
              {showConcert && <ConcertOrders />}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted-foreground">The original concert is listed as <Link to="/listing/$id" params={{ id: CONCERT_ID }} className="font-semibold text-primary">its own listing</Link> and booked on the concert page.</p>
        </>
      )}
    </Shell>
  );
}
