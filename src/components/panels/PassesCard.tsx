import { CircleCheck, Hourglass, Undo2 } from "lucide-react";
import { useState } from "react";

import { Disclosure, Heading, Pill, Surface } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MATCH_DELAY_MS, MAX_PER_BUYER, type Pass } from "@/sim/passes";
import { formatIST } from "@/sim/sales";
import { useApp } from "@/store";
import { SECTION_BY_ID, formatINR } from "@/venue/model";

export function PassesCard() {
  const passes = useApp((s) => s.passes);
  const now = useApp((s) => s.now);
  const listForReturn = useApp((s) => s.listForReturn);
  const withdrawListing = useApp((s) => s.withdrawListing);
  const [confirm, setConfirm] = useState<Pass | null>(null);
  const [error, setError] = useState<string | null>(null);
  const signedIn = useApp((s) => Boolean(s.user));
  const events = useApp((s) => s.events);
  const anyListed = passes.some((p) => p.status === "listed");

  return (
    <Surface>
      <Heading aside={<Pill tone={passes.length >= MAX_PER_BUYER ? "warn" : "muted"}><span data-testid="allowance">{passes.length} of {MAX_PER_BUYER} used</span></Pill>}>
        My passes
      </Heading>
      {passes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{signedIn ? "No passes yet. Each ticket you book becomes its own pass, saved to your account." : "No passes yet. Sign in to book: each ticket becomes its own pass, saved to your account."}</p>
      ) : (
        <ul className="grid gap-2">
          {passes.map((p) => {
            const wait = Math.max(0, Math.ceil((MATCH_DELAY_MS - (now - (p.listedAt ?? now))) / 1000));
            return (
              <li key={p.id} data-testid="pass" data-status={p.status} className="rounded-lg bg-muted/60 px-2.5 py-2">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <span className="min-w-0">
                    <span className={`block truncate text-sm font-semibold ${p.status === "resold" ? "text-muted-foreground line-through" : ""}`}>
                      {SECTION_BY_ID[p.sectionId]?.name} · {p.seat}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {p.id} · {formatINR(p.facePrice)} incl. fees
                    </span>
                  </span>
                  {p.status === "active" && <Pill tone="mint">Active</Pill>}
                  {p.status === "listed" && <Pill tone="warn">In queue</Pill>}
                  {p.status === "resold" && <Pill>Void · transferred</Pill>}
                </div>
                {p.status === "active" && (
                  <Button size="xs" variant="ghost" className="mt-1 text-muted-foreground" disabled={anyListed} onClick={() => { setError(null); setConfirm(p); }}>
                    <Undo2 /> Return at face value
                  </Button>
                )}
                {p.status === "listed" && (
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1 text-xs text-warning">
                      <Hourglass className="size-3" aria-hidden /> Next fan in the queue pays in about {wait}s (simulated)
                    </span>
                    <Button size="xs" variant="secondary" onClick={() => void withdrawListing(p.id).then(setError)}>
                      Withdraw
                    </Button>
                  </div>
                )}
                {p.refund && (
                  <p className="mt-1.5 flex items-start gap-1 text-xs text-primary" data-testid="refund">
                    <CircleCheck className="mt-0.5 size-3 shrink-0" aria-hidden />
                    <span>
                      Next fan paid {formatINR(p.refund.amount)}. Refunded once to: {p.refund.method} · {p.refund.ref} · {formatIST(p.refund.at)} IST. This pass is void; a new one was issued to them.
                    </span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-warning">{error}</p>}
      {signedIn && events.length > 0 && (
        <div className="mt-2 border-t pt-1.5">
          <Disclosure title="Pass history">
            <ul className="grid gap-1" data-testid="pass-history">
              {events.map((e) => (
                <li key={e.id} className="text-xs">
                  {formatIST(e.at)} IST · {e.passId} · {e.kind === "issued" ? "Issued" : e.kind === "listed" ? "Listed at face value" : e.kind === "withdrawn" ? "Withdrawn from queue" : "Matched and refunded (simulated)"}
                  {e.amount !== null && e.kind !== "listed" ? ` · ${formatINR(e.amount)}` : ""}{e.ref ? ` · ${e.ref}` : ""}
                </li>
              ))}
            </ul>
          </Disclosure>
        </div>
      )}
      <div className="mt-2 border-t pt-1.5">
        <Disclosure title="How returns work, and demo limits">
          <ul className="grid list-disc gap-1 pl-4">
            <li>Up to {MAX_PER_BUYER} tickets per account for this event across all orders. Returned passes still count.</li>
            <li>A pass can change owner once, only through the anonymous face-value queue. You can't set a price or choose who gets it.</li>
            <li>One pass can be listed at a time. Withdraw it any time before the next fan is matched; your other passes stay active.</li>
            <li>When matched, the next fan pays exactly what you paid, fees included. Your pass is voided and you are refunded once.</li>
            <li>Demo limits: there is no real queue, fan, payment or refund. The match is simulated about {MATCH_DELAY_MS / 1000} seconds after listing while the app is open. {signedIn ? "The limit is counted on your account, across devices." : "These passes were made on this device as a guest and stay on it; they are not part of any account."}</li>
          </ul>
        </Disclosure>
      </div>

      <Dialog open={Boolean(confirm)} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display">Return this pass at face value?</DialogTitle>
            <DialogDescription>
              It joins an anonymous queue. The next fan pays exactly {confirm ? formatINR(confirm.facePrice) : ""}, the price you paid including fees. You can't change the price or pick the buyer, and this pass can only change owner once.
            </DialogDescription>
          </DialogHeader>
          {confirm && (
            <p className="text-sm">
              <strong>{SECTION_BY_ID[confirm.sectionId]?.name} · {confirm.seat}</strong>
              <br />
              <span className="text-muted-foreground">You can withdraw until a fan is matched. It still counts towards your {MAX_PER_BUYER} tickets.</span>
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button variant="secondary" onClick={() => setConfirm(null)}>Keep my pass</Button>
            <Button
              onClick={() => {
                if (confirm) void listForReturn(confirm.id).then(setError);
                setConfirm(null);
              }}
            >
              List in face-value queue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Surface>
  );
}
