// Individual passes and the face-value return queue. Pure rules, no React.
// A pass may change owner once, only through the anonymous queue, at its original inclusive price.

export const MAX_PER_BUYER = 5;
/** Simulated time until the next fan in the queue pays for a listed pass. */
export const MATCH_DELAY_MS = 14_000;
export const REFUND_METHOD = "Original payment method (simulated)";

export interface Refund {
  amount: number;
  method: string;
  ref: string;
  at: number;
}
export interface Pass {
  id: string;
  bookingId: string;
  sectionId: string;
  seat: string;
  /** What the buyer paid for this pass, fees included. The only price it can ever be resold at. */
  facePrice: number;
  status: "active" | "listed" | "resold";
  listedAt?: number;
  refund?: Refund;
}

type Result = { ok: true; passes: Pass[] } | { ok: false; error: string };

/** Every pass ever bought counts towards the buyer limit, returned ones included. */
export const usedAllowance = (passes: Pass[]) => passes.length;
export const activePasses = (passes: Pass[]) => passes.filter((p) => p.status === "active");

export function listPass(passes: Pass[], id: string, now: number, showStart: number): Result {
  const pass = passes.find((p) => p.id === id);
  if (!pass) return { ok: false, error: "Pass not found." };
  if (pass.status === "resold")
    return { ok: false, error: "This pass has already changed owner once and can't be listed again." };
  if (pass.status === "listed") return { ok: false, error: "This pass is already in the queue." };
  if (passes.some((p) => p.status === "listed"))
    return { ok: false, error: "You can list one pass at a time. Withdraw the listed pass or wait for it to be matched." };
  if (now >= showStart) return { ok: false, error: "Listing closes when the show starts." };
  return { ok: true, passes: passes.map((p) => (p.id === id ? { ...p, status: "listed", listedAt: now } : p)) };
}

export function withdrawPass(passes: Pass[], id: string): Result {
  const pass = passes.find((p) => p.id === id);
  if (!pass || pass.status !== "listed")
    return { ok: false, error: "Only a listed pass that hasn't been matched can be withdrawn." };
  return {
    ok: true,
    passes: passes.map((p) => {
      if (p.id !== id) return p;
      const { listedAt: _listedAt, ...rest } = p;
      return { ...rest, status: "active" as const };
    }),
  };
}

/** The next fan pays the exact face price: the old pass is void and the buyer is refunded once. */
export function matchPass(passes: Pass[], id: string, now: number, ref: string): Pass[] {
  return passes.map((p) =>
    p.id === id && p.status === "listed" && !p.refund
      ? { ...p, status: "resold" as const, refund: { amount: p.facePrice, method: REFUND_METHOD, ref, at: now } }
      : p,
  );
}

export const dueMatches = (passes: Pass[], now: number) =>
  passes.filter((p) => p.status === "listed" && now - (p.listedAt ?? now) >= MATCH_DELAY_MS).map((p) => p.id);
