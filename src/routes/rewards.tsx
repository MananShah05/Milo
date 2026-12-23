import { createFileRoute } from "@tanstack/react-router";
import { Copy, Crown, Gift as GiftIcon, Share2, TicketPercent } from "lucide-react";
import { useMemo, useState } from "react";

import { inr, whenLabel } from "@/catalog/data";
import { COUPONS, GIFT_LIMITS, MEMBERSHIP, MEMBERSHIP_PAST_NAMES, benefitUse, memberUntil, type OrderInput } from "@/catalog/pricing";
import { Heading, Pill, Surface } from "@/components/bits";
import { Chip } from "@/components/platform/cards";
import { Checkout } from "@/components/platform/Checkout";
import { PageTitle, Shell } from "@/components/platform/Shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { share } from "@/platform/actions";
import { factsOf, usePlatform } from "@/platform/store";

export const Route = createFileRoute("/rewards")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Offers, membership and gift vouchers | Milo" },
      { name: "description", content: "Demo coupons across movies, events, dining and stores, a Milo Plus benefits tracker and gift vouchers." },
      { property: "og:title", content: "Offers, membership and gift vouchers | Milo" },
      { property: "og:description", content: "Demo coupons, a membership benefits tracker and gift vouchers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RewardsPage,
});

const AMOUNTS = [500, 1000, 2000, 5000];

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2 text-sm"><span>{label}</span><span className="font-semibold tabular-nums">{Math.min(used, limit)} of {limit} used</span></div>
      <Progress value={(Math.min(used, limit) / limit) * 100} aria-label={label} className="h-2" />
    </div>
  );
}

function RewardsPage() {
  const userId = usePlatform((s) => s.userId);
  const orders = usePlatform((s) => s.orders);
  const gifts = usePlatform((s) => s.gifts);
  const [checkout, setCheckout] = useState<OrderInput | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [amount, setAmount] = useState(1000);
  const [custom, setCustom] = useState("");
  const [recipient, setRecipient] = useState("");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const now = useMemo(() => Date.now(), []);
  const facts = useMemo(() => factsOf(orders), [orders]);
  const until = memberUntil(facts, now);
  const use = benefitUse(facts, now);
  const saved = useMemo(() => orders.filter((o) => o.status === "confirmed" && o.benefits.length > 0)
    .reduce((n, o) => n + o.lines.filter((l) => l.amount < 0 && [MEMBERSHIP.name, ...MEMBERSHIP_PAST_NAMES].some((n) => l.label.startsWith(n))).reduce((m, l) => m - l.amount, 0), 0), [orders]);
  const giftAmount = custom ? Number(custom) : amount;
  const giftOk = Number.isInteger(giftAmount) && giftAmount >= GIFT_LIMITS.min && giftAmount <= GIFT_LIMITS.max && recipient.trim().length > 0;
  const copy = (code: string) => void navigator.clipboard?.writeText(code).then(() => setCopied(code)).catch(() => setCopied(null));

  return (
    <Shell>
      <PageTitle title="Rewards" hint="Coupons, membership and gift vouchers. All of it is demo money." />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Surface>
          <Heading aside={<Pill tone="warn">Demo offers</Pill>}><span className="flex items-center gap-1.5"><TicketPercent className="size-4 text-primary" aria-hidden />Coupons</span></Heading>
          <ul className="grid gap-3">
            {COUPONS.map((c) => (
              <li key={c.code} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t pt-3 first:border-t-0 first:pt-0">
                <div className="min-w-0"><p className="text-sm font-semibold">{c.title}</p><p className="text-xs text-muted-foreground">{c.detail}</p></div>
                <Button variant="outline" className="min-h-11 font-bold tracking-wider" aria-label={`Copy code ${c.code}`} onClick={() => copy(c.code)}><Copy aria-hidden />{copied === c.code ? "Copied" : c.code}</Button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Enter one code at checkout. Restaurant offers and membership savings apply on top.</p>
        </Surface>

        <Surface>
          <Heading aside={until ? <Pill tone="mint">Active</Pill> : <Pill>Not a member</Pill>}><span className="flex items-center gap-1.5"><Crown className="size-4 text-primary" aria-hidden />{MEMBERSHIP.name}</span></Heading>
          {until ? (
            <div className="grid gap-3" data-testid="membership-tracker">
              <p className="text-sm text-muted-foreground">Member until {whenLabel(until)}. Benefits reset on the 1st of each month.</p>
              <Meter label="Booking-fee waivers this month" used={use.waivers} limit={MEMBERSHIP.waivers} />
              <Meter label="Free rental this month" used={use.rentals} limit={MEMBERSHIP.rentals} />
              <p className="text-sm">{MEMBERSHIP.diningPct}% off dining bills: used on <span className="font-semibold">{use.dining}</span> bill{use.dining === 1 ? "" : "s"} this month</p>
              <p className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold text-primary">Saved so far with {MEMBERSHIP.name}: {inr(saved)} (simulated)</p>
            </div>
          ) : (
            <>
              <ul className="grid gap-1 text-sm text-muted-foreground">
                <li>Booking fee waived on {MEMBERSHIP.waivers} ticket orders a month</li>
                <li>{MEMBERSHIP.diningPct}% off dining bills, up to {inr(MEMBERSHIP.diningCap)} a bill</li>
                <li>{MEMBERSHIP.rentals} free 48-hour rental a month</li>
              </ul>
              <Button className="mt-3 min-h-12 w-full text-base font-bold" onClick={() => setCheckout({ kind: "membership" })}>Join for {inr(MEMBERSHIP.price)} a year (demo)</Button>
            </>
          )}
        </Surface>

        <Surface className="lg:col-span-2">
          <Heading aside={<Pill tone="warn">Demo money</Pill>}><span className="flex items-center gap-1.5"><GiftIcon className="size-4 text-primary" aria-hidden />Gift vouchers</span></Heading>
          <div className="grid gap-4 lg:grid-cols-2">
            <form className="grid gap-2.5" onSubmit={(e) => { e.preventDefault(); if (giftOk) setCheckout({ kind: "gift", amount: giftAmount, recipient: recipient.trim(), message: message.trim() }); }}>
              <div role="group" aria-label="Voucher amount" className="flex flex-wrap gap-2">
                {AMOUNTS.map((a) => <Chip key={a} active={!custom && amount === a} onClick={() => { setAmount(a); setCustom(""); }}>{inr(a)}</Chip>)}
              </div>
              <Input inputMode="numeric" aria-label="Other amount in rupees" placeholder={`Other amount (${inr(GIFT_LIMITS.min)} – ${inr(GIFT_LIMITS.max)})`} value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, "").slice(0, 5))} className="h-11 text-base" />
              <Input aria-label="Who is it for" placeholder="Who is it for?" maxLength={40} value={recipient} onChange={(e) => setRecipient(e.target.value)} className="h-11 text-base" />
              <Input aria-label="Message (optional)" placeholder="Message (optional)" maxLength={140} value={message} onChange={(e) => setMessage(e.target.value)} className="h-11 text-base" />
              <Button type="submit" disabled={!giftOk} className="min-h-12 text-base font-bold">Buy {giftOk ? inr(giftAmount) : ""} gift voucher</Button>
              <p className="text-xs text-muted-foreground">In this demo a voucher stays with the account that bought it and can be spent on that account's orders; the code can be shared as a keepsake only.</p>
            </form>
            <div>
              <h3 className="mb-1.5 text-sm font-semibold">Your vouchers</h3>
              {!userId ? <p className="text-sm text-muted-foreground">Sign in to buy and see gift vouchers.</p> : gifts.length === 0 ? <p className="text-sm text-muted-foreground">No gift vouchers yet. Bought vouchers appear here with their balance.</p> : (
                <ul className="grid gap-2">
                  {gifts.map((g) => (
                    <li key={g.code} data-testid="gift-voucher" className="rounded-lg bg-muted p-3">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                        <div className="min-w-0"><p className="font-bold tracking-wider">{g.code}</p><p className="truncate text-xs text-muted-foreground">For {g.recipient}{g.message ? ` · “${g.message}”` : ""}</p></div>
                        <p className="text-right text-sm"><span className="block font-display text-base font-bold text-primary">{inr(g.balance)}</span>of {inr(g.amount)}</p>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button variant="outline" className="min-h-11" onClick={() => copy(g.code)}><Copy aria-hidden />{copied === g.code ? "Copied" : "Copy code"}</Button>
                        <Button variant="outline" className="min-h-11" onClick={() => void share("Milo gift voucher (demo)", `${g.recipient}, here is a demo Milo gift voucher worth ${inr(g.amount)}: ${g.code}${g.message ? ` — ${g.message}` : ""}`, "/rewards").then((m) => setNote(m || null))}><Share2 aria-hidden />Share</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {note && <p role="status" className="mt-2 text-sm font-semibold text-primary">{note}</p>}
            </div>
          </div>
        </Surface>
      </div>
      <Checkout input={checkout} onClose={() => setCheckout(null)} />
    </Shell>
  );
}
