// Shapes and small rules shared by the Plans screens and the server. No React, no network.
export const HANDLE_RE = /^[a-z0-9_]{3,20}$/;
const RESERVED = ["admin", "administrator", "support", "milo", "milo_app", "encore", "atlas", "encore_atlas", "moderator", "mod", "staff", "help", "official", "lovable", "system", "team", "security", "null", "undefined", "former_member"];
/** Why a handle can't be used, or null when it is fine. */
export function handleProblem(raw: string): string | null {
  const h = raw.trim().toLowerCase();
  if (h.length < 3) return "Use at least 3 characters.";
  if (h.length > 20) return "Use 20 characters or fewer.";
  if (!HANDLE_RE.test(h)) return "Use only lowercase letters, numbers and underscores.";
  if (h.includes("@") || /^\d{7,}$/.test(h)) return "Don't use an email address or phone number.";
  if (RESERVED.includes(h)) return "That handle is reserved. Choose another.";
  return null;
}

export const LIMITS = {
  messagesPerMinute: 8,
  messageLength: 500,
  openPlans: 5,
  plansPerHour: 3,
  pendingJoins: 10,
  pendingFriendRequests: 20,
  reportsPerDay: 10,
  maxSpots: 20,
  noteLength: 200,
  soloOptIns: 10,
  checkInsPerDay: 6,
  pollsPerHour: 6,
  settlementsPerHour: 10,
} as const;

export type Relation = "self" | "none" | "friends" | "requested" | "incoming";
export type MemberStatus = "host" | "requested" | "accepted" | "declined" | "removed" | "left";
export type When = "any" | "today" | "week" | "weekend";
export interface PlanSummary {
  id: string;
  title: string;
  description: string;
  city: string;
  startsAt: number;
  listingId: string | null;
  spots: number;
  taken: number;
  visibility: "public" | "friends";
  status: "open" | "closed";
  /** Host's handle, or null when they have left the community. */
  host: string | null;
  mine: MemberStatus | null;
}
export interface PlanDetail extends PlanSummary {
  /** Handles among the host and members whose account has a confirmed email. Only for the host and accepted members. */
  confirmed: string[];
  /** Only for the host and accepted members. */
  meetup: string | null;
  members: (string | null)[] | null;
  /** Only for the host. */
  requests: { handle: string | null; note: string }[] | null;
}
export interface PlanInput {
  title: string;
  description: string;
  city: string;
  startsAt: number;
  listingId: string | null;
  spots: number;
  visibility: "public" | "friends";
  meetup: string;
}
export interface Message {
  id: number;
  from: string | null;
  mine: boolean;
  body: string;
  at: number;
}
export interface Me {
  handle: string | null;
  friendRequests: number;
  joinRequests: number;
  unread: number;
  /** "I'm home" check-ins from friends that haven't been opened. */
  checkins: number;
  /** Payments other members say they made to this person, waiting for a yes or no. */
  settlements: number;
}
export interface Friend {
  handle: string;
  state: "friends" | "requested" | "incoming";
  confirmed: boolean;
  /** Interests and languages both people chose to share and have in common. */
  shared: string[];
}
export interface ThreadInfo {
  kind: "plan" | "dm";
  /** Plan id, or the friend's handle. */
  id: string;
  title: string;
  last: string | null;
  at: number | null;
  unread: boolean;
}
type None = Record<string, never>;
type Target = { plan: string | null; dm: string | null };
export interface Ops {
  me: { in: None; out: Me };
  setHandle: { in: { handle: string }; out: { handle: string } };
  leaveCommunity: { in: None; out: None };
  find: { in: { handle: string }; out: { handle: string; relation: Relation; blocked: boolean; confirmed: boolean; shared: string[] } };
  friendRequest: { in: { handle: string }; out: { state: "friends" | "requested" } };
  friendRespond: { in: { handle: string; accept: boolean }; out: None };
  unfriend: { in: { handle: string }; out: None };
  block: { in: { handle: string }; out: None };
  unblock: { in: { handle: string }; out: None };
  friends: { in: None; out: { friends: Friend[]; blocked: string[] } };
  report: { in: { handle: string | null; planId: string | null; messageId: number | null; reason: string }; out: None };
  createPlan: { in: PlanInput; out: { id: string } };
  browse: { in: { city: string | null; when: When; listingId: string | null }; out: { plans: PlanSummary[] } };
  mine: { in: None; out: { plans: PlanSummary[] } };
  plan: { in: { id: string }; out: { plan: PlanDetail } };
  join: { in: { id: string; note: string }; out: None };
  cancelJoin: { in: { id: string }; out: None };
  respond: { in: { id: string; handle: string; accept: boolean }; out: None };
  remove: { in: { id: string; handle: string }; out: None };
  leave: { in: { id: string }; out: None };
  close: { in: { id: string }; out: None };
  threads: { in: None; out: { threads: ThreadInfo[] } };
  messages: { in: Target; out: { title: string; messages: Message[]; canSend: boolean; note: string | null } };
  send: { in: Target & { body: string }; out: None };
  profile: { in: None; out: { profile: Profile } };
  saveProfile: { in: ProfileInput; out: None };
  polls: { in: { id: string }; out: { polls: Poll[] } };
  createPoll: { in: { id: string; kind: PollKind; question: string; options: PollOptionInput[] }; out: None };
  vote: { in: { poll: string; option: number }; out: None };
  closePoll: { in: { poll: string; option: number }; out: None };
  applyPoll: { in: { poll: string; confirm: true }; out: { startsAt: number } };
  expenses: { in: { id: string }; out: Ledger };
  addExpense: { in: { id: string; category: ExpenseCategory; label: string; paise: number; payer: string; participants: string[] }; out: None };
  removeExpense: { in: { expense: string }; out: None };
  reportSettlement: { in: { id: string; to: string; paise: number }; out: None };
  answerSettlement: { in: { settlement: string; confirm: boolean }; out: None };
  cancelSettlement: { in: { settlement: string }; out: None };
  solo: { in: { listingId: string; date: string; slot: string }; out: SoloView };
  setSolo: { in: { listingId: string; date: string; slot: string; on: boolean }; out: None };
  checkIn: { in: { id: string; handle: string }; out: { at: number } };
  checkins: { in: None; out: { received: { id: number; from: string | null; at: number; unread: boolean }[]; sent: { to: string | null; at: number; seen: boolean }[] } };
  readCheckins: { in: None; out: None };
}
export type OpName = keyof Ops;
export type Res<T> = ({ ok: true } & T) | { ok: false; error: string };
export const NO_TICKETS = "Joining a plan doesn't book tickets or a table. Everyone books their own.";

// ---------- Profiles, match hints and trust ----------
export const INTERESTS = ["Live music", "Comedy", "Theatre", "Films", "Sports", "Food", "Outdoors", "Art", "Festivals", "Gaming"] as const;
export const LANGUAGES = ["English", "Hindi", "Marathi", "Tamil", "Telugu", "Kannada", "Bengali", "Malayalam", "Gujarati", "Punjabi"] as const;
export const BUDGETS = [["low", "Up to ₹500 a person", 0, 500], ["mid", "₹500 to ₹1,500 a person", 500, 1500], ["high", "₹1,500 and above a person", 1500, Infinity]] as const;
export type Budget = (typeof BUDGETS)[number][0];
/** Whether a starting price sits inside someone's own budget band. Shown only to that person. */
export const withinBudget = (budget: Budget, price: number) => price <= (BUDGETS.find((b) => b[0] === budget)?.[3] ?? Infinity);
export const UPI_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,31}$/;
export interface ProfileInput {
  interests: string[];
  languages: string[];
  budget: Budget | null;
  /** Consent: let others see interests and languages they have in common with me. */
  share: boolean;
  upi: string | null;
}
export interface Profile extends ProfileInput {
  /** From the sign-in system: this account's email address has been confirmed. */
  confirmed: boolean;
}
/** What two people have in common, in words. Budget is never part of it. */
export function sharedHints(a: { interests: string[]; languages: string[] }, b: { interests: string[]; languages: string[] }): string[] {
  return [...a.interests.filter((x) => b.interests.includes(x)), ...a.languages.filter((x) => b.languages.includes(x)).map((x) => `Speaks ${x}`)];
}
export const TRUST_NOTE = "Email confirmed means this account confirmed an email address when signing up. It isn't an identity check and doesn't guarantee anyone's safety.";

// ---------- Polls ----------
export type PollKind = "datetime" | "film" | "dining" | "custom";
export const POLL_KINDS: [PollKind, string][] = [["datetime", "Date and time"], ["film", "Film"], ["dining", "Place to eat"], ["custom", "Something else"]];
export interface PollOptionInput {
  label: string;
  startsAt: number | null;
  listingId: string | null;
}
export interface PollOption extends PollOptionInput {
  id: number;
  votes: number;
}
export interface Poll {
  id: string;
  kind: PollKind;
  question: string;
  status: "open" | "closed";
  by: string | null;
  options: PollOption[];
  myVote: number | null;
  winner: number | null;
  applied: boolean;
  canClose: boolean;
}

// ---------- Shared expenses ----------
export type ExpenseCategory = "ticket" | "food" | "travel" | "custom";
export const EXPENSE_CATEGORIES: [ExpenseCategory, string][] = [["ticket", "Tickets"], ["food", "Food"], ["travel", "Travel"], ["custom", "Other"]];
export interface Expense {
  id: string;
  category: ExpenseCategory;
  label: string;
  paise: number;
  payer: string | null;
  shares: { handle: string | null; paise: number }[];
  canRemove: boolean;
  at: number;
}
export interface Ledger {
  /** Handles of the host and accepted members, who can pay or share an expense. */
  people: string[];
  me: string;
  expenses: Expense[];
  /** Positive: is owed. Negative: owes. */
  balances: { handle: string | null; paise: number }[];
  /** What this person should pay; the recipient's UPI ID is included only here, for the person who owes them. */
  toPay: { to: string | null; paise: number; upi: string | null; waiting: boolean }[];
  toReceive: { from: string | null; paise: number }[];
  /** Payments this person reported or was told about. */
  settlements: { id: string; from: string | null; to: string | null; paise: number; status: "reported" | "confirmed" | "rejected" | "cancelled"; mine: "payer" | "recipient"; at: number }[];
  hasUpi: boolean;
}
export const MONEY_NOTE = "Manual tracking only. Milo has no payment provider: it doesn't move money, check bank details or confirm that a payment happened. Demo orders here are simulated, so only add what someone really paid.";

// ---------- Going solo ----------
export interface SoloView {
  /** Opted in for exactly this venue and start time. */
  on: boolean;
  /** Opted in for another showtime of this listing on the same date; opting in here moves it. */
  elsewhere: boolean;
  people: { handle: string; relation: Relation; confirmed: boolean; shared: string[] }[];
  plans: PlanSummary[];
  /** This person's own budget band, for a private hint. */
  budget: Budget | null;
}
export const HOME_NOTE = "In-app only: your friend sees it the next time they open Plans. Nobody monitors check-ins, no location is shared and this is not an emergency service.";
