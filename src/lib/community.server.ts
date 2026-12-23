// Every Plans rule lives here: who may see a plan, who may chat, how many requests and messages
// are allowed. The browser has no access to these tables; it asks this code, which always starts
// from the verified signed-in person. Handles are the only identity that ever leaves the server.
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { CITIES, LISTING_BY_ID, dayKey, listingDays, startOf, whenLabel } from "@/catalog/data";
import { soloSlotOpen } from "@/catalog/occurrence";
import { netBalances, splitPaise, transfersFor } from "@/community/money";
import {
  HANDLE_RE, INTERESTS, LANGUAGES, LIMITS, UPI_RE, handleProblem, sharedHints,
  type Budget, type Expense, type ExpenseCategory, type Friend, type Ledger, type MemberStatus, type Message, type OpName, type Ops, type PlanSummary, type Poll, type PollKind, type Relation, type Res, type ThreadInfo,
} from "@/community/shared";

type Db = typeof import("@/integrations/supabase/client.server").supabaseAdmin;
interface Ctx {
  db: Db;
  uid: string;
  now: number;
}
class Refuse extends Error {}
const no = (msg: string): never => {
  throw new Refuse(msg);
};
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IST = 5.5 * HOUR;
const iso = (ms: number) => new Date(ms).toISOString();

/** A list query's rows. */
async function rows<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}
/** A single-row query's row, or null when there is none. */
async function one<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}
async function handles(c: Ctx, ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids)];
  if (uniq.length === 0) return new Map();
  const d = await rows(c.db.from("community_handles").select("user_id, handle").in("user_id", uniq));
  return new Map(d.map((r) => [r.user_id, r.handle]));
}
async function myHandle(c: Ctx): Promise<string | null> {
  return (await one(c.db.from("community_handles").select("handle").eq("user_id", c.uid).maybeSingle()))?.handle ?? null;
}
async function requireHandle(c: Ctx): Promise<string> {
  return (await myHandle(c)) ?? no("Choose a handle first.");
}
/** People I blocked or who blocked me. */
async function blockSet(c: Ctx): Promise<Set<string>> {
  const d = await rows(c.db.from("user_blocks").select("blocker, blocked").or(`blocker.eq.${c.uid},blocked.eq.${c.uid}`));
  return new Set(d.map((r) => (r.blocker === c.uid ? r.blocked : r.blocker)));
}
/** The person behind a handle. Blocked people look like they don't exist. */
async function idOf(c: Ctx, handle: string, blocked?: Set<string>): Promise<string> {
  const d = await one(c.db.from("community_handles").select("user_id").eq("handle", handle).maybeSingle());
  if (!d || (blocked ?? (await blockSet(c))).has(d.user_id)) return no("No one uses that handle.");
  return d.user_id;
}
const friendRows = (c: Ctx) => rows(c.db.from("friendships").select("user_a, user_b, requested_by, status").or(`user_a.eq.${c.uid},user_b.eq.${c.uid}`));
const other = (r: { user_a: string; user_b: string }, uid: string) => (r.user_a === uid ? r.user_b : r.user_a);
const friendSet = async (c: Ctx) => new Set((await friendRows(c)).filter((r) => r.status === "accepted").map((r) => other(r, c.uid)));
const pair = (a: string, b: string) => (a < b ? ([a, b] as const) : ([b, a] as const));
const dmKey = (a: string, b: string) => pair(a, b).join(":");

const PLAN_COLS = "id, host_id, title, description, city, starts_at, listing_id, spots, visibility, status, meetup";
interface PlanRow {
  id: string;
  host_id: string;
  title: string;
  description: string;
  city: string;
  starts_at: string;
  listing_id: string | null;
  spots: number;
  visibility: string;
  status: string;
  meetup: string;
}
type MemberRow = { plan_id: string; user_id: string; status: string; note?: string };
const statusIn = (m: MemberRow[], planId: string, uid: string) => m.find((x) => x.plan_id === planId && x.user_id === uid)?.status ?? null;
function visible(c: Ctx, p: PlanRow, friends: Set<string>, blocked: Set<string>, mine: string | null): boolean {
  if (p.host_id === c.uid) return true;
  if (blocked.has(p.host_id)) return false;
  if (mine === "accepted") return true;
  return p.visibility === "public" || friends.has(p.host_id);
}
async function summaries(c: Ctx, plans: PlanRow[]): Promise<PlanSummary[]> {
  if (plans.length === 0) return [];
  const mem: MemberRow[] = await rows(c.db.from("plan_members").select("plan_id, user_id, status").in("plan_id", plans.map((p) => p.id)).or(`status.eq.accepted,user_id.eq.${c.uid}`));
  const names = await handles(c, plans.map((p) => p.host_id));
  return plans.map((p) => summary(c, p, mem, names));
}
function summary(c: Ctx, p: PlanRow, mem: MemberRow[], names: Map<string, string>): PlanSummary {
  return {
    id: p.id, title: p.title, description: p.description, city: p.city, startsAt: Date.parse(p.starts_at), listingId: p.listing_id, spots: p.spots,
    taken: mem.filter((m) => m.plan_id === p.id && m.status === "accepted").length,
    visibility: p.visibility === "friends" ? "friends" : "public", status: p.status === "closed" ? "closed" : "open", host: names.get(p.host_id) ?? null,
    mine: p.host_id === c.uid ? "host" : (statusIn(mem, p.id, c.uid) as MemberStatus | null),
  };
}
async function loadPlan(c: Ctx, id: string): Promise<{ p: PlanRow; mem: MemberRow[]; inside: boolean }> {
  const p: PlanRow | null = await one(c.db.from("plans").select(PLAN_COLS).eq("id", id).maybeSingle());
  if (!p) return no("This plan isn't available.");
  const mem: MemberRow[] = await rows(c.db.from("plan_members").select("plan_id, user_id, status, note").eq("plan_id", id));
  const mine = statusIn(mem, id, c.uid);
  if (!visible(c, p, await friendSet(c), await blockSet(c), mine)) return no("This plan isn't available.");
  return { p, mem, inside: p.host_id === c.uid || mine === "accepted" };
}
async function hostPlan(c: Ctx, id: string): Promise<PlanRow> {
  const p: PlanRow | null = await one(c.db.from("plans").select(PLAN_COLS).eq("id", id).eq("host_id", c.uid).maybeSingle());
  return p ?? no("Only the host can do that.");
}

/** Like loadPlan, but only for the host and accepted members. `ids` are those people. */
async function insidePlan(c: Ctx, id: string) {
  const r = await loadPlan(c, id);
  if (!r.inside) return no("Only the host and accepted members can use this.");
  return { ...r, ids: [r.p.host_id, ...r.mem.filter((m) => m.status === "accepted").map((m) => m.user_id)] };
}
/** Accounts whose email is confirmed, asked of the sign-in system each time. */
async function confirmedSet(c: Ctx, ids: string[]): Promise<Set<string>> {
  const uniq = [...new Set(ids)];
  if (uniq.length === 0) return new Set();
  return new Set(await rows(c.db.rpc("community_confirmed", { p_ids: uniq })));
}
const profileOf = (c: Ctx, uid: string) => one(c.db.from("community_profiles").select("interests, languages, budget, share, upi_id").eq("user_id", uid).maybeSingle());
/** What I have in common with each person, only when both of us chose to share. Budget never takes part. */
async function hintsFor(c: Ctx, ids: string[]): Promise<Map<string, string[]>> {
  const mine = await profileOf(c, c.uid);
  const uniq = [...new Set(ids)].filter((x) => x !== c.uid);
  if (!mine?.share || uniq.length === 0) return new Map();
  const theirs = await rows(c.db.from("community_profiles").select("user_id, interests, languages").in("user_id", uniq).eq("share", true));
  return new Map(theirs.map((t) => [t.user_id, sharedHints(mine, t)]));
}
const relationOf = (fr: { user_a: string; user_b: string; requested_by: string; status: string }[], uid: string, them: string): Relation => {
  const r = fr.find((x) => other(x, uid) === them);
  return !r ? "none" : r.status === "accepted" ? "friends" : r.requested_by === uid ? "requested" : "incoming";
};

/** A plan's expenses, confirmed payments and what they add up to. */
async function ledgerData(c: Ctx, planId: string) {
  const exp = await rows(c.db.from("plan_expenses").select("id, created_by, payer, category, label, amount_paise, participants, shares, created_at").eq("plan_id", planId).is("removed_at", null).order("created_at", { ascending: false }).limit(100));
  const COLS = "id, from_user, to_user, amount_paise, status, created_at";
  // Confirmed payments are read on their own, page by page, so reported or cancelled rows can never push them out of the totals.
  const confirmed: { id: string; from_user: string; to_user: string; amount_paise: number; status: string; created_at: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await rows(c.db.from("plan_settlements").select(COLS).eq("plan_id", planId).eq("status", "confirmed").order("id", { ascending: true }).range(from, from + 999));
    confirmed.push(...page);
    if (page.length < 1000) break;
  }
  const waiting = await rows(c.db.from("plan_settlements").select(COLS).eq("plan_id", planId).eq("status", "reported").limit(500));
  const mineRecent = await rows(c.db.from("plan_settlements").select(COLS).eq("plan_id", planId).or(`from_user.eq.${c.uid},to_user.eq.${c.uid}`).order("created_at", { ascending: false }).limit(30));
  const seen = new Set<string>();
  const sets = [...waiting, ...mineRecent, ...confirmed].filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true))).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const net = netBalances(
    exp.map((e) => ({ payer: e.payer, paise: e.amount_paise, shares: e.participants.map((who, n) => ({ who, paise: e.shares[n] ?? 0 })) })),
    confirmed.map((s) => ({ from: s.from_user, to: s.to_user, paise: s.amount_paise })),
  );
  return { exp, sets, net, transfers: transfersFor(net) };
}

/** Chats this person belongs to, newest first, with whether something new is waiting. */
async function threadList(c: Ctx): Promise<ThreadInfo[]> {
  const blocked = await blockSet(c);
  const friends = [...(await friendSet(c))].filter((f) => !blocked.has(f));
  const joined = (await rows(c.db.from("plan_members").select("plan_id").eq("user_id", c.uid).eq("status", "accepted"))).map((r) => r.plan_id);
  const hosted = (await rows(c.db.from("plans").select("id").eq("host_id", c.uid))).map((r) => r.id);
  const planIds = [...new Set([...joined, ...hosted])];
  const plans = planIds.length ? await rows(c.db.from("plans").select("id, title, starts_at").in("id", planIds).gt("starts_at", iso(c.now - 30 * DAY))) : [];
  const names = await handles(c, friends);
  const keys = friends.filter((f) => names.has(f)).map((f) => dmKey(c.uid, f));
  const planMsgs = plans.length ? await rows(c.db.from("messages").select("plan_id, sender_id, body, created_at").in("plan_id", plans.map((p) => p.id)).order("id", { ascending: false }).limit(400)) : [];
  const dmMsgs = keys.length ? await rows(c.db.from("messages").select("dm_key, sender_id, body, created_at").in("dm_key", keys).order("id", { ascending: false }).limit(400)) : [];
  const reads = new Map((await rows(c.db.from("chat_reads").select("thread, last_read_at").eq("user_id", c.uid))).map((r) => [r.thread, Date.parse(r.last_read_at)]));
  const info = (kind: "plan" | "dm", id: string, title: string, thread: string, last: { sender_id: string; body: string; created_at: string } | undefined): ThreadInfo => {
    const at = last ? Date.parse(last.created_at) : null;
    return { kind, id, title, last: last ? last.body.slice(0, 80) : null, at, unread: Boolean(last && at !== null && last.sender_id !== c.uid && at > (reads.get(thread) ?? 0)) };
  };
  const out = [
    ...plans.map((p) => info("plan", p.id, p.title, `p:${p.id}`, planMsgs.find((m) => m.plan_id === p.id))),
    ...friends.flatMap((f) => {
      const h = names.get(f);
      return h ? [info("dm", h, `@${h}`, `d:${dmKey(c.uid, f)}`, dmMsgs.find((m) => m.dm_key === dmKey(c.uid, f)))] : [];
    }),
  ];
  return out.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

/** Who a chat is with, and whether this person may read and write it. */
async function openThread(c: Ctx, t: { plan: string | null; dm: string | null }) {
  if (t.plan) {
    const { p, inside } = await loadPlan(c, t.plan);
    if (!inside) return no("Only the host and accepted members can open this chat.");
    return { col: "plan_id" as const, key: p.id, thread: `p:${p.id}`, title: p.title, canSend: p.status === "open", note: p.status === "open" ? null : "This plan is closed, so the chat is read-only." };
  }
  if (!t.dm) return no("Choose a chat.");
  const them = await idOf(c, t.dm);
  if (!(await friendSet(c)).has(them)) return no("You can chat 1:1 only with friends.");
  const key = dmKey(c.uid, them);
  return { col: "dm_key" as const, key, thread: `d:${key}`, title: `@${t.dm}`, canSend: true, note: null };
}

const handle = z.string().regex(HANDLE_RE);
const uuid = z.string().uuid();
const none = z.object({});
const target = z.object({ plan: uuid.nullable(), dm: handle.nullable() });
const text = (max: number) => z.string().trim().max(max);
const SCHEMAS: { [K in OpName]: z.ZodType<Ops[K]["in"]> } = {
  me: none, leaveCommunity: none, friends: none, mine: none, threads: none,
  setHandle: z.object({ handle: z.string().max(40) }),
  find: z.object({ handle }), friendRequest: z.object({ handle }), unfriend: z.object({ handle }), block: z.object({ handle }), unblock: z.object({ handle }),
  friendRespond: z.object({ handle, accept: z.boolean() }),
  report: z.object({ handle: handle.nullable(), planId: uuid.nullable(), messageId: z.number().int().positive().nullable(), reason: z.string().trim().min(3).max(300) }),
  createPlan: z.object({
    title: z.string().trim().min(3).max(80), description: text(600), city: z.string().max(30), startsAt: z.number().int(), listingId: z.string().max(40).nullable(),
    spots: z.number().int().min(1).max(LIMITS.maxSpots), visibility: z.enum(["public", "friends"]), meetup: text(200),
  }),
  browse: z.object({ city: z.string().max(30).nullable(), when: z.enum(["any", "today", "week", "weekend"]), listingId: z.string().max(40).nullable() }),
  plan: z.object({ id: uuid }), cancelJoin: z.object({ id: uuid }), leave: z.object({ id: uuid }), close: z.object({ id: uuid }),
  join: z.object({ id: uuid, note: text(LIMITS.noteLength) }),
  respond: z.object({ id: uuid, handle, accept: z.boolean() }),
  remove: z.object({ id: uuid, handle }),
  messages: target,
  send: target.extend({ body: z.string().trim().min(1).max(LIMITS.messageLength) }),
  profile: none, checkins: none, readCheckins: none,
  saveProfile: z.object({ interests: z.array(z.string().max(30)).max(8), languages: z.array(z.string().max(30)).max(6), budget: z.enum(["low", "mid", "high"]).nullable(), share: z.boolean(), upi: z.string().trim().max(80).nullable() }),
  polls: z.object({ id: uuid }), expenses: z.object({ id: uuid }),
  createPoll: z.object({ id: uuid, kind: z.enum(["datetime", "film", "dining", "custom"]), question: z.string().trim().min(3).max(120), options: z.array(z.object({ label: text(80), startsAt: z.number().int().nullable(), listingId: z.string().max(40).nullable() })).min(2).max(6) }),
  vote: z.object({ poll: uuid, option: z.number().int().positive() }),
  closePoll: z.object({ poll: uuid, option: z.number().int().positive() }),
  applyPoll: z.object({ poll: uuid, confirm: z.literal(true) }),
  addExpense: z.object({ id: uuid, category: z.enum(["ticket", "food", "travel", "custom"]), label: z.string().trim().min(1).max(80), paise: z.number().int().min(1).max(100_000_000), payer: handle, participants: z.array(handle).min(1).max(21) }),
  removeExpense: z.object({ expense: uuid }),
  reportSettlement: z.object({ id: uuid, to: handle, paise: z.number().int().min(1).max(100_000_000) }),
  answerSettlement: z.object({ settlement: uuid, confirm: z.boolean() }),
  cancelSettlement: z.object({ settlement: uuid }),
  solo: z.object({ listingId: z.string().max(40), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), slot: z.string().min(3).max(60) }),
  setSolo: z.object({ listingId: z.string().max(40), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), slot: z.string().min(3).max(60), on: z.boolean() }),
  checkIn: z.object({ id: uuid, handle }),
};
const POLL_ERRORS: Record<string, string> = {
  not_member: "Only the host and accepted members can use polls.", closed: "This is closed, so it can't be changed.", too_many: "This plan already has 5 open polls. Close one first.",
  bad_options: "Add between 2 and 6 choices.", bad_option: "That choice isn't part of this poll.", not_host: "Only the host can do that.", not_ready: "Close the poll and choose a winning date first.",
  already: "That date has already been applied to the plan.", past: "The winning time has already passed.", plan_closed: "This plan is closed.",
};
/** A listing that people can go to together on a date, and that date checked. */
function soloTarget(c: Ctx, i: { listingId: string; date: string; slot: string }) {
  const l = LISTING_BY_ID[i.listingId];
  if (!l || l.kind === "stream" || l.kind === "store") return no("That listing isn't available.");
  if (!listingDays(l, c.now).includes(i.date) || startOf(i.date, "23:59") < c.now) return no("That date isn't available for this listing.");
  // The opt-in is for one venue and one start time, never for the whole date.
  if (!soloSlotOpen(l, i.date, i.slot, c.now)) return no("Choose a venue and time that is still to come.");
  return l;
}

const HANDLERS: { [K in OpName]: (c: Ctx, i: Ops[K]["in"]) => Promise<Ops[K]["out"]> } = {
  async me(c) {
    const fr = await friendRows(c);
    const hosted = (await rows(c.db.from("plans").select("id").eq("host_id", c.uid).eq("status", "open").gt("starts_at", iso(c.now)))).map((r) => r.id);
    const joinRequests = hosted.length ? (await rows(c.db.from("plan_members").select("plan_id").in("plan_id", hosted).eq("status", "requested"))).length : 0;
    const blocked = await blockSet(c);
    const checkins = (await rows(c.db.from("home_checkins").select("from_user").eq("to_user", c.uid).is("read_at", null).limit(50))).filter((r) => !blocked.has(r.from_user)).length;
    const settlements = (await rows(c.db.from("plan_settlements").select("id").eq("to_user", c.uid).eq("status", "reported").limit(50))).length;
    return { handle: await myHandle(c), friendRequests: fr.filter((r) => r.status === "pending" && r.requested_by !== c.uid).length, joinRequests, unread: (await threadList(c)).filter((t) => t.unread).length, checkins, settlements };
  },
  async setHandle(c, i) {
    const h = i.handle.trim().toLowerCase();
    const problem = handleProblem(h);
    if (problem) return no(problem);
    const { error } = await c.db.from("community_handles").upsert({ user_id: c.uid, handle: h }, { onConflict: "user_id" });
    if (error) return error.code === "23505" ? no("That handle is taken. Try another.") : no("That couldn't be saved. Try again.");
    return { handle: h };
  },
  async leaveCommunity(c) {
    await rows(c.db.from("friendships").delete().or(`user_a.eq.${c.uid},user_b.eq.${c.uid}`).select("id"));
    await rows(c.db.from("plan_members").delete().eq("user_id", c.uid).eq("status", "requested").select("plan_id"));
    await rows(c.db.from("plan_members").update({ status: "left", decided_at: iso(c.now) }).eq("user_id", c.uid).eq("status", "accepted").select("plan_id"));
    await rows(c.db.from("plans").update({ status: "closed" }).eq("host_id", c.uid).select("id"));
    await rows(c.db.from("solo_optins").delete().eq("user_id", c.uid).select("user_id"));
    await rows(c.db.from("community_profiles").delete().eq("user_id", c.uid).select("user_id"));
    await rows(c.db.from("community_handles").delete().eq("user_id", c.uid).select("user_id"));
    return {};
  },
  async find(c, i) {
    const them = await idOf(c, i.handle);
    const confirmed = (await confirmedSet(c, [them])).has(them);
    if (them === c.uid) return { handle: i.handle, relation: "self", blocked: false, confirmed, shared: [] };
    const [a, b] = pair(c.uid, them);
    const r = await one(c.db.from("friendships").select("requested_by, status").eq("user_a", a).eq("user_b", b).maybeSingle());
    return { handle: i.handle, relation: !r ? "none" : r.status === "accepted" ? "friends" : r.requested_by === c.uid ? "requested" : "incoming", blocked: false, confirmed, shared: (await hintsFor(c, [them])).get(them) ?? [] };
  },
  async friendRequest(c, i) {
    await requireHandle(c);
    const them = await idOf(c, i.handle);
    if (them === c.uid) return no("That's your own handle.");
    const [a, b] = pair(c.uid, them);
    const r = await one(c.db.from("friendships").select("requested_by, status").eq("user_a", a).eq("user_b", b).maybeSingle());
    if (r?.status === "accepted") return { state: "friends" };
    if (r && r.requested_by === c.uid) return { state: "requested" };
    if (r) {
      await rows(c.db.from("friendships").update({ status: "accepted", responded_at: iso(c.now) }).eq("user_a", a).eq("user_b", b).select("id"));
      return { state: "friends" };
    }
    const pending = (await friendRows(c)).filter((x) => x.status === "pending" && x.requested_by === c.uid).length;
    if (pending >= LIMITS.pendingFriendRequests) return no("You have too many friend requests waiting. Wait for some to be answered.");
    const { error } = await c.db.from("friendships").insert({ user_a: a, user_b: b, requested_by: c.uid });
    if (error && error.code !== "23505") throw new Error(error.message);
    return { state: "requested" };
  },
  async friendRespond(c, i) {
    await requireHandle(c);
    const them = await idOf(c, i.handle);
    const [a, b] = pair(c.uid, them);
    const q = i.accept
      ? c.db.from("friendships").update({ status: "accepted", responded_at: iso(c.now) }).eq("user_a", a).eq("user_b", b).eq("status", "pending").eq("requested_by", them).select("id")
      : c.db.from("friendships").delete().eq("user_a", a).eq("user_b", b).eq("status", "pending").eq("requested_by", them).select("id");
    if ((await rows(q)).length === 0) return no("That request is no longer waiting.");
    return {};
  },
  async unfriend(c, i) {
    const them = await idOf(c, i.handle);
    const [a, b] = pair(c.uid, them);
    await rows(c.db.from("friendships").delete().eq("user_a", a).eq("user_b", b).select("id"));
    return {};
  },
  async block(c, i) {
    const them = await idOf(c, i.handle);
    if (them === c.uid) return no("You can't block yourself.");
    const { error } = await c.db.from("user_blocks").insert({ blocker: c.uid, blocked: them });
    if (error && error.code !== "23505") throw new Error(error.message);
    const [a, b] = pair(c.uid, them);
    await rows(c.db.from("friendships").delete().eq("user_a", a).eq("user_b", b).select("id"));
    // Take each of us out of the other's plans.
    for (const [host, member, status] of [[c.uid, them, "removed"], [them, c.uid, "left"]] as const) {
      const ids = (await rows(c.db.from("plans").select("id").eq("host_id", host))).map((r) => r.id);
      if (ids.length) await rows(c.db.from("plan_members").update({ status, decided_at: iso(c.now) }).in("plan_id", ids).eq("user_id", member).in("status", ["requested", "accepted"]).select("plan_id"));
    }
    return {};
  },
  async unblock(c, i) {
    const d = await one(c.db.from("community_handles").select("user_id").eq("handle", i.handle).maybeSingle());
    if (d) await rows(c.db.from("user_blocks").delete().eq("blocker", c.uid).eq("blocked", d.user_id).select("blocked"));
    return {};
  },
  async friends(c) {
    const blockedAll = await blockSet(c);
    const fr = (await friendRows(c)).filter((r) => !blockedAll.has(other(r, c.uid)));
    const mineBlocked = (await rows(c.db.from("user_blocks").select("blocked").eq("blocker", c.uid))).map((r) => r.blocked);
    const names = await handles(c, [...fr.map((r) => other(r, c.uid)), ...mineBlocked]);
    const ok = await confirmedSet(c, fr.map((r) => other(r, c.uid)));
    const hints = await hintsFor(c, fr.filter((r) => r.status === "accepted").map((r) => other(r, c.uid)));
    const friends = fr.flatMap((r): Friend[] => {
      const h = names.get(other(r, c.uid));
      return h ? [{ confirmed: ok.has(other(r, c.uid)), shared: hints.get(other(r, c.uid)) ?? [], handle: h, state: r.status === "accepted" ? "friends" : r.requested_by === c.uid ? "requested" : "incoming" }] : [];
    });
    return { friends: friends.sort((a, b) => a.handle.localeCompare(b.handle)), blocked: mineBlocked.flatMap((id) => names.get(id) ?? []).sort() };
  },
  async report(c, i) {
    if (!i.handle && !i.planId && i.messageId === null) return no("Choose what to report.");
    const today = (await rows(c.db.from("community_reports").select("id").eq("reporter", c.uid).gt("created_at", iso(c.now - DAY)))).length;
    if (today >= LIMITS.reportsPerDay) return no("You've sent the most reports allowed for one day.");
    let targetUser: string | null = null;
    if (i.handle) targetUser = (await one(c.db.from("community_handles").select("user_id").eq("handle", i.handle).maybeSingle()))?.user_id ?? null;
    if (i.planId) await loadPlan(c, i.planId);
    if (i.messageId !== null) {
      const m = await one(c.db.from("messages").select("plan_id, dm_key, sender_id").eq("id", i.messageId).maybeSingle());
      if (!m) return no("That message isn't available.");
      if (m.plan_id) {
        if (!(await loadPlan(c, m.plan_id)).inside) return no("That message isn't available.");
      } else if (!m.dm_key?.split(":").includes(c.uid)) return no("That message isn't available.");
      targetUser = m.sender_id;
    }
    await rows(c.db.from("community_reports").insert({ reporter: c.uid, target_user: targetUser, plan_id: i.planId, message_id: i.messageId, reason: i.reason }).select("id"));
    return {};
  },
  async createPlan(c, i) {
    await requireHandle(c);
    if (!CITIES.some((x) => x.id === i.city)) return no("Choose a city.");
    if (i.listingId && !LISTING_BY_ID[i.listingId]) return no("That listing isn't available.");
    if (i.startsAt < c.now + 10 * 60_000) return no("Choose a time in the future.");
    if (i.startsAt > c.now + 180 * DAY) return no("Choose a date within the next six months.");
    const mine = await rows(c.db.from("plans").select("status, starts_at, created_at").eq("host_id", c.uid).gt("created_at", iso(c.now - 200 * DAY)));
    if (mine.filter((p) => p.status === "open" && Date.parse(p.starts_at) > c.now).length >= LIMITS.openPlans) return no(`You can host up to ${LIMITS.openPlans} open plans at a time. Close one first.`);
    if (mine.filter((p) => Date.parse(p.created_at) > c.now - HOUR).length >= LIMITS.plansPerHour) return no("You've created several plans in the last hour. Try again later.");
    const made = await one(c.db.from("plans").insert({ host_id: c.uid, title: i.title, description: i.description, city: i.city, starts_at: iso(i.startsAt), listing_id: i.listingId, spots: i.spots, visibility: i.visibility, meetup: i.meetup }).select("id").single());
    return { id: made?.id ?? no("That couldn't be saved. Try again.") };
  },
  async browse(c, i) {
    let from = c.now;
    let to = c.now + 180 * DAY;
    const dayStart = Math.floor((c.now + IST) / DAY) * DAY - IST;
    if (i.when === "today") to = dayStart + DAY;
    if (i.when === "week") to = dayStart + 7 * DAY;
    if (i.when === "weekend") {
      const dow = new Date(c.now + IST).getUTCDay();
      const sat = dow === 0 ? dayStart - DAY : dayStart + (6 - dow) * DAY;
      from = Math.max(c.now, sat);
      to = sat + 2 * DAY;
    }
    let q = c.db.from("plans").select(PLAN_COLS).eq("status", "open").gt("starts_at", iso(from)).lt("starts_at", iso(to));
    if (i.city) q = q.eq("city", i.city);
    if (i.listingId) q = q.eq("listing_id", i.listingId);
    const plans: PlanRow[] = await rows(q.order("starts_at", { ascending: true }).limit(150));
    const [friends, blocked] = [await friendSet(c), await blockSet(c)];
    const all = await summaries(c, plans);
    return { plans: all.filter((s, n) => { const p = plans[n]; return p ? visible(c, p, friends, blocked, s.mine) : false; }).slice(0, 60) };
  },
  async mine(c) {
    const joined = (await rows(c.db.from("plan_members").select("plan_id").eq("user_id", c.uid).in("status", ["requested", "accepted"]))).map((r) => r.plan_id);
    const hosted: PlanRow[] = await rows(c.db.from("plans").select(PLAN_COLS).eq("host_id", c.uid).gt("starts_at", iso(c.now - 14 * DAY)).order("starts_at", { ascending: true }).limit(50));
    const others: PlanRow[] = joined.length ? await rows(c.db.from("plans").select(PLAN_COLS).in("id", joined).gt("starts_at", iso(c.now - 14 * DAY)).order("starts_at", { ascending: true }).limit(50)) : [];
    const blocked = await blockSet(c);
    const all = [...hosted, ...others.filter((p) => !blocked.has(p.host_id) && !hosted.some((h) => h.id === p.id))].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    return { plans: await summaries(c, all) };
  },
  async plan(c, i) {
    const { p, mem, inside } = await loadPlan(c, i.id);
    const host = p.host_id === c.uid;
    const names = await handles(c, [p.host_id, ...(inside ? mem.map((m) => m.user_id) : [])]);
    const insiders = [p.host_id, ...mem.filter((m) => m.status === "accepted").map((m) => m.user_id)];
    const ok = inside ? await confirmedSet(c, insiders) : new Set<string>();
    return {
      plan: {
        ...summary(c, p, mem, names),
        confirmed: insiders.filter((u) => ok.has(u)).flatMap((u) => names.get(u) ?? []),
        meetup: inside ? p.meetup : null,
        members: inside ? mem.filter((m) => m.status === "accepted").map((m) => names.get(m.user_id) ?? null) : null,
        requests: host ? mem.filter((m) => m.status === "requested").map((m) => ({ handle: names.get(m.user_id) ?? null, note: m.note ?? "" })) : null,
      },
    };
  },
  async join(c, i) {
    await requireHandle(c);
    const { p, mem } = await loadPlan(c, i.id);
    if (p.host_id === c.uid) return no("You're hosting this plan.");
    if (p.status !== "open" || Date.parse(p.starts_at) <= c.now) return no("This plan is closed.");
    const mine = statusIn(mem, p.id, c.uid);
    if (mine === "requested") return no("Your request is already waiting for the host.");
    if (mine === "accepted") return no("You're already in this plan.");
    if (mine === "declined" || mine === "removed") return no("The host has already answered your request for this plan.");
    if (mem.filter((m) => m.status === "accepted").length >= p.spots) return no("This plan is full.");
    const waiting = (await rows(c.db.from("plan_members").select("plan_id").eq("user_id", c.uid).eq("status", "requested"))).length;
    if (waiting >= LIMITS.pendingJoins) return no("You have too many join requests waiting. Cancel one first.");
    const { error } = await c.db.from("plan_members").upsert({ plan_id: p.id, user_id: c.uid, status: "requested", note: i.note, created_at: iso(c.now), decided_at: null });
    if (error) throw new Error(error.message);
    return {};
  },
  async cancelJoin(c, i) {
    if ((await rows(c.db.from("plan_members").delete().eq("plan_id", i.id).eq("user_id", c.uid).eq("status", "requested").select("plan_id"))).length === 0) return no("There's no waiting request to cancel.");
    return {};
  },
  async respond(c, i) {
    const p = await hostPlan(c, i.id);
    const them = await idOf(c, i.handle);
    if (!i.accept) {
      if ((await rows(c.db.from("plan_members").update({ status: "declined", decided_at: iso(c.now) }).eq("plan_id", p.id).eq("user_id", them).eq("status", "requested").select("plan_id"))).length === 0) return no("That request is no longer waiting.");
      return {};
    }
    const r = await rows(c.db.rpc("approve_plan_request", { p_host: c.uid, p_plan: p.id, p_user: them }));
    if (r === "ok") return {};
    return no(r === "full" ? "Every spot is taken. Remove someone or decline this request." : r === "closed" ? "This plan is closed." : "That request is no longer waiting.");
  },
  async remove(c, i) {
    const p = await hostPlan(c, i.id);
    const them = await idOf(c, i.handle);
    if ((await rows(c.db.from("plan_members").update({ status: "removed", decided_at: iso(c.now) }).eq("plan_id", p.id).eq("user_id", them).eq("status", "accepted").select("plan_id"))).length === 0) return no("That person isn't in this plan.");
    return {};
  },
  async leave(c, i) {
    if ((await rows(c.db.from("plan_members").update({ status: "left", decided_at: iso(c.now) }).eq("plan_id", i.id).eq("user_id", c.uid).eq("status", "accepted").select("plan_id"))).length === 0) return no("You're not in this plan.");
    return {};
  },
  async close(c, i) {
    const p = await hostPlan(c, i.id);
    await rows(c.db.from("plans").update({ status: "closed" }).eq("id", p.id).select("id"));
    return {};
  },
  async threads(c) {
    return { threads: await threadList(c) };
  },
  async messages(c, i) {
    const t = await openThread(c, i);
    const list = await rows(c.db.from("messages").select("id, sender_id, body, created_at").eq(t.col, t.key).order("id", { ascending: false }).limit(100));
    const names = await handles(c, list.map((m) => m.sender_id));
    await rows(c.db.from("chat_reads").upsert({ user_id: c.uid, thread: t.thread, last_read_at: iso(c.now) }).select("thread"));
    const messages: Message[] = list.reverse().map((m) => ({ id: m.id, from: names.get(m.sender_id) ?? null, mine: m.sender_id === c.uid, body: m.body, at: Date.parse(m.created_at) }));
    return { title: t.title, messages, canSend: t.canSend, note: t.note };
  },
  async send(c, i) {
    await requireHandle(c);
    const t = await openThread(c, i);
    if (!t.canSend) return no(t.note ?? "You can't write here.");
    const recent = await rows(c.db.from("messages").select("body, plan_id, dm_key, created_at").eq("sender_id", c.uid).order("id", { ascending: false }).limit(12));
    if (recent.filter((m) => Date.parse(m.created_at) > c.now - 60_000).length >= LIMITS.messagesPerMinute) return no("You're sending messages very quickly. Wait a minute and try again.");
    const here = recent.filter((m) => (t.col === "plan_id" ? m.plan_id : m.dm_key) === t.key).slice(0, 2);
    if (here.length === 2 && here.every((m) => m.body === i.body)) return no("You've already sent that message twice.");
    await rows(c.db.from("messages").insert(t.col === "plan_id" ? { plan_id: t.key, sender_id: c.uid, body: i.body } : { dm_key: t.key, sender_id: c.uid, body: i.body }).select("id"));
    await rows(c.db.from("chat_reads").upsert({ user_id: c.uid, thread: t.thread, last_read_at: iso(c.now + 1000) }).select("thread"));
    return {};
  },
  async profile(c) {
    const p = await profileOf(c, c.uid);
    const budget = (p?.budget ?? null) as Budget | null;
    return { profile: { interests: p?.interests ?? [], languages: p?.languages ?? [], budget, share: p?.share ?? false, upi: p?.upi_id ?? null, confirmed: (await confirmedSet(c, [c.uid])).has(c.uid) } };
  },
  async saveProfile(c, i) {
    await requireHandle(c);
    const interests = [...new Set(i.interests)];
    const languages = [...new Set(i.languages)];
    if (!interests.every((x) => (INTERESTS as readonly string[]).includes(x)) || !languages.every((x) => (LANGUAGES as readonly string[]).includes(x))) return no("Choose from the lists shown.");
    const upi = i.upi ? i.upi : null;
    if (upi && !UPI_RE.test(upi)) return no("That doesn't look like a UPI ID. It should look like name@bank.");
    await rows(c.db.from("community_profiles").upsert({ user_id: c.uid, interests, languages, budget: i.budget, share: i.share, upi_id: upi, updated_at: iso(c.now) }).select("user_id"));
    return {};
  },
  async polls(c, i) {
    const { p } = await insidePlan(c, i.id);
    const polls = await rows(c.db.from("plan_polls").select("id, created_by, kind, question, status, winner_option, applied_at").eq("plan_id", p.id).order("created_at", { ascending: false }).limit(30));
    if (polls.length === 0) return { polls: [] };
    const ids = polls.map((x) => x.id);
    const opts = await rows(c.db.from("plan_poll_options").select("id, poll_id, position, label, starts_at, listing_id").in("poll_id", ids).order("position", { ascending: true }));
    const votes = await rows(c.db.from("plan_poll_votes").select("poll_id, user_id, option_id").in("poll_id", ids));
    const names = await handles(c, polls.map((x) => x.created_by));
    return {
      polls: polls.map((x): Poll => ({
        id: x.id, kind: x.kind as PollKind, question: x.question, status: x.status === "closed" ? "closed" : "open", by: names.get(x.created_by) ?? null,
        options: opts.filter((o) => o.poll_id === x.id).map((o) => ({ id: o.id, label: o.label, startsAt: o.starts_at ? Date.parse(o.starts_at) : null, listingId: o.listing_id, votes: votes.filter((v) => v.option_id === o.id).length })),
        myVote: votes.find((v) => v.poll_id === x.id && v.user_id === c.uid)?.option_id ?? null, winner: x.winner_option, applied: x.applied_at !== null, canClose: p.host_id === c.uid && x.status === "open",
      })),
    };
  },
  async createPoll(c, i) {
    await requireHandle(c);
    const { p } = await insidePlan(c, i.id);
    const recent = (await rows(c.db.from("plan_polls").select("id").eq("created_by", c.uid).gt("created_at", iso(c.now - HOUR)))).length;
    if (recent >= LIMITS.pollsPerHour) return no("You've started several polls in the last hour. Try again later.");
    const options = i.options.map((o) => {
      if (i.kind === "datetime") {
        if (o.startsAt === null || o.startsAt < c.now + 10 * 60_000 || o.startsAt > c.now + 180 * DAY) return no("Every choice needs a date and time in the future.");
        return { label: whenLabel(o.startsAt), startsAt: iso(o.startsAt), listingId: null };
      }
      if (i.kind === "custom") return o.label.length > 0 ? { label: o.label, startsAt: null, listingId: null } : no("Every choice needs some text.");
      const l = o.listingId ? LISTING_BY_ID[o.listingId] : undefined;
      if (!l || l.kind !== (i.kind === "film" ? "movie" : "dining")) return no("Choose from the listings shown.");
      return { label: l.title.slice(0, 80), startsAt: null, listingId: l.id };
    });
    if (new Set(options.map((o) => o.label.toLowerCase())).size !== options.length) return no("Two choices are the same. Make each one different.");
    const r = await rows(c.db.rpc("create_plan_poll", { p_user: c.uid, p_plan: p.id, p_kind: i.kind, p_question: i.question, p_options: options }));
    return POLL_ERRORS[r] ? no(POLL_ERRORS[r] ?? "") : {};
  },
  async vote(c, i) {
    const r = await rows(c.db.rpc("cast_poll_vote", { p_user: c.uid, p_poll: i.poll, p_option: i.option }));
    return r === "ok" ? {} : no(r === "closed" ? "This poll is closed." : (POLL_ERRORS[r] ?? "That didn't work."));
  },
  async closePoll(c, i) {
    const r = await rows(c.db.rpc("close_plan_poll", { p_host: c.uid, p_poll: i.poll, p_option: i.option }));
    return r === "ok" ? {} : no(r === "closed" ? "This poll is already closed." : (POLL_ERRORS[r] ?? "That didn't work."));
  },
  async applyPoll(c, i) {
    const r = await rows(c.db.rpc("apply_poll_time", { p_host: c.uid, p_poll: i.poll }));
    if (r !== "ok") return no(POLL_ERRORS[r] ?? "That didn't work.");
    const poll = await one(c.db.from("plan_polls").select("plan_id").eq("id", i.poll).maybeSingle());
    const plan = poll ? await one(c.db.from("plans").select("starts_at").eq("id", poll.plan_id).maybeSingle()) : null;
    return { startsAt: plan ? Date.parse(plan.starts_at) : c.now };
  },
  async expenses(c, i) {
    const { p, ids } = await insidePlan(c, i.id);
    const { exp, sets, net, transfers } = await ledgerData(c, p.id);
    const names = await handles(c, [...ids, ...net.keys(), ...sets.flatMap((s) => [s.from_user, s.to_user])]);
    const h = (u: string) => names.get(u) ?? null;
    const blocked = await blockSet(c);
    const mineToPay = transfers.filter((t) => t.from === c.uid);
    const upis = mineToPay.length ? new Map((await rows(c.db.from("community_profiles").select("user_id, upi_id").in("user_id", mineToPay.map((t) => t.to)))).map((r) => [r.user_id, r.upi_id])) : new Map<string, string | null>();
    const out: Ledger = {
      people: ids.flatMap((u) => h(u) ?? []), me: h(c.uid) ?? "",
      expenses: exp.map((e): Expense => ({ id: e.id, category: e.category as ExpenseCategory, label: e.label, paise: e.amount_paise, payer: h(e.payer), shares: e.participants.map((u, n) => ({ handle: h(u), paise: e.shares[n] ?? 0 })), canRemove: e.created_by === c.uid || p.host_id === c.uid, at: Date.parse(e.created_at) })),
      balances: [...net].filter(([, n]) => n !== 0).map(([u, n]) => ({ handle: h(u), paise: n })).sort((a, b) => b.paise - a.paise),
      toPay: mineToPay.map((t) => ({ to: h(t.to), paise: t.paise, upi: blocked.has(t.to) ? null : (upis.get(t.to) ?? null), waiting: sets.some((s) => s.status === "reported" && s.from_user === c.uid && s.to_user === t.to) })),
      toReceive: transfers.filter((t) => t.to === c.uid).map((t) => ({ from: h(t.from), paise: t.paise })),
      settlements: sets.filter((s) => s.from_user === c.uid || s.to_user === c.uid).slice(0, 30).map((s) => ({ id: s.id, from: h(s.from_user), to: h(s.to_user), paise: s.amount_paise, status: s.status as Ledger["settlements"][number]["status"], mine: s.from_user === c.uid ? "payer" : "recipient", at: Date.parse(s.created_at) })),
      hasUpi: Boolean((await profileOf(c, c.uid))?.upi_id),
    };
    return out;
  },
  async addExpense(c, i) {
    await requireHandle(c);
    const { p, ids } = await insidePlan(c, i.id);
    const names = await handles(c, ids);
    const byHandle = new Map([...names].map(([u, h]) => [h, u]));
    const payer = byHandle.get(i.payer);
    const people = [...new Set(i.participants)].sort().map((h) => byHandle.get(h));
    if (!payer || people.some((u) => !u) || people.length !== i.participants.length) return no("Choose people who are in this plan.");
    const r = await rows(c.db.rpc("add_plan_expense", { p_user: c.uid, p_plan: p.id, p_payer: payer, p_category: i.category, p_label: i.label, p_amount: i.paise, p_participants: people as string[], p_shares: splitPaise(i.paise, people.length) }));
    if (r === "not_member" || r === "bad_people") return no("Choose people who are in this plan.");
    if (r === "bad_split") return no("That amount couldn't be split. Check it and try again.");
    if (r === "too_many") return no("This plan has reached 100 expenses. Remove one first.");
    return {};
  },
  async removeExpense(c, i) {
    const e = await one(c.db.from("plan_expenses").select("plan_id, created_by").eq("id", i.expense).is("removed_at", null).maybeSingle());
    if (!e) return no("That expense isn't available.");
    const { p } = await insidePlan(c, e.plan_id);
    if (e.created_by !== c.uid && p.host_id !== c.uid) return no("Only the person who added it or the host can remove an expense.");
    await rows(c.db.from("plan_expenses").update({ removed_at: iso(c.now) }).eq("id", i.expense).is("removed_at", null).select("id"));
    return {};
  },
  async reportSettlement(c, i) {
    const { p } = await insidePlan(c, i.id);
    const them = await idOf(c, i.to);
    const { transfers } = await ledgerData(c, p.id);
    const owed = transfers.find((t) => t.from === c.uid && t.to === them)?.paise ?? 0;
    if (owed === 0) return no(`You don't owe @${i.to} anything in this plan right now.`);
    if (i.paise > owed) return no("That's more than you owe them in this plan.");
    const lately = (await rows(c.db.from("plan_settlements").select("id").eq("from_user", c.uid).gt("created_at", iso(c.now - HOUR)).limit(LIMITS.settlementsPerHour + 1))).length;
    if (lately >= LIMITS.settlementsPerHour) return no("You've reported several payments in the last hour. Try again later.");
    const { error } = await c.db.from("plan_settlements").insert({ plan_id: p.id, from_user: c.uid, to_user: them, amount_paise: i.paise });
    if (error) return error.code === "23505" ? no(`You've already reported a payment to @${i.to}. Wait for their answer or cancel it.`) : no("That couldn't be saved. Try again.");
    return {};
  },
  async answerSettlement(c, i) {
    const s = await one(c.db.from("plan_settlements").select("plan_id, to_user").eq("id", i.settlement).maybeSingle());
    if (!s || s.to_user !== c.uid) return no("Only the person who was paid can answer this.");
    await insidePlan(c, s.plan_id);
    const done = await rows(c.db.from("plan_settlements").update({ status: i.confirm ? "confirmed" : "rejected", decided_at: iso(c.now) }).eq("id", i.settlement).eq("to_user", c.uid).eq("status", "reported").select("id"));
    return done.length ? {} : no("That payment has already been answered or cancelled.");
  },
  async cancelSettlement(c, i) {
    const done = await rows(c.db.from("plan_settlements").update({ status: "cancelled", decided_at: iso(c.now) }).eq("id", i.settlement).eq("from_user", c.uid).eq("status", "reported").select("id"));
    return done.length ? {} : no("That payment has already been answered or cancelled.");
  },
  async solo(c, i) {
    const l = soloTarget(c, i);
    // One opt-in per listing and date. One saved for another showtime, or before showtimes existed, doesn't count here.
    const own = await one(c.db.from("solo_optins").select("slot").eq("user_id", c.uid).eq("listing_id", l.id).eq("occurrence", i.date).maybeSingle());
    const on = own?.slot === i.slot;
    const elsewhere = Boolean(own && own.slot !== i.slot && own.slot !== "");
    const [friends, blocked, fr] = [await friendSet(c), await blockSet(c), await friendRows(c)];
    const plans: PlanRow[] = await rows(c.db.from("plans").select(PLAN_COLS).eq("status", "open").eq("listing_id", l.id).gt("starts_at", iso(Math.max(c.now, startOf(i.date, "00:00")))).lt("starts_at", iso(startOf(i.date, "00:00") + DAY)).order("starts_at", { ascending: true }).limit(40));
    const all = await summaries(c, plans);
    const shown = all.filter((s2, n) => { const p = plans[n]; return p ? visible(c, p, friends, blocked, s2.mine) : false; }).slice(0, 10);
    const budget = ((await profileOf(c, c.uid))?.budget ?? null) as Budget | null;
    if (!on) return { on, elsewhere, people: [], plans: shown, budget };
    const others = (await rows(c.db.from("solo_optins").select("user_id").eq("listing_id", l.id).eq("occurrence", i.date).eq("slot", i.slot).neq("user_id", c.uid).order("created_at", { ascending: false }).limit(60))).map((r) => r.user_id).filter((u) => !blocked.has(u));
    const names = await handles(c, others);
    const [ok, hints] = [await confirmedSet(c, others), await hintsFor(c, others)];
    return { on, elsewhere, plans: shown, budget, people: others.flatMap((u) => { const h = names.get(u); return h ? [{ handle: h, relation: relationOf(fr, c.uid, u), confirmed: ok.has(u), shared: hints.get(u) ?? [] }] : []; }).slice(0, 20) };
  },
  async setSolo(c, i) {
    const today = dayKey(c.now);
    await rows(c.db.from("solo_optins").delete().eq("user_id", c.uid).lt("occurrence", today).select("user_id"));
    if (!i.on) {
      await rows(c.db.from("solo_optins").delete().eq("user_id", c.uid).eq("listing_id", i.listingId).eq("occurrence", i.date).select("user_id"));
      return {};
    }
    await requireHandle(c);
    const l = soloTarget(c, i);
    const mine = await rows(c.db.from("solo_optins").select("listing_id, occurrence").eq("user_id", c.uid));
    if (mine.length >= LIMITS.soloOptIns && !mine.some((m) => m.listing_id === l.id && m.occurrence === i.date)) return no(`You can be "going solo" for up to ${LIMITS.soloOptIns} outings at a time. Turn one off first.`);
    const { error } = await c.db.from("solo_optins").upsert({ user_id: c.uid, listing_id: l.id, occurrence: i.date, slot: i.slot, created_at: iso(c.now) });
    if (error) throw new Error(error.message);
    return {};
  },
  async checkIn(c, i) {
    await requireHandle(c);
    const { p } = await insidePlan(c, i.id);
    const them = await idOf(c, i.handle);
    if (!(await friendSet(c)).has(them)) return no("You can only check in with someone who is already your friend.");
    const recent = await rows(c.db.from("home_checkins").select("plan_id, to_user, created_at").eq("from_user", c.uid).gt("created_at", iso(c.now - DAY)));
    if (recent.some((r) => r.plan_id === p.id && r.to_user === them && Date.parse(r.created_at) > c.now - 10 * 60_000)) return no(`You've just told @${i.handle} you're home.`);
    if (recent.length >= LIMITS.checkInsPerDay) return no("You've sent the most check-ins allowed for one day.");
    await rows(c.db.from("home_checkins").insert({ plan_id: p.id, from_user: c.uid, to_user: them, created_at: iso(c.now) }).select("id"));
    return { at: c.now };
  },
  async checkins(c) {
    const blocked = await blockSet(c);
    const got = (await rows(c.db.from("home_checkins").select("id, from_user, created_at, read_at").eq("to_user", c.uid).order("id", { ascending: false }).limit(20))).filter((r) => !blocked.has(r.from_user));
    const sent = await rows(c.db.from("home_checkins").select("to_user, created_at, read_at").eq("from_user", c.uid).order("id", { ascending: false }).limit(10));
    const names = await handles(c, [...got.map((r) => r.from_user), ...sent.map((r) => r.to_user)]);
    return {
      received: got.map((r) => ({ id: r.id, from: names.get(r.from_user) ?? null, at: Date.parse(r.created_at), unread: r.read_at === null })),
      sent: sent.map((r) => ({ to: names.get(r.to_user) ?? null, at: Date.parse(r.created_at), seen: r.read_at !== null })),
    };
  },
  async readCheckins(c) {
    await rows(c.db.from("home_checkins").update({ read_at: iso(c.now) }).eq("to_user", c.uid).is("read_at", null).select("id"));
    return {};
  },
};

const isOp = (v: unknown): v is OpName => typeof v === "string" && Object.prototype.hasOwnProperty.call(HANDLERS, v);

/** Runs one Plans action for a verified signed-in person. */
export async function runCommunity(db: Db, uid: string, op: unknown, input: unknown, now = Date.now()): Promise<Res<object>> {
  if (!z.string().uuid().safeParse(uid).success || !isOp(op)) return { ok: false, error: "That isn't available." };
  const parsed = SCHEMAS[op].safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: "Check what you entered and try again." };
  try {
    const run = HANDLERS[op] as (c: Ctx, i: unknown) => Promise<object>;
    return { ok: true, ...(await run({ db, uid, now }, parsed.data)) };
  } catch (e) {
    if (e instanceof Refuse) return { ok: false, error: e.message };
    console.error("[community]", op, e instanceof Error ? e.message : e);
    return { ok: false, error: "Something went wrong. Nothing was changed — try again." };
  }
}

/** The signed-in person's id from their session token, or null. */
export async function verifyToken(header: string | null): Promise<string | null> {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  if (!url || !key || token.split(".").length !== 3) return null;
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
  const { data, error } = await client.auth.getClaims(token);
  return error || !data?.claims.sub ? null : data.claims.sub;
}
