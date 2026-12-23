// A "Sit together" group carried from a plan into booking. The address only names the plan and a head
// count; the plan itself (read from the server as this person) decides whether it counts.
import type { PlanDetail } from "@/community/shared";

export interface Party {
  key: string;
  n: number;
  title: string;
  date: string | null;
  who: string[];
}
export type PartySearch = { plan?: string; party?: number; date?: string; who?: string };

/** Reads the group fields out of an address, dropping anything malformed. */
export function partySearch(s: Record<string, unknown>): PartySearch {
  const out: PartySearch = {};
  const plan = s["plan"];
  const party = Number(s["party"]);
  const date = s["date"];
  const who = s["who"];
  if (typeof plan === "string" && /^[0-9a-f-]{36}$/i.test(plan)) out.plan = plan;
  if (Number.isInteger(party) && party >= 2 && party <= 5) out.party = party;
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) out.date = date;
  if (typeof who === "string" && /^[a-z0-9_,]{3,120}$/.test(who)) out.who = who;
  return out;
}

/** The group, only for the plan's host or an accepted member, only for this listing, and only for 2 to 5 people. */
export function partyFrom(plan: PlanDetail | null | undefined, listingId: string, search: { party?: unknown; date?: unknown; who?: unknown }): Party | null {
  // Checked again here: an address typed by hand can carry a number the search rules left out.
  const n = Number(search.party);
  if (!plan || !Number.isInteger(n) || n < 2 || n > 5 || plan.listingId !== listingId || (plan.mine !== "host" && plan.mine !== "accepted")) return null;
  const people = [plan.host, ...(plan.members ?? [])];
  return { key: plan.id, n, title: plan.title, date: typeof search.date === "string" ? search.date : null, who: String(search.who ?? "").split(",").filter((h) => people.includes(h)).slice(0, 5) };
}
