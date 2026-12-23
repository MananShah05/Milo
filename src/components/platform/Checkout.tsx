// One checkout for every demo order: itemised amounts, coupon, gift voucher, cancellation terms,
// an explicit "this is simulated" confirmation, then a receipt.
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarPlus, CircleCheck, Download, MapPin, TicketPercent, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { LISTING_BY_ID, inr } from "@/catalog/data";
import { orderAvailability } from "@/catalog/demand";
import { COUPONS, MAX_TICKETS, quote, type OrderInput, type Quote } from "@/catalog/pricing";
import { AvailabilityStrip } from "@/components/platform/Availability";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { placeOrder, type PlaceResult } from "@/lib/orders.functions";
import { useNow } from "@/hooks/useNow";
import { cityName, downloadReceipt, downloadReminder, mapsUrl } from "@/platform/actions";
import { useBuyerCtx, usePlatform } from "@/platform/store";
import { useApp } from "@/store";

function refusal(r: Extract<PlaceResult, { ok: false }>): string {
  switch (r.code) {
    case "limit":
      return `Limit is ${MAX_TICKETS} tickets per account for this event across all orders, cancelled tickets included — you have used ${r.used ?? MAX_TICKETS}.`;
    case "seats_taken":
      return `Seat ${r.seats.join(", ")} was just taken. Close this and choose another seat.`;
    case "price_changed":
      return `The total is now ${inr(r.total ?? 0)}. Check the amounts and confirm again.`;
    case "coupon_used":
      return "That coupon has already been used on this account. Remove it and confirm again.";
    case "benefit_used":
      return "This month's membership benefit has been used up. Check the new total and confirm again.";
    case "gift_balance":
      return "That gift voucher doesn't have enough balance any more. Check the new total and confirm again.";
    case "member_already":
      return "This account already has an active membership.";
    case "invalid":
      return r.message ?? "Something in this order isn't available any more.";
    default:
      return "That didn't go through. Nothing was confirmed — please try again.";
  }
}

export function Lines({ lines, total, totalLabel }: { lines: Quote["lines"]; total: number; totalLabel: string }) {
  return (
    <dl className="grid gap-1.5 text-sm">
      {lines.map((l, i) => (
        <div key={`${l.label}-${i}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
          <dt className={l.amount < 0 ? "text-primary" : "text-muted-foreground"}>{l.label}</dt>
          <dd className={l.amount < 0 ? "font-semibold tabular-nums text-primary" : "font-semibold tabular-nums"}>{l.amount < 0 ? "−" : ""}{inr(Math.abs(l.amount))}</dd>
        </div>
      ))}
      <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t pt-2 font-display text-base font-bold">
        <dt>{totalLabel}</dt>
        <dd data-testid="checkout-total" className="tabular-nums">{inr(total)}</dd>
      </div>
    </dl>
  );
}

function Body({ input, onClose, onPlaced, group }: { input: OrderInput; onClose: () => void; onPlaced?: () => void; group?: string | null }) {
  const user = useApp((s) => s.user);
  const openAccount = useApp((s) => s.setAuthOpen);
  const status = usePlatform((s) => s.status);
  const allGifts = usePlatform((s) => s.gifts);
  const gifts = useMemo(() => allGifts.filter((g) => g.balance > 0), [allGifts]);
  const [couponText, setCouponText] = useState("");
  const [coupon, setCoupon] = useState<string | null>(null);
  const [giftCode, setGiftCode] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ orderId: string; quote: Quote; duplicate: boolean } | null>(null);
  // One key per checkout: confirming twice, or retrying after a dropped connection, never makes a second order.
  const idem = useRef(crypto.randomUUID());
  const place = useServerFn(placeOrder);
  const ctx = useBuyerCtx(giftCode);
  const q = useMemo(() => quote(input, { coupon, giftCode }, ctx), [input, coupon, giftCode, ctx]);
  const now = useNow();
  const stock = useMemo(() => (now === 0 ? null : orderAvailability(input, "listingId" in input ? LISTING_BY_ID[input.listingId] : undefined, now)), [input, now]);
  const extras = input.kind !== "gift" && input.kind !== "membership" && !(input.kind === "dining" && input.mode === "reserve");

  if (done) {
    const dq = done.quote;
    const timed = dq.kind === "movie" || dq.kind === "event" || (dq.kind === "dining" && dq.details["mode"] === "reserve");
    const area = typeof dq.details["area"] === "string" ? dq.details["area"] : "";
    return (
      <div className="grid gap-3" data-testid="order-confirmed">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CircleCheck className="size-5 text-primary" aria-hidden />Demo order confirmed</DialogTitle>
          <DialogDescription>Simulated confirmation: no money was taken and nothing real is booked, reserved or redeemable.</DialogDescription>
        </DialogHeader>
        <div className="rounded-xl border bg-card p-3 text-sm">
          <p className="font-semibold">{dq.title}</p>
          <p className="text-muted-foreground">Order <span data-testid="order-id" className="font-semibold text-foreground">{done.orderId}</span> · {inr(dq.total)} (simulated)</p>
          {done.duplicate && <p className="mt-1 font-semibold text-warning">This order was already confirmed. It is shown once in My Orders.</p>}
        </div>
        <Button asChild className="min-h-12 text-base font-bold"><Link to="/orders">View My Orders</Link></Button>
        <div className="grid gap-2 sm:grid-cols-2">
          {timed && dq.startsAt !== null && (
            <Button variant="outline" className="min-h-11" onClick={() => downloadReminder({ id: done.orderId, title: dq.title, start: dq.startsAt ?? 0, minutes: 120, where: [dq.details["place"], area, cityName(dq.city)].filter((x) => typeof x === "string" && x).join(", "), note: dq.summary.join(" · ") })}>
              <CalendarPlus aria-hidden />Add to calendar
            </Button>
          )}
          {area && dq.city && (
            <Button asChild variant="outline" className="min-h-11"><a href={mapsUrl(area, cityName(dq.city))} target="_blank" rel="noreferrer"><MapPin aria-hidden />Directions</a></Button>
          )}
          <Button variant="outline" className="min-h-11" onClick={() => downloadReceipt({ id: done.orderId, title: dq.title, city: cityName(dq.city), at: Date.now(), status: "Confirmed (simulated)", summary: dq.summary, lines: dq.lines, total: dq.total, terms: dq.terms, refund: null })}>
            <Download aria-hidden />Download receipt
          </Button>
        </div>
        {area && <p className="text-xs text-muted-foreground">The place is fictional, so directions open the neighbourhood only.</p>}
        <Button variant="ghost" className="min-h-11" onClick={onClose}>Done</Button>
      </div>
    );
  }

  const confirm = async () => {
    if (!q.ok) return;
    if (!user) return openAccount(true, "Sign in or create an account to confirm this demo order.");
    if (!agree) return setError("Tick the box to confirm you understand this is a simulated order.");
    setBusy(true);
    setError(null);
    try {
      const r = await place({ data: { input, coupon: q.coupon, giftCode: q.giftApplied > 0 ? giftCode : null, idem: idem.current, expectedTotal: q.total } });
      await usePlatform.getState().refresh();
      if (r.ok) {
        setDone({ orderId: r.orderId, quote: q, duplicate: r.duplicate });
        onPlaced?.();
      }
      else setError(refusal(r));
    } catch {
      setError("We couldn't reach the server. Nothing was confirmed — try again and you won't be charged twice.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-3">
      <DialogHeader>
        <DialogTitle>Checkout</DialogTitle>
        <DialogDescription>Demo checkout • simulated payment. No card or UPI details are asked for.</DialogDescription>
      </DialogHeader>
      {!q.ok ? (
        <p role="alert" className="text-sm font-semibold text-warning">{q.error}</p>
      ) : (
        <>
          <div className="rounded-xl border bg-card p-3">
            <p className="font-display text-sm font-semibold">{q.title}{q.city ? ` · ${cityName(q.city)}` : ""}</p>
            <ul className="mt-1 grid gap-0.5 text-sm text-muted-foreground">{q.summary.map((s) => <li key={s}>{s}</li>)}</ul>
            {group && <p data-testid="group-note" className="mt-1.5 rounded-lg bg-accent/60 px-2.5 py-1.5 text-xs">{group}</p>}
            <button type="button" onClick={onClose} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">Edit selection</button>
          </div>
          {stock && <AvailabilityStrip a={stock} />}
          {extras && (
            <div className="grid gap-2">
              {q.coupon ? (
                <p className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
                  <span className="flex items-center gap-1.5"><TicketPercent className="size-4" aria-hidden />{q.coupon} applied</span>
                  <button type="button" aria-label={`Remove coupon ${q.coupon}`} onClick={() => { setCoupon(null); setCouponText(""); }} className="grid size-11 place-items-center rounded-full hover:bg-primary/15"><X className="size-4" aria-hidden /></button>
                </p>
              ) : (
                <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => { e.preventDefault(); setCoupon(couponText.trim() ? couponText.trim().toUpperCase() : null); }}>
                  <Input aria-label="Coupon code" placeholder="Coupon code" list="coupon-codes" value={couponText} onChange={(e) => setCouponText(e.target.value)} className="h-11 text-base uppercase" maxLength={20} autoCapitalize="characters" />
                  <datalist id="coupon-codes">{COUPONS.map((c) => <option key={c.code} value={c.code}>{c.title}</option>)}</datalist>
                  <Button type="submit" variant="outline" className="h-11">Apply</Button>
                </form>
              )}
              {q.couponNote && <p role="status" className="text-xs font-semibold text-warning">{q.couponNote}</p>}
              {gifts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {gifts.map((g) => (
                    <button key={g.code} type="button" aria-pressed={giftCode === g.code} onClick={() => setGiftCode(giftCode === g.code ? null : g.code)}
                      className={`min-h-11 rounded-full border px-3 text-xs font-semibold ${giftCode === g.code ? "border-primary bg-primary/10 text-primary" : "bg-card hover:bg-accent"}`}>
                      {giftCode === g.code ? "Using" : "Use"} gift voucher {g.code} ({inr(g.balance)} left)
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <Lines lines={q.lines} total={q.total} totalLabel="To pay (simulated)" />
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground"><span className="font-semibold text-foreground">Cancellation: </span>{q.terms}</p>
          <label className="flex items-start gap-2.5 text-sm">
            <Checkbox checked={agree} onCheckedChange={(v) => { setAgree(v === true); setError(null); }} className="mt-0.5 size-5" />
            <span>I understand this is a demo: no money is taken and nothing real is booked.</span>
          </label>
        </>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-warning">{error}</p>}
      {q.ok && (
        <div className="sticky -bottom-6 -mx-6 -mb-6 grid gap-1 border-t bg-card px-6 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
          {!user && <p className="text-xs text-muted-foreground">Your selection is kept while you sign in.</p>}
          <Button data-testid="confirm-order" className="min-h-12 text-base font-bold" disabled={busy || (user !== null && status !== "ready")} onClick={() => void confirm()}>
            {!user ? `Sign in to confirm · ${inr(q.total)}` : status !== "ready" ? "Loading your account…" : busy ? "Confirming…" : `Confirm demo order · ${inr(q.total)}`}
          </Button>
        </div>
      )}
    </div>
  );
}

export function Checkout({ input, onClose, onPlaced, group }: { input: OrderInput | null; onClose: () => void; onPlaced?: () => void; group?: string | null }) {
  return (
    <Dialog open={input !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">{input && <Body input={input} onClose={onClose} {...(onPlaced ? { onPlaced } : {})} {...(group ? { group } : {})} />}</DialogContent>
    </Dialog>
  );
}
