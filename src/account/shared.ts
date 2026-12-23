// Shared by the browser and the server: the demo event's id and the wording for refused account actions.
import { MAX_PER_BUYER } from "@/sim/passes";

export const EVENT_ID = "aarohi-sen-2027-01-16";

export interface PassEvent {
  id: number;
  passId: string;
  kind: "issued" | "listed" | "withdrawn" | "matched";
  amount: number | null;
  ref: string | null;
  at: number;
}

export type ActionResult = { ok: true } | { ok: false; code: string; used?: number };

export function accountMessage(code: string, used?: number): string {
  switch (code) {
    case "limit":
      return `Limit is ${MAX_PER_BUYER} tickets per account for this event, returned passes included — you have used ${used ?? MAX_PER_BUYER}.`;
    case "qty":
      return `Choose between 1 and ${MAX_PER_BUYER} tickets.`;
    case "section":
      return "Choose a section.";
    case "missing":
      return "Pass not found on this account.";
    case "resold":
      return "This pass has already changed owner once and can't be listed again.";
    case "already":
      return "This pass is already in the queue.";
    case "one":
      return "You can list one pass at a time. Withdraw the listed pass or wait for it to be matched.";
    case "closed":
      return "Listing closes when the show starts.";
    case "not_listed":
      return "Only a listed pass that hasn't been matched can be withdrawn.";
    default:
      return "That didn't go through. Please try again.";
  }
}
