// What a plan's host and accepted members can do together: polls, shared expenses, sitting together
// and a private "I'm home" check-in. One section is open at a time so the plan page stays short.
import { Link } from "@tanstack/react-router";
import { Armchair, BarChart3, Check, Home, IndianRupee, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { LISTINGS, LISTING_BY_ID, dayKey, startOf, whenLabel } from "@/catalog/data";
import { call, useCommunity, useLoad } from "@/community/api";
import { parseRupees, rupees, splitPaise, upiLink } from "@/community/money";
import { EXPENSE_CATEGORIES, HOME_NOTE, MONEY_NOTE, POLL_KINDS, UPI_RE, type ExpenseCategory, type Ledger, type PlanDetail, type Poll, type PollKind, type PollOptionInput } from "@/community/shared";
import { Pill } from "@/components/bits";
import { Problem, at } from "@/components/community/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { buildIcs, downloadIcs } from "@/lib/downloads";
import { cn } from "@/lib/utils";

type Tool = "polls" | "money" | "seats" | "home";
type Act = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => Promise<boolean>;
const pick = "flex min-h-11 w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
const on = "border-primary/50 bg-accent";
const sheet = "max-h-[92dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-md";
const field = "grid gap-1.5 text-sm font-semibold";
const Segments = <T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) => (
  <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:grid-cols-4" role="radiogroup" aria-label={label}>
    {options.map(([v, text]) => (
      <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)} className={cn("min-h-11 rounded-lg px-1 text-sm font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", v === value ? "bg-card text-primary shadow-xs" : "text-muted-foreground")}>{text}</button>
    ))}
  </div>
);
const Tick = ({ checked, onChange, children, name }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; name?: string }) => (
  <label className={cn(pick, "cursor-pointer", checked && on)}>
    <input type="checkbox" className="size-5 shrink-0 accent-[var(--primary)]" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={name} />
    <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
  </label>
);

// ---------- Polls ----------
function PollForm({ plan, onClose, act }: { plan: PlanDetail; onClose: () => void; act: Act }) {
  const [kind, setKind] = useState<PollKind>("datetime");
  const [question, setQuestion] = useState("");
  const [times, setTimes] = useState<[string, string][]>(() => [[dayKey(plan.startsAt), "19:00"], [dayKey(plan.startsAt, 1), "19:00"]]);
  const [texts, setTexts] = useState(["", ""]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listings = LISTINGS.filter((l) => (kind === "film" ? l.kind === "movie" && l.status === "now" : l.kind === "dining") && (l.cities as string[]).includes(plan.city));
  const fallback: Record<PollKind, string> = { datetime: "When should we go?", film: "Which film?", dining: "Where should we eat?", custom: "" };
  const submit = async () => {
    const q = (question.trim() || fallback[kind]).trim();
    if (q.length < 3) return setError("Write the question you want to ask.");
    let options: PollOptionInput[];
    if (kind === "datetime") {
      options = times.map(([d, t]) => ({ label: "", startsAt: startOf(d, t), listingId: null }));
      if (options.some((o) => !Number.isFinite(o.startsAt) || (o.startsAt ?? 0) < Date.now() + 10 * 60_000)) return setError("Every choice needs a date and time in the future.");
    } else if (kind === "custom") {
      options = texts.map((t) => t.trim()).filter(Boolean).map((label) => ({ label, startsAt: null, listingId: null }));
    } else options = chosen.map((id) => ({ label: "", startsAt: null, listingId: id }));
    if (options.length < 2) return setError("Add at least 2 choices.");
    setBusy(true);
    const ok = await act(() => call("createPoll", { id: plan.id, kind, question: q, options }), "Poll started.");
    setBusy(false);
    if (ok) onClose();
    else setError("That poll couldn't be started. Check the choices and try again.");
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={sheet}>
        <DialogHeader><DialogTitle>New poll</DialogTitle><DialogDescription>Everyone in the plan gets one vote and can change it until the host closes the poll.</DialogDescription></DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Segments value={kind} options={POLL_KINDS} onChange={(k) => { setKind(k); setChosen([]); setError(null); }} label="What the poll is about" />
          <label className={field}>Question<Input data-testid="poll-question" value={question} onChange={(e) => setQuestion(e.target.value.slice(0, 120))} placeholder={fallback[kind] || "Ask the group something"} className="h-11 text-base" /></label>
          {kind === "datetime" && (
            <div className="grid gap-2">
              {times.map(([d, t], n) => (
                <div key={n} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                  <Input type="date" aria-label={`Choice ${n + 1} date`} value={d} min={dayKey(Date.now())} onChange={(e) => setTimes(times.map((x, k) => (k === n ? [e.target.value, x[1]] : x)))} className="h-11 text-base" />
                  <Input type="time" aria-label={`Choice ${n + 1} time, IST`} value={t} onChange={(e) => setTimes(times.map((x, k) => (k === n ? [x[0], e.target.value] : x)))} className="h-11 text-base" />
                </div>
              ))}
              {times.length < 6 && <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={() => setTimes([...times, [dayKey(plan.startsAt, times.length), "19:00"]])}><Plus aria-hidden />Add a time</Button>}
              <p className="text-xs text-muted-foreground">Times are in IST.</p>
            </div>
          )}
          {kind === "custom" && (
            <div className="grid gap-2">
              {texts.map((t, n) => <Input key={n} data-testid="poll-choice" aria-label={`Choice ${n + 1}`} value={t} onChange={(e) => setTexts(texts.map((x, k) => (k === n ? e.target.value.slice(0, 80) : x)))} placeholder={`Choice ${n + 1}`} className="h-11 text-base" />)}
              {texts.length < 6 && <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={() => setTexts([...texts, ""])}><Plus aria-hidden />Add a choice</Button>}
            </div>
          )}
          {(kind === "film" || kind === "dining") && (
            <div className="grid gap-1.5">
              <p className="text-xs text-muted-foreground">Choose 2 to 6 demo listings in this plan's city.</p>
              {listings.length === 0 && <p className="text-sm text-muted-foreground">Nothing to choose from in this city.</p>}
              {listings.map((l) => <Tick key={l.id} checked={chosen.includes(l.id)} onChange={(v) => setChosen(v ? [...chosen, l.id].slice(0, 6) : chosen.filter((x) => x !== l.id))}><span className="font-semibold">{l.title}</span> <span className="text-muted-foreground">· {l.tagline}</span></Tick>)}
            </div>
          )}
          <Problem>{error}</Problem>
          <Button data-testid="poll-create" type="submit" className="min-h-12 text-base font-bold" disabled={busy}>{busy ? "Starting…" : "Start poll"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PollCard({ poll, host, act, onApplied }: { poll: Poll; host: boolean; act: Act; onApplied: () => void }) {
  const [closing, setClosing] = useState(false);
  const [applying, setApplying] = useState(false);
  const total = poll.options.reduce((n, o) => n + o.votes, 0);
  const winner = poll.options.find((o) => o.id === poll.winner);
  // Remembered here too: a second tap can arrive before the list has reloaded with the first vote.
  const voted = useRef(false);
  const tap = (id: number) => {
    if (closing) return act(() => call("closePoll", { poll: poll.id, option: id }), "Poll closed.").then(() => setClosing(false));
    const first = poll.myVote === null && !voted.current;
    voted.current = true;
    return act(() => call("vote", { poll: poll.id, option: id }), first ? "Vote saved." : "Vote changed.").then((ok) => { if (!ok && first) voted.current = false; });
  };
  return (
    <li data-testid="poll" className="rounded-xl border p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <Pill tone={poll.status === "open" ? "mint" : "muted"}>{poll.status === "open" ? "Open" : "Closed"}</Pill>
        <span className="text-xs text-muted-foreground">Asked by {at(poll.by)} · {total} vote{total === 1 ? "" : "s"}</span>
      </div>
      <p className="mt-1 font-semibold text-foreground [overflow-wrap:anywhere]">{poll.question}</p>
      {winner && <p data-testid="poll-decision" className="mt-1 rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold text-primary">Decided: {winner.label}{poll.applied ? " · now the plan's date" : ""}</p>}
      {closing && <p className="mt-1 text-xs font-semibold text-warning">Tap the winning choice to close the poll.</p>}
      <ul className="mt-2 grid gap-1.5" role={poll.status === "open" ? "radiogroup" : undefined} aria-label={poll.question}>
        {poll.options.map((o) => {
          const mine = poll.myVote === o.id;
          const row = (
            <>
              <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", mine ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{mine && <Check className="size-3" aria-hidden />}</span>
              <span className="min-w-0 flex-1 text-foreground [overflow-wrap:anywhere]">{o.label}{mine && <span className="sr-only"> (your vote)</span>}</span>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{o.votes}</span>
            </>
          );
          return (
            <li key={o.id}>
              {poll.status === "open" ? <button type="button" role="radio" aria-checked={mine} data-testid="poll-option" onClick={() => void tap(o.id)} className={cn(pick, mine && on, "hover:bg-accent")}>{row}</button> : <div className={cn(pick, o.id === poll.winner && on)}>{row}</div>}
            </li>
          );
        })}
      </ul>
      {poll.canClose && <Button variant="outline" className="mt-2 h-auto min-h-11 whitespace-normal py-2 leading-tight" onClick={() => setClosing(!closing)}>{closing ? "Keep poll open" : "Close poll and choose winner…"}</Button>}
      {host && poll.status === "closed" && poll.kind === "datetime" && winner?.startsAt && !poll.applied && (
        <ApplyDate show={applying} setShow={setApplying} when={winner.startsAt} run={() => act(() => call("applyPoll", { poll: poll.id, confirm: true }), "The plan's date and time were changed.").then((ok) => { if (ok) onApplied(); setApplying(false); })} />
      )}
    </li>
  );
}
function ApplyDate({ show, setShow, when, run }: { show: boolean; setShow: (v: boolean) => void; when: number; run: () => void }) {
  if (when < Date.now()) return null;
  return show ? (
    <div data-testid="apply-confirm" className="mt-2 rounded-lg border border-dashed p-3">
      <p className="text-sm text-foreground">Change this plan to <span className="font-semibold">{whenLabel(when)}</span>? Everyone in the plan will see the new time. Bookings anyone already made are not changed.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button className="min-h-11 font-bold" onClick={run}>Yes, change the plan</Button>
        <Button variant="outline" className="min-h-11" onClick={() => setShow(false)}>Not now</Button>
      </div>
    </div>
  ) : <Button variant="outline" className="mt-2 h-auto min-h-11 whitespace-normal py-2" onClick={() => setShow(true)}>Use this date for the plan…</Button>;
}

type PollsLoad = { data: { polls: Poll[] } | null; error: string | null; loading: boolean; reload: () => Promise<void> };
function Polls({ plan, act, onPlanChanged, load }: { plan: PlanDetail; act: Act; onPlanChanged: () => void; load: PollsLoad }) {
  const { data, error, loading, reload } = load;
  const [creating, setCreating] = useState(false);
  const run: Act = async (fn, done) => { const ok = await act(fn, done); await reload(); return ok; };
  const host = plan.mine === "host";
  return (
    <div>
      {plan.status === "open" && <Button data-testid="new-poll" className="mb-3 min-h-11 font-bold" onClick={() => setCreating(true)}><Plus aria-hidden />New poll</Button>}
      {loading ? <p>Loading…</p> : !data ? <Problem>{error}</Problem> : data.polls.length === 0 ? <p>No polls yet. Ask the group about a date, a film, a place to eat or anything else.</p> : (
        <ul className="grid gap-3">{data.polls.map((p) => <PollCard key={p.id} poll={p} host={host} act={run} onApplied={onPlanChanged} />)}</ul>
      )}
      {!host && data && data.polls.some((p) => p.status === "open") && <p className="mt-2 text-xs">The host closes each poll and chooses the winner.</p>}
      {creating && <PollForm plan={plan} onClose={() => setCreating(false)} act={run} />}
    </div>
  );
}

// ---------- Shared expenses ----------
function ExpenseForm({ plan, ledger, onClose, act }: { plan: PlanDetail; ledger: Ledger; onClose: () => void; act: Act }) {
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [payer, setPayer] = useState(ledger.me);
  const [who, setWho] = useState<string[]>(ledger.people);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const paise = parseRupees(amount);
  const shares = paise && who.length ? splitPaise(paise, who.length) : [];
  const submit = async () => {
    if (!paise) return setError("Enter an amount in rupees, for example 1250 or 1250.50.");
    if (who.length === 0) return setError("Choose at least one person to share it.");
    setBusy(true);
    const name = label.trim() || (EXPENSE_CATEGORIES.find((c) => c[0] === category)?.[1] ?? "Expense");
    const ok = await act(() => call("addExpense", { id: plan.id, category, label: name, paise, payer, participants: who }), "Expense added.");
    setBusy(false);
    if (ok) onClose();
    else setError("That expense couldn't be added. Check it and try again.");
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={sheet}>
        <DialogHeader><DialogTitle>Add an expense</DialogTitle><DialogDescription>Record what someone really paid. It's split equally, to the exact paisa.</DialogDescription></DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Segments value={category} options={EXPENSE_CATEGORIES} onChange={setCategory} label="Kind of expense" />
          <label className={field}>Amount in ₹<Input data-testid="expense-amount" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^\d.,]/g, "").slice(0, 12)); setError(null); }} placeholder="0.00" className="h-11 text-base tabular-nums" /></label>
          <label className={field}>What was it for? <span className="font-normal text-muted-foreground">(optional)</span><Input value={label} onChange={(e) => setLabel(e.target.value.slice(0, 80))} placeholder="Dinner, cab, tickets…" className="h-11 text-base" /></label>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-sm font-semibold">Who paid?</legend>
            {ledger.people.map((h) => (
              <label key={h} className={cn(pick, "cursor-pointer", payer === h && on)}><input type="radio" name="payer" className="size-5 accent-[var(--primary)]" checked={payer === h} onChange={() => setPayer(h)} /><span className="truncate">@{h}{h === ledger.me ? " (you)" : ""}</span></label>
            ))}
          </fieldset>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-sm font-semibold">Split between</legend>
            {ledger.people.map((h) => <Tick key={h} checked={who.includes(h)} onChange={(v) => setWho(v ? ledger.people.filter((x) => x === h || who.includes(x)) : who.filter((x) => x !== h))}>@{h}{h === ledger.me ? " (you)" : ""}</Tick>)}
          </fieldset>
          {shares.length > 0 && <p data-testid="split-preview" className="rounded-lg bg-muted/60 px-3 py-2 text-sm">{shares[0] === shares[shares.length - 1] ? `${rupees(shares[0] ?? 0)} each` : `${rupees(shares[0] ?? 0)} or ${rupees(shares[shares.length - 1] ?? 0)} each, so the shares add up to exactly ${rupees(paise ?? 0)}`}</p>}
          <Problem>{error}</Problem>
          <Button data-testid="expense-save" type="submit" className="min-h-12 text-base font-bold" disabled={busy}>{busy ? "Adding…" : "Add expense"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The review before paying: who, how much, and the hand-off to the person's own UPI app. */
function SettleSheet({ plan, pay, onClose, act }: { plan: PlanDetail; pay: Ledger["toPay"][number]; onClose: () => void; act: Act }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const to = pay.to ?? "";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pay.upi ?? "");
      setCopied("UPI ID copied. Paste it in your UPI app.");
    } catch {
      setCopied("Copying isn't available here. Type the UPI ID into your UPI app.");
    }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={sheet}>
        <DialogHeader><DialogTitle>Settle up with {at(pay.to)}</DialogTitle><DialogDescription>Check the person and the amount before you pay. Milo doesn't send money and can't see whether you paid.</DialogDescription></DialogHeader>
        <dl data-testid="settle-review" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-xl border p-3 text-sm">
          <dt className="text-muted-foreground">Pay to</dt><dd className="font-semibold">{at(pay.to)}</dd>
          <dt className="text-muted-foreground">Amount</dt><dd className="font-display text-lg font-bold tabular-nums">{rupees(pay.paise)}</dd>
          <dt className="text-muted-foreground">For</dt><dd className="[overflow-wrap:anywhere]">{plan.title}</dd>
          <dt className="text-muted-foreground">UPI ID</dt><dd className="[overflow-wrap:anywhere]">{pay.upi ? <><span data-testid="settle-upi" className="font-semibold">{pay.upi}</span><span className="block text-xs text-muted-foreground">Typed in by {at(pay.to)}. Not checked by anyone: confirm the name your UPI app shows.</span></> : <span className="text-muted-foreground">{at(pay.to)} hasn't added one. Pay them however you agree.</span>}</dd>
        </dl>
        {pay.upi && UPI_RE.test(pay.upi) && (
          <div className="grid gap-2">
            <Button asChild variant="outline" className="min-h-12 text-base font-bold"><a data-testid="upi-open" href={upiLink(pay.upi, to, pay.paise, `Plan: ${plan.title}`)}>Open my UPI app</a></Button>
            <Button variant="outline" className="min-h-11" onClick={() => void copy()}>Copy UPI ID instead</Button>
            {copied && <p role="status" className="text-xs font-semibold text-primary">{copied}</p>}
            <p className="text-xs text-muted-foreground">Opens a UPI app on this phone, if you have one. You approve the payment and enter your PIN there, never here. Nothing happens on a computer without a UPI app.</p>
          </div>
        )}
        <Button data-testid="settle-report" className="h-auto min-h-12 whitespace-normal py-2 text-base font-bold leading-tight" disabled={busy || pay.waiting || !to}
          onClick={() => { setBusy(true); void act(() => call("reportSettlement", { id: plan.id, to, paise: pay.paise }), `${at(pay.to)} has been asked to confirm they received ${rupees(pay.paise)}.`).then((ok) => { setBusy(false); if (ok) onClose(); }); }}>
          {pay.waiting ? "Waiting for them to confirm" : `I've paid ${rupees(pay.paise)} — ask ${at(pay.to)} to confirm`}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function UpiField({ onSaved }: { onSaved: () => void }) {
  const { data } = useLoad("profile", {}, "profile");
  const [value, setValue] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const cur = value ?? data?.profile.upi ?? "";
  const save = async () => {
    if (!data) return;
    if (cur && !UPI_RE.test(cur)) return setNote("That doesn't look like a UPI ID. It should look like name@bank.");
    const { confirmed: _c, ...rest } = data.profile;
    const r = await call("saveProfile", { ...rest, upi: cur || null });
    setNote(r.ok ? (cur ? "Saved. Only people who owe you in a plan can see it." : "Removed.") : r.error);
    if (r.ok) onSaved();
  };
  return (
    <form className="mt-3 grid gap-1.5 rounded-lg border border-dashed p-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label className={field}><span className="text-foreground">Your UPI ID <span className="font-normal text-muted-foreground">(optional)</span></span>
        <span className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><Input data-testid="upi-input" value={cur} onChange={(e) => { setValue(e.target.value.trim().slice(0, 80)); setNote(null); }} placeholder="name@bank" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-11 text-base" /><Button type="submit" variant="outline" className="h-11" disabled={!data}>Save</Button></span>
      </label>
      <p className="text-xs">Shown only to a plan member while they owe you money, so they can pay you. It isn't verified.</p>
      {note && <p role="status" className="text-xs font-semibold text-primary">{note}</p>}
    </form>
  );
}

function Money({ plan, act }: { plan: PlanDetail; act: Act }) {
  const { data, error, loading, reload } = useLoad("expenses", { id: plan.id }, plan.id, 20_000);
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<Ledger["toPay"][number] | null>(null);
  const run: Act = async (fn, done) => { const ok = await act(fn, done); await reload(); return ok; };
  const small = "min-h-11 px-3 text-sm font-semibold";
  if (loading) return <p>Loading…</p>;
  if (!data) return <Problem>{error}</Problem>;
  const asked = data.settlements.filter((s) => s.status === "reported");
  return (
    <div className="grid gap-3">
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs"><Pill tone="warn" className="mr-1.5">Manual tracking</Pill>{MONEY_NOTE}</p>
      <Button data-testid="add-expense" className="min-h-11 justify-self-start font-bold" onClick={() => setAdding(true)}><Plus aria-hidden />Add expense</Button>
      {(data.toPay.length > 0 || data.toReceive.length > 0 || asked.length > 0) && (
        <ul className="grid gap-2">
          {data.toPay.map((t) => (
            <li key={`p${t.to}`} data-testid="to-pay" className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <p className="text-foreground">You owe <span className="font-semibold">{at(t.to)}</span> <span className="font-semibold tabular-nums">{rupees(t.paise)}</span>{t.waiting && <span className="block text-xs text-muted-foreground">You said you paid. Waiting for them to confirm.</span>}</p>
              {t.to && <Button className={small} onClick={() => setPaying(t)}>{t.waiting ? "Review" : "Settle up"}</Button>}
            </li>
          ))}
          {data.toReceive.map((t) => <li key={`r${t.from}`} className="rounded-xl border p-3 text-foreground"><span className="font-semibold">{at(t.from)}</span> owes you <span className="font-semibold tabular-nums">{rupees(t.paise)}</span></li>)}
          {asked.map((s) => (
            <li key={s.id} data-testid="settlement" className="grid gap-2 rounded-xl border border-primary/40 bg-primary/5 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              {s.mine === "recipient" ? (
                <>
                  <p className="text-foreground"><span className="font-semibold">{at(s.from)}</span> says they paid you <span className="font-semibold tabular-nums">{rupees(s.paise)}</span>.<span className="block text-xs text-muted-foreground">Check your own bank or UPI app before you confirm.</span></p>
                  <div className="flex gap-1.5">
                    <Button className={small} onClick={() => void run(() => call("answerSettlement", { settlement: s.id, confirm: true }), "Marked as received.")}>I received it</Button>
                    <Button variant="outline" className={small} onClick={() => void run(() => call("answerSettlement", { settlement: s.id, confirm: false }), "Marked as not received. The amount is still owed.")}>Not received</Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-foreground">Waiting for <span className="font-semibold">{at(s.to)}</span> to confirm <span className="font-semibold tabular-nums">{rupees(s.paise)}</span>.</p>
                  <Button variant="outline" className={small} onClick={() => void run(() => call("cancelSettlement", { settlement: s.id }), "Payment report cancelled.")}>Cancel</Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {data.expenses.length === 0 ? <p>No expenses yet. Add tickets, food or travel that someone paid for the group.</p> : (
        <>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Balances</h3>
            {data.balances.length === 0 ? <p data-testid="settled">Everyone is settled up.</p> : (
              <ul data-testid="balances">{data.balances.map((b, n) => <li key={b.handle ?? n} className="flex justify-between gap-2 border-t py-1.5 first:border-t-0"><span className="truncate text-foreground">{at(b.handle)}</span><span className="tabular-nums">{b.paise > 0 ? `is owed ${rupees(b.paise)}` : `owes ${rupees(b.paise)}`}</span></li>)}</ul>
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Expenses</h3>
            <ul>
              {data.expenses.map((e) => (
                <li key={e.id} data-testid="expense" className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t py-1.5 first:border-t-0">
                  <p className="min-w-0"><span className="font-semibold text-foreground [overflow-wrap:anywhere]">{e.label}</span> <span className="tabular-nums text-foreground">{rupees(e.paise)}</span><span className="block text-xs">Paid by {at(e.payer)} · split between {e.shares.length}: {e.shares.map((s) => `${at(s.handle)} ${rupees(s.paise)}`).join(", ")}</span></p>
                  {e.canRemove && <button type="button" aria-label={`Remove ${e.label}`} onClick={() => void run(() => call("removeExpense", { expense: e.id }), "Expense removed.")} className="grid size-11 place-items-center rounded-full hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"><Trash2 className="size-4" aria-hidden /></button>}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
      <UpiField onSaved={() => void reload()} />
      {adding && <ExpenseForm plan={plan} ledger={data} onClose={() => setAdding(false)} act={run} />}
      {paying && <SettleSheet plan={plan} pay={paying} onClose={() => setPaying(null)} act={run} />}
    </div>
  );
}

// ---------- Sit together ----------
function Seats({ plan }: { plan: PlanDetail }) {
  const me = useCommunity((s) => s.me?.handle ?? "");
  const people = [...new Set([plan.host, ...(plan.members ?? [])].filter((h): h is string => Boolean(h)))];
  // The person booking is ticked to begin with, also when their handle arrives after this screen has opened.
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const who = people.filter((h) => ticks[h] ?? h === me);
  const listing = plan.listingId ? LISTING_BY_ID[plan.listingId] : undefined;
  if (!listing || (listing.kind !== "movie" && listing.kind !== "event")) return <p>Sitting together works for plans linked to a film or an event. This plan isn't linked to one.</p>;
  const okCount = who.length >= 2 && who.length <= 5;
  return (
    <div className="grid gap-2">
      <p>Choose 2 to 5 people from this plan, then one person books for all of them. {listing.kind === "movie" ? "We look for seats side by side in one row." : "We suggest one ticket type so you're in the same section; places inside a section aren't reserved, so sitting next to each other can't be promised."}</p>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-sm font-semibold text-foreground">Who's going? <span className="font-normal text-muted-foreground">({who.length} chosen)</span></legend>
        {people.map((h) => <Tick key={h} checked={who.includes(h)} onChange={(v) => setTicks({ ...ticks, [h]: v })}>@{h}{h === me ? " (you)" : ""}</Tick>)}
      </fieldset>
      {people.length < 2 && <p>Nobody else has been accepted into this plan yet.</p>}
      {who.length > 5 && <Problem>One account can book 5 tickets for an event at most. Choose up to 5 people, or split into two bookings.</Problem>}
      {okCount ? (
        <Button asChild className="h-auto min-h-12 whitespace-normal py-2 text-center text-base font-bold leading-tight">{listing.kind === "event" && listing.concert
          ? <Link data-testid="sit-together-go" to="/concert" search={{ plan: plan.id, party: who.length, who: who.join(",") }}>Book {who.length} tickets in one section</Link>
          : <Link data-testid="sit-together-go" to="/listing/$id" params={{ id: listing.id }} search={{ plan: plan.id, party: who.length, date: dayKey(plan.startsAt), who: who.join(",") }}>{listing.kind === "movie" ? `Find ${who.length} seats together` : `Book ${who.length} tickets in one section`}</Link>}</Button>
      ) : <Button className="min-h-12 text-base font-bold" disabled>Choose 2 to 5 people</Button>}
      <p className="text-xs">The person who books pays for and holds every ticket (demo checkout, simulated payment). Nobody else is charged, joining this plan never books anything, and tickets are never shown to the group. Use Expenses to split the cost.</p>
    </div>
  );
}

// ---------- I'm home ----------
const CLOCK = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
function HomeCheck({ plan, act }: { plan: PlanDetail; act: Act }) {
  const { data, loading } = useLoad("friends", {}, "friends");
  const friends = (data?.friends ?? []).filter((f) => f.state === "friends");
  const [to, setTo] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const remindAt = Math.max(plan.startsAt + 3 * 3_600_000, Date.now() + 30 * 60_000);
  const remind = () => downloadIcs(buildIcs({ uid: `home-${plan.id}`, start: remindAt, end: remindAt + 10 * 60_000, title: "Tell a friend you're home (Milo)", description: "Open the plan in Milo and tap \"I'm home\". In-app only: nobody is alerted automatically.", location: "", alarmMinutes: 0, now: Date.now() }), "im-home-reminder.ics");
  return (
    <div className="grid gap-2">
      <p>After the outing, tell one friend you got home. It goes only to the friend you choose.</p>
      {loading ? <p>Loading…</p> : friends.length === 0 ? <p className="rounded-lg border border-dashed px-3 py-2">You have no friends in Plans yet. Add someone you trust from <Link to="/plans" search={{ tab: "friends" }} className="font-semibold text-primary underline">Friends</Link> first.</p> : (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-sm font-semibold text-foreground">Tell</legend>
          {friends.map((f) => <label key={f.handle} className={cn(pick, "cursor-pointer", to === f.handle && on)}><input type="radio" name="home-friend" className="size-5 accent-[var(--primary)]" checked={to === f.handle} onChange={() => { setTo(f.handle); setSent(null); }} /><span className="truncate text-foreground">@{f.handle}</span></label>)}
        </fieldset>
      )}
      <Button data-testid="im-home" className="h-auto min-h-12 whitespace-normal py-2 text-base font-bold leading-tight" disabled={!to} onClick={() => { if (to) void act(() => call("checkIn", { id: plan.id, handle: to }).then((r) => { if (r.ok) setSent(`Sent to @${to} at ${CLOCK.format(r.at).replace(/am|pm/i, (m) => m.toUpperCase())} IST. They'll see it when they next open Plans.`); return r; }), "Check-in sent."); }}><Home aria-hidden />{to ? `Tell @${to} I'm home` : "Choose a friend"}</Button>
      {sent && <p data-testid="home-sent" role="status" className="text-sm font-semibold text-primary">{sent}</p>}
      <Button variant="outline" className="h-auto min-h-11 whitespace-normal py-2 leading-tight" onClick={remind}>Add a reminder to my calendar ({whenLabel(remindAt)})</Button>
      <p className="text-xs">{HOME_NOTE} The calendar reminder stays on your device.</p>
    </div>
  );
}

export function PlanTools({ plan, onPlanChanged }: { plan: PlanDetail; onPlanChanged: () => void }) {
  const [tool, setTool] = useState<Tool | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const waiting = useCommunity((s) => s.me?.settlements ?? 0);
  const polls = useLoad("polls", { id: plan.id }, plan.id, 15_000);
  const decided = polls.data?.polls ?? [];
  useEffect(() => setMsg(null), [tool]);
  const act: Act = async (fn, done) => {
    const r = await fn();
    setMsg(r.ok ? done : (r.error ?? "That didn't work."));
    void useCommunity.getState().refresh();
    return r.ok;
  };
  const tools: [Tool, string, typeof Home, string][] = [["polls", "Polls", BarChart3, decided.some((p) => p.status === "open") ? "Vote open" : ""], ["money", "Expenses", IndianRupee, waiting > 0 ? "Needs you" : ""], ["seats", "Sit together", Armchair, ""], ["home", "I'm home", Home, ""]];
  const winners = decided.filter((p) => p.status === "closed" && p.winner !== null).slice(0, 3);
  return (
    <section data-testid="plan-tools" className="rounded-xl border bg-card p-4">
      <h2 className="font-display text-base font-semibold">Plan together</h2>
      {winners.length > 0 && (
        <ul data-testid="decisions" className="mt-2 grid gap-1">
          {winners.map((p) => <li key={p.id} className="rounded-lg bg-primary/10 px-3 py-1.5 text-sm"><span className="text-muted-foreground">{p.question} </span><span className="font-semibold text-primary">{p.options.find((o) => o.id === p.winner)?.label}</span></li>)}
        </ul>
      )}
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4" role="tablist" aria-label="Plan tools">
        {tools.map(([id, label, Icon, flag]) => (
          <button key={id} type="button" role="tab" aria-selected={tool === id} data-testid={`tool-${id}`} onClick={() => setTool(tool === id ? null : id)}
            className={cn("relative flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2 text-sm font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring", tool === id ? "border-primary/50 bg-accent text-primary" : "bg-card hover:bg-accent")}>
            <Icon className="size-4 shrink-0" aria-hidden /><span className="truncate">{label}</span>
            {flag && <span role="status" aria-label={flag} className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary" />}
          </button>
        ))}
      </div>
      {msg && <p role="status" data-testid="tool-msg" className="mt-2 text-sm font-semibold text-primary">{msg}</p>}
      {tool && (
        <div role="tabpanel" className="mt-3 border-t pt-3 text-sm text-muted-foreground">
          {tool === "polls" && <Polls plan={plan} act={act} onPlanChanged={onPlanChanged} load={polls} />}
          {tool === "money" && <Money plan={plan} act={act} />}
          {tool === "seats" && <Seats plan={plan} />}
          {tool === "home" && <HomeCheck plan={plan} act={act} />}
        </div>
      )}
    </section>
  );
}
