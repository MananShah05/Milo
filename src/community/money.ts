// Splitting and balances for shared plan expenses. Whole paise only, so nothing is lost to rounding.
// Plain TypeScript: the server and the tests use the same functions.

/** Splits `total` paise equally between `n` people; the first few get the leftover paise so the shares add up exactly. */
export function splitPaise(total: number, n: number): number[] {
  if (!Number.isInteger(total) || !Number.isInteger(n) || total < 0 || n < 1) return [];
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

export interface ExpenseRow {
  payer: string;
  paise: number;
  shares: { who: string; paise: number }[];
}
export interface PaidRow {
  from: string;
  to: string;
  paise: number;
}
/** What each person is owed (positive) or owes (negative) after expenses and confirmed payments. Always sums to zero. */
export function netBalances(expenses: ExpenseRow[], confirmed: PaidRow[]): Map<string, number> {
  const net = new Map<string, number>();
  const add = (who: string, n: number) => net.set(who, (net.get(who) ?? 0) + n);
  for (const e of expenses) {
    add(e.payer, e.paise);
    for (const s of e.shares) add(s.who, -s.paise);
  }
  for (const p of confirmed) {
    add(p.from, p.paise);
    add(p.to, -p.paise);
  }
  return net;
}
/** The fewest simple payments that clear every balance: largest debtor pays largest creditor first. */
export function transfersFor(net: Map<string, number>): PaidRow[] {
  const byName = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0]);
  const owed = [...net].filter(([, n]) => n > 0).sort(byName);
  const owes = [...net].filter(([, n]) => n < 0).map(([k, n]): [string, number] => [k, -n]).sort(byName);
  const out: PaidRow[] = [];
  let i = 0;
  let j = 0;
  while (i < owes.length && j < owed.length) {
    const d = owes[i];
    const c = owed[j];
    if (!d || !c) break;
    const pay = Math.min(d[1], c[1]);
    if (pay > 0) out.push({ from: d[0], to: c[0], paise: pay });
    d[1] -= pay;
    c[1] -= pay;
    if (d[1] === 0) i++;
    if (c[1] === 0) j++;
  }
  return out;
}
/** "₹1,234.50" from paise. */
export const rupees = (paise: number) => `₹${(Math.abs(paise) / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
/** Paise from what someone typed ("1,250.5"), or null when it isn't a sensible amount. */
export function parseRupees(text: string): number | null {
  const t = text.replace(/[₹,\s]/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
  const paise = Math.round(Number(t) * 100);
  return paise >= 1 && paise <= 100_000_000 ? paise : null;
}
/** A link the phone's own UPI app can open. Nothing is sent or checked by Milo. */
export const upiLink = (upiId: string, name: string, paise: number, note: string) =>
  `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(name)}&am=${(paise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note.slice(0, 40))}`;
