// Checks the Plans rules against the real database with made-up people (no accounts, no emails),
// then deletes every row it made. Run: bun run scripts/community-db-check.ts
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { LISTINGS, LISTING_BY_ID, cinemasIn, dayKey, listingDays, showsFor, startOf, type Movie } from "@/catalog/data";
import { runCommunity } from "@/lib/community.server";

const U = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const [A, B, C, D, E, F, G, H] = [1, 2, 3, 4, 5, 6, 7, 8].map(U) as [string, string, string, string, string, string, string, string];
const ALL = [A, B, C, D, E, F, G, H];
const tag = `t${Date.now().toString(36).slice(-5)}`;
const h = (x: string) => `zz_${tag}_${x}`;
let passed = 0;
const failed: string[] = [];
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) passed++;
  else failed.push(`${name}${extra === undefined ? "" : ` → ${JSON.stringify(extra)}`}`);
}
type R = { ok: boolean; error?: string } & Record<string, any>;
const run = (uid: string, op: string, input: unknown = {}) => runCommunity(db, uid, op, input) as Promise<R>;

async function cleanup() {
  const plans = (await db.from("plans").select("id").in("host_id", ALL)).data?.map((p) => p.id) ?? [];
  await db.from("messages").delete().in("sender_id", ALL);
  if (plans.length) await db.from("plans").delete().in("id", plans);
  await db.from("plan_members").delete().in("user_id", ALL);
  await db.from("chat_reads").delete().in("user_id", ALL);
  await db.from("community_reports").delete().in("reporter", ALL);
  await db.from("user_blocks").delete().in("blocker", ALL);
  await db.from("friendships").delete().in("user_a", ALL);
  await db.from("friendships").delete().in("user_b", ALL);
  await db.from("home_checkins").delete().in("from_user", ALL);
  await db.from("solo_optins").delete().in("user_id", ALL);
  await db.from("community_profiles").delete().in("user_id", ALL);
  await db.from("community_handles").delete().in("user_id", ALL);
}

await cleanup();
try {
  // Handles
  check("reserved handle refused", !(await run(A, "setHandle", { handle: "admin" })).ok);
  check("handle with symbols refused", !(await run(A, "setHandle", { handle: "a@b.com" })).ok);
  check("handle set", (await run(A, "setHandle", { handle: h("a") })).ok);
  check("taken handle refused", !(await run(B, "setHandle", { handle: h("a") })).ok);
  const race = await Promise.all([G, H].map((u) => run(u, "setHandle", { handle: h("race") })));
  check("same handle at the same moment: one wins", race.filter((r) => r.ok).length === 1, race);
  await db.from("community_handles").delete().in("user_id", [G, H]);
  for (const [u, n] of [[B, "b"], [C, "c"], [D, "d"], [E, "e"], [F, "f"]] as const) check(`handle ${n}`, (await run(u, "setHandle", { handle: h(n) })).ok);

  // Friends
  check("no handle: friend request refused", !(await run(G, "friendRequest", { handle: h("a") })).ok);
  check("find: none", (await run(B, "find", { handle: h("a") })).relation === "none");
  check("unknown handle not found", !(await run(B, "find", { handle: "zz_nobody_here" })).ok);
  check("friend request sent", (await run(B, "friendRequest", { handle: h("a") })).state === "requested");
  check("requester can't accept own request", !(await run(B, "friendRespond", { handle: h("a"), accept: true })).ok);
  check("third person can't accept it", !(await run(C, "friendRespond", { handle: h("b"), accept: true })).ok);
  check("incoming count", (await run(A, "me")).friendRequests === 1);
  check("accepted", (await run(A, "friendRespond", { handle: h("b"), accept: true })).ok);
  check("now friends", (await run(B, "find", { handle: h("a") })).relation === "friends");
  check("declined request disappears", (await run(C, "friendRequest", { handle: h("a") })).ok && (await run(A, "friendRespond", { handle: h("c"), accept: false })).ok && (await run(C, "find", { handle: h("a") })).relation === "none");

  // 1:1 chat is friends only
  check("friend can message", (await run(B, "send", { plan: null, dm: h("a"), body: "hello" })).ok);
  const dmA = await run(A, "messages", { plan: null, dm: h("b") });
  check("friend reads it", dmA.ok && dmA.messages.length === 1 && dmA.messages[0].from === h("b") && dmA.messages[0].mine === false);
  check("unread shows before reading", (await run(B, "send", { plan: null, dm: h("a"), body: "again" })).ok && (await run(A, "me")).unread === 1);
  check("non-friend can't message", !(await run(C, "send", { plan: null, dm: h("a"), body: "hi" })).ok);
  check("non-friend can't read", !(await run(C, "messages", { plan: null, dm: h("a") })).ok);

  // Plans
  const soon = Date.now() + 3 * 86_400_000;
  const base = { description: "A test outing", city: "mumbai", startsAt: soon, listingId: "ev-tanvi-rao", spots: 2, meetup: "By the blue gate, test" };
  check("no handle: create refused", !(await run(G, "createPlan", { ...base, title: "No handle", visibility: "public" })).ok);
  check("past time refused", !(await run(A, "createPlan", { ...base, title: "Past", visibility: "public", startsAt: Date.now() - 1000 })).ok);
  check("unknown city refused", !(await run(A, "createPlan", { ...base, title: "Nowhere", visibility: "public", city: "atlantis" })).ok);
  check("21 spots refused", !(await run(A, "createPlan", { ...base, title: "Too big", visibility: "public", spots: 21 })).ok);
  const pub = await run(A, "createPlan", { ...base, title: `Public ${tag}`, visibility: "public" });
  const fri = await run(A, "createPlan", { ...base, title: `Friends ${tag}`, visibility: "friends" });
  check("plans created", pub.ok && fri.ok, [pub, fri]);
  const seenC = await run(C, "browse", { city: "mumbai", when: "any", listingId: null });
  const text = JSON.stringify(seenC);
  check("stranger sees the public plan", seenC.plans.some((p: any) => p.id === pub.id));
  check("stranger doesn't see the friends-only plan", !seenC.plans.some((p: any) => p.id === fri.id));
  check("browse hides meetup and ids", !text.includes("blue gate") && !ALL.some((u) => text.includes(u)) && !text.includes("@"));
  check("friend sees the friends-only plan", (await run(B, "browse", { city: "mumbai", when: "week", listingId: "ev-tanvi-rao" })).plans.some((p: any) => p.id === fri.id));
  check("other city filter excludes it", !(await run(B, "browse", { city: "pune", when: "any", listingId: null })).plans.some((p: any) => p.id === pub.id));
  check("stranger can't open the friends-only plan", !(await run(C, "plan", { id: fri.id })).ok);
  check("stranger can't join the friends-only plan", !(await run(C, "join", { id: fri.id, note: "" })).ok);
  const outside = await run(C, "plan", { id: pub.id });
  check("outsider sees no meetup, members or requests", outside.ok && outside.plan.meetup === null && outside.plan.members === null && outside.plan.requests === null, outside);
  check("outsider can't read the plan chat", !(await run(C, "messages", { plan: pub.id, dm: null })).ok);
  check("outsider can't write to the plan chat", !(await run(C, "send", { plan: pub.id, dm: null, body: "let me in" })).ok);

  // Joining
  check("host can't join own plan", !(await run(A, "join", { id: pub.id, note: "" })).ok);
  check("no handle: join refused", !(await run(G, "join", { id: pub.id, note: "" })).ok);
  for (const u of [C, D, E, F]) check("join requested", (await run(u, "join", { id: pub.id, note: "Can I come?" })).ok);
  check("second request refused", !(await run(C, "join", { id: pub.id, note: "" })).ok);
  check("requester still can't read the chat", !(await run(C, "messages", { plan: pub.id, dm: null })).ok);
  check("host sees 4 requests", (await run(A, "plan", { id: pub.id })).plan.requests.length === 4 && (await run(A, "me")).joinRequests === 4);
  check("non-host can't approve", !(await run(B, "respond", { id: pub.id, handle: h("c"), accept: true })).ok);
  check("requester can't approve themselves", !(await run(C, "respond", { id: pub.id, handle: h("c"), accept: true })).ok);
  const approvals = await Promise.all(["c", "d", "e", "f"].map((n) => run(A, "respond", { id: pub.id, handle: h(n), accept: true })));
  check("4 approvals at once for 2 spots: exactly 2 succeed", approvals.filter((r) => r.ok).length === 2, approvals);
  const state = await run(A, "plan", { id: pub.id });
  check("plan holds exactly 2 members", state.plan.taken === 2 && state.plan.members.length === 2, state.plan);
  const inH: string = state.plan.members[0];
  const inU = [C, D, E, F][["c", "d", "e", "f"].map(h).indexOf(inH)]!;
  const outU = [C, D, E, F].find((u, n) => !state.plan.members.includes(h(["c", "d", "e", "f"][n]!)))!;
  check("full plan refuses a new request", !(await run(B, "join", { id: pub.id, note: "" })).ok);
  check("waiting requester can cancel", (await run(outU, "cancelJoin", { id: pub.id })).ok);

  // Members-only chat and meetup
  const member = await run(inU, "plan", { id: pub.id });
  check("member sees the meetup note", member.plan.meetup === base.meetup && member.plan.requests === null);
  check("member can write", (await run(inU, "send", { plan: pub.id, dm: null, body: "See you there" })).ok);
  check("host reads it", (await run(A, "messages", { plan: pub.id, dm: null })).messages.length === 1);
  check("non-member still can't read", !(await run(outU, "messages", { plan: pub.id, dm: null })).ok);
  check("non-host can't remove", !(await run(inU, "remove", { id: pub.id, handle: state.plan.members[1] })).ok);
  check("non-host can't close", !(await run(inU, "close", { id: pub.id })).ok);
  check("host removes a member", (await run(A, "remove", { id: pub.id, handle: inH })).ok);
  check("removed member loses the chat", !(await run(inU, "messages", { plan: pub.id, dm: null })).ok);
  check("removed member loses the meetup", (await run(inU, "plan", { id: pub.id })).plan.meetup === null);
  check("removed member can't ask again", !(await run(inU, "join", { id: pub.id, note: "" })).ok);

  // Spam limits
  const burst: R[] = [];
  for (let n = 0; n < 10; n++) burst.push(await run(A, "send", { plan: pub.id, dm: null, body: `message ${n}` }));
  check("more than 8 messages a minute refused", burst.filter((r) => r.ok).length === 7 || burst.filter((r) => r.ok).length === 8, burst.filter((r) => r.ok).length);
  check("empty message refused", !(await run(B, "send", { plan: null, dm: h("a"), body: "   " })).ok);
  check("over-long message refused", !(await run(B, "send", { plan: null, dm: h("a"), body: "x".repeat(501) })).ok);


  // ---------- Next phase: polls, expenses, profiles, solo, check-ins (host B; members D and E; F and C outside) ----------
  const p2 = await run(B, "createPlan", { ...base, title: `Tools ${tag}`, visibility: "public", spots: 3 });
  check("second plan created", p2.ok, p2);
  for (const [u, n] of [[D, "d"], [E, "e"]] as const) check(`${n} joins plan two`, (await run(u, "join", { id: p2.id, note: "" })).ok && (await run(B, "respond", { id: p2.id, handle: h(n), accept: true })).ok);
  const later = Date.now() + 5 * 86_400_000;

  // Polls
  check("outsider can't list polls", !(await run(F, "polls", { id: p2.id })).ok);
  check("outsider can't create a poll", !(await run(F, "createPoll", { id: p2.id, kind: "custom", question: "Where?", options: [{ label: "x", startsAt: null, listingId: null }, { label: "y", startsAt: null, listingId: null }] })).ok);
  check("one-choice poll refused", !(await run(D, "createPoll", { id: p2.id, kind: "custom", question: "Where?", options: [{ label: "x", startsAt: null, listingId: null }] })).ok);
  check("duplicate choices refused", !(await run(D, "createPoll", { id: p2.id, kind: "custom", question: "Where?", options: [{ label: "x", startsAt: null, listingId: null }, { label: "X", startsAt: null, listingId: null }] })).ok);
  check("past date poll refused", !(await run(D, "createPoll", { id: p2.id, kind: "datetime", question: "When?", options: [{ label: "", startsAt: Date.now() - 5000, listingId: null }, { label: "", startsAt: later, listingId: null }] })).ok);
  check("film poll with a non-film refused", !(await run(D, "createPoll", { id: p2.id, kind: "film", question: "Which film?", options: [{ label: "", startsAt: null, listingId: "ev-tanvi-rao" }, { label: "", startsAt: null, listingId: "nope" }] })).ok);
  check("member creates a custom poll", (await run(D, "createPoll", { id: p2.id, kind: "custom", question: "Dinner before?", options: [{ label: "Yes", startsAt: null, listingId: null }, { label: "No", startsAt: null, listingId: null }] })).ok);
  let polls = (await run(E, "polls", { id: p2.id })).polls as any[];
  const custom = polls[0];
  check("member sees the poll with 2 choices and no votes", custom?.options.length === 2 && custom.myVote === null && custom.by === h("d"), custom);
  check("outsider can't vote", !(await run(F, "vote", { poll: custom.id, option: custom.options[0].id })).ok);
  check("vote on a choice from another poll refused", !(await run(D, "vote", { poll: custom.id, option: 999_999_999 })).ok);
  check("member votes", (await run(D, "vote", { poll: custom.id, option: custom.options[0].id })).ok);
  check("member changes vote", (await run(D, "vote", { poll: custom.id, option: custom.options[1].id })).ok);
  const racing = await Promise.all([0, 1, 0, 1, 0, 1].map((n) => run(E, "vote", { poll: custom.id, option: custom.options[n].id })));
  polls = (await run(D, "polls", { id: p2.id })).polls;
  const votesNow = polls[0].options.map((o: any) => o.votes) as number[];
  check("changing and racing votes leave one vote each", racing.every((r) => r.ok) && votesNow[0]! + votesNow[1]! === 2 && polls[0].myVote === custom.options[1].id, votesNow);
  check("member can't close the poll", !(await run(D, "closePoll", { poll: custom.id, option: custom.options[1].id })).ok);
  check("host closes and chooses the winner", (await run(B, "closePoll", { poll: custom.id, option: custom.options[1].id })).ok);
  check("closing twice refused", !(await run(B, "closePoll", { poll: custom.id, option: custom.options[0].id })).ok);
  check("vote after closing refused", !(await run(D, "vote", { poll: custom.id, option: custom.options[0].id })).ok);
  check("custom poll can't be applied as a date", !(await run(B, "applyPoll", { poll: custom.id, confirm: true })).ok);
  check("date poll created", (await run(B, "createPoll", { id: p2.id, kind: "datetime", question: "Which evening?", options: [{ label: "", startsAt: later, listingId: null }, { label: "", startsAt: later + 86_400_000, listingId: null }] })).ok);
  const datePoll = ((await run(B, "polls", { id: p2.id })).polls as any[]).find((x) => x.kind === "datetime");
  check("open date poll can't be applied", !(await run(B, "applyPoll", { poll: datePoll.id, confirm: true })).ok);
  check("host closes the date poll", (await run(B, "closePoll", { poll: datePoll.id, option: datePoll.options[1].id })).ok);
  check("member can't apply the date", !(await run(D, "applyPoll", { poll: datePoll.id, confirm: true })).ok);
  check("applying needs explicit confirmation", !(await run(B, "applyPoll", { poll: datePoll.id })).ok);
  const applied = await Promise.all([1, 2].map(() => run(B, "applyPoll", { poll: datePoll.id, confirm: true })));
  check("date applied exactly once", applied.filter((r) => r.ok).length === 1 && (await run(D, "plan", { id: p2.id })).plan.startsAt === later + 86_400_000, applied);
  const shownPoll = ((await run(D, "polls", { id: p2.id })).polls as any[]).find((x) => x.id === datePoll.id);
  check("decision is shown: closed, winner, applied", shownPoll.status === "closed" && shownPoll.winner === datePoll.options[1].id && shownPoll.applied === true);
  const opts2 = [{ label: "a", startsAt: null, listingId: null }, { label: "b", startsAt: null, listingId: null }];
  const many: R[] = [];
  for (const u of [D, D, D, E, E, B]) many.push(await run(u, "createPoll", { id: p2.id, kind: "custom", question: `Poll ${many.length}`, options: opts2 }));
  check("only 5 polls can be open at once", many.filter((r) => r.ok).length === 5, many.map((r) => r.ok));

  // Profiles, match hints, trust
  check("bad UPI ID refused", !(await run(D, "saveProfile", { interests: [], languages: [], budget: null, share: false, upi: "not a upi" })).ok);
  check("unknown interest refused", !(await run(D, "saveProfile", { interests: ["Hacking"], languages: [], budget: null, share: false, upi: null })).ok);
  check("no handle: profile refused", !(await run(G, "saveProfile", { interests: [], languages: [], budget: null, share: true, upi: null })).ok);
  check("profile saved", (await run(D, "saveProfile", { interests: ["Comedy", "Food"], languages: ["Hindi", "Tamil"], budget: "low", share: true, upi: "zztest@upi" })).ok);
  check("other profile saved without sharing", (await run(E, "saveProfile", { interests: ["Comedy", "Art"], languages: ["Hindi"], budget: "high", share: false, upi: null })).ok);
  const own = await run(D, "profile");
  check("own profile reads back, email not confirmed for a made-up account", own.profile.budget === "low" && own.profile.upi === "zztest@upi" && own.profile.confirmed === false, own);
  let seen = await run(D, "find", { handle: h("e") });
  check("no hints unless both share", seen.ok && seen.shared.length === 0 && seen.confirmed === false, seen);
  await run(E, "saveProfile", { interests: ["Comedy", "Art"], languages: ["Hindi"], budget: "high", share: true, upi: null });
  seen = await run(D, "find", { handle: h("e") });
  check("shared interests and languages show when both consent", JSON.stringify(seen.shared) === JSON.stringify(["Comedy", "Speaks Hindi"]), seen);
  check("budget, UPI and unshared interests never leave", !/low|high|zztest|Art|Tamil|Food/.test(JSON.stringify(seen)), seen);

  // Shared expenses
  check("outsider can't see expenses", !(await run(F, "expenses", { id: p2.id })).ok);
  check("requester-turned-outsider can't add an expense", !(await run(F, "addExpense", { id: p2.id, category: "food", label: "x", paise: 100, payer: h("f"), participants: [h("f")] })).ok);
  check("expense shared with a non-member refused", !(await run(D, "addExpense", { id: p2.id, category: "food", label: "x", paise: 100, payer: h("d"), participants: [h("d"), h("f")] })).ok);
  check("expense paid by a non-member refused", !(await run(D, "addExpense", { id: p2.id, category: "food", label: "x", paise: 100, payer: h("f"), participants: [h("d")] })).ok);
  check("zero amount refused", !(await run(D, "addExpense", { id: p2.id, category: "food", label: "x", paise: 0, payer: h("d"), participants: [h("d")] })).ok);
  check("fractional paise refused", !(await run(D, "addExpense", { id: p2.id, category: "food", label: "x", paise: 10.5, payer: h("d"), participants: [h("d")] })).ok);
  check("expense added", (await run(D, "addExpense", { id: p2.id, category: "food", label: "Dinner", paise: 10000, payer: h("d"), participants: [h("b"), h("d"), h("e")] })).ok);
  let led = await run(E, "expenses", { id: p2.id });
  const sh = led.expenses[0].shares.map((x: any) => x.paise) as number[];
  check("₹100 between 3 splits to exact paise", sh.reduce((a, b) => a + b, 0) === 10000 && Math.max(...sh) - Math.min(...sh) === 1, sh);
  check("balances add up to zero", led.balances.reduce((a: number, b: any) => a + b.paise, 0) === 0 && led.balances.find((b: any) => b.handle === h("d")).paise === 10000 - sh[1]!, led.balances);
  check("debtor is told what to pay, with the recipient's UPI ID", led.toPay.length === 1 && led.toPay[0].to === h("d") && led.toPay[0].paise === 3333 && led.toPay[0].upi === "zztest@upi", led.toPay);
  check("creditor's own view carries no UPI ID of others and nothing to pay", (await run(D, "expenses", { id: p2.id })).toPay.length === 0);
  check("no account ids in the ledger", !ALL.some((u) => JSON.stringify(led).includes(u)));
  check("paying more than owed refused", !(await run(E, "reportSettlement", { id: p2.id, to: h("d"), paise: 5000 })).ok);
  check("creditor can't report paying a debtor", !(await run(D, "reportSettlement", { id: p2.id, to: h("e"), paise: 100 })).ok);
  check("outsider can't report a payment", !(await run(F, "reportSettlement", { id: p2.id, to: h("d"), paise: 100 })).ok);
  const twice = await Promise.all([1, 2, 3].map(() => run(E, "reportSettlement", { id: p2.id, to: h("d"), paise: 3333 })));
  check("same payment reported 3 times at once is stored once", twice.filter((r) => r.ok).length === 1, twice);
  check("recipient sees one payment waiting", (await run(D, "me")).settlements === 1);
  led = await run(E, "expenses", { id: p2.id });
  const sid = led.settlements[0].id as string;
  check("reported payment doesn't change balances until confirmed", led.toPay[0].paise === 3333 && led.toPay[0].waiting === true);
  check("payer can't confirm their own payment", !(await run(E, "answerSettlement", { settlement: sid, confirm: true })).ok);
  check("third member can't confirm it", !(await run(B, "answerSettlement", { settlement: sid, confirm: true })).ok);
  check("third member doesn't see it", (await run(B, "expenses", { id: p2.id })).settlements.length === 0);
  const answers = await Promise.all([true, true].map((x) => run(D, "answerSettlement", { settlement: sid, confirm: x })));
  check("recipient confirms once", answers.filter((r) => r.ok).length === 1, answers);
  led = await run(E, "expenses", { id: p2.id });
  check("confirmed payment clears the debt and hides the UPI ID again", led.toPay.length === 0 && !JSON.stringify(led).includes("zztest"), led.toPay);
  check("nothing owed: reporting again refused", !(await run(E, "reportSettlement", { id: p2.id, to: h("d"), paise: 1 })).ok);
  check("member can't remove someone else's expense", !(await run(E, "removeExpense", { expense: led.expenses[0].id })).ok);
  check("rejected payment leaves the debt", (await run(B, "reportSettlement", { id: p2.id, to: h("d"), paise: 1000 })).ok && (await run(D, "answerSettlement", { settlement: (await run(B, "expenses", { id: p2.id })).settlements[0].id, confirm: false })).ok && (await run(B, "expenses", { id: p2.id })).toPay[0].paise === 3334);

  const spam: R[] = [];
  for (let n = 0; n < 12; n++) { spam.push(await run(B, "reportSettlement", { id: p2.id, to: h("d"), paise: 1 })); const led2 = await run(B, "expenses", { id: p2.id }); const w = led2.settlements.find((x: any) => x.status === "reported"); if (w) await run(B, "cancelSettlement", { settlement: w.id }); }
  check("report-and-cancel is capped per hour", spam.filter((r) => r.ok).length === 9, spam.filter((r) => r.ok).length);
  check("confirmed payment still counts after many cancelled reports", (await run(E, "expenses", { id: p2.id })).toPay.length === 0);

  // I'm home
  check("check-in to a non-friend refused", !(await run(D, "checkIn", { id: p2.id, handle: h("e") })).ok);
  check("friends for the check-in", (await run(D, "friendRequest", { handle: h("e") })).ok && (await run(E, "friendRespond", { handle: h("d"), accept: true })).ok);
  check("outsider can't check in from this plan", !(await run(F, "checkIn", { id: p2.id, handle: h("d") })).ok);
  check("check-in sent to the chosen friend", (await run(D, "checkIn", { id: p2.id, handle: h("e") })).ok);
  check("repeat within minutes refused", !(await run(D, "checkIn", { id: p2.id, handle: h("e") })).ok);
  const inbox = await run(E, "checkins");
  check("friend gets it with a time and an unread mark", (await run(E, "me")).checkins === 1 && inbox.received.length === 1 && inbox.received[0].from === h("d") && inbox.received[0].unread === true && inbox.received[0].at > 0, inbox);
  check("nobody else sees it", (await run(B, "checkins")).received.length === 0 && (await run(B, "me")).checkins === 0);
  check("check-in carries no plan, place or ids", !/lat|lng|blue gate|Tools/.test(JSON.stringify(inbox)) && !ALL.some((u) => JSON.stringify(inbox).includes(u)));
  check("opening clears the unread mark", (await run(E, "readCheckins")).ok && (await run(E, "me")).checkins === 0 && (await run(D, "checkins")).sent[0].seen === true);

  // Going solo
  const soloDay = listingDays(LISTING_BY_ID["ev-tanvi-rao"]!, Date.now()).find((d) => Date.parse(`${d}T23:59:00+05:30`) > Date.now() + 3_600_000)!;
  const sl = { listingId: "ev-tanvi-rao", date: soloDay, slot: "mumbai@20:00" };
  check("solo without a venue and time refused", !(await run(D, "setSolo", { listingId: sl.listingId, date: soloDay, on: true })).ok && !(await run(D, "solo", { listingId: sl.listingId, date: soloDay })).ok);
  check("solo for a time the listing doesn't start at refused", !(await run(D, "setSolo", { ...sl, slot: "mumbai@21:00", on: true })).ok);
  check("solo in a city the listing isn't in refused", !(await run(D, "setSolo", { ...sl, slot: "kolkata@20:00", on: true })).ok && !(await run(D, "setSolo", { ...sl, slot: "nowhere@20:00", on: true })).ok);
  check("solo on a date the listing doesn't run refused", !(await run(D, "setSolo", { ...sl, date: "2020-01-01", on: true })).ok);
  check("solo on a streaming title refused", !(await run(D, "setSolo", { listingId: "nope", date: soloDay, on: true })).ok);
  check("no handle: solo refused", !(await run(G, "setSolo", { ...sl, on: true })).ok);
  check("two people opt in", (await run(D, "setSolo", { ...sl, on: true })).ok && (await run(F, "setSolo", { ...sl, on: true })).ok);
  const soloD = await run(D, "solo", sl);
  check("opted-in person sees the other, by handle only", soloD.on && soloD.people.length === 1 && soloD.people[0].handle === h("f") && soloD.people[0].relation === "none" && !ALL.some((u) => JSON.stringify(soloD).includes(u)), soloD);
  check("own budget comes back only to its owner", soloD.budget === "low" && (await run(F, "solo", sl)).budget === null);
  check("someone not opted in sees nobody", (await run(C, "solo", sl)).people.length === 0);
  check("another date shows nobody", (await run(D, "solo", { ...sl, date: listingDays(LISTING_BY_ID["ev-tanvi-rao"]!, Date.now()).find((d) => d !== soloDay) ?? soloDay })).people.length === 0 || listingDays(LISTING_BY_ID["ev-tanvi-rao"]!, Date.now()).length === 1);
  check("no message without friendship", !(await run(D, "send", { plan: null, dm: h("f"), body: "hi" })).ok);

  // Going solo is for one venue and one showtime, not a whole date
  check("same date in another city shows nobody", (await run(D, "solo", { ...sl, slot: "bengaluru@20:00" })).people.length === 0 && (await run(D, "solo", { ...sl, slot: "bengaluru@20:00" })).on === false);
  const film = LISTINGS.find((l): l is Movie => l.kind === "movie" && l.status === "now" && l.cities.includes("mumbai"))!;
  const filmDay = dayKey(Date.now(), 1);
  const halls = cinemasIn("mumbai").map((c) => ({ id: c.id, times: showsFor(film, c.id, filmDay).map((x) => x.time) }));
  const hallA = halls.find((x) => x.times.length >= 2)!;
  const [t1, t2] = [hallA.times[0]!, hallA.times[1]!];
  const hallB = halls.find((x) => x.id !== hallA.id && x.times.includes(t1));
  const fs = (slot: string) => ({ listingId: film.id, date: filmDay, slot });
  check("film: a cinema that doesn't exist, or a time it doesn't show, refused", !(await run(D, "setSolo", { ...fs(`mumbai-c9@${t1}`), on: true })).ok && !(await run(D, "setSolo", { ...fs(`${hallA.id}@03:00`), on: true })).ok && !(await run(D, "setSolo", { ...fs(`delhi-ncr-c1@${t1}`), on: !film.cities.includes("delhi-ncr") })).ok === !film.cities.includes("delhi-ncr"));
  check("film: two people opt in for different showtimes at one cinema", (await run(D, "setSolo", { ...fs(`${hallA.id}@${t1}`), on: true })).ok && (await run(F, "setSolo", { ...fs(`${hallA.id}@${t2}`), on: true })).ok);
  const d1 = await run(D, "solo", fs(`${hallA.id}@${t1}`));
  const f2 = await run(F, "solo", fs(`${hallA.id}@${t2}`));
  check("film: different showtimes on the same date don't see each other", d1.on && d1.people.length === 0 && f2.on && f2.people.length === 0, { d1, f2 });
  const dOther = await run(D, "solo", fs(`${hallA.id}@${t2}`));
  check("film: looking at another showtime shows nobody and isn't an opt-in", dOther.on === false && dOther.elsewhere === true && dOther.people.length === 0, dOther);
  if (hallB) {
    check("film: same time at another cinema is a different outing", (await run(F, "setSolo", { ...fs(`${hallB.id}@${t1}`), on: true })).ok && (await run(D, "solo", fs(`${hallA.id}@${t1}`))).people.length === 0 && (await run(F, "solo", fs(`${hallB.id}@${t1}`))).people.length === 0);
  } else check("film: same time at another cinema is a different outing (no such show today; skipped)", true);
  check("film: moving to the same showtime and cinema is what connects two people", (await run(F, "setSolo", { ...fs(`${hallA.id}@${t1}`), on: true })).ok && (await run(D, "solo", fs(`${hallA.id}@${t1}`))).people.map((x: any) => x.handle).join() === h("f") && (await run(F, "solo", fs(`${hallA.id}@${t1}`))).people.map((x: any) => x.handle).join() === h("d"));
  const fRows = (await db.from("solo_optins").select("slot").eq("user_id", F).eq("listing_id", film.id).eq("occurrence", filmDay)).data ?? [];
  check("film: one opt-in per film and date, moved not copied", fRows.length === 1 && fRows[0]?.slot === `${hallA.id}@${t1}` && (await run(F, "solo", fs(`${hallA.id}@${t2}`))).on === false, fRows);
  // An opt-in saved before showtimes existed carries no showtime: it must match nobody.
  await db.from("solo_optins").insert({ user_id: E, listing_id: film.id, occurrence: filmDay });
  const withOld = await run(D, "solo", fs(`${hallA.id}@${t1}`));
  const oldOwn = await run(E, "solo", fs(`${hallA.id}@${t1}`));
  check("an older date-only opt-in is shown to nobody and counts for no showtime", withOld.people.length === 1 && withOld.people[0].handle === h("f") && oldOwn.on === false && oldOwn.elsewhere === false && oldOwn.people.length === 0, { withOld, oldOwn });
  check("opting out by date clears whatever showtime was saved", (await run(E, "setSolo", { ...fs(`${hallA.id}@${t1}`), on: false })).ok && ((await db.from("solo_optins").select("slot").eq("user_id", E)).data ?? []).length === 0);
  const today = dayKey(Date.now());
  const gone = cinemasIn("mumbai").flatMap((c) => showsFor(film, c.id, today).filter((x) => startOf(today, x.time) < Date.now()).map((x) => `${c.id}@${x.time}`))[0];
  check("a showtime that has already started is refused", gone ? !(await run(D, "setSolo", { ...fs(gone), date: today, on: true })).ok : true);
  await run(D, "setSolo", { ...fs(`${hallA.id}@${t1}`), on: false });
  await run(F, "setSolo", { ...fs(`${hallA.id}@${t1}`), on: false });
  check("blocking hides solo people both ways", (await run(F, "block", { handle: h("d") })).ok && (await run(D, "solo", sl)).people.length === 0 && (await run(F, "solo", sl)).people.length === 0);
  check("opting out removes the person", (await run(D, "setSolo", { ...sl, on: false })).ok && (await run(D, "solo", sl)).on === false);

  // Removed members lose everything
  check("host removes a member", (await run(B, "remove", { id: p2.id, handle: h("e") })).ok);
  check("removed member loses polls, expenses and check-ins from the plan", !(await run(E, "polls", { id: p2.id })).ok && !(await run(E, "expenses", { id: p2.id })).ok && !(await run(E, "checkIn", { id: p2.id, handle: h("d") })).ok && !(await run(E, "vote", { poll: custom.id, option: custom.options[0].id })).ok);
  check("removed member can't be added to a new expense", !(await run(D, "addExpense", { id: p2.id, category: "travel", label: "Cab", paise: 500, payer: h("d"), participants: [h("d"), h("e")] })).ok);
  check("host can remove an expense", (await run(B, "removeExpense", { expense: led.expenses[0].id })).ok && (await run(B, "expenses", { id: p2.id })).expenses.length === 0);

  // Report, block, close
  check("report stored", (await run(B, "report", { handle: h("a"), planId: null, messageId: null, reason: "test report" })).ok);
  check("report of a plan you can't see refused", !(await run(C, "report", { handle: null, planId: fri.id, messageId: null, reason: "test report" })).ok);
  const otherMember = state.plan.members[1] as string;
  const otherU = [C, D, E, F][["c", "d", "e", "f"].map(h).indexOf(otherMember)]!;
  check("block works", (await run(otherU, "block", { handle: h("a") })).ok);
  check("blocked host can't find the blocker", !(await run(A, "find", { handle: otherMember })).ok);
  check("blocker no longer sees the host's plans", !(await run(otherU, "browse", { city: "mumbai", when: "any", listingId: null })).plans.some((p: any) => p.id === pub.id));
  check("blocker is out of the chat", !(await run(otherU, "messages", { plan: pub.id, dm: null })).ok);
  check("host closes", (await run(A, "close", { id: pub.id })).ok);
  check("closed plan leaves browse", !(await run(B, "browse", { city: "mumbai", when: "any", listingId: null })).plans.some((p: any) => p.id === pub.id));
  check("friend unfriends, then can't message", (await run(B, "unfriend", { handle: h("a") })).ok && !(await run(B, "send", { plan: null, dm: h("a"), body: "still there?" })).ok);
  check("unknown action refused", !(await run(A, "dropEverything")).ok);
  check("bad plan id refused", !(await run(A, "plan", { id: "not-an-id" })).ok);
  check("leaving the community closes plans and frees the handle", (await run(A, "leaveCommunity")).ok && (await run(H, "setHandle", { handle: h("a") })).ok);
} finally {
  await cleanup();
}
const left = (await db.from("community_handles").select("user_id").in("user_id", ALL)).data?.length ?? -1;
console.log(`${passed} passed, ${failed.length} failed; test rows left: ${left}`);
for (const f of failed) console.log("FAILED:", f);
process.exit(failed.length || left !== 0 ? 1 : 0);
