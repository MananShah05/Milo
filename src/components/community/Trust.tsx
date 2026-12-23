// Small honest signals next to a handle: email-confirmed status and what two people chose to share.
import { BadgeCheck } from "lucide-react";

import { TRUST_NOTE } from "@/community/shared";

export const Confirmed = ({ on }: { on: boolean }) =>
  on ? (
    <span data-testid="confirmed" title={TRUST_NOTE} className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-md bg-primary/10 px-1.5 py-0.5 align-middle text-[11px] font-semibold text-primary">
      <BadgeCheck className="size-3" aria-hidden />Email confirmed
    </span>
  ) : null;

export const Hints = ({ shared }: { shared: string[] }) =>
  shared.length > 0 ? <span data-testid="hints" className="block text-xs font-normal text-muted-foreground">In common: {shared.join(", ")}</span> : null;
